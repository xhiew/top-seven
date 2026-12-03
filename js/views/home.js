import { SCHEDULE, REGISTRATION, TEAM, ACCOUNTS } from "../config.js";
import { state, hasToken, isLocal } from "../store.js";
import { user, isAdmin } from "../auth.js";
import { icon, avatar, pname } from "../ui.js";
import { esc, fmtCountdown, fmtShort } from "../utils.js";
import { nextDate, status, regLists, kickoff, record, playerRows, hasScore, evt, pastDates } from "../domain.js";
import { statusChip, regActions, crest, formDots, matchRow, fmtDeadline, skeleton, empty } from "./shared.js";

const LEADERS = [
  ["g", "Vua phá lưới", "ball", "#e11d48", "bàn"],
  ["a", "Vua kiến tạo", "target", "#2563eb", "kiến tạo"],
  ["mvp", "Nhiều MVP nhất", "star", "#eab308", "lần"],
  ["played", "Chuyên cần", "flame", "#ea580c", "trận"],
];

export function renderHome() {
  if (!state.loaded) return skeleton();
  const k = nextDate(), st = status(k), l = regLists(k), max = REGISTRATION.maxPlayers;
  const rec = record(), rows = playerRows(), u = user();
  const best = key => rows.reduce((m, p) => (p[key] || 0) > (m?.[key] || 0) ? p : m, null);
  const lastDone = pastDates().find(d => hasScore(evt(d)));
  const hello = u ? `Xin chào, ${u.role === "admin" ? esc(ACCOUNTS.admin.name) : pname(u.id)}` : "Xin chào";
  const today = new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
  const when = st === "upcoming" ? `Còn ${fmtCountdown(kickoff(k) - Date.now())}` : st === "live" ? "Đang diễn ra" : st === "cancelled" ? "Buổi này đã huỷ" : "Chờ kết quả";

  return `
  ${isAdmin() && !isLocal && !hasToken() ? `<div class="banner">${icon("alert")}<span>Chưa cài token đồng bộ, thay đổi sẽ không được lưu.</span><button class="btn sm" data-act="openSettings">Cài đặt</button></div>` : ""}
  <div class="page-head"><div><h1>${hello}</h1><p class="cap">${today}</p></div></div>

  <div class="home-grid">
    <div class="stack-lg">
      <section class="match-hero" data-act="openEvent" data-k="${k}">
        <div class="mh-top"><span class="eyebrow">Trận tiếp theo</span>${statusChip(k)}</div>
        <div class="mh-teams">
          <div class="team">${crest("us")}<b>${esc(TEAM.short)}</b></div>
          <div class="mh-vs"><span class="t">${SCHEDULE.time}</span><span>${fmtShort(k)}</span></div>
          <div class="team">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></div>
        </div>
        <div class="mh-meta"><span>${icon("pin", 15)} ${esc(SCHEDULE.venue)}</span><span>${icon("clock", 15)} ${when}</span></div>
        ${st === "cancelled" ? "" : `<div class="mh-reg">
          <div class="progress"><i style="width:${Math.min(100, l.confirmed.length / max * 100)}%"></i></div>
          <div class="row between mh-count"><span><b>${l.confirmed.length}</b>/${max} đã chốt${l.waitlist.length ? ` · ${l.waitlist.length} chờ` : ""}</span><span>Hạn chót ${fmtDeadline(k)}</span></div>
          ${regActions(k)}
        </div>`}
      </section>

      <section>
        <div class="section-title"><h2>Kết quả gần nhất</h2><button class="link" data-act="tab" data-t="schedule">Lịch đấu ${icon("chevronRight", 16)}</button></div>
        ${lastDone ? matchRow(lastDone) : empty("Chưa có trận nào có kết quả.")}
      </section>
    </div>

    <div class="stack-lg">
      <section class="card">
        <div class="row between"><h3>Thành tích đối đầu</h3><span class="mute sm">vs ${esc(SCHEDULE.opponent)}</span></div>
        <div class="record">
          <div><b>${rec.p}</b><span>Trận</span></div>
          <div class="w"><b>${rec.w}</b><span>Thắng</span></div>
          <div class="d"><b>${rec.d}</b><span>Hoà</span></div>
          <div class="l"><b>${rec.l}</b><span>Thua</span></div>
        </div>
        <div class="kv"><span class="mute">Bàn thắng – thua</span><b>${rec.gf} – ${rec.ga}</b></div>
        <div class="kv"><span class="mute">Phong độ 5 trận</span><div class="row" style="gap:4px">${formDots(rec.form)}</div></div>
      </section>

      <section>
        <div class="section-title"><h2>Dẫn đầu</h2><button class="link" data-act="tab" data-t="stats">Thống kê ${icon("chevronRight", 16)}</button></div>
        <div class="leaders">${LEADERS.map(([key, label, ic, color, unit]) => {
          const b = best(key);
          return `<button class="leader" ${b ? `data-act="openPlayer" data-id="${b.id}"` : "disabled"}>
            <div class="lh"><span>${label}</span><span class="lic" style="color:${color};background:${color}1a">${icon(ic, 16)}</span></div>
            <div class="lv">${b ? avatar(b.id, 36) : ""}<div style="min-width:0"><b>${b ? esc(b.name) : "Chưa có"}</b><span class="mute sm">${b ? `${b[key]} ${unit}` : "—"}</span></div></div>
          </button>`;
        }).join("")}</div>
      </section>
    </div>
  </div>`;
}
