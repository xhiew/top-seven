// Recap cuối năm dạng story toàn màn hình: chạm phải/trái để qua trang, giữ để dừng. Nằm ngoài #view nên
// đồng bộ dữ liệu (render lại trang) không làm mất trang đang xem.
import { TEAM, SCHEDULE, RECAP } from "../config.js";
import { state } from "../db.js";
import { myPid } from "../auth.js";
import { icon, avatar, avatarUrl, avatarTint, pname, toast } from "../ui.js";
import { $, esc, fmtDate, monthLabel, loadImg, shareCanvas } from "../utils.js";
import { recapStage, recapOf } from "../recap.js";
import { crest, medal, yearMedal, monthMedal, RES_LETTER } from "./shared.js";
import { countdown } from "./schedule.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const pct = v => `${Math.round(v * 100)}%`;
const num = (v, cls = "") => `<b class="rc-num ${cls}" data-n="${v}">${v}</b>`;

const openLabel = s => `${RECAP.openTime} ngày 31/12/${s.year}`;
// Những ngày cuối năm: thẻ khoá có đồng hồ đếm ngược; tới giờ thì tự đổi thành nút xem
export function recapBanner() {
  const s = recapStage();
  if (!s) return "";
  if (!s.open) return `<button class="rc-banner lock" data-act="openRecap"><span class="rc-tease"><span class="rc-play">${icon("lock", 22)}</span>
    <span class="grow"><b>Recap ${s.year} sắp ra mắt</b><span>Mở lúc ${openLabel(s)}</span></span></span>${countdown(s.opensAt, `Recap mở lúc ${openLabel(s)}`)}</button>`;
  return `<button class="rc-banner" data-act="openRecap"><span class="rc-play">${icon("play", 22)}</span>
    <span class="grow"><b>Recap ${s.year}</b><span>${myPid() ? "Xem lại một năm của bạn và cả đội" : "Xem lại một năm của cả đội"}</span></span>${icon("chevronRight", 22)}</button>`;
}

