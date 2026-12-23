// Sơ đồ đội hình sân 7, xuất ảnh, chia đội tập
import { SCHEDULE, TEAM, FORMATIONS, POSITIONS, REGISTRATION } from "../config.js";
import { state, setFormation as dbSetFormation, assignSlot as dbAssignSlot, setLineup as dbSetLineup, clearLineup as dbClearLineup } from "../db.js";
import { isAdmin } from "../auth.js";
import { ui, renderSwap, icon, avatar, avatarUrl, pname, posBadge, openSheet, refreshSheet, closeSheet, sheetHead, confirmDialog, toast, write } from "../ui.js";
import { esc, fmtDate, fmtShort, dayParts } from "../utils.js";
import { upcomingDates, pastDates, evt, regLists, slots, formationOf, autoLineup, splitTeams, byNameId, hasScore, result, mvpOf } from "../domain.js";
import { STATS, crest, skeleton } from "./shared.js";

const COLORS = ["#2563eb", "#e11d48", "#16a34a", "#ea580c"];
const placedOf = e => Object.entries(e.lu?.s || {}).filter(([, id]) => state.data.players[id]);

// Sơ đồ thu nhỏ của một đội hình, dùng cho nút chọn
const mini = f => `<svg viewBox="0 0 44 54" aria-hidden="true"><rect x="1" y="1" width="42" height="52" rx="5"/><path d="M1 27h42M14 53v-6h16v6M14 1v6h16V1"/>${
  // slots() bám theo ảnh sân nên chỉ nằm ở nửa dưới; kéo giãn lại cho kín khung nhỏ
  slots(f).map(s => `<circle cx="${(s.x * .4 + 2).toFixed(1)}" cy="${((s.y - 40) * .76 + 8).toFixed(1)}" r="3.1"/>`).join("")}</svg>`;

function dateChip(d, on) {
  const e = evt(d), dp = dayParts(d), res = result(e);
  const note = res ? `${e.us}-${e.them}` : `${regLists(d).confirmed.length}/${REGISTRATION.maxPlayers}`;
  return `<button class="dchip ${on ? "on" : ""}" data-act="lineupDate" data-k="${d}" aria-pressed="${on}"><span>${dp.wd}</span><b>${dp.day}/${dp.mm}</b><i class="${res ? `res-${res}` : ""}">${note}</i></button>`;
}

function slotBtn(k, e, s, i, admin, mvps) {
  const pid = e.lu?.s?.[i], p = pid && state.data.players[pid], x = (p && e.pl?.[pid]) || {};
  // Trận đã đá: gắn luôn bàn, kiến tạo, MVP của người đó lên sân
  const marks = ["g", "a"].filter(t => +x[t] > 0).map(t => `<i class="st-${t}">${icon(STATS[t].ic, 11)}${+x[t]}</i>`).join("");
  const tok = p
    ? `<span class="tok ${avatarUrl(pid) ? "has-img" : ""}">${avatarUrl(pid) ? `<img src="${esc(avatarUrl(pid))}" alt="">` : esc(p.no || "?")}${avatarUrl(pid) && p.no ? `<i class="no">${esc(p.no)}</i>` : ""}${mvps.includes(pid) ? `<i class="mvp">${icon("star", 12)}</i>` : ""}</span>`
    : `<span class="tok">${admin ? icon("plus", 18) : ""}</span>`;
  return `<button class="slot r-${s.role} ${p ? "" : "empty"} ${admin ? "editable" : p ? "view" : ""}" style="left:${s.x}%;top:${s.y}%;--i:${i}" data-slot="${i}" ${admin ? `data-act="pickSlot" data-k="${k}" data-i="${i}"` : p ? `data-act="openPlayer" data-id="${pid}"` : `tabindex="-1"`}>
    ${tok}<span class="nm">${p ? esc(p.name) : s.role}</span>${marks ? `<span class="marks">${marks}</span>` : ""}</button>`;
}

// Lịch sử: chỉ những buổi đã qua có dữ liệu để xem lại, mới nhất trước
const historyDates = () => pastDates().filter(d => { const e = evt(d); return hasScore(e) || Object.keys(e.pl || {}).length || placedOf(e).length; });

