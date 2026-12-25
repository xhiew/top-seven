// Trang Danh hiệu của MỘT cầu thủ: đã có và đang chờ mở khoá. Cầu thủ chỉ xem được trang của
// chính mình; HLV mở được của từng người từ hồ sơ (ui.badgePid).
import { POTM, POTY, RECAP } from "../config.js";
import { TITLES } from "../badges.js";
import { state } from "../db.js";
import { isAdmin, myPid } from "../auth.js";
import { ui, icon, avatar, bus, openSheet, closeSheet, sheetHead } from "../ui.js";
import { esc, dec } from "../utils.js";
import { playerRows, byRank, topOf, badgesOf, potmMedals, potyMedals, thisYear, thisMonth } from "../domain.js";
import { skeleton, empty, medal, monthMedal, yearMedal, pointsRule, RIM } from "./shared.js";
import { bannerStyle } from "./players.js";

export const canOpenBadges = pid => isAdmin() || myPid() === pid;

const bar = (val, goal, unit = "") => `<span class="bg-bar"><i style="width:${Math.min(100, val / goal * 100)}%"></i></span><span class="bg-n">${val}/${goal}${unit}</span>`;

export function renderBadges() {
  if (!state.loaded) return skeleton();
  const pid = isAdmin() ? ui.badgePid : myPid(), rows = playerRows().sort(byRank), p = rows.find(x => x.id === pid);
  const head = (tail = "") => `<div class="page-head bd-head"><button class="icon-btn" data-act="tab" data-t="players" aria-label="Quay lại Cầu thủ" title="Quay lại Cầu thủ">${icon("chevronLeft")}</button><h1 class="grow">Danh hiệu</h1>${tail}</div>`;
  if (!p) return `${head()}
    ${isAdmin() ? empty("Mở hồ sơ một cầu thủ rồi bấm Danh hiệu để xem.") : `<div class="card empty">Đăng nhập để xem danh hiệu của bạn.<br><br><button class="btn primary" data-act="login">${icon("lock", 18)} Đăng nhập</button></div>`}`;

  const leads = TITLES.map(t => {
    const top = topOf(rows, t.stat), got = top?.id === pid;
    // Chưa ai có số nào thì chưa có mốc để vượt
    return { ...t, lead: true, got, foot: got || !top ? "" : bar(Math.max(0, p[t.stat]), top[t.stat], ` ${t.unit}`) };
  });
  const stacks = badgesOf(p).map(b => ({ ...b, got: b.n > 0, foot: b.goal > 1 ? bar(b.val, b.goal) : "" }));
  // Năm nay luôn là một chiếc xám bí mật, công bố ở trang cuối Recap
  const cups = potyMedals(pid), year = thisYear();
  const months = potmMedals(pid), gotM = months.filter(m => m.n).length;
  const all = [...leads, ...stacks], got = all.filter(b => b.got), locked = all.filter(b => !b.got);
  const total = got.length + gotM + (cups.length ? 1 : 0), max = all.length + months.length + 1;

  const card = (b, i) => `<div class="badge st-${b.k} ${b.got ? "got" : ""} ${b.lead ? "lead" : ""}" style="--i:${i}">
    ${medal({ ...b, locked: !b.got }, 68)}<b>${b.name}</b><span>${b.desc}</span>${b.foot}</div>`;
  const section = (title, list, none) => `<div class="section-title bd-sec"><h2>${title} <span class="bd-c">${list.length}</span></h2></div>
    ${list.length ? `<div class="badges">${list.map(card).join("")}</div>` : empty(none)}`;

  return `${head(`<button class="icon-btn" data-act="awardRules" aria-label="Cách tính điểm và giải" title="Cách tính điểm và giải">${icon("info", 22)}</button>`)}
  <div class="bd-hero" data-tint="${pid}" style="${bannerStyle(pid)}">${avatar(pid, 60)}<div class="grow"><b class="ellipsis">${esc(p.name)}</b>
    <span>Đã có ${total}/${max} huy chương</span><span class="bd-prog"><i style="width:${total / max * 100}%"></i></span></div></div>
  <div class="section-title bd-sec"><h2>Player of the Year${cups.length ? ` <span class="bd-c">×${cups.length}</span>` : ""}</h2></div>
  <div class="card potm-set year">${[...(cups.some(c => c.year === year) ? [] : [{ stat: "poty", k: "poty", num: +year, locked: true, year }]), ...cups].map((m, i) => `<span class="cup" style="--i:${i}">${medal(m, 72)}<span>${m.locked ? "Bí mật" : `${m.potm} giải tháng`}</span></span>`).join("")}</div>
  <div class="section-title bd-sec"><h2>Player of the Month <span class="bd-c">${gotM}/12</span></h2></div>
  <div class="card potm-set">${months.map((m, i) => `<span class="cup" style="--i:${i}">${medal(m, 58)}<span>${m.n ? m.wins.map(w => w.month.slice(0, 4)).join(", ") : `Tháng ${m.num}`}</span></span>`).join("")}</div>
  ${section("Đã có", got, "Chưa có danh hiệu nào, ra sân trận đầu là có ngay.")}
  ${locked.length ? section("Chờ mở khoá", locked, "") : ""}`;
}

