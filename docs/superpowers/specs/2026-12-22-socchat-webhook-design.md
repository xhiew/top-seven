# Thiết kế — Thông báo lịch thi đấu qua webhook Socchat

Ngày: 2026-12-22 · Nhánh: `feature/socchat-webhook`

Đăng **3 tin tự động mỗi tuần** vào một kênh Socchat của đội, qua incoming webhook
có sẵn trên nền tảng Socchat (VNPAY):

1. **Mở đăng ký** — 09:00 ngày mở đăng ký (5 ngày trước trận)
2. **Hôm nay đá** — 09:00 ngày đá
3. **Ra sân** — 16:30 ngày đá (90 phút trước giờ bóng lăn)

Khác hẳn bot Telegram (`2026-12-11-telegram-bot-design.md`) và bot Zalo
(`2026-12-21-zalo-bot-design.md`): Socchat là **kênh chung, một chiều**. Không nhận
lệnh, không liên kết tài khoản, không nhắn riêng. Hệ quả xuyên suốt thiết kế này.

---

## 1. Ràng buộc từ Socchat Webhook API

Không có tài liệu công khai cho `<SOCCHAT_HOST>` (host thật chỉ nằm trong secret `SOCCHAT_WEBHOOK_URL`, không ghi vào repo). Đặc tả dưới đây **dò bằng
request thật** ngày 2026-12-22, không phải suy đoán. Ghi lại vì lần sau không ai muốn
dò lại, và vì mỗi lần dò là một tin rác trong kênh.

```
POST https://<SOCCHAT_HOST>/api/v2/webhooks/<channelId>/messages?token=<TOKEN>
Content-Type: application/json

{"clientMessageId": "<chuỗi bất kỳ>", "content": "<chuỗi>"}
```

Phản hồi thành công:

```json
{"requestId":"...","success":true,
 "data":{"messageId":787368914041036800,"status":"accepted",
         "channelId":<channelId>,"contentPlain":null,"metadata":null,"sessionId":null},
 "error":null}
```

| Thuộc tính | Kết luận | Bằng chứng khi dò |
|---|---|---|
| `clientMessageId` | **bắt buộc** | thiếu → `400 VALIDATION_ERROR`, `details[0].field = "clientMessageId"` |
| | không cần là UUID | chuỗi `"top-seven-probe-fmt-001"` được nhận |
| | **KHÔNG idempotent** | gửi lại y hệt id → 2 `messageId` khác nhau → **2 tin trong kênh** |
| `content` | **bắt buộc**, kiểu **String** | object/array → `MALFORMED_JSON`; thiếu → lỗi nghiệp vụ `code: "03"` |
| Xuống dòng `\n` | **giữ nguyên** | tin `"ALPHA\nBETA"` hiện thành 2 dòng |
| Markdown | **không** render | `**đậm**` `_nghiêng_` `` `code` `` hiện nguyên văn |
| HTML | **không** render | `<br>` và `&#10;` hiện nguyên văn |
| Emoji, dấu tiếng Việt | OK | `⚽ ăâđêôơư` hiện đúng |
| Trường rich khác | không có | `blocks`, `attachments`, `contentType`, `type`, `format`, `parseMode` đều bị bỏ qua |

Hai ràng buộc này định hình phần còn lại:

- **Không idempotent** → phải tự giữ sổ chống gửi trùng (§3). Cron quét 15 phút mà
  thiếu sổ thì mỗi lượt là một tin.
- **`status: "accepted"` không phải "đã phát"** → HTTP 200 không chứng minh tin tới
  kênh. Vì vậy function phải có op `test` (§4), nếu không thì không có cách nào biết
  job đang sống hay đã chết câm.

---

## 2. Phạm vi — không đụng vào `js/`

Socchat chỉ gửi ra. Không có webhook chiều về, không có lệnh, không có liên kết tài
khoản. Nên **không sửa file nào trong `js/`**, không thêm UI, không thêm `*_links`.