// Người ra sân của trận đã đá, kèm bàn / kiến tạo / MVP
function playedCard(e, mvps) {
  const pl = Object.entries(e.pl || {}).filter(([id]) => state.data.players[id]).sort(([a], [b]) => byNameId(a, b));
  const marks = (id, x) => [...["g", "a"].filter(t => +x[t] > 0).map(t => `<i class="st-${t}" title="${STATS[t].label}">${icon(STATS[t].ic, 13)}${+x[t]}</i>`),
    mvps.includes(id) ? `<i class="st-mvp" title="MVP">${icon("star", 13)}</i>` : ""].join("");
  return `<section class="card">
    <div class="row between"><h3>Ra sân</h3><span class="mute sm">${pl.length} người</span></div>
    ${pl.length ? `<div class="bench lu-played">${pl.map(([id, x]) => `<button class="r-${state.data.players[id].pos}" data-act="openPlayer" data-id="${id}">${avatar(id, 32)}<span class="grow ellipsis">${pname(id)}</span>${marks(id, x)}</button>`).join("")}</div>`
      : `<p class="mute sm">Chưa điểm danh trận này.</p>`}
  </section>`;
}

export function renderLineup() {
  if (!state.loaded) return skeleton();
  const next = upcomingDates(3), history = historyDates();
  const k = ui.lineupDate && !evt(ui.lineupDate).cancelled ? ui.lineupDate : next[0];
  const past = pastDates().includes(k);
  const dates = past ? [...new Set([...history, k])].sort().reverse() : [...new Set([...next, k])].sort();
  // Trận đã qua mặc định chỉ xem, HLV bấm "Sửa đội hình" mới sửa được để khỏi lỡ tay đổi lịch sử
  const admin = isAdmin(), edit = admin && (!past || ui.lineupEdit === k);
  const e = evt(k), f = formationOf(e), ss = slots(f), mvps = mvpOf(e);
  const placed = new Set(placedOf(e).map(([, id]) => id)), conf = regLists(k).confirmed.map(x => x.id);
  const bench = conf.filter(id => !placed.has(id)), n = ss.filter((_, i) => state.data.players[e.lu?.s?.[i]]).length;
  const pos = id => state.data.players[id]?.pos;

  const pitch = past && !n && !edit ? `<div class="card empty">Trận này không lưu đội hình.</div>` : `<div class="pitch">
      <div class="p-hud">
        <div class="ph-side">${crest("us")}<span>Sơ đồ<b>${f}</b></span></div>
        <div class="ph-mid">${hasScore(e) ? `<b>${e.us} - ${e.them}</b><span>Kết quả</span>` : `<b>${SCHEDULE.time}</b><span>${past ? "Chờ kết quả" : fmtShort(k)}</span>`}</div>
        <div class="ph-side r"><span>Đã xếp<b>${n}/${ss.length}</b></span>${crest("them")}</div>
      </div>
      ${ss.map((s, i) => slotBtn(k, e, s, i, edit, mvps)).join("")}
    </div>`;
  const editor = edit ? `<section class="card lu-form"><h3>Sơ đồ chiến thuật</h3>
        <div class="forms">${Object.keys(FORMATIONS).map(x => `<button class="${x === f ? "on" : ""}" data-act="setFormation" data-k="${k}" data-f="${x}" aria-pressed="${x === f}">${mini(x)}<b>${x}</b></button>`).join("")}</div>
        <div class="two"><button class="btn" data-act="autoLineup" data-k="${k}">${icon("wand", 18)} Tự xếp</button>
          <button class="btn danger-ghost" data-act="clearLineup" data-k="${k}">${icon("trash", 18)} Xoá hết</button></div></section>` : "";
  const force = `<section class="card">
        <div class="row between"><h3>Lực lượng</h3><span class="mute sm">${conf.length}/${REGISTRATION.maxPlayers} đã chốt</span></div>
        <div class="force">${Object.keys(POSITIONS).map(r => { const c = conf.filter(id => pos(id) === r).length; return `<div class="r-${r} ${c ? "" : "zero"}"><b>${c}</b><span>${POSITIONS[r]}</span></div>`; }).join("")}</div>
        <div class="row between lu-bench"><h4>Dự bị</h4><span class="mute sm">${bench.length} người</span></div>
        ${bench.length ? `<div class="bench">${bench.map(id => `<button class="r-${pos(id)}" title="${POSITIONS[pos(id)] || "Chưa chọn vị trí"}" data-act="openPlayer" data-id="${id}">${avatar(id, 32)}<span class="ellipsis">${pname(id)}</span></button>`).join("")}</div>`
          : `<p class="mute sm">${conf.length ? "Tất cả người đã chốt đều đã được xếp vào sân." : "Người đã chốt đăng ký nhưng chưa được xếp vào sân sẽ hiện ở đây."}</p>`}
      </section>`;
  const share = `<button class="btn ${past ? "" : "primary"}" data-act="exportLineup" data-k="${k}">${icon("share", 18)} Xuất ảnh</button>`;

  return `<div class="page-head"><div><h1>Đội hình</h1><p>${fmtDate(k)} · vs ${esc(SCHEDULE.opponent)}</p></div>
    <div class="seg"><button class="${past ? "" : "on"}" data-act="lineupTab" data-v="next">Sắp tới</button><button class="${past ? "on" : ""}" data-act="lineupTab" data-v="past" ${history.length || past ? "" : "disabled"}>Lịch sử (${history.length})</button></div></div>
  <div class="date-chips">${dates.map(d => dateChip(d, d === k)).join("")}</div>
  <div class="lineup-layout">
    ${pitch}
    <aside class="lu-side">
      ${editor}
      ${past ? playedCard(e, mvps) : force}
      <div class="two lu-act">
        ${past ? `<button class="btn primary" data-act="openEvent" data-k="${k}">${icon("calendar", 18)} Chi tiết trận</button>${n ? share : ""}`
          : `${share}<button class="btn" data-act="splitTeams" data-k="${k}">${icon("shuffle", 18)} Chia đội tập</button>`}
      </div>
      ${past && admin ? `<button class="btn block" data-act="editLineup" data-k="${k}">${icon(edit ? "check" : "edit", 18)} ${edit ? "Xong" : "Sửa đội hình"}</button>` : ""}
    </aside>
  </div>`;
}

