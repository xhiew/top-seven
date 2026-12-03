// Đăng nhập (chọn tên + PIN), menu tài khoản, cài đặt đồng bộ
import { ACCOUNTS } from "../config.js";
import { state, REPO, hasToken, saveToken, load } from "../store.js";
import { user, login, logout, hasAccount, isAdmin } from "../auth.js";
import { icon, avatar, adminAvatar, pname, openSheet, refreshSheet, closeSheet, sheetHead, toast, bus } from "../ui.js";
import { $ } from "../utils.js";
import { byNameId } from "../domain.js";

let pick = null, pin = "";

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
    <div class="pin-dots" id="pinDots">${[0, 1, 2, 3].map(i => `<i class="${i < pin.length ? "on" : ""}"></i>`).join("")}</div>
    <div class="pinpad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="pinKey" data-d="${n}">${n}</button>`).join("")}
      <span></span><button data-act="pinKey" data-d="0">0</button>
      <button class="ghost" data-act="pinDel" aria-label="Xoá">${icon("del", 24)}</button>
    </div>
  </div>`;
}

function menuSheet() {
  const u = user();
  if (!u) return sheetHead("Tài khoản");
  const adm = u.role === "admin";
  return `${sheetHead("Tài khoản")}
  <div class="list">
    <div class="li">${adm ? adminAvatar(44) : avatar(u.id, 44)}<div class="grow"><b>${adm ? ACCOUNTS.admin.name : pname(u.id)}</b><span class="mute sm">${adm ? "Manager · toàn quyền" : "Cầu thủ"}</span></div></div>
    ${!adm ? `<button class="li" data-act="openPlayer" data-id="${u.id}">${icon("user")}<span class="grow">Hồ sơ của tôi</span>${icon("chevronRight", 16)}</button>
      <button class="li" data-act="changePin">${icon("lock")}<span class="grow">Đổi mã PIN</span>${icon("chevronRight", 16)}</button>` : ""}
    ${adm ? `<button class="li" data-act="openSettings">${icon("settings")}<span class="grow">Cài đặt đồng bộ</span>${hasToken() ? "" : `<span class="chip st-pending">Chưa cài</span>`}${icon("chevronRight", 16)}</button>` : ""}
    <button class="li" data-act="reload">${icon("refresh")}<span class="grow">Tải lại dữ liệu</span></button>
    <button class="li danger" data-act="logout">${icon("logout")}<span class="grow">Đăng xuất</span></button>
  </div>`;
}

function settingsSheet() {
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

export function openLogin() { pick = null; pin = ""; openSheet(loginSheet, { replace: true }); }

function pressDigit(d) {
  if (!pick || pin.length >= 4) return;
  pin += d;
  refreshSheet();
  if (pin.length < 4) return;
  if (login(pick, pin)) {
    const name = pick === "admin" ? ACCOUNTS.admin.name : state.data.players[pick]?.name;
    pick = null; pin = "";
    closeSheet();
    toast(`Xin chào, ${name}!`, "success");
    bus.render();
  } else {
    pin = "";
    setTimeout(() => { refreshSheet(); $("#pinDots")?.classList.add("shake"); }, 120);
    toast("Sai mã PIN", "error");
  }
}

// Gõ PIN bằng bàn phím trên máy tính
export function handleKey(e) {
  if (!pick || !$("#pinDots")) return false;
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
  openMenu() { openSheet(menuSheet, { replace: true }); },
  openSettings() { if (isAdmin()) openSheet(settingsSheet); },
  logout() { logout(); closeSheet(); toast("Đã đăng xuất"); bus.render(); },
  async reload() { closeSheet(); await load(); toast("Đã tải dữ liệu mới nhất"); },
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
