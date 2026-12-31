// Nghiệp vụ Recap cuối năm: chỉ ĐỌC dữ liệu có sẵn, không lưu gì. Hạng mục nào chưa đủ số liệu thì trả null để view bỏ qua.
import { RECAP } from "./config.js";
import { state } from "./db.js";
import { heldCount, record, playerRows, statsFor, byRank, byNameId, topOf, hasScore, result, matchPoints, matchPos, mvpOf, regLists, regOpenAt, deadline, potmHistory, potyRace, potyChamps, potySettled, recapOpensAt } from "./domain.js";

const roster = () => state.data.players;
const squad = e => Object.keys(e.pl || {}).filter(id => roster()[id]);
const matches = year => Object.entries(state.data.events)
  .filter(([k, e]) => k.startsWith(year) && !e.cancelled && (hasScore(e) || squad(e).length)).sort((a, b) => a[0].localeCompare(b[0]));
// Phần tử có điểm cao nhất theo thứ tự các tiêu chí; mảng rỗng → null
const best = (list, ...keys) => list.reduce((m, x) => {
  if (!m) return x;
  for (const f of keys) { const d = f(x) - f(m); if (d) return d > 0 ? x : m; }
  return m;
}, null);

/* ===== Khi nào mở ===== */
// null = chưa tới mùa (hoặc cả năm chưa đá trận nào); open = false thì đang đếm ngược tới opensAt.
// Tới giờ là mở, kể cả còn trận chưa nhập kết quả: số liệu tính tại chỗ nên HLV nhập sau vẫn tự cập nhật.
export function recapStage(now = new Date()) {
  const m = now.getMonth(), d = now.getDate();
  const year = m === 11 && d > 31 - RECAP.teaseDays ? now.getFullYear() : m === 0 && d <= RECAP.untilJan ? now.getFullYear() - 1 : 0;
  if (!year || !heldCount(String(year))) return null;
  const opensAt = recapOpensAt(year);
  return { year: String(year), opensAt, open: now >= opensAt };
}

/* ===== Cả đội ===== */
// Trận đáng nhớ: thắng đậm nhất; không thắng trận nào thì trận nhiều bàn nhất
function matchOfYear(evs) {
  const done = evs.filter(([, e]) => hasScore(e)), won = done.filter(([, e]) => result(e) === "W");
  const m = best(won.length ? won : done, ([, e]) => (won.length ? e.us - e.them : e.us + e.them), ([, e]) => e.us, ([k]) => +k.replaceAll("-", ""));
  if (!m) return null;
  const [k, e] = m;
  return { k, e, mvp: mvpOf(e), scorers: squad(e).filter(id => +e.pl[id].g > 0).sort((a, b) => e.pl[b].g - e.pl[a].g).map(id => ({ id, g: +e.pl[id].g })) };
}

// Đối đầu: mỗi dòng là [nhãn, số của mình, số của đối thủ, cách hiển thị]. Dòng nào hai bên cùng bằng 0 thì bỏ
function versus(evs, rec) {
  const done = evs.filter(([, e]) => hasScore(e)).map(([, e]) => e);
  if (!done.length) return null;
  const top = (list, f) => Math.max(0, ...list.map(f));
  const run = res => { let cur = 0, max = 0; for (const e of done) { cur = result(e) === res ? cur + 1 : 0; max = Math.max(max, cur); } return max; };
  const avg = v => Math.round(v / done.length * 10) / 10;
  return {
    pts: [rec.pts, rec.oppPts],
    rows: [
      ["Trận thắng", rec.w, rec.l],
      ["Bàn thắng", rec.gf, rec.ga],
      ["Bàn mỗi trận", avg(rec.gf), avg(rec.ga)],
      ["Sạch lưới", done.filter(e => !e.them).length, done.filter(e => !e.us).length],
      ["Thắng đậm nhất (cách biệt)", top(done, e => e.us - e.them), top(done, e => e.them - e.us)],
      ["Chuỗi thắng dài nhất", run("W"), run("L")],
    ].filter(([, a, b]) => a || b),
  };
}

