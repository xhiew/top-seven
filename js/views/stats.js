import { MVP_POINTS, MATCH_POINTS, TEAM, SCHEDULE } from "../config.js";
import { state } from "../db.js";
import { ui, bus, avatar, icon, renderSwap, toast } from "../ui.js";
import { $, esc, monthLabel, dayParts, fmtDate } from "../utils.js";
import { playerRows, heldCount, months, byName, record, playerSeries, teamSeries } from "../domain.js";
import { skeleton, standings } from "./shared.js";
import { lineChart } from "./chart.js";

const COLS = [["rate", "Ra sân"], ["gp", "Trận"], ["g", "Bàn"], ["a", "KT"], ["og", "PL"], ["mvp", "MVP"], ["pts", "Điểm"]];
const EDGE = 5;       // số người được tô ở đầu và cuối bảng
const MAX_LINES = 8;  // bằng số màu --s1…--s8 trong app.css

// Tô 5 người đầu / 5 người cuối theo cột đang sắp xếp. Cả bảng bằng nhau (chưa đá trận
// nào) thì không tô ai; đội ít người thì nhóm đầu được ưu tiên, không ai dính cả hai.
function edgeClass(rows, i, key) {
  if (key === "name" || rows.every(p => p[key] === rows[0][key])) return "";
  if (i < EDGE) return `top${i + 1}`;
  const low = i - (rows.length - EDGE) + 1;   // 1…5, 5 là người chót bảng
  return low > 0 ? `low low${low}` : "";
}

const axis = dates => ({
  labels: ["Đầu", ...dates.map(k => { const d = dayParts(k); return `${d.day}/${d.mm}`; })],
  titles: ["Trước trận đầu", ...dates.map(fmtDate)],
});

// Nút mở/ẩn + nội dung biểu đồ; body là hàm để lúc đang ẩn thì không phải tính gì
const chartPanel = (id, label, body) => {
  const on = !!ui.charts[id];
  return `<div class="chart-wrap" id="chart-${id}">
    <button class="btn block" data-act="toggleChart" data-id="${id}" aria-expanded="${on}">${icon("chart", 18)} ${on ? "Ẩn" : "Xem"} ${label}</button>
    ${on ? `<div class="card chart-card">${body()}</div>` : ""}
  </div>`;
};
const noData = `<p class="mute sm chart-none">Chưa có trận nào để vẽ biểu đồ.</p>`;

function teamChart(m) {
  const t = teamSeries(m);
  if (!t.dates.length) return noData;
  const series = [{ key: "us", name: TEAM.short, values: t.us, color: "var(--s1)" }, { key: "them", name: SCHEDULE.opponent, values: t.them, color: "var(--s2)" }];
  return `<h3>Điểm đối đầu cộng dồn</h3>
    <div class="chart-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)} <b>${s.values.at(-1)}đ</b></span>`).join("")}</div>
    ${lineChart("team", { ...axis(t.dates), series, areas: 2, label: `Điểm cộng dồn của ${TEAM.short} và ${SCHEDULE.opponent} qua từng trận` })}`;
}

const byPts = rows => [...rows].sort((a, b) => b.pts - a.pts || byName(a, b));
// Vị trí trong mảng = màu. Bỏ chọn thì để lại ô trống (null) để người còn lại không đổi màu.
const picks = rows => ui.chartPick || byPts(rows).slice(0, EDGE).map(p => p.id);

function playerChart(rows, m) {
  const t = playerSeries(m);
  if (!t.dates.length) return noData;
  const sorted = byPts(rows), pick = picks(rows);
  const color = id => { const i = pick.indexOf(id); return i < 0 ? "" : `var(--s${i + 1})`; };
  return `<div class="row between"><h3>Điểm cầu thủ cộng dồn</h3>${ui.chartPick ? `<button class="link" data-act="resetLines">Về top ${EDGE}</button>` : ""}</div>
    <p class="mute sm chart-note">Bấm tên để bật/tắt đường của từng người.</p>
    ${lineChart("player", { ...axis(t.dates), series: sorted.map(p => ({ key: p.id, name: p.name, values: t.values[p.id], color: color(p.id) })), label: "Điểm cộng dồn của từng cầu thủ qua từng trận" })}
    <div class="chart-chips">${sorted.map(p => { const c = color(p.id); return `<button class="${c ? "on" : ""}" ${c ? `style="--c:${c}"` : ""} data-act="toggleLine" data-id="${p.id}" aria-pressed="${!!c}"><i></i><span class="ellipsis">${esc(p.name)}</span><b>${p.pts}</b></button>`; }).join("")}</div>`;
}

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
  <div class="card table-card">${standings(record(m))}</div>
  ${chartPanel("team", "biểu đồ 2 đội", () => teamChart(m))}
  <div class="section-title"><h2>Cầu thủ</h2></div>
  <div class="card table-card"><div class="tbl-wrap players-wrap"><table class="tbl players-tbl">
    <thead><tr><th>#</th><th class="l ${key === "name" ? "on" : ""}" data-act="sort" data-key="name">Cầu thủ</th>
      ${COLS.map(([k, l]) => `<th class="${key === k ? "on" : ""}" data-act="sort" data-key="${k}">${l}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((p, i) => `<tr data-act="openPlayer" data-id="${p.id}" class="${edgeClass(rows, i, key)}">
      <td class="rank">${i + 1}</td>
      <td class="l"><div class="who">${avatar(p.id, 30)}<b>${esc(p.name).replace(/[._]/g, "$&<wbr>")}</b></div></td>
      ${COLS.map(([k]) => `<td class="${key === k ? "hl" : ""}">${cell(p, k)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div></div>
  ${chartPanel("player", "biểu đồ điểm cầu thủ", () => playerChart(rows, m))}
  <p class="mute sm" style="margin-top:10px">Điểm = bàn ×${MVP_POINTS.g} + kiến tạo ×${MVP_POINTS.a} + phản lưới ×${MVP_POINTS.og}. MVP mỗi trận là người có điểm cao nhất trận đó.
    Bấm tiêu đề cột để sắp xếp. Số liệu "Toàn bộ" đã gồm phần điều chỉnh tay.</p>`;
}

export const actions = {
  sort({ key }) { ui.sortKey = key; bus.render(); },
  toggleChart({ id }) {
    ui.charts[id] = !ui.charts[id];
    const card = `#chart-${id} .chart-card`;
    renderSwap(card);
    // Nút thường nằm sát đáy màn hình: cuộn tới để không bỏ lỡ lúc đường đang vẽ
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    $(card)?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  },
  toggleLine({ id }) {
    const pick = [...picks(playerRows(ui.month))], i = pick.indexOf(id), free = pick.indexOf(null);
    if (i >= 0) pick[i] = null;
    else if (free >= 0) pick[free] = id;
    else if (pick.length < MAX_LINES) pick.push(id);
    else return toast(`Chọn tối đa ${MAX_LINES} người, tắt bớt một người trước nhé`);
    ui.chartPick = pick;
    bus.render();
    $(`[data-chart="player"] .c-series[data-key="${id}"]`)?.classList.add("just");
  },
  resetLines() { ui.chartPick = null; bus.render(); },
};
export const changes = {
  month(el) { ui.month = el.value; bus.render(); },
};
