# Bot Telegram: lệnh `/register` `/unregister` và chuẩn hoá tập lệnh

Ngày: 2026-12-23 · Nhánh: `feature/enhance-telegram-bot`

## Mục tiêu

Hai việc, trên bot Telegram đã chạy từ `2026-12-11-telegram-bot-design.md`:

1. **Đăng ký / huỷ đăng ký bằng lệnh**, không phải tìm lại tin nhắn cũ để bấm nút. Gõ
   `/register` là xong — bot tự biết buổi nào đang mở đăng ký.
2. **Chuẩn hoá tên lệnh sang tiếng Anh**, bỏ hai lệnh tiếng Việt `/lich` và `/huylienket`.

Không nằm trong phạm vi: đổi cron nhắc lịch, đổi luồng huỷ/khôi phục trận, nhập kết quả
hay xếp đội hình qua bot, lệnh cho group chat, đụng vào bot Zalo / Socchat, đụng vào `js/`.

## Tập lệnh sau khi đổi

| Lệnh | Việc | Menu BotFather |
|---|---|---|
| `/start <token>` | Liên kết tài khoản — app mở sẵn deep-link `t.me/<bot>?start=<token>` | **Không** (ẩn) |
| `/schedule` | 3 buổi tới, mỗi buổi một thẻ kèm nút Đi / Không đi | Có |
| `/register` | Đăng ký buổi gần nhất đang mở đăng ký | Có |
| `/unregister` | Ghi "không đi" cho buổi gần nhất đang mở đăng ký | Có |
| `/unlink` | Ngắt liên kết | Có |

Quyết định và lý do:

- **Không có `/link`.** Liên kết bắt buộc phải có token do Edge Function sinh ra (`op=link`),
  mà app đã mở thẳng deep-link `?start=<token>`. Một lệnh `/link` chỉ có thể in lại câu
  hướng dẫn — việc mà nhánh `/start` không-token đã làm. Thêm nhánh nhận token gõ tay là
  thêm một đường ghi không ai dùng.
- **`/lich` và `/huylienket` xoá hẳn**, không giữ alias. Đội còn ít người dùng; gõ lệnh cũ
  sẽ rơi vào câu trả lời mặc định liệt kê 4 lệnh mới, đủ để tự sửa.
- **Menu lệnh khai báo tay qua @BotFather** (`/setcommands`), không thêm op vào function.
  Đánh đổi đã chọn: danh sách lệnh sống ngoài repo. Hệ quả bắt buộc — **đổi tên lệnh trong
  `index.ts` là phải vào BotFather sửa lại menu**, nếu không menu chỉ người ta gõ lệnh đã
  không còn.

Nội dung dán vào BotFather `/setcommands`:

```
schedule - Xem 3 buổi đá tới
register - Đăng ký đi đá
unregister - Huỷ đăng ký
unlink - Huỷ liên kết tài khoản
```

## `/register` và `/unregister` chọn buổi nào

Hàm mới `findOpen(now)` quét `upcoming(3, now)` và trả về `{ k, ctx }` hoặc `{ err }`:

```
với mỗi k trong upcoming(3, now):
  ctx = await ctxOf(k)
  nếu ctx.cancelled        -> bỏ qua, xét buổi kế
  nếu now >= deadline(k)   -> bỏ qua, xét buổi kế      (buổi này đã khoá đăng ký)
  nếu now <  regOpenAt(k)  -> DỪNG: err = "Chưa mở đăng ký cho <ngày>. Mở từ dd/mm."
  ngược lại                -> trả { k, ctx }
hết vòng                   -> err = "Chưa có buổi nào mở đăng ký."
```

Ba điểm cần giữ đúng:

- **Dừng sớm ở nhánh "chưa mở" là bắt buộc, không phải tối ưu.** `regOpenAt(k)` tăng đều
  theo `k`, nên buổi sau chắc chắn cũng chưa mở. Nếu `continue` ở nhánh này thì vòng lặp
  chạy hết 3 buổi rồi báo câu sai ("Chưa có buổi nào mở đăng ký" thay vì "Mở từ dd/mm").
- **`dd/mm` tính từ khoá ngày**: `parts(shiftKey(k, -REG.openDaysBefore))`, **không** đọc
  `regOpenAt(k).getUTCDate()`. 00:00 giờ VN là 17:00 UTC *hôm trước*, nên đọc ngày/tháng
  theo UTC in lệch 1 ngày. Bẫy này đã có comment sẵn trong `onCallback`, dùng lại đúng cách
  tính đó.
- **Quét đúng 3 buổi.** `REG.openDaysBefore = 5` nên chỉ buổi gần nhất mới có thể đang mở;
  2 buổi dư là để nhảy qua buổi bị huỷ hoặc đã quá giờ khoá. Mỗi vòng tốn 3 truy vấn
  (`ctxOf`), thường dừng ngay vòng đầu.

Không gộp `findOpen` vào `onCallback`: nút inline luôn gắn với **một** `k` cụ thể trong
`callback_data` và phải báo lý do của đúng buổi đó, còn lệnh thì được phép bỏ qua buổi hỏng
để tìm buổi dùng được. Hai hành vi khác nhau, hai hàm.

## Ghi dữ liệu

Rút phần ghi của `onCallback` ra một hàm dùng chung cho cả nút lẫn lệnh:

```ts
// true = có ghi; false = trạng thái đã đúng sẵn, cố ý không ghi
async function writeReg(k: string, pid: string, status: "yes" | "no", ctx: Ctx)
```

Giữ nguyên hai kỷ luật đang có trong `onCallback`, chỉ đổi chỗ ở:

- **`t: Date.now()` do function đặt.** `t_reg_guard` có nhánh thoát cho `service_role` nên
  nó *không* điền hộ, mà `domain.js` sắp xếp danh sách chốt / chờ theo `t`. Để trống là mất
  thứ tự.
- **Trạng thái đã đúng thì không ghi lại.** Ghi lại `t` sẽ đẩy người đã chốt xuống cuối
  hàng — app cũng chặn việc này.

Không cần quyền SQL mới: `02_rls.sql`/`05_telegram.sql` đã cấp `select, insert, update` trên
`registrations` cho `service_role`, và `/unregister` chỉ ghi `status = 'no'` nên **không**
cần `delete`. Dòng `events` vẫn do trigger `t_ensure_event` tạo hộ.

## Phản hồi của bot

Sau khi ghi, đọc lại `ctxOf(k)` rồi gửi `cardOf(k, pid, after)` kèm một dòng tiêu đề:

| Trường hợp | Tiêu đề |
|---|---|
| `/register`, có ghi | `✅ <b>Đã đăng ký</b>` |
| `/register`, đã đăng ký sẵn | `ℹ️ <b>Bạn đã đăng ký buổi này rồi</b>` |
| `/unregister`, có ghi | `❌ <b>Đã ghi: không đi</b>` |
| `/unregister`, đã báo không đi sẵn | `ℹ️ <b>Bạn đã báo không đi rồi</b>` |

Đọc lại `ctxOf` sau khi ghi là cần thiết: thẻ phải hiện đúng vị trí `#n/12` hoặc danh sách
chờ *sau* lần ghi này. Thẻ vẫn kèm nút Đi / Không đi như `/schedule`, để đổi ý không phải gõ
lệnh.

`findOpen` trả về `{ err }` thì bot gửi đúng câu `err` đó và **không ghi gì**, không gửi thẻ.

Chat chưa liên kết → mọi lệnh trừ `/start` trả về câu hướng dẫn mở app, y như `/lich` hiện
nay.

## Phạm vi sửa

| File | Việc |
|---|---|
| `supabase/functions/telegram/index.ts` | đổi tên lệnh trong `onUpdate`; thêm `findOpen`, `writeReg`, `onRegister`; `onLich` → `onSchedule`; sửa câu trả lời mặc định và câu cuối của `onStart` (`/lich` → `/schedule`) |
| `supabase/README.md` | cập nhật danh sách lệnh + nội dung `/setcommands` |

Không đụng: `js/` (app không nhắc tên lệnh nào), SQL, cron, `notifyCancel`, `telegram_sent`,
`runCron`, bot Zalo / Socchat.

Các file trong `docs/superpowers/plans/` và `specs/` của tháng 12 là **hồ sơ lịch sử** của
lần làm trước — giữ nguyên, spec này thay thế phần tập lệnh.

**Sửa `index.ts` là phải deploy lại** (Dashboard → Edge Functions → `telegram` → Via Editor).
Supabase không tự áp code mới.

## Kiểm tra

Repo không có test runner. Kiểm tra bằng tay, theo thứ tự:

1. `deno check supabase/functions/telegram/index.ts` — không lỗi.
2. Deploy, rồi dán 4 dòng lệnh vào BotFather `/setcommands`. Gõ `/` trong chat → hiện đúng
   4 lệnh, **không** có `start`.
3. `/schedule` → 3 thẻ buổi tới, có nút. `/lich` → câu trả lời mặc định liệt kê 4 lệnh.
4. `/register` lần đầu → `✅ Đã đăng ký`, thẻ hiện `Bạn: chốt (#n/12)`. Mở app kiểm: đúng
   tên mình trong danh sách chốt, đúng thứ tự.
5. `/register` lần hai liền → `ℹ️ Bạn đã đăng ký buổi này rồi`, và **vị trí `#n` không đổi**
   (đây là phép thử "không ghi đè `t`").
6. `/unregister` → `❌ Đã ghi: không đi`; app thấy trạng thái "không đi".
7. Bấm nút ✅ Đi trên chính thẻ vừa nhận → vẫn ghi được (nút không hồi quy).
8. Admin huỷ buổi gần nhất → `/register` nhảy sang buổi kế tiếp; nếu buổi kế chưa mở thì báo
   `Chưa mở đăng ký cho <ngày>. Mở từ dd/mm.` — **kiểm kỹ ngày này lệch 1 ngày hay không**
   (đếm tay `REG.openDaysBefore = 5` ngày lùi từ ngày đá).
9. Tạm đổi `REG.closeHoursBefore` thành `200`, deploy, `/register` → bỏ qua buổi gần nhất.
   **Trả lại `6` và deploy lại.**
10. `/unlink` → "Đã ngắt kết nối". Sau đó `/register` → câu hướng dẫn mở app, không lỗi.
11. Gọi tay `op=cron` → tin nhắc vẫn gửi và vẫn có nút (không hồi quy cron).