// Đổi sơ đồ / tự xếp: từng vị trí trượt từ chỗ cũ sang chỗ mới. So theo % trên sân nên
// không phụ thuộc trang đang cuộn tới đâu. Phải xong trong 700ms, trước khi lượt ghi vẽ lại trang.
function glide(change) {
  const spots = () => new Map([...document.querySelectorAll(".slot")].map(el => [el.dataset.slot, { el, x: el.offsetLeft, y: el.offsetTop }]));
  const old = spots(), ok = change();
  if (!ok || matchMedia("(prefers-reduced-motion: reduce)").matches) return ok;
  for (const [i, { el, x, y }] of spots()) {
    const was = old.get(i);
    // Dùng "translate" vì "transform" đã giữ việc canh tâm của .slot
    if (was && (was.x !== x || was.y !== y)) el.animate([{ translate: `${was.x - x}px ${was.y - y}px` }, { translate: "0 0" }], { duration: 520, easing: "cubic-bezier(.3, 1.1, .4, 1)" });
  }
  return ok;
}

function slotSheet(k, i) {
  return () => {
    const e = evt(k), f = formationOf(e), ss = slots(f), role = ss[i].role, cur = e.lu?.s?.[i];
    const conf = regLists(k).confirmed.map(x => x.id);
    const pos = id => state.data.players[id]?.pos;
    const preferRole = (a, b) => (pos(b) === role) - (pos(a) === role);
    const where = id => { const j = placedOf(e).find(([, x]) => x === id)?.[0]; return j !== undefined ? ss[j]?.role : null; };
    const others = Object.keys(state.data.players).filter(id => !conf.includes(id)).sort(byNameId);
    const item = id => `<button class="li" data-act="assignSlot" data-k="${k}" data-i="${i}" data-pid="${id}">${avatar(id, 36)}
      <div class="grow"><b>${pname(id)}</b><span class="mute sm">${POSITIONS[pos(id)] || "Chưa chọn vị trí"}${where(id) ? ` · đang đá ${where(id)}` : ""}</span></div>
      ${id === cur ? `<span class="ok">${icon("check", 18)}</span>` : posBadge(pos(id))}</button>`;
    return `${sheetHead(`Chọn ${POSITIONS[role].toLowerCase()}`, `Vị trí ${role}`)}
      ${cur ? `<button class="btn block danger-ghost" data-act="assignSlot" data-k="${k}" data-i="${i}" data-pid="">Để trống vị trí này</button>` : ""}
      <div class="sheet-section"><h4>Đã chốt đăng ký</h4>${conf.length ? `<div class="list">${conf.slice().sort(preferRole).map(item).join("")}</div>` : `<div class="card empty">Chưa có ai chốt đăng ký.</div>`}</div>
      <div class="sheet-section"><h4>Cầu thủ khác</h4><div class="list">${others.map(item).join("")}</div></div>`;
  };
}

