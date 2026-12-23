# Thiết kế: báo Socchat theo thay đổi dữ liệu (trigger)

**Ngày:** 2026-12-23
**Trạng thái:** đã chốt với chủ repo, chờ viết kế hoạch triển khai
**Liên quan:** `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md` (tin nhắc lịch theo giờ — cùng kênh, cùng Edge Function, cùng secret)

## Mục tiêu

Đăng tin vào kênh Socchat chung **ngay khi dữ liệu đổi**, cho ba nhóm sự kiện:
huỷ/mở lại trận, cầu thủ đăng ký/báo nghỉ/bị HLV bỏ khỏi danh sách, cập nhật tỷ số.

Khác với spec 2026-12-22 (tin theo **giờ**, do `pg_cron` đẩy), spec này là tin theo
**thay đổi dòng**, do trigger Postgres đẩy.

---

## §1. Ba sự kiện ánh xạ sang DB thế nào

| Yêu cầu | Trong DB | Làm được bằng trigger? |
|---|---|---|
| Mở đăng ký | `regOpenAt()` ở `js/domain.js:18` là **phép tính thời gian thuần**. Không nút, không ghi DB, không dòng nào đổi | ❌ **Không** |
| Huỷ trận đấu | `events.cancelled` đổi giá trị | ✅ |
| Đăng ký / báo nghỉ / bỏ khỏi danh sách | `registrations` INSERT, hoặc UPDATE cột `status` | ✅ |
| Cập nhật tỷ số | `events.us` / `events.them` đổi giá trị | ✅ |

**"Mở đăng ký" nằm ngoài phạm vi spec này và không cần làm:** nó đã là tin `open`
(09:00, trước trận 5 ngày) của spec 2026-12-22. Không có sự kiện dòng nào tương ứng
để trigger bám vào.

---

## §2. Vì sao KHÔNG dùng "Database Webhooks" của Dashboard

Dashboard sinh ra trigger gọi `supabase_functions.http_request(url, method, headers,
params, timeout)` với cả 5 tham số là **literal**. Nó chạy cùng pg_net như cách làm
dưới đây, nhưng thiếu ba thứ spec này cần:

1. **Payload không biết ai vừa bấm.** Payload có đúng 5 trường: `type`, `table`,
   `schema`, `record`, `old_record`. Không có `auth.uid()`, không có `is_admin()`.
   Mà yêu cầu "ghi rõ HLV làm hộ" (§5) buộc phải xác định người thao tác **trong
   transaction** — lúc Edge Function chạy thì phiên đã đóng. Cùng lý do, nhánh thoát
   `auth.uid() IS NULL` cũng không viết được, nên chạy lại `03_seed.sql` sẽ ngập kênh.
2. **Không có điều kiện bắn.** Bắn mọi UPDATE của bảng. Lọc "giá trị đổi thật" phải
   đẩy sang Edge Function, tức trả một lượt HTTP cho mỗi lần ghi vô nghĩa.
3. **Khoá nằm trong định nghĩa trigger.** Supabase không ký payload nên header token
   là cách xác thực duy nhất; header là chuỗi literal, `pg_get_triggerdef` đọc ra được.
   Trái quy tắc "khoá chỉ từ vault/env" trong `CLAUDE.md`.

→ Tự viết trigger + `net.http_post`, khoá đọc từ Vault theo tên secret.
Hệ quả vận hành: trang **Database → Webhooks** trên Dashboard sẽ **trống**; trigger
nằm ở Database → Triggers.

---

## §3. Trigger

File mới: `supabase/11_socchat_events.sql`. Chạy sau `09_socchat.sql`/`10_socchat_cron.sql`
(dùng lại secret `socchat_sr_key` của Vault).

### Nhánh thoát chung (mọi hàm trigger đều mở đầu bằng `public.socchat_skip()`)

Theo đúng khuôn `reg_guard()` ở `01_schema.sql:142`. `auth.uid() IS NULL` là SQL Editor
(seed, vá tay); `service_role` là Edge Function. Cả hai phải im lặng.

### Năm trigger

| Trigger | Bảng | WHEN | `kind` gửi đi |
|---|---|---|---|
| `t_socchat_reg_ins` | `registrations` AFTER INSERT | (không có — INSERT luôn là thay đổi thật) | `reg_yes` / `reg_no` theo `new.status` |
| `t_socchat_reg_upd` | `registrations` AFTER UPDATE | `old.status is distinct from new.status` | `reg_yes` / `reg_no` |
| `t_socchat_reg_del` | `registrations` AFTER DELETE | (không có — DELETE luôn là thay đổi thật) | `reg_del` |
| `t_socchat_cancel` | `events` AFTER UPDATE | `old.cancelled is distinct from new.cancelled` | `cancel` / `uncancel` |
| `t_socchat_score` | `events` AFTER UPDATE | `old.us is distinct from new.us or old.them is distinct from new.them` | `score` |

