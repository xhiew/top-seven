// Danh hiệu. Thêm mục mới chỉ cần thêm 1 dòng vào đây, hồ sơ và trang Danh hiệu tự cập nhật.
// stat = tên chỉ số trong statsFor() (js/domain.js), ic = icon trong js/ui.js, k = class màu st-*

// Người ĐANG dẫn đầu đội ở một chỉ số, bị vượt qua là mất
export const TITLES = [
  { stat: "g", k: "g", ic: "ball", name: "Vua phá lưới", desc: "Nhiều bàn nhất đội", unit: "bàn" },
  { stat: "a", k: "a", ic: "boot", name: "Vua kiến tạo", desc: "Nhiều kiến tạo nhất đội", unit: "kiến tạo" },
  { stat: "mvp", k: "mvp", ic: "star", name: "Nhiều MVP nhất", desc: "Nhiều lần MVP nhất đội", unit: "lần" },
  { stat: "played", k: "gp", ic: "pitch", name: "Chuyên cần", desc: "Ra sân nhiều nhất đội", unit: "trận" },
];

// Danh hiệu cộng dồn: cứ đủ goal là thêm 1 (10 kiến tạo = 2 lần "5 kiến tạo"), đã có thì không mất.
// once = chỉ trao 1 lần. stat "runs" = độ dài từng chuỗi ra sân: chuỗi 7 trận = 2 lần chuỗi 3.
export const BADGES = [
  { stat: "played", goal: 1, once: true, k: "gp", ic: "pitch", name: "Ra mắt", desc: "Đá trận đầu tiên" },
  { stat: "g", goal: 1, once: true, k: "g", ic: "ball", name: "Khai hoả", desc: "Ghi bàn đầu tiên" },
  { stat: "runs", goal: 3, k: "streak", ic: "flame", name: "Vào guồng", desc: "Mỗi 3 trận ra sân liên tiếp" },
  { stat: "runs", goal: 5, k: "streak", ic: "flame", name: "Bền bỉ", desc: "Mỗi 5 trận ra sân liên tiếp" },
  { stat: "runs", goal: 10, k: "streak", ic: "flame", name: "Không thể cản", desc: "Mỗi 10 trận ra sân liên tiếp" },
  { stat: "played", goal: 10, k: "gp", ic: "calendar", name: "Trụ cột", desc: "Mỗi 10 trận ra sân" },
  { stat: "a", goal: 5, k: "a", ic: "boot", name: "Chân chuyền", desc: "Mỗi 5 kiến tạo" },
  { stat: "ht", goal: 1, k: "ht", ic: "hat", name: "Hattrick", desc: "Mỗi trận ghi từ 3 bàn" },
  { stat: "mvp", goal: 1, k: "mvp", ic: "star", name: "Ngôi sao", desc: "Mỗi lần giành MVP" },
  { stat: "cs", goal: 1, k: "cs", ic: "shield", name: "Lá chắn", desc: "Mỗi trận giữ sạch lưới (thủ môn, hậu vệ)" },
];
