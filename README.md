# iOS ❤︎ · Quản lý đội bóng

Web app (PWA) quản lý đội bóng sân 7 **iOS ❤︎**: lịch đá, đăng ký đi đá, xếp đội hình, nhập kết quả và thống kê cầu thủ.

🔗 **https://xhiew.github.io/top-seven/**

> Lịch cố định: **18:00 thứ 3 hàng tuần** tại **Sân bóng La Thành**, đối thủ luôn là **Android đáng ghét**.

## Tính năng

- **Lịch đấu tự động**: buổi đá tự sinh mỗi tuần, HLV Trưởng có thể huỷ hoặc khôi phục từng buổi.
- **Đăng ký đi đá**: cầu thủ tự bấm Đi / Nghỉ, có hạn chót và giới hạn số người. Ai đăng ký sau vào danh sách chờ, có người báo nghỉ thì tự được đôn lên.
- **Kết quả trận**: tỉ số, bàn thắng, kiến tạo, phản lưới của từng cầu thủ. Không có thẻ vàng / đỏ vì không có trọng tài.
- **MVP tự tính**: mỗi trận chọn người có điểm cao nhất. Điểm = bàn ×3 + kiến tạo ×2 + phản lưới ×(−2). Hoà điểm thì xét số bàn, rồi đến kiến tạo.
- **Bảng điểm đối đầu**: thắng +3đ, hoà +1đ, thua +0đ, kèm hiệu số và phong độ 5 trận gần nhất.
- **Đội hình sân 7**: 4 sơ đồ (2-3-1, 3-2-1, 3-1-2, 2-2-2), tự xếp theo vị trí sở trường, xuất ảnh PNG để gửi vào nhóm.
- **Chia đội tập**: chia ngẫu nhiên 2–4 đội, cân bằng theo vị trí và phong độ.
- **Thống kê**: bảng xếp hạng cầu thủ lọc theo tháng, hồ sơ từng người với biểu đồ và lịch sử ra sân.
- **Cài như app**: thêm vào màn hình chính trên điện thoại, có chế độ tối.

## Tài khoản

| Vai trò | Quyền |
|---|---|
| Khách (chưa đăng nhập) | Chỉ xem |
| Cầu thủ | Đăng ký đi / nghỉ, sửa hồ sơ và vị trí sở trường của mình, đổi PIN |
| HLV Trưởng (Manager) | Toàn quyền: kết quả, đội hình, đăng ký hộ, quản lý cầu thủ, đặt lại PIN |

Đăng nhập bằng cách chọn tên rồi nhập **PIN 4 số**. Quên PIN thì nhờ HLV Trưởng đặt lại.

## Cách hoạt động

Không có backend. Toàn bộ dữ liệu nằm trong [`data.json`](data.json) của repo này:

- **Đọc**: qua GitHub API, nếu lỗi thì đọc file tĩnh trên GitHub Pages.
- **Ghi**: qua GitHub Contents API bằng một token dùng chung. Thay đổi được gom lại và áp dụng lên bản mới nhất trước khi ghi, nên nhiều người bấm cùng lúc không đè nhau.
- Mỗi lần lưu là một commit, có thể xem lại hoặc khôi phục trong lịch sử git.

> ⚠️ App làm cho vui, không đặt nặng bảo mật: token và PIN đều có thể đọc được từ repo public.

## Cài đặt lần đầu

1. Bật GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
2. Tạo [fine-grained token](https://github.com/settings/personal-access-tokens/new): chỉ chọn repo này, quyền **Contents: Read and write**.
3. Mở web, đăng nhập **HLV Trưởng**, vào **Tài khoản → Cài đặt đồng bộ**, dán token.

## Cấu hình

Mọi thông số nằm trong [`js/config.js`](js/config.js):

| Mục | Ý nghĩa |
|---|---|
| `TEAM` | Tên đội |
| `SCHEDULE` | Thứ, giờ đá, sân, tên đối thủ, ngày bắt đầu mùa |
| `REGISTRATION` | Số người tối đa, khoá đăng ký trước giờ đá bao nhiêu tiếng |
| `MATCH_POINTS` | Điểm thắng / hoà / thua |
| `MVP_POINTS` | Hệ số tính điểm MVP |
| `FORMATIONS` | Các sơ đồ đội hình |
| `ACCOUNTS` | Tài khoản và PIN mặc định |

## Chạy local

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

Khi chạy local, app ở **chế độ xem thử**: đọc `data.json` trong máy, thao tác không được lưu lên GitHub.

## Cấu trúc

```
index.html          khung trang
css/app.css         giao diện
js/
  config.js         cấu hình đội, lịch, tài khoản
  store.js          đọc / ghi data.json qua GitHub API
  auth.js           đăng nhập, PIN, phân quyền
  domain.js         nghiệp vụ: lịch, đăng ký, MVP, thống kê, đội hình
  ui.js             icon, sheet, dialog, toast
  app.js            điều hướng, xử lý sự kiện
  views/            từng màn hình (home, schedule, lineup, players, stats, event, account)
sw.js               service worker cho PWA
data.json           dữ liệu đội
```

HTML / CSS / JavaScript thuần (ES modules), không cần build.

## License

[MIT](LICENSE)
