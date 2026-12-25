// Lịch đấu: banner trận gần nhất + vé trận đấu (sắp tới / đã đá / đã huỷ)
import { SCHEDULE, REGISTRATION, TEAM } from "../config.js";
import { state } from "../db.js";
import { ui, bus, icon, avatar, pname, renderSwap } from "../ui.js";
import { esc, WEEKDAYS, dayParts, fmtDate, monthLabel, pad2 } from "../utils.js";
import { upcomingDates, pastDates, cancelledDates, evt, status, hasScore, result, regLists, regNotYet, kickoff, mvpOf, record } from "../domain.js";
import { statusChip, crest, miniCrest, formDots, fmtDeadline, fmtRegOpen, skeleton, empty, RES_TEXT, RES_LETTER } from "./shared.js";

const MAX_FACES = 5;

/* ===== Đếm ngược =====
   Đồng hồ tự sửa chữ tại chỗ mỗi giây, không render lại trang (render lại là mọi hiệu
   ứng chạy lại từ đầu). Chỉ khi hết giờ mới render để đổi trạng thái. Dùng cho trận kế tiếp và Recap. */
const parts = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60].map(pad2);
};
const minute = k => Math.floor((Date.now() - kickoff(k)) / 60000) + 1;
setInterval(() => {
  const cds = document.querySelectorAll("[data-cd]"), live = document.querySelector("[data-live]");
  if (document.hidden) return;
  if (live) live.textContent = `${minute(live.dataset.live)}'`;
  if (!cds.length) return;
  if ([...cds].some(cd => cd.dataset.cd <= Date.now())) return bus.render();
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const cd of cds) parts(cd.dataset.cd - Date.now()).forEach((v, i) => {
    const el = cd.children[i].firstElementChild;
    if (el.textContent === v) return;
    el.textContent = v;
    if (!calm) el.animate([{ transform: "translateY(-45%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.2, .8, .3, 1)" });
  });
}, 1000);

export const countdown = (until, label) => `<span class="fx-cd" data-cd="${+until}" role="timer" aria-label="${label}">${parts(until - Date.now()).map((v, i) => `<span><b>${v}</b><i>${["ngày", "giờ", "phút", "giây"][i]}</i></span>`).join("")}</span>`;

const daysLeft = k => {
  const d = Math.ceil((kickoff(k) - Date.now()) / 86400000);
  return d > 1 ? `Còn ${d} ngày` : "Sắp đá";
};

/* ===== Mảnh ghép dùng chung ===== */
const faces = ids => ids.length ? `<span class="fx-faces">${ids.slice(0, MAX_FACES).map(id => avatar(id, 26)).join("")}${ids.length > MAX_FACES ? `<i>+${ids.length - MAX_FACES}</i>` : ""}</span>` : "";
// Mỗi vạch là một suất chính thức
const slotBar = n => `<span class="fx-slots" aria-hidden="true">${Array.from({ length: REGISTRATION.maxPlayers }, (_, i) => `<i class="${i < n ? "on" : ""}" style="--i:${i}"></i>`).join("")}</span>`;

// extra = nút đăng ký (Tổng quan). Có nút lồng bên trong thì khung ngoài phải là <section>
export function hero(k, extra = "") {
  const tag = extra ? "section" : "button";
  const e = evt(k), st = status(k), l = regLists(k), n = l.confirmed.length;
  const mid = hasScore(e) ? `<span class="fxh-score">${e.us}<i>:</i>${e.them}</span>`
    : st === "live" ? `<span class="fxh-score live" data-live="${k}">${minute(k)}'</span>`
    : `<span class="fxh-vs">VS</span>`;
  // Độ trễ âm theo đồng hồ chung: render lại thì đèn quét tiếp, không giật về đầu
  return `<${tag} class="fx-hero" data-act="openEvent" data-k="${k}" style="--ft:-${(performance.now() / 1000 % 14).toFixed(2)}s">
    <span class="fxh-bg" aria-hidden="true"><i class="beam l"></i><i class="beam r"></i><i class="turf"></i></span>
    <span class="fxh-top"><span class="eyebrow">${st === "live" ? "Đang thi đấu" : "Trận kế tiếp"}</span>${statusChip(k)}</span>
    <span class="fxh-teams">
      <span class="team us">${crest("us")}<b>${esc(TEAM.short)}</b></span>${mid}
      <span class="team them">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></span>
    </span>
    <span class="fxh-when">${fmtDate(k)} · ${SCHEDULE.time}<small>${icon("pin", 13)} ${esc(SCHEDULE.venue)}</small></span>
    ${st === "upcoming" ? countdown(kickoff(k), daysLeft(k)) : ""}
    ${st === "cancelled" ? "" : `<span class="fxh-reg">
      <span class="row between"><span>${n}/${REGISTRATION.maxPlayers} đã chốt${l.waitlist.length ? ` · ${l.waitlist.length} chờ` : ""}</span>${faces(l.confirmed.map(x => x.id))}</span>
      ${slotBar(n)}
      ${st === "upcoming" ? `<span class="fxh-note">${icon("clock", 14)} ${regNotYet(k) ? `Mở đăng ký từ ${fmtRegOpen(k)}` : `Hạn chót ${fmtDeadline(k)}`}</span>` : ""}
    </span>`}
    ${extra ? `<div class="fxh-act">${extra}</div>` : ""}
  </${tag}>`;
}

