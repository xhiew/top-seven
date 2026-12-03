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
export const monthLabel = m => `Tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
export const fmtClock = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
export const fmtTime = ts => { const d = new Date(ts); return `${fmtClock(d)} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`; };
export const fmtCountdown = ms => {
  if (ms <= 0) return "Đã bắt đầu";
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60;
  return d ? `${d} ngày ${h} giờ` : h ? `${h} giờ ${mi} phút` : `${mi} phút`;
};