// Popup cách tính: điểm mỗi trận → giải tháng → giải năm → viền huy chương. Số liệu lấy từ cấu hình nên luôn khớp
function rulesSheet() {
  const chain = (...xs) => `<span class="ar-chain">${xs.map(x => `<span>${x}</span>`).join(icon("chevronRight", 12))}</span>`;
  const award = (cls, md, name, lead, rows) => `<div class="ar-card ${cls}"><div class="ar-h">${md}<div class="grow"><b>${name}</b><span>${lead}</span></div></div>
    <dl>${rows.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`;
  const rim = (n, name, note) => `<div>${medal({ k: "g", ic: "ball", n }, 58)}<b>${name}</b><span>${note}</span></div>`;
  return `${sheetHead("Cách tính điểm và giải")}
  <div class="sheet-section"><h4>Điểm mỗi trận</h4><div class="card">${pointsRule()}</div></div>
  <div class="sheet-section"><h4>Giải thưởng</h4><div class="stack">
    ${award("", monthMedal(thisMonth(), 56), "Player of the Month", "Cao điểm nhất tháng", [
      ["Điều kiện", `Đá từ ${POTM.minRate * 100}% số trận của tháng`],
      ["Bằng điểm", chain("MVP", "Bàn", "Kiến tạo")],
      ["Trao giải", "Hết tháng, khi đủ kết quả các trận"]])}
    ${award("year", yearMedal(thisYear(), 56), "Player of the Year", `${POTY.parts.length} tiêu chí, tổng 100 điểm`, [
      ["Điều kiện", `Đá từ ${POTY.minRate * 100}% số trận của năm`],
      ...POTY.parts.map(p => [p.name, `${p.desc} <span class="mute">· ${dec(p.max)}đ</span>`]),
      ["Bằng điểm", chain("Giải tháng", "Phong độ", "Chuyên cần")],
      ["Trao giải", `Trang cuối Recap, ${RECAP.openTime} ngày 31/12`]])}
  </div><p class="mute sm">Bằng nhau ở mọi chỉ số thì đồng giải.</p></div>
  <div class="sheet-section"><h4>Viền huy chương</h4><div class="card ar-rims">
    ${rim(1, "Đồng", "Lần đầu đạt")}${rim(RIM.silver, "Bạc", `Từ ${RIM.silver} lần`)}${rim(RIM.gold, "Vàng", `Từ ${RIM.gold} lần`)}</div>
    <p class="mute sm">Có tia sáng là đang giữ giải hoặc đang dẫn đầu đội.</p></div>`;
}

export const actions = {
  awardRules() { openSheet(rulesSheet); },
  openBadges({ id }) {
    if (!canOpenBadges(id)) return;
    ui.badgePid = id;
    closeSheet();
    bus.go("badges");
  },
};
