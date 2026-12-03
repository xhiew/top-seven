// Chi tiết buổi đá, đăng ký, nhập kết quả
import { SCHEDULE, REGISTRATION, TEAM, MVP_POINTS } from "../config.js";
import { state } from "../store.js";
import { isAdmin, myPid } from "../auth.js";
import { icon, avatar, pname, posBadge, openSheet, refreshSheet, backSheet, closeSheet, sheetHead, confirmDialog, toast, write, ui, bus } from "../ui.js";
import { esc, fmtDate, fmtTime } from "../utils.js";
import { evt, ensureEvt, status, hasScore, regLists, regOf, regOpen, regNotYet, mvpOf, mvpScore, byNameId, STAT_KEYS } from "../domain.js";
import { statusChip, regActions, crest, fmtDeadline, fmtRegOpen } from "./shared.js";
import { openLogin } from "./account.js";

const pos = id => state.data.players[id]?.pos;

function eventSheet(k) {
  return () => {
    const e = evt(k), st = status(k), admin = isAdmin();
    const score = hasScore(e)
      ? `<div class="es-score"><b>${e.us}</b><span>:</span><b>${e.them}</b></div>`
      : `<div class="es-score vs">${SCHEDULE.time}</div>`;
    return `${sheetHead("Chi tiết buổi đá", fmtDate(k))}
    <div class="es-board">
      <div class="team">${crest("us")}<b>${esc(TEAM.short)}</b></div>
      ${score}
      <div class="team">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></div>
    </div>
    <div class="es-meta">${statusChip(k)}<span>${icon("pin", 15)} ${esc(SCHEDULE.venue)}</span></div>
    ${e.note ? `<p class="note">${esc(e.note)}</p>` : ""}
    ${st === "upcoming" ? regSection(k) : st !== "cancelled" ? resultDetail(k) : ""}
    <div class="sheet-actions">
      ${admin && st !== "upcoming" && st !== "cancelled" ? `<button class="btn primary" data-act="editResult" data-k="${k}">${icon("edit", 18)} ${hasScore(e) ? "Sửa kết quả" : "Nhập kết quả"}</button>` : ""}
      ${st !== "cancelled" ? `<button class="btn" data-act="gotoLineup" data-k="${k}">${icon("pitch", 18)} Đội hình</button>` : ""}
      ${admin ? `<button class="btn ${e.cancelled ? "" : "danger-ghost"}" data-act="toggleCancel" data-k="${k}">${icon(e.cancelled ? "undo" : "x", 18)} ${e.cancelled ? "Khôi phục buổi" : "Huỷ buổi"}</button>` : ""}
    </div>`;
  };
}

function regSection(k) {
  const l = regLists(k), max = REGISTRATION.maxPlayers;
  const row = (x, i) => `<div class="li"><span class="idx">${i + 1}</span>${avatar(x.id, 34)}
    <div class="grow"><b>${pname(x.id)}${x.id === myPid() ? ` <span class="me-tag">Bạn</span>` : ""}</b><span class="mute sm">${x.t ? `Đăng ký lúc ${fmtTime(x.t)}` : ""}</span></div>${posBadge(pos(x.id))}</div>`;
  const pills = (arr, cls = "") => `<div class="pills">${arr.map(x => `<span class="pill ${cls}">${avatar(x.id, 24)}${pname(x.id)}</span>`).join("")}</div>`;
  return `<div class="sheet-section"><h4><span>Đăng ký</span><span>${regNotYet(k) ? `Mở từ ${fmtRegOpen(k)}` : `Hạn chót ${fmtDeadline(k)}`}</span></h4><div class="card">${regActions(k)}</div></div>
    <div class="sheet-section"><h4><span>Chính thức</span><span>${l.confirmed.length}/${max}</span></h4>
      ${l.confirmed.length ? `<div class="list">${l.confirmed.map(row).join("")}</div>` : `<div class="card empty">Chưa có ai đăng ký.</div>`}</div>
    ${l.waitlist.length ? `<div class="sheet-section"><h4><span>Danh sách chờ</span><span>${l.waitlist.length}</span></h4>
      <div class="list">${l.waitlist.map(row).join("")}</div><p class="mute sm">Có người báo nghỉ sẽ tự động được đôn lên theo thứ tự.</p></div>` : ""}
    ${l.out.length ? `<div class="sheet-section"><h4><span>Báo nghỉ</span><span>${l.out.length}</span></h4>${pills(l.out)}</div>` : ""}
    ${l.none.length ? `<div class="sheet-section"><h4><span>Chưa báo</span><span>${l.none.length}</span></h4>${pills(l.none, "dim")}</div>` : ""}`;
}

