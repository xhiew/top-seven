import { TEAM, SCHEDULE, ACCOUNTS, MATCH_POINTS } from "../config.js";
import { state, hasToken, isLocal } from "../db.js";
import { user, isAdmin } from "../auth.js";
import { ui, icon, avatar, adminAvatar, pname } from "../ui.js";
import { esc, fmtDate } from "../utils.js";
import { nextDate, record, playerRows, byRank, hasScore, evt, result, pastDates, regNotYet } from "../domain.js";
import { STATS, RES_TEXT, crest, regActions, formDots, skeleton, empty, standings } from "./shared.js";
import { hero } from "./schedule.js";
import { bannerStyle } from "./players.js";

const LEADERS = [
  ["g", "g", "Vua phá lưới", "bàn"],
  ["a", "a", "Vua kiến tạo", "kiến tạo"],
  ["mvp", "mvp", "Nhiều MVP nhất", "lần"],
  ["played", "gp", "Chuyên cần", "trận"],
];

// Thẻ dẫn đầu: cùng icon + màu chỉ số với hồ sơ, nền ăn theo avatar như thẻ cầu thủ
function leader([key, k, label, unit], rows) {
  const p = rows.reduce((m, x) => (x[key] || 0) > (m?.[key] || 0) ? x : m, null), ic = STATS[k].ic;
  const head = `<span class="ld-h st-${k}"><span class="ld-ic">${icon(ic, 17)}</span>${label}</span>`;
  if (!p) return `<div class="leader none">${head}<span class="mute sm">Chưa có ai</span></div>`;
  return `<button class="leader" data-act="openPlayer" data-id="${p.id}" data-tint="${p.id}" style="${bannerStyle(p.id)}">
    ${head}<span class="ld-b">${avatar(p.id, 46)}<span class="ld-v"><b>${p[key]}</b>${unit}</span></span>
    <b class="ld-n ellipsis">${esc(p.name)}</b><span class="ld-bg" aria-hidden="true">${icon(ic, 92)}</span>
  </button>`;
}

// Kết quả gần nhất: chỉ tỉ số, thắng/thua và ngày
function lastResult(k) {
  const e = evt(k), res = result(e);
  return `<button class="last-res" data-act="openEvent" data-k="${k}">
    <span class="lr-side">${crest("us")}<b>${esc(TEAM.short)}</b></span>
    <span class="lr-mid"><span class="lr-score">${e.us}<i>-</i>${e.them}</span><span class="score-pill res-${res}">${RES_TEXT[res]}</span></span>
    <span class="lr-side">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></span>
    <span class="lr-date">${fmtDate(k)}</span>
  </button>`;
}

export function renderHome() {
  if (!state.loaded) return skeleton();
  // Bằng nhau thì người hạng cao hơn đứng, khớp với trang Thống kê
  const k = nextDate(), rec = record(), rows = playerRows().sort(byRank), u = user();
  // Cầu thủ chưa tới ngày đăng ký thì chưa có nút nào, banner đã ghi sẵn ngày mở
  const waiting = u?.role === "player" && regNotYet(k);
  const lastDone = pastDates().find(d => hasScore(evt(d)));
  const hello = u ? `Xin chào, ${u.role === "admin" ? esc(ACCOUNTS.admin.name) : pname(u.id)}` : "Xin chào";
  const today = new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });

  return `
  ${isAdmin() && !isLocal && !hasToken() ? `<div class="banner">${icon("alert")}<span>Chưa cài token đồng bộ, thay đổi sẽ không được lưu.</span><button class="btn sm" data-act="openSettings">Cài đặt</button></div>` : ""}
  <div class="page-head"><div class="hello">${u ? (u.role === "admin" ? adminAvatar(46) : avatar(u.id, 46)) : ""}<div><h1>${hello}</h1><p class="cap">${today}</p></div></div></div>

  <div class="home-grid">
    <div class="fx-list">${hero(k, waiting ? "" : regActions(k))}</div>
    <div class="stack-lg">
      <section>
        <div class="section-title"><h2>Dẫn đầu</h2><button class="link" data-act="tab" data-t="stats">Thống kê ${icon("chevronRight", 16)}</button></div>
        <div class="leaders">${LEADERS.map(x => leader(x, rows)).join("")}</div>
      </section>
      <section>
        <div class="section-title"><h2>Kết quả gần nhất</h2><button class="link" data-act="tab" data-t="schedule">Lịch đấu ${icon("chevronRight", 16)}</button></div>
        ${lastDone ? lastResult(lastDone) : empty("Chưa có trận nào có kết quả.")}
      </section>
    </div>
  </div>

  <section class="home-standings">
    <div class="section-title"><h2>Bảng điểm đối đầu</h2><span class="mute sm">Thắng +${MATCH_POINTS.W}đ · Hoà +${MATCH_POINTS.D}đ · Thua +${MATCH_POINTS.L}đ</span></div>
    <div class="card table-card st-tables">${standings(rec, ui.teamSort, ui.teamRev)}
      <div class="hs-form"><span class="mute">Phong độ của ${esc(TEAM.short)}</span><div class="row" style="gap:4px">${formDots(rec.form)}</div></div></div>
  </section>`;
}
