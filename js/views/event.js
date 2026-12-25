// Chi tiết buổi đá, đăng ký, nhập kết quả
import { SCHEDULE, REGISTRATION, TEAM, POSITIONS } from "../config.js";
import { state, setRegistration, setRegistrationAdmin, setCancelled, setEventResult, flush, pendingCount, tgNotify, zaloNotify } from "../db.js";
import { isAdmin, myPid } from "../auth.js";
import { icon, avatar, pname, posBadge, openSheet, refreshSheet, backSheet, closeSheet, sheetHead, confirmDialog, toast, write, ui, bus, busyBtn } from "../ui.js";
import { esc, fmtDate, fmtTime } from "../utils.js";
import { evt, status, hasScore, regLists, regOf, regOpen, regNotYet, kickoff, mvpOf, matchPoints, keepersOf, matchPos, keptClean, byNameId, STAT_KEYS } from "../domain.js";
import { pointsRule, statusChip, regActions, crest, fmtDeadline, fmtRegOpen } from "./shared.js";
import { openLogin } from "./account.js";

const pos = id => state.data.players[id]?.pos;
// Đã từng lưu kết quả hoặc điểm danh cho trận này
const entered = e => hasScore(e) || Object.keys(e.pl || {}).length > 0;
const pills = (arr, cls = "") => `<div class="pills">${arr.map(x => `<span class="pill ${cls}">${avatar(x.id, 24)}${pname(x.id)}</span>`).join("")}</div>`;

function eventSheet(k) {
  return () => {
    const e = evt(k), st = status(k), admin = isAdmin();
    // Buổi đã huỷ và đã qua giờ đá thì không còn nút nào — đừng để lại khung rỗng
    const acts = [
      admin && st !== "upcoming" && st !== "cancelled" ? `<button class="btn primary" data-act="editResult" data-k="${k}">${icon("edit", 18)} ${hasScore(e) ? "Sửa kết quả" : "Nhập kết quả"}</button>` : "",
      st !== "cancelled" ? `<button class="btn" data-act="gotoLineup" data-k="${k}">${icon("pitch", 18)} Đội hình</button>` : "",
      admin ? cancelBtn(k) : "",
    ].join("");
    const score = hasScore(e)
      ? `<div class="es-score"><b>${e.us}</b><span>:</span><b>${e.them}</b></div>`
      : `<div class="es-score vs">${SCHEDULE.time}</div>`;
    return `${sheetHead("Chi tiết trận đấu", fmtDate(k))}
    <div class="es-board">
      <div class="team">${crest("us")}<b>${esc(TEAM.short)}</b></div>
      ${score}
      <div class="team">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></div>
    </div>
    <div class="es-meta">${statusChip(k)}<span>${icon("pin", 15)} ${esc(SCHEDULE.venue)}</span></div>
    ${e.note ? `<p class="note">${esc(e.note)}</p>` : ""}
    ${st === "upcoming" ? regSection(k) : st === "cancelled" ? cancelledDetail(k) : resultDetail(k)}
    ${acts ? `<div class="sheet-actions">${acts}</div>` : ""}`;
  };
}

/* Huỷ / Khôi phục: chỉ HLV Trưởng, và chỉ khi buổi còn chưa tới giờ bóng lăn.
   - chưa huỷ + chưa đá (status "upcoming") → Huỷ buổi
   - đã huỷ + chưa tới kickoff → Khôi phục buổi
   Qua giờ đá rồi thì không còn nút nào: buổi đã đá / đã huỷ là lịch sử, không lật lại. */
const canToggleCancel = k => evt(k).cancelled ? Date.now() < kickoff(k) : status(k) === "upcoming";

function cancelBtn(k) {
  if (!canToggleCancel(k)) return "";
  return evt(k).cancelled
    ? `<button class="btn" data-act="toggleCancel" data-k="${k}">${icon("undo", 18)} Khôi phục trận đấu</button>`
    : `<button class="btn danger-ghost" data-act="toggleCancel" data-k="${k}">${icon("x", 18)} Huỷ trận đấu</button>`;
}

