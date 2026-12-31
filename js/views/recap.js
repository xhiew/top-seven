// Recap cuối năm dạng story toàn màn hình: chạm phải/trái để qua trang, giữ để dừng. Nằm ngoài #view nên
// đồng bộ dữ liệu (render lại trang) không làm mất trang đang xem.
import { TEAM, SCHEDULE, RECAP, POTY } from "../config.js";
import { state } from "../db.js";
import { myPid } from "../auth.js";
import { icon, avatar, avatarUrl, avatarTint, pname, toast, bus } from "../ui.js";
import { $, esc, fmtDate, monthLabel, dec, loadImg, shareCanvas } from "../utils.js";
import { recapStage, recapOf } from "../recap.js";
import { markPotySeen } from "../domain.js";
import { crest, medal, yearMedal, monthMedal, RES_LETTER } from "./shared.js";
import { countdown } from "./schedule.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const pct = v => `${Math.round(v * 100)}%`;
const num = (v, cls = "") => `<b class="rc-num ${cls}" data-n="${v}">${v}</b>`;

const openLabel = s => `${RECAP.openTime} ngày 31/12/${s.year}`;
// Vòng viền kiểu story: xanh = chưa xem, xám = đã xem tới trang cuối. Nhớ theo từng máy
const recapSeen = year => { try { return localStorage.recapSeen === year; } catch { return false; } };
const markRecapSeen = year => { try { localStorage.recapSeen = year; } catch { /* Safari riêng tư: viền vẫn xanh */ } };

// Những ngày cuối năm: thẻ khoá có đồng hồ đếm ngược; tới giờ thì tự đổi thành nút xem
export function recapBanner() {
  const s = recapStage();
  if (!s) return "";
  if (!s.open) return `<button class="rc-banner lock" data-act="openRecap"><span class="rc-tease"><span class="rc-play">${icon("lock", 22)}</span>
    <span class="grow"><b>Recap ${s.year} sắp ra mắt</b><span>Mở lúc ${openLabel(s)}</span></span></span>${countdown(s.opensAt, `Recap mở lúc ${openLabel(s)}`)}</button>`;
  const seen = recapSeen(s.year);
  return `<button class="rc-banner" data-act="openRecap"><span class="rc-play ring ${seen ? "seen" : ""}">${icon("play", 22)}</span>
    <span class="grow"><b>Recap ${s.year}</b><span>${seen ? "Đã xem · Bấm để xem lại" : myPid() ? "Xem lại một năm của bạn và cả đội" : "Xem lại một năm của cả đội"}</span></span>${icon("chevronRight", 22)}</button>`;
}

// Thanh điểm ghép 5 màu của 1 người: độ dài mỗi đoạn = điểm tiêu chí đó trên thang 100
const partBar = p => `<span class="rc-parts" role="img" aria-label="${POTY.parts.map(t => `${t.name} ${dec(p.parts[t.k])}`).join(", ")}">${POTY.parts.map(t => `<i class="p-${t.k}" style="width:${p.parts[t.k]}%"></i>`).join("")}</span>`;

