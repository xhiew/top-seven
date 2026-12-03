import { MVP_POINTS, MATCH_POINTS } from "../config.js";
import { state } from "../store.js";
import { ui, bus, avatar } from "../ui.js";
import { esc, monthLabel } from "../utils.js";
import { playerRows, heldCount, months, byName, record } from "../domain.js";
import { skeleton, standings } from "./shared.js";

const COLS = [["pts", "Điểm"], ["gp", "Trận"], ["g", "Bàn"], ["a", "KT"], ["og", "PL"], ["mvp", "MVP"], ["rate", "Ra sân"]];

export function renderStats() {
  if (!state.loaded) return skeleton();
  const m = ui.month, held = heldCount(m), key = ui.sortKey;
  const rows = playerRows(m).map(p => ({ ...p, rate: held ? p.played / held : 0 }));
  // phản lưới: ít hơn xếp trên
  rows.sort((a, b) => key === "name" ? byName(a, b) : (key === "og" ? a.og - b.og : b[key] - a[key]) || b.pts - a.pts || byName(a, b));
  const cell = (p, k) => k === "rate" ? (held ? `${Math.round(p.rate * 100)}%` : "—") : p[k] || 0;
  return `<div class="page-head"><div><h1>Thống kê</h1><p>${held} trận đã đá${m ? ` trong ${monthLabel(m).toLowerCase()}` : ""}</p></div>
    <select class="auto" data-change="month"><option value="">Toàn bộ</option>
      ${months().map(x => `<option value="${x}" ${x === m ? "selected" : ""}>${monthLabel(x)}</option>`).join("")}</select></div>
  <div class="section-title"><h2>Bảng điểm đối đầu</h2><span class="mute sm">Thắng +${MATCH_POINTS.W}đ · Hoà +${MATCH_POINTS.D}đ · Thua +${MATCH_POINTS.L}đ</span></div>
  <div class="card table-card" style="margin-bottom:22px">${standings(record(m))}</div>
  <div class="section-title"><h2>Cầu thủ</h2></div>
  <div class="card table-card"><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>#</th><th class="l ${key === "name" ? "on" : ""}" data-act="sort" data-key="name">Cầu thủ</th>
      ${COLS.map(([k, l]) => `<th class="${key === k ? "on" : ""}" data-act="sort" data-key="${k}">${l}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((p, i) => `<tr data-act="openPlayer" data-id="${p.id}" class="${key !== "name" && i < 3 ? `top${i + 1}` : ""}">
      <td class="rank">${i + 1}</td>
      <td class="l"><div class="who">${avatar(p.id, 30)}<b>${esc(p.name)}</b></div></td>
      ${COLS.map(([k]) => `<td class="${key === k ? "hl" : ""}">${cell(p, k)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div></div>
  <p class="mute sm" style="margin-top:10px">Điểm = bàn ×${MVP_POINTS.g} + kiến tạo ×${MVP_POINTS.a} + phản lưới ×${MVP_POINTS.og}. MVP mỗi trận là người có điểm cao nhất trận đó.
    Bấm tiêu đề cột để sắp xếp. Số liệu "Toàn bộ" đã gồm phần điều chỉnh tay.</p>`;
}

export const actions = {
  sort({ key }) { ui.sortKey = key; bus.render(); },
};
export const changes = {
  month(el) { ui.month = el.value; bus.render(); },
};
