import { SCHEDULE, TEAM, POSITIONS, REGISTRATION, PLAYER_POINTS as PP, WIN_BY, FULL_MONTH, MAX_MATCH_POINTS } from "../config.js";
import { user } from "../auth.js";
import { state, isSupabase, setAvatar, clearAvatar, uploadAvatarFile, deleteAvatarFile } from "../db.js";
import { icon, avatar, adminAvatar, avatarUrl, pname, refreshSheet, toast, bus, write, confirmDialog } from "../ui.js";
import { $, esc, fmtShort, fmtClock, dateKey, loadAvatarImage, AVATAR_TYPES, dec } from "../utils.js";
import { cropAvatar } from "../cropper.js";
import { potmMedals, potyMedals, evt, status, result, regOpen, regNotYet, regPosition, streakOf, regOf, deadline, regOpenAt } from "../domain.js";

// Mỗi chỉ số một icon + màu, dùng chung cho mọi màn hình
export const STATS = {
  gp: { ic: "pitch", label: "Trận đấu" },
  g: { ic: "ball", label: "Bàn thắng" },
  a: { ic: "boot", label: "Kiến tạo" },
  mvp: { ic: "star", label: "MVP" },
  og: { ic: "ball", label: "Phản lưới" },
  ht: { ic: "hat", label: "Hattrick" },
  cs: { ic: "shield", label: "Sạch lưới" },
};
export const statTile = (k, ic, label, val, off) => `<div class="tile st-${k} ${off ? "zero" : ""}"><span class="st-ic">${icon(ic, 22)}</span><b>${val}</b><span>${label}</span></div>`;

/* Huy chương lục giác, dùng chung cho hồ sơ và trang Danh hiệu. b = 1 mục TITLES/BADGES kèm n (số lần đạt),
   lead (đang dẫn đầu đội), locked (chưa đạt). Viền lên đời theo số lần: đồng → bạc → vàng. */
export const RIM = { silver: 3, gold: 5 };
const metal = b => b.lead || b.num || b.n >= RIM.gold ? "gold" : b.n >= RIM.silver ? "silver" : "bronze";
// POTM khắc số tháng, Player of the Year khắc số năm (num) thay cho icon, chỉ chiếc đang giữ mới có tia sáng
export const medal = (b, size = 64) => `<span class="medal st-${b.k} ${b.locked ? "locked" : metal(b)} ${b.lead || b.hold ? "rays" : ""}" style="--sz:${size}px">
    <span class="md-rim"><span class="md-core">${b.num ? `<b class="md-num ${b.num > 12 ? "yr" : ""}">${b.num}</b>` : icon(b.ic, Math.round(size * .42))}</span></span>${b.locked ? (b.num ? "" : `<i>${icon("lock", 11)}</i>`) : b.n > 1 ? `<i>×${b.n}</i>` : ""}</span>`;
// Huy chương của đúng một tháng "YYYY-MM", cho thẻ người thắng và danh sách ở Thống kê
export const monthMedal = (month, size) => medal({ stat: "potm", k: "potm", num: +month.slice(5), n: 1 }, size);

export const yearMedal = (year, size) => medal({ stat: "poty", k: "poty", num: +year, n: 1 }, size);

// Tủ cúp Player of the Year, nằm trên tủ cúp tháng; chưa thắng năm nào thì không hiện
export function potyCase(pid) {
  const won = potyMedals(pid);
  if (!won.length) return "";
  return `<div class="cup-case year"><div class="cup-h"><b>Player of the Year</b><span>${won.some(m => m.hold) ? `${icon("rkCrown", 13)} Đang giữ giải` : `${won.length} lần`}</span></div>
    <div class="cup-ms">${won.map((m, i) => `<span class="cup" style="--i:${i}">${medal(m, 76)}<span>${dec(m.score)}/100 điểm</span><span>${m.potm} giải tháng</span></span>`).join("")}</div></div>`;
}

