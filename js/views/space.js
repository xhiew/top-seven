// Không gian 3D của trang Cầu thủ: camera bay dọc một hành lang vô tận, thẻ lơ lửng hai bên như kệ thư viện.
// Thẻ là DOM thật (CSS 3D, vẫn bấm và focus được); sao và các thẻ mờ phía xa vẽ trên canvas bằng đúng phép
// chiếu của camera đó nên mọi lớp trôi khớp nhau. d = khoảng cách từ camera tới vật, P = tiêu cự: d === P thì tỉ lệ 1:1.
const P = 760, GAP = 300, NEAR = 170, STARS = 900, GHOSTS = 56, DEEP = 4600;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mod = (v, n) => (v % n + n) % n;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Ngẫu nhiên cố định theo số thứ tự: render lại thì mọi thứ vẫn ở chỗ cũ
const rnd = n => mod(Math.sin(n * 127.1 + 311.7) * 43758.5453, 1);

// Camera sống ở module nên đồng bộ dữ liệu (render lại #view) không làm mất chỗ đang đứng
const cam = { z: 0, v: 0, x: 0, y: 0, yaw: 0, pitch: 0 };
const look = { x: 0, y: 0 }, pan = { x: 0, y: 0 };   // theo con trỏ chuột / theo cú kéo ngang
let goal = null, focus = null, lit = 0, idle = 0, last = 0, running = false, drag = null, moved = false, waiters = [];
let box = { w: 0, h: 0, cx: 0, cy: 0, rx: 0, ry: 0 }, root = null, cards = [], ctx = null, label = null;

const total = () => Math.max(cards.length * GAP, DEEP);
const step = () => total() / Math.max(1, cards.length);
const spot = i => ({ x: (i % 2 ? 1 : -1) * box.rx * (.8 + rnd(i) * .95), y: (mod(i * .618, 1) - .5) * 2 * box.ry });
const depth = i => mod(i * step() - cam.z - NEAR, total()) + NEAR;
const index = id => cards.findIndex(c => c.dataset.id === id);

function settle() { waiters.splice(0).forEach(f => f()); }
function free() { goal = focus = null; idle = 0; settle(); }

// Đưa camera tới trước mặt thẻ i, đi theo đường ngắn nhất
function flyTo(i) {
  const T = total(), z = i * step() - P;
  goal = z + Math.round((cam.z - z) / T) * T;
  focus = cards[i].dataset.id;
  cam.v = pan.x = pan.y = idle = 0;
}
// Bấm vào thẻ: bay tới nơi rồi mới mở. Trả về thẻ đang hiện (có thể đã được render lại giữa chừng)
export async function approach(el) {
  const id = el.dataset.id, i = index(id);
  if (i < 0) return el;
  flyTo(i);
  await Promise.race([new Promise(r => waiters.push(r)), new Promise(r => setTimeout(r, 1400))]);
  return focus === id ? cards[index(id)] || el : null;   // người dùng kéo đi chỗ khác thì thôi mở
}
// Thẻ gần mặt phẳng ngắm nhất
const nearest = () => cards.reduce((b, _, i) => Math.abs(depth(i) - P) < Math.abs(depth(b) - P) ? i : b, 0);
export function stepCard(n) {
  if (!cards.length) return;
  const now = focus ? index(focus) : nearest();
  flyTo(mod(now + n, cards.length));
}

function measure() {
  const r = root.getBoundingClientRect(), v = (root.querySelector(".sp-view") || root).getBoundingClientRect(), cv = ctx.canvas, k = Math.min(1.5, devicePixelRatio || 1);
  box = { w: r.width, h: r.height, cx: v.left - r.left + v.width / 2, cy: v.top - r.top + v.height / 2, rx: clamp(v.width * .27, 95, 330), ry: clamp(v.height * .34, 110, 300) };
  cv.width = r.width * k;
  cv.height = r.height * k;
  ctx.setTransform(k, 0, 0, k, 0, 0);
}

