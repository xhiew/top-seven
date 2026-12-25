import { MATCH_POINTS, TEAM, SCHEDULE } from "../config.js";
import { state } from "../db.js";
import { ui, bus, avatar, icon, renderSwap, toast } from "../ui.js";
import { $, $$, esc, dayParts, fmtDate, monthLabel } from "../utils.js";
import { playerRows, heldCount, years, byName, byRank, lastHeld, record, prevRecord, teamFeats, playerSeries, teamSeries, potmHistory, potmMost, potmRace, potmClosed, thisMonth, prevMonth, pnameRaw } from "../domain.js";
import { medal, monthMedal, STATS, statTile, pointsRule, skeleton, empty, standings, sortDir, trendTag } from "./shared.js";
import { lineChart } from "./chart.js";

const COLS = [["rate", "Ra sân", "calendar"], ["gp", "Trận", "pitch"], ["g", "Bàn", "ball"], ["a", "KT", "boot"], ["og", "PL", "ball"], ["mvp", "MVP", "star"], ["pts", "Điểm", "chart"]];
const EDGE = 5;       // số người được tô ở đầu và cuối bảng
// Danh hiệu theo hạng: [tên, icon]. 5 hạng đầu mỗi hạng một danh hiệu, 5 người kế tiếp là Vàng, còn lại Vô Hạng
const TIERS = [["Thách đấu", "rkCrown"], ["Cao thủ", "rkSwords"], ["Tinh Anh", "rkFlame"], ["Kim cương", "rkGem"], ["Bạch kim", "rkShield"],
  ...Array(5).fill(["Vàng", "rkMedal"])];
const UNRANKED = ["Vô Hạng", "rkNone"];
const MAX_LINES = 8;  // bằng số màu --s1…--s8 trong app.css

// Xếp theo tên hoặc cả bảng bằng nhau (chưa đá trận nào) thì chưa phân hạng: không tô màu, không danh hiệu
const noRank = (rows, key) => key === "name" || rows.every(p => p[key] === rows[0][key]);
function tierTag(rank) {
  const [name, ic] = TIERS[rank - 1] || UNRANKED;
  return `<small class="tier t${rank <= EDGE ? rank : TIERS[rank - 1] ? "-gold" : "-none"}">${icon(ic, 13)}${name}</small>`;
}

