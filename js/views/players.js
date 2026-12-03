// Danh sách cầu thủ, hồ sơ cá nhân, thêm/sửa/xoá
import { SCHEDULE, POSITIONS, ACCOUNTS } from "../config.js";
import { state } from "../store.js";
import { isAdmin, myPid, canEditPlayer, hasAccount, usesCustomPin, checkPin, hashPin, DEFAULT_NEW_PIN } from "../auth.js";
import { icon, avatar, pname, posBadge, openSheet, refreshSheet, backSheet, closeSheet, sheetHead, confirmDialog, toast, write } from "../ui.js";
import { esc, uid, fmtShort, fromKey } from "../utils.js";
import { playerRows, statsFor, heldCount, pastDates, evt, hasScore, result, mvpOf, byName } from "../domain.js";
import { skeleton, empty } from "./shared.js";

export function renderPlayers() {
  if (!state.loaded) return skeleton();
  const me = myPid();
  const rows = playerRows().sort((a, b) => (parseInt(a.no) || 999) - (parseInt(b.no) || 999) || byName(a, b));
  return `<div class="page-head"><div><h1>Cầu thủ</h1><p>${rows.length} thành viên</p></div>
    ${isAdmin() ? `<button class="btn primary" data-act="addPlayer">${icon("plus", 18)} Thêm cầu thủ</button>` : ""}</div>
  <div class="pgrid">${rows.map(p => `<button class="pcard ${p.id === me ? "is-me" : ""}" data-act="openPlayer" data-id="${p.id}">
      <div class="row between" style="width:100%">${avatar(p.id, 46)}${posBadge(p.pos)}</div>
      <div class="nm">${esc(p.name)}</div>
      ${p.id === me ? `<span class="me-tag">Bạn</span>` : ""}
      <div class="pst"><div><b>${p.played}</b>trận</div><div><b>${p.g}</b>bàn</div><div><b>${p.a}</b>KT</div><div><b>${p.mvp}</b>MVP</div></div>
    </button>`).join("") || empty("Chưa có cầu thủ.")}</div>`;
}

function profileSheet(id) {
  return () => {
    const p = state.data.players[id];
    if (!p) return `${sheetHead("Không tìm thấy cầu thủ")}`;
    const s = statsFor(id), held = heldCount();
    const evs = Object.entries(state.data.events).filter(([, e]) => !e.cancelled && e.pl?.[id]).sort((a, b) => b[0].localeCompare(a[0]));
    const byM = {};
    for (const [k, e] of evs) { const m = k.slice(0, 7); byM[m] = (byM[m] || 0) + (+e.pl[id].g || 0) + (+e.pl[id].a || 0); }
    const ms = Object.keys(byM).sort().slice(-6), maxV = Math.max(1, ...ms.map(m => byM[m]));
    const hist = pastDates().filter(k => !evt(k).cancelled).slice(0, 16).reverse();
    const contrib = x => [x.g && `${x.g} bàn`, x.a && `${x.a} KT`, x.og && `${x.og} phản lưới`].filter(Boolean).join(" · ") || "Ra sân";
    const tiles = [["Trận", s.gp], ["Bàn thắng", s.g], ["Kiến tạo", s.a], ["MVP", s.mvp], ["Phản lưới", s.og], ["Tỉ lệ ra sân", held ? `${Math.round(s.played / held * 100)}%` : "—"]];
    return `${sheetHead(esc(p.name), POSITIONS[p.pos] || "Cầu thủ")}
    <div class="profile-head">${avatar(id, 64)}
      <div class="grow"><div class="row">${posBadge(p.pos)}<span class="mute sm">Số áo ${esc(p.no) || "—"}</span></div>
        ${id === myPid() ? `<span class="me-tag" style="margin-top:6px">Tài khoản của bạn</span>` : ""}</div>
      ${canEditPlayer(id) ? `<button class="btn sm" data-act="editPlayer" data-id="${id}">${icon("edit", 16)} Sửa</button>` : ""}
    </div>
    <div class="tiles">${tiles.map(([l, v]) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
    ${ms.length ? `<div class="sheet-section"><h4>Bàn thắng + kiến tạo theo tháng</h4><div class="card"><div class="bars">
      ${ms.map(m => `<div class="b"><span>${byM[m]}</span><i style="height:${byM[m] / maxV * 100}%"></i><span>T${+m.slice(5)}</span></div>`).join("")}
    </div></div></div>` : ""}
    <div class="sheet-section"><h4>Các trận gần đây</h4>
      ${evs.length ? `<div class="list">${evs.slice(0, 8).map(([k, e]) => `<button class="li" data-act="openEvent" data-k="${k}">
        <div class="grow"><b>${fmtShort(k)} · vs ${esc(SCHEDULE.opponent)}</b><span class="mute sm">${contrib(e.pl[id])}${mvpOf(e).includes(id) ? " · ⭐ MVP" : ""}</span></div>
        ${hasScore(e) ? `<span class="score-pill res-${result(e)}">${e.us}<i>-</i>${e.them}</span>` : ""}</button>`).join("")}</div>` : `<div class="card empty">Chưa ra sân trận nào.</div>`}
    </div>
    ${hist.length ? `<div class="sheet-section"><h4>Lịch sử ra sân</h4><div class="hist">
      ${hist.map(k => `<span class="${evt(k).pl?.[id] ? "on" : ""}" title="${fmtShort(k)}">${fromKey(k).getDate()}</span>`).join("")}</div></div>` : ""}
    ${pinSection(id)}`;
  };
}

