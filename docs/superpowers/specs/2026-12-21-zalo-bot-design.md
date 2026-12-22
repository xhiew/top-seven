# Thiết kế — Bot Zalo nhắc lịch & đăng ký

Ngày: 2026-12-21 · Nhánh: `feature/zalor-bot`

Bot Zalo làm **5 việc** cho cầu thủ, ngay trong chat riêng với bot:

1. **Liên kết** tài khoản app với tài khoản Zalo
2. **Xem lịch** 3 buổi đá gần nhất kèm trạng thái của chính mình
3. **Đăng ký / huỷ đăng ký** buổi đang mở
4. **Huỷ liên kết**
5. Nhận **tin nhắc lịch tự động** và **thông báo khi admin huỷ / khôi phục trận**

Thiết kế này soi gương bot Telegram đã có (`docs/superpowers/specs/2026-12-11-telegram-bot-design.md`),
nhưng **không dùng chung bảng, không dùng chung Edge Function** — xem §2.

---

## 1. Ràng buộc từ Zalo Bot API

Nguồn: <https://bot.zaloplatforms.com/en/docs/> (đọc ngày 2026-12-21).

Zalo Bot API **thiếu 4 thứ mà bot Telegram đang dựa vào**. Đây là lý do gốc của gần
như mọi khác biệt trong thiết kế này, nên ghi lại thành bảng để sau này không ai đi
tìm lại:

| | Telegram | Zalo |
|---|---|---|
| Deep link mang payload | `t.me/<bot>?start=<token>` | **không có** → phải dán mã vào chat (§3) |
| Nút bấm / callback query | `inline_keyboard` + `answerCallbackQuery` | **không có** → lệnh text (§4) |
| Sửa tin đã gửi | `editMessageText` | **không có** → trả lời bằng tin mới (§5) |
| Menu gợi ý lệnh | BotFather `/setcommands` | **không có** → bot tự dạy trong tin `help` |
| Kiểu `chat_id` | `bigint` | **`text`** — vd `"6ede9afa66b88fe6d6a9"` |

Những thứ Zalo **có** và thiết kế này dùng:

- Base URL `https://bot-api.zaloplatforms.com/bot<ZALO_BOT_TOKEN>/<method>` — token nằm
  trong **path**, không có header auth. Tên method phân biệt hoa thường.
- Phản hồi bọc trong `{ ok, result, description, error_code }` — giống Telegram.
- `sendMessage` với `chat_id` (String), `text` (**1–2000 ký tự**), `parse_mode`
  (`markdown` | `html`).
- `setWebhook` với `url` (HTTPS, không nhận localhost/IP riêng) và `secret_token`
  (**bắt buộc**, 8–256 ký tự). Zalo gửi lại giá trị đó ở header
  **`X-Bot-Api-Secret-Token`** trên mọi update.
- Update dạng `{ event_name, message }`. Lệnh text đến với
  `event_name: "message.text.received"` và `message.{ message_id, date, message_type,
  from: { id, display_name, is_bot }, chat: { id, chat_type }, text }`.
  `chat_type` là `PRIVATE` hoặc `GROUP` (GROUP đang beta).
- `getMe` trả `{ id, account_name, account_type, can_join_groups }`.

### Hai điều docs KHÔNG nói, phải tự phòng

- **Hạn ngạch tin nhắn theo tháng, không công bố con số.** `sendMessage` ghi rõ "mỗi
  lần gọi tính vào hạn ngạch tháng", lỗi `429` = hết quota. Ước lượng của đội:
  15 người × 3 mốc nhắc × ~4 buổi/tháng ≈ **180 tin/tháng** cộng tin trả lời lệnh.
  §6 nói cách cắt bớt mốc nhắc nếu đụng trần.
- **Bot không có username công khai để tìm kiếm.** `getMe` chỉ trả `account_name`
  kiểu `bot.VDKyGxQvc`, docs không mô tả cách người dùng cuối tìm ra bot. Vì vậy
  `ZALO.chatLink` trong `js/config.js` **để trống** cho tới khi tạo bot xong và biết
  link thật; app phải chạy đúng cả khi nó còn trống (§7).

### Mã lỗi đáng xử lý

| Mã | Nghĩa | Bot làm gì |
|---|---|---|
| `401` | token sai / đã reset | log, không ngắt liên kết |
| `410` | `chat_id` không hợp lệ | **ngắt liên kết** (`chat_id = null`) |
| `422` | bot không được phép nhắn vào chat này | **ngắt liên kết** |
| `429` | hết hạn ngạch tháng | log to, dừng lượt cron |
| `423` | nội dung bị chặn vì từ ngữ nhạy cảm | log kèm `date`+`pid`, bỏ qua người đó |

