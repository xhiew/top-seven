// Danh sách cầu thủ, hồ sơ cá nhân, thêm/sửa/xoá
import { SCHEDULE, POSITIONS, PIN_LEN } from "../config.js";
import { state, upsertPlayer, deletePlayer as dbDeletePlayer } from "../db.js";
import { isAdmin, myPid, canEditPlayer, hasAccount, defaultPinFor, canResetPin, pinStatus, myPinHint, changePin as authChangePin, adminSetPin } from "../auth.js";
import { icon, avatar, avatarUrl, avatarTint, pname, posBadge, openSheet, refreshSheet, backSheet, closeSheet, sheetHead, confirmDialog, toast, write, busyBtn, bus } from "../ui.js";
import { esc, uid, fmtShort, fromKey } from "../utils.js";
import { playerRows, statsFor, heldCount, pastDates, evt, hasScore, result, mvpOf, byName, leaderId, titlesOf, badgesOf, potmHolders, potyHolders } from "../domain.js";
import { cachedShades, loadShades, shadesOfHex } from "../avatar-color.js";
import { openCard, floatVars } from "./cards.js";
import { approach, stepCard, startSpace, spaceOn, setSpace } from "./space.js";
import { canOpenBadges } from "./badges.js";
import { STATS, statTile, medal, potmCase, potyCase, skeleton, empty, avatarEditor, previewableAvatar, resetAvatarMenu, nightBg, posChips } from "./shared.js";

export function renderPlayers() {
  if (!state.loaded) return skeleton();
  const me = myPid();
  const rows = playerRows().sort((a, b) => (parseInt(a.no) || 999) - (parseInt(b.no) || 999) || byName(a, b));
  const top = leaderId(rows), potm = potmHolders(), poty = potyHolders();
  // Nhãn giải đang giữ dưới avatar; giữ cả hai thì chung một nhãn
  const award = id => {
    const on = [poty.includes(id) && ["POTY", "Player of the Year"], potm.includes(id) && ["POTM", "Player of the Month"]].filter(Boolean);
    const full = on.map(x => x[1]).join(", ");
    return on.length ? `<span class="potm-tag ${poty.includes(id) ? "year" : ""}" title="${full}" aria-label="${full}">${icon(poty.includes(id) ? "rkCrown" : "rkMedal", 12)} ${on.map(x => x[0]).join(" · ")}</span>` : "";
  };
  const space = spaceOn() && rows.length > 0;
  const head = `<div class="page-head"><div><h1>Cầu thủ</h1><p>${rows.length} thành viên</p></div>
    <div class="row"><div class="seg pv">${[["space", "3D"], ["grid", "Lưới"]].map(([v, t]) => `<button class="${(v === "space") === space ? "on" : ""}" data-act="playersView" data-v="${v}" aria-pressed="${(v === "space") === space}">${t}</button>`).join("")}</div>
      ${me ? `<button class="btn" data-act="openBadges" data-id="${me}">${icon("trophy", 18)} Danh hiệu của tôi</button>` : ""}
      ${isAdmin() ? `<button class="btn primary" data-act="addPlayer">${icon("plus", 18)} Thêm cầu thủ</button>` : ""}</div></div>`;
  const cards = rows.map((p, i) => `<button class="pcard ${p.id === me ? "is-me" : ""} ${p.id === top ? "is-top" : ""} ${potm.includes(p.id) || poty.includes(p.id) ? "is-potm" : ""}" data-act="openPlayer" data-id="${p.id}" data-tint="${p.id}" style="${bannerStyle(p.id)};${floatVars(i)}">
      <span class="pc-float"><span class="pc-in">
        ${p.no ? `<span class="pc-no" aria-hidden="true">${esc(p.no)}</span>` : ""}
        <span class="pc-top">${posBadge(p.pos)}${p.id === me ? `<span class="me-tag">Bạn</span>` : ""}${p.id === top ? `<span class="top-tag">${icon("trophy", 12)} Top 1</span>` : ""}${p.streak > 1 ? `<span class="streak-tag" title="Chuỗi ra sân" aria-label="Chuỗi ra sân ${p.streak} trận">${icon("flame", 12)}${p.streak}</span>` : ""}</span>
        <span class="pc-av">${avatar(p.id, 76)}${award(p.id)}</span>
        <span class="nm">${esc(p.name)}</span>
        <span class="pst">${[["gp", p.played], ["g", p.g], ["a", p.a], ["mvp", p.mvp]].map(([k, v]) =>
        `<span class="st-${k} ${v ? "" : "zero"}" role="img" title="${STATS[k].label}" aria-label="${STATS[k].label}: ${v}">${icon(STATS[k].ic, 17)}<b>${v}</b></span>`).join("")}</span>
      </span></span>
    </button>`).join("");
  startSpace();
  if (!space) return `<div class="sp-grid"><div class="sp-sky" aria-hidden="true"><div class="sp-neb"></div><canvas></canvas></div>${head}<div class="pgrid">${cards || empty("Chưa có cầu thủ.")}</div></div>`;
  return `<div class="space">
    <div class="sp-neb" aria-hidden="true"></div><canvas aria-hidden="true"></canvas>
    <div class="sp-view"><div class="sp-world">${cards}</div></div>
    <div class="sp-hud sp-top">${head}</div>
    <div class="sp-hud sp-bot"><p>Vuốt hoặc cuộn để bay sâu vào trong</p>
      <div class="sp-nav"><button data-act="spaceStep" data-n="-1" aria-label="Thẻ trước">${icon("chevronLeft")}</button><b class="sp-now ellipsis"></b><button data-act="spaceStep" data-n="1" aria-label="Thẻ sau">${icon("chevronRight")}</button></div></div>
  </div>`;
}

