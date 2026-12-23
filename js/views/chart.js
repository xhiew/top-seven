// Biểu đồ đường gấp khúc bằng SVG thuần (app không có dependency) + tooltip theo cột ngày
import { esc } from "../utils.js";

const H = 240, PAD = { t: 14, r: 16, b: 28, l: 34 };
// id → dữ liệu của lần vẽ gần nhất, để tooltip đọc lại mà không phải nhét vào DOM
const specs = new Map();

// Bước chia trục y tròn số (1/2/5 × 10^n), luôn là số nguyên vì điểm là số nguyên
function step(range) {
  const raw = Math.max(1, range / 4), p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw);
}

// labels: nhãn trục x · titles: tiêu đề tooltip
// series: [{ key, name, values, color }] — không có color là đường nền xám, không vào tooltip
// areas: số đường đầu tiên được đổ nền gradient (đổ hết thì các lớp chồng nhau thành đục)
// Hiệu ứng vẽ đường chỉ chạy khi có class .swap (mở biểu đồ) hoặc .just (bật thêm một
// người) gắn SAU render, nên đồng bộ dữ liệu không làm biểu đồ tự vẽ lại.
export function lineChart(id, { labels, titles, series, label, areas = 1 }) {
  // Vẽ đúng bề rộng thật của trang để chữ trong SVG không bị thu nhỏ trên điện thoại
  const W = Math.max(280, Math.min(1028, (document.querySelector("#view")?.clientWidth || 360) - 32));
  const all = series.flatMap(s => s.values);
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all), st = step(hi - lo);
  const y0 = Math.floor(lo / st) * st, y1 = Math.ceil(hi / st) * st;
  const n = labels.length;
  const x = i => PAD.l + i * (W - PAD.l - PAD.r) / Math.max(1, n - 1);
  const y = v => PAD.t + (y1 - v) / (y1 - y0) * (H - PAD.t - PAD.b);
  const ticks = [];
  for (let v = y0; v <= y1; v += st) ticks.push(v);
  // Nhiều trận thì chỉ ghi cách quãng, đếm ngược từ trận mới nhất để nhãn cuối luôn có
  const every = Math.ceil(n / Math.floor((W - PAD.l) / 48));
  const lines = series.filter(s => s.color), back = series.filter(s => !s.color);
  specs.set(id, { W, x, y, titles, lines });

  const path = s => s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = s => `${x(0)},${y(0)} ${path(s)} ${x(n - 1)},${y(0)}`;
  const last = s => s.values[n - 1], top = Math.max(...lines.map(last));
  const dots = s => s.values.map((v, i) => `<circle class="c-dot${n > 16 && i < n - 1 ? " hid" : ""}" data-i="${i}" cx="${x(i)}" cy="${y(v)}" r="4" style="--d:${(i / Math.max(1, n - 1)).toFixed(2)}"/>`).join("");
  return `<div class="chart-box" data-chart="${id}">
    <svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(label)}">
      ${ticks.map(v => `<line class="${v === 0 ? "c-base" : "c-grid"}" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
      ${labels.map((t, i) => (n - 1 - i) % every ? "" : `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(t)}</text>`).join("")}
      ${back.map(s => `<polyline class="c-back" data-key="${s.key}" points="${path(s)}"/>`).join("")}
      ${lines.slice(0, areas).map((s, i) => `<g style="--c:${s.color}"><linearGradient id="cg-${id}-${i}" x1="0" y1="0" x2="0" y2="1"><stop class="c-g0" offset="0"/><stop class="c-g1" offset="1"/></linearGradient><polygon class="c-area" fill="url(#cg-${id}-${i})" points="${area(s)}"/></g>`).join("")}
      <line class="c-cross" x1="0" x2="0" y1="${PAD.t}" y2="${H - PAD.b}" visibility="hidden"/>
      ${[...lines].reverse().map(s => `<g class="c-series" data-key="${s.key}" style="--c:${s.color}"><polyline class="c-line" pathLength="1" points="${path(s)}"/>
        ${last(s) === top ? `<circle class="c-ping" cx="${x(n - 1)}" cy="${y(top)}" r="4"/>` : ""}${dots(s)}</g>`).join("")}
    </svg>
    <div class="chart-tip" hidden></div>
  </div>`;
}

const node = (tag, cls, text = "") => {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
};

function hideTip(except = null) {
  for (const box of document.querySelectorAll(".chart-box")) {
    if (box === except) continue;
    box.querySelector(".chart-tip").hidden = true;
    box.querySelector(".c-cross").setAttribute("visibility", "hidden");
    box.querySelectorAll(".c-dot.on").forEach(d => d.classList.remove("on"));
  }
}

function showTip(box, i) {
  const s = specs.get(box.dataset.chart);
  if (!s) return;
  box.dataset.i = i;
  const cross = box.querySelector(".c-cross"), tip = box.querySelector(".chart-tip");
  cross.style.transform = `translateX(${s.x(i)}px)`;   // transform chứ không x1/x2 để trượt mượt
  box.querySelectorAll(".c-dot").forEach(d => d.classList.toggle("on", +d.dataset.i === i));
  cross.setAttribute("visibility", "visible");
  const rows = s.lines.map(l => ({ ...l, v: l.values[i], d: i ? l.values[i] - l.values[i - 1] : 0 })).sort((a, b) => b.v - a.v);
  tip.replaceChildren(node("div", "ct-h", s.titles[i]), ...rows.map(r => {
    const row = node("div", "ct-r"), key = node("i", "ct-k");
    key.style.background = r.color;
    row.append(key, node("b", "", r.v), node("span", "ct-n", r.name), node("span", "ct-d", r.d ? `${r.d > 0 ? "+" : ""}${r.d}` : ""));
    return row;
  }));
  tip.hidden = false;
  // Đặt lệch sang phía còn trống và không cho tràn khỏi khung
  const w = box.clientWidth, px = s.x(i) / s.W * w, tw = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(w - tw, px > w / 2 ? px - tw - 12 : px + 12))}px`;
}

