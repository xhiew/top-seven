# Bot Telegram: nhắc lịch, đăng ký, huỷ đăng ký

Ngày: 2026-12-11 · Nhánh: `feature/telegram-bot`

## Mục tiêu

Cầu thủ nhận tin nhắc buổi đá trong chat riêng với bot Telegram và **đăng ký / huỷ đăng ký
ngay trong tin nhắn đó**, không phải mở app. Admin huỷ hoặc khôi phục trận thì cả đội biết
ngay.

Không nằm trong phạm vi: nhắc vào group chat, bot nhập kết quả/thống kê, bot xếp đội hình,
thông báo khi được đẩy từ danh sách chờ lên chốt.

## Kiến trúc

Giữ nguyên nguyên tắc zero-infra của repo: **không thêm hạ tầng nào ngoài Supabase**.

```
Telegram  --webhook-->  Edge Function `telegram`  --service_role-->  Postgres
   ^                          ^        ^
   |                          |        |
   +------ sendMessage -------+        +--- pg_cron (15') --pg_net--> op=cron
                                       +--- app (admin) ------------> op=cancelled / op=restored
```

- **Một** Edge Function `telegram`, **một file**. Repo deploy bằng cách dán file vào
  Dashboard editor (xem comment đầu `admin-users/index.ts`), nên không dùng thư mục
  `_shared/` — thư mục dùng chung chỉ tiện với Supabase CLI.
- Lịch nhắc do `pg_cron` chạy mỗi 15 phút, gọi function qua `pg_net.http_post`.
- Thông báo huỷ/khôi phục do **app gọi trực tiếp** sau khi ghi thành công. Cố ý không dùng
  DB trigger: function nhận thẳng `date` + loại tin, không phải đọc lại trạng thái
  `cancelled`, nên không có race với hàng đợi debounce 700ms của `js/supabase.js`.

## Dữ liệu: 2 bảng mới

```sql
telegram_links
  pid        text primary key references players(pid) on delete cascade
  chat_id    bigint unique          -- NULL = chưa liên kết xong
  token      text unique            -- token dùng 1 lần, NULL sau khi liên kết
  token_exp  timestamptz
  linked_at  timestamptz

telegram_sent
  date    date not null             -- CỐ Ý KHÔNG có FK sang events
  pid     text not null references players(pid) on delete cascade
  kind    text not null check (kind in ('open','nudge','today','cancelled','restored'))
  sent_at timestamptz not null default now()
  primary key (date, pid, kind)
```

`telegram_sent` là **sổ chống gửi trùng**: có dòng = đã gửi. Nhờ nó cron chạy mỗi 15 phút
mà không nhắc lại, và cửa sổ gửi có thể rộng mà vẫn an toàn.

Hai quyết định dễ bị "sửa cho gọn" về sau, đừng sửa:

- **`telegram_sent.date` không có FK sang `events`.** Tin `open` gửi khi chưa ai đăng ký,
  mà `events[k]` chỉ tồn tại khi đã có đăng ký (xem `ensureEvt`). Có FK thì tin đầu tiên
  của mỗi buổi không bao giờ gửi được.
- **Client không ghi gì vào `telegram_links`** — chỉ `select` dòng của chính mình, để biết
  "đã kết nối chưa". Token do Edge Function tạo (`op=link`), `chat_id` do webhook đặt; cả
  hai đều là service_role. Cách này bỏ được một trigger canh cột: nếu để client `upsert`
  thì PostgREST sinh `INSERT … ON CONFLICT DO UPDATE` chạm cả `chat_id`, và phải có
  `t_tg_guard` kiểu `t_players_guard` để một tài khoản bị chiếm không trỏ `chat_id` sang
  người khác mà dội tin vào họ. Không cho ghi thì không cần canh.

### RLS & GRANT

- `telegram_links`: `authenticated` chỉ được `select (pid, linked_at)` và chỉ dòng
  `pid = current_pid()`. Không insert/update/delete cho client. `chat_id` không cấp cho ai
  ngoài service_role — nó là danh tính Telegram của người ta.
- `telegram_sent`: `revoke all` khỏi `anon`/`authenticated` — chỉ service_role.
- `telegram_links` **chỉ grant cho `authenticated`, không grant cho `anon`**. Hệ quả bắt
  buộc ở client: `TABLES` trong `js/supabase.js` phải **bỏ `telegram_links` khi chưa đăng
  nhập**. `load()` nạp cả 8 bảng cho cả người chưa đăng nhập, mà xin bảng không có quyền thì
  Postgres trả `42501` (PostgREST gói thành HTTP 401) và làm **chết cả lượt load** — đúng
  cái bẫy mà `cols()` đã phải xử lý cho bảng `accounts`.
- Phải `grant` tường minh cho `service_role` trên cả 2 bảng. Project Supabase mới không
  auto-grant; thiếu `grant` thì lỗi hiện ra là "function không đọc được bảng", rất lệch hướng.

