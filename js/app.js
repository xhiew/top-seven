import { TEAM } from "./config.js";
import { state, subscribe, load, flush, pendingCount, isLocal, isSupabase, configured, localWritesLive } from "./db.js";
import { user } from "./auth.js";
import { ui, bus, icon, avatar, adminAvatar, pname, closeSheet, backSheet, sheetOpen, toast, toastFallback, hideToast } from "./ui.js";
import { $, esc } from "./utils.js";
import { theme as currentTheme, toggleTheme } from "./theme.js";
import { renderHome } from "./views/home.js";
import { renderSchedule, actions as scheduleActions } from "./views/schedule.js";
import { renderLineup, actions as lineupActions } from "./views/lineup.js";
import { renderPlayers, actions as playerActions, forms as playerForms } from "./views/players.js";
import { renderBadges, actions as badgeActions } from "./views/badges.js";
import { renderStats, actions as statsActions, changes as statsChanges } from "./views/stats.js";
import { actions as eventActions, forms as eventForms, changes as eventChanges } from "./views/event.js";
import { actions as accountActions, forms as accountForms, handleKey } from "./views/account.js";
import { actions as recapActions } from "./views/recap.js";
import { avatarActions, avatarChanges } from "./views/shared.js";

const TABS = [
  ["home", "Tổng quan", "home", renderHome],
  ["schedule", "Lịch đấu", "calendar", renderSchedule],
  ["lineup", "Đội hình", "pitch", renderLineup],
  ["players", "Cầu thủ", "users", renderPlayers],
  ["stats", "Thống kê", "chart", renderStats],
];
// Trang con không có nút riêng trên thanh điều hướng: [khoá, tab cha được tô sáng, hàm vẽ]
const PAGES = [["badges", "players", renderBadges]];
const pageOf = t => PAGES.find(p => p[0] === t);
const isRoute = t => TABS.some(x => x[0] === t) || !!pageOf(t);

const navButtons = size => TABS.map(([t, label, ic]) => `<button class="${(pageOf(ui.tab)?.[1] || ui.tab) === t ? "on" : ""}" data-act="tab" data-t="${t}">${icon(ic, size)}<span>${label}</span></button>`).join("");

function syncChip() {
  if (isLocal) return `<span class="sync">Chế độ xem thử</span>`;
  if (isSupabase && !configured) return `<span class="sync error">${icon("alert", 14)}Chưa cấu hình Supabase</span>`;
  // Chạy local vẫn ghi thật vào Supabase — hiện chip để không nhầm là đang thử nghiệm
  if (localWritesLive && state.sync === "idle") return `<span class="sync error">${icon("alert", 14)}Local</span>`;
  // "Đang lưu" / "Đã lưu" đã chuyển hết sang toast — header không còn loading nữa.
  // Riêng lỗi thì giữ lại ở đây vì toast không bấm được (pointer-events: none),
  // mà đây là chỗ duy nhất có nút Thử lại.
  if (state.sync === "error") return `<button class="sync error" data-act="retrySync" title="${esc(state.syncError)}">${icon("alert", 14)}Lỗi lưu · Thử lại</button>`;
  return "";
}

const themeBtn = () => {
  const dark = currentTheme() === "dark";
  return `<button class="theme-sw" data-act="theme" role="switch" aria-checked="${dark}" aria-label="Giao diện tối" title="${dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}"><span class="theme-knob"></span><span class="theme-ic sun">${icon("sun", 14)}</span><span class="theme-ic moon">${icon("moon", 14)}</span></button>`;
};

function header() {
  const u = user();
  const userBtn = !u
    ? `<button class="btn sm primary" data-act="login">${icon("user", 16)}<span class="hide-xs">Đăng nhập</span></button>`
    : `<button class="user-btn" data-act="openMenu">${u.role === "admin" ? adminAvatar(30) : avatar(u.id, 30)}<span class="un">${u.role === "admin" ? "Manager" : pname(u.id)}</span></button>`;
  return `<div class="wrap hdr-inner">
    <button class="brand" data-act="tab" data-t="home"><img class="logo" src="logo.png" alt="" width="38" height="38"><div class="brand-t"><b>${esc(TEAM.name)}</b><span>${esc(TEAM.slogan)}</span></div></button>
    <nav class="topnav">${navButtons(18)}</nav>
    <div class="hdr-right">${themeBtn()}${syncChip()}${userBtn}</div>
  </div>`;
}

