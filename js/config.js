/* ===== CẤU HÌNH ĐỘI ===== */
export const TEAM = { name: "iOS", short: "iOS", slogan: "Phong độ là nhất thời, đẳng cấp là mãi mãi" };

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

// Điểm cầu thủ mỗi trận (cũng dùng để chọn MVP). app = ra sân, cs = giữ sạch lưới, diff = thắng cách biệt từ WIN_BY bàn;
// thủ môn và hậu vệ (BACK_LINE) có mức ra sân riêng (appBack) và là nhóm duy nhất được cs, diff.
// csFront = giữ sạch lưới, cho tiền vệ và tiền đạo.
// Điểm luôn tính lại từ kết quả nên sửa ở đây là đổi luôn điểm, MVP và giải của các trận đã đá.
export const PLAYER_POINTS = { app: 1, appBack: 3, g: 3, a: 2, og: -1, cs: 3, diff: 2, csFront: 1 };
export const WIN_BY = 2;
// Đá đủ mọi trận trong tháng (ít nhất minGames trận) thì tháng đó cộng thêm pts, ngoài trần điểm mỗi trận
export const FULL_MONTH = { minGames: 4, pts: 2 };
export const BACK_LINE = ["GK", "DF"];
export const MAX_MATCH_POINTS = 10;   // trần điểm 1 người trong 1 trận
export const HATTRICK = 3;            // số bàn trong 1 trận để tính 1 hattrick

// Player of the Month: phải đá ít nhất minRate số trận của tháng. Hết tháng mà còn trận chưa nhập
// kết quả thì chờ thêm tối đa graceDays ngày rồi mới chốt
export const POTM = { minRate: .5, graceDays: 7 };

// Player of the Year: max = điểm tối đa của tiêu chí, cộng lại phải đủ 100. Lá chắn thấp hơn vì đội ít hậu vệ, dễ ăn trọn điểm. Chỉ xét người đá từ minRate số trận của năm; Recap xếp hạng top người.
// maxAgainst = thủng lưới tối đa ngần này bàn thì trận đó tính cho Lá chắn. k khớp với các điểm thành phần ở potyRace()
const WALL_MAX = 2;
export const POTY = {
  minRate: .5, maxAgainst: WALL_MAX, top: 5,
  parts: [
    { k: "potm", max: 22.5, ic: "trophy", name: "Giải tháng", desc: "Số lần Player of the Month" },
    { k: "form", max: 22.5, ic: "flame", name: "Phong độ", desc: "Điểm trung bình mỗi trận" },
    { k: "go", max: 22.5, ic: "calendar", name: "Chuyên cần", desc: "Tỉ lệ trận có mặt" },
    { k: "team", max: 22.5, ic: "users", name: "Ảnh hưởng", desc: "Kết quả của đội khi có mặt" },
    { k: "wall", max: 10, ic: "shield", name: "Lá chắn", desc: `Trận đá thủ môn, hậu vệ, thủng tối đa ${WALL_MAX} bàn` },
  ],
};

// Recap cuối năm: đếm ngược trên trang chủ trong teaseDays ngày cuối năm, mở lúc openTime ngày 31/12, hiện tới hết ngày untilJan tháng 1. Hạng mục về tỉ lệ thắng / cặp đôi cần ít nhất minMatches trận;
// giải theo thói quen đăng ký cần có mặt từ minRate số trận
export const RECAP = { teaseDays: 5, openTime: "14:00", untilJan: 15, minMatches: 3, minRate: .5, maxFun: 2 };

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

/* ===== BACKEND DỮ LIỆU =====
   "supabase" — Postgres + RLS, đọc/ghi qua REST (js/supabase.js). Ghi theo từng dòng.
   "json"     — data.json + GitHub Contents API (js/store.js). Cách cũ, giữ làm đường quay về.
   Đổi sang "supabase" sau khi đã điền SUPABASE bên dưới và chạy supabase/schema.sql. */
export const BACKEND = "supabase";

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

// Backend supabase dùng PIN làm password Supabase Auth (GoTrue yêu cầu tối thiểu 6 ký tự).
// Backend json vẫn dùng PIN 4 số trong ACCOUNTS ở trên.
export const PIN_LEN = BACKEND === "supabase" ? 6 : 4;

// Bot Telegram nhắc lịch & đăng ký. Chỉ username công khai của bot — BOT_TOKEN nằm
// trong Secrets của Edge Function, KHÔNG bao giờ vào repo.
// Lịch/giới hạn đăng ký ở trên có BẢN SAO trong supabase/functions/telegram/index.ts
// supabase/functions/zalo/index.ts VÀ supabase/functions/socchat/index.ts:
// đổi lịch là phải sửa CẢ BỐN chỗ.
export const TELEGRAM = { bot: "ios_ipay_fc_bot" };

// Bot Zalo. ZALO_BOT_TOKEN nằm trong Secrets của Edge Function, KHÔNG bao giờ vào repo.
// chatLink là link chat với bot "Bot iPAY iOS FC", lấy bằng Chia sẻ trong Zalo. Không
// phải bí mật: chỉ là địa chỉ chat công khai. Docs Zalo không mô tả cách người dùng cuối
// tìm bot (getMe chỉ trả account_name kiểu "bot.VDKyGxQvc", không có username công khai)
// nên link này là đường duy nhất. Sheet "Kết nối Zalo" vẫn PHẢI chạy đúng khi chuỗi này
// rỗng — có link thì hiện nút Mở chat với bot, không có thì chỉ hướng dẫn bằng chữ.
export const ZALO = { chatLink: "https://zalo.me/331787226973471477" };
