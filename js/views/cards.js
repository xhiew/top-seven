// Thẻ cầu thủ 3D: nghiêng theo chuột và hiệu ứng rút thẻ ra giữa màn hình rồi lật mở
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const TILT = 13;   // góc nghiêng tối đa (độ)

/* ===== Nghiêng theo chuột (cảm ứng không có hover nên chỉ lơ lửng) ===== */
let hot = null;
function untilt() {
  if (!hot) return;
  hot.classList.remove("tilt");
  for (const v of ["--rx", "--ry", "--mx", "--my"]) hot.style.removeProperty(v);
  hot = null;
}
document.addEventListener("pointermove", e => {
  if (e.pointerType !== "mouse") return;
  const card = e.target.closest?.(".pcard");
  if (card !== hot) untilt();
  if (!card || calm()) return;
  const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  hot = card;
  card.classList.add("tilt");
  card.style.setProperty("--rx", `${((.5 - y) * 2 * TILT).toFixed(1)}deg`);
  card.style.setProperty("--ry", `${((x - .5) * 2 * TILT).toFixed(1)}deg`);
  card.style.setProperty("--mx", `${(x * 100).toFixed(0)}%`);
  card.style.setProperty("--my", `${(y * 100).toFixed(0)}%`);
});
document.documentElement.addEventListener("pointerleave", untilt);

// Độ trễ âm theo đồng hồ chung: render lại (đồng bộ dữ liệu) thì thẻ bay tiếp đúng pha
// cũ chứ không giật về đầu, và mỗi thẻ lệch pha nhau.
export const floatVars = i => {
  const dur = 5 + i * 7 % 5 * .5;
  return `--fd:${dur}s;--ft:-${((performance.now() / 1000 + i * 1.7) % dur).toFixed(2)}s`;
};

/* ===== Mở thẻ ===== */
let flying = false;
const centre = el => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height }; };
// Đo vị trí các đích trong popup KHI đã mở xong: lúc gọi popup còn nằm dưới đáy, nên tạm
// bỏ transform để đo rồi trả lại ngay trong cùng một nhịp, chưa kịp vẽ ra màn hình
function landing() {
  const panel = document.querySelector(".sheet-panel"), av = document.querySelector("#sheetBody .profile-head .av");
  if (!panel || !av) return null;
  panel.style.transition = "none";
  panel.style.transform = "none";
  const c = centre(av), stats = {};
  for (const k of STAT_KEYS) {
    const tile = document.querySelector(`#sheetBody .tile.st-${k}`);
    if (!tile) continue;
    const spot = tile.querySelector(".st-ic"), num = tile.querySelector("b");
    stats[k] = { spot, num, ic: centre(spot), n: centre(digits(num)) };
  }
  panel.style.transform = "";
  panel.getBoundingClientRect();
  panel.style.transition = "";
  return { ...c, stats };
}

/* Chỉ số trên thẻ bay về đúng ô trong popup. Icon và số bay riêng vì ở hai nơi chúng cách
   nhau khác nhau; bản bay đặt sẵn tại đích rồi mới kéo ngược về thẻ, nên đáp là khớp. */
