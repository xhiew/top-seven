// Trang Danh hiệu của MỘT cầu thủ: đã có và đang chờ mở khoá. Cầu thủ chỉ xem được trang của
// chính mình; HLV mở được của từng người từ hồ sơ (ui.badgePid).
import { POTM, POTY, RECAP } from "../config.js";
import { TITLES } from "../badges.js";
import { state } from "../db.js";
import { isAdmin, myPid } from "../auth.js";
import { ui, icon, avatar, bus, openSheet, closeSheet, sheetHead } from "../ui.js";
import { esc, dec, monthLabel } from "../utils.js";
import { playerRows, byRank, topOf, badgesOf, potmMedals, potyMedals, thisYear, thisMonth } from "../domain.js";
import { skeleton, empty, medal, monthMedal, yearMedal, pointsRule, RIM } from "./shared.js";
import { bannerStyle } from "./players.js";
import { openDepth } from "./depth.js";

export const canOpenBadges = pid => isAdmin() || myPid() === pid;

const bar = (val, goal, unit = "") => `<span class="bg-bar"><i style="width:${Math.min(100, val / goal * 100)}%"></i></span><span class="bg-n">${val}/${goal}${unit}</span>`;

// Mọi huy chương của một người, dùng chung cho trang lưới và kiểu xem từng chiếc
function collect(pid) {
  const rows = playerRows().sort(byRank), p = rows.find(x => x.id === pid);
  if (!p) return null;
  const leads = TITLES.map(t => { const top = topOf(rows, t.stat); return { ...t, lead: true, top, got: top?.id === pid }; });
  const all = [...leads, ...badgesOf(p).map(b => ({ ...b, got: b.n > 0 }))].map(b => ({ ...b, key: b.name }));
  // Năm nay luôn là một chiếc xám bí mật, công bố ở trang cuối Recap
  const won = potyMedals(pid), year = thisYear();
  const cups = [...(won.some(c => c.year === year) ? [] : [{ stat: "poty", k: "poty", num: +year, locked: true, year }]), ...won].map(c => ({ ...c, key: `poty${c.year}` }));
  const months = potmMedals(pid), gotM = months.filter(m => m.n).length, got = all.filter(b => b.got);
  return { p, got, locked: all.filter(b => !b.got), cups, won, months, gotM, total: got.length + gotM + (won.length ? 1 : 0), max: all.length + months.length + 1 };
}
const badgePid = () => isAdmin() ? ui.badgePid : myPid();

export function renderBadges() {
  if (!state.loaded) return skeleton();
  const pid = badgePid(), c = collect(pid);
  const head = (tail = "") => `<div class="page-head bd-head"><button class="icon-btn" data-act="tab" data-t="players" aria-label="Quay lại Cầu thủ" title="Quay lại Cầu thủ">${icon("chevronLeft")}</button><h1 class="grow">Danh hiệu</h1>${tail}</div>`;
  if (!c) return `${head()}
    ${isAdmin() ? empty("Mở hồ sơ một cầu thủ rồi bấm Danh hiệu để xem.") : `<div class="card empty">Đăng nhập để xem danh hiệu của bạn.<br><br><button class="btn primary" data-act="login">${icon("lock", 18)} Đăng nhập</button></div>`}`;
  const { p, got, locked, cups, won, months, gotM, total, max } = c;
  // Chưa ai có số nào thì chưa có mốc để vượt
  const foot = b => b.lead ? (b.got || !b.top ? "" : bar(Math.max(0, p[b.stat]), b.top[b.stat], ` ${b.unit}`)) : b.goal > 1 ? bar(b.val, b.goal) : "";

  const card = (b, i) => `<button class="badge st-${b.k} ${b.got ? "got" : ""} ${b.lead ? "lead" : ""}" data-act="viewMedal" data-key="${b.key}" style="--i:${i}">
    ${medal({ ...b, locked: !b.got }, 68)}<b>${b.name}</b><span>${b.desc}</span>${foot(b)}</button>`;
  const section = (title, list, none) => `<div class="section-title bd-sec"><h2>${title} <span class="bd-c">${list.length}</span></h2></div>
    ${list.length ? `<div class="badges">${list.map(card).join("")}</div>` : empty(none)}`;

  return `${head(`<button class="btn" data-act="viewMedal">${icon("eye", 18)} Trưng bày</button><button class="icon-btn" data-act="awardRules" aria-label="Cách tính điểm và giải" title="Cách tính điểm và giải">${icon("info", 22)}</button>`)}
  <div class="bd-hero" data-tint="${pid}" style="${bannerStyle(pid)}">${avatar(pid, 60)}<div class="grow"><b class="ellipsis">${esc(p.name)}</b>
    <span>Đã có ${total}/${max} huy chương</span><span class="bd-prog"><i style="width:${total / max * 100}%"></i></span></div></div>
  <div class="section-title bd-sec"><h2>Player of the Year${won.length ? ` <span class="bd-c">×${won.length}</span>` : ""}</h2></div>
  <div class="card potm-set year">${cups.map((m, i) => `<button class="cup" data-act="viewMedal" data-key="${m.key}" style="--i:${i}">${medal(m, 72)}<span>${m.locked ? "Bí mật" : `${m.potm} giải tháng`}</span></button>`).join("")}</div>
  <div class="section-title bd-sec"><h2>Player of the Month <span class="bd-c">${gotM}/12</span></h2></div>
  <div class="card potm-set">${months.map((m, i) => `<button class="cup" data-act="viewMedal" data-key="potm" style="--i:${i}">${medal(m, 58)}<span>${m.n ? m.wins.map(w => w.month.slice(0, 4)).join(", ") : `Tháng ${m.num}`}</span></button>`).join("")}</div>
  ${section("Đã có", got, "Chưa có danh hiệu nào, ra sân trận đầu là có ngay.")}
  ${locked.length ? section("Chờ mở khoá", locked, "") : ""}`;
}

