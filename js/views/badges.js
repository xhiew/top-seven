// Trang Danh hiệu của MỘT cầu thủ: đã có và đang chờ mở khoá. Cầu thủ chỉ xem được trang của
// chính mình; HLV mở được của từng người từ hồ sơ (ui.badgePid).
import { TITLES } from "../badges.js";
import { state } from "../db.js";
import { isAdmin, myPid } from "../auth.js";
import { ui, icon, bus, closeSheet } from "../ui.js";
import { esc } from "../utils.js";
import { playerRows, byRank, topOf, badgesOf } from "../domain.js";
import { skeleton, empty } from "./shared.js";

export const canOpenBadges = pid => isAdmin() || myPid() === pid;

const bar = (val, goal, unit = "") => `<span class="bg-bar"><i style="width:${Math.min(100, val / goal * 100)}%"></i></span><span class="bg-n">${val}/${goal}${unit}</span>`;

export function renderBadges() {
  if (!state.loaded) return skeleton();
  const pid = isAdmin() ? ui.badgePid : myPid(), rows = playerRows().sort(byRank), p = rows.find(x => x.id === pid);
  const back = `<button class="btn" data-act="tab" data-t="players">${icon("chevronLeft", 18)} Cầu thủ</button>`;
  if (!p) return `<div class="page-head"><div><h1>Danh hiệu</h1></div>${back}</div>
    ${isAdmin() ? empty("Mở hồ sơ một cầu thủ rồi bấm Danh hiệu để xem.") : `<div class="card empty">Đăng nhập để xem danh hiệu của bạn.<br><br><button class="btn primary" data-act="login">${icon("lock", 18)} Đăng nhập</button></div>`}`;

  const leads = TITLES.map(t => {
    const top = topOf(rows, t.stat), got = top?.id === pid;
    // Chưa ai có số nào thì chưa có mốc để vượt
    return { ...t, lead: true, got, foot: got || !top ? "" : bar(Math.max(0, p[t.stat]), top[t.stat], ` ${t.unit}`) };
  });
  const stacks = badgesOf(p).map(b => ({ ...b, got: b.n > 0, foot: b.goal > 1 ? bar(b.val, b.goal) : "" }));
  const all = [...leads, ...stacks], got = all.filter(b => b.got), locked = all.filter(b => !b.got);

  const card = b => `<div class="badge st-${b.k} ${b.got ? "got" : ""} ${b.lead ? "lead" : ""}">
    <span class="bg-ic">${icon(b.ic, 24)}${b.got ? (b.n > 1 ? `<i>×${b.n}</i>` : "") : `<i>${icon("lock", 11)}</i>`}</span>
    <b>${b.name}</b><span>${b.desc}</span>${b.foot}</div>`;
  const section = (title, note, list, none) => `<div class="section-title bd-sec"><h2>${title} <span class="bd-c">${list.length}</span></h2><span class="mute sm">${note}</span></div>
    ${list.length ? `<div class="badges">${list.map(card).join("")}</div>` : empty(none)}`;

  return `<div class="page-head"><div><h1>Danh hiệu</h1><p>${esc(p.name)} · đã có ${got.length}/${all.length}</p></div>${back}</div>
  ${section("Đã có", "Đạt thêm mốc là cộng dồn", got, "Chưa có danh hiệu nào, ra sân trận đầu là có ngay.")}
  ${locked.length ? section("Chờ mở khoá", "", locked, "") : ""}`;
}

export const actions = {
  openBadges({ id }) {
    if (!canOpenBadges(id)) return;
    ui.badgePid = id;
    closeSheet();
    bus.go("badges");
  },
};