function resultDetail(k) {
  const e = evt(k), pl = Object.entries(e.pl || {}).filter(([id]) => state.data.players[id]);
  const mvps = mvpOf(e);
  const list = s => pl.filter(([, x]) => +x[s] > 0).map(([id, x]) => `${pname(id)}${x[s] > 1 ? ` <span class="times">×${x[s]}</span>` : ""}`).join(", ");
  const items = [["ball", "Ghi bàn", "g", "#e11d48"], ["target", "Kiến tạo", "a", "#2563eb"], ["undo", "Phản lưới", "og", "#64748b"]]
    .map(([ic, t, s, c]) => { const v = list(s); return v ? `<div class="li"><span class="lic" style="color:${c};background:${c}1a">${icon(ic, 16)}</span><div class="grow"><span class="mute sm">${t}</span><div>${v}</div></div></div>` : ""; })
    .join("");
  const mvpRow = mvps.length ? `<div class="li mvp-row"><span class="lic" style="color:#ca8a04;background:#eab3081f">${icon("star", 16)}</span>
    <div class="grow"><span class="mute sm">MVP${mvps.length > 1 ? " (đồng hạng)" : ""} · ${mvpScore(e.pl[mvps[0]])} điểm</span><div><b>${mvps.map(pname).join(", ")}</b></div></div></div>` : "";
  return `<div class="sheet-section"><h4>Diễn biến</h4>${mvpRow || items ? `<div class="list">${mvpRow}${items}</div>` : `<div class="card empty">Chưa nhập chi tiết.</div>`}</div>
    <div class="sheet-section"><h4><span>Ra sân</span><span>${pl.length}</span></h4>
      ${pl.length ? `<div class="pills">${pl.map(([id]) => `<span class="pill">${avatar(id, 24)}${pname(id)}</span>`).join("")}</div>` : `<div class="card empty">Chưa điểm danh.</div>`}</div>`;
}

function resultSheet(k) {
  return () => {
    const e = evt(k), conf = regLists(k).confirmed.map(x => x.id);
    const order = [...new Set([...conf, ...Object.keys(e.pl || {}).filter(id => state.data.players[id]), ...Object.keys(state.data.players).sort(byNameId)])];
    const n = (name, v) => `<input class="n" name="${name}" type="number" inputmode="numeric" min="0" max="20" value="${v || 0}">`;
    return `<form data-form="saveResult" data-k="${k}">
    ${sheetHead("Kết quả trận", fmtDate(k))}
    <div class="score-input">
      <label>${esc(TEAM.short)}<input name="us" type="number" inputmode="numeric" min="0" max="99" value="${hasScore(e) ? e.us : ""}" placeholder="0"></label>
      <span>:</span>
      <label>${esc(SCHEDULE.opponent)}<input name="them" type="number" inputmode="numeric" min="0" max="99" value="${hasScore(e) ? e.them : ""}" placeholder="0"></label>
    </div>
    <div class="sheet-section">
      <h4><span>Cầu thủ ra sân</span><button type="button" class="link" data-act="fillFromReg" data-k="${k}">Lấy từ danh sách chốt</button></h4>
      <div class="list pl-table">
        <div class="head"><span>Cầu thủ</span><span>Bàn</span><span>KT</span><span>PL</span></div>
        ${order.map(id => { const x = e.pl?.[id]; return `<div class="r">
          <label><input type="checkbox" name="pl_${id}" value="${id}" ${x ? "checked" : ""}>${avatar(id, 28)}<span>${pname(id)}</span></label>
          ${n(`g_${id}`, x?.g)}${n(`a_${id}`, x?.a)}${n(`og_${id}`, x?.og)}</div>`; }).join("")}
      </div>
      <p class="mute sm">PL = phản lưới nhà. Nhập số bàn/kiến tạo sẽ tự tick ra sân.<br>
        MVP tự tính: bàn ×${MVP_POINTS.g}, kiến tạo ×${MVP_POINTS.a}, phản lưới ×${MVP_POINTS.og}.</p>
    </div>
    <div class="sheet-section"><label class="field">Ghi chú<input name="note" maxlength="120" value="${esc(e.note || "")}" placeholder="VD: mưa to, thiếu người…"></label></div>
    <div class="sheet-actions sticky"><button class="btn primary block" type="submit">Lưu kết quả</button></div>
    </form>`;
  };
}

