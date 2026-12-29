// Chi tiết buổi đá, đăng ký, nhập kết quả
import { SCHEDULE, REGISTRATION, TEAM, POSITIONS } from "../config.js";
import { state, setRegistration, setRegistrationAdmin, setCancelled, setEventResult, flush, pendingCount, tgNotify, zaloNotify } from "../db.js";
import { isAdmin, myPid } from "../auth.js";
import { icon, avatar, pname, openSheet, refreshSheet, backSheet, closeSheet, sheetHead, confirmDialog, toast, write, ui, bus, busyBtn } from "../ui.js";
import { esc, fmtDate, fmtTime } from "../utils.js";
import { evt, status, hasScore, result, regPosition, regLists, regOf, regOpen, regNotYet, kickoff, mvpOf, matchPoints, keepersOf, matchPos, keptClean, byNameId, STAT_KEYS } from "../domain.js";
import { pointsRule, statusChip, regActions, crest, nightBg, squad, posChips, slotBar, STATS, fmtDeadline, fmtRegOpen } from "./shared.js";
import { openLogin } from "./account.js";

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
    const score = hasScore(e) ? `<div class="es-score"><b>${e.us}</b><span>:</span><b>${e.them}</b></div>` : `<div class="es-score vs">${SCHEDULE.time}</div>`;
    return `${sheetHead("Chi tiết trận đấu", fmtDate(k))}
    <div class="es-board ${st} ${hasScore(e) ? `r-${result(e)}` : ""}">${nightBg}
      <div class="es-teams">
        <div class="team">${crest("us")}<b>${esc(TEAM.short)}</b></div>
        ${score}
        <div class="team">${crest("them")}<b>${esc(SCHEDULE.opponent)}</b></div>
      </div>
      <div class="es-meta">${statusChip(k)}<span>${icon("pin", 14)} ${esc(SCHEDULE.venue)}</span></div>
    </div>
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
  const cards = arr => squad(arr.map(x => x.id), { me: myPid(), sub: (_, i) => arr[i].t ? fmtTime(arr[i].t) : "", tag: (_, i) => `<i class="sq-n">${i + 1}</i>` });
  return `<div class="sheet-section"><h4><span>Đăng ký</span><span>${regNotYet(k) ? `Mở từ ${fmtRegOpen(k)}` : `Hạn chót ${fmtDeadline(k)}`}</span></h4><div class="card">${regActions(k)}</div></div>
    <div class="sheet-section"><h4><span>Chính thức</span><span>${l.confirmed.length}/${max}</span></h4>
      <div class="es-slots">${slotBar(l.confirmed.length)}</div>
      ${l.confirmed.length ? cards(l.confirmed) : `<div class="card empty">Chưa có ai đăng ký.</div>`}</div>
    ${l.waitlist.length ? `<div class="sheet-section"><h4><span>Danh sách chờ</span><span>${l.waitlist.length}</span></h4>
      ${cards(l.waitlist)}<p class="mute sm">Có người báo nghỉ sẽ tự động được đôn lên theo thứ tự.</p></div>` : ""}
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
  const names = (ids, n = () => 0) => ids.length ? `<div class="pills">${ids.map(id => `<span class="pill">${avatar(id, 24)}${pname(id)}${n(id) > 1 ? ` <span class="times">×${n(id)}</span>` : ""}</span>`).join("")}</div>` : "";
  const by = s => names(pl.filter(([, x]) => +x[s] > 0).sort((a, b) => b[1][s] - a[1][s]).map(([id]) => id), id => +e.pl[id][s]);
  const items = [["g", "ball", "Ghi bàn", by("g")], ["a", "boot", "Kiến tạo", by("a")], ["og", "ball", "Phản lưới", by("og")],
    ["potm", "hand", "Thủ môn", names(keepersOf(e))], ["cs", "shield", "Giữ sạch lưới", names(pl.map(([id]) => id).filter(id => keptClean(e, id)))]]
    .map(([c, ic, t, v]) => v ? `<div class="ev st-${c}"><span class="ev-ic">${icon(ic, 17)}</span><div class="grow"><span>${t}</span>${v}</div></div>` : "").join("");
  const mvp = mvps.length ? `<div class="es-mvp"><span class="es-faces">${mvps.map(id => avatar(id, 54)).join("")}</span>
    <div class="grow"><small>${icon("star", 14)} MVP${mvps.length > 1 ? " · đồng hạng" : ""}</small><b>${mvps.map(pname).join(", ")}</b></div>
    <span class="es-pts"><b>${matchPoints(e, mvps[0])}</b>điểm</span></div>` : "";
  // Điểm cao đứng trước
  const ids = pl.map(([id]) => id).sort((a, b) => matchPoints(e, b) - matchPoints(e, a) || byNameId(a, b));
  return `<div class="sheet-section"><h4>Diễn biến</h4>${mvp}${items ? `<div class="evs">${items}</div>` : ""}${mvp || items ? "" : `<div class="card empty">Chưa nhập chi tiết.</div>`}</div>
    <div class="sheet-section"><h4><span>Ra sân</span><span>${pl.length} người</span></h4>
      ${pl.length ? squad(ids, { me: myPid(), pos: id => matchPos(e, id), sub: id => POSITIONS[matchPos(e, id)] || "", tag: id => `<b class="sq-pt">${matchPoints(e, id)}đ</b>` }) : `<div class="card empty">Chưa điểm danh.</div>`}</div>`;
}

