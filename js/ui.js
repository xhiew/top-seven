// Thành phần giao diện dùng chung: icon, avatar, sheet, dialog, toast
import { POSITIONS } from "./config.js";
import { state, isSupabase } from "./db.js";
import { isAdmin } from "./auth.js";
import { esc, $ } from "./utils.js";

export const ui = { tab: "home", schedTab: "upcoming", year: null, sortKey: "pts", sortRev: false, teamSort: "pts", teamRev: false, lineupDate: null, lineupEdit: null, charts: {}, chartPick: null };
export const bus = { render() {}, go() {} };

// Render lại rồi đánh dấu khối vừa thay để keyframe chạy. Không dùng transition
// được: render() ghi đè innerHTML của #view nên element là mới, không có trạng
// thái "trước" để chuyển từ đó. Class .swap tự mất ở lần render sau (view không
// sinh ra nó), nhờ vậy đồng bộ dữ liệu hay tick 60s không làm chạy lại animation.
export function renderSwap(sel, ctrl) {
  bus.render();
  $(sel)?.classList.add("swap");
  if (ctrl) $(ctrl)?.classList.add("just");   // nút vừa chọn nảy lên, như tab ở thanh Menu
}

const P = {
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  pitch: '<rect x="3" y="2" width="18" height="20" rx="2"/><path d="M3 12h18"/><circle cx="12" cy="12" r="3"/><path d="M8 2v3h8V2M8 22v-3h8v3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  wand: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  sun: '<circle cx="12" cy="12" r="4.3" stroke-width="2.4"/><path d="M12 4.7v-3M12 19.3v3M19.3 12h3M4.7 12h-3M17.16 6.84l2.12-2.12M6.84 17.16l-2.12 2.12M17.16 17.16l2.12 2.12M6.84 6.84l-2.12-2.12" stroke-width="2.2" stroke-linecap="butt"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" fill="currentColor" stroke="none"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  ball: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4.5 3.3-1.7 5.2H9.2l-1.7-5.2Z"/><path d="M12 2v5M21.5 9.3l-5 1M18 20l-3.2-4.5M6 20l3.2-4.5M2.5 9.3l5 1"/>',
  boot: '<path d="M3 5v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1c0-2.5-1.5-3.6-4-4.2-2.4-.6-4-2-5-4.8H8.5C7 7 5.5 6.5 5 5Z"/><path d="M6 17v3M11.5 17v3M17 17v3M10.5 11l2.2-1.5M13 13.3l2-1.9"/>',
  trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3v1a4 4 0 0 0 4 4M17 5h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8M9.5 21a2.5 3 0 0 1 5 0"/>',
  equal: '<path d="M5 9h14M5 15h14"/>',
  diff: '<path d="M12 3v10M7 8h10M7 19h10"/>',
  hat: '<path d="M2 19h20M6 19V5h12v14M6 14h12"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-5M12 8h.01"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  del: '<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="m18 9-6 6M12 9l6 6"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  imageUp: '<path d="M21 13V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8"/><circle cx="9" cy="9" r="2"/><path d="m3 16 4-4 4 4"/><path d="M18 22v-6M15 19l3-3 3 3"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.7A8.4 8.4 0 1 1 21 11.5Z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  up: '<path d="M12 20V4M5 11l7-7 7 7"/>',
  down: '<path d="M12 4v16M5 13l7 7 7-7"/>',
  // Danh hiệu trong bảng thống kê (TIERS ở stats.js)
  rkCrown: '<path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5z"/><path d="M5 21.5h14"/>',
  rkSwords: '<path d="M4 3l13 13M20 3L7 16"/><path d="M13.5 19.5l6-6M4.5 13.5l6 6"/><path d="M17.5 17.5L21 21M6.5 17.5L3 21"/>',
  rkFlame: '<path d="M12 2.5c.5 4 6 6 6 11.5a6 6 0 0 1-12 0c0-2.5 1.2-4 2.5-5.5.3 1.5 1 2.5 2 3C10.2 8 10.5 5 12 2.5z"/>',
  rkGem: '<path d="M6.5 4h11L22 9.5 12 21 2 9.5z"/><path d="M2 9.5h20M8.5 9.5L12 21l3.5-11.5L12 4z"/>',
  rkMedal: '<path d="M8 2.5l4 6 4-6"/><circle cx="12" cy="15" r="6.5"/>',
  rkNone: '<circle cx="12" cy="12" r="9" stroke-dasharray="4 3.1"/><path d="M8.5 12h7"/>',
  rkShield: '<path d="M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z"/><path d="M8 11.5l4-3 4 3M8 15.5l4-3 4 3"/>',
};
export const icon = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;

