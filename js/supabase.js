// Backend Supabase: PostgREST cho dữ liệu, GoTrue cho đăng nhập.
// Viết tay bằng fetch thuần — KHÔNG dùng @supabase/supabase-js, không CDN, không build step,
// để app giữ nguyên tính chất zero-dependency và service worker cache được mọi thứ.
import { SUPABASE, EMAIL_DOMAIN } from "./config.js";
import { toState, prune } from "./schema.js";
import { unb64 } from "./utils.js";

const BASE = SUPABASE.url.replace(/\/+$/, "");
const KEY = SUPABASE.key;
export const configured = !!(BASE && KEY);

export const state = { data: prune({ players: {}, events: {}, pins: {}, accounts: {} }), loaded: false, sync: "idle", syncError: "" };
const listeners = new Set();
export const subscribe = fn => listeners.add(fn);
export const emit = () => listeners.forEach(fn => fn());

/* ===== Phiên đăng nhập =====
   Trang này là static hosting (GitHub Pages), không có server để set cookie HttpOnly,
   nên refresh token buộc phải nằm trong localStorage — XSS sẽ lấy được nó.
   Giảm thiệt hại: đặt JWT expiry ngắn (900s) trong dashboard + esc() mọi chuỗi người dùng nhập. */
const SKEY = "sbSession";
let session = null;
try { session = JSON.parse(localStorage[SKEY] || "null"); } catch { /* phiên hỏng, coi như chưa đăng nhập */ }

// Ai đang đăng nhập (id cầu thủ / "admin", role, username). Lưu riêng để user() trả lời
// được ngay khi app vừa mở, chưa kịp tải xong bảng accounts.
const WKEY = "sbWho";
let who = null;
try { who = JSON.parse(localStorage[WKEY] || "null"); } catch { /* bỏ qua */ }
export const getWho = () => (signedIn() ? who : null);
export const setWho = w => {
  who = w;
  if (w) localStorage[WKEY] = JSON.stringify(w);
  else localStorage.removeItem(WKEY);
};

const setSession = s => {
  session = s;
  if (s) localStorage[SKEY] = JSON.stringify(s);
  else { localStorage.removeItem(SKEY); setWho(null); }
};
const store = j => setSession({
  access_token: j.access_token,
  refresh_token: j.refresh_token,
  uid: j.user?.id || null,
  exp: Date.now() + (j.expires_in || 900) * 1000,
});

export const signedIn = () => !!session?.access_token;

// `sub` trong access token là nguồn chuẩn: phiên lưu từ bản cũ có thể thiếu uid, mà
// policy Storage so khớp thư mục với auth.uid() nên uid sai/thiếu là 403 ngay.
function uidFromToken() {
  try {
    const seg = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(unb64(seg + "=".repeat((4 - seg.length % 4) % 4))).sub || null;
  } catch { return null; }
}
export const myUid = () => (session?.access_token ? uidFromToken() : null) || session?.uid || null;