**Vì sao tách INSERT và UPDATE thành hai trigger trên `registrations`:** mệnh đề `WHEN`
không tham chiếu được `OLD` trên trigger INSERT. Gộp lại là lỗi cú pháp.

**Vì sao có `t_socchat_reg_del`:** HLV chọn "bỏ khỏi danh sách" (`js/db.js:56`) phát op
`delRegistration` → `DELETE from registrations` (`js/supabase.js:357`). Bốn trigger kia chỉ
bắt INSERT/UPDATE nên thao tác này im lặng tuyệt đối và sĩ số trong kênh lệch hẳn với app.

**Chặn cascade:** hàm `socchat_notify_reg_del()` bỏ qua khi dòng `players` (hoặc `events`)
đã biến mất, vì xoá một cầu thủ cascade xuống mọi dòng đăng ký của họ — không chặn thì xoá
người có 10 trận là 10 tin dội vào kênh.

**Vì sao `is distinct from` chứ không `<>`:** `events.cancelled` là `boolean` **nullable**
(`01_schema.sql:27`) và `us`/`them` mặc định NULL. `NULL <> true` cho kết quả NULL →
WHEN coi như sai → trigger không bao giờ bắn cho lần huỷ đầu tiên.

**Vì sao `events` chỉ AFTER UPDATE, không INSERT:** dòng `events` do `t_ensure_event`
tạo hộ khi có người đăng ký đầu tiên (`01_schema.sql:104`), lúc đó `cancelled`/`us`/`them`
đều NULL. Bắn ở INSERT là báo một sự kiện đã được tin đăng ký nói rồi.

**Vì sao hai trigger riêng trên `events` thay vì một:** mỗi mối quan tâm có WHEN riêng và
sinh một tin riêng. Nếu một lệnh UPDATE đổi cả `cancelled` lẫn tỷ số thì bắn hai tin —
đúng, vì đó là hai tin khác nhau. Thực tế `setCancelled` và `setEventResult`
(`js/db.js:60,65`) là hai thao tác tách biệt nên trường hợp này gần như không xảy ra.

### Chặn theo ngày trận

| Nhóm | Điều kiện | Lý do |
|---|---|---|
| `reg_*`, `cancel`, `uncancel` | `new.date >= (now() at time zone 'Asia/Ho_Chi_Minh')::date` | Không báo thay đổi của trận đã qua |
| `score` | `new.date >= (now() at time zone 'Asia/Ho_Chi_Minh')::date - 7` | Cho phép nhập bù kết quả muộn, nhưng một lần nhập bù hàng loạt kết quả cũ không bắn hàng chục tin |

### Thân hàm: ba lớp (mẫu cho `registrations`)

Ba hàm xếp chồng: nhánh thoát dùng chung, hàm gửi dùng chung, rồi hàm trigger riêng từng bảng.

**1. `socchat_skip()` — nhánh thoát chung**

```sql
create or replace function public.socchat_skip() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is null or coalesce(auth.role(), '') = 'service_role'
$$;
```

**2. `socchat_post(payload jsonb)` — đọc Vault, gửi, nuốt lỗi**

```sql
create or replace function public.socchat_post(payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text;
begin
  select decrypted_secret into k
    from vault.decrypted_secrets where name = 'socchat_sr_key';
  if k is null then return; end if;

  perform net.http_post(
    url     := 'https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/socchat',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || k),
    body    := payload || jsonb_build_object('op', 'event'),
    timeout_milliseconds := 5000);
exception when others then
  raise warning 'socchat_post thất bại: %', sqlerrm;
  return;
end $$;
```

`security definer` là **bắt buộc**: `vault.decrypted_secrets` không cấp cho
`authenticated`. Hàm chỉ chứa **tên** secret, không chứa giá trị.

**Khối `exception` là bắt buộc.** AFTER trigger mà ném lỗi sẽ **cuốn ngược lệnh ghi của
cầu thủ**: tin chat hỏng không được làm việc đăng ký thất bại. Vì vậy chỉ `raise warning`
vào log Postgres, không `raise exception`.

**3. `socchat_notify_reg()` — hàm trigger**

```sql
create or replace function public.socchat_notify_reg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.socchat_skip() then return null; end if;
  if new.date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then return null; end if;

  perform public.socchat_post(jsonb_build_object(
    'kind',    case when new.status = 'yes' then 'reg_yes' else 'reg_no' end,
    'date',    new.date,
    'pid',     new.pid,
    'byAdmin', public.is_admin() and new.pid is distinct from public.current_pid()));
  return null;
end $$;
```