| File | Việc |
|---|---|
| `supabase/09_socchat.sql` | bảng `socchat_sent` + grant + RLS |
| `supabase/functions/socchat/index.ts` | Edge Function gửi tin (ops `cron`, `test`, `whoami`) |
| `supabase/10_socchat_cron.sql` | Vault secret + job `socchat_cron` mỗi 15 phút |
| `supabase/README.md` | mục hướng dẫn setup |

Không cần sửa `tables()` trong `js/supabase.js`: client không bao giờ hỏi bảng này.

---

## 3. Bảng `socchat_sent` — sổ chống gửi trùng

```sql
create table if not exists public.socchat_sent (
  date    date not null,
  kind    text not null check (kind in ('open','today','soon')),
  sent_at timestamptz not null default now(),
  primary key (date, kind)
);
```

**Không có cột `pid`** — đây là khác biệt cốt lõi với `zalo_sent` / `telegram_sent`:
kênh chung nhận một tin cho cả đội, nên khoá là `(date, kind)`.

**Cố ý không có FK sang `events`**, cùng lý do như `zalo_sent`: tin `open` bắn khi
chưa ai đăng ký, mà dòng `events` chỉ xuất hiện khi có người đăng ký (`t_ensure_event`).
Có FK thì tin đầu tiên của mỗi buổi không bao giờ gửi được.

Quyền: `revoke all from anon, authenticated`, bật RLS **không policy nào** → chỉ
`service_role` (bỏ qua RLS) thấy. `grant select, insert, delete on public.socchat_sent
to service_role` — bắt buộc, vì `service_role` bỏ qua RLS nhưng **không** bỏ qua GRANT.

---

## 4. Edge Function `socchat`

Tái dùng nguyên khối từ `functions/zalo/index.ts`: phép tính múi giờ (`vn`, `shiftKey`,
`alignKey`, `upcoming`, `kickoff`, `deadline`; `socchat` không có `regOpenAt`), cách tìm khoá `SR` qua 3
nguồn, `srJson()` kèm gợi ý lỗi `42501`, `ctxOf()`, và `eqConst()` so sánh thời gian hằng.

Ba khác biệt **bắt buộc**, do đặc tả §1:

- **Bỏ `esc()`.** Socchat không render HTML, nên `esc()` chỉ làm tên hiện ra `&amp;`.
- **Bỏ `<b>`.** Phân cấp bằng emoji + dòng trống, vì markdown hiện nguyên văn.
- **Thêm `oneLine(s)`** = bỏ `\r`/`\n` và gom khoảng trắng, áp cho **tên cầu thủ**.
  Đây là kiểm soát thay thế cho `esc()`: tên là chuỗi người dùng nhập, mà `\n` là ký
  tự cấu trúc duy nhất của tin Socchat — một cái tên chứa `\n` có thể giả mạo dòng
  "Chốt: 12/12" trong tin.

`cardOf(k, pid, ctx)` của Zalo đổi thành **`boardOf(k, ctx, kind)`**: bỏ dòng "Bạn: …"
(kênh chung không có "bạn"), và chọn chú thích chân tin theo mốc.

### Ops

| op | Người gọi | Việc |
|---|---|---|
| `cron` | pg_cron (bearer = service_role key) | quét 2 buổi tới, gửi tin tới hạn |
| `test` | admin (token GoTrue) hoặc curl tay bằng service_role key | gửi ngay một tin thử vào kênh |
| `whoami` | cả hai | trả `caller`, `keySource` (chỉ TÊN biến), số tin đã gửi trong sổ `socchat_sent` (phần đọc sổ này chỉ trả khi `isCron || admin`, người chơi thường chỉ nhận chẩn đoán không có sổ) — **không bao giờ** trả giá trị khoá hay URL webhook |

Xác thực người gọi: y như `zalo/index.ts` — `eqConst(bearer, SR)` thì là cron; nếu
không thì hỏi GoTrue `/auth/v1/user` xem token là ai, rồi tra `accounts.role` **từ
database** theo uid. Không bao giờ tin field trong body.