/* ===== Xem từng chiếc toàn màn hình (js/views/depth.js), xếp đúng thứ tự của trang lưới ===== */
// Không chỉ rõ chiếc nào thì mở ở chiếc đầu tiên đã có
function viewMedals(key) {
  const c = collect(badgePid());
  if (!c) return;
  const { p, got, locked, cups, months, gotM, total, max } = c, items = [], jumps = [];
  const one = (k, full, W, mobile) => Math.min(full * k, W * (mobile ? .74 : .38));
  const solo = (m, info) => items.push({ key: m.key, html: medal(m), dim: m.locked, spin: .9, ...info,
    fit: (el, full, W, mobile) => { const w = one(.8, full, W, mobile); el.firstChild.style.setProperty("--sz", `${w}px`); return w; } });

  jumps.push(["Giải năm", 0]);
  for (const m of cups) solo(m, m.locked
    ? { name: `Player of the Year ${m.year}`, role: "Bí mật", pairs: [["Công bố", `${RECAP.openTime} 31/12`]], lines: ["Trang cuối Recap"] }
    : { name: `Player of the Year ${m.year}`, role: m.hold ? "Đang giữ giải" : "Đã có", pairs: [["Điểm", `${dec(m.score)}/100`], ["Giải tháng", m.potm]], lines: [] });

  // 12 tháng gom vào một chặng, khỏi phải lướt qua từng chiếc
  jumps.push(["Giải tháng", items.length]);
  const wins = months.flatMap(m => m.wins).sort((a, b) => b.month.localeCompare(a.month));
  items.push({ key: "potm", html: `<div class="dp-set">${months.map(m => medal(m)).join("")}</div>`, dim: !gotM, spin: .25,
    name: "Player of the Month", role: gotM ? "Bộ sưu tập" : "Chưa có tháng nào", pairs: [["Đã có", `${gotM}/${months.length} tháng`]],
    lines: wins.length ? wins.slice(0, 5).map(w => `${monthLabel(w.month)} · ${w.pts}đ`) : ["Cao điểm nhất tháng"],
    fit: (el, full, W, mobile) => { const w = one(.98, full, W, mobile); el.querySelectorAll(".medal").forEach(m => m.style.setProperty("--sz", `${w * .2}px`)); return w; } });

  const info = b => b.lead
    ? { role: b.got ? "Đang giữ" : "Chưa giữ", lines: [b.desc, "Bị vượt qua là mất"],
      pairs: [["Hiện có", `${p[b.stat]} ${b.unit}`], ...(b.got || !b.top ? [] : [["Cao nhất", `${b.top[b.stat]} ${b.unit}`], ["Người giữ", b.top.name]])] }
    : { role: b.n > 1 ? `Đã có ×${b.n}` : b.got ? "Đã có" : "Chưa mở khoá", lines: [b.desc],
      pairs: [...(b.once ? [] : [["Đã đạt", `${b.n} lần`]]), ...(b.goal > 1 ? [[b.got ? "Lần kế" : "Tiến độ", `${b.val}/${b.goal}`]] : [])] };
  for (const [name, list] of [["Đã có", got], ["Chờ mở khoá", locked]]) {
    if (list.length) jumps.push([name, items.length]);
    for (const b of list) solo({ ...b, locked: !b.got }, { name: b.name, ...info(b) });
  }
  openDepth({ title: `${p.name} / ${total} trên ${max} huy chương`, items, jumps, at: Math.max(0, items.findIndex(x => x.key === (key || got[0]?.key))),
    // Dữ liệu có thể vừa đồng bộ nên nút cũ không còn: tìm lại nút của chiếc đang xem
    back: it => document.querySelector(`#view [data-act="viewMedal"][data-key="${CSS.escape(it.key)}"]`) });
}

