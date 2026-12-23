// Màu chủ đạo của ảnh đại diện → bộ màu pastel cho banner hồ sơ
const N = 32;             // thu ảnh về N×N rồi mới đếm màu
const cache = new Map();  // url → [nền sáng, nền đậm hơn, chữ] | null (không đọc được ảnh)
const loading = new Map();

function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn, l = (mx + mn) / 2;
  if (!c) return [0, 0, l];
  const h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [h * 60, c / (1 - Math.abs(2 * l - 1)), l];
}
function toRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
}

// Giữ sắc của ảnh, đưa về tông pastel: [nền sáng, nền đậm hơn, màu chữ cùng sắc]
function shades(r, g, b) {
  let [h, s] = toHsl(r, g, b);
  s = s < .1 ? s : Math.min(.75, Math.max(.45, s));   // ảnh xám thì để xám, còn lại đủ màu mà không gắt
  const css = (sat, l) => `rgb(${toRgb(h, sat, l).map(v => Math.round(v * 255)).join(" ")})`;
  return [css(s, .88), css(s, .76), css(s * .8, .2)];
}
export const shadesOfHex = hex => shades(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));

// Gom điểm ảnh theo 12 nhóm sắc + 1 nhóm xám, lấy trung bình của nhóm nặng nhất. Màu càng
// rực càng nặng ký, nên nền trắng/đen không át mất màu thật của ảnh.
export function dominant(px) {
  const bins = Array.from({ length: 13 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]], chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    const grey = chroma < .1, w = grey ? .03 : chroma;
    const bin = bins[grey ? 12 : Math.round(toHsl(r, g, b)[0] / 30) % 12];
    bin[0] += w; bin[1] += r * w; bin[2] += g * w; bin[3] += b * w;
  }
  const top = bins.reduce((a, b) => b[0] > a[0] ? b : a);
  return top[0] ? top.slice(1).map(v => v / top[0]) : null;
}

async function read(url) {
  // Tải bằng CORS, nếu không canvas bị "tainted" và không đọc được điểm ảnh
  const res = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const src = URL.createObjectURL(await res.blob());
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = cv.height = N;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, N, N);
    const c = dominant(ctx.getImageData(0, 0, N, N).data);
    return c && shades(...c);
  } finally { URL.revokeObjectURL(src); }
}

export const cachedShades = url => cache.get(url) || null;
// Lỗi thì trả null: banner giữ màu xanh mặc định, lần mở sau thử lại
export function loadShades(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  if (!loading.has(url)) loading.set(url, read(url).then(v => { cache.set(url, v); return v; }, () => null).finally(() => loading.delete(url)));
  return loading.get(url);
}