function render() {
  $("#header").innerHTML = header();
  $("#view").innerHTML = (pageOf(ui.tab)?.[2] || (TABS.find(t => t[0] === ui.tab) || TABS[0])[3])();
  $("#tabbar").innerHTML = navButtons(22);
}

function go(tab) {
  if (!isRoute(tab)) tab = "home";
  ui.tab = tab;
  history.replaceState(null, "", `#${tab}`);
  render();
  // Phải gắn SAU render: nút cũ vừa bị thay, keyframe chỉ chạy trên element mới
  document.querySelectorAll(".tabbar button.on, .topnav button.on").forEach(b => b.classList.add("just"));
  // Các vé, hàng, vị trí trên sân lần lượt hiện ra khi vào trang
  document.querySelectorAll(".fx-list, .st-tables, .lineup-layout, .badges, .potm-set, .podium, .hof").forEach(el => el.classList.add("swap"));
  scrollTo(0, 0);
}
bus.render = render;
bus.go = go;

const actions = {
  ...scheduleActions, ...lineupActions, ...playerActions, ...badgeActions, ...recapActions, ...statsActions, ...eventActions, ...accountActions, ...avatarActions,
  tab({ t }) { closeSheet(); go(t); },
  theme() { toggleTheme(); },   // không render lại: xem chú thích trong js/theme.js
  closeSheet() { closeSheet(); },
  backSheet() { backSheet(); },
  retrySync() { state.sync = "pending"; flush(); },
};
const forms = { ...playerForms, ...eventForms, ...accountForms };
const changes = { ...statsChanges, ...eventChanges, ...avatarChanges };

document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  fn(el.dataset, el, e);
});
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-form]");
  if (!f) return;
  e.preventDefault();
  forms[f.dataset.form]?.(new FormData(f), f);
});
document.addEventListener("change", e => {
  const el = e.target.closest("[data-change]");
  if (el) changes[el.dataset.change]?.(el);
});
// Nhập bàn/kiến tạo trong form kết quả → tự tick ra sân
document.addEventListener("input", e => {
  const t = e.target;
  if (t.matches(".pl-table input.n") && +t.value > 0) {
    const cb = t.closest(".r")?.querySelector("input[type=checkbox]");
    if (cb) cb.checked = true;
  }
});
document.addEventListener("keydown", e => {
  if (handleKey(e)) return e.preventDefault();
  if (e.key === "Escape") {
    if (!$("#dialog").hidden) $("#dialog").click();
    else if (sheetOpen()) closeSheet();
  }
});

const BUSY = { pending: 1, saving: 1 };
let savedTimer = 0, lastSync = "idle";
subscribe(() => {
  render();
  // Ghi là lạc quan: write() đã trả true từ trước, nên toàn bộ phản hồi của lượt
  // ghi nằm ở toast — chip trên header rất dễ bị bỏ qua trên điện thoại.
  if (state.sync !== lastSync) {
    // "Đã lưu" chỉ là dự phòng: action nào đã tự toast câu cụ thể thì câu đó thắng
    if (BUSY[state.sync]) { if (!BUSY[lastSync]) toast("Đang lưu…", "busy"); }
    else if (state.sync === "saved") toastFallback("Đã lưu");
    else if (state.sync === "error") toast(state.syncError, "error");
    else if (BUSY[lastSync]) hideToast();   // về idle giữa chừng, đừng để popup kẹt
  }
  lastSync = state.sync;
  if (state.sync === "saved") {
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { if (state.sync === "saved") { state.sync = "idle"; render(); } }, 2000);
  }
});

window.addEventListener("beforeunload", e => { if (pendingCount()) { e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !pendingCount() && !sheetOpen()) load();
});
// cập nhật đồng hồ đếm ngược / trạng thái trận mỗi phút
setInterval(() => { if (!document.hidden && !sheetOpen() && ["home", "schedule"].includes(ui.tab)) render(); }, 60000);

window.addEventListener("hashchange", () => {
  const t = location.hash.slice(1);
  if (t !== ui.tab && isRoute(t)) { closeSheet(); go(t); }
});

ui.tab = isRoute(location.hash.slice(1)) ? location.hash.slice(1) : "home";
render();
load();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