/* ===== Chia đội tập ===== */
const split = { k: null, n: 2, teams: [] };
function doSplit() {
  let pool = regLists(split.k).confirmed.map(x => x.id);
  if (!pool.length) pool = Object.keys(evt(split.k).pl || {}).filter(id => state.data.players[id]);
  split.teams = pool.length >= split.n ? splitTeams(pool, split.n) : [];
}
function splitSheet() {
  return `${sheetHead("Chia đội tập", fmtDate(split.k))}
  <div class="row between">
    <div class="seg">${[2, 3, 4].map(n => `<button class="${n === split.n ? "on" : ""}" data-act="splitN" data-n="${n}">${n} đội</button>`).join("")}</div>
    <button class="btn sm" data-act="splitAgain">${icon("shuffle", 16)} Chia lại</button>
  </div>
  ${split.teams.length ? `<div class="teams-grid">${split.teams.map((t, i) => `<div class="team-card" style="--c:${COLORS[i]}">
      <div class="row between"><b style="color:${COLORS[i]}">Đội ${i + 1}</b><span class="mute sm">${t.length} người</span></div>
      <div class="stack" style="gap:8px;margin-top:10px">${t.map(id => `<div class="row" style="gap:8px;flex-wrap:nowrap">${avatar(id, 26)}<span class="grow ellipsis">${pname(id)}</span>${posBadge(state.data.players[id]?.pos)}</div>`).join("")}</div>
    </div>`).join("")}</div>`
    : `<div class="card empty" style="margin-top:14px">Cần ít nhất ${split.n} người đã chốt đăng ký (hoặc đã ra sân).</div>`}
  <p class="mute sm">Chia đều thủ môn và từng vị trí trước, người nhiều điểm (bàn, kiến tạo) được rải đều giữa các đội.</p>`;
}