const PALETTE = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0891b2", "#059669", "#4f46e5", "#c026d3", "#0d9488", "#d97706", "#e11d48", "#65a30d"];
// Ảnh đã tải lên (nếu có). URL đã được schema.js lọc về đúng Storage của project.
export const avatarUrl = key => state.data.avatars?.[key] || "";
const avImg = (url, size) => `<span class="av has-img" style="--s:${size}px"><img src="${esc(url)}" alt=""></span>`;

// Màu nền của avatar chữ/số khi chưa có ảnh, cố định theo id
export function avatarTint(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export function avatar(id, size = 40) {
  const url = avatarUrl(id);
  if (url) return avImg(url, size);
  const p = state.data.players[id] || {};
  const label = String(p.no || "").trim() || (String(p.name || "").trim().split(/\s+/).pop()[0] || "?").toUpperCase();
  return `<span class="av" style="--s:${size}px;--c:${avatarTint(id)}">${esc(label)}</span>`;
}
export const adminAvatar = (size = 40) => {
  const url = avatarUrl("admin");
  return url ? avImg(url, size)
    : `<span class="av" style="--s:${size}px;--c:#0f172a">${icon("lock", Math.round(size * .42))}</span>`;
};
export const pname = id => esc(state.data.players[id]?.name || "?");
export const posBadge = pos => POSITIONS[pos] ? `<span class="pos pos-${pos}">${pos}</span>` : "";

/* ===== Toast ===== */
// Popup "busy" phải đứng tối thiểu MIN_BUSY rồi mới nhường chỗ cho kết quả.
// Cửa chặn này nằm ở đây chứ không ở nơi gọi, vì nhiều action tự toast ngay sau
// khi ghi (register, deletePlayer…) — enqueue() chạy đồng bộ nên popup và toast
// kết quả rơi vào cùng một tick: để 0 thì trình duyệt chưa paint frame nào, popup
// bị bỏ "show" trước khi ai kịp thấy. Vì vậy MIN_BUSY > 0 là điều kiện để popup
// loading tồn tại ở các lệnh ghi qua queue, không phải chỉ là hiệu ứng cho đẹp.
// Thông báo cụ thể của action được giữ, chỉ lỗi mới ghi đè được nó.
const MIN_BUSY = 700;
// EXIT phải khớp transition của .toast trong css/app.css — đổi một bên thì đổi cả hai
const EXIT = 300;
// busy là cờ riêng, KHÔNG hỏi truthy của busyAt: busyAt là mốc thời gian, mốc 0 là hợp lệ
let busy = false, busyAt = 0, queued = null, qTimer = 0;
// told = lượt ghi này đã có thông báo cụ thể (action tự toast) hay chưa. "Đã lưu"
// của app.js là dự phòng cho các lệnh ghi không tự toast, nên nó phải im khi đã có
// câu cụ thể — không thì người dùng ăn hai toast liền nhau cho cùng một việc.
let told = false;

function paint(el, msg, type) {
  el.className = `toast show ${type}`;
  if (type !== "busy") return void (el.textContent = msg);
  // Dựng bằng node thật chứ không innerHTML: msg có thể mang dữ liệu người dùng nhập
  const ldr = document.createElement("span");
  ldr.className = "ldr";
  const img = document.createElement("img");
  img.src = "logo.png"; img.alt = ""; img.width = 18; img.height = 18;
  ldr.append(img);
  el.replaceChildren(ldr, document.createTextNode(msg));
}

export function toast(msg, type = "") {
  const el = $("#toast");
  clearTimeout(el._t);
  if (type === "busy") {
    clearTimeout(qTimer); queued = null; busy = true; busyAt = Date.now(); told = false;
    return paint(el, msg, "busy");
  }
  told = true;
  if (busy) {
    if (!queued || type === "error") queued = { msg, type };
    clearTimeout(qTimer);
    qTimer = setTimeout(exit, Math.max(0, MIN_BUSY - (Date.now() - busyAt)));
    return;
  }
  clearTimeout(qTimer);
  paint(el, msg, type);
  // Bỏ "show" thôi, giữ lại class màu: xoá cả className lúc đang trượt lên sẽ
  // làm nền toast đổi màu giữa chừng. paint() lần sau ghi đè sạch className.
  el._t = setTimeout(() => { el.classList.remove("show"); }, 2600);
}

// Popup trượt LÊN khuất hẳn, chờ hết transition rồi kết quả mới trượt XUỐNG
function exit() {
  const q = queued;
  busy = false; queued = null;
  $("#toast").classList.remove("show");
  qTimer = setTimeout(() => toast(q.msg, q.type), EXIT);
}

// Chỉ toast khi lượt ghi chưa có thông báo nào cụ thể hơn
export const toastFallback = (msg, type = "success") => { if (!told) toast(msg, type); };

export function hideToast() {
  const el = $("#toast");
  clearTimeout(el._t); clearTimeout(qTimer);
  busy = false; queued = null; told = false;
  el.className = "toast";
}

/* ===== Chặn bấm lại khi đang chờ request =====
   Dùng cho các hành động PHẢI chờ mạng (gọi Edge Function, đổi PIN qua GoTrue,
   tải lại dữ liệu). app.js bỏ qua phần tử disabled nên đây là chặn thật, không
   chỉ là hiệu ứng. Các lệnh ghi thường không cần: chúng áp lạc quan rồi xếp vào
   hàng chờ, chặn lại sẽ làm UI chậm đi vô ích. */
export async function busyBtn(el, fn, label = "Đang xử lý…") {
  if (!el || el.disabled) return;
  // Giữ node con thật rồi gắn lại, KHÔNG đi qua innerHTML: không serialise/parse lại
  // HTML, nên không có sink XSS và cũng không cần esc() cho label (nó là text node).
  const kids = [...el.childNodes];
  const spin = document.createElement("i");
  spin.className = "spin";
  el.disabled = true;
  el.replaceChildren(spin, document.createTextNode(` ${label}`));
  try {
    return await fn();
  } finally {
    // fn() có thể đã đóng/vẽ lại sheet → el thành node rời, gắn lại cũng vô hại
    el.disabled = false;
    el.replaceChildren(...kids);
  }
}

/* ===== Bọc kết quả của hàm CRUD trong db.js, báo khi backend chưa ghi được ===== */
export function write(ok) {
  if (ok) return true;
  toast(isSupabase
    ? "Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình"
    : isAdmin() ? "Chưa cài token đồng bộ, mở Tài khoản → Cài đặt" : "HLV Trưởng chưa bật đồng bộ dữ liệu", "error");
  return false;
}

/* ===== Sheet (bảng trượt từ dưới lên), có ngăn xếp để quay lại ===== */
let current = null, stack = [];
export const sheetOpen = () => !!current;
export const canBack = () => stack.length > 0;

export function openSheet(render, { replace = false } = {}) {
  if (current && !replace) stack.push(current);
  else if (replace) stack = [];
  current = render;
  refreshSheet();
  const el = $("#sheet");
  el.hidden = false;
  $(".sheet-panel", el).scrollTop = 0;
  requestAnimationFrame(() => el.classList.add("open"));
  document.body.classList.add("noscroll");
}
export function refreshSheet() { if (current) $("#sheetBody").innerHTML = current(); }
export function backSheet() {
  current = stack.pop() || null;
  if (!current) return closeSheet();
  refreshSheet();
}
export function closeSheet() {
  const el = $("#sheet");
  current = null;
  stack = [];
  el.classList.remove("open");
  document.body.classList.remove("noscroll");
  setTimeout(() => { if (!current) el.hidden = true; }, 260);
}
export function sheetHead(title, sub = "", backAct = "") {
  const back = backAct || (canBack() ? "backSheet" : "");
  return `<div class="sheet-head">
    ${back ? `<button class="icon-btn" data-act="${back}" aria-label="Quay lại">${icon("chevronLeft")}</button>` : ""}
    <div class="sh-t">${sub ? `<span class="eyebrow">${sub}</span>` : ""}<h2>${title}</h2></div>
    <button class="icon-btn" data-act="closeSheet" aria-label="Đóng">${icon("x")}</button>
  </div>`;
}

/* ===== Hộp thoại xác nhận ===== */
export function confirmDialog({ title, message = "", ok = "Đồng ý", danger = false, ic = danger ? "alert" : "info" }) {
  return new Promise(res => {
    const el = $("#dialog");
    el.innerHTML = `<div class="dialog-card ask ${danger ? "bad" : ""}" role="alertdialog"><span class="ask-ic">${icon(ic, 28)}</span><h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ""}
      <div class="dialog-actions"><button class="btn" data-r="0">Không</button><button class="btn ${danger ? "danger" : "primary"}" data-r="1">${esc(ok)}</button></div></div>`;
    el.hidden = false;
    el.onclick = e => {
      const b = e.target.closest("[data-r]");
      if (!b && e.target !== el) return;
      el.hidden = true;
      el.onclick = null;
      res(b?.dataset.r === "1");
    };
  });
}
