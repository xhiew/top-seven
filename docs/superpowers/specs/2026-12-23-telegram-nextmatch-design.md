# Bot Telegram: lệnh `/nextmatch`, đổi nhãn nút, nhận lệnh viết hoa

Ngày: 2026-12-23 · Nhánh: `feature/enhance-telegram-bot`

Nối tiếp `2026-12-23-telegram-commands-design.md` (cùng ngày, cùng nhánh). Spec đó dựng tập
lệnh `/schedule` `/register` `/unregister` `/unlink`; spec này thêm lệnh thứ năm và chỉnh
nhãn nút.

## Mục tiêu

1. **`/nextmatch`** — một thẻ duy nhất cho buổi đá gần nhất, kèm 2 nút để chốt ngay. Việc
   hàng ngày của cầu thủ là "tuần này đá hôm nào, mình đăng ký chưa", mà `/schedule` in 3
   thẻ nên phải lướt.
2. **Đổi nhãn 2 nút** từ `✅ Đi` / `❌ Không đi` thành `✅ Đăng ký` / `❌ Nghỉ`, ở **mọi** nơi.
3. **Nhận lệnh viết hoa** — `/nextMatch` gõ tay phải chạy, dù menu Telegram bắt buộc chữ thường.

Không nằm trong phạm vi: bỏ hoặc đổi `/schedule` (giữ nguyên 3 buổi), đổi `callback_data`,
đổi dòng trạng thái trong thân thẻ, đụng SQL, đụng `js/`, đụng bot Zalo / Socchat.

## 1. `/nextmatch`

Tập lệnh thành 5. Thuật toán:

```
k   = upcoming(1)[0]          // buổi gần nhất chưa đá xong
ctx = await ctxOf(k)

ctx.cancelled -> gửi câu báo huỷ (không nút), DỪNG
ngược lại     -> gửi cardOf(k, pid, ctx)
```

Câu báo huỷ:

```
⚠️ <b>Trận gần nhất (${fmtDate(k)}) đã bị huỷ.</b>
Liên hệ HLV Trưởng để biết thêm.
```

`fmtDate(k)` cho ra `"Thứ ba, 29/12/2026"` — cùng định dạng với tiêu đề thẻ, nên không phải
nghĩ ngày nào. Không chèn tên HLV: tên nằm ở `ADMIN_NAME` trong `js/config.js`, mà Edge
Function không đọc được file đó, và thêm bản sao thứ năm của một hằng số là cái giá quá đắt
cho một chữ.

Chưa liên kết tài khoản → câu hướng dẫn mở app, y như 4 lệnh kia, **trước** mọi truy vấn.

Ba điểm cần giữ đúng:

- **Không dùng `findOpen`.** `findOpen` nhảy qua buổi đã quá giờ khoá để tìm buổi *ghi được*;
  `/nextmatch` là lệnh **xem**, phải luôn nói về buổi gần nhất kể cả khi đã khoá đăng ký.
  Dùng nhầm `findOpen` thì chiều ngày đá, `/nextmatch` sẽ nói về buổi tuần sau.
- **Không nhảy qua buổi đã huỷ.** Lịch đá cố định hàng tuần nên luôn tồn tại "buổi kế tiếp";
  thứ duy nhất khiến lệnh này không có gì để hiện là buổi gần nhất bị huỷ. Lúc đó báo huỷ
  rồi dừng, không hiện buổi sau — người đọc sẽ tưởng đó là buổi tuần này. Muốn nhìn xa hơn
  thì gõ `/schedule`.
- **Không tự bỏ nút.** `cardOf` đã tự bỏ bộ nút khi `regOpenNow` sai (chưa mở / đã khoá /
  đã huỷ). `/nextmatch` không được thêm điều kiện riêng — một nguồn sự thật.

`/nextmatch` và `/schedule` cùng tồn tại: một thẻ cho việc hàng ngày, ba thẻ khi muốn nhìn xa.

## 2. Nhãn nút mới — áp cho mọi tin nhắn

Trong `cardOf`, bộ `inline_keyboard` đổi nhãn:

| Cũ | Mới |
|---|---|
| `✅ Đi` | `✅ Đăng ký` |
| `❌ Không đi` | `❌ Nghỉ` |

**`callback_data` giữ nguyên `r:<YYYY-MM-DD>:yes` và `r:<YYYY-MM-DD>:no`.** Đây là ràng buộc
cứng, không phải sở thích: Telegram giữ nút trong lịch sử chat vĩnh viễn, và `onCallback`
khớp bằng regex `/^r:(\d{4}-\d{2}-\d{2}):(yes|no)$/`. Đổi `callback_data` thì **mọi tin
nhắn bot đã gửi từ trước có nút chết** — người bấm lại tin cũ nhận "Nút này mình không hiểu",
và không có cách nào sửa ngược vì tin đã nằm trong máy người ta.

Vì `cardOf` là nơi duy nhất dựng bộ nút, nhãn mới tự động áp cho: `/nextmatch`, `/schedule`,
trả lời `/register` và `/unregister`, **cả 3 tin nhắc của cron** (`open` / `nudge` / `today`),
và tin huỷ–khôi phục trận. Không phải sửa `runCron` hay `notifyCancel`.

## 3. Hai chuỗi ăn theo nhãn mới