const times = n => `<i>×</i>${n}`;
const statChips = x => {
  const on = ["g", "a", "og", "mvp"].filter(k => x[k]);
  return on.length ? `<span class="st-chips">${on.map(k => `<span class="st-chip st-${k}" title="${STATS[k].label}" aria-label="${STATS[k].label} ${x[k]}">${icon(STATS[k].ic, 14)}${k === "mvp" ? "MVP" : `<b>${times(x[k])}</b>`}</span>`).join("")}</span>` : `<span class="mute sm">Ra sân</span>`;
};

// Nền banner và thẻ cầu thủ ăn theo avatar. Ảnh phải tải về mới biết màu: lần đầu hiện xanh nhạt mặc định rồi
// chuyển dần sang màu ảnh, các lần sau đã có sẵn trong cache.
const bannerVars = c => c ? `--bn-a:${c[0]};--bn-b:${c[1]};--bn-ink:${c[2]}` : "";
export function bannerStyle(id) {
  const url = avatarUrl(id);
  if (!url) return bannerVars(shadesOfHex(avatarTint(id)));
  const hit = cachedShades(url);
  if (!hit) loadShades(url).then(c => {
    if (!c || avatarUrl(id) !== url) return;
    for (const el of document.querySelectorAll("[data-tint]")) {
      if (el.dataset.tint === id) ["--bn-a", "--bn-b", "--bn-ink"].forEach((v, i) => el.style.setProperty(v, c[i]));
    }
  });
  return bannerVars(hit);
}