/* ===== Transport ===== */
async function gotrue(path, opts = {}) {
  const r = await fetch(`${BASE}/auth/v1/${path}`, {
    ...opts, cache: "no-store",
    headers: { "Content-Type": "application/json", apikey: KEY, ...opts.headers },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error_description || j.msg || j.error || `Lỗi ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

// Làm mới ngay, không quan tâm còn hạn hay không. Trả false nếu refresh token đã chết.
async function refresh() {
  if (!session?.refresh_token) { setSession(null); return false; }
  try {
    store(await gotrue("token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: session.refresh_token }) }));
    return true;
  } catch {
    setSession(null);   // refresh token bị revoke (ví dụ chủ tài khoản vừa đổi PIN)
    return false;
  }
}

// Làm mới access token khi sắp hết hạn. Trả false nếu phiên không còn dùng được.
// Chỉ dựa vào exp lưu ở máy nên KHÔNG phát hiện được phiên bị huỷ ở phía server —
// trường hợp đó do nhánh 401 trong rest() xử lý.
async function fresh() {
  if (!session) return false;
  if (session.exp - Date.now() > 60_000) return true;
  return refresh();
}

async function rest(path, opts = {}, retry = true) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    ...opts, cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      apikey: KEY,
      // Chỉ gắn Authorization khi đã đăng nhập, vì nó phải là JWT của người dùng.
      // Key kiểu mới (sb_publishable_…) KHÔNG phải JWT nên không được đưa vào đây;
      // chưa đăng nhập thì để trống, gateway tự áp quyền anon theo apikey.
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...opts.headers,
    },
  });

  if (!r.ok) {
    const body = await r.text().catch(() => "");
    let code = "";
    try { code = JSON.parse(body)?.code || ""; } catch { /* không phải JSON */ }

    // PostgREST gói CẢ HAI loại lỗi vào 401 khi request là anon, nên phải xem `code`:
    //   PGRST301 = không giải mã được JWT  -> phiên chết, thử phục hồi
    //   42501    = Postgres thiếu quyền    -> KHÔNG được bỏ phiên, nếu không thì
    //              một lỗi grant sẽ đăng xuất người dùng oan.
    if (r.status === 401 && retry && session && code !== "42501") {
      // Phiên bị huỷ ở phía server (admin đặt lại PIN, hết hạn tuyệt đối, xoá
      // auth.sessions, đổi JWT secret...) dù đồng hồ máy tưởng còn hạn. Thử làm mới;
      // không được thì bỏ phiên và đọc bằng quyền anon, vì dữ liệu vốn đọc công khai.
      // Thiếu nhánh này thì app kẹt vĩnh viễn cho tới khi xoá localStorage bằng tay.
      if (await refresh()) return rest(path, opts, false);
      setSession(null);
      return rest(path, opts, false);
    }

    const e = new Error(body);
    e.status = r.status;
    e.code = code;
    throw e;
  }
  return r.status === 204 ? null : r.json().catch(() => null);
}

// accounts KHÔNG được select=*: auth_user_id không cấp cho ai cả, và `role` chỉ cấp cho
// `authenticated`. Xin cột không có quyền thì Postgres trả 42501 "permission denied for
// table accounts" (PostgREST gói thành 401) và làm chết cả lượt load 6 bảng.
// Chưa đăng nhập thì chỉ cần pid+username để dựng danh sách chọn người ở màn đăng nhập.
const cols = table =>
  table === "accounts" ? (signedIn() ? "pid,username,role" : "pid,username")
  // chat_id không cấp cho client (danh tính Telegram của người ta); chỉ cần biết
  // "đã kết nối chưa"
  : table === "telegram_links" ? "pid,linked_at"
  : table === "zalo_links" ? "pid,linked_at"
  : "*";
const sel = table => rest(`${table}?select=${cols(table)}`);
const ins = (table, rows) => rest(table, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
const upsert = (table, rows, on) => rest(`${table}?on_conflict=${on}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
const ensure = (table, rows, on) => rest(`${table}?on_conflict=${on}`, { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(rows) });
const patch = (table, q, body) => rest(`${table}?${q}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(body) });
const del = (table, q) => rest(`${table}?${q}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });

/* ===== Đăng nhập ===== */
export async function signIn(username, pin) {
  store(await gotrue("token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email: `${username}@${EMAIL_DOMAIN}`, password: pin }),
  }));
  return true;
}

export async function signOut() {
  const t = session?.access_token;
  setSession(null);
  if (t) await gotrue("logout", { method: "POST", headers: { Authorization: `Bearer ${t}` } }).catch(() => { /* phiên hết hạn rồi, bỏ qua */ });
}

// Đổi PIN của chính mình. GoTrue revoke toàn bộ refresh token cũ nên các máy khác sẽ bị
// đăng xuất — đúng ý đồ của pinVersion ở backend json. Máy này đăng nhập lại ngay bằng PIN mới.
export async function changeMyPin(username, pin) {
  if (!(await fresh())) throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình");
  await gotrue("user", {
    method: "PUT",
    headers: { Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ password: pin }),
  });
  await signIn(username, pin);
}