// Tủ cúp Player of the Month trong hồ sơ; chưa thắng lần nào thì không hiện
export function potmCase(pid) {
  const won = potmMedals(pid).filter(m => m.n);
  if (!won.length) return "";
  return `<div class="cup-case"><div class="cup-h"><b>Player of the Month</b><span>${won.some(m => m.hold) ? `${icon("rkCrown", 13)} Đang giữ giải` : `${won.reduce((t, m) => t + m.n, 0)} lần`}</span></div>
    <div class="cup-ms">${won.map((m, i) => `<span class="cup" style="--i:${i}" title="Tháng ${m.num}">${medal(m, 62)}${m.wins.map(w => `<span>${w.month.slice(0, 4)} · ${w.pts}đ</span>`).join("")}</span>`).join("")}</div></div>`;
}

const signed = x => (x > 0 ? `+${x}` : x);
// Bảng quy tắc tính điểm. Mục khác nhau theo vị trí: [class màu, icon, nhãn, điểm TM/HV, điểm TV/TĐ], 0 = không được tính
const POS_RULES = [["gp", "pitch", "Ra sân", PP.appBack, PP.app], ["cs", "shield", "Sạch lưới", PP.cs, PP.csFront],
  ["mvp", "trophy", `Thắng đậm<small>cách từ ${WIN_BY} bàn</small>`, PP.diff, 0]];
// Mục ai cũng như nhau: [class màu, icon, điểm, nhãn]
const ALL_RULES = [["g", "ball", PP.g, "Bàn thắng"], ["a", "boot", PP.a, "Kiến tạo"], ["og", "ball", PP.og, "Phản lưới"],
  ["streak", "flame", FULL_MONTH.pts, `Đủ tháng<small>từ ${FULL_MONTH.minGames} trận</small>`]];
