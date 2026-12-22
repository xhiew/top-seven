/* ===== CẤU HÌNH ĐỘI ===== */
export const TEAM = { name: "iOS <3", short: "iOS ❤︎" };

// Lịch cố định hàng tuần
export const SCHEDULE = {
  weekday: 2,                 // 0 = Chủ nhật, 1 = Thứ 2, 2 = Thứ 3, ...
  time: "18:00",
  durationMin: 90,
  venue: "Sân bóng La Thành",
  opponent: "Android đáng ghét",
  seasonStart: "2026-12-08",  // buổi đầu tiên hiển thị trong lịch
};

export const REGISTRATION = {
  maxPlayers: 12,             // vượt số này sẽ vào danh sách chờ
  openDaysBefore: 5,          // chỉ mở đăng ký khi buổi đá còn cách bấy nhiêu ngày
  closeHoursBefore: 6,        // khoá đăng ký trước giờ đá bao nhiêu tiếng
};

// Bảng điểm giữa 2 đội
export const MATCH_POINTS = { W: 3, D: 1, L: 0 };

// MVP tự tính: điểm = bàn × g + kiến tạo × a + phản lưới × og
export const MVP_POINTS = { g: 3, a: 2, og: -2 };

export const POSITIONS = { GK: "Thủ môn", DF: "Hậu vệ", MF: "Tiền vệ", FW: "Tiền đạo" };

// Sân 7: 1 thủ môn + 6 cầu thủ, liệt kê số người từ hàng thủ lên hàng công
export const FORMATIONS = { "2-3-1": [2, 3, 1], "3-2-1": [3, 2, 1], "3-1-2": [3, 1, 2], "2-2-2": [2, 2, 2] };
export const DEFAULT_FORMATION = "2-3-1";

// Tên hiển thị của HLV Trưởng. Admin không có dòng trong bảng players (accounts.pid là NULL)
// nên tên phải nằm ở đây; mọi credential do Supabase Auth giữ.
export const ADMIN_NAME = "HLV Trưởng";

// Key công khai nằm trong repo public là ĐÚNG thiết kế của Supabase, nhưng CHỈ an toàn
// khi đã bật RLS (xem supabase/02_rls.sql). Khoá bí mật (Secret key / service_role) thì
// TUYỆT ĐỐI không được để ở đây — nó bỏ qua mọi RLS.
export const SUPABASE = {
  url: "https://wrdljdygxktqvhkglhsk.supabase.co",   // Settings → Data API → Project URL
  key: "sb_publishable_3vEgk1IU5Vlt1XHM8oqDQw_j9PDhvig",   // Settings → API Keys → Publishable key
};

// Email trong Supabase Auth là `<username>@<EMAIL_DOMAIN>`. Domain không tồn tại thật
// nên phải tắt "Confirm email" trong dashboard.
export const EMAIL_DOMAIN = "top-seven.local";

// PIN là password Supabase Auth, GoTrue yêu cầu tối thiểu 6 ký tự.
export const PIN_LEN = 6;

// Bot Telegram nhắc lịch & đăng ký. Chỉ username công khai của bot — BOT_TOKEN nằm
// trong Secrets của Edge Function, KHÔNG bao giờ vào repo.
// Lịch/giới hạn đăng ký ở trên có BẢN SAO trong supabase/functions/telegram/index.ts
// (Deno không đọc được file này lúc chạy): đổi lịch là phải sửa cả hai chỗ.
export const TELEGRAM = { bot: "ios_ipay_fc_bot" };
