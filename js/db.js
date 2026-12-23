// API dữ liệu DUY NHẤT mà app dùng. Chọn backend theo BACKEND trong config.js,
// re-export state/subscribe/load/..., và cung cấp các hàm CRUD có tên.
//
// Mỗi mutation định nghĩa MỘT LẦN gồm 2 phần:
//   - patch fn: áp ngay trên state.data để UI phản hồi tức thì;
//   - ops:      mô tả thay đổi theo TỪNG DÒNG để Supabase sửa đúng dòng đó.
// Backend json chỉ dùng patch fn (nó ghi lại cả file data.json).
//
// THÊM THAO TÁC GHI MỚI = THÊM 1 HÀM Ở ĐÂY, không gọi mutate()/enqueue() trực tiếp từ view.
import { BACKEND } from "./config.js";
import * as sb from "./supabase.js";
import * as json from "./store.js";

export const isSupabase = BACKEND === "supabase";
const be = isSupabase ? sb : json;

/* ===== Phần dùng chung ===== */
export const state = be.state;
export const subscribe = be.subscribe;
export const emit = be.emit;
export const load = () => be.load();
export const flush = () => be.flush();
export const pendingCount = () => be.pendingCount();

// Chỉ có ở backend json; backend supabase export shim để view không phải phân nhánh
export const isLocal = isSupabase ? false : json.isLocal;
export const REPO = isSupabase ? "" : json.REPO;
export const hasToken = isSupabase ? sb.signedIn : json.hasToken;
export const saveToken = isSupabase
  ? async () => { throw new Error("Backend supabase không dùng token GitHub"); }
  : json.saveToken;

// Buổi đá không được tạo trước: events[k] chỉ xuất hiện khi có người đăng ký / nhập dữ liệu.
// Định nghĩa tại chỗ (không import domain.js) để tránh phụ thuộc vòng.
const ensureEvt = (d, k) => (d.events[k] ??= {});
const ensureLu = (d, k) => { const e = ensureEvt(d, k); e.lu ??= {}; e.lu.s ??= {}; return e.lu; };

// Trả về boolean đồng bộ, giữ đúng hợp đồng cũ của mutate() nên write() trong ui.js không đổi.
const run = (msg, patch, ops) => isSupabase ? sb.enqueue(patch, ops) : json.mutate(patch, msg);

/* ===== Đăng ký đi đá ===== */
// Không cần op ensureEvent: trigger t_ensure_event trên registrations tự tạo dòng events,
// nhờ vậy cầu thủ không cần quyền INSERT vào bảng events.
export const setRegistration = (k, pid, v, t, msg) => run(msg,
  d => { (ensureEvt(d, k).reg ??= {})[pid] = { s: v, t }; },
  [{ op: "setRegistration", date: k, pid, status: v, t }]);

// Admin sửa đăng ký của người khác; v === "none" là bỏ khỏi danh sách
export const setRegistrationAdmin = (k, pid, v, t, msg) => run(msg,
  d => {
    const reg = (ensureEvt(d, k).reg ??= {});
    if (v === "none") delete reg[pid];
    else reg[pid] = { s: v, t };
  },
  v === "none"
    ? [{ op: "delRegistration", date: k, pid }]
    : [{ op: "setRegistration", date: k, pid, status: v, t }]);

/* ===== Buổi đá ===== */
export const setCancelled = (k, on, msg) => run(msg,
  d => { const e = ensureEvt(d, k); if (on) e.cancelled = true; else delete e.cancelled; },
  [{ op: "ensureEvent", date: k }, { op: "setEvent", date: k, fields: { cancelled: on ? true : null } }]);

// us === "" nghĩa là chưa đá → phải ghi NULL, KHÔNG được 0 (domain.hasScore dùng Number.isFinite)
export const setEventResult = (k, us, them, note, pl, msg) => run(msg,
  d => {
    const e = ensureEvt(d, k);
    if (us === null) { delete e.us; delete e.them; } else { e.us = us; e.them = them; }
    e.pl = pl;
    if (note) e.note = note; else delete e.note;
  },
  [
    { op: "ensureEvent", date: k },
    { op: "setEvent", date: k, fields: { us: us === null ? null : us, them: us === null ? null : them, note: note || null } },
    { op: "setEventPlayers", date: k, rows: Object.entries(pl).map(([pid, v]) => ({ date: k, pid, g: v.g, a: v.a, og: v.og, pos: v.pos || null })) },
  ]);

/* ===== Đội hình ===== */
export const setFormation = (k, f, msg) => run(msg,
  d => { ensureLu(d, k).f = f; },
  [{ op: "ensureEvent", date: k }, { op: "setEvent", date: k, fields: { formation: f } }]);

// Xếp 1 slot, có logic đổi chỗ nếu cầu thủ đang đứng ở slot khác
export function assignSlot(k, i, pid, msg) {
  const cur = state.data.events[k]?.lu?.s || {};
  const prev = cur[i];
  const j = Object.keys(cur).find(x => cur[x] === pid);
  const ops = [{ op: "ensureEvent", date: k }];
  if (!pid) {
    ops.push({ op: "delSlot", date: k, slot: +i });
  } else {
    if (j !== undefined && j !== String(i)) {
      ops.push(prev ? { op: "setSlot", date: k, slot: +j, pid: prev } : { op: "delSlot", date: k, slot: +j });
    }
    ops.push({ op: "setSlot", date: k, slot: +i, pid });
  }
  return run(msg, d => {
    const lu = ensureLu(d, k), p = lu.s[i];
    if (!pid) { delete lu.s[i]; return; }
    const x = Object.keys(lu.s).find(y => lu.s[y] === pid);
    if (x !== undefined && x !== String(i)) { if (p) lu.s[x] = p; else delete lu.s[x]; }
    lu.s[i] = pid;
  }, ops);
}

