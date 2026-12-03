import { SCHEDULE, REGISTRATION, TEAM } from "../config.js";
import { user } from "../auth.js";
import { icon } from "../ui.js";
import { esc, dayParts, fmtShort, fmtClock, dateKey } from "../utils.js";
import { evt, status, result, hasScore, regOpen, regNotYet, regLists, regPosition, regOf, deadline, regOpenAt } from "../domain.js";

export const RES_TEXT = { W: "Thắng", D: "Hoà", L: "Thua" };
export const RES_LETTER = { W: "T", D: "H", L: "B" };

export function statusChip(k) {
  const st = status(k);
  if (st === "done") { const r = result(evt(k)); return `<span class="chip res-${r}">${RES_TEXT[r]}</span>`; }
  const [c, t] = {
    upcoming: regNotYet(k) ? ["soon", "Chưa mở đăng ký"] : regOpen(k) ? ["open", "Mở đăng ký"] : ["locked", "Đã chốt danh sách"],
    live: ["live", "Đang diễn ra"],
    pending: ["pending", "Chờ kết quả"],
    cancelled: ["cancel", "Đã huỷ"],
  }[st];
  return `<span class="chip st-${c}">${t}</span>`;
}

export const formDots = form => form.length
  ? form.map(f => `<span class="fd res-${f.res}" title="${fmtShort(f.k)}">${RES_LETTER[f.res]}</span>`).join("")
  : `<span class="mute sm">Chưa có trận</span>`;

// Bảng điểm 2 đội: đội nhiều điểm hơn đứng trên
export function standings(r) {
  const rows = [
    { side: "us", name: TEAM.short, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, pts: r.pts },
    { side: "them", name: SCHEDULE.opponent, w: r.l, d: r.d, l: r.w, gf: r.ga, ga: r.gf, pts: r.oppPts },
  ].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga));
  const gd = x => (x > 0 ? `+${x}` : x);
  return `<div class="tbl-wrap standings-box"><table class="tbl standings">
    <thead><tr><th>#</th><th class="l">Đội</th><th>Tr</th><th>T</th><th>H</th><th>B</th><th class="hide-sm">BT-BB</th><th>HS</th><th>Điểm</th></tr></thead>
    <tbody>${rows.map((x, i) => `<tr class="${x.side}"><td class="rank">${i + 1}</td>
      <td class="l"><div class="who"><span class="mini-crest ${x.side}">${x.side === "us" ? "iOS" : esc(SCHEDULE.opponent.trim()[0] || "?")}</span><b class="ellipsis">${esc(x.name)}</b></div></td>
      <td>${r.p}</td><td>${x.w}</td><td>${x.d}</td><td>${x.l}</td><td class="hide-sm">${x.gf}-${x.ga}</td><td>${gd(x.gf - x.ga)}</td><td class="hl">${x.pts}</td></tr>`).join("")}</tbody>
  </table></div>`;
}

export const crest = side => side === "us"
  ? `<div class="crest us">iOS</div>`
  : `<div class="crest them">${esc(SCHEDULE.opponent.trim()[0] || "?")}</div>`;

export const fmtDeadline = k => { const d = deadline(k); return `${fmtClock(d)} ${fmtShort(dateKey(d))}`; };
export const fmtRegOpen = k => fmtShort(dateKey(regOpenAt(k)));

export const skeleton = () => `<div class="page-head"><div class="sk" style="height:34px;width:200px"></div></div>
  <div class="sk" style="height:320px;border-radius:22px"></div><div class="sk" style="height:140px;margin-top:16px"></div>`;

export const empty = text => `<div class="card empty">${text}</div>`;

export function matchRow(k) {
  const e = evt(k), dp = dayParts(k), st = status(k), l = regLists(k);
  const sub = st === "upcoming" ? `${l.confirmed.length}/${REGISTRATION.maxPlayers} đã chốt`
    : st === "cancelled" ? "Buổi đá bị huỷ"
    : `${Object.keys(e.pl || {}).length} cầu thủ ra sân`;
  const right = hasScore(e) ? `<span class="score-pill res-${result(e)}">${e.us}<i>-</i>${e.them}</span>` : statusChip(k);
  return `<button class="match-row ${st}" data-act="openEvent" data-k="${k}">
    <div class="date-block"><span>${dp.wd}</span><b>${dp.day}</b><span>${dp.month}</span></div>
    <div class="mr-body">
      <div class="mr-title">${esc(TEAM.short)} <span class="vs">vs</span> ${esc(SCHEDULE.opponent)}</div>
      <div class="mr-sub">${icon("clock", 14)} ${SCHEDULE.time} · ${sub}</div>
    </div>
    <div class="mr-right">${right}</div>
  </button>`;
}

// Nút đăng ký đi/nghỉ theo vai trò người đang đăng nhập
export function regActions(k) {
  if (evt(k).cancelled) return "";
  const u = user();
  if (!u) return `<button class="btn block" data-act="login">${icon("lock", 18)} Đăng nhập để đăng ký</button>`;
  if (u.role === "admin") return `<button class="btn block" data-act="manageReg" data-k="${k}">${icon("users", 18)} Quản lý đăng ký</button>`;
  if (regNotYet(k)) return `<div class="reg-actions"><div class="mute sm">Mở đăng ký từ ${fmtRegOpen(k)}</div></div>`;
  const cur = regOf(k, u.id), pos = regPosition(k, u.id), open = regOpen(k);
  const text = pos?.list === "confirmed" ? `Bạn đã chốt · #${pos.i + 1}`
    : pos?.list === "waitlist" ? `Bạn đang chờ · #${pos.i + 1}`
    : cur === "no" ? "Bạn đã báo nghỉ" : "Bạn chưa đăng ký";
  return `<div class="reg-actions">
    <div class="reg-me ${pos?.list || cur || "none"}">${text}</div>
    ${open ? `<div class="reg-btns">
      <button class="btn ${cur === "yes" ? "success" : ""}" data-act="register" data-k="${k}" data-v="yes">${icon("check", 18)} Đi đá</button>
      <button class="btn ${cur === "no" ? "danger" : ""}" data-act="register" data-k="${k}" data-v="no">${icon("x", 18)} Nghỉ</button>
    </div>` : `<div class="mute sm">Đã hết hạn đăng ký</div>`}
  </div>`;
}