Function này **không có webhook chiều về** (Socchat không gọi ngược lại), nên không
bắt buộc phải tắt "Verify JWT" như `zalo`/`telegram`. Nhưng **vẫn nên tắt**: khoá kiểu
mới `sb_secret_…` **không phải JWT**, nên nếu để "Verify JWT" bật thì Supabase chặn
ngay ở cổng và mọi lượt cron chết câm trước khi vào được code. Chỉ khoá kiểu cũ
(`eyJ…`) mới qua được cổng đó. Function tự xác thực người gọi (ở ngay dưới), nên tắt
không làm mất lớp bảo vệ nào.

---

## 5. Ba mốc nhắc và nội dung tin

Cron quét mỗi 15 phút; mỗi mốc có **cửa sổ `[at, until)`**. Vào cửa sổ mà chưa có dòng
trong `socchat_sent` thì gửi. Cửa sổ rộng là cố ý: một lượt cron trượt thì lượt sau
gửi bù, và sổ lo chuyện không gửi trùng.

| kind | `at` | `until` | Nội dung |
|---|---|---|---|
| `open` | 09:00 ngày mở đăng ký (trận − 5 ngày) | **09:00 ngày đá** | lịch trận + link đăng ký |
| `today` | 09:00 ngày đá | **16:30 ngày đá** | lịch trận + đội hình đã chốt |
| `soon` | **16:30 ngày đá** | `kickoff(k)` = 18:00 | nhắc ra sân + đội hình cuối |

Ba cửa sổ **lợp kín và không chồng nhau**. Cửa sổ `open` dừng đúng lúc `today` bắt
đầu, không chạy tới hạn chốt 12:00: nếu để chồng lấn, một lượt cron chết nhiều ngày
rồi sống lại lúc 10:00 ngày đá sẽ bắn `open` + `today` liền nhau — đúng cái lý do đã
cắt cửa sổ `today` ở 16:30.

Cửa sổ `today` dừng ở 16:30 chứ không chạy tới giờ bóng lăn: nếu để chồng lấn, một
lượt cron chết cả buổi sáng sẽ làm 17:00 bắn **cả hai tin liền nhau**. Cắt ở 16:30 thì
mất buổi sáng chỉ còn tin `soon` — đúng ý hơn là dội hai tin.

Tại 16:30 đăng ký đã khoá từ 12:00 (`closeHoursBefore: 6`), nên tin `soon` nói **"Đội
hình ra sân"**, không mời đăng ký nữa.

### Mẫu tin

`open`:

```
⚽️ MỞ ĐĂNG KÝ

Thứ ba, 30/12/2026 · 18:00
Sân bóng La Thành · vs Android đáng ghét

Chốt: 0/12
Đăng ký: https://xhiew.github.io/top-seven/
```

`today`:

```
📣 HÔM NAY ĐÁ NHÉ

Thứ ba, 30/12/2026 · 18:00
Sân bóng La Thành · vs Android đáng ghét

Chốt: 11/12 — An, Bình, Cường, Dũng, Em, Phúc, Giang, Hải, Khánh, Long, Minh
Chờ: 2 — Nam, Oanh
Khoá đăng ký lúc 12:00 hôm nay.
```

`soon`:

```
🏃 RA SÂN THÔI

Thứ ba, 30/12/2026 · 18:00 · còn 90 phút
Sân bóng La Thành · vs Android đáng ghét

Đội hình ra sân (11/12): An, Bình, Cường, Dũng, Em, Phúc, Giang, Hải, Khánh, Long, Minh
Chờ: 2 — Nam, Oanh
```

Buổi đã huỷ (`events.cancelled`) thì **bỏ qua cả 3 mốc** — xem §8.

---

## 6. Cron

`10_socchat_cron.sql` theo đúng khuôn `08_zalo_cron.sql`:

- Khoá `service_role` lưu trong **Vault**, tên **`socchat_sr_key`** — phải khác
  `zalo_sr_key` và `telegram_sr_key` (ba job độc lập). Không viết thẳng vào `cron.job`:
  ai đọc được `cron.job` là đọc được khoá bỏ qua RLS.
- Job `socchat_cron`, lịch `*/15 * * * *`, gọi `net.http_post` tới
  `/functions/v1/socchat` với body `{"op":"cron"}`.