`410`/`422` là tương đương của `403` bên Telegram (người dùng chặn bot): gửi mãi cũng
vô ích nên nhả liên kết luôn, không thì mỗi lượt cron tốn một request và một dòng log.

---

## 2. Kiến trúc — tách hẳn khỏi Telegram

### Vì sao tách

Hai bot có **định danh chat khác kiểu** (`text` vs `bigint`), **khác bộ lệnh**, và
hạn ngạch tính riêng. Nhét chung một bảng thì `chat_id` phải thành `text` cho cả hai
(đổi kiểu cột của bảng đang chạy thật), và mọi truy vấn phải thêm điều kiện
`platform = '...'`. Một cầu thủ cũng có thể muốn dùng cả hai bot cùng lúc — bảng chung
với khoá chính `pid` thì không làm được. Tách ra là rẻ hơn.

Cái giá của việc tách: §9.

### File mới

> ⚠️ `supabase/` và `bot-zalo/` **đều nằm trong `.gitignore`** nên các file dưới đây
> **không vào repo** — đúng tiền lệ của `bot-telegram/`. Clone mới sẽ không có chúng;
> ai cần thì copy tay. Chỉ file spec này và kế hoạch triển khai được commit.

| File | Việc |
|---|---|
| `supabase/07_zalo.sql` | 2 bảng, grants, RLS |
| `supabase/08_zalo_cron.sql` | pg_cron job `zalo_cron` |
| `supabase/functions/zalo/index.ts` | Edge Function — **tắt Verify JWT** khi deploy |
| `bot-zalo/README.md` | tài liệu các bước tạo bot + deploy (§8) |
| `bot-zalo/secrets.md` | `ZALO_BOT_TOKEN`, `ZALO_WEBHOOK_SECRET` thật |

### Bảng

```sql
create table public.zalo_links (
  pid       text primary key references public.players(pid) on delete cascade,
  chat_id   text unique,        -- TEXT, không phải bigint. NULL = chưa liên kết / đã ngắt
  code      text unique,        -- mã base64url 32 ký tự, dùng 1 lần, NULL sau khi liên kết
  code_exp  timestamptz,
  linked_at timestamptz
);

create table public.zalo_sent (
  date    date not null,
  pid     text not null references public.players(pid) on delete cascade,
  kind    text not null check (kind in ('open','nudge','today','cancelled','restored')),
  sent_at timestamptz not null default now(),
  primary key (date, pid, kind)
);
```

Hai quyết định bê nguyên từ `05_telegram.sql`, cùng lý do:

- **Client KHÔNG ghi `zalo_links`.** Mã do Edge Function sinh, `chat_id` do webhook
  đặt — cả hai là `service_role`. Cho client upsert thì PostgREST sinh
  `INSERT ... ON CONFLICT DO UPDATE` chạm cả `chat_id`, và phải thêm một trigger canh
  cột kiểu `t_players_guard` để tài khoản bị chiếm không trỏ `chat_id` sang người
  khác mà dội tin vào họ. Không cho ghi thì không cần canh.
- **`zalo_sent.date` cố ý KHÔNG có FK sang `events`.** Tin `open` gửi khi *chưa* ai
  đăng ký, mà dòng `events` chỉ xuất hiện khi có người đăng ký (`ensure_event`). Có
  FK thì tin đầu tiên của mỗi buổi không bao giờ gửi được.

### Quyền & RLS

```sql
revoke all on public.zalo_links, public.zalo_sent from anon, authenticated;

-- authenticated chỉ cần biết "mình đã kết nối chưa" → 2 cột, KHÔNG có chat_id
-- (chat_id là danh tính Zalo của người ta) và KHÔNG có code (mã liên kết còn sống).
grant select (pid, linked_at) on public.zalo_links to authenticated;

grant select, insert, update, delete on public.zalo_links to service_role;
grant select, insert, update, delete on public.zalo_sent  to service_role;

alter table public.zalo_links enable row level security;
alter table public.zalo_sent  enable row level security;

create policy zl_links_read on public.zalo_links for select to authenticated
  using (pid = public.current_pid());
-- zalo_sent: KHÔNG policy nào → chỉ service_role (bỏ qua RLS) nhìn thấy.
```

### Các `op` của Edge Function

Function có **3 nhánh người gọi**, phân biệt y như `telegram/index.ts`:

1. **Webhook Zalo** — nhận ra nhờ có header `X-Bot-Api-Secret-Token`. Không có
   `Authorization`, nên phải tắt Verify JWT.
2. **pg_cron** — `Authorization: Bearer <service_role key>`, so bằng `eqConst`.
3. **App** — `Authorization: Bearer <access_token của GoTrue>`.

| `op` | Ai gọi được | Việc |
|---|---|---|
| `link` | app (cầu thủ) | sinh mã 192 bit, trả `{ code, exp }` |
| `unlink` | app (cầu thủ) | xoá `chat_id`/`linked_at`/`code` của chính mình |
| `cancelled` / `restored` | app, **chỉ `role = "admin"`** | gửi tin huỷ / khôi phục cho cả đội |
| `cron` | **chỉ pg_cron** | chạy một lượt nhắc lịch |
| `whoami` | app hoặc pg_cron | chẩn đoán: trả `{ caller, account, keySource, links }`, **không bao giờ trả giá trị khoá** |

`op:"cron"` chặn cả admin: không có lý do để bấm tay, và tránh lỡ tay thành gửi hàng
loạt. `op:"link"`/`"unlink"` chặn pg_cron (không có `pid` để thao tác).

`anon` **không có quyền gì** trên 2 bảng này. Hệ quả bắt buộc ở client: `tables()`
trong `js/supabase.js` phải bỏ `zalo_links` khi chưa đăng nhập, không thì Postgres
trả `42501` (PostgREST gói thành HTTP 401) và làm chết **cả lượt load** → màn đăng
nhập trắng.

`service_role` bỏ qua RLS **nhưng không bỏ qua GRANT**, và project Supabase mới không
auto-grant cho role nào trên bảng mới. `02_rls.sql` chỉ cấp `players`/`events`/
`registrations` cho `anon`/`authenticated`; `05_telegram.sql` đã cấp thêm cho
`service_role` nên `07_zalo.sql` **không cần lặp lại** — nhưng phải ghi rõ là nó
*phụ thuộc* vào `05_telegram.sql` đã chạy, để ai chạy thiếu file còn lần ra.

---

## 3. Luồng liên kết — mã 192 bit, copy-paste

Zalo không có deep link mang payload nên app không thể tự đẩy token sang bot. Cầu thủ
phải tự mang một bí mật từ app sang chat.

Mã ngắn gõ tay được (6 ký tự ≈ 30 bit) đã bị **loại**: 30 bit là bí mật *đoán được*,
và bảo vệ nó thì phải thêm cơ chế đếm số lần gõ sai — tức là thêm một mặt tấn công
mới để bù cho entropy thiếu. Chọn **mã mạnh ngang token Telegram** rồi chịu phiền
copy-paste thì đơn giản hơn và không phải canh gì cả.

### Mã

- **24 byte từ `crypto.getRandomValues` → base64url → 32 ký tự = 192 bit**, y hệt
  `telegram_links.token`. Không cần bảng chữ riêng, không chia dư nên không lệch phân bố.
- Hạn **10 phút** (`code_exp`), **dùng một lần** (`code = null` ngay sau khi liên kết).
- Chuẩn hoá khi so khớp: **chỉ `trim()` khoảng trắng hai đầu**.

> ⚠️ **Bẫy: base64url CÓ dùng `-` và `_`, và CÓ phân biệt hoa thường.**
> Tuyệt đối không upper-case và không strip dấu `-` khi chuẩn hoá — làm thế là **phá
> hỏng mã hợp lệ** và cầu thủ nhận "mã hết hạn" trong khi mã còn sống. Đây là điểm
> khác hẳn mã base32: §4 nói lệnh không phân biệt hoa thường, nhưng điều đó **chỉ áp
> dụng cho từ lệnh (`link`), không áp dụng cho tham số mã**. Tách 2 bước rõ ràng:
> lower-case từ lệnh trước, rồi mới lấy phần còn lại của dòng làm mã **nguyên văn**.

Lưu **plaintext**, giống `telegram_links.token`: đây là mã một lần sống 10 phút chứ
không phải mật khẩu, client không có quyền đọc cột `code`, và băm nó thì mất khả năng
tra cứu bằng một câu `where code = ...`.

**Đoán mò bất khả thi:** 2¹⁹² tổ hợp — không cần thêm đếm số lần gõ sai, không cần
khoá tạm. Mã sai thì bot trả lời chung chung, **không tiết lộ mã đó của ai** và không
nói mã tồn tại hay không.