const STAT_KEYS = ["gp", "g", "a", "mvp"];
// Chỉ lấy phần chữ số, bỏ dấu × đứng trước
const digits = b => { const r = document.createRange(); r.selectNodeContents(b.lastChild || b); return r; };
function flyStats(fly, front, stats) {
  const ease = "cubic-bezier(.45, 0, .2, 1)", duration = 520, runs = [];
  // Đo hết rồi mới thêm phần tử, khỏi bắt trình duyệt dàn trang lại nhiều lần
  const jobs = STAT_KEYS.filter(k => stats[k]).map(k => {
    const src = front.querySelector(`.pst .st-${k}`), t = stats[k], css = getComputedStyle(t.num);
    return { k, src, t, zero: src.classList.contains("zero"), color: css.color, size: css.fontSize,
      ic: centre(src.querySelector(".ic")), n: centre(digits(src.querySelector("b"))) };
  });
  jobs.forEach(({ k, src, t, zero, color, size, ic, n }, i) => {
    const delay = 40 + i * 70;
    const send = (el, from, to, scale) => {
      el.classList.add("cf-stat", `st-${k}`);
      el.style.left = `${to.x}px`;
      el.style.top = `${to.y}px`;
      if (zero) el.style.opacity = .4;
      fly.append(el);
      runs.push(el.animate([{ transform: `translate(-50%, -50%) translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${scale})` }, { transform: "translate(-50%, -50%)" }], { duration, delay, easing: ease, fill: "both" }).finished);
    };
    const pic = src.querySelector(".ic").cloneNode(true), num = document.createElement("b");
    pic.setAttribute("width", 22);
    pic.setAttribute("height", 22);
    num.textContent = src.querySelector("b").textContent;
    num.style.cssText = `font-size:${size};color:${color}`;
    send(pic, ic, t.ic, ic.w / 22);
    send(num, n, t.n, n.h / t.n.h);
    src.style.visibility = "hidden";
    // Ô đích để trống tới khi chỉ số đáp xuống; mốc cuối bỏ trống để về đúng độ mờ sẵn có
    const hold = delay + duration;
    for (const el of [t.spot.querySelector(".ic"), t.num]) el.animate([{ opacity: 0 }, { opacity: 0, offset: .999 }, { offset: 1 }], hold);
    if (!zero) t.spot.animate([{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], { duration: 300, delay: hold - 60, easing: "ease-out" });
  });
  return Promise.all(runs);
}

// Bay một bản sao của thẻ, xong nửa chừng thì gọi done() để mở popup. Bản sao nằm ngoài
// #view nên app có render lại giữa lúc bay cũng không ảnh hưởng.
export async function openCard(card, done) {
  if (flying) return;
  if (calm() || !card.animate) return done();
  flying = true;
  const r = card.getBoundingClientRect();
  const fly = document.createElement("div");
  fly.className = "card-fly";
  fly.setAttribute("aria-hidden", "true");
  fly.innerHTML = `<div class="cf-burst"></div><div class="cf-card"><div class="cf-back"><img src="logo.png" alt=""></div></div>`;
  const body = fly.querySelector(".cf-card"), burst = fly.querySelector(".cf-burst");
  const front = card.cloneNode(true);
  front.removeAttribute("data-act");
  front.classList.remove("tilt");
  front.classList.add("cf-front");
  front.tabIndex = -1;
  for (const p of ["transform", "opacity", "pointer-events"]) front.style.removeProperty(p);   // vị trí trong không gian 3D (space.js)
  body.append(front);
  body.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  document.body.append(fly);
  card.style.visibility = "hidden";

  const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
  const s = Math.min(1.4, innerWidth * .72 / r.width, innerHeight * .6 / r.height);
  const at = (x, y, scale, ry) => `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotateY(${ry}deg)`;
  const dim = "rgba(15, 23, 42, .5)", clear = "rgba(15, 23, 42, 0)", spot = "translate(-50%, -50%)";
  const face = centre(front.querySelector(".av"));   // đo lúc thẻ chưa bị transform
  try {
    fly.animate([{ backgroundColor: clear }, { backgroundColor: dim }], { duration: 450, fill: "forwards" });
    burst.animate([{ opacity: 0, transform: `${spot} scale(.3) rotate(0)` }, { opacity: 0, offset: .4 }, { opacity: .8, transform: `${spot} scale(1) rotate(60deg)` }], { duration: 760, fill: "forwards", easing: "ease-out" });
    // Chỉ 2 mốc đầu–cuối: thêm mốc giữa thì vận tốc gãy khúc ở đó, nhìn bị khựng
    await body.animate([{ transform: at(0, 0, 1, 0) }, { transform: at(dx, dy, s, 360) }],
      { duration: 760, easing: "cubic-bezier(.45, 0, .2, 1)", fill: "forwards" }).finished;
    done();
    // Thẻ thu nhỏ, đáp đúng lên avatar của banner trong lúc popup trượt lên rồi tan vào đó
    const to = landing(), k = to ? to.w / face.w : 1;
    const mid = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const end = to ? at(to.x - mid.x - (face.x - mid.x) * k, to.y - mid.y - (face.y - mid.y) * k, k, 0) : at(dx, dy, s, 0);
    fly.style.zIndex = 55;   // nổi trên popup
    fly.style.pointerEvents = "none";   // popup dùng được ngay, không phải chờ bay xong
    const landed = to ? flyStats(fly, front, to.stats) : null;
    fly.animate([{ backgroundColor: dim }, { backgroundColor: clear }], { duration: 250, fill: "forwards" });
    burst.animate([{ opacity: .8 }, { opacity: 0 }], { duration: 220, fill: "forwards" });
    body.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: 480, fill: "forwards" });
    await body.animate([{ transform: at(dx, dy, s, 0) }, { transform: end }], { duration: 480, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }).finished;
    await landed;
  } finally {
    fly.remove();
    card.style.visibility = "";
    flying = false;
  }
}