function onPointer(e) {
  const box = e.target.closest?.(".chart-box");
  hideTip(box);
  const s = box && specs.get(box.dataset.chart);
  if (!s) return;
  const r = box.querySelector("svg").getBoundingClientRect(), n = s.titles.length;
  const px = (e.clientX - r.left) / r.width * s.W;
  showTip(box, Math.max(0, Math.min(n - 1, Math.round((px - s.x(0)) / (s.x(1) - s.x(0))))));
}
// Rê chuột lên tên → nổi bật đường của người đó, các đường khác mờ đi
function onChip(e) {
  if (e.pointerType !== "mouse") return;
  const chip = e.target.closest?.(".chart-chips button"), key = chip?.dataset.id;
  for (const svg of document.querySelectorAll('[data-chart="player"] svg')) {
    svg.classList.toggle("dim", !!chip);
    svg.querySelectorAll("[data-key]").forEach(g => g.classList.toggle("hot", !!chip && g.dataset.key === key));
  }
}
document.addEventListener("pointerover", onChip);
document.addEventListener("pointermove", onPointer);
document.addEventListener("pointerdown", onPointer);
document.addEventListener("focusin", e => {
  const box = e.target.closest?.(".chart-box");
  if (box && e.target.matches(":focus-visible")) showTip(box, specs.get(box.dataset.chart).titles.length - 1);
});
document.addEventListener("focusout", e => { if (e.target.closest?.(".chart-box")) hideTip(); });
document.addEventListener("keydown", e => {
  const box = e.target.closest?.(".chart-box"), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!box || !d) return;
  e.preventDefault();
  const n = specs.get(box.dataset.chart).titles.length;
  showTip(box, Math.max(0, Math.min(n - 1, +(box.dataset.i ?? n - 1) + d)));
});