export const pointsRule = () => `<div class="rules">
    <table class="rl-pos"><thead><tr><th>Theo vị trí</th><th>${POSITIONS.GK}<br>${POSITIONS.DF}</th><th>${POSITIONS.MF}<br>${POSITIONS.FW}</th></tr></thead>
      <tbody>${POS_RULES.map(([k, ic, label, ...pts]) => `<tr class="st-${k}"><th scope="row"><span class="rl-ic">${icon(ic, 17)}</span><span>${label}</span></th>${pts.map(v => `<td>${v ? `<b>${signed(v)}</b>` : `<span class="mute" aria-label="Không tính">–</span>`}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="rl-h">Mọi vị trí</p>
    <div class="rl-grid">${ALL_RULES.map(([k, ic, v, label]) => `<div class="rl st-${k}"><span class="rl-ic">${icon(ic, 17)}</span><span class="rl-t">${label}</span><b>${signed(v)}</b></div>`).join("")}</div>
    <div class="rl-foot"><span>${icon("chart", 14)} Tối đa ${MAX_MATCH_POINTS}đ/trận</span><span class="st-mvp">${icon("star", 14)} Cao điểm nhất trận là MVP</span></div>
  </div>`;

// Chiều của cột đang xếp, cho aria-sort và mũi tên. asc = cột mặc định xếp ít hơn lên trên
export const sortDir = (asc, rev) => asc !== rev ? "ascending" : "descending";

export const RES_TEXT = { W: "Thắng", D: "Hoà", L: "Thua" };
export const RES_LETTER = { W: "T", D: "H", L: "B" };

export function statusChip(k) {
  const st = status(k);
  if (st === "done") { const r = result(evt(k)); return `<span class="chip res-${r}">${RES_TEXT[r]}</span>`; }
  const [c, t] = {
    upcoming: regNotYet(k) ? ["soon", "Chưa mở đăng ký"] : regOpen(k) ? ["open", "Mở đăng ký"] : ["locked", "Đã chốt danh sách"],
    live: ["live", "Đang diễn ra"],
    pending: ["pending", "Chờ kết quả"],
    cancelled: ["cancel", "Đã huỷ"],
  }[st];
  return `<span class="chip st-${c}">${t}</span>`;
}

export const formDots = form => form.length
  ? form.map(f => `<span class="fd res-${f.res}" title="${fmtShort(f.k)}">${RES_LETTER[f.res]}</span>`).join("")
  : `<span class="mute sm">Chưa có trận</span>`;

// [khoá, nhãn, icon, tên đầy đủ, class]
const TEAM_COLS = [["p", "Tr", "pitch", "Số trận", ""], ["w", "T", "trophy", "Thắng", ""], ["d", "H", "equal", "Hoà", ""], ["l", "B", "x", "Bại", ""],
  ["gf", "BT-BB", "ball", "Bàn thắng - bàn bại", "hide-sm"], ["gd", "HS", "diff", "Hiệu số", ""], ["pts", "Điểm", "chart", "Điểm", ""]];

// Trạng thái thứ hạng: d = số bậc lên (dương) / xuống (âm) so với trước trận gần nhất, đứng yên thì không hiện gì
export function trendTag(d) {
  if (!d) return "";
  const [dir, t] = d > 0 ? ["up", `Lên ${d} bậc`] : ["down", `Xuống ${-d} bậc`];
  return `<span class="trend tr-${dir}" role="img" aria-label="${t}" title="${t} so với trước trận gần nhất">${icon(dir, 7)}${Math.abs(d)}</span>`;
}

// Bảng điểm 2 đội, mặc định đội nhiều điểm hơn đứng trên. Có sortKey (trang Thống kê) thì
// tiêu đề có icon và bấm để xếp theo cột đó; trang Tổng quan không truyền nên là bảng tĩnh.
const teamRows = (r, key) => [

  { side: "us", name: TEAM.short, p: r.p, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gf - r.ga, pts: r.pts },
  { side: "them", name: SCHEDULE.opponent, p: r.p, w: r.l, d: r.d, l: r.w, gf: r.ga, ga: r.gf, gd: r.ga - r.gf, pts: r.oppPts },
].sort((a, b) => (key === "name" ? a.name.localeCompare(b.name, "vi") : key === "l" ? a.l - b.l : b[key] - a[key])   // bại: ít hơn xếp trên
  || b.pts - a.pts || b.gd - a.gd).map((x, i) => ({ ...x, rank: i + 1 }));

// prev = thành tích trước trận gần nhất (prevRecord), null thì coi như giữ nguyên hạng
export function standings(r, sortKey = "", rev = false, prev = null) {
  const key = sortKey || "pts", live = !!sortKey, rows = teamRows(r, key);
  // Xếp theo tên thì trạng thái vẫn tính theo điểm
  const tk = key === "name" ? "pts" : key, now = teamRows(r, tk), old = prev ? teamRows(prev, tk) : now;
  const rankIn = (list, side) => list.find(x => x.side === side).rank;
  if (rev) rows.reverse();   // đảo sau khi đánh hạng: số hạng vẫn là hạng thật
  const val = (x, k) => k === "gf" ? `${x.gf}-${x.ga}` : k === "gd" ? signed(x.gd) : x[k];
  const th = ([k, l, ic, full, c]) => live
    ? `<th class="tk-${k} ${c} ${key === k ? "on" : ""}" title="${full}" data-act="sortTeam" data-key="${k}" aria-sort="${key === k ? sortDir(k === "l", rev) : "none"}"><span>${icon(ic, 17)}${l}</span></th>`
    : `<th class="${c}">${l}</th>`;
  const td = (x, [k, , , , c]) => `<td class="${c} ${live ? `${key === k ? "hl" : ""} ${k === "pts" ? "pts" : ""} ${x[k] || k === "gf" ? "" : "nil"}` : k === "pts" ? "hl" : ""}">${val(x, k)}</td>`;
  return `<div class="tbl-wrap standings-box"><table class="tbl standings ${live ? "sort-tbl" : ""}">
    <thead><tr><th>#</th><th class="l ${live && key === "name" ? "on" : ""}" ${live ? `data-act="sortTeam" data-key="name" aria-sort="${key === "name" ? sortDir(true, rev) : "none"}"` : ""}><span>Đội</span></th>${TEAM_COLS.map(th).join("")}</tr></thead>
    <tbody>${rows.map((x, i) => `<tr class="${x.side}" data-id="${x.side}" style="--i:${i}"><td class="rank">${x.rank}</td>
      <td class="l"><div class="who">${miniCrest(x.side)}<b class="ellipsis">${esc(x.name)}</b>${trendTag(rankIn(old, x.side) - rankIn(now, x.side))}</div></td>
      ${TEAM_COLS.map(c => td(x, c)).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

// Logo 2 đội: logo.png là đội mình, opponent.png là đối thủ
const LOGO = { us: "logo.png", them: "opponent.png" };
export const crest = side => `<img class="crest ${side}" src="${LOGO[side]}" alt="">`;
export const miniCrest = side => `<img class="mini-crest ${side}" src="${LOGO[side]}" alt="">`;

/* ===== Mảnh ghép cho popup ===== */
// Nền sân đêm của banner trận kế tiếp, đặt làm con đầu của khối có position: relative
export const nightBg = `<span class="fxh-bg" aria-hidden="true"><i class="beam l"></i><i class="beam r"></i><i class="turf"></i></span>`;
// Mỗi vạch là một suất chính thức
export const slotBar = n => `<span class="fx-slots" aria-hidden="true">${Array.from({ length: REGISTRATION.maxPlayers }, (_, i) => `<i class="${i < n ? "on" : ""}" style="--i:${i}"></i>`).join("")}</span>`;
// Lưới cầu thủ 2 cột, viền trái theo vị trí. sub = dòng phụ, tag = phần bên phải, act = thuộc tính data-* (có thì ô thành nút)
export function squad(ids, { sub = () => "", tag = () => "", act = null, on = null, me = null, pos = id => state.data.players[id]?.pos } = {}) {
  const el = act ? "button" : "div";
  return `<div class="sq-grid">${ids.map((id, i) => `<${el} class="sq rc-${pos(id)} ${id === on ? "on" : ""}" ${act ? act(id) : ""}>${avatar(id, 34)}
    <span class="grow"><b class="ellipsis">${pname(id)}</b><span class="ellipsis">${id === me ? `<em>Bạn</em> ` : ""}${sub(id, i)}</span></span>${tag(id, i)}</${el}>`).join("")}</div>`;
}
// Chọn vị trí bằng nút thay cho <select>. full = tên đầy đủ, kèm "Chưa chọn"
export const posChips = (name, cur, change = "", full = false) => `<span class="pos-pick ${full ? "full" : ""}" role="radiogroup" aria-label="Vị trí">${[...Object.entries(POSITIONS), ...(full ? [["—", "Chưa chọn"]] : [])].map(([k, t]) =>
  `<label class="rc-${k}" title="${t}"><input type="radio" name="${name}" value="${k}" ${change ? `data-change="${change}"` : ""} ${k === cur ? "checked" : ""}><span>${full ? `<b>${k}</b>${t}` : k}</span></label>`).join("")}</span>`;

export const fmtDeadline = k => { const d = deadline(k); return `${fmtClock(d)} ${fmtShort(dateKey(d))}`; };
export const fmtRegOpen = k => fmtShort(dateKey(regOpenAt(k)));

export const skeleton = () => `<div class="page-head"><div class="sk" style="height:34px;width:200px"></div></div>
  <div class="sk" style="height:320px;border-radius:22px"></div><div class="sk" style="height:140px;margin-top:16px"></div>`;

export const empty = text => `<div class="card empty">${text}</div>`;

// Nhắc giữ chuỗi ra sân ngay lúc chọn đi hay nghỉ
function streakNote(pid, cur, list, open) {
  const n = streakOf(pid).cur;
  if (!n) return "";
  const text = list === "waitlist" ? `Đang chờ suất, không được đá vẫn giữ chuỗi <b>${n} trận</b>`
    : list === "confirmed" ? `Đá trận này để nâng chuỗi lên <b>${n + 1} trận</b>`
    : cur === "no" ? `Nghỉ trận này là đứt chuỗi <b>${n} trận</b>`
    : !open ? ""
    : n === 1 ? `Đi trận này để mở chuỗi <b>2 trận</b> liên tiếp`
    : `Bạn đang có chuỗi <b>${n} trận</b>, đi tiếp để lên <b>${n + 1}</b>`;
  return text && `<div class="streak-note ${cur === "no" ? "off" : ""}">${icon("flame", 18)}<span>${text}</span></div>`;
}

// Công tắc đi / nghỉ: gạt phải là đi (xanh), trái là nghỉ (đỏ), chưa chọn thì núm xám nằm giữa.
// Mỗi lần đồng bộ là vẽ lại cả khối, nên nhớ lúc vừa gạt để núm trượt tiếp đúng đoạn dở thay vì nhảy hoặc chạy lại
const SLIDE = 380, side = v => v === "yes" ? 1 : v === "no" ? -1 : 0;
const slid = {};
function regSwitch(k, pid, cur) {
  const key = `${pid}|${k}`, now = performance.now(), old = slid[key];
  if (!old || old.v !== cur) slid[key] = { v: cur, from: old ? old.v : cur, at: now };
  const { from, at } = slid[key], live = from !== cur && now - at < SLIDE;
  const opt = (v, ic, t) => `<button role="radio" aria-checked="${cur === v}" data-act="register" data-k="${k}" data-v="${v}">${icon(ic, 18)} ${t}</button>`;
  return `<div class="reg-sw ${cur || "none"} ${live ? "slide" : ""}" role="radiogroup" aria-label="Đi đá hay nghỉ" style="--at:${side(cur)};--from:${side(from)};--sd:-${live ? Math.round(now - at) : 0}ms">
    <span class="rs-knob" aria-hidden="true">${cur ? "" : `${icon("chevronLeft", 15)}${icon("chevronRight", 15)}`}</span>${opt("no", "x", "Nghỉ")}${opt("yes", "check", "Đi đá")}</div>`;
}

// Nút đăng ký đi/nghỉ theo vai trò người đang đăng nhập
export function regActions(k) {
  if (evt(k).cancelled) return "";
  const u = user();
  if (!u) return `<button class="btn block" data-act="login">${icon("lock", 18)} Đăng nhập để đăng ký</button>`;
  if (u.role === "admin") return `<button class="btn block" data-act="manageReg" data-k="${k}">${icon("users", 18)} Quản lý đăng ký</button>`;
  if (regNotYet(k)) return `<div class="reg-actions"><div class="mute sm">Mở đăng ký từ ${fmtRegOpen(k)}</div></div>`;
  const cur = regOf(k, u.id), pos = regPosition(k, u.id), open = regOpen(k);
  const text = pos?.list === "confirmed" ? `Bạn đã chốt · #${pos.i + 1}`
    : pos?.list === "waitlist" ? `Bạn đang chờ · #${pos.i + 1}`
    : cur === "no" ? "Bạn đã báo nghỉ" : "Bạn chưa đăng ký";
  return `<div class="reg-actions">
    <div class="reg-me ${pos?.list || cur || "none"}">${text}</div>
    ${streakNote(u.id, cur, pos?.list, open)}
    ${open ? regSwitch(k, u.id, cur) : `<div class="mute sm">Đã hết hạn đăng ký</div>`}
  </div>`;
}


/* ===== Ảnh đại diện: nút sửa + popup =====
   Dùng chung cho sheet Tài khoản và sheet Hồ sơ, nên state nằm ở đây chứ không ở
   từng view. CHỈ gọi cho chính người đang đăng nhập: RLS không cho sửa ảnh người khác,
   hiện nút cho hồ sơ người khác là bày ra một việc chắc chắn thất bại.
   avMenu = popup đang mở, avBusy = đang chờ mạng (tải lên / xoá). */
let avMenu = false, avBusy = false;

export const resetAvatarMenu = () => { avMenu = false; };

const avKey = () => user()?.id || null;

// Avatar bấm được để xem ảnh lớn; chưa có ảnh thì trả về badge thường (không có gì để xem).
export function previewableAvatar(key, size = 64) {
  const face = key === "admin" ? adminAvatar(size) : avatar(key, size);
  return avatarUrl(key) ? `<button class="av-zoom" data-act="avPreview" data-key="${esc(key)}" aria-label="Xem ảnh đại diện">${face}</button>` : face;
}

// Ảnh lớn trên nền tối, dùng chung khung #dialog. Bấm bất kỳ đâu / Esc để đóng.
function openAvatarPreview(key) {
  const url = avatarUrl(key);
  if (!url) return;
  const name = key === "admin" ? "Manager" : state.data.players[key]?.name || "";
  const el = $("#dialog");
  el.innerHTML = `<figure class="av-preview" role="dialog" aria-label="Ảnh đại diện">
    <img src="${esc(url)}" alt="">${name ? `<figcaption>${esc(name)}</figcaption>` : ""}
  </figure>
  <button class="icon-btn av-close" aria-label="Đóng">${icon("x")}</button>`;
  el.classList.add("dark");
  el.hidden = false;
  el.onclick = () => {
    el.hidden = true;
    el.onclick = null;
    el.classList.remove("dark");
    el.innerHTML = "";
  };
}

// align = "left" khi avatar nằm sát mép trái (sheet Hồ sơ); mặc định canh giữa avatar.
// preview = true: bấm vào avatar (khi đã có ảnh) để xem ảnh lớn.
export function avatarEditor(key, size = 56, align = "center", preview = false) {
  const face = preview ? previewableAvatar(key, size) : key === "admin" ? adminAvatar(size) : avatar(key, size);
  if (!isSupabase) return face;
  return `<div class="av-edit">
    ${face}
    ${avBusy ? `<span class="av-spin"><i class="spin"></i></span>` : ""}
    <button class="av-pen" data-act="avToggle" aria-label="Đổi ảnh đại diện" ${avBusy ? "disabled" : ""}>${icon("edit", 14)}</button>
    <input type="file" id="avFile" accept="${AVATAR_TYPES.join(",")}" data-change="avFile" hidden>
    ${avMenu ? avatarMenu(key, align) : ""}
  </div>`;
}

function avatarMenu(key, align) {
  const has = !!avatarUrl(key);
  return `<div class="pop-back" data-act="avClose"></div>
  <div class="pop-menu${align === "left" ? " left" : ""}" role="menu">
    <button class="pop-item" data-act="avPick">${icon("imageUp")}<span>Tải lên ảnh đại diện</span></button>
    <button class="pop-item" data-act="avView" ${has ? "" : "disabled"}>${icon("eye")}<span>Xem ảnh đại diện</span></button>
    <button class="pop-item danger" data-act="avRemove" ${has ? "" : "disabled"}>${icon("trash")}<span>Xoá ảnh đại diện</span></button>
  </div>`;
}

async function uploadAvatar(file) {
  const key = avKey();
  if (!key || avBusy) return;
  let bmp, blob;
  // Kiểm tra trước, chưa chạm mạng: sai định dạng / quá 10MB thì dừng ngay tại máy
  try { bmp = await loadAvatarImage(file); } catch (e) { return toast(e.message, "error"); }
  avMenu = false;
  refreshSheet();
  // Cho người dùng căn chỉnh / cắt trước khi tải lên; huỷ thì không làm gì
  try { blob = await cropAvatar(bmp); } catch (e) { toast(e.message || "Không xử lý được ảnh này", "error"); }
  finally { bmp.close?.(); }
  if (!blob) return;
  avBusy = true;
  refreshSheet();
  try {
    const url = await uploadAvatarFile(blob);
    if (write(setAvatar(key, url, "Cập nhật ảnh đại diện"))) toast("Đã cập nhật ảnh đại diện", "success");
  } catch (e) {
    toast(e.message, "error");
  }
  avBusy = false;
  refreshSheet();
  bus.render();
}

async function removeAvatar() {
  const key = avKey();
  if (!key || avBusy) return;
  avMenu = false;
  if (!await confirmDialog({ title: "Xoá ảnh đại diện?", message: "Ảnh sẽ quay về mặc định.", ok: "Xoá", danger: true, ic: "trash" })) return refreshSheet();
  avBusy = true;
  refreshSheet();
  try {
    await deleteAvatarFile();
    if (write(clearAvatar(key, "Xoá ảnh đại diện"))) toast("Đã xoá ảnh đại diện");
  } catch (e) {
    toast(e.message, "error");
  }
  avBusy = false;
  refreshSheet();
  bus.render();
}

export const avatarActions = {
  avToggle() { avMenu = !avMenu; refreshSheet(); },
  avClose() { avMenu = false; refreshSheet(); },
  // CỐ TÌNH không refreshSheet: vẽ lại sẽ thay node <input> trong lúc hộp thoại chọn
  // file đang mở, và sự kiện change khi đó không bao giờ về.
  avPick() { $("#avFile")?.click(); },
  avView() {
    avMenu = false;
    refreshSheet();
    openAvatarPreview(avKey());
  },
  avRemove() { removeAvatar(); },
  avPreview({ key }) { openAvatarPreview(key); },
};

export const avatarChanges = {
  avFile(el) {
    const f = el.files?.[0];
    el.value = "";            // chọn lại đúng file đó lần nữa vẫn phải nổ change
    if (f) uploadAvatar(f);
  },
};
