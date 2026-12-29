// Kiểu xem từng món toàn màn hình: camera tiến dần vào trong, nền đổi màu theo món đang xem, chữ nằm hai bên.
// Ý tưởng và shader nền: github.com/houmahani/codrops-depth-gallery (MIT).
// Món là DOM thật (CSS 3D), nền là WebGL, vệt sáng là canvas; cả ba dùng chung một camera nên trôi khớp nhau.
import { $, esc, pad2 } from "../utils.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rgb = (c, a = 1) => `rgb(${c.map(v => Math.round(v * 255)).join(" ")} / ${a})`;

// Đơn vị theo bản gốc: camera fov 45°, món cao 3, cách nhau GAP, đứng xem ở khoảng cách GAP. XS = độ lệch trái phải
const GAP = 5, VIEW_H = 2 * GAP * Math.tan(Math.PI / 8), XS = [-.9, .8, -.7, 1, -.7];
const NEAR = 2;                  // chỉ giữ lớp GPU cho các món cách camera ngần này, còn lại display: none
const BG_PIXELS = 9e5;           // nền toàn mảng màu mềm nên vẽ ở độ phân giải thấp rồi phóng lên là đủ
const IDLE_MS = 32;              // đứng yên thì chỉ cần khoảng 30 hình/giây

