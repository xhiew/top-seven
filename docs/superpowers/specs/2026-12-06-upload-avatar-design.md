# Upload ảnh đại diện — thiết kế

Ngày: 2026-12-06 · Nhánh: `feature/upload-avatar`

## Mục tiêu

Người dùng (cả `admin` lẫn `player`) tự tải lên / xoá ảnh đại diện của **chính mình**
từ popup Tài khoản. Chưa có ảnh thì giữ nguyên badge chữ/số như hiện tại.

## Quyết định thiết kế

| Vấn đề | Chọn | Lý do |
|---|---|---|
| Nơi lưu file | Supabase Storage, bucket public `avatars` | DB chỉ giữ URL, `load()` không kéo theo ảnh, ảnh đi qua CDN |
| Nơi lưu URL | **Bảng mới `avatars(key, url)`** | `key` = pid, admin là `'admin'`. Một biểu thức policy `key = coalesce(current_pid(),'admin')` đúng cho cả hai vai. Không phải nới `t_accounts_guard` (đang cấm mọi ghi từ client vào `accounts`), không rẽ nhánh admin/player ở UI |
| Phạm vi hiển thị | Toàn app | Mọi nơi đều đi qua `ui.avatar()` / `ui.adminAvatar()` |
| Quyền | Mỗi người chỉ ảnh của mình | Admin **không** đổi ảnh hộ cầu thủ khác |
| Xử lý ảnh | Canvas: crop vuông giữa → 512px → WebP q0.85 | Zero-dependency, file lên server ~30–60KB |

Phương án bị loại: thêm cột `avatar_url` vào `players` + `accounts` — buộc phải nới
`t_accounts_guard` và thêm policy update trên bảng đang cố tình khoá cứng.

## Hạ tầng Supabase (chạy 1 lần)

`supabase/04_avatars.sql`: bảng `avatars`, grants, RLS, policy Storage.
Bucket `avatars` (public read) tạo tay trên dashboard.
Đường dẫn file: `avatars/<key>/avatar.webp`, upsert đè ảnh cũ;
URL lưu kèm `?v=<epochMs>` để phá cache CDN.

## Thay đổi client

- `js/schema.js` — `toState()` map bảng thứ 7 thành `d.avatars[key] = url`,
  **chỉ nhận URL bắt đầu bằng prefix Storage công khai của project** (chặn một
  tài khoản bị chiếm tự ghi `url` trỏ đi nơi khác).
- `js/supabase.js` — `avatars` vào `TABLES`; op `setAvatar` / `delAvatar`;
  transport `uploadAvatar(key, blob)` / `deleteAvatar(key)` gọi `/storage/v1/object/…`
  bằng JWT hiện tại (fetch thuần, không SDK).
- `js/db.js` — CRUD `setAvatar` / `clearAvatar` + re-export 2 hàm Storage.
- `js/utils.js` — `toSquareWebp(file)`: validate MIME + `< 1MB`, decode, crop, resize, encode.
- `js/ui.js` — `avatar()` / `adminAvatar()` render `<img>` khi có ảnh; icon `imageUp`.
- `js/views/account.js` — nút bút chì trên avatar, popup 2 mục, `<input type=file>` ẩn.
- `css/app.css` — `.av.has-img`, `.av-pen`, `.pop-menu`.

## Hành vi lỗi

- Sai định dạng / > 1MB / ảnh hỏng → `toast(…, "error")`, không gọi mạng.
- Upload là thao tác chờ mạng → bọc `busyBtn()`.
- Xoá: xoá object Storage rồi xoá dòng `avatars`; UI về badge mặc định ngay.
- Backend `json` không có Storage → ẩn nút bút chì.
- URL luôn qua `esc()` trước khi nối vào template.
