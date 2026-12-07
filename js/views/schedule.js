import { SCHEDULE } from "../config.js";
import { state } from "../db.js";
import { ui, renderSwap } from "../ui.js";
import { esc, WEEKDAYS } from "../utils.js";
import { upcomingDates, pastDates, cancelledDates } from "../domain.js";
import { matchRow, skeleton, empty } from "./shared.js";

export function renderSchedule() {
  if (!state.loaded) return skeleton();
  const lists = { upcoming: upcomingDates(4), past: pastDates(), cancelled: cancelledDates() };
  const tab = lists[ui.schedTab] ? ui.schedTab : "upcoming";
  const seg = [["upcoming", "Sắp tới"], ["past", `Đã đá (${lists.past.length})`], ["cancelled", `Đã huỷ (${lists.cancelled.length})`]];
  const none = { upcoming: "Chưa có trận đấu nào.", past: "Chưa có trận đấu nào đã đá.", cancelled: "Chưa có trận đấu nào bị huỷ." }[tab];
  return `<div class="page-head"><div><h1>Lịch đấu</h1>
    <p>${WEEKDAYS[SCHEDULE.weekday]} hàng tuần · ${SCHEDULE.time} · ${esc(SCHEDULE.venue)}</p></div></div>
  <div class="seg" style="margin-bottom:14px">
    ${seg.map(([v, t]) => `<button class="${tab === v ? "on" : ""}" data-act="schedTab" data-v="${v}">${t}</button>`).join("")}
  </div>
  <div class="match-list">${lists[tab].map(matchRow).join("") || empty(none)}</div>`;
}

export const actions = {
  schedTab({ v }) { ui.schedTab = v; renderSwap(".match-list", ".seg button.on"); },
};