// Chuỗi ra sân + danh hiệu đã có, chỉ ghi gọn; chi tiết nằm ở trang Danh hiệu của người đó
function honours(id, s) {
  const chips = [...titlesOf(id).map(t => ({ ...t, lead: true })), ...badgesOf(s).filter(b => b.n)];
  return `<div class="streak-card ${s.streak ? "" : "zero"}"><span class="sk-ic">${icon("flame", 26)}</span>
      <div class="grow"><b>${s.streak} trận</b><span>Chuỗi ra sân</span></div>
      <div class="sk-best"><b>${s.bestStreak}</b><span>Kỷ lục</span></div></div>
    ${potyCase(id)}
    ${potmCase(id)}
    <div class="sheet-section"><h4><span>Danh hiệu</span>${canOpenBadges(id) ? `<button class="link" data-act="openBadges" data-id="${id}">Xem tất cả ${icon("chevronRight", 16)}</button>` : ""}</h4>
      ${chips.length ? `<div class="titles">${chips.map((c, i) => `<span class="title-md" style="--i:${i}">${medal(c, 54)}<span>${c.name}</span></span>`).join("")}</div>` : `<div class="card empty">Chưa có danh hiệu nào.</div>`}</div>`;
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
    return `${sheetHead(esc(p.name), POSITIONS[p.pos] || "Cầu thủ")}
    <div class="profile-head" data-tint="${id}" style="${bannerStyle(id)}">${id === myPid() ? avatarEditor(id, 64, "left", true) : previewableAvatar(id, 64)}
      <div class="grow"><div class="row">${posBadge(p.pos)}<span class="pts"><b>${s.pts}</b> điểm</span></div>
        ${id === myPid() || canEditPlayer(id) ? `<div class="row ph-act">
          ${canEditPlayer(id) ? `<button class="btn sm" data-act="editPlayer" data-id="${id}">${icon("edit", 16)} Sửa</button>` : ""}
          ${id === myPid() ? `<span class="me-tag">Bạn</span>` : ""}</div>` : ""}</div>
      ${p.no ? `<span class="shirt-no" aria-label="Số áo ${esc(p.no)}">${esc(p.no)}</span>` : ""}
    </div>
    <div class="tiles four">${Object.entries(STATS).map(([k, { ic, label }]) => statTile(k, ic, label, times(s[k]), !s[k])).join("")}
      ${statTile("rate", "calendar", "Tỉ lệ ra sân", held ? `${Math.round(s.played / held * 100)}%` : "—", !s.played)}</div>
    ${honours(id, s)}
    ${ms.length ? `<div class="sheet-section"><h4>Bàn thắng + kiến tạo theo tháng</h4><div class="card"><div class="bars">
      ${ms.map(m => `<div class="b"><span>${byM[m]}</span><i style="height:${byM[m] / maxV * 100}%"></i><span>T${+m.slice(5)}</span></div>`).join("")}
    </div></div></div>` : ""}
    <div class="sheet-section"><h4>Các trận gần đây</h4>
      ${evs.length ? `<div class="list">${evs.slice(0, 8).map(([k, e]) => `<button class="li" data-act="openEvent" data-k="${k}">
        <div class="grow"><b>${fmtShort(k)} · vs ${esc(SCHEDULE.opponent)}</b>${statChips({ ...e.pl[id], mvp: mvpOf(e).includes(id) })}</div>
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
      <button class="li" data-act="changePin">${icon("lock")}<div class="grow"><b>Đổi mã PIN</b><span class="mute sm">${myPinHint(id)}</span></div>${icon("chevronRight", 16)}</button>
    </div></div>`;
  }
  if (!isAdmin()) return "";
  return `<div class="sheet-section"><h4>Mã PIN</h4><div class="list"><div class="li">${icon("lock")}
    <div class="grow"><b>Tài khoản đăng nhập</b><span class="mute sm">${pinStatus(id)}</span></div>
    ${canResetPin(id) ? `<button class="btn sm" data-act="resetPin" data-id="${id}">${icon("refresh", 16)} ${hasAccount(id) ? "Đặt lại PIN" : "Cấp PIN"}</button>` : ""}
  </div></div></div>`;
}

function changePinSheet() {
  const f = (name, label) => `<label class="field">${label}<input name="${name}" type="password" inputmode="numeric" pattern="[0-9]{${PIN_LEN}}" maxlength="${PIN_LEN}" autocomplete="off" required></label>`;
  return `<form data-form="changePin" class="stack pin-form">
    ${sheetHead("Đổi mã PIN", pname(myPid()))}
    <div class="profile-head pin-top" data-tint="${myPid()}" style="${bannerStyle(myPid())}">${avatar(myPid(), 52)}<div class="grow"><b class="ph-name ellipsis">${pname(myPid())}</b><span>PIN gồm ${PIN_LEN} chữ số</span></div>${icon("lock", 40)}</div>
    ${f("cur", "PIN hiện tại")}${f("next", `PIN mới (${PIN_LEN} chữ số)`)}${f("again", "Nhập lại PIN mới")}
    <p class="mute sm" style="margin:0">Sau khi đổi, các máy khác đang đăng nhập tài khoản của bạn sẽ bị đăng xuất. Quên PIN thì nhờ HLV Trưởng đặt lại.</p>
    <div class="sheet-actions"><button class="btn primary block" type="submit">Lưu PIN mới</button></div>
  </form>`;
}

function editSheet(id) {
  return () => {
    const p = id ? state.data.players[id] || {} : {}, admin = isAdmin();
    return `<form data-form="savePlayer" data-id="${id || ""}">
    ${sheetHead(id ? "Sửa thông tin" : "Thêm cầu thủ", id ? esc(p.name) : "")}
    ${id ? `<div class="profile-head" data-tint="${id}" style="${bannerStyle(id)}">${avatar(id, 56)}<div class="grow"><b class="ph-name ellipsis">${esc(p.name)}</b><span>${POSITIONS[p.pos] || "Chưa chọn vị trí"}</span></div>${p.no ? `<span class="shirt-no">${esc(p.no)}</span>` : ""}</div>`
      : `<div class="es-board new-pl">${nightBg}<span class="sl-none">${icon("user", 26)}</span><div class="grow"><b>Tân binh</b><small>Thêm xong nhớ cấp PIN trong hồ sơ</small></div></div>`}
    <div class="form-grid name-no">
      <label class="field">Tên hiển thị<input name="name" value="${esc(p.name || "")}" maxlength="40" required></label>
      <label class="field">Số áo<input name="no" value="${esc(p.no || "")}" inputmode="numeric" maxlength="3" pattern="[0-9]{0,3}"></label>
      <div class="field full">Vị trí${posChips("pos", POSITIONS[p.pos] ? p.pos : "—", "", true)}</div>
    </div>
    ${admin && id ? `<div class="sheet-section"><h4><span>Điều chỉnh tay</span><span>cộng thêm ngoài các trận</span></h4>
      <div class="form-grid cols-4">${[["gp", "Trận"], ["g", "Bàn"], ["a", "KT"], ["og", "PL"]].map(([k, l]) =>
        `<label class="field adj st-${k}"><span>${icon(STATS[k].ic, 15)}${l}</span><input name="adj_${k}" type="number" inputmode="numeric" value="${+p[k] || 0}"></label>`).join("")}</div></div>` : ""}
    <div class="sheet-actions">
      <button class="btn primary" type="submit" >${icon("check", 18)} Lưu</button>
      ${admin && id ? `<button class="btn danger-ghost" type="button" data-act="deletePlayer" data-id="${id}">${icon("trash", 18)} Xoá</button>` : ""}
    </div></form>`;
  };
}

export const actions = {
  openPlayer({ id }, el) {
    const open = () => {
      resetAvatarMenu();
      openSheet(profileSheet(id));
      // Gắn sau render để banner chỉ cuộn mở khi popup hiện lên, không chạy lại lúc refreshSheet()
      document.querySelector("#sheetBody .profile-head")?.classList.add("unroll");
      document.querySelectorAll("#sheetBody :is(.titles, .cup-ms)").forEach(el => el.classList.add("swap"));
    };
    if (el?.closest(".space")) approach(el).then(c => c && openCard(c, open));
    else if (el?.matches(".pcard")) openCard(el, open); else open();
  },
  playersView({ v }) { setSpace(v === "space"); bus.render(); scrollTo(0, 0); },
  spaceStep({ n }, el) { el.closest(".space").classList.add("used"); stepCard(+n); },
  editPlayer({ id }) { if (canEditPlayer(id)) openSheet(editSheet(id)); },
  addPlayer() { if (isAdmin()) openSheet(editSheet(null)); },
  changePin() { if (myPid()) openSheet(changePinSheet); },
  async resetPin({ id }, el) {
    if (!isAdmin()) return;
    const p = state.data.players[id], def = defaultPinFor(id);
    if (!(await confirmDialog({ title: `${hasAccount(id) ? "Đặt lại" : "Cấp"} PIN cho ${p?.name}?`, message: `PIN mới sẽ là ${def}. Cầu thủ đang đăng nhập trên máy khác sẽ bị đăng xuất.`, ok: "Đồng ý", ic: "lock" }))) return;
    // Gọi Edge Function nên phải chờ mạng: khoá nút lại, bấm 2 lần sẽ tạo/đổi PIN 2 lượt
    await busyBtn(el, async () => {
      try {
        toast("Đang cấp PIN…", "busy");   // Edge Function, cũng không qua queue
        const pin = await adminSetPin(id);
        toast(`PIN của ${p?.name} giờ là ${pin}`, "success");
        refreshSheet();
      } catch (e) { toast(e.message, "error"); }
    }, "Đang cấp PIN…");
  },
  async deletePlayer({ id }) {
    if (!isAdmin()) return;
    const name = state.data.players[id]?.name;
    if (!(await confirmDialog({ title: `Xoá ${name}?`, message: "Cầu thủ sẽ biến mất khỏi danh sách và thống kê.", ok: "Xoá", danger: true, ic: "trash" }))) return;
    if (write(dbDeletePlayer(id, `Xoá cầu thủ ${name}`))) { toast("Đã xoá"); closeSheet(); }
  },
};

export const forms = {
  async changePin(fd) {
    const id = myPid();
    if (!id) return;
    const cur = String(fd.get("cur") || ""), next = String(fd.get("next") || ""), again = String(fd.get("again") || "");
    if (!new RegExp(`^\\d{${PIN_LEN}}$`).test(next)) return toast(`PIN mới phải gồm đúng ${PIN_LEN} chữ số`, "error");
    if (next !== again) return toast("Nhập lại PIN mới chưa khớp", "error");
    if (next === cur) return toast("PIN mới trùng PIN cũ", "error");
    try {
      // Đổi PIN đi qua GoTrue chứ không qua queue, state.sync không đổi → tự bật popup
      toast("Đang đổi PIN…", "busy");
      await authChangePin(cur, next);   // PIN hiện tại được xác thực bên trong
      toast("Đã đổi PIN", "success");
      backSheet();
    } catch (e) { toast(e.message, "error"); }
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
    if (!write(upsertPlayer(pid, { name, no, pos }, adj, `${id ? "Cập nhật" : "Thêm"} cầu thủ ${name}`))) return;
    toast("Đã lưu", "success");
    if (id) backSheet(); else closeSheet();
  },
};