// Gọi Edge Function giữ service_role (cấp / đặt lại PIN cho cầu thủ khác).
export async function adminUsers(body) {
  if (!(await fresh())) throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình");
  const r = await fetch(`${BASE}/functions/v1/admin-users`, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  // Ưu tiên thông báo cụ thể của function; chỉ khi không có mới dùng câu chung,
  // và luôn kèm mã lỗi để không bao giờ mơ hồ như trước.
  if (!r.ok) throw new Error(j.error || `Lỗi ${r.status} khi gọi admin-users`);
  return j;
}

/* ===== Bot Telegram & Zalo =====
   Function giữ BOT_TOKEN, và tự tra pid/role trong DB theo uid của token — client
   không gửi pid, không ghi bảng telegram_links / zalo_links.
   Hai bot chỉ khác nhau đúng một chuỗi tên function nên dùng chung callFn(). */
async function callFn(name, body) {
  if (!(await fresh())) throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình");
  const r = await fetch(`${BASE}/functions/v1/${name}`, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  // Ưu tiên thông báo cụ thể của function; chỉ khi không có mới dùng câu chung,
  // và luôn kèm mã lỗi để không bao giờ mơ hồ.
  if (!r.ok) throw new Error(j.error || `Lỗi ${r.status} khi gọi bot ${name}`);
  return j;
}

export const tgToken = () => callFn("telegram", { op: "link" }).then(j => j.token);
export const tgUnlink = () => callFn("telegram", { op: "unlink" });
// kind: "cancelled" | "restored"
export const tgNotify = (date, kind) => callFn("telegram", { op: kind, date });

// Zalo không có deep link mang payload nên op=link trả về MÃ để cầu thủ dán vào chat,
// kèm hạn dùng. Khác tgToken() (trả chuỗi) — đây trả nguyên object { code, exp }.
export const zaloCode = () => callFn("zalo", { op: "link" });
export const zaloUnlink = () => callFn("zalo", { op: "unlink" });
export const zaloNotify = (date, kind) => callFn("zalo", { op: kind, date });

/* ===== Storage (ảnh đại diện) =====
   Đường dẫn avatars/<auth.uid()>/avatar.jpg — thư mục theo uid của GoTrue, KHÔNG theo
   pid: policy trên storage.objects phải là mẫu chuẩn auth.uid()::text của Supabase, gọi
   public.current_pid() trong đó thì storage-api trả 403 "new row violates RLS". Bảng
   avatars đã ánh xạ key -> url nên đường dẫn không cần mang ý nghĩa pid.
   Tên file cố định nên ảnh mới thay ảnh cũ, không để lại rác; đổi lại URL bị CDN cache
   nên phải kèm ?v=<epochMs> khi lưu vào bảng avatars. */
const avPath = () => {
  const uid = myUid();
  if (!uid) throw new Error("Không xác định được tài khoản, đăng nhập lại giúp mình");
  return `avatars/${encodeURIComponent(uid)}/avatar.jpg`;
};

async function storage(path, opts) {
  if (!(await fresh())) throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình");
  const r = await fetch(`${BASE}/storage/v1/object/${path}`, {
    ...opts, cache: "no-store",
    headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}`, ...opts.headers },
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    // ĐỪNG tin r.status: storage-api trả HTTP 400 cho cả 403/404/409, mã thật nằm
    // trong body ở `statusCode`. Bắt nhầm ở đây là nhánh "đã tồn tại" không bao giờ chạy.
    const e = new Error(`${j.message || j.error || `Lỗi ${r.status}`} (${path})`);
    e.status = Number(j.statusCode) || r.status;
    e.code = j.code || "";
    throw e;
  }
  return r;
}

// Trả về URL công khai để lưu vào bảng avatars.
// KHÔNG dùng header x-upsert: nó bắt storage-api chạy INSERT ... ON CONFLICT DO UPDATE,
// và dưới RLS câu lệnh đó đòi thêm quyền SELECT trên storage.objects — bộ policy của
// app chỉ có INSERT/UPDATE/DELETE nên Postgres từ chối với đúng thông điệp khó hiểu
// "new row violates row-level security policy". Thay ảnh = xoá rồi ghi, chỉ cần 2
// quyền đã có. Chỉ xoá khi đã biết chắc là trùng (409) để lỡ ghi hỏng thì ảnh cũ còn.
export async function uploadAvatar(blob) {
  const put = () => storage(avPath(), { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
  try {
    await put();
  } catch (e) {
    if (e.status !== 409) throw e;
    await deleteAvatar();
    await put();
  }
  return `${BASE}/storage/v1/object/public/${avPath()}?v=${Date.now()}`;
}

export async function deleteAvatar() {
  // 404 = chưa từng có file (ví dụ dòng avatars còn sót): coi như đã xoá xong
  await storage(avPath(), { method: "DELETE" }).catch(e => { if (e.status !== 404) throw e; });
}

/* ===== Đọc dữ liệu ===== */
const TABLES = ["players", "events", "registrations", "event_players", "lineups", "accounts", "avatars"];
// telegram_links / zalo_links KHÔNG cấp quyền cho anon (xem supabase/05_telegram.sql,
// supabase/07_zalo.sql). Xin bảng không có quyền thì Postgres trả 42501, PostgREST gói
// thành HTTP 401 và làm chết CẢ lượt load -> màn đăng nhập trắng. Vì vậy chỉ nạp khi
// đã đăng nhập.
const OPTIONAL = new Set(["telegram_links", "zalo_links"]);
const tables = () => (signedIn() ? [...TABLES, ...OPTIONAL] : TABLES);

export async function load() {
  if (configured) {
    await fresh();
    try {
      const tb = tables();
      // 2 bảng trong OPTIONAL là KHÔNG bắt buộc: chúng chỉ quyết định chip "Đã kết nối".
      // Nên lỗi đọc chúng (token chưa hết hạn nhưng phiên đã bị thu hồi -> 42501, hoặc
      // chưa chạy 05_telegram.sql / 07_zalo.sql) không được làm đổ cả lượt load. Các
      // bảng còn lại thì ngược lại: thiếu chúng là app sai dữ liệu, phải để lỗi nổi lên
      // và báo chip lỗi.
      // Nuốt lỗi nhưng PHẢI để lại dấu vết: không log thì chip "Đã kết nối" tự rơi về
      // "Chưa kết nối" và không ai biết vì sao (trông y như chưa liên kết bao giờ).
      const rows = await Promise.all(tb.map(n => OPTIONAL.has(n)
        ? sel(n).catch(e => { console.warn(`Không đọc được ${n}, bỏ qua chip tương ứng:`, e.code || e.status || e.message); return []; })
        : sel(n)));
      state.data = toState(Object.fromEntries(tb.map((n, i) => [n, rows[i] || []])));
      queue.forEach(q => q.patch(state.data));   // giữ lại các thay đổi chưa kịp gửi
      state.loaded = true;
      emit();
      return;
    } catch (e) {
      // Phải báo ồn ào: rơi về data.json mà im lặng thì dữ liệu trông vẫn "đúng"
      // (vì seed từ chính file đó) nhưng thực ra app đang KHÔNG nói chuyện với Supabase.
      state.sync = "error";
      state.syncError = e.status ? `Không đọc được dữ liệu từ Supabase (lỗi ${e.status})` : "Mất kết nối tới Supabase";
    }
  } else {
    state.sync = "error";
    state.syncError = "Chưa cấu hình SUPABASE trong js/config.js";
  }
  // Chưa cấu hình hoặc lỗi → đọc data.json, CHỈ XEM, không ghi được
  try {
    const d = await (await fetch(`data.json?t=${Date.now()}`, { cache: "no-store" })).json();
    d.players ??= {}; d.events ??= {}; d.pins ??= {}; d.accounts ??= {}; d.avatars ??= {}; d.telegram ??= {}; d.zalo ??= {};
    delete d.rk;
    state.data = prune(d);
  } catch { /* giữ dữ liệu đang có */ }
  state.loaded = true;
  emit();
}

/* ===== Ghi dữ liệu =====
   Mỗi thay đổi gồm: patch áp ngay lên state.data (UI phản hồi tức thì) + các op sửa đúng dòng
   trên Supabase. Ghi theo dòng nên hai người ghi cùng lúc không đè nhau — không cần replay. */
let queue = [], timer = 0, flushing = false;
export const pendingCount = () => queue.length + (flushing ? 1 : 0);

export function enqueue(patchFn, ops) {
  if (!signedIn()) return false;
  patchFn(state.data);
  prune(state.data);
  if (ops?.length) {
    queue.push({ patch: patchFn, ops });
    state.sync = "pending";
    clearTimeout(timer);
    timer = setTimeout(flush, 700);
  }
  emit();
  return true;
}

const RUN = {
  // ensureEvent dùng ignore-duplicates = ON CONFLICT DO NOTHING, đúng nghĩa ensureEvt():
  // buổi đá không được tạo trước, dòng events chỉ xuất hiện khi có người đăng ký / nhập dữ liệu.
  ensureEvent: o => ensure("events", [{ date: o.date }], "date"),
  setEvent: o => patch("events", `date=eq.${o.date}`, o.fields),
  setRegistration: o => upsert("registrations", [{ date: o.date, pid: o.pid, status: o.status, t: o.t }], "date,pid"),
  delRegistration: o => del("registrations", `date=eq.${o.date}&pid=eq.${o.pid}`),
  setEventPlayers: async o => {
    // Chưa chạy 08_event_player_pos.sql thì chưa có cột pos: phải biết TRƯỚC khi xoá, nếu
    // không insert lỗi sẽ làm mất danh sách ra sân của trận.
    const hasPos = await rest("event_players?select=pos&limit=1").then(() => true, e => { if (e.code === "42703") return false; throw e; });
    const rows = hasPos ? o.rows : o.rows.map(({ pos, ...r }) => r);
    await del("event_players", `date=eq.${o.date}`);
    if (rows.length) await ins("event_players", rows);
  },
  setSlot: o => upsert("lineups", [{ date: o.date, slot: o.slot, pid: o.pid }], "date,slot"),
  delSlot: o => del("lineups", `date=eq.${o.date}&slot=eq.${o.slot}`),
  setLineup: async o => {
    await del("lineups", `date=eq.${o.date}`);
    if (o.rows.length) await ins("lineups", o.rows);
  },
  delLineup: o => del("lineups", `date=eq.${o.date}`),
  // Dòng đã tồn tại thì PATCH, không upsert: upsert là INSERT ... ON CONFLICT nên Postgres
  // vẫn đòi quyền INSERT (chỉ admin có), cầu thủ tự sửa hồ sơ mình sẽ bị 403.
  setAvatar: o => upsert("avatars", [{ key: o.key, url: o.url, updated_at: new Date().toISOString() }], "key"),
  delAvatar: o => del("avatars", `key=eq.${o.key}`),
  patchPlayer: o => patch("players", `pid=eq.${o.pid}`, o.fields),
  upsertPlayer: o => upsert("players", [o.row], "pid"),
  delPlayer: o => del("players", `pid=eq.${o.pid}`),
};

export async function flush() {
  clearTimeout(timer);
  if (flushing || !queue.length) return;
  flushing = true;
  state.sync = "saving";
  emit();
  const batch = queue.splice(0);
  try {
    if (!(await fresh())) { const e = new Error("Phiên hết hạn"); e.status = 401; throw e; }
    // Chạy tuần tự: thứ tự op có ý nghĩa (ví dụ đổi chỗ đội hình phải giải phóng
    // slot cũ trước khi chiếm slot mới)
    for (const item of batch) for (const op of item.ops) await RUN[op.op](op);
    state.sync = "saved";
    // Hội tụ về bản của server: t do trigger reg_guard đặt lại, và prune() khớp hình dạng
    await load();
  } catch (e) {
    // RLS / thiếu quyền từ chối — thử lại bao nhiêu lần cũng vẫn bị từ chối, nên bỏ op
    // và tải lại để hoàn tác phần đã áp lạc quan trên máy.
    // Nhận cả `42501` của Postgres, không chỉ 403: PostgREST trả 42501 kèm 401 khi
    // request là anon, nên nếu chỉ xem status thì op sẽ bị thử lại mãi.
    const denied = e.status === 403 || e.code === "42501";
    if (denied) { state.syncError = "Bạn không có quyền thực hiện thay đổi này"; await load().catch(() => {}); }
    else queue.unshift(...batch);
    state.sync = "error";
    if (!denied) {
      state.syncError = e.status === 401 ? "Phiên đăng nhập đã hết hạn"
        : e.status === 429 ? "Thao tác quá nhanh, thử lại sau ít phút"
        : e.status ? `Lỗi ${e.status}` : "Mất kết nối";
    }
  }
  flushing = false;
  emit();
  if (queue.length && state.sync !== "error") timer = setTimeout(flush, 300);
}