function pairs(evs) {
  const map = {};
  for (const [, e] of evs) {
    const ids = squad(e).sort(byNameId);
    ids.forEach((a, i) => ids.slice(i + 1).forEach(b => {
      const p = map[`${a}|${b}`] ??= { ids: [a, b], n: 0, w: 0 };
      p.n++;
      if (result(e) === "W") p.w++;
    }));
  }
  return Object.values(map);
}

// Giải vui ngoài chuyên môn, lấy cả từ giờ bấm đăng ký. ids = người nhận, val = con số kèm theo
function funAwards(year, evs, rows) {
  // Một người ôm hết giải thì mất vui: đã đủ RECAP.maxFun giải riêng thì bỏ giải sau, không trao cho người về nhì
  const out = [], won = {}, add = (k, ic, name, ids, val) => {
    ids = [ids].flat();
    if (ids.length === 1 && (won[ids[0]] = (won[ids[0]] || 0) + 1) > RECAP.maxFun) return;
    out.push({ k, ic, name, ids, val });
  };
  const reg = {};
  for (const [k] of evs) {
    const l = regLists(k), yes = [...l.confirmed, ...l.waitlist].filter(x => x.t);
    yes.forEach((x, i) => {
      const r = reg[x.id] ??= { id: x.id, n: 0, first: 0, wait: 0, left: 0, night: 0 }, h = new Date(x.t).getHours();
      r.n++;
      if (!i) r.first++;
      r.wait += x.t - regOpenAt(k);
      r.left += deadline(k) - x.t;
      if (h >= 23 || h < 5) r.night++;
    });
  }
  const regs = Object.values(reg), min = Math.max(1, Math.ceil(evs.length * RECAP.minRate));
  const fast = best(regs.filter(r => r.first), r => r.first, r => -r.wait / r.n);
  if (fast) add("a", "clock", "Nhanh tay nhất", fast.id, `${fast.first} lần đăng ký đầu tiên`);
  const late = best(regs.filter(r => r.n >= min && r.id !== fast?.id && r.left > 0), r => -r.left / r.n);
  if (late) add("og", "alert", "Vua phút chót", late.id, `Chốt trước hạn ${Math.max(1, Math.round(late.left / late.n / 3600000))} giờ`);
  const owl = best(regs.filter(r => r.night), r => r.night, r => r.night / r.n);
  if (owl) add("rate", "moon", "Cú đêm", owl.id, `${owl.night} lần đăng ký lúc nửa đêm`);

  // Tỉ lệ thắng và cặp đôi cần vài trận mới có ý nghĩa
  const scored = evs.filter(([, e]) => hasScore(e));
  if (scored.length >= RECAP.minMatches) {
    const luck = best(Object.keys(roster()).map(id => {
      const mine = scored.filter(([, e]) => e.pl?.[id]);
      return { id, n: mine.length, r: mine.filter(([, e]) => result(e) === "W").length / mine.length };
    }).filter(x => x.n >= Math.max(RECAP.minMatches, min) && x.r > 0), x => x.r, x => x.n);
    if (luck) add("cs", "wand", "Lá bùa may mắn", luck.id, `Thắng ${Math.round(luck.r * 100)}% trận có mặt`);
    const duo = best(pairs(scored).filter(p => p.n >= RECAP.minMatches && p.w), p => p.w, p => p.w / p.n);
    if (duo) add("mvp", "users", "Cặp bài trùng", duo.ids, `Thắng cùng nhau ${duo.w} trận`);
  }
  const iron = topOf(rows, "bestStreak");
  if (iron?.bestStreak >= RECAP.minMatches) add("streak", "flame", "Người sắt", iron.id, `${iron.bestStreak} trận liên tiếp`);
  const wall = topOf(rows, "cs");
  if (wall) add("gp", "shield", "Bức tường", wall.id, `${wall.cs} trận sạch lưới`);
  const oops = topOf(rows, "og");
  if (oops) add("ht", "undo", "Nhầm khung thành", oops.id, `${oops.og} bàn tặng đối thủ`);
  return out;
}

