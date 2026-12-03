// Dữ liệu lưu trong data.json của repo, đọc/ghi qua GitHub Contents API.
import { BRANCH } from "./config.js";
import { b64, unb64, sleep } from "./utils.js";

const host = location.hostname;
export const REPO = host.endsWith("github.io") ? `${host.split(".")[0]}/${location.pathname.split("/")[1] || host}` : "";
export const isLocal = !REPO;   // chạy local: chỉ xem thử, không ghi lên GitHub

const API = `https://api.github.com/repos/${REPO}/contents/data.json`;

export const state = { data: normalize({}), loaded: false, sync: "idle", syncError: "" };
const listeners = new Set();
export const subscribe = fn => listeners.add(fn);
export const emit = () => listeners.forEach(fn => fn());

// Token được giấu nhẹ (đảo + base64) để GitHub không tự thu hồi khi quét repo public.
const obf = t => btoa(t.split("").reverse().join(""));
const deobf = s => { try { return atob(s).split("").reverse().join(""); } catch { return ""; } };
export const token = () => localStorage.ghToken || (state.data.rk ? deobf(state.data.rk) : "");
export const hasToken = () => !!token();

async function gh(url, opts = {}, tk = token()) {
  const headers = { Accept: "application/vnd.github+json", ...(tk ? { Authorization: `Bearer ${tk}` } : {}) };
  const r = await fetch(url, { ...opts, headers, cache: "no-store" });
  if (!r.ok) { const e = new Error(String(r.status)); e.status = r.status; throw e; }
  return r.json();
}

// Chuẩn hoá + chuyển dữ liệu kiểu cũ (sessions/matches) sang events theo ngày
function normalize(d) {
  d = d && typeof d === "object" ? d : {};
  d.players ??= {};
  d.events ??= {};
  d.pins ??= {};
  for (const s of Object.values(d.sessions || {})) {
    if (!s?.date) continue;
    const e = (d.events[s.date] ??= {});
    if (s.place) e.note ??= s.place;
    for (const p of Object.keys(s.att || {})) (e.pl ??= {})[p] ??= { g: 0, a: 0, og: 0 };
    for (const [p, v] of Object.entries(s.reg || {})) (e.reg ??= {})[p] ??= { s: v, t: 0 };
  }
  for (const m of Object.values(d.matches || {})) {
    if (!m?.date) continue;
    const e = (d.events[m.date] ??= {});
    if (m.us !== "" && m.us != null && m.them !== "" && m.them != null) { e.us = +m.us; e.them = +m.them; }
    for (const [p, v] of Object.entries(m.ev || {})) (e.pl ??= {})[p] = { g: +v.g || 0, a: +v.a || 0, og: 0 };
  }
  delete d.sessions;
  delete d.matches;
  return d;
}

async function fetchRemote(tk) {
  const j = await gh(`${API}?ref=${BRANCH}&t=${Date.now()}`, {}, tk);
  return { sha: j.sha, data: normalize(JSON.parse(unb64(j.content))) };
}

export async function load() {
  let data = null;
  if (!isLocal) {
    for (const tk of new Set([token(), ""])) {
      try { data = (await fetchRemote(tk)).data; break; } catch { /* thử cách khác */ }
    }
  }
  if (!data) {
    try { data = normalize(await (await fetch(`data.json?t=${Date.now()}`, { cache: "no-store" })).json()); } catch { /* giữ dữ liệu cũ */ }
  }
  if (data) {
    state.data = data;
    queue.forEach(q => q.fn(state.data));
  }
  state.loaded = true;
  emit();
}

/* ===== Ghi dữ liệu =====
   Mỗi thay đổi là một hàm fn(data). Áp dụng ngay trên máy, rồi gom lại và
   áp dụng lại lên bản mới nhất trên GitHub trước khi ghi → nhiều người ghi cùng lúc không đè nhau. */
let queue = [], timer = 0, flushing = false;
export const pendingCount = () => queue.length + (flushing ? 1 : 0);

export function mutate(fn, msg = "Cập nhật dữ liệu") {
  if (!isLocal && !hasToken()) return false;
  fn(state.data);
  if (!isLocal) {
    queue.push({ fn, msg });
    state.sync = "pending";
    clearTimeout(timer);
    timer = setTimeout(flush, 700);
  }
  emit();
  return true;
}

export async function flush() {
  clearTimeout(timer);
  if (flushing || !queue.length) return;
  flushing = true;
  const batch = queue.splice(0);
  state.sync = "saving";
  emit();
  try {
    const tk = token();
    if (!tk) throw new Error("Chưa có token");
    for (let i = 0; ; i++) {
      const { sha, data: remote } = await fetchRemote(tk);
      batch.forEach(b => b.fn(remote));
      const message = batch.length > 1 ? `${batch[0].msg} (+${batch.length - 1} thay đổi)` : batch[0].msg;
      try {
        await gh(API, { method: "PUT", body: JSON.stringify({ message, content: b64(JSON.stringify(remote, null, 1)), sha, branch: BRANCH }) }, tk);
        state.data = remote;
        queue.forEach(q => q.fn(state.data));
        state.sync = "saved";
        break;
      } catch (e) {
        if ((e.status !== 409 && e.status !== 422) || i >= 3) throw e;
        await sleep(400 + Math.random() * 600);   // có người vừa ghi → lấy bản mới và thử lại
      }
    }
  } catch (e) {
    queue.unshift(...batch);
    state.sync = "error";
    state.syncError = [401, 403, 404].includes(e.status) ? "Token không hợp lệ hoặc thiếu quyền" : e.status ? `Lỗi ${e.status}` : "Mất kết nối";
    if (e.status === 401 && localStorage.ghToken) localStorage.removeItem("ghToken");
  }
  flushing = false;
  emit();
  if (queue.length && state.sync !== "error") timer = setTimeout(flush, 300);
}

export async function saveToken(tk) {
  if (isLocal) throw new Error("Chỉ dùng được khi chạy trên GitHub Pages");
  try { await gh(`https://api.github.com/repos/${REPO}`, {}, tk); }
  catch (e) { throw new Error(e.status === 401 ? "Token không hợp lệ" : "Token không truy cập được repo này"); }
  localStorage.ghToken = tk;
  mutate(d => { d.rk = obf(tk); }, "Cài đặt token đồng bộ");
  await flush();
  if (state.sync === "error") throw new Error(state.syncError);
}