Để lời bot không mâu thuẫn với nút vừa bấm:

| Chỗ | Cũ | Mới |
|---|---|---|
| Toast sau khi bấm nút, nhánh "no" (`onCallback`) | `Đã ghi: không đi` | `Đã ghi: nghỉ` |
| Header trả lời `/unregister`, có ghi (`onRegister`) | `❌ <b>Đã ghi: không đi</b>` | `❌ <b>Đã ghi: nghỉ</b>` |
| Header trả lời `/unregister`, đã đúng sẵn (`onRegister`) | `ℹ️ <b>Bạn đã báo không đi rồi</b>` | `ℹ️ <b>Bạn đã báo nghỉ rồi</b>` |

Nhánh "yes" **không đổi** (`Đã ghi: đi đá ⚽️`, `✅ Đã đăng ký`, `ℹ️ Bạn đã đăng ký buổi này rồi`,
`⏳ Đã ghi tên — bạn đang ở danh sách chờ`) — đã khớp sẵn với nhãn "Đăng ký".

**Dòng trạng thái trong thân thẻ giữ nguyên**: `Bạn: chốt (#n/12)` / `danh sách chờ (#n)` /
`không đi` / `chưa trả lời`. Đó là *trạng thái*, không phải nhãn nút, và nó phải khớp với
chữ app đang hiện — đổi một bên là lệch.

## 4. Nhận lệnh viết hoa

`onUpdate` hiện so sánh phân biệt hoa thường, nên `/nextMatch` — đúng cách người dùng đặt tên
lệnh này — sẽ rơi vào câu liệt kê lệnh. Sửa bằng `.toLowerCase()` trên `cmd` sau khi đã cắt
hậu tố `@tên_bot`, áp cho cả 5 lệnh.

Menu BotFather vẫn phải là `nextmatch`: BotFather từ chối chữ hoa trong tên lệnh.

## 5. Phạm vi sửa

| File | Việc |
|---|---|
| `supabase/functions/telegram/index.ts` | `cardOf`: 2 nhãn nút; `onUpdate`: `toLowerCase()` + định tuyến `/nextmatch`; thêm `onNextMatch`; `onCallback`: 1 chuỗi toast; `onRegister`: 2 chuỗi header; câu liệt kê lệnh thành 5 dòng |
| `supabase/README.md` | bảng lệnh + khối `/setcommands` thêm `nextmatch` |
| `bot-telegram/README.md` | khối `/setcommands` ở Bước 1 + checklist cuối |

Không đụng: SQL, `js/`, `runCron`, `notifyCancel`, `writeReg`, `findOpen`, `callback_data`,
bot Zalo / Socchat.

Ba file trên đều **ngoài git** (`.gitignore` bỏ qua `supabase/` và `bot-telegram/`), nên
không có commit cho phần code — xem Global Constraints của plan kèm theo.

**Sửa `index.ts` là phải deploy lại** (Dashboard → Edge Functions → `telegram` → Via Editor),
và **dán lại `/setcommands`** ở @BotFather vì menu sống ngoài repo.

Nội dung dán vào BotFather sau thay đổi này:

```
nextmatch - Trận sắp tới
schedule - Xem 3 buổi đá tới
register - Đăng ký đi đá
unregister - Huỷ đăng ký
unlink - Huỷ liên kết tài khoản
```

## 6. Kiểm tra

Repo không có test runner. `deno check` là cổng tự động duy nhất; còn lại kiểm tay.

1. `cd supabase/functions/telegram && deno check index.ts` — exit 0.
2. Deploy, dán lại `/setcommands`, gõ `/` → hiện đúng **5** lệnh, không có `start`.
3. `/nextmatch` → **một** thẻ, đúng buổi gần nhất, 2 nút ghi `✅ Đăng ký` / `❌ Nghỉ`.
4. `/nextMatch` (chữ M hoa) → **chạy y hệt** bước 3. Đây là phép thử của mục 4.
5. Bấm `❌ Nghỉ` → toast `Đã ghi: nghỉ`; thẻ sửa thành `Bạn: không đi`.
6. **Bấm nút trên một tin nhắn CŨ** (tin bot gửi trước lần deploy này, nút còn ghi `❌ Không đi`)
   → **vẫn ghi được**. Đây là phép thử `callback_data` không đổi; hỏng bước này là hỏng nặng.
7. `/unregister` → header `❌ Đã ghi: nghỉ`; gõ lần hai → `ℹ️ Bạn đã báo nghỉ rồi`.
8. `/schedule` → 3 thẻ, nút cũng đã mang nhãn mới.
9. HLV huỷ buổi gần nhất → `/nextmatch` → câu `⚠️ Trận gần nhất (<ngày>) đã bị huỷ. Liên hệ
   HLV Trưởng…`, **không** có nút, và **không** nhảy sang buổi sau. Khôi phục lại sau khi kiểm.
10. Chiều ngày đá, sau giờ khoá → `/nextmatch` vẫn hiện thẻ **buổi hôm đó** (không nút), chứ
    không nói về buổi tuần sau. Đây là phép thử "không dùng `findOpen`".
11. Gọi tay `op=cron` → tin nhắc vẫn gửi, nút mang nhãn mới.
12. Chưa liên kết (`/unlink` trước) → `/nextmatch` trả câu hướng dẫn mở app, không lỗi.