`return null` vì đây là trigger AFTER — giá trị trả về bị bỏ qua.

---

## §4. Edge Function: op `event`

Thêm vào `supabase/functions/socchat/index.ts` sẵn có, **không** tạo function mới:
một secret, một lần deploy, và dùng lại `ctxOf`/`fmtDate`/`oneLine`/`postSocchat`/
`redact` đã viết và đã qua review.

**Payload:** `{ op: "event", kind, date, pid?, byAdmin?, us?, them? }`
`pid`/`byAdmin` chỉ cho `reg_*`; `us`/`them` chỉ cho `score`.
**`kind`:** `reg_yes` | `reg_no` | `reg_del` | `cancel` | `uncancel` | `score`
**Phân quyền:** chỉ `isCron` (bearer = `SERVICE_ROLE_KEY`), y như `op=cron`. Người dùng
app không gọi được.

**Luồng:** kiểm `kind`/`date` hợp lệ → `ctxOf(date)` → dựng nội dung → `postSocchat()`
→ trả `{ result }` (hoặc `{ skipped: true }` khi bỏ qua). **Không** đi qua `claim()`/`deliver()`: sổ `socchat_sent` khoá
`(date, kind)` chỉ hợp với tin một-lần-một-tuần, còn sự kiện thì nhiều lần mỗi tuần.

**Sĩ số lấy từ `ctxOf`, không do trigger tính.** Tính trong SQL là nhân bản luật xếp
suất và thứ tự `t` sang Postgres — đúng thứ `CLAUDE.md` cấm, vì đổi lịch mà sửa một bên
là lệch ngay.

**Tỷ số đi theo payload, không đọc lại từ DB.** `ctxOf()` chỉ `select cancelled` từ
`events` (`index.ts:193`) nên không có `us`/`them`. Cho trigger gửi kèm vừa tránh phải
sửa `ctxOf` (đang dùng chung với tin nhắc lịch), vừa bảo đảm tin khớp đúng lần đổi đã
kích hoạt nó — nếu tỷ số bị sửa tiếp trước khi Edge Function chạy, đọc lại DB sẽ cho ra
con số của lần sau.

**Nếu `pid` không có trong `ctx.names`** (cầu thủ đã bị xoá) → bỏ qua, không đăng tin.

**Tên cầu thủ phải qua `oneLine()`.** Đây là kiểm soát bảo mật, không phải thẩm mỹ:
`\n` là ký tự cấu trúc duy nhất của tin Socchat, nên một cái tên chứa xuống dòng có thể
giả mạo thêm một dòng tin.

---

## §5. Mẫu tin

```
✅ Nam đăng ký · Thứ ba 29/12 · 8/12 đã chốt
❌ Nam báo nghỉ · Thứ ba 29/12 · 7/12 đã chốt
✅ Nam đăng ký · Thứ ba 29/12 · vào DS chờ #2
✅ HLV đăng ký hộ Nam · Thứ ba 29/12 · 8/12 đã chốt
❌ HLV báo nghỉ hộ Nam · Thứ ba 29/12 · 7/12 đã chốt
❌ HLV bỏ Nam khỏi danh sách · Thứ ba 29/12 · 7/12 đã chốt

🚫 HUỶ TRẬN
Thứ ba, 29/12/2026 · 18:00 · Sân bóng La Thành

✅ TRẬN ĐẤU MỞ LẠI
Thứ ba, 29/12/2026 · 18:00 · Sân bóng La Thành

⚽️ KẾT QUẢ · Thứ ba, 29/12/2026
Thắng 3 - 2 trước Android đáng ghét
```

Tin kết quả dùng **Thắng / Hoà / Thua** suy từ `us` vs `them` thay vì in tên đội.
Lý do: in "iOS ❤︎ 3 - 2 …" đòi thêm hằng số `TEAM.short` vào Edge Function, tạo bản
sao thứ hai của `js/config.js:2`. Dạng "Thắng 3 - 2 trước <đối thủ>" rõ nghĩa hơn mà
chỉ dùng `SCHED.opponent` đã có sẵn.

Định dạng tuân thủ §1 của spec 2026-12-22: Socchat **không** render markdown/HTML,
chỉ `\n` có tác dụng.

---

## §6. Bảo mật

- URL webhook Socchat (mang token trong query string) **chỉ** nằm trong secret
  `SOCCHAT_WEBHOOK_URL`. Trigger không biết nó, `11_socchat_events.sql` không chứa nó.