/* ===== Quản lý PIN ===== */
function pinSection(id) {
  if (myPid() === id) {
    return `<div class="sheet-section"><h4>Bảo mật</h4><div class="list">
      <button class="li" data-act="changePin">${icon("lock")}<div class="grow"><b>Đổi mã PIN</b><span class="mute sm">${usesCustomPin(id) ? "Bạn đã đặt PIN riêng" : "Đang dùng PIN mặc định"}</span></div>${icon("chevronRight", 16)}</button>
    </div></div>`;
  }
  if (!isAdmin()) return "";
  const def = ACCOUNTS[id]?.role === "player" ? ACCOUNTS[id].pin : null;
  const statusText = !hasAccount(id) ? "Chưa có tài khoản đăng nhập"
    : usesCustomPin(id) ? "Cầu thủ đã tự đổi PIN" : `Đang dùng PIN mặc định: <b>${def}</b>`;
  const canReset = !hasAccount(id) || usesCustomPin(id);
  return `<div class="sheet-section"><h4>Mã PIN</h4><div class="list"><div class="li">${icon("lock")}
    <div class="grow"><b>Tài khoản đăng nhập</b><span class="mute sm">${statusText}</span></div>
    ${canReset ? `<button class="btn sm" data-act="resetPin" data-id="${id}">${icon("refresh", 16)} ${hasAccount(id) ? "Đặt lại PIN" : "Cấp PIN"}</button>` : ""}
  </div></div></div>`;
}

function changePinSheet() {
  const f = (name, label) => `<label class="field">${label}<input name="${name}" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required></label>`;
  return `<form data-form="changePin" class="stack">
    ${sheetHead("Đổi mã PIN", pname(myPid()))}
    ${f("cur", "PIN hiện tại")}${f("next", "PIN mới (4 chữ số)")}${f("again", "Nhập lại PIN mới")}
    <p class="mute sm" style="margin:0">Sau khi đổi, các máy khác đang đăng nhập tài khoản của bạn sẽ bị đăng xuất. Quên PIN thì nhờ HLV Trưởng đặt lại.</p>
    <div class="sheet-actions"><button class="btn primary block" type="submit">Lưu PIN mới</button></div>
  </form>`;
}