/* ===== Cá nhân ===== */
// Phong cách: xét lần lượt, khớp dòng nào trước thì lấy dòng đó
const STYLES = [
  [p => p.pos === "GK", "hand", "Người nhện", "Khung thành là nhà, bóng tới là bắt."],
  [p => p.ht || p.g >= p.played, "ball", "Sát thủ vòng cấm", "Có bóng trong chân là có bàn thắng."],
  [p => p.a > p.g && p.a * 2 >= p.played, "boot", "Nhạc trưởng", "Bàn thắng của đội hay bắt đầu từ chân bạn."],
  [p => p.g && p.a && p.g + p.a >= p.played * .7, "star", "Cầu thủ toàn năng", "Ghi bàn được, dọn cỗ cũng được."],
  [p => p.pos === "DF", "shield", "Lá chắn thép", "Muốn qua đây thì để bóng lại."],
  [p => p.rate >= .8, "flame", "Máy chạy bền bỉ", "Mưa hay nắng, thứ Ba vẫn có mặt."],
  [p => p.g, "target", "Sát thủ thầm lặng", "Ít nói, nhưng đúng lúc là nổ súng."],
  [() => true, "users", "Đồng đội quốc dân", "Đội nào cũng cần một người như bạn."],
];

function mine(year, pid, evs, rows, rec) {
  const s = statsFor(pid, year), my = evs.filter(([, e]) => e.pl?.[pid]);
  if (!my.length) return { pid, played: 0 };
  const count = {};
  for (const [, e] of my) { const p = matchPos(e, pid); count[p] = (count[p] || 0) + 1; }
  const pos = Object.keys(count).sort((a, b) => count[b] - count[a])[0], rate = my.length / evs.length;
  const [, ic, name, desc] = STYLES.find(([f]) => f({ ...s, pos, rate }));
  const top = best(my, ([, e]) => matchPoints(e, pid), ([, e]) => +e.pl[pid].g || 0, ([k]) => +k.replaceAll("-", ""));
  const mate = best(pairs(my).filter(p => p.ids.includes(pid) && p.n >= RECAP.minMatches), p => p.n, p => p.w);
  return {
    ...s, pid, rate, rank: rows.findIndex(p => p.id === pid) + 1, of: rows.length,
    share: rec.gf ? s.g / rec.gf : 0, style: { ic, name, desc },
    top: { k: top[0], e: top[1], pts: matchPoints(top[1], pid), x: top[1].pl[pid], mvp: mvpOf(top[1]).includes(pid) },
    mate: mate && { id: mate.ids.find(id => id !== pid), n: mate.n, w: mate.w },
  };
}

// Mọi số liệu cho một lượt xem; pid null = khách hoặc HLV, chỉ có phần cả đội
export function recapOf(year, pid = null) {
  const evs = matches(year), rows = playerRows(year).sort(byRank), rec = record(year);
  return {
    year, rec, held: evs.length, results: evs.filter(([, e]) => hasScore(e)).map(([, e]) => result(e)),
    faces: rows.filter(p => p.played).length, match: matchOfYear(evs), vs: versus(evs, rec), fun: funAwards(year, evs, rows),
    // Tháng 12 chưa sang năm mới nhưng đã đá hết trận nên kết quả coi như cuối cùng
    champs: potyChamps(year), race: potyRace(year, true), settled: potySettled(year), months: potmHistory(year, true),
    tops: [["g", "ball", "Vua phá lưới", "bàn"], ["a", "boot", "Vua kiến tạo", "kiến tạo"], ["mvp", "star", "Nhiều MVP nhất", "lần"]]
      .map(([k, ic, name, unit]) => {
        const max = topOf(rows, k)?.[k];   // bằng nhau thì vinh danh hết, người hạng cao hơn đứng trước
        return max && { k, ic, name, ids: rows.filter(p => p[k] === max).map(p => p.id), val: `${max} ${unit}` };
      }).filter(Boolean),
    me: pid && roster()[pid] ? mine(year, pid, evs, rows, rec) : null,
  };
}
