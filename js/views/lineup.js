// Sơ đồ đội hình sân 7, xuất ảnh, chia đội tập
import { SCHEDULE, TEAM, FORMATIONS, POSITIONS } from "../config.js";
import { state, setFormation as dbSetFormation, assignSlot as dbAssignSlot, setLineup as dbSetLineup, clearLineup as dbClearLineup } from "../db.js";
import { isAdmin } from "../auth.js";
import { ui, renderSwap, icon, avatar, avatarUrl, pname, posBadge, openSheet, refreshSheet, closeSheet, sheetHead, confirmDialog, toast, write } from "../ui.js";
import { esc, fmtDate, dayParts } from "../utils.js";
import { nextDate, upcomingDates, pastDates, evt, regLists, slots, formationOf, autoLineup, splitTeams, byNameId } from "../domain.js";
import { skeleton } from "./shared.js";

const COLORS = ["#2563eb", "#e11d48", "#16a34a", "#ea580c"];
const placedOf = e => Object.entries(e.lu?.s || {}).filter(([, id]) => state.data.players[id]);

export function renderLineup() {
  if (!state.loaded) return skeleton();
  const k = ui.lineupDate || nextDate();
  const dates = [...new Set([...pastDates().slice(0, 4), ...upcomingDates(3), k])].sort();
  const e = evt(k), f = formationOf(e), ss = slots(f), admin = isAdmin();
  const placed = new Set(placedOf(e).map(([, id]) => id));
  const bench = regLists(k).confirmed.map(x => x.id).filter(id => !placed.has(id));

  return `<div class="page-head"><div><h1>Đội hình</h1><p>${fmtDate(k)} · vs ${esc(SCHEDULE.opponent)}</p></div></div>
  <div class="date-chips">${dates.map(d => { const dp = dayParts(d); return `<button class="dchip ${d === k ? "on" : ""}" data-act="lineupDate" data-k="${d}"><span>${dp.wd}</span><b>${dp.day}/${dp.mm}</b></button>`; }).join("")}</div>
  <div class="lineup-layout">
    <div>
      <div class="seg formation">${Object.keys(FORMATIONS).map(x => `<button class="${x === f ? "on" : ""}" ${admin ? `data-act="setFormation" data-k="${k}" data-f="${x}"` : "disabled"}>${x}</button>`).join("")}</div>
      <div class="pitch">
        <div class="ln half"></div><div class="ln circle"></div><div class="ln box-t"></div><div class="ln box-b"></div><div class="ln spot"></div>
        ${ss.map((s, i) => {
          const pid = e.lu?.s?.[i], p = pid && state.data.players[pid], url = p && avatarUrl(pid);
          // Có ảnh: ảnh phủ kín token, số áo thu thành huy hiệu nhỏ ở góc
          const tok = url ? `<span class="tok has-img"><img src="${esc(url)}" alt="">${p.no ? `<i class="no">${esc(p.no)}</i>` : ""}</span>`
            : `<span class="tok">${p ? esc(p.no || "?") : admin ? icon("plus", 18) : ""}</span>`;
          return `<button class="slot ${s.role === "GK" ? "gk" : ""} ${p ? "" : "empty"} ${admin ? "editable" : ""}" style="left:${s.x}%;top:${s.y}%" ${admin ? `data-act="pickSlot" data-k="${k}" data-i="${i}"` : `tabindex="-1"`}>
            ${tok}<span class="nm">${p ? esc(p.name) : s.role}</span></button>`;
        }).join("")}
      </div>
    </div>
    <aside class="stack-lg">
      <div class="card">
        <div class="row between"><h3>Dự bị</h3><span class="mute sm">${bench.length} người</span></div>
        ${bench.length ? `<div class="pills" style="margin-top:12px">${bench.map(id => `<span class="pill">${avatar(id, 24)}${pname(id)}</span>`).join("")}</div>`
          : `<p class="mute sm">Người đã chốt đăng ký nhưng chưa được xếp vào sân sẽ hiện ở đây.</p>`}
      </div>
      <div class="card stack">
        ${admin ? `<div class="two"><button class="btn" data-act="autoLineup" data-k="${k}">${icon("wand", 18)} Tự xếp</button>
          <button class="btn" data-act="clearLineup" data-k="${k}">${icon("trash", 18)} Xoá hết</button></div>` : ""}
        <button class="btn primary" data-act="exportLineup" data-k="${k}">${icon("share", 18)} Xuất ảnh đội hình</button>
        <button class="btn" data-act="splitTeams" data-k="${k}">${icon("shuffle", 18)} Chia đội tập</button>
      </div>
    </aside>
  </div>`;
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
  lineupDate({ k }) { ui.lineupDate = k; renderSwap(".lineup-layout", ".dchip.on"); },
  setFormation({ k, f }) {
    if (!isAdmin() || formationOf(evt(k)) === f) return;
    write(dbSetFormation(k, f, `Đổi sơ đồ ${f} cho ${k}`));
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
