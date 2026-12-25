import { TEAM, SCHEDULE, ACCOUNTS, MATCH_POINTS } from "../config.js";
import { TITLES } from "../badges.js";
import { state, hasToken, isLocal } from "../db.js";
import { user, isAdmin } from "../auth.js";
import { ui, icon, avatar, adminAvatar, pname } from "../ui.js";
import { esc, fmtDate, monthLabel, dec } from "../utils.js";
import { nextDate, record, prevRecord, playerRows, byRank, topOf, hasScore, evt, result, pastDates, upcomingDates, regNotYet, thisMonth, prevMonth, potmRace, potmClosed, potmOf, potyOf } from "../domain.js";
import { monthMedal, yearMedal, RES_TEXT, crest, regActions, formDots, skeleton, empty, standings } from "./shared.js";
import { hero } from "./schedule.js";
import { bannerStyle } from "./players.js";
import { recapBanner } from "./recap.js";

// Thẻ dẫn đầu: cùng icon + màu chỉ số với hồ sơ, nền ăn theo avatar như thẻ cầu thủ
function leader({ stat, k, ic, name, unit }, rows) {
  const p = topOf(rows, stat);
  const head = `<span class="ld-h st-${k}"><span class="ld-ic">${icon(ic, 17)}</span>${name}</span>`;
  if (!p) return `<div class="leader none">${head}<span class="mute sm">Chưa có ai</span></div>`;
  return `<button class="leader" data-act="openPlayer" data-id="${p.id}" data-tint="${p.id}" style="${bannerStyle(p.id)}">
    ${head}<span class="ld-b">${avatar(p.id, 46)}<span class="ld-v"><b>${p[stat]}</b>${unit}</span></span>
    <b class="ld-n ellipsis">${esc(p.name)}</b><span class="ld-bg" aria-hidden="true">${icon(ic, 92)}</span>
  </button>`;
}

// Player of the Month: người thắng tháng trước (giữ thẻ suốt tháng này) + cuộc đua tháng đang đá.
// Tháng trước còn trận chưa có kết quả thì vẫn hiện cuộc đua của tháng đó cho tới khi chốt.
function potm() {
  const now = thisMonth(), last = prevMonth(now), won = potmOf(last);
  const waiting = !potmClosed(last) && potmRace(last).length > 0, m = waiting ? last : now, race = potmRace(m);
  const winner = p => `<button class="potm-win" data-act="openPlayer" data-id="${p.id}">${avatar(p.id, 52)}
    <span class="grow"><small>${monthLabel(last)}</small><b class="ellipsis">${esc(p.name)}</b><span>${p.pts} điểm · ${p.g} bàn · ${p.a} kiến tạo</span></span>${monthMedal(last, 56)}</button>`;
  // Tháng 1 vinh danh thêm Player of the Year của năm vừa rồi
  const y = last.slice(0, 4), champs = last.endsWith("-12") ? potyOf(y) : [];
  const champ = p => `<button class="potm-win year" data-act="openPlayer" data-id="${p.id}">${avatar(p.id, 60)}
    <span class="grow"><small>${icon("rkCrown", 14)} Player of the Year</small><b class="ellipsis">${esc(p.name)}</b><span>${dec(p.score)}/100 điểm · ${p.potm} giải tháng</span></span>${yearMedal(y, 68)}</button>`;
  return `<section>
    <div class="section-title"><h2>Player of the Month</h2></div>
    <div class="stack">${champs.map(champ).join("")}${won.map(winner).join("")}
      ${race.length ? podium(m, race, waiting) : empty("Tháng này chưa đá trận nào, ai cũng còn cơ hội.")}</div>
  </section>`;
}

// Bục 3 người dẫn đầu cuộc đua tháng: nhất đứng giữa. Độ cao và màu theo hạng nên đồng hạng thì bục bằng nhau
function podium(m, race, waiting) {
  const top = race.slice(0, 3), left = upcomingDates(5).filter(k => k.startsWith(m)).length;
  const tied = race.slice(3).filter(p => p.place === top.at(-1).place).length;
  const step = p => `<button class="pd r${p.place}" data-act="openPlayer" data-id="${p.id}" aria-label="Hạng ${p.place}: ${esc(p.name)}, ${p.pts} điểm">
    <span class="pd-av">${p.place === 1 ? `<span class="pd-crown">${icon("rkCrown", 22)}</span>` : ""}${avatar(p.id, p.place === 1 ? 64 : 50)}<i>${p.place}</i></span>
    <b class="pd-n ellipsis">${esc(p.name)}</b>
    <span class="pd-b"><b>${p.pts}đ</b><small>${p.place === 1 ? "Dẫn đầu" : p.pts === top[0].pts ? "bằng điểm" : `kém ${top[0].pts - p.pts}đ`}</small></span></button>`;
  return `<div class="podium"><div class="pd-h">${monthMedal(m, 38)}<b class="grow">Đường đua tháng ${+m.slice(5)}</b><span>${waiting ? "Chờ kết quả" : left ? `Còn ${left} trận` : "Sắp chốt giải"}</span></div>
    <div class="pd-row">${[top[1], top[0], top[2]].filter(Boolean).map(step).join("")}</div>
    ${tied ? `<p>và ${tied} người nữa cùng hạng ${top.at(-1).place}</p>` : ""}</div>`;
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

  ${recapBanner()}
  <div class="home-grid">
    <div class="stack-lg">
      <div class="fx-list">${hero(k, waiting ? "" : regActions(k))}</div>
      <section>
        <div class="section-title"><h2>Kết quả gần nhất</h2><button class="link" data-act="tab" data-t="schedule">Lịch đấu ${icon("chevronRight", 16)}</button></div>
        ${lastDone ? lastResult(lastDone) : empty("Chưa có trận nào có kết quả.")}
      </section>
    </div>
    <div class="stack-lg">
      ${potm()}
      <section>
        <div class="section-title"><h2>Dẫn đầu</h2><button class="link" data-act="tab" data-t="stats">Thống kê ${icon("chevronRight", 16)}</button></div>
        <div class="leaders">${TITLES.map(x => leader(x, rows)).join("")}</div>
      </section>
    </div>
  </div>

  <section class="home-standings">
    <div class="section-title"><h2>Bảng điểm đối đầu</h2><span class="mute sm">Thắng +${MATCH_POINTS.W}đ · Hoà +${MATCH_POINTS.D}đ · Thua +${MATCH_POINTS.L}đ</span></div>
    <div class="card table-card st-tables">${standings(rec, ui.teamSort, ui.teamRev, prevRecord())}
      <div class="hs-form"><span class="mute">Phong độ của ${esc(TEAM.short)}</span><div class="row" style="gap:4px">${formDots(rec.form)}</div></div></div>
  </section>`;
}