// Ô số có nút trừ / cộng (action "step"), vẫn gõ tay được
const stepper = (name, v, max, attrs = "") => `<span class="stp"><button type="button" data-act="step" data-d="-1" aria-label="Bớt">${icon("minus", 16)}</button>
  <input class="n" name="${name}" type="number" inputmode="numeric" min="0" max="${max}" value="${v}" ${attrs}><button type="button" data-act="step" data-d="1" aria-label="Thêm">${icon("plus", 16)}</button></span>`;

function resultSheet(k) {
  return () => {
    const e = evt(k), conf = regLists(k).confirmed.map(x => x.id);
    const order = [...new Set([...conf, ...Object.keys(e.pl || {}).filter(id => state.data.players[id]), ...Object.keys(state.data.players).sort(byNameId)])];
    // Chưa nhập lần nào thì tick sẵn những người đã chốt đăng ký
    const played = id => entered(e) ? !!e.pl?.[id] : conf.includes(id);
    const num = (id, s, x) => `<div class="pr-s st-${s}"><span>${icon(STATS[s].ic, 14)}${STATS[s].label}</span>${stepper(`${s}_${id}`, x?.[s] || 0, 20, `aria-label="${STATS[s].label} của ${pname(id)}"`)}</div>`;
    const side = (s, name, v) => `<div class="team">${crest(s)}<b>${esc(name)}</b>${stepper(s, hasScore(e) ? v : "", 99, `placeholder="–" aria-label="Bàn thắng của ${esc(name)}"`)}</div>`;
    return `<form data-form="saveResult" data-k="${k}">
    ${sheetHead("Kết quả trận", fmtDate(k))}
    <div class="es-board edit">${nightBg}
      <div class="es-teams">${side("us", TEAM.short, e.us)}<span class="es-colon">:</span>${side("them", SCHEDULE.opponent, e.them)}</div>
    </div>
    <div class="sheet-section">
      <h4><span>Cầu thủ ra sân</span><span>chạm tên để bật / tắt</span></h4>
      <div class="pl-table">
        ${order.map(id => { const x = e.pl?.[id], p = matchPos(e, id); return `<div class="r rc-${p}">
          <div class="pr-h"><label><input type="checkbox" name="pl_${id}" value="${id}" data-change="togglePl" ${played(id) ? "checked" : ""}>${avatar(id, 34)}<span class="ellipsis">${pname(id)}</span></label>${posChips(`pos_${id}`, p, "pickPos")}</div>
          <div class="pr-b">${STAT_KEYS.map(s => num(id, s, x)).join("")}</div></div>`; }).join("")}
      </div>
      <p class="mute sm">Người trong danh sách chốt được bật sẵn, ai không đá thì tắt đi. Vị trí chỉ tính cho trận này, hồ sơ không đổi. Điểm và MVP tự tính:</p>
      ${pointsRule()}
    </div>
    <div class="sheet-section"><label class="field">Ghi chú<input name="note" maxlength="120" value="${esc(e.note || "")}" placeholder="VD: mưa to, thiếu người…"></label></div>
    <div class="sheet-actions sticky"><button class="btn primary block" type="submit">Lưu kết quả</button></div>
    </form>`;
  };
}