export const setLineup = (k, s, msg) => run(msg,
  d => { ensureLu(d, k).s = s; },
  [{ op: "ensureEvent", date: k }, { op: "setLineup", date: k, rows: Object.entries(s).map(([slot, pid]) => ({ date: k, slot: +slot, pid })) }]);

export const clearLineup = (k, msg) => run(msg,
  d => { ensureLu(d, k).s = {}; },
  [{ op: "delLineup", date: k }]);

/* ===== Cầu thủ ===== */
export function upsertPlayer(pid, fields, adj, msg) {
  const exists = !!state.data.players[pid];
  const merged = { gp: 0, g: 0, a: 0, og: 0, y: 0, r: 0, ...(state.data.players[pid] || {}), ...fields, ...adj };
  const row = {
    pid, name: merged.name, no: String(merged.no ?? ""), pos: merged.pos || "—",
    gp: +merged.gp || 0, g: +merged.g || 0, a: +merged.a || 0, og: +merged.og || 0, y: +merged.y || 0, r: +merged.r || 0,
  };
  // Dòng đã có → PATCH (cầu thủ tự sửa hồ sơ mình chỉ có quyền UPDATE, không có INSERT)
  const ops = exists
    ? [{ op: "patchPlayer", pid, fields: { name: row.name, no: row.no, pos: row.pos, ...adj } }]
    : [{ op: "upsertPlayer", row }];
  return run(msg, d => { Object.assign(d.players[pid] ??= { gp: 0, g: 0, a: 0, og: 0 }, fields, adj); }, ops);
}

// FK on delete cascade dọn luôn registrations / event_players / lineups của cầu thủ này
export const deletePlayer = (pid, msg) => run(msg,
  d => { delete d.players[pid]; },
  [{ op: "delPlayer", pid }]);

/* ===== Ảnh đại diện =====
   File nằm trong Supabase Storage, bảng avatars chỉ giữ URL. key = pid cầu thủ,
   riêng admin là 'admin' (accounts.pid của admin là NULL). Mỗi người chỉ sửa được
   ảnh của chính mình — RLS trong supabase/04_avatars.sql chặn phần còn lại. */
export const setAvatar = (key, url, msg) => run(msg,
  d => { (d.avatars ??= {})[key] = url; },
  [{ op: "setAvatar", key, url }]);

export const clearAvatar = (key, msg) => run(msg,
  d => { delete (d.avatars ??= {})[key]; },
  [{ op: "delAvatar", key }]);

// Upload/xoá file là thao tác CHỜ MẠNG, không xếp vào hàng đợi op: phải có URL thật
// rồi mới gọi setAvatar() được. View await 2 hàm này trước.
// File nằm ở avatars/<auth.uid()>/avatar.jpg nên 2 hàm này không cần key.
export const uploadAvatarFile = isSupabase ? sb.uploadAvatar
  : async () => { throw new Error("Backend json không lưu được ảnh"); };
export const deleteAvatarFile = isSupabase ? sb.deleteAvatar : async () => {};

/* ===== Bot Telegram =====
   Token liên kết và lệnh gửi thông báo đều do Edge Function `telegram` làm (nó giữ
   BOT_TOKEN). Giống uploadAvatarFile: CHỜ MẠNG thật, không xếp vào hàng đợi op —
   phải có token rồi mới mở được link Telegram. */
export const tgToken = isSupabase ? sb.tgToken
  : async () => { throw new Error("Backend json không có bot Telegram"); };
export const tgUnlink = isSupabase ? sb.tgUnlink : async () => {};
export const tgNotify = isSupabase ? sb.tgNotify : async () => {};

/* ===== Bot Zalo =====
   Giống bot Telegram: Edge Function `zalo` giữ BOT_TOKEN và làm mọi việc. CHỜ MẠNG
   thật, không xếp vào hàng đợi op — phải có mã rồi mới hiện được sheet cho cầu thủ dán. */
export const zaloCode = isSupabase ? sb.zaloCode
  : async () => { throw new Error("Backend json không có bot Zalo"); };
export const zaloUnlink = isSupabase ? sb.zaloUnlink : async () => {};
export const zaloNotify = isSupabase ? sb.zaloNotify : async () => {};

/* ===== PIN =====
   Backend supabase: credential do Supabase Auth giữ, không có bảng pins.
   Backend json: hash FNV trong data.json.pins như cũ. */
export const setPin = (pid, hash, msg) => run(msg,
  d => { d.pins ??= {}; if (hash === null) delete d.pins[pid]; else d.pins[pid] = hash; },
  []);

// Backend đã cấu hình xong chưa (backend json luôn coi là xong)
export const configured = isSupabase ? sb.configured : true;
// Chạy local nhưng ghi thật vào Supabase → header cần cảnh báo để không nhầm
export const localWritesLive = isSupabase && ["localhost", "127.0.0.1"].includes(location.hostname);