function regSection(k) {
  const l = regLists(k), max = REGISTRATION.maxPlayers;
  const row = (x, i) => `<div class="li"><span class="idx">${i + 1}</span>${avatar(x.id, 34)}
    <div class="grow"><b>${pname(x.id)}${x.id === myPid() ? ` <span class="me-tag">Bạn</span>` : ""}</b><span class="mute sm">${x.t ? `Đăng ký lúc ${fmtTime(x.t)}` : ""}</span></div>${posBadge(pos(x.id))}</div>`;
  return `<div class="sheet-section"><h4><span>Đăng ký</span><span>${regNotYet(k) ? `Mở từ ${fmtRegOpen(k)}` : `Hạn chót ${fmtDeadline(k)}`}</span></h4><div class="card">${regActions(k)}</div></div>
    <div class="sheet-section"><h4><span>Chính thức</span><span>${l.confirmed.length}/${max}</span></h4>
      ${l.confirmed.length ? `<div class="list">${l.confirmed.map(row).join("")}</div>` : `<div class="card empty">Chưa có ai đăng ký.</div>`}</div>
    ${l.waitlist.length ? `<div class="sheet-section"><h4><span>Danh sách chờ</span><span>${l.waitlist.length}</span></h4>
      <div class="list">${l.waitlist.map(row).join("")}</div><p class="mute sm">Có người báo nghỉ sẽ tự động được đôn lên theo thứ tự.</p></div>` : ""}
    ${l.out.length ? `<div class="sheet-section"><h4><span>Báo nghỉ</span><span>${l.out.length}</span></h4>${pills(l.out)}</div>` : ""}
    ${l.none.length ? `<div class="sheet-section"><h4><span>Chưa báo</span><span>${l.none.length}</span></h4>${pills(l.none, "dim")}</div>` : ""}`;
}

/* Buổi đã huỷ: mọi vai trò đều CHỈ xem lại danh sách đăng ký trước khi huỷ.
   Không có nút đăng ký (regActions trả "" khi cancelled) và không có kết quả để hiện. */
function cancelledDetail(k) {
  const l = regLists(k);
  const sec = (title, arr, cls = "") => arr.length
    ? `<div class="sheet-section"><h4><span>${title}</span><span>${arr.length}</span></h4>${pills(arr, cls)}</div>` : "";
  return sec("Đã chốt", l.confirmed) + sec("Danh sách chờ", l.waitlist, "dim") + sec("Báo nghỉ", l.out, "dim")
    || `<div class="sheet-section"><div class="card empty">Không có ai đăng ký trận đấu này.</div></div>`;
}

function resultDetail(k) {
  const e = evt(k), pl = Object.entries(e.pl || {}).filter(([id]) => state.data.players[id]);
  const mvps = mvpOf(e);
  const list = s => pl.filter(([, x]) => +x[s] > 0).map(([id, x]) => `${pname(id)}${x[s] > 1 ? ` <span class="times">×${x[s]}</span>` : ""}`).join(", ");
  const clean = pl.filter(([id]) => keptClean(e, id)).map(([id]) => pname(id)).join(", ");
  const text = { cs: clean, gk: keepersOf(e).map(pname).join(", ") };
  const items = [["hand", "Thủ môn", "gk", "#ca8a04"], ["ball", "Ghi bàn", "g", "#e11d48"], ["target", "Kiến tạo", "a", "#2563eb"], ["undo", "Phản lưới", "og", "#64748b"], ["shield", "Giữ sạch lưới", "cs", "#16a34a"]]
    .map(([ic, t, s, c]) => { const v = text[s] ?? list(s); return v ? `<div class="li"><span class="lic" style="color:${c};background:${c}1a">${icon(ic, 16)}</span><div class="grow"><span class="mute sm">${t}</span><div>${v}</div></div></div>` : ""; })
    .join("");
  const mvpRow = mvps.length ? `<div class="li mvp-row"><span class="lic" style="color:#ca8a04;background:#eab3081f">${icon("star", 16)}</span>
    <div class="grow"><span class="mute sm">MVP${mvps.length > 1 ? " (đồng hạng)" : ""} · ${matchPoints(e, mvps[0])} điểm</span><div><b>${mvps.map(pname).join(", ")}</b></div></div></div>` : "";
  return `<div class="sheet-section"><h4>Diễn biến</h4>${mvpRow || items ? `<div class="list">${mvpRow}${items}</div>` : `<div class="card empty">Chưa nhập chi tiết.</div>`}</div>
    <div class="sheet-section"><h4><span>Ra sân</span><span>${pl.length}</span></h4>
      ${pl.length ? `<div class="pills">${pl.map(([id]) => `<span class="pill">${avatar(id, 24)}${pname(id)}</span>`).join("")}</div>` : `<div class="card empty">Chưa điểm danh.</div>`}</div>`;
}

