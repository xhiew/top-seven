// Nghiệp vụ: lịch, đăng ký, kết quả, thống kê, MVP, đội hình
import { SCHEDULE, REGISTRATION, FORMATIONS, DEFAULT_FORMATION, PLAYER_POINTS, BACK_LINE, MAX_MATCH_POINTS, HATTRICK, MATCH_POINTS } from "./config.js";
import { TITLES, BADGES } from "./badges.js";
import { state } from "./db.js";
import { dateKey, fromKey, addDays } from "./utils.js";

const D = () => state.data;
export const STAT_KEYS = ["g", "a", "og"];

export const pnameRaw = id => String(D().players[id]?.name || "?");
export const byNameId = (a, b) => pnameRaw(a).localeCompare(pnameRaw(b), "vi");
export const byName = (a, b) => String(a.name).localeCompare(String(b.name), "vi");

/* ===== Lịch ===== */
export const kickoff = k => fromKey(k, SCHEDULE.time);
export const endTime = k => new Date(kickoff(k).getTime() + SCHEDULE.durationMin * 60000);
export const deadline = k => new Date(kickoff(k).getTime() - REGISTRATION.closeHoursBefore * 3600000);
// Mở đăng ký từ 00:00 của ngày cách buổi đá openDaysBefore ngày
export const regOpenAt = k => addDays(fromKey(k), -REGISTRATION.openDaysBefore);
export const evt = k => D().events[k] || {};
export const ensureEvt = (d, k) => (d.events[k] ??= {});

const alignToWeekday = d => addDays(d, (SCHEDULE.weekday - d.getDay() + 7) % 7);
const seasonStart = () => alignToWeekday(fromKey(SCHEDULE.seasonStart));