const scorers = e => Object.entries(e.pl || {}).filter(([id, x]) => +x.g > 0 && state.data.players[id]).sort((a, b) => b[1].g - a[1].g)
  .map(([id, x]) => `${pname(id)}${x.g > 1 ? ` ×${+x.g}` : ""}`).join(", ");

function ticket(k, i) {
  const e = evt(k), dp = dayParts(k), st = status(k), res = result(e), l = regLists(k);
  const side = (s, name, score) => `<span class="fx-side ${res === (s === "us" ? "L" : "W") ? "lose" : ""}">${miniCrest(s)}<b class="ellipsis">${esc(name)}</b>${hasScore(e) ? `<span class="sc">${score}</span>` : ""}</span>`;
  const mvps = mvpOf(e).filter(id => state.data.players[id]), goals = scorers(e);
  const foot = st === "cancelled" ? `<span class="mute">Trận đấu bị huỷ</span>`
    : st === "upcoming" ? `<span class="fx-reg">${faces(l.confirmed.map(x => x.id))}<span class="mute">${l.confirmed.length}/${REGISTRATION.maxPlayers} đã chốt</span></span>${statusChip(k)}`
    : `<span class="fx-goals">${goals ? `${icon("ball", 14)}<span class="ellipsis">${goals}</span>` : `<span class="mute">${Object.keys(e.pl || {}).length} cầu thủ ra sân</span>`}</span>${mvps.length ? `<span class="fx-mvp">${icon("star", 13)}${avatar(mvps[0], 20)}<span class="ellipsis">${pname(mvps[0])}</span>${mvps.length > 1 ? `+${mvps.length - 1}` : ""}</span>` : hasScore(e) ? "" : statusChip(k)}`;
  return `<button class="fx-ticket ${st} ${res ? `r-${res}` : ""}" style="--i:${Math.min(i, 8)}" data-act="openEvent" data-k="${k}">
    <span class="fx-stub"><i>${dp.wd}</i><b>${dp.day}</b><i>${dp.month}</i></span>
    <span class="fx-body">
      <span class="fx-main"><span class="fx-sides">${side("us", TEAM.short, e.us)}${side("them", SCHEDULE.opponent, e.them)}</span>
        ${res ? `<span class="fx-res" title="${RES_TEXT[res]}" aria-label="${RES_TEXT[res]}">${RES_LETTER[res]}</span>`
        : `<span class="fx-time"><b>${SCHEDULE.time}</b>${st === "upcoming" ? `<i>${daysLeft(k)}</i>` : ""}</span>`}</span>
      <span class="fx-foot">${foot}</span>
    </span>
    ${st === "cancelled" ? `<span class="fx-stamp" aria-hidden="true">Đã huỷ</span>` : ""}
  </button>`;
}

function summary() {
  const r = record();
  if (!r.p) return "";
  const cell = (n, c, t) => `<span class="${c}"><b>${n}</b>${t}</span>`;
  return `<div class="card fx-sum">
    <div class="fx-wdl">${cell(r.w, "w", "Thắng")}${cell(r.d, "d", "Hoà")}${cell(r.l, "l", "Thua")}<span><b>${r.gf}<i>-</i>${r.ga}</b>Bàn thắng - thua</span></div>
    <div class="fx-bar" aria-hidden="true">${[["w", r.w], ["d", r.d], ["l", r.l]].filter(x => x[1]).map(([c, n]) => `<i class="${c}" style="flex:${n}"></i>`).join("")}</div>
    <div class="row between"><span class="mute sm">Phong độ gần đây</span><span class="row" style="gap:4px">${formDots(r.form)}</span></div>
  </div>`;
}

// Chèn tiêu đề tháng mỗi khi danh sách sang tháng khác
const byMonth = ks => ks.map((k, i) => `${k.slice(0, 7) !== ks[i - 1]?.slice(0, 7) ? `<h2 class="fx-month" style="--i:${Math.min(i, 8)}">${monthLabel(k.slice(0, 7))}</h2>` : ""}${ticket(k, i)}`).join("");

export function renderSchedule() {
  if (!state.loaded) return skeleton();
  const lists = { upcoming: upcomingDates(5), past: pastDates(), cancelled: cancelledDates() };
  const tab = lists[ui.schedTab] ? ui.schedTab : "upcoming", ks = lists[tab];
  const seg = [["upcoming", "Sắp tới"], ["past", `Đã đá (${lists.past.length})`], ["cancelled", `Đã huỷ (${lists.cancelled.length})`]];
  const none = { upcoming: "Chưa có trận đấu nào.", past: "Chưa có trận đấu nào đã đá.", cancelled: "Chưa có trận đấu nào bị huỷ." }[tab];
  const body = !ks.length ? empty(none) : tab === "upcoming" ? hero(ks[0]) + byMonth(ks.slice(1)) : (tab === "past" ? summary() : "") + byMonth(ks);
  return `<div class="page-head"><div><h1>Lịch đấu</h1>
    <p>${WEEKDAYS[SCHEDULE.weekday]} hàng tuần · ${SCHEDULE.time} · ${esc(SCHEDULE.venue)}</p></div></div>
  <div class="seg" style="margin-bottom:14px">
    ${seg.map(([v, t]) => `<button class="${tab === v ? "on" : ""}" data-act="schedTab" data-v="${v}">${t}</button>`).join("")}
  </div>
  <div class="fx-list">${body}</div>`;
}

export const actions = {
  schedTab({ v }) { ui.schedTab = v; renderSwap(".fx-list", ".seg button.on"); },
};