### Các bước

1. Cầu thủ: app → **Tài khoản** → **Kết nối Zalo** → app gọi Edge Function `op:"link"`
2. Function lấy `pid` **từ DB theo `auth.uid()`** của token (không bao giờ tin field
   trong body), sinh mã, upsert `zalo_links` theo `on_conflict=pid`, trả về `{ code, exp }`
3. App mở sheet: **nút Sao chép là thao tác chính** (mã 32 ký tự không ai gõ lại được),
   bên dưới hiện mã dạng `<code>` cho người ta thấy đã copy đúng thứ, kèm **giờ hết hạn**
   (`Hết hạn lúc 14:32` — không phải đếm ngược: đỡ một `setInterval` phải dọn, mà mã
   sống 10 phút thì biết giờ là đủ) và hướng dẫn
   *"Mở Zalo → chat với bot → dán: `link <mã vừa copy>`"*.
   Nút Sao chép chép **cả chữ `link ` đằng trước** — dán một phát là thành câu lệnh
   hoàn chỉnh, cầu thủ không phải tự gõ thêm gì.
4. Cầu thủ dán vào chat riêng với bot
5. Webhook khớp mã → nếu `chat_id` này đang gắn người khác thì **nhả ra trước** (cột
   `unique`, không nhả thì UPDATE sau vi phạm ràng buộc) → đặt `chat_id`, `linked_at`,
   xoá `code`/`code_exp` → bot trả lời *"Đã kết nối với **Hùng** ✅"*

**Chat nhóm:** `link` gửi trong `chat_type: "GROUP"` bị từ chối kèm lời nhắc nhắn
riêng. Gắn một cầu thủ vào chat nhóm thì ai trong nhóm cũng `register` thay người đó.

**Admin không liên kết được:** HLV Trưởng có `accounts.pid = NULL` (không có dòng
`players`) nên không có `zalo_links`. Cố ý — tin nhắc là chuyện của cầu thủ. Function
trả lỗi rõ ràng thay vì 500.

---

## 4. Bộ lệnh

Nhận **có hoặc không có dấu `/`**, **không phân biệt hoa thường** — nhưng chỉ ở *từ
lệnh*, không ở tham số: mã của `link` là base64url nên phải giữ **nguyên văn** (§3).
Zalo không có menu gợi ý lệnh nên bot phải dễ tính và phải tự dạy.

| Lệnh | Việc | Cần liên kết? |
|---|---|---|
| `link <CODE>` | liên kết tài khoản app với Zalo | không |
| `schedule` | 3 buổi gần nhất + trạng thái của bạn — **gói trong 1 tin** | có |
| `register` | đăng ký **đi** buổi đang mở | có |
| `unregister` | báo **không đi** buổi đang mở | có |
| `unlink` | ngắt liên kết | có |
| `help` | hướng dẫn, liệt kê 5 lệnh trên | không |

**Không có alias.** Mỗi việc đúng một tên.

**Mọi text không khớp lệnh nào đều rơi vào tin `help`** — đây không phải alias mà là
nhánh mặc định. Zalo không có menu gợi ý lệnh, nên gõ sai mà nhận câu "không hiểu" là
cụt đường; phải thấy ngay danh sách lệnh.

### Hai chỗ tên lệnh dễ gây hiểu nhầm, tin `help` phải nói rõ

- **`unregister` ghi `status = "no"`, KHÔNG xoá câu trả lời.** Giống hệt nút
  "❌ Không đi" của app: đội vẫn thấy bạn *đã trả lời là không đi*, chứ không phải
  *chưa trả lời*. Phân biệt này quan trọng vì mốc nhắc `nudge` chỉ gửi cho người chưa
  trả lời. Tin `help` ghi thẳng: *"`unregister` — Báo không đi buổi tới"*.
- **`link` là nối tài khoản, `register` là đăng ký đá.** Hai chữ này dễ lẫn trong
  tiếng Anh, nên tin `help` và sheet trong app đều mô tả bằng tiếng Việt kèm ví dụ.

### `register` / `unregister` không cần tham số ngày

`openDaysBefore = 5` ngày trừ `closeHoursBefore = 6` giờ **< 7 ngày** của lịch tuần,
nên **luôn có đúng 0 hoặc 1 buổi đang mở đăng ký**.