export function nextDate(now = new Date()) {
  let d = alignToWeekday(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  while (endTime(dateKey(d)) <= now) d = addDays(d, 7);
  if (d < seasonStart()) d = seasonStart();
  return dateKey(d);
}
// Buổi đã huỷ không nằm trong "Sắp tới"/"Đã đá" mà ở danh sách riêng (cancelledDates),
// nên ở đây phải bỏ qua chúng và lấy bù cho đủ n buổi còn hiệu lực.
export const upcomingDates = (n = 4) => {
  const res = [];
  let d = fromKey(nextDate());
  for (let i = 0; res.length < n && i < n + 52; i++, d = addDays(d, 7)) {
    const k = dateKey(d);
    if (!evt(k).cancelled) res.push(k);
  }
  return res;
};
export function pastDates() {
  const next = nextDate(), res = new Set();
  for (let d = seasonStart(); dateKey(d) < next; d = addDays(d, 7)) res.add(dateKey(d));
  for (const k of Object.keys(D().events)) if (k < next) res.add(k);
  return [...res].filter(k => !evt(k).cancelled).sort().reverse();
}
// Buổi đã huỷ, mới nhất trước; chỉ tồn tại khi admin đánh dấu nên đọc thẳng từ events
export const cancelledDates = () => Object.entries(D().events).filter(([, e]) => e.cancelled).map(([k]) => k).sort().reverse();

/* ===== Trạng thái & kết quả ===== */
export const hasScore = e => Number.isFinite(e.us) && Number.isFinite(e.them);
export const result = e => !hasScore(e) ? null : e.us > e.them ? "W" : e.us < e.them ? "L" : "D";
export function status(k, now = new Date()) {
  const e = evt(k);
  if (e.cancelled) return "cancelled";
  if (hasScore(e)) return "done";
  if (now < kickoff(k)) return "upcoming";
  if (now < endTime(k)) return "live";
  return "pending";
}
export const regNotYet = (k, now = new Date()) => now < regOpenAt(k);
export const regOpen = (k, now = new Date()) => !evt(k).cancelled && !regNotYet(k, now) && now < deadline(k);

/* ===== Đăng ký: ai đăng ký trước được chốt trước, vượt giới hạn vào danh sách chờ ===== */
export function regLists(k) {
  const reg = evt(k).reg || {}, players = D().players;
  const valid = Object.entries(reg).filter(([p]) => players[p]);
  const yes = valid.filter(([, v]) => v.s === "yes").sort((a, b) => (a[1].t || 0) - (b[1].t || 0)).map(([id, v]) => ({ id, t: v.t }));
  const max = REGISTRATION.maxPlayers;
  return {
    confirmed: yes.slice(0, max),
    waitlist: yes.slice(max),
    out: valid.filter(([, v]) => v.s === "no").map(([id, v]) => ({ id, t: v.t })),
    none: Object.keys(players).filter(p => !reg[p]).sort(byNameId).map(id => ({ id })),
  };
}
export const regOf = (k, pid) => evt(k).reg?.[pid]?.s || null;
export function regPosition(k, pid) {
  const l = regLists(k);
  let i = l.confirmed.findIndex(x => x.id === pid);
  if (i >= 0) return { list: "confirmed", i };
  i = l.waitlist.findIndex(x => x.id === pid);
  return i >= 0 ? { list: "waitlist", i } : null;
}

/* ===== Điểm cầu thủ & MVP ===== */
// Vị trí được chốt vào từng trận lúc nhập kết quả (x.pos), nên đổi vị trí trong hồ sơ không
// làm đổi điểm trận cũ. Trận chưa có vị trí chốt thì tạm lấy theo hồ sơ.
export const matchPos = (e, pid) => e.pl?.[pid]?.pos || D().players[pid]?.pos || "—";
// Thủ môn của trận, do HLV chọn lúc nhập kết quả (hoặc người có vị trí thủ môn đã ra sân)
export const keepersOf = e => Object.keys(e.pl || {}).filter(id => D().players[id] && matchPos(e, id) === "GK");
const onlyKeeper = e => { const ks = keepersOf(e); return ks.length === 1 ? ks[0] : ""; };
// Gợi ý sẵn trong form: trận đã nhập thì giữ người cũ, chưa nhập thì lấy người bắt gôn trong
// đội hình đã xếp, rồi tới thủ môn duy nhất trong danh sách chốt
export function suggestKeeper(k) {
  const e = evt(k), players = D().players;
  if (Object.keys(e.pl || {}).length) return onlyKeeper(e);
  if (players[e.lu?.s?.[0]]) return e.lu.s[0];
  const gks = regLists(k).confirmed.filter(x => players[x.id].pos === "GK");
  return gks.length === 1 ? gks[0].id : "";
}
// Vị trí chốt cho 1 người khi lưu kết quả với thủ môn là keeper ("" = không chọn, theo hồ sơ).
// Đã chọn thủ môn thì chỉ người đó tính là GK: thủ môn khác đá vị trí khác được tính như thường.
export function lockPos(e, pid, keeper) {
  if (pid === keeper) return "GK";
  const locked = e.pl?.[pid]?.pos, prof = D().players[pid]?.pos || "—";
  if (locked && keeper === onlyKeeper(e)) return locked;   // không đổi thủ môn thì giữ nguyên mọi vị trí đã chốt
  const base = !locked || locked === "GK" || (locked === "—" && prof === "GK") ? prof : locked;
  return keeper && base === "GK" ? "—" : base;
}
const isBack = (e, pid) => BACK_LINE.includes(matchPos(e, pid));
const appPoints = (e, pid) => isBack(e, pid) ? PLAYER_POINTS.appBack : PLAYER_POINTS.app;
const statPoints = x => STAT_KEYS.reduce((s, k) => s + PLAYER_POINTS[k] * (+x?.[k] || 0), 0);
export const cleanSheet = e => hasScore(e) && e.them === 0;
export const keptClean = (e, pid) => !!e.pl?.[pid] && isBack(e, pid) && cleanSheet(e);
const isHattrick = x => (+x?.g || 0) >= HATTRICK;
// Điểm của 1 người trong 1 trận; không ra sân thì 0
export function matchPoints(e, pid) {
  const x = e.pl?.[pid];
  if (!x) return 0;
  return Math.min(MAX_MATCH_POINTS, appPoints(e, pid) + statPoints(x) + (keptClean(e, pid) ? PLAYER_POINTS.cs : 0));
}
// Phần điều chỉnh tay không thuộc trận nào nên không áp trần, không có sạch lưới,
// và mỗi trận cộng tay chỉ tính mức ra sân thường (không phụ thuộc vị trí)
const adjPoints = pid => { const p = D().players[pid] || {}; return (+p.gp || 0) * PLAYER_POINTS.app + statPoints(p); };
// Điểm cao nhất; hoà điểm → nhiều bàn hơn → nhiều kiến tạo hơn; vẫn hoà → đồng MVP
export function mvpOf(e) {
  if (e.cancelled) return [];
  const cands = Object.entries(e.pl || {})
    .filter(([id]) => D().players[id])
    .map(([id, x]) => ({ id, s: matchPoints(e, id), g: +x.g || 0, a: +x.a || 0 }))
    .filter(c => c.s > appPoints(e, c.id));   // chỉ có điểm ra sân thì chưa đủ làm MVP
  if (!cands.length) return [];
  cands.sort((x, y) => y.s - x.s || y.g - x.g || y.a - x.a);
  const top = cands[0];
  return cands.filter(c => c.s === top.s && c.g === top.g && c.a === top.a).map(c => c.id);
}

/* ===== Thống kê ===== */
const activeEvents = () => Object.entries(D().events).filter(([, e]) => !e.cancelled);
const isHeld = e => hasScore(e) || Object.keys(e.pl || {}).length > 0;

// Chuỗi ra sân liên tiếp: cur = chuỗi hiện tại, best = kỷ lục, runs = độ dài mọi chuỗi đã có. Trận huỷ và trận chưa điểm danh
// không tính; nằm danh sách chờ mà không được đá thì giữ nguyên chuỗi, vắng kiểu khác là đứt.
export function streakOf(pid, year = "") {
  const runs = [];
  let cur = 0;
  for (const [k, e] of eventsAsc(year, e => Object.keys(e.pl || {}).length > 0)) {
    if (e.pl[pid]) { if (!cur) runs.push(0); runs[runs.length - 1] = ++cur; }
    else if (!regLists(k).waitlist.some(x => x.id === pid)) cur = 0;
  }
  return { cur, best: Math.max(0, ...runs), runs };
}

// played = số trận ra sân thực tế; gp/g/a/og "Toàn bộ" cộng thêm phần điều chỉnh tay
// before = chỉ tính các trận trước ngày này (mặc định: mọi trận)
export function statsFor(pid, year = "", before = "~") {
  const p = D().players[pid] || {}, o = { gp: 0, g: 0, a: 0, og: 0, mvp: 0, ht: 0, cs: 0, played: 0, pts: 0 };
  for (const [k, e] of activeEvents()) {
    if ((year && !k.startsWith(year)) || k >= before) continue;
    const x = e.pl?.[pid];
    if (x) {
      o.played++;
      for (const s of STAT_KEYS) o[s] += +x[s] || 0;
      if (isHattrick(x)) o.ht++;
      if (keptClean(e, pid)) o.cs++;
      o.pts += matchPoints(e, pid);
    }
    if (mvpOf(e).includes(pid)) o.mvp++;
  }
  o.gp = o.played;
  if (!year) {
    for (const s of ["gp", ...STAT_KEYS]) o[s] += +p[s] || 0;
    o.pts += adjPoints(pid);
  }
  ({ cur: o.streak, best: o.bestStreak, runs: o.runs } = streakOf(pid, year));
  return o;
}
export const heldCount = (year = "", before = "~") => activeEvents().filter(([k, e]) => (!year || k.startsWith(year)) && k < before && isHeld(e)).length;
// Cả đội: tổng số hattrick của mọi cầu thủ và số trận không thủng lưới
export function teamFeats(year = "") {
  const evs = activeEvents().filter(([k]) => !year || k.startsWith(year)).map(([, e]) => e);
  return {
    ht: evs.reduce((n, e) => n + Object.entries(e.pl || {}).filter(([id, x]) => D().players[id] && isHattrick(x)).length, 0),
    cs: evs.filter(cleanSheet).length,
  };
}
export const playerRows = (year = "", before = "~") => Object.entries(D().players).map(([id, p]) => ({ id, ...p, ...statsFor(id, year, before) }));
// Bằng nhau thì xét lần lượt: điểm → MVP → bàn → kiến tạo → số trận → tên
const RANK = ["pts", "mvp", "g", "a", "gp"];
export const byRank = (a, b) => RANK.reduce((d, k) => d || b[k] - a[k], 0) || byName(a, b);
// Người đứng đầu BXH; cả đội bằng điểm nhau (chưa đá trận nào) thì chưa có ai
export const leaderId = rows => rows.some(p => p.pts !== rows[0].pts) ? [...rows].sort(byRank)[0].id : null;
// Người dẫn đầu một chỉ số; bằng nhau thì người hạng cao hơn đứng. rows phải xếp sẵn theo byRank
export const topOf = (rows, stat) => rows.reduce((m, x) => (x[stat] || 0) > (m?.[stat] || 0) ? x : m, null);
export const titlesOf = pid => { const rows = playerRows().sort(byRank); return TITLES.filter(t => topOf(rows, t.stat)?.id === pid); };
// Danh hiệu cộng dồn của 1 người, đúng thứ tự BADGES: n = số lần đã đạt, val = tiến độ tới lần kế
export const badgesOf = s => BADGES.map(b => {
  const all = [s[b.stat] || 0].flat().map(v => Math.max(0, v));   // chuỗi ra sân là mảng, còn lại là 1 số
  const n = all.reduce((t, v) => t + Math.floor(v / b.goal), 0);
  return { ...b, n: b.once ? Math.min(1, n) : n, val: (b.stat === "runs" ? s.streak : all[0]) % b.goal };
});
export const years = () => [...new Set(activeEvents().filter(([, e]) => isHeld(e)).map(([k]) => k.slice(0, 4)))].sort().reverse();

// Thành tích đối đầu; pts/oppPts = điểm của đội mình / đối thủ (thắng 3, hoà 1, thua 0)
export function record(year = "", before = "~") {
  const done = activeEvents().filter(([k, e]) => hasScore(e) && (!year || k.startsWith(year)) && k < before).sort((a, b) => a[0].localeCompare(b[0]));
  const r = { p: done.length, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  for (const [, e] of done) {
    r[{ W: "w", D: "d", L: "l" }[result(e)]]++;
    r.gf += e.us;
    r.ga += e.them;
  }
  r.pts = r.w * MATCH_POINTS.W + r.d * MATCH_POINTS.D + r.l * MATCH_POINTS.L;
  r.oppPts = r.l * MATCH_POINTS.W + r.d * MATCH_POINTS.D + r.w * MATCH_POINTS.L;
  r.form = done.slice(-5).map(([k, e]) => ({ k, res: result(e) }));
  return r;
}

/* ===== Biểu đồ: điểm cộng dồn qua từng trận =====
   Phần tử đầu của mỗi dãy là mốc trước trận đầu tiên, nhờ vậy mới có 1 trận cũng vẽ
   được đường. Điểm cuối luôn khớp cột Điểm trong bảng tương ứng. */
const eventsAsc = (year, test) => activeEvents()
  .filter(([k, e]) => test(e) && (!year || k.startsWith(year))).sort((a, b) => a[0].localeCompare(b[0]));
const cumulate = (start, gains) => gains.reduce((r, v) => [...r, r[r.length - 1] + v], [start]);

/* ===== Trạng thái thứ hạng: so với ngay trước trận gần nhất =====
   Cần ít nhất 2 trận: trước trận đầu tiên ai cũng 0 điểm nên chưa có thứ hạng để so. */
const lastDate = (year, test) => { const evs = eventsAsc(year, test); return evs.length > 1 ? evs.at(-1)[0] : ""; };
export const lastHeld = (year = "") => lastDate(year, isHeld);
export function prevRecord(year = "") {
  const k = lastDate(year, hasScore);
  return k ? record(year, k) : null;
}

export function playerSeries(year = "") {
  const evs = eventsAsc(year, isHeld);
  return {
    dates: evs.map(([k]) => k),
    // "Toàn bộ" xuất phát từ phần điều chỉnh tay (nếu có), giống statsFor()
    values: Object.fromEntries(Object.keys(D().players).map(id =>
      [id, cumulate(year ? 0 : adjPoints(id), evs.map(([, e]) => matchPoints(e, id)))])),
  };
}
export function teamSeries(year = "") {
  const evs = eventsAsc(year, hasScore), flip = { W: "L", D: "D", L: "W" };
  return {
    dates: evs.map(([k]) => k),
    us: cumulate(0, evs.map(([, e]) => MATCH_POINTS[result(e)])),
    them: cumulate(0, evs.map(([, e]) => MATCH_POINTS[flip[result(e)]])),
  };
}

/* ===== Đội hình ===== */
export const formationOf = e => FORMATIONS[e.lu?.f] ? e.lu.f : DEFAULT_FORMATION;

// Toạ độ % trên sân dọc, khung thành nhà ở dưới
export function slots(f) {
  const rows = FORMATIONS[f] || FORMATIONS[DEFAULT_FORMATION];
  // y từng tuyến (DF, MF, FW) bám theo mặt cỏ trong ảnh nền .pitch — cỏ bắt đầu ~32%
  // vì phía trên là khán đài. Các tuyến cách nhau ít nhất 16% để tên người trên không
  // đè lên người dưới ở màn hình điện thoại.
  const ys = [74, 57, 40];
  const out = [{ x: 50, y: 90, role: "GK" }];
  rows.forEach((n, ri) => {
    const y = rows.length === 1 ? 60 : (ys[ri] ?? ys[ys.length - 1]);
    const role = ri === 0 ? "DF" : ri === rows.length - 1 ? "FW" : "MF";
    for (let i = 0; i < n; i++) out.push({ x: (i + 1) / (n + 1) * 100, y, role });
  });
  return out;
}

export function autoLineup(k, f) {
  const ss = slots(f), pool = regLists(k).confirmed.map(x => x.id), res = {}, used = new Set();
  const pos = id => D().players[id]?.pos;
  const fill = test => ss.forEach((s, i) => {
    if (res[i]) return;
    const c = pool.find(id => !used.has(id) && test(id, s));
    if (c) { res[i] = c; used.add(c); }
  });
  fill((id, s) => pos(id) === s.role);                    // đúng vị trí sở trường
  fill((id, s) => s.role !== "GK" && pos(id) !== "GK");   // cầu thủ chưa chọn vị trí vào sân
  fill(() => true);                                       // còn trống thì ai cũng được
  return res;
}

export function splitTeams(pool, n) {
  const teams = Array.from({ length: n }, () => []);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const order = ["GK", "DF", "MF", "FW"], pos = id => D().players[id]?.pos;
  const score = id => statsFor(id).pts;
  // chia đều theo vị trí, người có điểm cao được rải đều giữa các đội
  for (const p of [...order, null]) {
    const grp = shuffle(pool.filter(id => p ? pos(id) === p : !order.includes(pos(id))));
    grp.sort((a, b) => score(b) - score(a));
    for (const id of grp) { teams.sort((x, y) => x.length - y.length); teams[0].push(id); }
  }
  return shuffle(teams);
}