/* ===== Các trang: [màu nền, nội dung]. Thiếu số liệu thì trang tự bỏ qua ===== */
function slides(r) {
  const { rec, me, match: m } = r, out = [], add = (tone, html) => out.push([tone, html]);
  add("night", `<img class="rc-logo" src="logo.png" alt=""><p class="rc-kick">${esc(TEAM.name)} · Nhìn lại một năm</p><h2 class="rc-year">${r.year}</h2>
    <p class="rc-lead">${r.held} trận đấu, ${r.faces} anh em ra sân<br>và rất nhiều tiếng cười.</p>`);

  if (rec.p) add("blue", `<p class="rc-kick">Cả đội đã cùng nhau</p><h2>Đá ${num(rec.p)} trận</h2>
    <div class="rc-tri"><span>${num(rec.w)}Thắng</span><span>${num(rec.d)}Hoà</span><span>${num(rec.l)}Thua</span></div>
    <div class="rc-dots">${r.results.map((x, i) => `<i class="res-${x}" style="--d:${i}">${RES_LETTER[x]}</i>`).join("")}</div>
    <p class="rc-lead">Ghi <b>${rec.gf}</b> bàn, thủng lưới <b>${rec.ga}</b> bàn.</p>`);

  if (m) add("green", `<p class="rc-kick">Trận đấu đáng nhớ nhất</p><h2>${fmtDate(m.k)}</h2>
    <div class="rc-score"><span>${crest("us")}${esc(TEAM.short)}</span><b>${m.e.us}<i>-</i>${m.e.them}</b><span>${crest("them")}${esc(SCHEDULE.opponent)}</span></div>
    ${m.scorers.length ? `<div class="rc-pills">${m.scorers.map(s => `<span>${avatar(s.id, 26)}${pname(s.id)}${s.g > 1 ? ` ×${s.g}` : ""}</span>`).join("")}</div>` : ""}
    ${m.mvp.length ? `<p class="rc-lead">${icon("star", 18)} MVP: <b>${m.mvp.map(pname).join(", ")}</b></p>` : ""}
    ${m.e.note ? `<p class="rc-note">“${esc(m.e.note)}”</p>` : ""}`);

  // Mỗi trang tối đa 4 giải để điện thoại nhỏ không phải cuộn
  for (let i = 0; i < r.fun.length; i += 4) add(i ? "plum" : "orange", `<p class="rc-kick">Giải thưởng bên lề</p><h2>Oscar sân cỏ${i ? " (tiếp)" : ""}</h2>
    <div class="rc-fun">${r.fun.slice(i, i + 4).map(a => `<div class="st-${a.k}"><span class="rc-fi">${icon(a.ic, 20)}</span><span class="rc-faces">${a.ids.map(id => avatar(id, 46)).join("")}</span>
      <small>${a.name}</small><b>${a.ids.map(pname).join(" & ")}</b><span>${a.val}</span></div>`).join("")}</div>`);

  if (me && !me.played) add("plum", `${avatar(me.pid, 110)}<h2>${pname(me.pid)} ơi!</h2><p class="rc-lead">Năm ${r.year} chưa kịp ra sân cùng anh em.<br>Vị trí của bạn vẫn còn đó.</p><p class="rc-kick">Hẹn gặp bạn ở ${+r.year + 1}</p>`);
  if (me?.played) {
    add("plum", `${avatar(me.pid, 96)}<p class="rc-kick">Năm ${r.year} của ${pname(me.pid)}</p><h2>${num(me.pts)} điểm</h2>
      <div class="rc-grid">${[["Trận", me.played], ["Bàn thắng", me.g], ["Kiến tạo", me.a], ["MVP", me.mvp]].map(([t, v]) => `<span>${num(v)}${t}</span>`).join("")}</div>
      <p class="rc-lead">Có mặt <b>${pct(me.rate)}</b> số trận, xếp hạng <b>${me.rank}/${me.of}</b> toàn đội.${me.g ? `<br>Góp <b>${pct(me.share)}</b> số bàn thắng của đội.` : ""}</p>`);
    const { top } = me, did = [+top.x.g && `${top.x.g} bàn`, +top.x.a && `${top.x.a} kiến tạo`, top.mvp && "MVP"].filter(Boolean);
    if (did.length) add("green", `<p class="rc-kick">Trận để đời của bạn</p><h2>${num(top.pts)} điểm</h2>
      <div class="rc-pills big">${did.map(t => `<span>${t}</span>`).join("")}</div>
      <p class="rc-lead">${fmtDate(top.k)}</p><p class="rc-lead">${esc(TEAM.short)} <b>${top.e.us ?? "?"} - ${top.e.them ?? "?"}</b> ${esc(SCHEDULE.opponent)}</p>`);
    if (me.mate) add("blue", `<p class="rc-kick">Đồng đội ruột</p><div class="rc-duo">${avatar(me.pid, 104)}${avatar(me.mate.id, 104)}</div><h2>${pname(me.mate.id)}</h2>
      <p class="rc-lead">Sát cánh cùng bạn <b>${me.mate.n}</b> trận${me.mate.w ? `, thắng <b>${me.mate.w}</b>` : ""}.</p>`);
    add("orange", `<p class="rc-kick">Phong cách của bạn là</p><span class="rc-style">${icon(me.style.ic, 74)}</span><h2>${me.style.name}</h2><p class="rc-lead">${me.style.desc}</p>`);
  }

  if (r.champs.length || r.tops.length) add("gold", `<p class="rc-kick">Vinh danh ${r.year}</p>
    ${r.champs.map(p => `<div class="rc-champ">${avatar(p.id, 84)}${yearMedal(r.year, 84)}</div><h2>${pname(p.id)}</h2>`).join("")}${r.champs.length ? `<p class="rc-lead">Player of the Year</p>` : ""}
    <div class="rc-tops">${r.tops.map(t => `<span>${medal({ k: t.k, ic: t.ic, lead: true }, 40)}<span class="grow"><small>${t.name}</small><b class="ellipsis">${pname(t.id)}</b></span>${t.val}</span>`).join("")}</div>`);
  if (r.months.length > 1) add("night", `<p class="rc-kick">Player of the Month</p><h2>${r.months.length} tháng,<br>${new Set(r.months.flatMap(x => x.winners.map(p => p.id))).size} gương mặt</h2>
    <div class="rc-months">${[...r.months].reverse().map(x => `<span title="${monthLabel(x.month)}">${monthMedal(x.month, 54)}<span class="ellipsis">${x.winners.map(p => pname(p.id)).join(", ")}</span></span>`).join("")}</div>`);

  add("night", `<img class="rc-logo" src="logo.png" alt=""><h2>Cảm ơn anh em!</h2><p class="rc-lead">Hẹn gặp lại trên sân năm ${+r.year + 1}.</p>
    <div class="rc-end"><button class="btn primary" data-act="shareRecap">${icon("share", 18)} Chia sẻ ảnh Recap</button><button class="btn" data-act="replayRecap">${icon("refresh", 18)} Xem lại</button></div>`);
  return out;
}

/* ===== Trình chiếu ===== */
let show = null;   // { el, r, pages, i, img }

function paint(i) {
  const { el, pages } = show;
  show.i = i = Math.max(0, Math.min(pages.length - 1, i));
  const [tone, html] = pages[i];
  el.className = `recap t-${tone}`;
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
  show.el.remove();
  document.removeEventListener("keydown", onKey, true);
  document.body.classList.remove("noscroll");
  show = null;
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
  el.innerHTML = `<div class="rc-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="rc-top"><div class="rc-bars"></div><button class="icon-btn" data-act="closeRecap" aria-label="Đóng">${icon("x")}</button></div><div class="rc-page" aria-live="polite"></div>`;
  document.body.append(el);
  document.body.classList.add("noscroll");
  // Vẽ ảnh sẵn từ đầu: iPhone chỉ cho mở bảng chia sẻ ngay sau cú chạm, chờ tải avatar rồi mới gọi là bị chặn
  show = { el, r, pages: slides(r), i: 0, img: drawCard(r) };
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
  text(solo ? `${me.pts} điểm · hạng ${me.rank}/${me.of} toàn đội` : r.champs.length ? `Player of the Year: ${r.champs.map(p => p.name).join(", ")}` : "", 1670, 800, 50);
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