Function vẫn quét `upcoming(2)` rồi lấy **buổi đang mở sớm nhất**, và **luôn nói rõ
ngày** trong câu trả lời. Không hard-code "buổi kế tiếp": nếu sau này ai đổi
`openDaysBefore` lên > 7 thì 2 buổi cùng mở, và cách này vẫn cho kết quả xác định
(buổi gần nhất) chứ không im lặng chọn nhầm — câu trả lời có ngày nên người đọc phát
hiện ngay.

Không buổi nào mở thì trả lời theo đúng lý do, **thứ tự ưu tiên như bot Telegram**
(huỷ trận nói trước vì là lý do mạnh nhất):

1. `⚠️ Trận <ngày> đã bị huỷ.`
2. `Chưa mở đăng ký. Buổi <ngày> mở từ <dd/mm>.`
3. `Đã quá giờ khoá đăng ký buổi <ngày> (khoá trước giờ đá 6 tiếng).`

### Ghi đăng ký

Giống hệt bot Telegram:

- **Bấm lại đúng trạng thái đang có thì KHÔNG ghi.** Ghi lại `t` sẽ đẩy người đã chốt
  xuống cuối hàng (app cũng chặn việc này). Trả lời xác nhận trạng thái hiện tại.
- **`t` PHẢI do function đặt** (`t: Date.now()`): `t_reg_guard` có nhánh thoát cho
  `service_role` nên nó **không** điền hộ, mà `domain.js` sắp xếp danh sách chốt/chờ
  theo `t`. Để trống là mất thứ tự.
- Không cần tạo dòng `events` trước — trigger `t_ensure_event` làm hộ.
- Upsert `on_conflict=date,pid` với `Prefer: resolution=merge-duplicates`.

---

## 5. Nội dung tin nhắn

`parse_mode: "html"`. Mọi tên cầu thủ đi qua `esc()` trước khi nối vào chuỗi — **cùng
kỷ luật với `esc()` trong `js/utils.js`**, vì tên là chuỗi người dùng nhập.

### Thẻ một buổi đá

```
Thứ ba, 23/12/2026 · 18:00
Sân bóng La Thành · vs Android đáng ghét
Bạn: chốt (#4/12)
Chốt: 9/12 — Hùng, Nam, ...
Chờ: 1 — Tuấn
```

Tách **số lượng** khỏi **danh sách tên** là cố ý: khi phải cắt cho lọt 2000 ký tự
(dưới đây), bỏ phần tên vẫn giữ được `Chốt: 9/12` — thông tin quan trọng nhất.

Trạng thái của người nhận: `chốt (#n/12)` | `danh sách chờ (#n)` | `không đi` |
`chưa trả lời`. Buổi bị huỷ thì chèn `⚠️ Trận đã bị huỷ` ngay dưới dòng sân.

### `schedule` — 3 buổi trong **một** tin

Khác bot Telegram (gửi 3 tin vì mỗi tin cần bộ nút riêng). Zalo không có nút, mà mỗi
`sendMessage` tốn một suất hạn ngạch → gói lại.

Lấy dư `upcoming(6)` rồi **bỏ buổi đã huỷ**, giữ 3 buổi đầu còn hiệu lực. Chưa có buổi
nào thì *"Chưa có buổi nào trong lịch."*

**Chặn giới hạn 2000 ký tự:** 3 thẻ đầy đủ ≈ 750 ký tự với đội 15 người, còn rất nhiều
chỗ. Nhưng độ dài phụ thuộc số cầu thủ và độ dài tên nên **function phải tự cắt**: nối
xong, nếu vượt 1900 ký tự thì bỏ dần danh sách tên (giữ lại số lượng `9/12`) từ buổi xa
nhất về gần nhất. Không tự cắt thì Zalo trả `400` và cầu thủ **không nhận được gì cả**.

### Trả lời `register` / `unregister`

Không sửa được tin đã gửi nên **không vẽ lại cả thẻ** — trả lời ngắn, có ngày và vị trí
mới:

```
Thứ ba 23/12 — đã ghi: đi đá ⚽️ (chốt #4/12)
```

Vào danh sách chờ thì nói rõ `(danh sách chờ #2)`, để không ai tưởng mình đã chốt.

### Tin nhắc & tin huỷ/khôi phục

Tiêu đề + thẻ buổi đá, và vì **không có nút** nên kết thúc bằng dòng hướng dẫn:

> Trả lời **register** hoặc **unregister**

Dòng này chỉ xuất hiện khi buổi đó **đang mở đăng ký** — đây là thứ thay thế cho việc
Telegram ẩn/hiện `inline_keyboard` theo `regOpenNow()`.

