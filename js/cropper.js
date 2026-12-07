// Màn căn chỉnh / cắt ảnh đại diện: kéo để di chuyển, chụm 2 ngón / lăn chuột / thanh trượt để phóng to.
// Dùng chung khung #dialog (nằm trên sheet). Trả về Blob JPEG, hoặc null nếu người dùng huỷ.
import { $, cropToJpeg } from "./utils.js";
import { icon } from "./ui.js";

const MAX_ZOOM = 5;

export function cropAvatar(bmp) {
  return new Promise((resolve, reject) => {
    const el = $("#dialog");
    const V = Math.min(280, window.innerWidth - 100);   // cạnh khung xem (px CSS)
    el.innerHTML = `<div class="dialog-card crop-card" role="dialog" aria-label="Căn chỉnh ảnh đại diện">
      <h3>Căn chỉnh ảnh đại diện</h3>
      <p>Kéo để di chuyển, chụm ngón tay hoặc kéo thanh trượt để phóng to.</p>
      <div class="crop-view" style="--v:${V}px"><canvas></canvas><div class="crop-mask"></div></div>
      <div class="crop-zoom">${icon("minus", 16)}<input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="1" aria-label="Thu phóng">${icon("plus", 16)}</div>
      <div class="dialog-actions"><button class="btn" data-r="0">Huỷ</button><button class="btn primary" data-r="1">Lưu ảnh</button></div>
    </div>`;
    el.hidden = false;

    const view = $(".crop-view", el), cv = $("canvas", el), range = $("input[type=range]", el);
    const dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = Math.round(V * dpr);
    const ctx = cv.getContext("2d");

    // s = số px khung xem cho 1 px ảnh; (ox, oy) = vị trí góc trái-trên của ảnh trong khung
    const base = V / Math.min(bmp.width, bmp.height);   // zoom 1 = ảnh vừa phủ kín khung
    let zoom = 1, s = base;
    let ox = (V - bmp.width * s) / 2, oy = (V - bmp.height * s) / 2;

    // Không cho ảnh hở mép khung
    const clamp = () => {
      ox = Math.min(0, Math.max(V - bmp.width * s, ox));
      oy = Math.min(0, Math.max(V - bmp.height * s, oy));
    };
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, V, V);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, ox, oy, bmp.width * s, bmp.height * s);
    };
    // Đổi zoom nhưng giữ nguyên điểm (cx, cy) của khung đứng yên dưới ngón tay / chuột
    const setZoom = (z, cx = V / 2, cy = V / 2) => {
      z = Math.min(MAX_ZOOM, Math.max(1, z));
      const ns = base * z;
      ox = cx - (cx - ox) * ns / s;
      oy = cy - (cy - oy) * ns / s;
      zoom = z; s = ns;
      range.value = z;
      clamp(); draw();
    };
    draw();

    // ---- Kéo / chụm bằng Pointer Events ----
    const pts = new Map();
    let lastDist = 0, lastMid = null, movedAt = 0;
    const local = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const pair = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    };
    view.onpointerdown = e => {
      view.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      if (pts.size === 2) { const p = pair(); lastDist = p.d; lastMid = p.m; }
    };
    view.onpointermove = e => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const cur = local(e);
      pts.set(e.pointerId, cur);
      movedAt = Date.now();
      if (pts.size === 1) {
        ox += cur.x - prev.x; oy += cur.y - prev.y;
        clamp(); draw();
      } else if (pts.size === 2) {
        const p = pair();
        ox += p.m.x - lastMid.x; oy += p.m.y - lastMid.y;
        if (lastDist) setZoom(zoom * p.d / lastDist, p.m.x, p.m.y); else { clamp(); draw(); }
        lastDist = p.d; lastMid = p.m;
      }
    };
    const up = e => {
      pts.delete(e.pointerId);
      if (pts.size === 2) { const p = pair(); lastDist = p.d; lastMid = p.m; }
    };
    view.onpointerup = up;
    view.onpointercancel = up;
    view.onwheel = e => {
      e.preventDefault();
      const c = local(e);
      setZoom(zoom * Math.exp(-e.deltaY * .002), c.x, c.y);
    };
    range.oninput = () => setZoom(+range.value);

    const close = () => {
      el.hidden = true;
      el.onclick = null;
      el.innerHTML = "";
    };
    const done = blob => { close(); resolve(blob); };
    el.onclick = async e => {
      const b = e.target.closest("[data-r]");
      if (!b) {
        // Bấm ra nền (hoặc phím Esc từ app.js) = huỷ; bỏ qua cú "click" sinh ra ngay sau khi kéo ảnh
        if (e.target === el && Date.now() - movedAt > 300) done(null);
        return;
      }
      if (b.dataset.r !== "1") return done(null);
      b.disabled = true;
      try { done(await cropToJpeg(bmp, -ox / s, -oy / s, V / s)); }
      catch (err) { close(); reject(err); }
    };
  });
}