## Liên kết tài khoản (deep link)

1. Tab **Tài khoản** → "Kết nối Telegram". App gọi Edge Function `op=link` bằng JWT của
   mình; function tra `pid` theo `auth.uid()` trong `accounts`, sinh token 24 byte
   (`crypto.getRandomValues`, base64url 32 ký tự — giới hạn payload `start` của Telegram là
   64 ký tự), upsert vào `telegram_links` với `token_exp = now + 10 phút`, trả token về.
2. Mở `https://t.me/<TELEGRAM.bot>?start=<token>`.
3. Function tra token bằng service_role → ghi `chat_id`, `linked_at`, xoá `token`.
   Trả lời "Đã kết nối với **&lt;tên&gt;** ✅".
4. App hiện "Đã kết nối" + "Ngắt kết nối" (xoá `chat_id`).

PIN không bao giờ đi qua Telegram. Token hết hạn / đã dùng → "Mã liên kết hết hạn, mở lại
app giúp mình".

Nếu `sendMessage` trả 403 (người dùng block bot) → xoá `chat_id` để thôi gửi mãi.

## Năm loại tin

Mốc giờ là **giờ tuyệt đối**, khai trong function:
`REMIND = { openHour: 9, nudgeHour: 17, todayHour: 9 }`.

| kind | Thời điểm | Gửi cho | Nội dung |
|---|---|---|---|
| `open` | 09:00 ngày mở đăng ký (`regOpenAt`) | mọi người đã liên kết | "Thứ 3 15/12 18:00 · Sân La Thành · vs Android đáng ghét — đi không?" + nút **Đi** / **Không đi** |
| `nudge` | 17:00 ngày hôm trước buổi đá | chỉ ai **chưa bấm gì** | "Mai đá rồi, chưa thấy bạn trả lời" + 2 nút |
| `today` | 09:00 ngày đá | ai đã bấm **Đi** | "Chiều nay 18:00. Bạn ở danh sách **chốt** (#5/12)" hoặc "**chờ** (#2)" + danh sách chốt + 2 nút **Đi** / **Không đi** |
| `cancelled` | ngay khi admin huỷ | mọi người đã liên kết | "⚠️ Trận Thứ 3 15/12 đã bị huỷ" |
| `restored` | ngay khi admin khôi phục | mọi người đã liên kết | "Trận Thứ 3 15/12 đã được khôi phục" + nút đăng ký nếu còn mở |

`open`/`nudge`/`today` bỏ qua buổi đã huỷ. `nudge` chỉ gửi khi `regOpen` còn đúng.

Tin `today` dùng **cùng cặp nút** với các tin khác chứ không phải một nút "Huỷ đăng ký" riêng:
"Không đi" chính là huỷ, nên không mất chức năng nào, mà ai bấm "Không đi" rồi đổi ý vẫn
bấm "Đi" lại được ngay trong cùng tin đó. Mọi tin giống nhau nên không phải đọc kỹ mới
biết nút nào làm gì.

**Huỷ → khôi phục → huỷ lần nữa:** khoá `date+pid+kind` sẽ chặn lần huỷ thứ hai. Nên khi
gửi `cancelled` thì xoá trước các dòng `restored` của ngày đó, và ngược lại.

Huỷ trận **không** xoá đăng ký, nên khôi phục là giữ nguyên danh sách chốt/chờ cũ, và các
mốc `open`/`nudge`/`today` chưa qua cửa sổ vẫn tự gửi.

## Lệnh & nút bấm

- `/start <token>` — liên kết. `/start` không token — hướng dẫn mở app.
- `/lich` — 3 buổi tới kèm nút đăng ký (để chủ động đăng ký bất cứ lúc nào).
- `/huylienket` — ngắt kết nối.
- Nút inline, `callback_data = "r:<YYYY-MM-DD>:<yes|no>"`.

Xử lý nút, theo đúng thứ tự này:

1. `chat_id` chưa liên kết → "Chưa kết nối tài khoản, mở app giúp mình".
2. Trận đã huỷ → **"Bạn không thể thao tác vì trận đấu bị huỷ"**.
3. Chưa tới giờ mở → "Chưa mở đăng ký".
4. Quá giờ khoá → "Đã quá giờ khoá đăng ký".
5. Ghi `registrations`, rồi `answerCallbackQuery` + `editMessageText` để sửa chính tin
   nhắn đó sang trạng thái mới.

## Bảo mật

`verify_jwt` **tắt** cho function này — Telegram không gửi được header `Authorization`.
Không làm yếu gì: đúng như `admin-users` đã học, `verify_jwt` chấp nhận cả anon key nên vốn
chưa bao giờ là kiểm tra phân quyền. Function tự xác thực theo 3 nhánh:

| Người gọi | Xác thực | Được làm |
|---|---|---|
| Telegram | header `X-Telegram-Bot-Api-Secret-Token` khớp `WEBHOOK_SECRET`, so sánh thời gian hằng | webhook |
| `pg_cron` | `Authorization` = service_role key | `op=cron` |
| App (cầu thủ) | hỏi GoTrue token là ai → tra `accounts.pid` trong DB | `op=link`, `op=unlink` |
| App (admin) | như trên, thêm điều kiện `accounts.role = 'admin'` | `op=cancelled`, `op=restored` |

- Secrets của function: `BOT_TOKEN`, `WEBHOOK_SECRET`. Không log `BOT_TOKEN`, không log
  token liên kết.
- Tin gửi `parse_mode: HTML` → tên cầu thủ phải escape `& < >`, cùng kỷ luật với `esc()`
  trong app.
- `ALLOW` CORS giữ đúng khuôn `admin-users` (chỉ origin của app). Webhook của Telegram
  không phải trình duyệt nên không cần CORS, nhưng `op=cancelled` thì cần.

## Hai bẫy phải nhớ khi viết function

- **`service_role` bỏ qua RLS nhưng không bỏ qua trigger.** `t_reg_guard` có nhánh thoát
  cho `service_role`, nghĩa là function **phải tự đặt `t = Date.now()`** khi ghi
  `registrations`; để trống là mất thứ tự chốt.
- **Edge Function chạy UTC, app tính theo giờ máy.** Khai `TZ_OFFSET = 7` và tính mọi mốc
  tường minh theo +07:00.
- Ghi `registrations` phải `upsert` `on_conflict=date,pid`; trigger `t_ensure_event` tự tạo
  dòng `events` nên function không cần insert `events` trước.

## Hằng số lặp lại (chấp nhận có chủ ý)

Deno không đọc được `js/config.js` lúc chạy, nên function giữ bản sao của
`SCHEDULE.weekday/time/durationMin/venue/opponent/seasonStart`,
`REGISTRATION.maxPlayers/openDaysBefore/closeHoursBefore`. Đã có tiền lệ đúng kiểu này
(`EMAIL_DOMAIN` trong `admin-users/index.ts`). Yêu cầu: khối hằng số đặt ngay đầu file, kèm
comment **"phải khớp js/config.js"**, và `supabase/README.md` nhắc đổi lịch là phải sửa cả
hai chỗ.

## File thêm/sửa

| File | Việc |
|---|---|
| `supabase/05_telegram.sql` | 2 bảng, RLS, grant (không cần trigger: client không ghi) |
| `supabase/06_telegram_cron.sql` | bật `pg_cron` + `pg_net`, key vào Vault, cron 15 phút |
| `supabase/functions/telegram/index.ts` | toàn bộ bot |
| `supabase/README.md` | tạo bot ở @BotFather, `setWebhook`, deploy, secrets |
| `js/config.js` | `TELEGRAM = { bot: "<tên_bot>" }` |
| `js/supabase.js` | `TABLES` thêm `telegram_links` **chỉ khi đã đăng nhập**; `tgToken()`, `tgUnlink()`, `tgNotify(date, kind)` — cả 3 gọi Edge Function `telegram` |
| `js/schema.js` | `toState` map `telegram_links` → `d.telegram[pid] = true` (hai chỗ này bắt buộc khớp nhau) |
| `js/db.js` | re-export 3 hàm trên, theo khuôn `uploadAvatarFile` (chờ mạng thật, không xếp hàng op) |
| `js/views/account.js` | dòng "Kết nối Telegram" / "Ngắt kết nối" |
| `js/views/event.js` | sau khi huỷ/khôi phục thành công → `tgNotify` |

## Kiểm tra

Repo không có test runner, nên kiểm tra bằng tay theo thứ tự:

1. `deno check supabase/functions/telegram/index.ts` — không lỗi.
2. Liên kết: bấm "Kết nối Telegram" → bot trả đúng tên mình. Mở lại cùng link `?start=` lần
   thứ hai → "Mã liên kết hết hạn" (token dùng 1 lần).
3. Nút **Đi** → mở app thấy mình trong danh sách chốt, `t` là giờ server.
4. Nút **Không đi** → app thấy chuyển sang "không đi".
5. Admin huỷ trận → nhận tin huỷ; bấm nút cũ → "Bạn không thể thao tác vì trận đấu bị huỷ".
6. Admin khôi phục → nhận tin khôi phục; bấm **Đi** → đăng ký được.
7. Qua giờ khoá → bấm nút → "Đã quá giờ khoá đăng ký".
8. Cron: gọi tay `op=cron` 2 lần liền → lần 2 **không** gửi lại tin nào.
9. Người chưa liên kết không nhận gì và không gây lỗi cho lượt gửi của người khác.
10. **Đăng xuất hẳn rồi mở app** — màn đăng nhập vẫn nạp được dữ liệu (không bị 401 vì
    `telegram_links`).