/* ===== Xuất ảnh đội hình ===== */
// crossOrigin để canvas không bị "taint" (toBlob sẽ lỗi). Lỗi tải / quá 5s → null.
const loadImg = url => new Promise(res => {
  const img = new Image();
  const t = setTimeout(() => res(null), 5000);
  img.crossOrigin = "anonymous";
  img.onload = () => { clearTimeout(t); res(img); };
  img.onerror = () => { clearTimeout(t); res(null); };
  img.src = url;
});
async function exportImage(k) {
  const e = evt(k), f = formationOf(e), ss = slots(f), players = state.data.players;
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const font = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b1220"); bg.addColorStop(1, "#15213b");
  x.fillStyle = bg; x.fillRect(0, 0, W, H);

  x.textAlign = "center"; x.textBaseline = "alphabetic";
  x.fillStyle = "#fff"; x.font = font(800, 54);
  x.fillText(`${TEAM.short}  vs  ${SCHEDULE.opponent}`, W / 2, 100);
  x.fillStyle = "#93a4c3"; x.font = font(500, 30);
  x.fillText(`${fmtDate(k)} · ${SCHEDULE.time} · ${SCHEDULE.venue}`, W / 2, 150);

  // sân
  const pw = 760, ph = 1000, px = (W - pw) / 2, py = 190;
  x.save();
  x.beginPath(); x.roundRect(px, py, pw, ph, 28); x.clip();
  for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? "#15803d" : "#16a34a"; x.fillRect(px, py + i * ph / 10, pw, ph / 10); }
  x.strokeStyle = "rgba(255,255,255,.6)"; x.lineWidth = 4;
  x.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
  x.beginPath(); x.moveTo(px, py + ph / 2); x.lineTo(px + pw, py + ph / 2); x.stroke();
  x.beginPath(); x.arc(W / 2, py + ph / 2, 95, 0, Math.PI * 2); x.stroke();
  x.strokeRect(px + pw * .25, py - 2, pw * .5, ph * .15);
  x.strokeRect(px + pw * .25, py + ph * .85 + 2, pw * .5, ph * .15);
  x.restore();

  // Tải trước ảnh đại diện (CORS) để vẽ lên canvas; ảnh nào lỗi thì vẽ số áo như cũ
  const imgs = await Promise.all(ss.map((_, i) => {
    const url = players[e.lu?.s?.[i]] && avatarUrl(e.lu.s[i]);
    return url ? loadImg(url) : null;
  }));

  ss.forEach((s, i) => {
    const p = players[e.lu?.s?.[i]], cx = px + s.x / 100 * pw, cy = py + s.y / 100 * ph, img = imgs[i];
    x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 16;
    x.beginPath(); x.arc(cx, cy, 46, 0, Math.PI * 2);
    x.fillStyle = p ? (s.role === "GK" ? "#facc15" : "#fff") : "rgba(255,255,255,.2)"; x.fill();
    x.shadowBlur = 0;
    x.textBaseline = "middle";
    if (img) {
      x.save();
      x.beginPath(); x.arc(cx, cy, 42, 0, Math.PI * 2); x.clip();
      x.drawImage(img, cx - 42, cy - 42, 84, 84);
      x.restore();
      if (p.no) {
        x.beginPath(); x.arc(cx + 34, cy + 32, 18, 0, Math.PI * 2);
        x.fillStyle = "#0b1220"; x.fill();
        x.fillStyle = "#fff"; x.font = font(800, 20);
        x.fillText(String(p.no), cx + 34, cy + 33);
      }
    } else {
      x.fillStyle = "#0b1220"; x.font = font(800, 36);
      x.fillText(p ? String(p.no || "?") : "", cx, cy + 2);
    }
    const label = p ? p.name : s.role;
    x.font = font(700, 26);
    const tw = Math.min(220, x.measureText(label).width + 28);
    x.fillStyle = "rgba(0,0,0,.55)"; x.beginPath(); x.roundRect(cx - tw / 2, cy + 56, tw, 40, 20); x.fill();
    x.fillStyle = "#fff"; x.fillText(label.length > 16 ? `${label.slice(0, 15)}…` : label, cx, cy + 77);
    x.textBaseline = "alphabetic";
  });

  const placed = new Set(Object.values(e.lu?.s || {}));
  const bench = regLists(k).confirmed.map(c2 => c2.id).filter(id => !placed.has(id)).map(id => players[id].name);
  x.fillStyle = "#93a4c3"; x.font = font(600, 28);
  let line = `Sơ đồ ${f}${bench.length ? " · Dự bị: " : ""}`, y = py + ph + 60;
  for (const n of bench) {
    const next = line.endsWith(": ") ? line + n : `${line}, ${n}`;
    if (x.measureText(next).width > W - 120) { x.fillText(line, W / 2, y); y += 40; line = n; } else line = next;
  }
  x.fillText(line, W / 2, y);

  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  const file = new File([blob], `doi-hinh-${k}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Đội hình" }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

export const actions = {
  lineupDate({ k }) {
    ui.lineupDate = k;
    ui.lineupEdit = null;
    renderSwap(".lineup-layout", ".dchip.on");
    // Lịch sử dài thì render lại đưa dải ngày về đầu, kéo lại tới ngày đang chọn
    document.querySelector(".dchip.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  },
  lineupTab({ v }) {
    ui.lineupDate = v === "past" ? historyDates()[0] : null;
    ui.lineupEdit = null;
    renderSwap(".lineup-layout", ".seg button.on");
  },
  editLineup({ k }) {
    if (!isAdmin()) return;
    ui.lineupEdit = ui.lineupEdit === k ? null : k;
    renderSwap(".lineup-layout");
  },
  setFormation({ k, f }) {
    if (!isAdmin() || formationOf(evt(k)) === f) return;
    glide(() => write(dbSetFormation(k, f, `Đổi sơ đồ ${f} cho ${k}`)));
  },
  pickSlot({ k, i }) { if (isAdmin()) openSheet(slotSheet(k, +i)); },
  assignSlot({ k, i, pid }) {
    if (!isAdmin()) return;
    write(dbAssignSlot(k, i, pid, `Xếp đội hình ${k}`));
    closeSheet();
  },
  autoLineup({ k }) {
    if (!isAdmin()) return;
    if (!regLists(k).confirmed.length) return toast("Chưa có ai chốt đăng ký", "error");
    const f = formationOf(evt(k)), s = autoLineup(k, f);
    if (write(dbSetLineup(k, s, `Tự xếp đội hình ${k}`))) toast("Đã xếp theo vị trí sở trường", "success");
  },
  async clearLineup({ k }) {
    if (!isAdmin() || !placedOf(evt(k)).length) return;
    if (!(await confirmDialog({ title: "Xoá toàn bộ đội hình?", ok: "Xoá", danger: true }))) return;
    write(dbClearLineup(k, `Xoá đội hình ${k}`));
  },
  async exportLineup({ k }) {
    if (!placedOf(evt(k)).length) return toast("Chưa xếp ai vào đội hình", "error");
    try { await exportImage(k); } catch { toast("Không xuất được ảnh", "error"); }
  },
  splitTeams({ k }) { split.k = k; doSplit(); openSheet(splitSheet); },
  splitN({ n }) { split.n = +n; doSplit(); refreshSheet(); },
  splitAgain() { doSplit(); refreshSheet(); },
};