- Khoá `service_role` vào trigger qua **tên** secret Vault, không bao giờ là giá trị.
- `11_socchat_events.sql` **không có chỗ trống nào phải thay**. URL dự án là công khai
  (`js/config.js:65`, repo public) nên để nguyên như `10_socchat_cron.sql:41`; còn khoá thì
  lấy từ Vault do `10` tạo. Nhờ vậy file chạy lại được nhiều lần và commit được nguyên trạng
  — khác `10_socchat_cron.sql`, nơi `<SERVICE_ROLE_KEY>` buộc phải thay tay trước khi chạy.
- Mọi thông điệp lỗi trong Edge Function đi qua `msg()`/`redact()`.
- `op=event` chỉ `isCron` gọi được; app của cầu thủ không chạm tới.
- Tên cầu thủ qua `oneLine()` trước khi nối vào tin.
- **`revoke all on function` cho `socchat_post(jsonb)` và `socchat_skip()`** khỏi
  `public, anon, authenticated`. PostgREST phơi mọi function trong schema `public` thành
  endpoint RPC và `02_rls.sql` không revoke execute trên function, nên thiếu revoke là cầu
  thủ đã đăng nhập giả mạo được tin trong kênh đội. (Các hàm `*_notify_*` trả về `trigger`
  nên không cần.)

---

## §7. Đã cân nhắc và cố ý KHÔNG làm

- **Chống trùng / thử lại.** pg_net bắn-rồi-quên. Socchat sập thì mất tin đó. Thêm sổ
  và cơ chế thử lại sẽ kéo theo nguy cơ đăng đôi, mà đây là tin tán gẫu — chủ repo đã
  chọn chấp nhận mất tin.
- **Gộp tin / giới hạn tần suất.** Chủ repo chọn "mỗi thay đổi một tin", biết rõ đánh
  đổi là ~24 tin/tuần vào kênh chung.
- **Báo khi người ở DS chờ được lên đá chính.** Trigger chỉ bắn cho người vừa huỷ;
  muốn biết ai được lên phải dựng lại thứ tự trước thay đổi. Là phần mở rộng sạch sẽ
  cho sau này, không nằm trong phạm vi lần này.
- **Báo khi `events.note` hoặc đội hình đổi.** Không được yêu cầu.
- **Đụng vào `js/`.** Tính năng này hoàn toàn phía server.

### Điểm yếu đã biết: sĩ số có thể lệch khi hai người bấm cùng lúc

pg_net chạy bất đồng bộ — trigger chỉ xếp hàng, Edge Function đọc DB sau đó. Hai người
đăng ký cách nhau vài mili-giây thì cả hai lượt gọi đều đọc trạng thái *sau cả hai*, nên
hai tin cùng ghi "8/12" thay vì "7/12" rồi "8/12". Chữa được bằng cách để trigger tự tính
sĩ số, nhưng cái giá là nhân bản luật xếp suất sang SQL (xem §4). Chọn chịu lệch hiếm.

---

## §8. Nghiệm thu thủ công

Edge Function và cron của spec 2026-12-22 **chưa deploy**, nên hai tính năng lên cùng
một lần. Thứ tự:

1. Chạy `09_socchat.sql`, `10_socchat_cron.sql`, rồi `11_socchat_events.sql`.
2. Deploy `socchat` (Verify JWT **OFF**) với bản `index.ts` trên đĩa đã có op `event`.
3. `op=whoami` phải trả `"caller":"cron"` trước khi đi tiếp.
4. Trong app: đăng ký một suất → kênh phải nhận `✅ … · n/12 đã chốt` trong vài giây.
5. Huỷ chính suất đó → nhận `❌ …` với sĩ số giảm 1.
6. HLV báo nghỉ hộ một cầu thủ khác → tin phải ghi **HLV báo nghỉ hộ**.
7. Nhập tỷ số → nhận tin `⚽️ KẾT QUẢ`. Sửa lại tỷ số → nhận tin thứ hai (đúng thiết kế).
8. Huỷ trận → `🚫 HUỶ TRẬN`. Mở lại → `✅ TRẬN ĐẤU MỞ LẠI`.
9. Bấm Lưu ở form kết quả mà **không sửa gì** → **không** được có tin nào.
10. HLV chọn "bỏ khỏi danh sách" một cầu thủ → nhận `❌ HLV bỏ <tên> khỏi danh sách`, sĩ số giảm 1.
11. **Xoá hẳn một cầu thủ** đang có đăng ký ở trận tương lai → **không** được có tin nào.
    Đây là bài kiểm chặn cascade và là ca duy nhất chưa kiểm bằng máy (Docker tắt). Nếu kênh
    dội nhiều tin thì tắt `t_socchat_reg_del` rồi báo lại.
12. Chạy lại `03_seed.sql` → **không** được có tin nào (nhánh `auth.uid() IS NULL`).
13. Kiểm lỗi: `select status_code, left(content,200), created
    from net._http_response order by created desc limit 10;`
