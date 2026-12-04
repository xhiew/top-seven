// Đăng nhập qua Supabase Auth (GoTrue) — dùng cho backend "supabase".
// Danh tính: accounts.username trong DB, email là `<username>@EMAIL_DOMAIN`,
// password chính là PIN. Role đọc từ DB, KHÔNG BAO GIỜ tin field client gửi.
import * as sb from "./supabase.js";
import { state, load } from "./db.js";

export const DEFAULT_NEW_PIN = "000000";

// Hàm chỉ có nghĩa ở backend json, giữ để view không phải phân nhánh khi import
export const hashPin = () => "";
export const usesCustomPin = () => false;
export const checkPin = () => false;

const acc = id => state.data.accounts?.[id] || null;
export const hasAccount = id => !!acc(id);
export const usernameOf = id => acc(id)?.username || id;

export function user() {
  const w = sb.getWho();
  if (!w) return null;
  // Phiên đã lưu cho biết ngay là ai, không phải chờ tải xong bảng accounts.
  // Khi đã tải xong thì đối chiếu lại với DB (role luôn lấy từ DB).
  if (state.loaded) {
    const a = acc(w.id);
    if (!a) return w.id === "admin" ? { id: "admin", role: "admin" } : null;
    // a.role chỉ có khi dữ liệu được tải lúc ĐÃ đăng nhập (anon không được cấp cột role).
    // Lúc chưa có thì tạm dùng role của phiên; login() gọi load() lại ngay sau đó để
    // lấy role thật từ DB. Dù có sửa tay localStorage cũng chỉ đổi được giao diện —
    // mọi lệnh ghi vẫn do RLS phía server quyết định.
    return { id: w.id, role: (a.role ?? w.role) === "admin" ? "admin" : "player" };
  }
  return { id: w.id, role: w.role };
}
export const isAdmin = () => user()?.role === "admin";
export const myPid = () => { const u = user(); return u?.role === "player" ? u.id : null; };
export const canEditPlayer = pid => isAdmin() || myPid() === pid;
export const saveSession = () => { /* GoTrue tự giữ phiên */ };

export async function login(id, pin) {
  const a = acc(id);
  const username = a?.username || id;
  try {
    await sb.signIn(username, pin);
  } catch (e) {
    if (e.status === 400) return false;   // sai PIN hoặc không có tài khoản
    throw e;                              // mất mạng / cấu hình sai → để view báo rõ
  }
  sb.setWho({ id, username, role: a?.role === "admin" || id === "admin" ? "admin" : "player" });
  // Tải lại bằng quyền đã đăng nhập: giờ mới đọc được cột accounts.role, nên role
  // trong UI lấy từ DB chứ không phải từ phiên lưu ở máy.
  await load().catch(() => { /* lỗi mạng thì vẫn coi là đăng nhập thành công */ });
  return true;
}

export async function logout() { await sb.signOut(); }

/* ===== Quản lý PIN ===== */
export const defaultPinFor = () => DEFAULT_NEW_PIN;
export const canResetPin = () => true;
export const pinStatus = id => hasAccount(id)
  ? `Đã có tài khoản đăng nhập: <b>${usernameOf(id)}</b>`
  : "Chưa có tài khoản đăng nhập";

// Cầu thủ tự đổi PIN. PIN hiện tại được xác thực ở phía Supabase (đăng nhập lại),
// không tin kiểm tra phía client.
export async function changePin(cur, next) {
  const w = sb.getWho();
  if (!w) throw new Error("Chưa đăng nhập");
  try {
    await sb.signIn(w.username, cur);
  } catch (e) {
    if (e.status === 400) throw new Error("PIN hiện tại không đúng");
    throw e;
  }
  sb.setWho(w);
  await sb.changeMyPin(w.username, next);
  sb.setWho(w);
  return true;
}

// Admin cấp / đặt lại PIN qua Edge Function giữ service_role. Trả về PIN mới.
export async function adminSetPin(id) {
  const pin = DEFAULT_NEW_PIN;
  await sb.adminUsers(hasAccount(id)
    ? { op: "reset", pid: id, pin }
    : { op: "grant", pid: id, username: id, pin });
  // Cập nhật accounts trên máy để UI đổi trạng thái ngay
  (state.data.accounts ??= {})[id] = { username: id, role: "player", pid: id, ...(state.data.accounts?.[id] || {}) };
  return pin;
}

export const myPinHint = () => `PIN ${DEFAULT_NEW_PIN.length} chữ số dùng để đăng nhập`;
