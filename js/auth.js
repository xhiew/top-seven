import { ACCOUNTS } from "./config.js";

export function user() {
  try {
    const s = JSON.parse(localStorage.session || "null"), acc = s && ACCOUNTS[s.id];
    return acc ? { id: s.id, role: acc.role } : null;
  } catch { return null; }
}
export const isAdmin = () => user()?.role === "admin";
export const myPid = () => { const u = user(); return u?.role === "player" ? u.id : null; };
export const hasAccount = id => ACCOUNTS[id]?.role === "player";
export const canEditPlayer = pid => isAdmin() || myPid() === pid;

export function login(id, pin) {
  if (!ACCOUNTS[id] || ACCOUNTS[id].pin !== pin) return false;
  localStorage.session = JSON.stringify({ id });
  return true;
}
export const logout = () => localStorage.removeItem("session");