function editSheet(id) {
  return () => {
    const p = id ? state.data.players[id] || {} : {}, admin = isAdmin();
    return `<form data-form="savePlayer" data-id="${id || ""}">
    ${sheetHead(id ? "Sửa thông tin" : "Thêm cầu thủ", id ? esc(p.name) : "")}
    <div class="form-grid">
      <label class="field full">Tên hiển thị<input name="name" value="${esc(p.name || "")}" maxlength="40" required></label>
      <label class="field">Số áo<input name="no" value="${esc(p.no || "")}" inputmode="numeric" maxlength="3" pattern="[0-9]{0,3}"></label>
      <label class="field">Vị trí<select name="pos"><option value="—">Chưa chọn</option>
        ${Object.entries(POSITIONS).map(([k, v]) => `<option value="${k}" ${p.pos === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    </div>
    ${admin && id ? `<div class="sheet-section"><h4><span>Điều chỉnh tay</span><span>cộng thêm ngoài các trận</span></h4>
      <div class="form-grid cols-4">${[["gp", "Trận"], ["g", "Bàn"], ["a", "KT"], ["og", "PL"]].map(([k, l]) =>
        `<label class="field">${l}<input name="adj_${k}" type="number" inputmode="numeric" value="${+p[k] || 0}"></label>`).join("")}</div></div>` : ""}
    <div class="sheet-actions">
      <button class="btn primary" type="submit" style="flex:1">Lưu</button>
      ${admin && id ? `<button class="btn danger-ghost" type="button" data-act="deletePlayer" data-id="${id}">${icon("trash", 18)} Xoá</button>` : ""}
    </div></form>`;
  };
}

export const actions = {
  openPlayer({ id }) { openSheet(profileSheet(id)); },
  editPlayer({ id }) { if (canEditPlayer(id)) openSheet(editSheet(id)); },
  addPlayer() { if (isAdmin()) openSheet(editSheet(null)); },
  changePin() { if (myPid()) openSheet(changePinSheet); },
  async resetPin({ id }) {
    if (!isAdmin()) return;
    const p = state.data.players[id], def = ACCOUNTS[id]?.role === "player" ? ACCOUNTS[id].pin : DEFAULT_NEW_PIN;
    if (!(await confirmDialog({ title: `${hasAccount(id) ? "Đặt lại" : "Cấp"} PIN cho ${p?.name}?`, message: `PIN mới sẽ là ${def}. Cầu thủ đang đăng nhập trên máy khác sẽ bị đăng xuất.`, ok: "Đồng ý" }))) return;
    const h = hashPin(id, def);
    if (!write(d => {
      d.pins ??= {};
      if (ACCOUNTS[id]?.role === "player") delete d.pins[id];
      else d.pins[id] = h;
    }, `HLV Trưởng đặt lại PIN cho ${p?.name}`)) return;
    toast(`PIN của ${p?.name} giờ là ${def}`, "success");
    refreshSheet();
  },
  async deletePlayer({ id }) {
    if (!isAdmin()) return;
    const name = state.data.players[id]?.name;
    if (!(await confirmDialog({ title: `Xoá ${name}?`, message: "Cầu thủ sẽ biến mất khỏi danh sách và thống kê.", ok: "Xoá", danger: true }))) return;
    if (write(d => { delete d.players[id]; }, `Xoá cầu thủ ${name}`)) { toast("Đã xoá"); closeSheet(); }
  },
};

export const forms = {
  changePin(fd) {
    const id = myPid();
    if (!id) return;
    const cur = String(fd.get("cur") || ""), next = String(fd.get("next") || ""), again = String(fd.get("again") || "");
    if (!checkPin(id, cur)) return toast("PIN hiện tại không đúng", "error");
    if (!/^\d{4}$/.test(next)) return toast("PIN mới phải gồm đúng 4 chữ số", "error");
    if (next !== again) return toast("Nhập lại PIN mới chưa khớp", "error");
    if (next === cur) return toast("PIN mới trùng PIN cũ", "error");
    const h = hashPin(id, next), prevSession = localStorage.session;
    localStorage.session = JSON.stringify({ id, v: h });   // giữ máy này đăng nhập với PIN mới
    if (!write(d => { (d.pins ??= {})[id] = h; }, `${state.data.players[id]?.name} đổi PIN`)) { localStorage.session = prevSession; return; }
    toast("Đã đổi PIN", "success");
    backSheet();
  },
  savePlayer(fd, f) {
    const id = f.dataset.id, admin = isAdmin();
    if (id ? !canEditPlayer(id) : !admin) return;
    const name = String(fd.get("name") || "").trim().slice(0, 40);
    if (!name) return toast("Nhập tên cầu thủ", "error");
    const no = String(fd.get("no") || "").replace(/\D/g, "").slice(0, 3);
    const pos = POSITIONS[fd.get("pos")] ? fd.get("pos") : "—";
    const adj = admin && id ? Object.fromEntries(["gp", "g", "a", "og"].map(k => [k, Math.trunc(+fd.get(`adj_${k}`) || 0)])) : {};
    const pid = id || uid();
    if (!write(d => { Object.assign(d.players[pid] ??= { gp: 0, g: 0, a: 0, og: 0 }, { name, no, pos }, adj); }, `${id ? "Cập nhật" : "Thêm"} cầu thủ ${name}`)) return;
    toast("Đã lưu", "success");
    if (id) backSheet(); else closeSheet();
  },
};