| `kind` | Tiêu đề |
|---|---|
| `open` | ⚽️ **Mở đăng ký!** |
| `nudge` | ⏰ **Mai đá rồi**, chưa thấy bạn trả lời. |
| `today` | 📣 **Chiều nay đá nhé!** |
| `cancelled` | ⚠️ **Trận \<ngày\> đã bị huỷ** |
| `restored` | ✅ **Trận \<ngày\> đã được khôi phục** |

Tiêu đề `cancelled`/`restored` chọn theo **trạng thái thật trong DB** (cùng nguồn với
thẻ bên dưới), không theo `kind` của request: DB chưa khớp thì tiêu đề và thẻ không
được nói ngược nhau. `kind` chỉ quyết định dòng sổ `zalo_sent`.

---

## 6. Nhắc lịch tự động & thông báo huỷ trận

### Cron

pg_cron chạy **15 phút/lần** gọi `op:"cron"`. Mỗi mốc có **cửa sổ** `[at, until)`: vào
cửa sổ thì gửi cho ai chưa có dòng trong `zalo_sent`.

| `kind` | Mốc (giờ VN) | Cửa sổ đóng | Gửi cho |
|---|---|---|---|
| `open` | 09:00 ngày mở đăng ký (trước buổi đá 5 ngày) | `deadline(k)` | mọi người đã liên kết |
| `nudge` | 17:00 hôm trước buổi đá | `deadline(k)` | chỉ ai **chưa trả lời** |
| `today` | 09:00 ngày đá | `kickoff(k)` | chỉ ai **đã báo đi** (gồm danh sách chờ) |

Cửa sổ rộng là **cố ý**: một lượt cron trượt (function lỗi, `pg_net` nghẽn) thì lượt
sau gửi bù, và sổ `zalo_sent` lo chuyện không gửi trùng.

**Vì sao quét 15 phút chứ không khai 3 job theo giờ cố định:** cả 3 mốc suy ra từ
`SCHEDULE`. Khai 3 job là nhân bản lịch sang cron — đổi lịch đá mà quên sửa là nhắc
sai. Quét định kỳ thì function tự tính mốc.

**Giành suất trước khi gửi** (`on_conflict` + `resolution=ignore-duplicates` +
`return=representation`, mảng rỗng = đã có người giữ): hai lượt cron chồng nhau không
thể cùng gửi cho một người. Gửi hỏng thì **nhả suất** để lượt sau thử lại; nếu cả bước
nhả cũng hỏng thì người đó mất tin nhắc này — đánh đổi đã chọn, vì tin trùng gửi cho
cả đội còn khó chịu hơn một tin nhắc bị lỡ.

Chỉ quét `upcoming(2)` — mốc sớm nhất (`open`) chỉ cách buổi đá 5 ngày. Bỏ qua buổi
`cancelled`.

**Nếu đụng hạn ngạch tháng (`429`):** dừng lượt cron ngay, log to. Cách cắt giảm theo
thứ tự ưu tiên, ghi trong `bot-zalo/README.md`: bỏ `open` trước (ít giá trị nhất, vì
`nudge` đã vét người chưa trả lời), rồi `today`.

### Huỷ / khôi phục trận

`op:"cancelled"` / `op:"restored"`, **chỉ admin** — `role` lấy từ DB theo `auth.uid()`,
không bao giờ tin field trong body. App gọi **sau** khi đã ghi thành công và `flush()`.

Xoá cả hai dòng `kind in ('cancelled','restored')` của ngày đó trước khi gửi: huỷ →
khôi phục → huỷ lần nữa thì khoá `(date, pid, kind)` sẽ chặn lần huỷ thứ hai **trong
im lặng**.

`js/views/event.js` gọi **cả hai bot** qua `Promise.allSettled` và gộp thành **một
toast lỗi** — không bắn 2 toast chồng nhau. Không `await`: tin nhắn không được chặn
điều hướng.

---

## 7. Sửa ở client

| File | Sửa gì |
|---|---|
| `js/config.js` | thêm `export const ZALO = { chatLink: "" }` |
| `js/supabase.js` | gộp `callTelegram` → `callFn(name, body)`; thêm `zaloCode` / `zaloUnlink` / `zaloNotify`; `tables()` thêm `zalo_links` |
| `js/db.js` | re-export 3 hàm (và bản `json` ném lỗi / no-op) |
| `js/schema.js` | `d.zalo[pid] = true` từ `zalo_links` |
| `js/views/account.js` | dòng "Kết nối Zalo" + sheet với nút Sao chép |
| `js/views/event.js` | gọi thêm `zaloNotify` cạnh `tgNotify` |