const REG_OPTS = [["yes", "Đi", "check"], ["no", "Nghỉ", "x"], ["none", "Chưa báo", "minus"]];
function manageRegSheet(k) {
  return () => {
    const l = regLists(k), max = REGISTRATION.maxPlayers, ids = Object.keys(state.data.players).sort(byNameId);
    const note = id => { const p = regPosition(k, id), v = regOf(k, id); return p ? (p.list === "confirmed" ? `Đã chốt · #${p.i + 1}` : `Đang chờ · #${p.i + 1}`) : v === "no" ? "Báo nghỉ" : "Chưa báo"; };
    const cell = (c, n, t) => `<span class="${c}"><b>${n}</b>${t}</span>`;
    return `${sheetHead("Quản lý đăng ký", fmtDate(k))}
    <div class="es-board mr-top">${nightBg}
      <div class="mr-sum">${cell("yes", `${l.confirmed.length}<i>/${max}</i>`, "Đã chốt")}${cell("wait", l.waitlist.length, "Đang chờ")}${cell("no", l.out.length, "Báo nghỉ")}${cell("", l.none.length, "Chưa báo")}</div>
      ${slotBar(l.confirmed.length)}
    </div>
    <div class="mr-list">${ids.map(id => {
      const v = regOf(k, id) || "none", wait = regPosition(k, id)?.list === "waitlist";
      return `<div class="mr ${wait ? "wait" : v}">${avatar(id, 38)}<div class="grow"><b class="ellipsis">${pname(id)}</b><span>${note(id)}</span></div>
        <div class="mini-seg">${REG_OPTS.map(([x, t, ic]) =>
          `<button class="${v === x ? `on ${x}` : ""}" data-act="setReg" data-k="${k}" data-pid="${id}" data-v="${x}" aria-label="${t}" title="${t}" aria-pressed="${v === x}">${icon(ic, 17)}</button>`).join("")}</div></div>`;
    }).join("")}</div>`;
  };
}

export const openEvent = k => openSheet(eventSheet(k));

// Cờ chống chạy chồng của toggleCancel (xem chú thích trong hàm).
let cancelBusy = false;

export const actions = {
  openEvent({ k }) { openEvent(k); },
  editResult({ k }) { if (isAdmin()) openSheet(resultSheet(k)); },
  // Nút cộng / trừ cạnh ô số. Tỉ số đang trống thì lần bấm đầu điền luôn 0 cho đội còn lại
  step({ d }, el) {
    const inp = el.parentElement.querySelector("input"), blank = inp.value === "" && ["us", "them"].includes(inp.name);
    inp.value = Math.max(+inp.min, Math.min(+inp.max, (+inp.value || 0) + +d));
    if (blank) for (const s of ["us", "them"]) { const o = inp.form.elements[s]; if (o && o.value === "") o.value = 0; }
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  },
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
    if (!cancelled && !(await confirmDialog({ title: "Huỷ trận đấu?", message: `${fmtDate(k)} sẽ được đánh dấu huỷ. Danh sách đăng ký vẫn được giữ.`, ok: "Huỷ trận đấu", danger: true, ic: "calendar" }))) return;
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
  // Viền hàng đổi theo vị trí vừa chọn
  pickPos(el) { el.closest(".r").className = `r rc-${el.value}`; },
  // Tắt ra sân thì các ô số bị ẩn, phải đưa về 0 (saveResult coi người có bàn là có đá). Bật lại thì trả số cũ
  togglePl(el) {
    for (const n of el.closest(".r").querySelectorAll("input.n")) {
      if (el.checked) n.value = n.dataset.old || n.value;
      else { n.dataset.old = n.value; n.value = 0; }
    }
  },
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