function resultSheet(k) {
  return () => {
    const e = evt(k), conf = regLists(k).confirmed.map(x => x.id);
    const order = [...new Set([...conf, ...Object.keys(e.pl || {}).filter(id => state.data.players[id]), ...Object.keys(state.data.players).sort(byNameId)])];
    // Chưa nhập lần nào thì tick sẵn những người đã chốt đăng ký
    const played = id => entered(e) ? !!e.pl?.[id] : conf.includes(id);
    // Trận đã lưu thì hiện vị trí đã chốt, chưa lưu thì điền sẵn theo hồ sơ
    const posSel = id => { const v = matchPos(e, id); return `<select name="pos_${id}" data-change="pickPos" data-pid="${id}" aria-label="Vị trí của ${pname(id)}">
      ${[["—", "Chưa chọn"], ...Object.entries(POSITIONS)].map(([p, t]) => `<option value="${p}" ${p === v ? "selected" : ""}>${t}</option>`).join("")}</select>`; };
    const n = (name, v) => `<input class="n" name="${name}" type="number" inputmode="numeric" min="0" max="20" value="${v || 0}">`;
    return `<form data-form="saveResult" data-k="${k}">
    ${sheetHead("Kết quả trận", fmtDate(k))}
    <div class="score-input">
      <label>${esc(TEAM.short)}<input name="us" type="number" inputmode="numeric" min="0" max="99" value="${hasScore(e) ? e.us : ""}" placeholder="0"></label>
      <span>:</span>
      <label>${esc(SCHEDULE.opponent)}<input name="them" type="number" inputmode="numeric" min="0" max="99" value="${hasScore(e) ? e.them : ""}" placeholder="0"></label>
    </div>
    <div class="sheet-section">
      <h4><span>Cầu thủ ra sân</span></h4>
      <div class="list pl-table">
        <div class="head"><span>Cầu thủ</span><span>Bàn</span><span>KT</span><span>PL</span></div>
        ${order.map(id => { const x = e.pl?.[id]; return `<div class="r">
          <label><input type="checkbox" name="pl_${id}" value="${id}" ${played(id) ? "checked" : ""}>${avatar(id, 28)}<span>${pname(id)}</span></label>${posSel(id)}
          ${n(`g_${id}`, x?.g)}${n(`a_${id}`, x?.a)}${n(`og_${id}`, x?.og)}</div>`; }).join("")}
      </div>
      <p class="mute sm">Đã tick sẵn người trong danh sách chốt, ai không đá thì bỏ tick. PL = phản lưới nhà. Đổi vị trí hoặc nhập số bàn/kiến tạo sẽ tự tick ra sân. Vị trí chỉ tính cho trận này, hồ sơ không đổi. Điểm và MVP tự tính:</p>
      ${pointsRule()}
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

// Cờ chống chạy chồng của toggleCancel (xem chú thích trong hàm).
let cancelBusy = false;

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
    if (!write(setRegistration(k, pid, v, t, `${state.data.players[pid]?.name} ${v === "yes" ? "đăng ký đi" : "báo nghỉ"} ${k}`))) return;
    toast(v === "yes" ? "Đã đăng ký đi đá" : "Đã báo nghỉ", "success");
    refreshSheet();
  },

  setReg({ k, pid, v }) {
    if (!isAdmin() || (regOf(k, pid) || "none") === v) return;
    const t = Date.now();
    write(setRegistrationAdmin(k, pid, v, t, `HLV Trưởng cập nhật đăng ký ${k}`));
    refreshSheet();
  },

  async toggleCancel({ k }, el) {
    if (!isAdmin() || !canToggleCancel(k) || cancelBusy) return;
    const cancelled = !!evt(k).cancelled;
    if (!cancelled && !(await confirmDialog({ title: "Huỷ trận đấu?", message: `${fmtDate(k)} sẽ được đánh dấu huỷ. Danh sách đăng ký vẫn được giữ.`, ok: "Huỷ trận đấu", danger: true }))) return;
    // Khoá nút VÀ cờ cancelBusy suốt cả lượt (lưu + gửi tin): function gửi tin xoá sổ
    // zalo_sent của buổi đó rồi mới gửi, nên hai lượt chồng nhau (kể cả huỷ rồi khôi phục
    // bấm liền, vì sau khi lưu nút đổi thành "Khôi phục" không cần xác nhận) sẽ xoá sổ của
    // nhau và cầu thủ nhận tin trùng, tốn hạn ngạch. Nút bị vẽ lại thành node mới nên
    // busyBtn một mình không đủ — cờ module mới chặn được.
    cancelBusy = true;
    try {
      await busyBtn(el, async () => {
        let notify;
        if (!write(setCancelled(k, !cancelled, `${cancelled ? "Khôi phục" : "Huỷ"} trận đấu ${k}`))) return refreshSheet();
        // flush() TRƯỚC khi gọi bot: setCancelled đi qua hàng đợi debounce 700ms của
        // js/supabase.js, mà function đọc lại events để dựng thẻ — không chờ ghi xong
        // thì tin "khôi phục" vẫn kèm dòng "Trận đã bị huỷ".
        // flush() KHÔNG ném khi ghi lỗi (chỉ đặt state.sync = "error") và trả về sớm nếu
        // đang có lượt khác chạy. Nên chỉ coi là đã ghi khi hàng đợi trống hẳn
        // (pendingCount() === 0, tính cả lượt đang chạy) VÀ không ở trạng thái lỗi — nếu
        // không, cả đội nhận tin "huỷ" kèm thẻ chưa huỷ và còn nút Đi.
        for (let i = 0; i < 6 && pendingCount() > 0 && state.sync !== "error"; i++) {
          await flush();
          if (pendingCount() > 0 && state.sync !== "error") await new Promise(r => setTimeout(r, 400));
        }
        if (pendingCount() > 0 || state.sync === "error")
          toast("Đã đổi trên máy nhưng chưa đồng bộ được nên chưa báo cho đội qua Telegram/Zalo", "error");
        else {
          // Chưa await ở đây: tin nhắn không được chặn điều hướng (đợi ở cuối, khi đã điều hướng xong).
          // Lỗi thì nói rõ là "đã lưu nhưng chưa gửi được", không phải "lưu thất bại".
          // allSettled + gộp MỘT toast: 2 bot hỏng cùng lúc mà bắn 2 toast thì chồng lên nhau.
          const kind = cancelled ? "restored" : "cancelled";
          notify = Promise.allSettled([tgNotify(k, kind), zaloNotify(k, kind)]).then(rs => {
            const bad = rs.map((r, i) => r.status === "rejected" ? `${["Telegram", "Zalo"][i]} (${r.reason?.message || "lỗi"})` : "")
              .filter(Boolean);
            if (bad.length) return toast(`Đã lưu, nhưng chưa gửi được thông báo: ${bad.join("; ")}`, "error");
            // Zalo trả 200 kể cả khi dừng giữa chừng (sự cố/hết quota) hoặc không tới ai: coi
            // thành công là sai — HLV phải biết đội CHƯA được báo trận đã đổi. Không ai liên
            // kết Zalo (linked = 0) thì không phải lỗi.
            const z = rs[1].value;
            if (z && (z.outage || z.quota || (z.linked > 0 && !z.sent)))
              toast("Đã lưu trận, nhưng chưa báo được cho cả đội qua Zalo" + (z.sent ? ` (mới tới ${z.sent}/${z.linked} người)` : ""), "error");
          });
        }
        // Buổi vừa đổi trạng thái không còn nằm trong tab đang mở: đóng sheet rồi nhảy sang
        // tab chứa nó. Khôi phục luôn về "Sắp tới" vì chỉ khôi phục được buổi chưa tới giờ đá.
        ui.schedTab = cancelled ? "upcoming" : "cancelled";
        closeSheet();
        bus.go("schedule");
        await notify;
      }, cancelled ? "Đang khôi phục…" : "Đang huỷ…");
    } finally { cancelBusy = false; }
  },
};

export const changes = {
  // Đã chỉnh vị trí cho trận này thì chắc chắn có ra sân
  pickPos(el) { el.form.elements[`pl_${el.dataset.pid}`].checked = true; },
};

export const forms = {
  saveResult(fd, f) {
    if (!isAdmin()) return;
    const k = f.dataset.k, us = String(fd.get("us") ?? "").trim(), them = String(fd.get("them") ?? "").trim();
    if ((us === "") !== (them === "")) return toast("Nhập đủ tỉ số của hai đội", "error");
    // Danh sách ra sân được tick sẵn, nên lưu khi chưa có tỉ số sẽ vô tình tính là trận đã đá
    if (us === "" && !entered(evt(k))) return toast("Nhập tỉ số trước khi lưu", "error");
    const clamp = (v, max) => Math.max(0, Math.min(max, Math.trunc(+v || 0)));
    const pl = {};
    for (const id of Object.keys(state.data.players)) {
      const x = Object.fromEntries(STAT_KEYS.map(s => [s, clamp(fd.get(`${s}_${id}`), 20)]));
      if (fd.get(`pl_${id}`) || STAT_KEYS.some(s => x[s])) pl[id] = { ...x, pos: POSITIONS[fd.get(`pos_${id}`)] ? fd.get(`pos_${id}`) : "—" };
    }
    const note = String(fd.get("note") || "").trim().slice(0, 120);
    // us === "" nghĩa là chưa đá → truyền null để ghi NULL, không được ghi 0
    const su = us === "" ? null : clamp(us, 99), st = us === "" ? null : clamp(them, 99);
    if (!write(setEventResult(k, su, st, note, pl, `Cập nhật kết quả ${k}`))) return;
    toast("Đã lưu kết quả", "success");
    backSheet();
  },
};