function manageRegSheet(k) {
  return () => {
    const l = regLists(k), ids = Object.keys(state.data.players).sort(byNameId);
    return `${sheetHead("Quản lý đăng ký", fmtDate(k))}
    <p class="mute sm">${l.confirmed.length}/${REGISTRATION.maxPlayers} chốt · ${l.waitlist.length} chờ · ${l.out.length} nghỉ · ${l.none.length} chưa báo</p>
    <div class="list">${ids.map(id => {
      const v = regOf(k, id) || "none";
      return `<div class="li">${avatar(id, 32)}<div class="grow"><b>${pname(id)}</b></div>
        <div class="mini-seg">${[["yes", "Đi"], ["no", "Nghỉ"], ["none", "—"]].map(([x, t]) =>
          `<button class="${v === x ? `on ${x}` : ""}" data-act="setReg" data-k="${k}" data-pid="${id}" data-v="${x}">${t}</button>`).join("")}</div></div>`;
    }).join("")}</div>`;
  };
}

export const openEvent = k => openSheet(eventSheet(k));

export const actions = {
  openEvent({ k }) { openEvent(k); },
  editResult({ k }) { if (isAdmin()) openSheet(resultSheet(k)); },
  manageReg({ k }) { if (isAdmin()) openSheet(manageRegSheet(k)); },
  gotoLineup({ k }) { ui.lineupDate = k; closeSheet(); bus.go("lineup"); },

  register({ k, v }) {
    const pid = myPid();
    if (!pid) return openLogin();
    if (!regOpen(k)) return toast(regNotYet(k) ? `Đăng ký mở từ ${fmtRegOpen(k)}` : "Đã hết hạn đăng ký", "error");
    if (regOf(k, pid) === v) return;
    const t = Date.now();
    if (!write(d => { (ensureEvt(d, k).reg ??= {})[pid] = { s: v, t }; }, `${state.data.players[pid]?.name} ${v === "yes" ? "đăng ký đi" : "báo nghỉ"} ${k}`)) return;
    toast(v === "yes" ? "Đã đăng ký đi đá" : "Đã báo nghỉ", "success");
    refreshSheet();
  },

  setReg({ k, pid, v }) {
    if (!isAdmin() || (regOf(k, pid) || "none") === v) return;
    const t = Date.now();
    write(d => {
      const reg = (ensureEvt(d, k).reg ??= {});
      if (v === "none") delete reg[pid];
      else reg[pid] = { s: v, t };
    }, `HLV Trưởng cập nhật đăng ký ${k}`);
    refreshSheet();
  },

  async toggleCancel({ k }) {
    if (!isAdmin()) return;
    const cancelled = !!evt(k).cancelled;
    if (!cancelled && !(await confirmDialog({ title: "Huỷ buổi đá?", message: `${fmtDate(k)} sẽ được đánh dấu huỷ. Danh sách đăng ký vẫn được giữ.`, ok: "Huỷ buổi", danger: true }))) return;
    write(d => { const e = ensureEvt(d, k); if (cancelled) delete e.cancelled; else e.cancelled = true; }, `${cancelled ? "Khôi phục" : "Huỷ"} buổi ${k}`);
    refreshSheet();
  },

  fillFromReg({ k }, el) {
    const form = el.closest("form"), conf = regLists(k).confirmed.map(x => x.id);
    if (!conf.length) return toast("Chưa có ai chốt đăng ký");
    conf.forEach(id => { const cb = form.querySelector(`input[name="pl_${id}"]`); if (cb) cb.checked = true; });
  },
};

export const forms = {
  saveResult(fd, f) {
    if (!isAdmin()) return;
    const k = f.dataset.k, us = String(fd.get("us") ?? "").trim(), them = String(fd.get("them") ?? "").trim();
    if ((us === "") !== (them === "")) return toast("Nhập đủ tỉ số của hai đội", "error");
    const clamp = (v, max) => Math.max(0, Math.min(max, Math.trunc(+v || 0)));
    const pl = {};
    for (const id of Object.keys(state.data.players)) {
      const x = Object.fromEntries(STAT_KEYS.map(s => [s, clamp(fd.get(`${s}_${id}`), 20)]));
      if (fd.get(`pl_${id}`) || STAT_KEYS.some(s => x[s])) pl[id] = x;
    }
    const note = String(fd.get("note") || "").trim().slice(0, 120);
    if (!write(d => {
      const e = ensureEvt(d, k);
      if (us === "") { delete e.us; delete e.them; } else { e.us = clamp(us, 99); e.them = clamp(them, 99); }
      e.pl = pl;
      if (note) e.note = note; else delete e.note;
    }, `Cập nhật kết quả ${k}`)) return;
    toast("Đã lưu kết quả", "success");
    backSheet();
  },
};