/* ===== Màu nền suy từ màu của món ===== */
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map(n => { const k = (n + (h + 360) % 360 / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
}
function hueSat(css) {
  const [r, g, b] = css.match(/[\d.]+/g).map(v => v / 255), mx = Math.max(r, g, b), c = mx - Math.min(r, g, b);
  if (c < .06) return [220, .12];
  return [60 * (mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4), .5];
}
// Đan xen nền sáng và nền tối để mỗi lần chuyển đều thấy khác; dim = chưa mở khoá: nền tối, gần như không màu
function mood(css, i, dim) {
  let [h, s] = hueSat(css);
  if (dim) s = .07;
  const light = !dim && i % 5 < 2, turn = i % 2 ? 48 : -48;
  return light
    ? { bg: hsl(h, s * .7, .93), b1: hsl(h, s * 1.2, .72), b2: hsl(h + turn, s, .8), chip: hsl(h, s * .9, .5), ink: [.11, .11, .13] }
    : { bg: hsl(h + turn * .8, s * .8, .24), b1: hsl(h, s * 1.1, .46), b2: hsl(h + turn, s, .4), chip: hsl(h, s, .6), ink: [.96, .96, .96] };
}

/* ===== Nền WebGL. Không có WebGL (hoặc bị trình duyệt thu hồi) thì trả null / tự rơi về nền một màu ===== */
const FRAG = `precision highp float;
uniform vec2 r, c1, c2; uniform vec3 bg, b1, b2; uniform float v, R;
float rnd(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 u = gl_FragCoord.xy / r;
  float k = .9 + v * .1;
  vec3 c = mix(bg, b1, (1. - smoothstep(0., R, distance(u, c1))) * k);
  c = mix(c, b2, (1. - smoothstep(0., R * .78, distance(u, c2))) * k);
  c += v * .06 + (rnd(u * vec2(1387.13, 947.91)) - .5) * .04;
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;
function backdrop(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }"], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.bindAttribLocation(prog, 0, "p");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(["r", "c1", "c2", "bg", "b1", "b2", "v", "R"].map(n => [n, gl.getUniformLocation(prog, n)]));
  return {
    size(w, h) {
      const k = Math.min(1, Math.sqrt(BG_PIXELS / (w * h)));
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.r, canvas.width, canvas.height);
    },
    // Tâm hai đốm sáng giống nhau ở mọi điểm ảnh nên tính một lần ở đây, không tính trong shader
    draw(bg, b1, b2, t, v, progress) {
      gl.uniform2f(at.c1, .50 + Math.sin(t) * .13 + Math.sin(t * 1.618) * .05, .48 + Math.cos(t * .794) * .09 + Math.cos(t * 1.272) * .03);
      gl.uniform2f(at.c2, .35 + Math.cos(t * .927) * .11 + Math.cos(t * 1.414) * .04, .55 + Math.sin(t * 1.175) * .07 + Math.sin(t * .618) * .03);
      gl.uniform3fv(at.bg, bg);
      gl.uniform3fv(at.b1, mix3(b1, bg, .35));
      gl.uniform3fv(at.b2, mix3(b2, bg, .35));
      gl.uniform1f(at.v, v);
      gl.uniform1f(at.R, .65 + progress * .08);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Trình duyệt chỉ cho mở ít context cùng lúc, đóng lại là phải trả ngay
    free() { gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}

let closing = null;   // hàm đóng của lần đang mở

/* items: [{ html, name, role, pairs: [[nhãn, giá trị]], lines: [chữ], dim, spin, fit(el, full, W, mobile) → cạnh px }]
   jumps: [[tên nhóm, vị trí món đầu tiên]] · at: mở ở món nào · back(): trả về nút để đưa focus lại khi đóng */
export function openDepth({ title, items, jumps = [], at = 0, back }) {
  if (closing || !items.length) return;
  const el = document.createElement("div"), last = items.length - 1;
  el.className = "dp";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", title);
  el.innerHTML = `<canvas class="dp-bg" aria-hidden="true"></canvas>
    <div class="dp-scene" aria-hidden="true">${items.map(it => `<div class="dp-plane">${it.html}</div>`).join("")}</div>
    <canvas class="dp-trail" aria-hidden="true"></canvas>
    <div class="dp-ui">
      <div class="dp-top"><p>${esc(title)}</p><button class="dp-x">Đóng</button></div>
      <div class="dp-jump">${jumps.map(([name, i]) => `<button data-i="${i}">${esc(name)}</button>`).join("")}</div>
      <div class="dp-info" aria-live="polite"><div class="dp-who"><p></p><h2></h2><p></p><span class="dp-chip"></span></div><div class="dp-stats"><dl></dl><ul></ul></div></div>
      <div class="dp-nav"><button data-step="-1">Trước</button><button data-step="1">Sau</button></div>
    </div>`;
  document.body.append(el);
  document.body.classList.add("noscroll");

  const q = s => $(s, el), scene = q(".dp-scene"), planes = [...scene.children], ui = q(".dp-ui"), tcv = q(".dp-trail"), tctx = tcv.getContext("2d");
  const [idx, role] = q(".dp-who").querySelectorAll("p"), [prev, next] = q(".dp-nav").children, tabs = [...q(".dp-jump").children];
  // Nền lấy màu --k của chính huy chương. Đọc hết một lượt để trình duyệt chỉ phải tính style một lần
  const list = planes.map((p, i) => ({ ...items[i], el: p, op: 0, shift: 0, near: null, hint: getComputedStyle(p.querySelector(".md-core")).outlineColor }));
  list.forEach((it, i) => { it.mood = mood(it.hint, i, it.dim); });
  let bg = backdrop(q(".dp-bg"));
  const lost = () => { bg = null; };
  q(".dp-bg").addEventListener("webglcontextlost", lost);

  let W = 0, H = 0, U = 1, P = 1, cy = 0, mobile = false;   // U = px mỗi đơn vị, P = tiêu cự (px)
  // pos = camera đang ở món thứ mấy; from = món lúc bắt đầu cuộn, null = không cuộn
  const cam = { pos: calm.matches ? at : at - .7, goal: at, from: null, vel: 0, breath: 0, px: 0, py: 0, mx: 0, my: 0, idle: 0 };
  let active = -1, raf = 0, before = 0, quiet = 0, sizing = 0, touch = null;

  function show(i) {
    active = i;
    const it = list[i], mk = (tag, t) => { const e = document.createElement(tag); e.textContent = t; return e; };
    planes.forEach((p, j) => p.classList.toggle("on", j === i));
    ui.style.color = rgb(it.mood.ink);
    idx.textContent = `${pad2(i + 1)} / ${pad2(list.length)}`;
    q("h2").textContent = it.name;
    role.textContent = it.role;
    q(".dp-chip").style.background = rgb(it.mood.chip);
    q("dl").replaceChildren(...it.pairs.flatMap(([k, v]) => [mk("dt", k), mk("dd", v)]));
    q("ul").replaceChildren(...it.lines.map(t => mk("li", t)));
    const tab = jumps.reduce((m, [, from], j) => i >= from ? j : m, -1);
    tabs.forEach((b, j) => b.setAttribute("aria-current", j === tab));
  }
  function edges() {
    const g = Math.round(cam.goal);
    // Nút đang focus mà bị tắt thì focus rơi ra ngoài hộp thoại, nên chuyển sang nút kia
    for (const [b, other, off] of [[prev, next, g <= 0], [next, prev, g >= last]]) {
      if (b.disabled === off) continue;
      const had = document.activeElement === b;
      b.disabled = off;
      if (off && had) other.focus();
    }
  }

  function resize() {
    W = el.clientWidth; H = el.clientHeight; mobile = W <= H;
    U = H / VIEW_H; P = U * GAP; cy = H * (mobile ? .37 : .5);
    const k = Math.min(1.5, devicePixelRatio || 1), who = q(".dp-who").getBoundingClientRect(), stats = q(".dp-stats").getBoundingClientRect();
    tcv.width = W * k;
    tcv.height = H * k;
    tctx.setTransform(k, 0, 0, k, 0, 0);
    bg?.size(W, H);
    scene.style.perspective = `${P}px`;
    scene.style.perspectiveOrigin = `50% ${cy}px`;
    list.forEach((it, i) => {
      const w = it.fit(it.el, 3 * U * (mobile ? .65 : 1), W, mobile), x = XS[i % XS.length];
      const room = W / 2 - w / 2 - 20 - (mobile ? 0 : x < 0 ? who.right : W - stats.left);   // lệch tới sát chữ là cùng
      it.shift = Math.sign(x) * clamp(Math.abs(x) * U * (mobile ? .25 : 1), 0, Math.max(0, room)) / U;
      Object.assign(it.el.style, { width: `${w}px`, height: `${w}px`, margin: `${-w / 2}px 0 0 ${-w / 2}px`, top: `${cy}px` });
    });
    quiet = 0;
  }

  // Vệt sáng: đường lượn cố định trong không gian, phần đang thấy chạy theo camera. Tan dần trước chỗ có chữ
  const N = 48, px = new Float32Array(N + 1), py = new Float32Array(N + 1), half = new Float32Array(N + 1);
  const sparks = Array.from({ length: 9 }, (_, i) => ({ a: i * 2.4, r: .06 + (i * .37 % 1) * .2, s: .6 + (i * .61 % 1) }));
  function trail(t, ink) {
    tctx.clearRect(0, 0, W, H);
    let k = 1;
    for (let i = 0; i <= N; i++) {
      const d = mix(.7, 3.7, i / N), s = cam.pos * GAP + d;
      k = P / d;
      px[i] = W / 2 + Math.sin(s * .72 - 1.1) * (mobile ? .5 : 1.1) * k;
      py[i] = cy - (Math.sin(s * .93 + 3.6) * .62 - .12) * k;
      half[i] = clamp(k * .0075, .8, mobile ? 3.5 : 7) / 2 * smooth(0, .35, i / N);
    }
    const fade = mobile ? tctx.createLinearGradient(0, H * .52, 0, H * .63) : tctx.createLinearGradient(W * .56, 0, W * .74, 0);
    fade.addColorStop(0, rgb(ink));
    fade.addColorStop(1, rgb(ink, 0));
    tctx.fillStyle = fade;
    tctx.globalAlpha = .6;
    tctx.beginPath();
    for (let j = 0; j <= 2 * N + 1; j++) {   // đi hết mép này rồi vòng về mép kia
      const side = j <= N ? 1 : -1, i = j <= N ? j : 2 * N + 1 - j, a = Math.max(0, i - 1), b = Math.min(N, i + 1);
      const dx = px[b] - px[a], dy = py[b] - py[a], n = side * half[i] / (Math.hypot(dx, dy) || 1);
      tctx.lineTo(px[i] - dy * n, py[i] + dx * n);
    }
    tctx.fill();
    for (const s of sparks) {
      const a = s.a + t * s.s * .5;
      tctx.globalAlpha = .25 + .175 * (1 + Math.sin(t * 2 * s.s + s.a));
      tctx.beginPath();
      tctx.arc(px[N] + Math.cos(a) * s.r * k, py[N] + Math.sin(a * 1.3) * s.r * k * .7, 1 + s.s * 1.1, 0, 7);
      tctx.fill();
    }
    tctx.globalAlpha = 1;
  }

  // Ngừng cuộn thì dừng đúng trước một món. Một nấc chuột hay một cú vuốt ngắn cũng đủ sang món kế
  function settle() {
    const d = cam.goal - cam.from;
    cam.goal = clamp(Math.abs(d) > .12 && Math.abs(d) < .5 ? cam.from + Math.sign(d) : Math.round(cam.goal), 0, last);
    cam.from = null;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (quiet > .5 && now - before < IDLE_MS) return;
    const dt = clamp((now - before) / 1000, .001, .1), still = calm.matches, ease = k => still ? 1 : 1 - Math.exp(-k * dt);
    before = now;
    if (cam.from !== null && !touch && (cam.idle += dt) > .16) settle();
    const p0 = cam.pos;
    cam.pos = Math.abs(cam.goal - cam.pos) < .0004 ? cam.goal : mix(cam.pos, cam.goal, ease(5.5));
    cam.vel = still ? 0 : mix(cam.vel, clamp((cam.pos - p0) / dt / 1.6, -1, 1), ease(7));
    cam.breath = mix(cam.breath, Math.abs(cam.vel), ease(9));
    cam.px = mix(cam.px, still ? 0 : cam.mx, ease(5));
    cam.py = mix(cam.py, still ? 0 : cam.my, ease(5));
    const moving = cam.pos !== cam.goal || Math.abs(cam.vel) > .002 || Math.abs(cam.px - (still ? 0 : cam.mx)) + Math.abs(cam.py - (still ? 0 : cam.my)) > .004;
    quiet = moving ? 0 : quiet + dt;

    const pos = clamp(cam.pos, 0, last), i0 = Math.floor(pos), i1 = Math.min(i0 + 1, last), f = pos - i0;
    const now0 = f >= .5 ? i1 : i0;
    if (now0 !== active) show(now0);
    edges();
    if (quiet < .5) list.forEach((it, i) => {
      const near = i - cam.pos > -1.2 && i - cam.pos < NEAR + .2;
      if (near !== it.near) { it.near = near; it.el.style.display = near ? "" : "none"; }
      // Món đang xem rõ hẳn, món kế tiếp hiện mờ phía sau
      const want = i === i0 ? (i0 === i1 ? 1 : 1 - smooth(0, .62, f)) : i === i1 ? Math.max(f, .14) : i === i1 + 1 ? .14 * f : 0;
      it.op = near ? mix(it.op, want, ease(9)) : 0;
      if (!near) return;
      const d = Math.max(.15, (i - cam.pos + 1) * GAP), b = cam.breath * it.op;
      const x = it.shift + cam.px * .16 * it.op, y = cam.py * .08 * it.op + cam.vel * .05;
      it.el.style.opacity = d <= .15 ? 0 : it.op.toFixed(3);
      it.el.style.zIndex = list.length - i;
      it.el.style.transform = `translate3d(${(x * U).toFixed(2)}px, ${(-y * U).toFixed(2)}px, ${(P - d * U).toFixed(2)}px) rotateX(${(cam.py * .09 * b).toFixed(4)}rad) rotateY(${(cam.px * .09 * b + cam.vel * (it.spin || 0)).toFixed(4)}rad)`;
    });
    const A = list[i0].mood, B = list[i1].mood, base = mix3(A.bg, B.bg, f), t = still ? 0 : now / 1000;
    if (bg) bg.draw(base, mix3(A.b1, B.b1, f), mix3(A.b2, B.b2, f), t * .28, cam.breath, last ? pos / last : 0);
    else { q(".dp-bg").style.visibility = "hidden"; el.style.background = rgb(base); }
    trail(t, mix3(A.ink, B.ink, f));
  }

  /* ----- Điều khiển ----- */
  const goTo = i => { cam.goal = clamp(i, 0, last); cam.from = null; quiet = 0; };
  const step = n => goTo(Math.round(cam.goal) + n);
  const push = n => {
    if (cam.from === null) cam.from = Math.round(cam.goal);
    cam.goal = clamp(cam.goal + n, 0, last);
    cam.idle = quiet = 0;
  };
  el.addEventListener("wheel", e => {
    if (e.ctrlKey) return;   // chụm hai ngón để phóng to trang
    e.preventDefault();
    push(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1) / 500);
  }, { passive: false });
  el.addEventListener("pointerdown", e => {
    if (touch || e.button || e.target.closest("button")) return;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", e => {
    if (e.pointerType === "mouse") { cam.mx = e.clientX / W * 2 - 1; cam.my = 1 - e.clientY / H * 2; }
    if (touch?.id !== e.pointerId) return;
    const dx = touch.x - e.clientX, dy = touch.y - e.clientY;
    push((Math.abs(dx) > Math.abs(dy) ? dx : dy) / 260);
    touch.x = e.clientX;
    touch.y = e.clientY;
  });
  for (const ev of ["pointerup", "pointercancel"]) el.addEventListener(ev, e => {
    if (touch?.id !== e.pointerId) return;
    touch = null;
    if (cam.from !== null) settle();
  });
  el.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.matches(".dp-x")) close();
    else if (b.dataset.step) step(+b.dataset.step);
    else goTo(+b.dataset.i);
  });
  // Bắt ở pha capture để app và popup phía dưới không nhận cùng một phím
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (n) step(n);
    else if (e.key === "Home") goTo(0);
    else if (e.key === "End") goTo(last);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") {
      const all = [...el.querySelectorAll("button:not(:disabled)")], i = all.indexOf(document.activeElement);
      if (i >= 0 && i !== (e.shiftKey ? 0 : all.length - 1)) return;   // chưa tới mép thì để trình duyệt tự chuyển
      all[e.shiftKey ? all.length - 1 : 0].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const onResize = () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(resize); };

  function close() {
    if (closing !== close) return;
    closing = null;
    document.removeEventListener("keydown", onKey, true);
    removeEventListener("resize", onResize);
    removeEventListener("hashchange", close);
    cancelAnimationFrame(sizing);
    cancelAnimationFrame(raf);   // giữ nguyên hình cuối trong lúc mờ dần
    document.body.classList.remove("noscroll");
    el.style.pointerEvents = "none";
    const done = () => {
      q(".dp-bg").removeEventListener("webglcontextlost", lost);
      el.remove();
      bg?.free();
    };
    if (calm.matches || !el.animate) done();
    else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }).finished.then(done, done);
    back?.(list[clamp(Math.round(cam.goal), 0, last)])?.focus({ preventScroll: true });
  }
  closing = close;
  document.addEventListener("keydown", onKey, true);
  addEventListener("resize", onResize);
  addEventListener("hashchange", close);

  resize();
  show(at);
  edges();
  q(".dp-x").focus({ preventScroll: true });
  raf = requestAnimationFrame(now => { before = now; frame(now); });
}
