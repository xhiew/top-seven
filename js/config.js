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

// Tài khoản cố định. Key = id cầu thủ trong data.json, PIN mặc định 4 số.
// Cầu thủ đổi PIN trong app thì PIN mới ghi đè PIN ở đây; admin "Đặt lại PIN" sẽ quay về PIN ở đây.
export const ACCOUNTS = {
  admin: { name: "HLV Trưởng", pin: "1111", role: "admin" },
  p1: { pin: "1011", role: "player" },
  p2: { pin: "1017", role: "player" },
  p3: { pin: "1009", role: "player" },
  p4: { pin: "1012", role: "player" },
  p5: { pin: "1005", role: "player" },
  p6: { pin: "1028", role: "player" },
  p7: { pin: "1027", role: "player" },
  p8: { pin: "1008", role: "player" },
  p9: { pin: "1022", role: "player" },
  p10: { pin: "1029", role: "player" },
  p11: { pin: "1057", role: "player" },
  p12: { pin: "1014", role: "player" },
  p13: { pin: "1062", role: "player" },
  p14: { pin: "1018", role: "player" },
  p15: { pin: "1010", role: "player" },
};

export const BRANCH = "main";