// Popup cách tính: điểm mỗi trận → giải tháng → giải năm → viền huy chương. Số liệu lấy từ cấu hình nên luôn khớp
function rulesSheet() {
  const chain = (...xs) => `<span class="ar-chain">${xs.map(x => `<span>${x}</span>`).join(icon("chevronRight", 12))}</span>`;
  const award = (cls, md, name, lead, rows) => `<div class="ar-card ${cls}"><div class="ar-h">${md}<div class="grow"><b>${name}</b><span>${lead}</span></div></div>
    <dl>${rows.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`;
  const rim = (n, name, note) => `<div>${medal({ k: "g", ic: "ball", n }, 58)}<b>${name}</b><span>${note}</span></div>`;
  return `${sheetHead("Cách tính điểm và giải")}
  <div class="sheet-section"><h4>Điểm mỗi trận</h4><div class="card">${pointsRule()}</div></div>
  <div class="sheet-section"><h4>Giải thưởng</h4><div class="stack">
    ${award("", monthMedal(thisMonth(), 56), "Player of the Month", "Cao điểm nhất tháng", [
      ["Điều kiện", `Đá từ ${POTM.minRate * 100}% số trận của tháng`],
      ["Bằng điểm", chain("MVP", "Bàn", "Kiến tạo")],
      ["Trao giải", "Hết tháng, khi đủ kết quả các trận"]])}
    ${award("year", yearMedal(thisYear(), 56), "Player of the Year", `${POTY.parts.length} tiêu chí, tổng 100 điểm`, [
      ["Điều kiện", `Đá từ ${POTY.minRate * 100}% số trận của năm`],
      ...POTY.parts.map(p => [p.name, `${p.desc} <span class="mute">· ${dec(p.max)}đ</span>`]),
      ["Bằng điểm", chain("Giải tháng", "Phong độ", "Chuyên cần")],
      ["Trao giải", `Trang cuối Recap, ${RECAP.openTime} ngày 31/12`]])}
  </div><p class="mute sm">Bằng nhau ở mọi chỉ số thì đồng giải.</p></div>
  <div class="sheet-section"><h4>Viền huy chương</h4><div class="card ar-rims">
    ${rim(1, "Đồng", "Lần đầu đạt")}${rim(RIM.silver, "Bạc", `Từ ${RIM.silver} lần`)}${rim(RIM.gold, "Vàng", `Từ ${RIM.gold} lần`)}</div>
    <p class="mute sm">Có tia sáng là đang giữ giải hoặc đang dẫn đầu đội.</p></div>`;
}

export const actions = {
  awardRules() { openSheet(rulesSheet); },
  viewMedal({ key }) { viewMedals(key); },
  openBadges({ id }) {
    if (!canOpenBadges(id)) return;
    ui.badgePid = id;
    closeSheet();
    bus.go("badges");
    viewMedals();   // vào thẳng kiểu xem toàn màn hình, đóng lại thì về trang lưới
  },
};
