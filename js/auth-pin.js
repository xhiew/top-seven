// Đăng nhập bằng PIN lưu trong data.json — logic cũ, dùng cho backend "json".
// Phiên lưu ở localStorage.session kèm v = version PIN, nên đổi/reset PIN sẽ tự
// đăng xuất máy khác. PIN tuỳ chỉnh lưu dạng hash FNV trong data.json.pins.
import { ACCOUNTS } from "./config.js";
import { state, setPin } from "./db.js";

export const DEFAULT_NEW_PIN = "0000";   // PIN khi admin cấp lại cho cầu thủ không có trong config

// Không lưu PIN dạng chữ thường trong data.json (chỉ để không nhìn thấy ngay, không phải bảo mật)
export function hashPin(id, pin) {
  let h = 0x811c9dc5;
  for (const c of `${id}:${pin}:top-seven`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

const customPin = id => state.data.pins?.[id] || null;
// Phiên bản PIN hiện tại: đổi/reset PIN sẽ làm các máy khác đang đăng nhập bằng PIN cũ bị đăng xuất
const pinVersion = id => customPin(id) || "default";

export function hasAccount(id) {
  if (!state.data.players[id]) return false;
  return ACCOUNTS[id]?.role === "player" || !!customPin(id);
}
export const usesCustomPin = id => !!customPin(id);

export function checkPin(id, pin) {
  if (id === "admin") return ACCOUNTS.admin.pin === pin;
  if (!hasAccount(id)) return false;
  const c = customPin(id);
  return c ? c === hashPin(id, pin) : ACCOUNTS[id]?.pin === pin;
}

export function user() {
  try {
    const s = JSON.parse(localStorage.session || "null");
    if (!s) return null;
    if (s.id === "admin") return { id: "admin", role: "admin" };
    // chưa tải xong dữ liệu thì tạm tin phiên đăng nhập đã lưu
    if (state.loaded && (!hasAccount(s.id) || (s.v ?? "default") !== pinVersion(s.id))) return null;
    return ACCOUNTS[s.id] || state.data.players[s.id] ? { id: s.id, role: "player" } : null;
  } catch { return null; }
}
export const isAdmin = () => user()?.role === "admin";
export const myPid = () => { const u = user(); return u?.role === "player" ? u.id : null; };
export const canEditPlayer = pid => isAdmin() || myPid() === pid;

export const saveSession = id => { localStorage.session = JSON.stringify({ id, v: id === "admin" ? "" : pinVersion(id) }); };

export async function login(id, pin) {
  if (!checkPin(id, pin)) return false;
  saveSession(id);
  return true;
}
export async function logout() { localStorage.removeItem("session"); }

/* ===== Quản lý PIN ===== */
export const defaultPinFor = id => (ACCOUNTS[id]?.role === "player" ? ACCOUNTS[id].pin : DEFAULT_NEW_PIN);
export const canResetPin = id => !hasAccount(id) || usesCustomPin(id);
export const pinStatus = id => !hasAccount(id) ? "Chưa có tài khoản đăng nhập"
  : usesCustomPin(id) ? "Cầu thủ đã tự đổi PIN"
  : `Đang dùng PIN mặc định: <b>${defaultPinFor(id)}</b>`;

// Cầu thủ tự đổi PIN. Trả về true, hoặc throw Error với thông báo tiếng Việt.
export async function changePin(cur, next) {
  const id = myPid();
  if (!id) throw new Error("Chưa đăng nhập");
  if (!checkPin(id, cur)) throw new Error("PIN hiện tại không đúng");
  const h = hashPin(id, next), prev = localStorage.session;
  localStorage.session = JSON.stringify({ id, v: h });   // giữ máy này đăng nhập với PIN mới
  if (!setPin(id, h, `${state.data.players[id]?.name} đổi PIN`)) {
    localStorage.session = prev;
    throw new Error("Chưa lưu được PIN, kiểm tra cài đặt đồng bộ");
  }
  return true;
}

// Admin đặt lại / cấp PIN. Trả về PIN mới.
export async function adminSetPin(id) {
  const def = defaultPinFor(id);
  const hash = ACCOUNTS[id]?.role === "player" ? null : hashPin(id, def);
  if (!setPin(id, hash, `HLV Trưởng đặt lại PIN cho ${state.data.players[id]?.name}`)) {
    throw new Error("Chưa lưu được PIN, kiểm tra cài đặt đồng bộ");
  }
  return def;
}

// Dòng mô tả dưới nút "Đổi mã PIN" trong hồ sơ của chính mình
export const myPinHint = id => (usesCustomPin(id) ? "Bạn đã đặt PIN riêng" : "Đang dùng PIN mặc định");