/* ===== Vẽ ===== */
// Cùng phép quay với .sp-world: quay quanh mắt nhìn, yaw trước rồi tới pitch
function project(x, y, d) {
  const dx = x - cam.x, dy = y - cam.y, X = dx * Math.cos(cam.yaw) - d * Math.sin(cam.yaw), D = dx * Math.sin(cam.yaw) + d * Math.cos(cam.yaw);
  const Y = dy * Math.cos(cam.pitch) + D * Math.sin(cam.pitch), Z = D * Math.cos(cam.pitch) - dy * Math.sin(cam.pitch);
  return Z < 30 ? null : [box.cx + X * P / Z, box.cy + Y * P / Z, P / Z];
}
const HUES = ["#ffffff", "#ffffff", "#cfe0ff", "#a9c8ff", "#ffe3c2", "#d9c6ff"];
function drawSky(dz) {
  ctx.clearRect(0, 0, box.w, box.h);
  // Kệ thẻ mờ hai bên, nằm ngoài lối đi
  for (let i = 0; i < GHOSTS; i++) {
    const d = mod(i * DEEP / GHOSTS - cam.z - 60, DEEP) + 60, s = i % 2 ? 1 : -1;
    const x = s * (box.rx * 2.3 + 60 + rnd(i + 50) * box.rx * 3), y = (rnd(i + 90) - .5) * box.ry * 7, turn = s * (.35 + rnd(i) * .5);
    const c = Math.cos(turn) * 62, n = Math.sin(turn) * 62, q = [[-1, -84], [1, -84], [1, 84], [-1, 84]].map(([a, b]) => project(x + a * c, y + b, d + a * n));
    if (q.some(v => !v)) continue;
    const a = smooth(DEEP, DEEP * .6, d) * smooth(60, 420, d);
    ctx.beginPath();
    q.forEach(([px, py], j) => j ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.globalAlpha = a * .5;
    ctx.fillStyle = `hsl(${215 + rnd(i + 7) * 65} 55% 24%)`;
    ctx.fill();
    ctx.globalAlpha = a * .55;
    ctx.lineWidth = Math.max(.6, 2 * q[0][2]);
    ctx.strokeStyle = `hsl(${215 + rnd(i + 7) * 65} 80% 70%)`;
    ctx.stroke();
  }
  // Sao: bay nhanh thì kéo thành vệt, nối vị trí khung hình trước với hiện tại
  ctx.lineCap = "round";
  const trail = clamp(dz * 2.2, -260, 260);
  for (let i = 0; i < STARS; i++) {
    const d = mod(rnd(i + 200) * DEEP - cam.z, DEEP) + 40, x = (rnd(i + 900) - .5) * 4200, y = (rnd(i + 1700) - .5) * 4200;
    const p = project(x, y, d);
    if (!p || p[0] < -40 || p[0] > box.w + 40 || p[1] < -40 || p[1] > box.h + 40) continue;
    const from = Math.abs(trail) > 6 && project(x, y, d + trail) || p, size = clamp(p[2] * (1.6 + rnd(i) * 2.6), .9, 3.8);
    ctx.globalAlpha = smooth(DEEP, DEEP * .7, d) * (.5 + rnd(i + 30) * .5);
    ctx.strokeStyle = HUES[i % HUES.length];
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(p[0] + .01, p[1]);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawCards() {
  const T = total();
  cards.forEach((el, i) => {
    const d = depth(i), p = spot(i), on = el.dataset.id === focus;
    // Xa thì chìm vào bóng tối, sát mắt thì tan ra; đang ngắm một thẻ thì thẻ chắn phía trước cũng tan
    const a = smooth(T, T * .62, d) * smooth(P * .4, P * .68, d) * (on ? 1 : 1 - lit * smooth(P + 30, P - 60, d));
    el.style.opacity = a.toFixed(3);
    el.style.pointerEvents = a < .2 ? "none" : "";
    const face = on ? 1 - lit : 1, ry = clamp(-p.x / box.rx * 24, -30, 30) * face, rz = (rnd(i + 5) - .5) * 9 * face;
    el.style.transform = `translate(-50%, -50%) translate3d(${(p.x - cam.x).toFixed(1)}px, ${(p.y - cam.y).toFixed(1)}px, ${(P - d).toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
  });
  root.querySelector(".sp-world").style.transform = `translateZ(${P}px) rotateX(${cam.pitch}rad) rotateY(${cam.yaw}rad) translateZ(${-P}px)`;
  root.querySelector(".sp-neb").style.transform = `translate(${(-cam.x * .05 - cam.yaw * 260).toFixed(1)}px, ${(-cam.y * .05 + cam.pitch * 260).toFixed(1)}px)`;
  const n = focus ? index(focus) : nearest(), text = n < 0 ? "" : `${n + 1}/${cards.length} · ${cards[n].querySelector(".nm").textContent}`;
  if (label.textContent !== text) label.textContent = text;
}

function frame(now) {
  const el = document.querySelector(".space, .sp-sky");
  if (!el) { running = false; root = null; free(); return; }
  if (el !== root) attach(el);
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (document.body.classList.contains("noscroll")) return;   // popup đang che, khỏi vẽ
  if (sky()) return drift(dt);
  const ease = k => 1 - Math.exp(-k * dt), still = calm(), z0 = cam.z;
  if (goal !== null) {
    cam.z += still ? goal - cam.z : (goal - cam.z) * ease(5.5);
    if (Math.abs(goal - cam.z) < 3 && (!focus || lit > .97)) settle();
  } else {
    cam.z += cam.v * dt;
    cam.v *= Math.exp(-2.6 * dt);
    idle += dt;
    if (!drag && !still) cam.z += 26 * smooth(2.5, 5, idle) * dt;   // để yên thì trôi chầm chậm
  }
  const at = focus ? spot(index(focus)) : null, k = still ? 1 : ease(at ? 6 : 4);
  lit += ((focus ? 1 : 0) - lit) * k;
  cam.x += ((at ? at.x : pan.x + look.x * 70) - cam.x) * k;
  cam.y += ((at ? at.y : pan.y + look.y * 46) - cam.y) * k;
  cam.yaw += ((at ? 0 : look.x * .07 + pan.x * .0007) - cam.yaw) * k;
  cam.pitch += ((at ? 0 : -look.y * .05) - cam.pitch) * k;
  drawSky(still ? 0 : cam.z - z0);
  drawCards();
}

/* ===== Dạng lưới: chỉ có bầu trời phía sau, trôi chậm và bay theo khi cuộn trang ===== */
const sky = () => root.matches(".sp-sky");
let page = 0;
function drift(dt) {
  const still = calm(), dz = still ? 0 : (scrollY - page) * 1.6 + 26 * dt;
  page = scrollY;
  cam.z += dz;
  for (const k of ["x", "y", "yaw", "pitch"]) cam[k] = 0;
  drawSky(dz);
}

/* ===== Điều khiển: cuộn / vuốt dọc để bay, vuốt ngang để ngó sang bên ===== */
function attach(el) {
  root = el;
  cards = [...el.querySelectorAll(".pcard")];
  ctx = el.querySelector("canvas").getContext("2d");
  label = el.querySelector(".sp-now");
  if (focus && index(focus) < 0) free();
  measure();
  if (sky()) { free(); page = scrollY; return; }
  const used = () => el.classList.add("used");   // đã biết cách bay thì ẩn lời nhắc
  el.addEventListener("wheel", e => {
    e.preventDefault();
    free();
    used();
    cam.v = clamp(cam.v + e.deltaY * (e.deltaMode ? 30 : 1) * 3.2, -4200, 4200);
  }, { passive: false });
  el.addEventListener("pointerdown", e => {
    if (e.button || e.target.closest(".sp-hud")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp };
    moved = false;
  });
  el.addEventListener("pointermove", e => {
    if (e.pointerType === "mouse") { look.x = (e.clientX / innerWidth - .5) * 2; look.y = (e.clientY / innerHeight - .5) * 2; }
    if (!drag || drag.id !== e.pointerId) return;
    // Quá 8px mới là kéo, dưới đó là bấm vào thẻ. Chỉ giữ con trỏ khi đã kéo, giữ sớm thì click không tới được thẻ
    if (!moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
    if (!moved) { moved = true; free(); used(); el.setPointerCapture(e.pointerId); }
    const dz = (drag.y - e.clientY) * 3.4, dt = Math.max(8, e.timeStamp - drag.t);
    cam.z += dz;
    cam.v = clamp(cam.v * .5 + dz / dt * 500, -4200, 4200);
    pan.x = clamp(pan.x - (e.clientX - drag.x) * 1.1, -box.rx * 1.5, box.rx * 1.5);
    idle = 0;
    Object.assign(drag, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  });
  for (const t of ["pointerup", "pointercancel"]) el.addEventListener(t, e => {
    if (drag?.id !== e.pointerId) return;
    if (moved && e.timeStamp - drag.t > 90) cam.v = 0;   // dừng tay rồi mới nhả thì không trượt tiếp
    drag = null;
  });
  // Nhả tay sau khi kéo cũng sinh ra click: chặn để không mở nhầm thẻ
  el.addEventListener("click", e => { if (moved && !e.target.closest(".sp-hud")) { e.stopPropagation(); e.preventDefault(); } moved = false; }, true);
  el.addEventListener("focusin", e => { const c = e.target.closest(".pcard:focus-visible"); if (c && focus !== c.dataset.id) flyTo(index(c.dataset.id)); });
}
addEventListener("resize", () => { if (root?.isConnected) measure(); });
document.addEventListener("keydown", e => {
  if (!root?.isConnected || sky() || document.body.classList.contains("noscroll") || !document.querySelector("#dialog").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
  if (!n) return;
  e.preventDefault();
  root.classList.add("used");
  stepCard(n);
});

// Gọi mỗi lần vẽ trang. Vòng lặp tự dừng khi rời trang; vào lại thì bay từ xa tới
export function startSpace() {
  if (running) return;
  running = true;
  requestAnimationFrame(now => {
    last = now;
    drag = null;
    look.x = look.y = pan.x = pan.y = 0;
    if (!calm()) { goal = cam.z; cam.z -= 2400; }
    frame(now);
  });
}

/* Kiểu xem: 3D hay lưới, nhớ theo máy. Máy bật "giảm chuyển động" thì mặc định là lưới */
export const spaceOn = () => { try { return (localStorage.playersView || (calm() ? "grid" : "space")) === "space"; } catch { return !calm(); } };
export const setSpace = on => { try { localStorage.playersView = on ? "space" : "grid"; } catch { /* Safari riêng tư: chỉ không nhớ */ } };