- File chạy lại được: `unschedule` trước khi `schedule`.

**URL Socchat không vào cron.** Cron chỉ biết gọi Edge Function; URL nằm trong secret
`SOCCHAT_WEBHOOK_URL` của function.

Cảnh báo giữ nguyên từ `08_zalo_cron.sql`: `cron.job_run_details.status` **luôn**
`succeeded` vì `net.http_post` chỉ xếp request. Bằng chứng thật nằm ở
`select status_code, content from net._http_response order by created desc`.

---

## 7. Bảo mật

**Token nằm trong query string** — quy tắc VNPAY xếp "token in GET query string" là
HIGH [ASVS V9.1]. Đây là thiết kế của Socchat, phía ta không sửa được. Giảm nhẹ:

- URL đầy đủ (gồm token) **chỉ** tồn tại trong secret `SOCCHAT_WEBHOOK_URL` của Edge
  Function. Không vào repo, không vào `cron.job`, không vào `js/config.js`.
- Function **không bao giờ log URL**, kể cả trong thông điệp lỗi — chỉ log
  `status` + thân phản hồi đã cắt ngắn.
- `op=whoami` trả tên biến môi trường, không trả giá trị.

Token hiện tại đã đi qua một cửa sổ chat khi dò đặc tả §1. Nếu nó từng bị dán vào nơi
công khai nào khác thì **xin Socchat cấp webhook mới** — xoá chỗ dán là không đủ, đúng
bài học của `data.json.rk`.

Thư mục `supabase/` nằm trong `.gitignore` và `git ls-files supabase` trả rỗng, nên
SQL + Edge Function chưa bao giờ lên repo public. Spec này **thì có** lên repo, nên
trong đây URL luôn viết dạng `<channelId>` / `<TOKEN>`.

---

## 8. Cố ý không làm

- **Không báo huỷ / khôi phục trận.** Telegram và Zalo đã nhắn riêng việc này. Thêm
  vào Socchat sẽ cần `kind='cancelled'` và một op cho app gọi. Hệ quả phải chấp nhận:
  nếu HLV huỷ trận **sau khi** tin `open` đã đăng, kênh Socchat im lặng.
- **Không nêu đích danh người chưa trả lời** (mốc `nudge` của Telegram/Zalo). Đã cân
  nhắc và bỏ: kênh chung chỉ ra mặt người chưa trả lời là chuyện xã giao, không phải
  kỹ thuật.
- **Không gộp hằng số lịch dùng chung.** Đây là **bản sao thứ TƯ** của `SCHEDULE`
  (`js/config.js`, `functions/telegram`, `functions/zalo`, `functions/socchat`).
  Nguyên nhân gốc là Dashboard deploy "Via Editor" chỉ nhận một file; gộp được thì
  phải chuyển sang deploy bằng CLI — nằm ngoài phạm vi yêu cầu này.
  **`CLAUDE.md` phải đổi "sửa CẢ BA chỗ" → "CẢ BỐN chỗ".**

---

## 9. Kiểm thử

Không có test tự động trong repo này. Nghiệm thu bằng tay, theo thứ tự:

1. `deno check supabase/functions/socchat/index.ts` — bắt lỗi kiểu trước khi deploy.
2. Chạy `09_socchat.sql`, kiểm `select * from public.socchat_sent` bằng SQL Editor.
3. Deploy function, gọi `op=whoami` bằng service_role key → phải trả `"caller":"cron"`.
   Lệch khoá thì mọi tin nhắc im lặng không được gửi, nên **không đi tiếp nếu bước này
   sai**.
4. Gọi `op=test` → **nhìn kênh Socchat bằng mắt** xem tin có tới không. HTTP 200 không
   đủ (§1).
5. Chạy `10_socchat_cron.sql`, đợi một lượt, rồi
   `select status_code, content from net._http_response order by created desc limit 5`
   — mong đợi `200` và thân chứa `"sent"`.
6. Thử gửi trùng: xoá dòng trong `socchat_sent` rồi đợi lượt cron kế → phải ra đúng
   một tin mới; không xoá thì không có tin nào.