/* ===== Các trang: [cảnh nền, nội dung, chữ khổng lồ chạy sau lưng]. Thiếu số liệu thì trang tự bỏ qua ===== */
function slides(r) {
  const { rec, me, match: m } = r, out = [], add = (tone, big, html) => out.push([tone, html, big]);
  add("night", r.year, `<img class="rc-logo" src="logo.png" alt=""><p class="rc-kick">${esc(TEAM.name)} · Nhìn lại một năm</p><h2 class="rc-year">${r.year}</h2>
    <p class="rc-lead">${r.held} trận đấu, ${r.faces} anh em ra sân<br>và rất nhiều tiếng cười.</p>`);

  if (rec.p) add("blue", TEAM.short, `<p class="rc-kick">Cả đội đã cùng nhau</p><h2>Đá ${num(rec.p)} trận</h2>
    <div class="rc-tri"><span>${num(rec.w)}Thắng</span><span>${num(rec.d)}Hoà</span><span>${num(rec.l)}Thua</span></div>
    <div class="rc-dots">${r.results.map((x, i) => `<i class="res-${x}" style="--d:${i}">${RES_LETTER[x]}</i>`).join("")}</div>
    <p class="rc-lead">Ghi <b>${rec.gf}</b> bàn, thủng lưới <b>${rec.ga}</b> bàn.</p>`);

  if (r.vs) {
    const [us, them] = r.vs.pts, gap = us - them;
    add("versus", "VS", `<p class="rc-kick">Đại chiến ${r.year}</p>
      <div class="rc-vs"><span>${crest("us")}<b>${esc(TEAM.short)}</b></span><span class="rc-vsp">${num(us)}<i>điểm</i>${num(them)}</span><span>${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></span></div>
      <div class="rc-cmp">${r.vs.rows.map(([t, a, b], i) => `<div style="--d:${i};--p:${(a / (a + b) * 100).toFixed(1)}%"><span><b class="${a > b ? "win" : ""}">${a}</b><small>${t}</small><b class="${b > a ? "win" : ""}">${b}</b></span><i><i></i></i></div>`).join("")}</div>
      <p class="rc-lead">${gap > 0 ? `${esc(TEAM.short)} hơn <b>${gap}</b> điểm. Năm nay sân này là của mình!` : gap < 0 ? `Kém <b>${-gap}</b> điểm. Món nợ này năm sau đòi lại!` : "Bất phân thắng bại. Hẹn phân định ở mùa sau!"}</p>`);
  }

  if (m) add("green", `${m.e.us}-${m.e.them}`, `<p class="rc-kick">Trận đấu đáng nhớ nhất</p><h2>${fmtDate(m.k)}</h2>
    <div class="rc-score"><span>${crest("us")}${esc(TEAM.short)}</span><b>${m.e.us}<i>-</i>${m.e.them}</b><span>${crest("them")}${esc(SCHEDULE.opponent)}</span></div>
    ${m.scorers.length ? `<div class="rc-pills">${m.scorers.map(s => `<span>${avatar(s.id, 26)}${pname(s.id)}${s.g > 1 ? ` ×${s.g}` : ""}</span>`).join("")}</div>` : ""}
    ${m.mvp.length ? `<p class="rc-lead">${icon("star", 18)} MVP: <b>${m.mvp.map(pname).join(", ")}</b></p>` : ""}
    ${m.e.note ? `<p class="rc-note">“${esc(m.e.note)}”</p>` : ""}`);

  // Mỗi trang tối đa 4 giải để điện thoại nhỏ không phải cuộn
  for (let i = 0; i < r.fun.length; i += 4) add(i ? "plum" : "orange", "OSCAR", `<p class="rc-kick">Giải thưởng bên lề</p><h2>Oscar sân cỏ${i ? " (tiếp)" : ""}</h2>
    <div class="rc-fun">${r.fun.slice(i, i + 4).map(a => `<div class="st-${a.k}"><span class="rc-fi">${icon(a.ic, 20)}</span><span class="rc-faces">${a.ids.map(id => avatar(id, 46)).join("")}</span>
      <small>${a.name}</small><b>${a.ids.map(pname).join(" & ")}</b><span>${a.val}</span></div>`).join("")}</div>`);

  if (me && !me.played) add("plum", `${+r.year + 1}`, `${avatar(me.pid, 110)}<h2>${pname(me.pid)} ơi!</h2><p class="rc-lead">Năm ${r.year} chưa kịp ra sân cùng anh em.<br>Vị trí của bạn vẫn còn đó.</p><p class="rc-kick">Hẹn gặp bạn ở ${+r.year + 1}</p>`);
  if (me?.played) {
    add("plum", String(state.data.players[me.pid].no || TEAM.short), `${avatar(me.pid, 96)}<p class="rc-kick">Năm ${r.year} của ${pname(me.pid)}</p><h2>${num(me.pts)} điểm</h2>
      <div class="rc-grid">${[["Trận", me.played], ["Bàn thắng", me.g], ["Kiến tạo", me.a], ["MVP", me.mvp]].map(([t, v]) => `<span>${num(v)}${t}</span>`).join("")}</div>
      <p class="rc-lead">Có mặt <b>${pct(me.rate)}</b> số trận, xếp hạng <b>${me.rank}/${me.of}</b> toàn đội.${me.g ? `<br>Góp <b>${pct(me.share)}</b> số bàn thắng của đội.` : ""}</p>`);
    const { top } = me, did = [+top.x.g && `${top.x.g} bàn`, +top.x.a && `${top.x.a} kiến tạo`, top.mvp && "MVP"].filter(Boolean);
    if (did.length) add("green", "TOP", `<p class="rc-kick">Trận để đời của bạn</p><h2>${num(top.pts)} điểm</h2>
      <div class="rc-pills big">${did.map(t => `<span>${t}</span>`).join("")}</div>
      <p class="rc-lead">${fmtDate(top.k)}</p><p class="rc-lead">${esc(TEAM.short)} <b>${top.e.us ?? "?"} - ${top.e.them ?? "?"}</b> ${esc(SCHEDULE.opponent)}</p>`);
    if (me.mate) add("blue", "BRO", `<p class="rc-kick">Đồng đội ruột</p><div class="rc-duo">${avatar(me.pid, 104)}${avatar(me.mate.id, 104)}</div><h2>${pname(me.mate.id)}</h2>
      <p class="rc-lead">Sát cánh cùng bạn <b>${me.mate.n}</b> trận${me.mate.w ? `, thắng <b>${me.mate.w}</b>` : ""}.</p>`);
    add("orange", "STYLE", `<p class="rc-kick">Phong cách của bạn là</p><span class="rc-style">${icon(me.style.ic, 74)}</span><h2>${me.style.name}</h2><p class="rc-lead">${me.style.desc}</p>`);
  }

  if (r.tops.length) add("gold", "TOP 1", `<p class="rc-kick">Những cái tên của năm</p><h2>Dẫn đầu ${r.year}</h2>
    <div class="rc-tops">${r.tops.map(t => `<span>${medal({ k: t.k, ic: t.ic, lead: true }, 40)}<span class="grow"><small>${t.name}${t.ids.length > 1 ? ` · đồng hạng` : ""}</small>
      <span class="rc-who">${t.ids.map(id => `<span>${avatar(id, 26)}<b class="ellipsis">${pname(id)}</b></span>`).join("")}</span></span><span class="rc-val">${t.val}</span></span>`).join("")}</div>`);
  if (r.months.length > 1) add("plum", "POTM", `<p class="rc-kick">Player of the Month</p><h2>${r.months.length} tháng,<br>${new Set(r.months.flatMap(x => x.winners.map(p => p.id))).size} gương mặt</h2>
    <div class="rc-months">${[...r.months].reverse().map(x => `<span title="${monthLabel(x.month)}">${monthMedal(x.month, 54)}<span class="ellipsis">${x.winners.map(p => pname(p.id)).join(", ")}</span></span>`).join("")}</div>`);

  // Trang cuối luôn có nút chia sẻ; Player of the Year chỉ công bố ở đây (paint() ghi nhận là đã xem)
  // Lời chào chạy ngang từ phải sang; lặp lại để nối vòng, trình đọc màn hình chỉ đọc 1 lần
  const bye = `Cảm ơn anh em, hẹn gặp lại năm ${+r.year + 1}!`;
  const end = `<p class="rc-thanks" role="img" aria-label="${bye}"><span aria-hidden="true">${`<b>${bye}${icon("ball", 22)}</b>`.repeat(8)}</span></p>
    <div class="rc-end"><button class="btn primary" data-act="shareRecap">${icon("share", 18)} Chia sẻ</button><button class="btn" data-act="replayRecap">${icon("refresh", 18)} Xem lại</button></div>`;
  if (r.champs.length) {
    add("blue", "100", `<p class="rc-kick">Player of the Year được chọn thế nào?</p><h2>${POTY.parts.length} tiêu chí, 100 điểm</h2>
      <div class="rc-rule">${POTY.parts.map(t => `<span class="p-${t.k}"><i>${icon(t.ic, 20)}</i><span><b>${t.name}</b><small>${t.desc}</small></span><b>${dec(t.max)}</b></span>`).join("")}</div>
      <p class="rc-bye">Chỉ xét người đá từ ${POTY.minRate * 100}% số trận của năm.</p>`);
    add("night", "???", `<p class="rc-kick">Và danh hiệu lớn nhất năm</p><span class="rc-secret">${yearMedal(r.year, 150)}<i>?</i></span><h2>Player of the Year là…</h2>
      <span class="rc-drum" aria-hidden="true"><i></i><i></i><i></i></span>`);
    const mineToo = r.champs.some(p => p.id === me?.pid), champ = r.champs[0];
    const chase = r.race.filter(p => p.place > 1).slice(0, Math.max(0, POTY.top - r.champs.length));
    add("gold", "POTY", `<div class="rc-confetti" aria-hidden="true">${Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--c:var(--s${i % 8 + 1});--t:${(2.6 + i * 7 % 9 / 4).toFixed(2)}s;--w:${(i * 13 % 20 / 10).toFixed(1)}s"></i>`).join("")}</div>
      <p class="rc-kick">Player of the Year ${r.year}</p>
      <div class="rc-champ">${r.champs.map(p => avatar(p.id, r.champs.length > 2 ? 72 : 100)).join("")}<span class="rc-medal">${yearMedal(r.year, 62)}</span></div>
      <h2>${r.champs.map(p => pname(p.id)).join(" & ")}</h2>
      ${mineToo ? `<p class="rc-you">Chính là bạn đó!</p>` : ""}
      <p class="rc-pt"><b>${dec(champ.score)}</b>/100 điểm${r.champs.length > 1 ? " · đồng giải" : ""}</p>
      ${r.champs.length > 1 ? "" : `<div class="rc-got">${POTY.parts.map(t => `<span class="p-${t.k}">${icon(t.ic, 16)}<b>${dec(champ.parts[t.k])}</b><small>${t.name}</small></span>`).join("")}</div>`}
      ${chase.length ? `<div class="rc-rank">${chase.map(p => `<span class="${p.id === me?.pid ? "me" : ""}"><b>${p.place}</b>${avatar(p.id, 34)}<span class="grow"><b class="ellipsis">${pname(p.id)}</b>${partBar(p)}</span><b>${dec(p.score)}</b></span>`).join("")}</div>` : ""}${end}`);
  } else add("night", r.year, `<img class="rc-logo" src="logo.png" alt=""><h2>${r.settled ? "Hết phim rồi!" : "Player of the Year vẫn là ẩn số"}</h2>
    ${r.settled ? "" : `<p class="rc-lead">Còn trận chưa có kết quả. HLV nhập xong, bạn xem lại để biết người thắng nhé.</p>`}${end}`);
  return out;
}

/* ===== Hạt bay trên canvas, mỗi cảnh một kiểu =====
   n = số hạt, col = màu, vy/vx = tốc độ (phần màn hình mỗi giây), size = [nhỏ, lớn] px, kind = cách vẽ */
const FX = {
  night: { n: 70, col: ["#fff", "#c4b5fd", "#fde68a"], vy: -.012, size: [.6, 2.2], kind: "star" },
  blue: { n: 20, col: ["#7dd3fc", "#a5b4fc", "#fff"], vy: -.05, size: [8, 38], kind: "bokeh" },
  green: { n: 34, col: ["#bbf7d0", "#fde68a", "#fff"], vy: .06, size: [2, 5], kind: "bit" },
  orange: { n: 60, col: ["#fdba74", "#fde047", "#fb7185"], vy: -.16, size: [1, 3.4], kind: "ember" },
  plum: { n: 26, col: ["#f9a8d4", "#d8b4fe", "#fff"], vy: -.06, size: [5, 26], kind: "bokeh" },
  gold: { n: 64, col: ["#fef08a", "#fff", "#fbbf24"], vy: .035, size: [2, 6.5], kind: "glint" },
  versus: { n: 60, col: ["#7dd3fc", "#fff", "#bef264"], vy: 0, size: [1, 3], kind: "spark" },
};
function particles(cv) {
  const x = cv.getContext("2d"), rnd = (a, b) => a + Math.random() * (b - a);
  let list = [], f = null, raf = 0, last = 0, w = 0, h = 0;
  const born = () => ({ x: Math.random(), y: Math.random(), s: rnd(...f.size), c: f.col[Math.random() * f.col.length | 0], v: rnd(.5, 1.5), p: rnd(0, 6.3), a: rnd(-.6, .6) });
  function fit() {
    const d = Math.min(2, devicePixelRatio || 1);
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = w * d; cv.height = h * d;
    x.setTransform(d, 0, 0, d, 0, 0);
  }
  function draw(t, dt) {
    x.clearRect(0, 0, w, h);
    for (const o of list) {
      o.y += f.vy * o.v * dt;
      // Tia lửa bắn ra hai bên từ đường chia đôi (đường này chéo, xem .t-versus trong css)
      if (f.kind === "spark") { o.x += o.a * .35 * dt; o.y -= .05 * o.v * dt; if (Math.abs(o.x - .5) > .5 * o.v) { o.x = .5; o.y = Math.random(); } }
      if (o.y < -.08) o.y = 1.06; else if (o.y > 1.08) o.y = -.06;
      const tw = .5 + .5 * Math.sin(t * o.v * 1.8 + o.p), px = (o.x + Math.sin(t * .5 * o.v + o.p) * .02) * w, py = (f.kind === "spark" ? o.y + (.5 - o.x) * .3 : o.y) * h;
      x.fillStyle = o.c;
      x.beginPath();
      if (f.kind === "bokeh") { x.globalAlpha = .05 + .13 * tw; x.arc(px, py, o.s, 0, 7); }
      else if (f.kind === "bit") { x.globalAlpha = .55; x.ellipse(px, py, o.s, o.s * (.25 + .75 * tw), o.p + t * o.a, 0, 7); }
      else if (f.kind === "glint") {   // sao 4 cánh
        x.globalAlpha = .85 * tw; const s = o.s * (.5 + tw), k = s * .22;
        x.moveTo(px, py - s); x.lineTo(px + k, py - k); x.lineTo(px + s, py); x.lineTo(px + k, py + k); x.lineTo(px, py + s); x.lineTo(px - k, py + k); x.lineTo(px - s, py); x.lineTo(px - k, py - k);
      } else { x.globalAlpha = f.kind === "star" ? .25 + .75 * tw : .4 + .6 * tw; x.arc(px, py, o.s, 0, 7); }
      x.fill();
    }
  }
  function loop(ms) {
    const dt = Math.min(.05, (ms - last) / 1000);
    last = ms;
    draw(ms / 1000, dt);
    raf = requestAnimationFrame(loop);
  }
  addEventListener("resize", fit);
  return {
    scene(tone) {
      if (!w) fit();
      if (f !== FX[tone]) { f = FX[tone]; list = Array.from({ length: f.n }, born); }
      cancelAnimationFrame(raf);
      if (calm()) draw(0, 0); else raf = requestAnimationFrame(loop);
    },
    stop() { cancelAnimationFrame(raf); removeEventListener("resize", fit); },
  };
}

/* ===== Trình chiếu ===== */
let show = null;   // { el, r, pages, i, img }

function paint(i) {
  const { el, pages, r } = show;
  show.i = i = Math.max(0, Math.min(pages.length - 1, i));
  if (i === pages.length - 1) markRecapSeen(r.year);
  if (i === pages.length - 1 && r.champs.length) markPotySeen(r.year);
  const [tone, html, big] = pages[i];
  el.className = `recap t-${tone}`;
  // Chữ khổng lồ mờ: 3 hàng trôi ngược chiều nhau. Lặp đủ dài để chạy vòng không thấy điểm nối
  $(".rc-big", el).innerHTML = Array.from({ length: 3 }, () => `<span>${`<i>${esc(big)}</i>`.repeat(12)}</span>`).join("");
  show.fx.scene(tone);
  // Trang cuối không tự chạy tiếp; thanh của trang đang xem chính là đồng hồ (xem animationend)
  $(".rc-bars", el).innerHTML = pages.map((_, n) => `<i class="${n < i ? "done" : n === i ? (i === pages.length - 1 ? "done" : "now") : ""}"><i></i></i>`).join("");
  $(".rc-page", el).innerHTML = `<div class="rc-in">${html}</div>`;
  if (!calm()) $(".rc-page", el).querySelectorAll("[data-n]").forEach(countUp);
}
function countUp(b) {
  const to = +b.dataset.n, t0 = performance.now(), ms = 900;
  const step = t => {
    const k = Math.min(1, Math.max(0, (t - t0) / ms));
    b.textContent = Math.round(to * (1 - (1 - k) ** 3));
    if (k < 1 && b.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function close() {
  if (!show) return;
  show.fx.stop();
  show.el.remove();
  document.removeEventListener("keydown", onKey, true);
  document.body.classList.remove("noscroll");
  show = null;
  bus.render();   // vừa xem công bố xong thì nhãn, huy chương Player of the Year hiện ra ngay
}
function onKey(e) {
  const go = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (go) paint(show.i + go);
  else if (e.key === "Escape") close();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

function open() {
  const s = recapStage();
  if (!s || show) return;
  if (!s.open) return toast(`Chưa tới giờ đâu, ${openLabel(s)} mới mở nhé!`);
  const { year } = s, r = recapOf(year, myPid()), el = document.createElement("div");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", `Recap ${year}`);
  el.innerHTML = `<div class="rc-bg" aria-hidden="true"><i></i><i></i><div class="rc-scene"></div><div class="rc-big"></div><canvas></canvas></div>
    <div class="rc-top"><div class="rc-bars"></div><button class="icon-btn" data-act="closeRecap" aria-label="Đóng">${icon("x")}</button></div><div class="rc-page" aria-live="polite"></div>`;
  document.body.append(el);
  document.body.classList.add("noscroll");
  // Vẽ ảnh sẵn từ đầu: iPhone chỉ cho mở bảng chia sẻ ngay sau cú chạm, chờ tải avatar rồi mới gọi là bị chặn
  show = { el, r, pages: slides(r), i: 0, img: drawCard(r), fx: particles($("canvas", el)) };
  show.img.catch(() => {});
  document.addEventListener("keydown", onKey, true);

  let downAt = 0;
  el.addEventListener("pointerdown", e => { if (!e.target.closest("button")) { downAt = Date.now(); el.classList.add("hold"); } });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(ev, e => {
    el.classList.remove("hold");
    const tap = ev === "pointerup" && downAt && Date.now() - downAt < 300;   // lâu hơn là đang giữ để đọc
    downAt = 0;
    if (tap && show) paint(show.i + (e.clientX < innerWidth * .3 ? -1 : 1));
  });
  el.addEventListener("animationend", e => { if (e.animationName === "rcBar" && show) paint(show.i + 1); });
  paint(0);
}

/* ===== Ảnh dọc 1080×1920 để đăng story / gửi nhóm ===== */
async function drawCard(r) {
  const { me, rec } = r, solo = !!me?.played, W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const font = (w, s) => { x.font = `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`; };
  const text = (t, y, w, s, color = "#fff", cx = W / 2) => {
    font(w, s);
    while (x.measureText(t).width > W - 140 && s > 24) font(w, s -= 4);   // tên dài thì thu chữ
    x.fillStyle = color; x.fillText(t, cx, y);
  };
  const glow = (cx, cy, rad, color) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, color); g.addColorStop(1, "transparent"); x.fillStyle = g; x.fillRect(0, 0, W, H); };
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1e1b4b"); bg.addColorStop(.55, "#4c1d95"); bg.addColorStop(1, "#0b1220");
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  glow(900, 260, 620, "#facc1555"); glow(120, 1500, 700, "#2563eb66");
  x.textAlign = "center"; x.textBaseline = "alphabetic";

  const url = solo && avatarUrl(me.pid), [logo, face] = await Promise.all([loadImg("logo.png"), url ? loadImg(url) : null]);
  text(`${TEAM.name} · RECAP`, 170, 800, 44, "#fde047");
  text(r.year, 400, 900, 230);
  // Avatar của người xem, không có ảnh thì số áo; bản cả đội thì logo
  const cy = 640, rad = 165;
  x.beginPath(); x.arc(W / 2, cy, rad + 12, 0, 7); x.fillStyle = "#facc15"; x.fill();
  x.save(); x.beginPath(); x.arc(W / 2, cy, rad, 0, 7); x.clip();
  const img = solo ? face : logo;
  if (img) x.drawImage(img, W / 2 - rad, cy - rad, rad * 2, rad * 2);
  else {
    x.fillStyle = solo ? avatarTint(me.pid) : "#0e183b"; x.fillRect(W / 2 - rad, cy - rad, rad * 2, rad * 2);
    x.textBaseline = "middle"; text(solo ? String(state.data.players[me.pid].no || "?") : TEAM.short, cy + 6, 900, 140); x.textBaseline = "alphabetic";
  }
  x.restore();
  text(solo ? state.data.players[me.pid].name : `${r.faces} anh em, một đội`, 910, 800, 68);
  text(solo ? me.style.name : TEAM.slogan, 980, 600, solo ? 46 : 38, "#fde047");

  const cells = solo ? [["Trận", me.played], ["Bàn thắng", me.g], ["Kiến tạo", me.a], ["MVP", me.mvp]] : [["Trận", rec.p], ["Thắng", rec.w], ["Bàn thắng", rec.gf], ["Hoà", rec.d]];
  cells.forEach(([t, v], i) => {
    const w = 440, h = 230, px = 85 + (i % 2) * (w + 30), py = 1050 + (i >> 1) * (h + 30);
    x.fillStyle = "#ffffff1f"; x.beginPath(); x.roundRect(px, py, w, h, 36); x.fill();
    text(String(v), py + 125, 900, 110, "#fff", px + w / 2);
    text(t, py + 190, 600, 38, "#ddd6fe", px + w / 2);
  });
  text(solo ? `${me.pts} điểm · hạng ${me.rank}/${me.of} toàn đội` : `Hẹn gặp lại năm ${+r.year + 1}`, 1670, 800, 50);
  text(`Cả đội: ${rec.p} trận · ${rec.w} thắng · ${rec.gf} bàn`, 1745, 500, 36, "#c4b5fd");
  return c;
}

export const actions = {
  openRecap() { open(); },
  closeRecap() { close(); },
  replayRecap() { paint(0); },
  async shareRecap() {
    const { r, img } = show;
    try { await shareCanvas(await img, `recap-${r.year}.png`, `Recap ${r.year}`); }
    catch { toast("Không tạo được ảnh, thử lại giúp mình", "error"); }
  },
};