### `ZALO.chatLink` để trống

Docs Zalo không mô tả cách người dùng cuối tìm ra bot (§1). Sheet liên kết phải chạy
đúng cả khi `chatLink` còn trống: có link thì hiện nút **Mở Zalo**, không có thì chỉ
hiện mã + hướng dẫn chữ. Không được để app vỡ vì một hằng số chưa điền.

### `zalo_links` là bảng **không bắt buộc**

Giống `telegram_links`: lỗi đọc nó (chưa chạy `07_zalo.sql`, hoặc phiên bị thu hồi →
`42501`) **không được làm đổ cả lượt load** — nó chỉ quyết định chip "Đã kết nối".
Nhưng **phải để lại dấu vết** (`console.warn`): nuốt lỗi im lặng thì chip tự rơi về
"Chưa kết nối" và không ai biết vì sao, trông y như chưa liên kết bao giờ.

### `callFn(name, body)`

`callTelegram` và `callZalo` khác nhau đúng một chuỗi tên function. Gộp thành
`callFn(name, body)` — đây là dọn dẹp **do thay đổi này sinh ra**, không phải refactor
ngoài phạm vi.

---

## 8. Tài liệu `bot-zalo/README.md`

Theo đúng cấu trúc `bot-telegram/README.md`:

| Bước | Nội dung |
|---|---|
| 1 | **Tạo bot**: mở Zalo → tìm OA **Zalo Bot Manager** → menu chat → **Create bot** → mở app **Zalo Bot Creator** → tên bot **phải bắt đầu bằng `Bot`** (vd `Bot iOS FC`) → **Create Bot**. Zalo gửi `ZALO_BOT_TOKEN` dạng `12345689:abc-xyz` **vào tin nhắn Zalo của bạn**. Token không hết hạn cho tới khi tự reset. Lỡ lộ → Zalo Bot Creator → settings → reset. |
| 2 | Sinh `ZALO_WEBHOOK_SECRET`: `openssl rand -hex 32` (Zalo yêu cầu 8–256 ký tự) |
| 3 | Chạy `supabase/07_zalo.sql` trong SQL Editor (**sau** `05_telegram.sql`) + câu kiểm tra |
| 4 | Deploy Edge Function `zalo` (Via Editor), **TẮT Verify JWT**, thêm secrets `ZALO_BOT_TOKEN` / `ZALO_WEBHOOK_SECRET` (tiền tố `ZALO_` là bắt buộc: secrets dùng chung cả project, `BOT_TOKEN` / `WEBHOOK_SECRET` trần là của bot Telegram đang chạy), kiểm bằng `op:"whoami"` |
| 5 | `setWebhook` trỏ vào function, dán `secret_token`, đọc `verification.outcome` trong phản hồi |
| 6 | `pg_cron` + `pg_net`: chạy `08_zalo_cron.sql` (nhớ dán service_role key vào Vault) |
| 7 | Bật ở app: điền `ZALO.chatLink`, test `link` / `schedule` / `register` |
| — | Checklist kiểm tra cuối · Xử lý sự cố · Vận hành (gồm cách cắt mốc nhắc khi đụng quota) |

**Chỗ phải để trống chờ điền:** link/cách cầu thủ mở chat với bot (§1). Bước 7 ghi rõ
là cần xác nhận khi tạo bot thật, không đoán.

**Bước 5 — `setWebhook`** (docs không cho sẵn lệnh, nên README viết hẳn ra):

```bash
curl -X POST "https://bot-api.zaloplatforms.com/bot<ZALO_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/zalo",
       "secret_token":"<ZALO_WEBHOOK_SECRET>"}'
```

Zalo gửi một request thử ngay sau khi lưu. **URL vẫn được lưu kể cả khi verify
thất bại** → phải đọc `result.verification.outcome`, thấy `webhook.ok` mới coi là
xong. Hỏng thì gọi `testWebhook` để thử lại (có **giới hạn số lần mỗi ngày**, lỗi
`426`).

---

## 9. Cái giá đã biết, chấp nhận

**`SCHEDULE` / `REGISTRATION` sẽ có bản sao thứ ba** — `js/config.js`,
`functions/telegram/index.ts`, `functions/zalo/index.ts`. Deno không đọc được
`js/config.js` lúc chạy, và project deploy **Via Editor** trong Dashboard nên chỉ nhận
**một file**, không import chung `_shared/` được. (Tiền lệ cùng kiểu: `EMAIL_DOMAIN`
trong `admin-users/index.ts`.)

