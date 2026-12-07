import { SCHEDULE } from "../config.js";
import { state } from "../db.js";
import { ui, renderSwap } from "../ui.js";
import { esc, WEEKDAYS } from "../utils.js";
import { upcomingDates, pastDates } from "../domain.js";
import { matchRow, skeleton, empty } from "./shared.js";

export function renderSchedule() {
  if (!state.loaded) return skeleton();
  const up = upcomingDates(4), past = pastDates();
  const list = ui.schedTab === "past" ? past : up;
  return `<div class="page-head"><div><h1>Lịch đấu</h1>
    <p>${WEEKDAYS[SCHEDULE.weekday]} hàng tuần · ${SCHEDULE.time} · ${esc(SCHEDULE.venue)}</p></div></div>
  <div class="seg" style="margin-bottom:14px">
    <button class="${ui.schedTab !== "past" ? "on" : ""}" data-act="schedTab" data-v="upcoming">Sắp tới</button>
    <button class="${ui.schedTab === "past" ? "on" : ""}" data-act="schedTab" data-v="past">Đã đá (${past.length})</button>
  </div>
  <div class="match-list">${list.map(matchRow).join("") || empty("Chưa có buổi nào.")}</div>`;
}

export const actions = {
  schedTab({ v }) { ui.schedTab = v; renderSwap(".match-list", ".seg button.on"); },
};