// Tô 5 người đầu / 5 người cuối theo cột đang sắp xếp; đội ít người thì nhóm đầu được ưu tiên, không ai dính cả hai.
function edgeClass(rows, i, key) {
  if (noRank(rows, key)) return "";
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

const byPts = rows => [...rows].sort(byRank);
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

// Cầu thủ theo thứ hạng của một cột; before = chỉ tính các trận trước ngày này
function ranked(year, key, before) {
  const held = heldCount(year, before);
  // phản lưới: ít hơn xếp trên
  return playerRows(year, before).map(p => ({ ...p, rate: held ? p.played / held : 0 }))
    .sort((a, b) => key === "name" ? byName(a, b) : (key === "og" ? a.og - b.og : b[key] - a[key]) || byRank(a, b));
}
// Số bậc lên/xuống của từng người sau trận gần nhất, theo cột đang xếp (xếp theo tên thì theo điểm)
function rankMoves(year, key) {
  const last = lastHeld(year), k = key === "name" ? "pts" : key;
  if (!last) return {};
  const old = ranked(year, k, last).map(p => p.id);
  return Object.fromEntries(ranked(year, k).map((p, i) => [p.id, old.indexOf(p.id) - i]));
}

// Tủ vinh danh: người thắng tháng gần nhất nổi bật phía trên, các tháng trước là từng ô, tháng chưa chốt là ô chờ.
// Đồng giải thì mỗi người một thẻ / một ô
function potmHall(year) {
  const [last, ...older] = potmHistory(year), most = potmMost(year), now = thisMonth();
  const open = [now, prevMonth(now)].filter(m => m.startsWith(year) && !potmClosed(m) && potmRace(m).length);
  const label = m => year ? `Tháng ${+m.slice(5)}` : `${+m.slice(5)}/${m.slice(0, 4)}`;
  const star = ({ month, winners }) => p => `<button class="hof-top" data-act="openPlayer" data-id="${p.id}">
    <span class="hof-av"><span class="pd-crown">${icon("rkCrown", 24)}</span>${avatar(p.id, 76)}</span>
    <span class="grow"><small>${monthLabel(month)}${winners.length > 1 ? " · đồng giải" : ""}</small><strong class="ellipsis">${esc(p.name)}</strong>
      <span class="hof-st"><span>${icon("chart", 13)}${p.pts}đ</span><span>${icon("ball", 13)}${p.g}</span><span>${icon("boot", 13)}${p.a}</span></span></span>
    ${medal({ stat: "potm", k: "potm", num: +month.slice(5), n: 1, hold: true }, 64)}</button>`;
  const past = ({ month, winners }) => winners.map(p => `<button class="hof-it" data-act="openPlayer" data-id="${p.id}" aria-label="${monthLabel(month)}: ${esc(p.name)}, ${p.pts} điểm">
    <span class="hof-av">${avatar(p.id, 52)}${monthMedal(month, 32)}</span><strong class="ellipsis">${esc(p.name)}</strong><small>${label(month)} · ${p.pts}đ</small></button>`).join("");
  const wait = m => `<span class="hof-it wait"><span class="hof-av">${medal({ stat: "potm", k: "potm", num: +m.slice(5), locked: true }, 52)}</span><strong>${m === now ? "Đang đua" : "Chờ kết quả"}</strong><small>${label(m)}</small></span>`;
  // Chưa ai thắng: tháng đang đua đứng ở chỗ nổi bật, không lặp lại thành ô
  const first = m => `<div class="hof-top first">${medal({ stat: "potm", k: "potm", num: +m.slice(5), locked: true }, 76)}<span class="grow"><small>${monthLabel(m)} · ${m === now ? "đang đua" : "chờ kết quả"}</small><strong>Ai sẽ mở hàng?</strong><span>Chiếc huy chương đầu tiên đang chờ chủ nhân.</span></span></div>`;
  const tiles = (last ? open : open.slice(1)).map(wait).join("") + older.map(past).join("");
  return `<div class="section-title"><h2>Player of the Month</h2></div>
  ${last || open.length ? `<div class="hof">${last ? last.winners.map(star(last)).join("") : first(open[0])}
    ${tiles ? `<div class="hof-grid">${tiles}</div>` : ""}
    ${most ? `<div class="hof-most"><span class="hof-faces">${most.ids.slice(0, 3).map(id => avatar(id, 30)).join("")}</span><span class="grow"><small>Thắng nhiều nhất</small><strong>${most.ids.map(id => esc(pnameRaw(id))).join(", ")}</strong></span><em>×${most.n}</em></div>` : ""}</div>`
    : `<div class="hof-empty">${empty("Chưa trao giải tháng nào, hết tháng sẽ chốt.")}</div>`}`;
}

// Năm đang xem, "" = Toàn bộ. Chưa chọn (null) thì lấy năm hiện tại; đầu năm chưa đá trận nào thì xem Toàn bộ
function viewYear() {
  if (ui.year !== null) return ui.year;
  const now = String(new Date().getFullYear());
  return years().includes(now) ? now : "";
}

export function renderStats() {
  if (!state.loaded) return skeleton();
  const m = viewYear(), held = heldCount(m), key = ui.sortKey, rev = ui.sortRev;
  const rows = ranked(m, key), moves = rankMoves(m, key), feats = teamFeats(m);
  // Hạng và màu tính theo thứ tự chuẩn rồi mới đảo: xếp ngược thì hạng nhất nằm cuối bảng
  // nhưng vẫn là hạng 1 màu vàng
  const view = rows.map((p, i) => ({ p, rank: i + 1, edge: edgeClass(rows, i, key) }));
  const plain = noRank(rows, key);
  if (rev) view.reverse();
  const cell = (p, k) => k === "rate" ? (held ? `${Math.round(p.rate * 100)}%<i class="rate"><i style="width:${p.rate * 100}%"></i></i>` : "—") : p[k] || 0;
  // Số 0 in mờ để mắt chỉ bắt vào những ô có thành tích
  const cls = (p, k) => `${key === k ? "hl" : ""} ${k === "pts" ? "pts" : ""} ${p[k] ? "" : "nil"}`;
  return `<div class="page-head"><div><h1>Thống kê</h1><p>${held} trận đã đá${m ? ` trong năm ${m}` : ""}</p></div>
    <select class="auto" data-change="year"><option value="">Toàn bộ</option>
      ${years().map(x => `<option value="${x}" ${x === m ? "selected" : ""}>Năm ${x}</option>`).join("")}</select></div>
  <div class="section-title"><h2>Bảng điểm đối đầu</h2><span class="mute sm">Thắng +${MATCH_POINTS.W}đ · Hoà +${MATCH_POINTS.D}đ · Thua +${MATCH_POINTS.L}đ</span></div>
  <div class="card table-card st-tables">${standings(record(m), ui.teamSort, ui.teamRev, prevRecord(m))}</div>
  <div class="tiles two">${["ht", "cs"].map(k => statTile(k, STATS[k].ic, `${STATS[k].label} toàn đội`, `<i>×</i>${feats[k]}`, !feats[k])).join("")}</div>
  ${chartPanel("team", "biểu đồ 2 đội", () => teamChart(m))}
  <div class="section-title"><h2>Cầu thủ</h2><span class="mute sm">Bấm tiêu đề để xếp, bấm lại để đảo</span></div>
  <div class="card table-card st-tables"><div class="tbl-wrap players-wrap"><table class="tbl players-tbl sort-tbl">
    <thead><tr><th>#</th><th class="l ${key === "name" ? "on" : ""}" data-act="sort" data-key="name" aria-sort="${key === "name" ? sortDir(true, rev) : "none"}"><span>Cầu thủ</span></th>
      ${COLS.map(([k, l, ic]) => `<th class="st-${k} ${key === k ? "on" : ""}" data-act="sort" data-key="${k}" aria-sort="${key === k ? sortDir(k === "og", rev) : "none"}"><span>${icon(ic, 17)}${l}</span></th>`).join("")}</tr></thead>
    <tbody>${view.map(({ p, rank, edge }, i) => `<tr data-act="openPlayer" data-id="${p.id}" class="${edge}" style="--i:${i}">
      <td class="rank"><span>${rank}</span></td>
      <td class="l"><div class="who">${avatar(p.id, 30)}<div><b>${esc(p.name).replace(/[._]/g, "$&<wbr>")}</b>${plain ? "" : tierTag(rank)}</div>${trendTag(moves[p.id] || 0)}</div></td>
      ${COLS.map(([k]) => `<td class="${cls(p, k)}">${cell(p, k)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div></div>
  ${chartPanel("player", "biểu đồ điểm cầu thủ", () => playerChart(rows, m))}
  ${potmHall(m)}
  <div class="section-title"><h2>Cách tính điểm</h2><span class="mute sm">TM: thủ môn · HV: hậu vệ</span></div>
  <div class="card">${pointsRule()}</div>
  <p class="mute sm" style="margin-top:10px">Số liệu "Toàn bộ" đã gồm phần điều chỉnh tay. Mũi tên cạnh tên: số bậc lên/xuống hạng so với trước trận gần nhất.</p>`;
}

// Đổi cột sắp xếp: từng hàng trượt từ chỗ cũ sang chỗ mới, dễ thấy ai lên ai xuống
function reorder(table, change) {
  const tops = () => new Map($$(`${table} tbody tr`).map(tr => [tr.dataset.id, { tr, y: tr.getBoundingClientRect().top }]));
  const old = tops();
  change();
  bus.render();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [id, { tr, y }] of tops()) {
    const dy = (old.get(id)?.y ?? y) - y;
    if (dy) tr.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(.3, .9, .3, 1)" });
  }
}

export const actions = {
  sort({ key }) { reorder(".players-tbl", () => { ui.sortRev = ui.sortKey === key && !ui.sortRev; ui.sortKey = key; }); },
  sortTeam({ key }) { reorder(".standings", () => { ui.teamRev = ui.teamSort === key && !ui.teamRev; ui.teamSort = key; }); },
  toggleChart({ id }) {
    ui.charts[id] = !ui.charts[id];
    const card = `#chart-${id} .chart-card`;
    renderSwap(card);
    // Nút thường nằm sát đáy màn hình: cuộn tới để không bỏ lỡ lúc đường đang vẽ
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    $(card)?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  },
  toggleLine({ id }) {
    const pick = [...picks(playerRows(viewYear()))], i = pick.indexOf(id), free = pick.indexOf(null);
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
  year(el) { ui.year = el.value; bus.render(); },
};