Giảm thiểu: comment cảnh báo **to, giống hệt nhau** ở cả 3 file, và một dòng trong
checklist của `bot-zalo/README.md`. **Đổi lịch đá = sửa 3 chỗ.**

Hai khối code gần như trùng nhau giữa `telegram/index.ts` và `zalo/index.ts`: helper
ngày tháng (~40 dòng) và `ctxOf`/`cardOf`. Chấp nhận nhân bản thay vì tìm cách chia sẻ
— ràng buộc deploy một file là thật, và `cardOf` của hai bot **đã khác nhau** (nút vs
dòng chữ hướng dẫn).

---

## 10. Bảo mật

- Webhook: so `X-Bot-Api-Secret-Token` bằng **so sánh thời gian hằng** (`eqConst`).
  `verify_jwt` đã tắt nên đây là **cổng duy nhất** của nhánh webhook.
- Webhook **luôn trả 2xx**, kể cả khi xử lý lỗi bên trong — để Zalo gửi lại thì chỉ
  lặp lại đúng lỗi đó mãi và chặn cả các update sau.
- **Không bao giờ log**: `ZALO_BOT_TOKEN`, mã liên kết, body của update. Lỗi mạng của
  `fetch` mang nguyên URL (có token) trong message → chỉ log **tên lỗi**; chỗ nào buộc
  phải log message thì `.split(BOT).join("***")`.
- Mọi chuỗi người dùng nhập qua `esc()` trước khi nối vào `parse_mode: html`.
- Client **không gửi `pid`**, không ghi `zalo_links`. Function hỏi GoTrue `/auth/v1/user`
  token này là ai (**không tự giải JWT**), rồi tra `accounts.pid`/`role` **từ DB** theo
  `uid`.
- CORS: allowlist đúng 3 origin của app (`https://xhiew.github.io`,
  `http://localhost:8000`, `http://127.0.0.1:8000`). Webhook của Zalo không phải trình
  duyệt nên không cần CORS.
- `42501` → thông điệp lỗi phải **nêu đúng tên bảng vừa bị từ chối** và chỉ thẳng ra
  câu `grant` cần chạy. `service_role` bỏ qua RLS nhưng không bỏ qua GRANT, nhầm hai
  thứ này rất tốn thời gian.

---

## 11. Kiểm thử

Không có test tự động trong repo (PWA tĩnh, zero-dependency). Kiểm bằng tay theo
checklist trong `bot-zalo/README.md`:

**Liên kết** — mã đúng → kết nối; **mã bị đổi hoa/thường → phải báo sai** (chứng minh
không lỡ upper-case, §3); mã có `-` hoặc `_` → vẫn nhận đúng; mã sai → câu chung chung;
mã hết hạn → báo hết hạn;
mã dùng lại lần hai → báo hết hạn; `link` trong chat nhóm → từ chối; admin bấm Kết nối
→ lỗi rõ ràng; `unlink` rồi `schedule` → đòi liên kết lại.

**Đăng ký** — `register` khi đang mở → ghi + trả lời có ngày; `register` lần hai →
không ghi lại (kiểm `t` trong DB **không đổi**); `register` khi chưa mở / đã khoá / đã
huỷ → đúng 3 câu theo thứ tự ưu tiên; người thứ 13 → vào danh sách chờ và câu trả lời
nói rõ.

**Lịch** — `schedule` bỏ qua buổi đã huỷ; đội đông/tên dài → tin **không vượt 2000 ký
tự** (test bằng cách tạm thêm cầu thủ tên dài).

**Nhắc & huỷ** — chạy `op:"cron"` tay 2 lần liên tiếp → lần hai `sent: 0`; admin huỷ
trận → cả đội nhận tin; huỷ → khôi phục → huỷ → **nhận đủ 3 lần**.

**Không hồi quy Telegram** — sau khi deploy, bot Telegram vẫn `/lich` và bấm nút được;
`load()` của app vẫn chạy khi `zalo_links` chưa tồn tại.

---

## 12. Ngoài phạm vi

- Ảnh, sticker, file (`message.image.received` v.v.) → rơi vào tin `help`
- Chat nhóm (Zalo đánh dấu beta; `getMe.can_join_groups` mặc định `false`)
- Xem/sửa thống kê, đội hình, kết quả trận qua bot
- Đổi `BACKEND` sang `json` → `zaloCode` ném lỗi, `zaloNotify` no-op, dòng "Kết nối
  Zalo" **ẩn** (y như dòng Telegram)
