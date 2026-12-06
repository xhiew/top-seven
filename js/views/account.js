// Đăng nhập (chọn tên + PIN), menu tài khoản, cài đặt đồng bộ
import { ACCOUNTS, PIN_LEN, SUPABASE } from "../config.js";
import { state, REPO, hasToken, saveToken, load, isSupabase, setAvatar, clearAvatar, uploadAvatarFile, deleteAvatarFile } from "../db.js";
import { user, login, logout, hasAccount, isAdmin } from "../auth.js";
import { icon, avatar, adminAvatar, avatarUrl, pname, openSheet, refreshSheet, closeSheet, sheetHead, toast, bus, write, confirmDialog } from "../ui.js";
import { $, esc, toSquareWebp, AVATAR_TYPES } from "../utils.js";
import { byNameId } from "../domain.js";

let pick = null, pin = "", busy = false;
// Ảnh đại diện: avMenu = popup nhỏ đang mở, avBusy = đang tải lên / xoá (chờ mạng thật)
let avMenu = false, avBusy = false;

// Khoá trong bảng avatars: pid của cầu thủ, hoặc "admin" (admin không có pid)
const avKey = () => user()?.id || null;

function loginSheet() {
  if (!pick) {
    const ids = Object.keys(state.data.players).filter(hasAccount).sort(byNameId);
    return `${sheetHead("Đăng nhập", "Bạn là ai?")}
    <div class="acc-grid">
      ${ids.map(id => `<button class="acc" data-act="pickAcc" data-id="${id}">${avatar(id, 48)}<span>${pname(id)}</span></button>`).join("")}
      <button class="acc" data-act="pickAcc" data-id="admin">${adminAvatar(48)}<span>${ACCOUNTS.admin.name}</span></button>
    </div>`;
  }
  const isAdm = pick === "admin";
  return `${sheetHead("Nhập mã PIN", isAdm ? ACCOUNTS.admin.name : pname(pick), "loginBack")}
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

/* ===== Ảnh đại diện =====
   Backend json không có Storage nên không hiện nút sửa. Lưu ý: avPick CỐ TÌNH không
   gọi refreshSheet — vẽ lại sẽ thay node <input> trong lúc hộp thoại chọn file đang
   mở, và sự kiện change khi đó không bao giờ về. */
function avatarBlock(u, adm) {
  const face = adm ? adminAvatar(56) : avatar(u.id, 56);
  if (!isSupabase) return face;
  return `<div class="av-edit">
    ${face}
    ${avBusy ? `<span class="av-spin"><i class="spin"></i></span>` : ""}
    <button class="av-pen" data-act="avToggle" aria-label="Đổi ảnh đại diện" ${avBusy ? "disabled" : ""}>${icon("edit", 14)}</button>
    <input type="file" id="avFile" accept="${AVATAR_TYPES.join(",")}" data-change="avFile" hidden>
    ${avMenu ? avatarMenu(u) : ""}
  </div>`;
}

function avatarMenu(u) {
  const has = !!avatarUrl(u.id);
  return `<div class="pop-back" data-act="avClose"></div>
  <div class="pop-menu" role="menu">
    <button class="pop-item" data-act="avPick">${icon("imageUp")}<span>Tải lên ảnh đại diện</span></button>
    <button class="pop-item danger" data-act="avRemove" ${has ? "" : "disabled"}>${icon("trash")}<span>Xoá ảnh đại diện</span></button>
  </div>`;
}

async function uploadAvatar(file) {
  const key = avKey();
  if (!key || avBusy) return;
  let blob;
  // Kiểm tra trước, chưa chạm mạng: sai định dạng / quá 1MB thì dừng ngay tại máy
  try { blob = await toSquareWebp(file); } catch (e) { return toast(e.message, "error"); }
  avMenu = false;
  avBusy = true;
  refreshSheet();
  try {
    const url = await uploadAvatarFile(key, blob);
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
  if (!await confirmDialog({ title: "Xoá ảnh đại diện?", message: "Ảnh sẽ quay về mặc định.", ok: "Xoá", danger: true })) return refreshSheet();
  avBusy = true;
  refreshSheet();
  try {
    await deleteAvatarFile(key);
    if (write(clearAvatar(key, "Xoá ảnh đại diện"))) toast("Đã xoá ảnh đại diện");
  } catch (e) {
    toast(e.message, "error");
  }
  avBusy = false;
  refreshSheet();
  bus.render();
}

function menuSheet() {
  const u = user();
  if (!u) return sheetHead("Tài khoản");
  const adm = u.role === "admin";
  // Khối avatar để NGOÀI .list: .list có overflow:hidden nên popup đổi ảnh sẽ bị cắt
  return `${sheetHead("Tài khoản")}
  <div class="profile-head">
    ${avatarBlock(u, adm)}
    <b>${adm ? ACCOUNTS.admin.name : pname(u.id)}</b>
    <span class="mute sm">${adm ? "Manager · toàn quyền" : "Cầu thủ"}</span>
  </div>
  <div class="list">
    ${!adm ? `<button class="li" data-act="openPlayer" data-id="${u.id}">${icon("user")}<span class="grow">Hồ sơ của tôi</span>${icon("chevronRight", 16)}</button>
      <button class="li" data-act="changePin">${icon("lock")}<span class="grow">Đổi mã PIN</span>${icon("chevronRight", 16)}</button>` : ""}
    ${adm ? `<button class="li" data-act="openSettings">${icon("settings")}<span class="grow">Cài đặt đồng bộ</span>${hasToken() ? "" : `<span class="chip st-pending">Chưa cài</span>`}${icon("chevronRight", 16)}</button>` : ""}
    <button class="li" data-act="reload">${icon("refresh")}<span class="grow">Tải lại dữ liệu</span></button>
    <button class="li danger" data-act="logout">${icon("logout")}<span class="grow">Đăng xuất</span></button>
  </div>`;
}

function settingsSheet() {
  if (isSupabase) {
    const host = SUPABASE.url.replace(/^https?:\/\//, "") || "(chưa cấu hình)";
    return `${sheetHead("Cài đặt đồng bộ", "Manager")}
    <div class="card stack">
      <div class="row between"><b>Supabase</b><span class="chip st-open">Đang dùng</span></div>
      <p class="mute sm" style="margin:0">Dữ liệu lưu trong Postgres tại <b>${esc(host)}</b>, ghi theo từng dòng và được bảo vệ bằng RLS. Mỗi người đăng nhập bằng tài khoản riêng nên không cần token dùng chung.</p>
      <p class="mute sm" style="margin:0">Quên PIN thì vào hồ sơ cầu thủ → <b>Đặt lại PIN</b>.</p>
    </div>`;
  }
  return `${sheetHead("Cài đặt đồng bộ", "Manager")}
  <div class="card stack">
    <div class="row between"><b>Token GitHub</b>${hasToken() ? `<span class="chip st-open">Đã cài</span>` : `<span class="chip st-pending">Chưa cài</span>`}</div>
    <p class="mute sm" style="margin:0">Dữ liệu lưu trong <code>data.json</code> của repo <b>${REPO || "(đang chạy local)"}</b>. Token được dùng chung để mọi tài khoản ghi được dữ liệu.</p>
    <ol class="steps mute sm">
      <li>Mở <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Fine-grained token</a></li>
      <li>Repository access: chỉ chọn repo này</li>
      <li>Permissions → Contents: <b>Read and write</b></li>
      <li>Dán token vào ô dưới và lưu</li>
    </ol>
    <form data-form="saveToken" class="stack">
      <input name="token" type="password" placeholder="github_pat_…" autocomplete="off" required>
      <button class="btn primary" type="submit">Lưu token</button>
    </form>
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
    const name = pick === "admin" ? ACCOUNTS.admin.name : state.data.players[pick]?.name;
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
  openMenu() { avMenu = false; openSheet(menuSheet, { replace: true }); },
  avToggle() { avMenu = !avMenu; refreshSheet(); },
  avClose() { avMenu = false; refreshSheet(); },
  // KHÔNG refreshSheet ở đây: vẽ lại sẽ thay node input đang mở hộp thoại chọn file
  avPick() { $("#avFile")?.click(); },
  avRemove() { removeAvatar(); },
  openSettings() { if (isAdmin()) openSheet(settingsSheet); },
  async logout() { await logout(); closeSheet(); toast("Đã đăng xuất"); bus.render(); },
  async reload() { closeSheet(); await load(); toast("Đã tải dữ liệu mới nhất"); },
};

export const changes = {
  avFile(el) {
    const f = el.files?.[0];
    el.value = "";            // chọn lại đúng file đó lần nữa vẫn phải nổ change
    if (f) uploadAvatar(f);
  },
};

export const forms = {
  async saveToken(fd, f) {
    const t = String(fd.get("token") || "").trim();
    if (!t) return;
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Đang kiểm tra…";
    try {
      await saveToken(t);
      toast("Đã lưu token, đồng bộ đã bật", "success");
      refreshSheet();
    } catch (e) {
      toast(e.message, "error");
      btn.disabled = false;
      btn.textContent = "Lưu token";
    }
  },
};
