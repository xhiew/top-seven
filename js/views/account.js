// Đăng nhập (chọn tên + PIN), menu tài khoản, cài đặt đồng bộ
import { ADMIN_NAME, PIN_LEN, SUPABASE, TELEGRAM } from "../config.js";
import { state, load, tgToken, tgUnlink as tgUnlinkCall } from "../db.js";
import { user, login, logout, hasAccount, isAdmin } from "../auth.js";
import { icon, avatar, adminAvatar, pname, openSheet, refreshSheet, closeSheet, sheetHead, toast, bus, confirmDialog, busyBtn } from "../ui.js";
import { $, esc } from "../utils.js";
import { byNameId } from "../domain.js";
import { avatarEditor, resetAvatarMenu } from "./shared.js";

let pick = null, pin = "", busy = false;

function loginSheet() {
  if (!pick) {
    const ids = Object.keys(state.data.players).filter(hasAccount).sort(byNameId);
    return `${sheetHead("Đăng nhập", "Bạn là ai?")}
    <div class="acc-grid">
      ${ids.map(id => `<button class="acc" data-act="pickAcc" data-id="${id}">${avatar(id, 48)}<span>${pname(id)}</span></button>`).join("")}
      <button class="acc" data-act="pickAcc" data-id="admin">${adminAvatar(48)}<span>${ADMIN_NAME}</span></button>
    </div>`;
  }
  const isAdm = pick === "admin";
  return `${sheetHead("Nhập mã PIN", isAdm ? ADMIN_NAME : pname(pick), "loginBack")}
  <div class="pin-view">
    ${isAdm ? adminAvatar(64) : avatar(pick, 64)}
    <div class="pin-dots${busy ? " busy" : ""}" id="pinDots">${Array.from({ length: PIN_LEN }, (_, i) => `<i class="${i < pin.length ? "on" : ""}"></i>`).join("")}</div>
    <div class="pinpad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="pinKey" data-d="${n}" ${busy ? "disabled" : ""}>${n}</button>`).join("")}
      <span></span><button data-act="pinKey" data-d="0" ${busy ? "disabled" : ""}>0</button>
      <button class="ghost" data-act="pinDel" aria-label="Xoá" ${busy ? "disabled" : ""}>${icon("del", 24)}</button>
    </div>
  </div>`;
}

// Kết nối Telegram: chỉ cầu thủ. Admin có pid NULL nên không có dòng telegram_links.
const tgRow = pid => state.data.telegram?.[pid]
  ? `<button class="li" data-act="tgUnlink">${icon("share")}<span class="grow">Telegram Bot (đang phát triển, không nghịch)</span><span class="chip st-open">Đã kết nối</span></button>`
  : `<button class="li" data-act="tgLink">${icon("share")}<span class="grow">Kết nối Telegram</span><span class="chip st-pending">Chưa kết nối</span></button>`;

function menuSheet() {
  const u = user();
  if (!u) return sheetHead("Tài khoản");
  const adm = u.role === "admin";
  // Khối avatar để NGOÀI .list: .list có overflow:hidden nên popup đổi ảnh sẽ bị cắt
  return `${sheetHead("Tài khoản")}
  <div class="acct-head">
    ${avatarEditor(u.id, 56)}
    <b>${adm ? ADMIN_NAME : pname(u.id)}</b>
    <span class="mute sm">${adm ? "Manager · toàn quyền" : "Cầu thủ"}</span>
  </div>
  <div class="list">
    ${!adm ? `<button class="li" data-act="openPlayer" data-id="${u.id}">${icon("user")}<span class="grow">Hồ sơ của tôi</span>${icon("chevronRight", 16)}</button>
      <button class="li" data-act="changePin">${icon("lock")}<span class="grow">Đổi mã PIN</span>${icon("chevronRight", 16)}</button>
      ${tgRow(u.id)}` : ""}
    ${adm ? `<button class="li" data-act="openSettings">${icon("settings")}<span class="grow">Cài đặt đồng bộ</span>${icon("chevronRight", 16)}</button>` : ""}
    <button class="li" data-act="reload">${icon("refresh")}<span class="grow">Tải lại dữ liệu</span></button>
    <button class="li danger" data-act="logout">${icon("logout")}<span class="grow">Đăng xuất</span></button>
  </div>`;
}

function settingsSheet() {
  const host = SUPABASE.url.replace(/^https?:\/\//, "") || "(chưa cấu hình)";
  return `${sheetHead("Cài đặt đồng bộ", "Manager")}
  <div class="card stack">
    <div class="row between"><b>Supabase</b><span class="chip st-open">Đang dùng</span></div>
    <p class="mute sm" style="margin:0">Dữ liệu lưu trong Postgres tại <b>${esc(host)}</b>, ghi theo từng dòng và được bảo vệ bằng RLS. Mỗi người đăng nhập bằng tài khoản riêng.</p>
    <p class="mute sm" style="margin:0">Quên PIN thì vào hồ sơ cầu thủ → <b>Đặt lại PIN</b>.</p>
  </div>`;
}

export function openLogin() { pick = null; pin = ""; busy = false; openSheet(loginSheet, { replace: true }); }

async function pressDigit(d) {
  if (!pick || busy || pin.length >= PIN_LEN) return;
  pin += d;
  refreshSheet();
  if (pin.length < PIN_LEN) return;
  busy = true;                     // backend supabase: đăng nhập là một lượt gọi mạng
  refreshSheet();
  let ok = false, err = "";
  try { ok = await login(pick, pin); } catch (e) { err = e.message; }
  busy = false;
  if (ok) {
    const name = pick === "admin" ? ADMIN_NAME : state.data.players[pick]?.name;
    pick = null; pin = "";
    closeSheet();
    toast(`Xin chào, ${name}!`, "success");
    bus.render();
  } else {
    pin = "";
    setTimeout(() => { refreshSheet(); $("#pinDots")?.classList.add("shake"); }, 120);
    toast(err || "Sai mã PIN", "error");
  }
}

// Gõ PIN bằng bàn phím trên máy tính
export function handleKey(e) {
  if (!pick || !$("#pinDots")) return false;
  if (busy) return true;
  if (/^\d$/.test(e.key)) { pressDigit(e.key); return true; }
  if (e.key === "Backspace") { pin = pin.slice(0, -1); refreshSheet(); return true; }
  return false;
}

export const actions = {
  login() { openLogin(); },
  pickAcc({ id }) { pick = id; pin = ""; refreshSheet(); },
  loginBack() { pick = null; pin = ""; refreshSheet(); },
  pinKey({ d }) { pressDigit(d); },
  pinDel() { pin = pin.slice(0, -1); refreshSheet(); },
  openMenu() { resetAvatarMenu(); openSheet(menuSheet, { replace: true }); },
  openSettings() { if (isAdmin()) openSheet(settingsSheet); },
  async logout() { await logout(); closeSheet(); toast("Đã đăng xuất"); bus.render(); },
  async tgLink(_, el) {
    await busyBtn(el, async () => {
      try {
        const token = await tgToken();
        // Mở tab mới: Telegram tự chuyển sang app Telegram nếu máy có cài.
        window.open(`https://t.me/${TELEGRAM.bot}?start=${encodeURIComponent(token)}`, "_blank", "noopener");
        toast("Mở Telegram rồi bấm Bắt đầu nhé", "success");
      } catch (e) { toast(e.message, "error"); }
    }, "Đang tạo mã…");
  },

  async tgUnlink(_, el) {
    if (!(await confirmDialog({ title: "Ngắt kết nối Telegram?", message: "Bot sẽ không nhắc lịch cho bạn nữa.", ok: "Ngắt kết nối", danger: true }))) return;
    await busyBtn(el, async () => {
      try {
        await tgUnlinkCall();
        await load();          // dòng telegram_links đổi -> phải nạp lại mới hiện đúng
        refreshSheet();
        toast("Đã ngắt kết nối");
      } catch (e) { toast(e.message, "error"); }
    }, "Đang ngắt…");
  },

  async reload() { closeSheet(); await load(); toast("Đã tải dữ liệu mới nhất"); },
};
