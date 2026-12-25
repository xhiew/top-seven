export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export const b64 = s => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
export const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));

/* ===== Ngày giờ (key ngày dạng YYYY-MM-DD theo giờ máy) ===== */
export const pad2 = n => String(n).padStart(2, "0");
export const dateKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const fromKey = (k, time = "00:00") => {
  const [y, m, d] = k.split("-").map(Number), [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm);
};
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
const WD_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export const fmtDate = k => { const d = fromKey(k); return `${WEEKDAYS[d.getDay()]}, ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const fmtShort = k => { const d = fromKey(k); return `${WD_SHORT[d.getDay()]} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`; };
export const dayParts = k => { const d = fromKey(k); return { day: pad2(d.getDate()), mm: pad2(d.getMonth() + 1), month: `Th${d.getMonth() + 1}`, wd: WD_SHORT[d.getDay()] }; };
// 69.8 → 69,8
export const dec = v => String(v).replace(".", ",");
export const monthLabel = m => `Tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
export const fmtClock = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
export const fmtTime = ts => { const d = new Date(ts); return `${fmtClock(d)} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`; };

/* ===== Ảnh đại diện =====
   Kiểm tra rồi chuẩn hoá ảnh người dùng chọn thành JPEG vuông nhỏ gọn, bằng canvas
   của trình duyệt (app không có dependency). Giới hạn 10MB áp lên FILE GỐC; file thật
   sự tải lên sau khi thu về 512px thường chỉ 150–250KB. */
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const AVATAR_MAX_BYTES = 10 * 1024 * 1024;
const AVATAR_SIZE = 512;

// Kiểm tra + decode file người dùng chọn. Trả ImageBitmap để màn cắt ảnh dùng.
export async function loadAvatarImage(file) {
  if (!file) throw new Error("Chưa chọn ảnh");
  if (!AVATAR_TYPES.includes(file.type)) throw new Error("Chỉ nhận ảnh PNG, JPG, WebP hoặc GIF");
  if (file.size > AVATAR_MAX_BYTES) throw new Error("Ảnh phải nhỏ hơn 10MB");
  // Decode thật sự: đuôi file và MIME do trình duyệt đoán đều có thể sai/giả
  try { return await createImageBitmap(file); } catch { throw new Error("Không đọc được ảnh này"); }
}

// Cắt vùng vuông (sx, sy, side) theo toạ độ ảnh gốc rồi thu về tối đa 512px
// (vùng nhỏ hơn thì giữ nguyên, không phóng to).
export async function cropToJpeg(bmp, sx, sy, side) {
  const out = Math.max(1, Math.round(Math.min(side, AVATAR_SIZE)));
  const c = document.createElement("canvas");
  c.width = c.height = out;
  const ctx = c.getContext("2d");
  // JPEG không có alpha: lót trắng để ảnh PNG/GIF trong suốt không thành nền đen
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out, out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, out, out);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 1));
  if (!blob) throw new Error("Không xử lý được ảnh này");
  return blob;
}

/* ===== Vẽ và chia sẻ ảnh ===== */
// crossOrigin để canvas không bị "taint" (toBlob sẽ lỗi). Lỗi tải / quá 5s → null.
export const loadImg = url => new Promise(res => {
  const img = new Image();
  const t = setTimeout(() => res(null), 5000);
  img.crossOrigin = "anonymous";
  img.onload = () => { clearTimeout(t); res(img); };
  img.onerror = () => { clearTimeout(t); res(null); };
  img.src = url;
});
// Mở bảng chia sẻ của máy; không hỗ trợ thì tải ảnh về
export async function shareCanvas(c, name, title) {
  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
