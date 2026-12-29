// Đăng nhập (chọn tên + PIN), menu tài khoản, cài đặt đồng bộ
import { ACCOUNTS, PIN_LEN, SUPABASE, TELEGRAM, ZALO } from "../config.js";
import { state, REPO, hasToken, saveToken, load, isSupabase, tgToken, tgUnlink as tgUnlinkCall, zaloCode, zaloUnlink as zaloUnlinkCall } from "../db.js";
import { user, login, logout, hasAccount, isAdmin } from "../auth.js";
import { icon, avatar, adminAvatar, pname, openSheet, refreshSheet, closeSheet, sheetHead, toast, bus, confirmDialog, busyBtn } from "../ui.js";
import { $, esc } from "../utils.js";
import { byNameId } from "../domain.js";
import { avatarEditor, resetAvatarMenu, nightBg } from "./shared.js";
import { bannerStyle } from "./players.js";

let pick = null, pin = "", busy = false;
// Mã liên kết Zalo đang hiện trong sheet. Giữ ở module scope vì sheet render lại
// nhiều lần (refreshSheet) mà mã thì chỉ xin một lần cho mỗi lần mở.
let zCode = "", zExp = 0;

function loginSheet() {
  if (!pick) {
    const ids = Object.keys(state.data.players).filter(hasAccount).sort(byNameId);
    return `${sheetHead("Đăng nhập", "Bạn là ai?")}
    <div class="acc-grid">
      ${ids.map((id, i) => `<button class="acc" data-act="pickAcc" data-id="${id}" data-tint="${id}" style="${bannerStyle(id)};--i:${i}">${avatar(id, 52)}<span class="ellipsis">${pname(id)}</span></button>`).join("")}
      <button class="acc boss" data-act="pickAcc" data-id="admin">${nightBg}${adminAvatar(46)}<span class="grow"><b>${ACCOUNTS.admin.name}</b><small>Quản lý đội</small></span>${icon("chevronRight", 18)}</button>
    </div>`;
  }
  const isAdm = pick === "admin";
  return `${sheetHead("Nhập mã PIN", isAdm ? ACCOUNTS.admin.name : pname(pick), "loginBack")}
  <div class="pin-view">
    <div class="pin-hero ${isAdm ? "boss" : ""}" ${isAdm ? "" : `data-tint="${pick}" style="${bannerStyle(pick)}"`}>${isAdm ? nightBg : ""}
    ${isAdm ? adminAvatar(72) : avatar(pick, 72)}
    <div class="pin-dots${busy ? " busy" : ""}" id="pinDots">${Array.from({ length: PIN_LEN }, (_, i) => `<i class="${i < pin.length ? "on" : ""}"></i>`).join("")}</div></div>
    <div class="pinpad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="pinKey" data-d="${n}" ${busy ? "disabled" : ""}>${n}</button>`).join("")}
      <span></span><button data-act="pinKey" data-d="0" ${busy ? "disabled" : ""}>0</button>
      <button class="ghost" data-act="pinDel" aria-label="Xoá" ${busy ? "disabled" : ""}>${icon("del", 24)}</button>
    </div>
  </div>`;
}

// Kết nối Telegram: chỉ cầu thủ. Admin có pid NULL nên không có dòng telegram_links.
const botRow = (on, name, ic, cls, off, link) => `<button class="li" data-act="${on ? off : link}"><span class="mi ${cls}">${icon(ic, 18)}</span>
    <span class="grow"><b>${name}</b><span class="mute sm">${on ? "Đang nhận nhắc lịch" : "Nhận nhắc lịch qua bot"}</span></span><span class="chip ${on ? "st-open" : "st-pending"}">${on ? "Đã kết nối" : "Kết nối"}</span></button>`;
const tgRow = pid => !isSupabase ? "" : botRow(state.data.telegram?.[pid], "Telegram", "send", "tg", "tgUnlink", "tgLink");

// Kết nối Zalo: chỉ cầu thủ. Admin có pid NULL nên không có dòng zalo_links.
const zaloRow = pid => !isSupabase ? "" : botRow(state.data.zalo?.[pid], "Zalo", "chat", "zl", "zaloUnlink", "zaloLink");

// Zalo không có deep link mang payload nên không tự đẩy mã sang bot được: cầu thủ
// phải copy rồi dán. Nút Sao chép chép CẢ chữ "link " đằng trước — dán một phát là
// thành câu lệnh hoàn chỉnh, không phải tự gõ thêm gì.
function zaloSheet() {
  const cmd = `link ${zCode}`;
  const expired = Date.now() >= zExp;
  const at = new Date(zExp).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return `${sheetHead("Kết nối Zalo", "Dán mã vào chat với bot")}
  <div class="zl-code ${expired ? "old" : ""}">
    <span class="row between"><b>Mã liên kết</b>${expired ? `<span class="chip">Đã hết hạn</span>` : `<span class="chip">Hết hạn lúc ${esc(at)}</span>`}</span>
    <code>${esc(cmd)}</code>
    <button class="btn block" data-act="zaloCopy" data-cmd="${esc(cmd)}">${icon("copy", 18)} Sao chép</button>
  </div>
  <div class="card stack">
    <ol class="steps">
      <li>Bấm <b>Sao chép</b> ở trên</li>
      <li>${ZALO.chatLink
        ? `Bấm <b>Mở Bot iPAY iOS FC</b> ở dưới`
        : `Mở <b>Zalo</b> → vào chat với bot <b>Bot iPAY iOS FC</b>`}</li>
      <li><b>Dán</b> và gửi</li>
    </ol>
    ${ZALO.chatLink ? `<button class="btn primary block" data-act="zaloOpen">${icon("chat", 18)} Mở Bot iPAY iOS FC</button>` : ""}
    ${expired ? `<p class="mute sm" style="margin:0">Mã chỉ sống 10 phút. Đóng sheet rồi bấm <b>Kết nối Zalo</b> lần nữa để lấy mã mới.</p>` : ""}
  </div>`;
}

function menuSheet() {
  const u = user();
  if (!u) return sheetHead("Tài khoản");
  const adm = u.role === "admin";
  const item = (act, ic, cls, text, attrs = "", extra = "") => `<button class="li" data-act="${act}" ${attrs}><span class="mi ${cls}">${icon(ic, 18)}</span><b class="grow">${text}</b>${extra}${icon("chevronRight", 16)}</button>`;
  // Khối avatar để NGOÀI .list: .list có overflow:hidden nên popup đổi ảnh sẽ bị cắt
  return `${sheetHead("Tài khoản")}
  <div class="acct-head ${adm ? "boss" : ""}" ${adm ? "" : `data-tint="${u.id}" style="${bannerStyle(u.id)}"`}>${adm ? nightBg : ""}
    ${avatarEditor(u.id, 72)}
    <b>${adm ? ACCOUNTS.admin.name : pname(u.id)}</b>
    <span>${adm ? "Manager · toàn quyền" : "Cầu thủ"}</span>
  </div>
  <div class="list menu">
    ${!adm ? item("openPlayer", "user", "me", "Hồ sơ của tôi", `data-id="${u.id}"`) + item("changePin", "lock", "pin", "Đổi mã PIN") + tgRow(u.id) + zaloRow(u.id) : ""}
    ${adm ? item("openSettings", "settings", "me", "Cài đặt đồng bộ", "", hasToken() ? "" : `<span class="chip st-pending">Chưa cài</span>`) : ""}
    ${item("reload", "refresh", "sync", "Tải lại dữ liệu")}
  </div>
  <button class="btn block danger-ghost out" data-act="logout">${icon("logout", 18)} Đăng xuất</button>`;
}

function settingsSheet() {
  if (isSupabase) {
    const host = SUPABASE.url.replace(/^https?:\/\//, "") || "(chưa cấu hình)";
    return `${sheetHead("Cài đặt đồng bộ", "Manager")}
    <div class="es-board new-pl">${nightBg}<span class="sl-none ok">${icon("check", 28)}</span><div class="grow"><b>Supabase đang hoạt động</b><small>${esc(host)}</small></div></div>
    <div class="card stack">
      <p class="mute sm" style="margin:0">Dữ liệu lưu trong Postgres, ghi theo từng dòng và được bảo vệ bằng RLS. Mỗi người đăng nhập bằng tài khoản riêng nên không cần token dùng chung.</p>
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

  async zaloLink(_, el) {
    await busyBtn(el, async () => {
      try {
        const { code, exp } = await zaloCode();
        zCode = code;
        zExp = new Date(exp).getTime();
        openSheet(zaloSheet);
      } catch (e) { toast(e.message, "error"); }
    }, "Đang tạo mã…");
  },

  async zaloCopy({ cmd }, el) {
    // navigator.clipboard cần secure context — GitHub Pages (https) và localhost đều
    // thoả. Hỏng thì KHÔNG im lặng: mã vẫn hiện trong thẻ <code> ngay trên nút, nên
    // chỉ cần bảo người ta chọn tay.
    try {
      await navigator.clipboard.writeText(cmd);
      toast("Đã sao chép. Mở Zalo rồi dán vào chat với bot", "success");
    } catch {
      toast("Trình duyệt không cho sao chép tự động — bạn chọn dòng mã ở trên rồi copy tay nhé", "error");
    }
  },

  zaloOpen() { window.open(ZALO.chatLink, "_blank", "noopener"); },

  async zaloUnlink(_, el) {
    if (!(await confirmDialog({ title: "Ngắt kết nối Zalo?", message: "Bot sẽ không nhắc lịch cho bạn nữa.", ok: "Ngắt kết nối", danger: true }))) return;
    await busyBtn(el, async () => {
      try {
        await zaloUnlinkCall();
        await load();          // dòng zalo_links đổi -> phải nạp lại mới hiện đúng
        refreshSheet();
        toast("Đã ngắt kết nối");
      } catch (e) { toast(e.message, "error"); }
    }, "Đang ngắt…");
  },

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
