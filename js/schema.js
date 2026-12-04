// Mapper giữa 6 bảng phẳng trên Supabase và state.data lồng nhau.
// state.data giữ Y NGUYÊN hình dạng của data.json cũ, nhờ vậy domain.js và toàn bộ
// view phía đọc không phụ thuộc backend.

const num = v => (v == null || v === "" ? 0 : +v || 0);

// Bỏ các container rỗng để hình dạng sau khi patch trên máy khớp đúng hình dạng
// mà toState() trả về. Thiếu bước này thì UI nháy lại sau mỗi lần tải lại dữ liệu.
export function prune(d) {
  for (const [k, e] of Object.entries(d.events || {})) {
    if (e.reg && !Object.keys(e.reg).length) delete e.reg;
    if (e.pl && !Object.keys(e.pl).length) delete e.pl;
    if (e.lu) {
      if (e.lu.s && !Object.keys(e.lu.s).length) delete e.lu.s;
      if (!e.lu.f && !e.lu.s) delete e.lu;
    }
    if (!Object.keys(e).length) delete d.events[k];
  }
  return d;
}

export function toState(t) {
  const d = { players: {}, events: {}, pins: {}, accounts: {} };

  for (const r of t.players || []) {
    d.players[r.pid] = {
      name: r.name || "",
      no: r.no == null ? "" : String(r.no),   // TEXT: "09" phải giữ nguyên số 0 đầu
      pos: r.pos || "—",
      gp: num(r.gp), g: num(r.g), a: num(r.a), og: num(r.og), y: num(r.y), r: num(r.r),
    };
  }

  const evt = k => (d.events[k] ??= {});
  for (const r of t.events || []) {
    const e = evt(r.date);
    // us/them NULL = chưa đá. Không được quy về 0: domain.hasScore() dùng Number.isFinite,
    // nên 0 sẽ bị hiểu là "đã đá, hoà 0-0" và lọt vào bảng thành tích.
    if (r.us != null) e.us = +r.us;
    if (r.them != null) e.them = +r.them;
    if (r.note) e.note = r.note;
    if (r.cancelled) e.cancelled = true;
    if (r.formation) (e.lu ??= {}).f = r.formation;
  }

  for (const r of t.registrations || []) {
    (evt(r.date).reg ??= {})[r.pid] = { s: r.status, t: num(r.t) };   // t là epochMs
  }
  for (const r of t.event_players || []) {
    (evt(r.date).pl ??= {})[r.pid] = { g: num(r.g), a: num(r.a), og: num(r.og) };
  }
  for (const r of t.lineups || []) {
    if (!r.pid) continue;
    ((evt(r.date).lu ??= {}).s ??= {})[r.slot] = r.pid;
  }

  // accounts: khoá là pid, riêng admin (pid NULL) dùng khoá "admin" cho khớp ACCOUNTS cũ
  for (const r of t.accounts || []) {
    d.accounts[r.pid || "admin"] = { username: r.username, role: r.role, pid: r.pid || null };
  }

  return prune(d);
}
