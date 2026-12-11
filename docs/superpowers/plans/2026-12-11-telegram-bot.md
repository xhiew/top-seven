# Bot Telegram — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cầu thủ nhận tin nhắc buổi đá trong chat riêng với `@ios_ipay_fc_bot` và đăng ký / huỷ đăng ký ngay trong tin nhắn đó; admin huỷ hoặc khôi phục trận thì cả đội biết ngay.

**Architecture:** Một Edge Function `telegram` (một file, deploy bằng cách dán vào Dashboard editor) làm cả 3 vai: webhook của Telegram, `op=cron` cho lịch nhắc, và `op=link/unlink/cancelled/restored` cho app gọi. Lịch nhắc do `pg_cron` chạy mỗi 15 phút gọi qua `pg_net`. Hai bảng mới `telegram_links` + `telegram_sent`; client chỉ được `select` dòng của mình, mọi ghi đều qua function (service_role).

**Tech Stack:** Deno (Edge Function, fetch thuần — không import `supabase-js`), Postgres + RLS, `pg_cron`/`pg_net`, ES modules phía client (không build, không dependency), Telegram Bot API.

**Spec:** `docs/superpowers/specs/2026-12-11-telegram-bot-design.md`
**Hướng dẫn triển khai (local-only):** `bot-telegram/README.md`

## Global Constraints

- UI và comment code viết **tiếng Việt**. Giữ nguyên quy ước này.
- App là PWA tĩnh: **không build, không dependency, không CDN**. Không được thêm package.
- **`supabase/` và `bot-telegram/` nằm trong `.gitignore`** — file trong hai thư mục đó KHÔNG commit được. Chỉ `js/**`, `docs/**`, `.gitignore` là commit được. Mỗi task nói rõ commit cái gì; task không có file commit được thì ghi "không commit".
- **Repo không có test runner.** Không có `pytest`/`vitest`/`npm test` để chạy. Thay cho TDD: mỗi task có bước kiểm tra bằng `deno check`, truy vấn SQL, `curl`, hoặc thao tác thật trong app/Telegram, kèm **kết quả mong đợi cụ thể**. Không được bỏ bước kiểm tra.
- Mọi chuỗi người dùng nhập, khi nối vào HTML của app → bắt buộc `esc()` (`js/utils.js`). Trong tin Telegram (`parse_mode: HTML`) → bắt buộc `esc()` của function.
- **Không bao giờ** log `BOT_TOKEN`, token liên kết, access token, refresh token.
- `BOT_TOKEN` và `WEBHOOK_SECRET` chỉ nằm trong Edge Function Secrets. Không vào repo, không vào `js/`.
- Hằng số lịch tồn tại ở **2 nơi phải khớp nhau**: `js/config.js` và khối đầu `supabase/functions/telegram/index.ts`.
- Cột của bảng khai ở **2 nơi phải khớp nhau**: `supabase/05_telegram.sql` và `toState()` trong `js/schema.js`.
- `TZ_OFFSET = 7`: Edge Function chạy UTC, mọi mốc giờ phải tính tường minh theo +07:00.
- Giờ gửi tin: `REMIND = { openHour: 9, nudgeHour: 17, todayHour: 9 }` (giờ Việt Nam).
- Bot username: `ios_ipay_fc_bot`. Project ref Supabase: `wrdljdygxktqvhkglhsk`.
- Commit message: **một dòng** kiểu conventional commit, **không** thêm trailer co-author.

## File Structure

| File | Trách nhiệm | Commit? |
|---|---|---|
| `.gitignore` | thêm `bot-telegram/` | ✅ |
| `bot-telegram/README.md` | hướng dẫn triển khai từng bước | ❌ |
| `bot-telegram/secrets.md` | nơi ghi `BOT_TOKEN` / `WEBHOOK_SECRET` thật | ❌ |
| `supabase/05_telegram.sql` | 2 bảng, RLS, grant | ❌ |
| `supabase/06_telegram_cron.sql` | `pg_cron` + `pg_net` + Vault | ❌ |
| `supabase/functions/telegram/index.ts` | toàn bộ bot: hằng số lịch, xác thực 3 nhánh, webhook, cron, notify | ❌ |
| `js/config.js` | `TELEGRAM = { bot }` | ✅ |
| `js/supabase.js` | `tables()`, `cols()`, `callTelegram()`, `tgToken/tgUnlink/tgNotify` | ✅ |
| `js/schema.js` | `telegram_links` → `d.telegram[pid]` | ✅ |
| `js/db.js` | re-export 3 hàm Telegram | ✅ |
| `js/views/account.js` | dòng "Kết nối Telegram" / "Ngắt kết nối" | ✅ |
| `js/views/event.js` | gọi `tgNotify` sau khi huỷ/khôi phục | ✅ |

Function là **một file** vì repo deploy bằng cách dán vào Dashboard editor; `_shared/` chỉ tiện với Supabase CLI. Đổi lại file dài (~450 dòng) — bù lại bằng thứ tự khối rõ ràng: hằng số → helper ngày → helper HTTP → dựng tin → webhook → cron → notify → `Deno.serve`.

---

### Task 1: Bot ở BotFather + thư mục `bot-telegram/`

**Files:**
- Modify: `.gitignore`
- Create: `bot-telegram/README.md`, `bot-telegram/secrets.md`

**Interfaces:**
- Consumes: không
- Produces: `BOT_TOKEN`, `WEBHOOK_SECRET` (ghi trong `bot-telegram/secrets.md`), bot `@ios_ipay_fc_bot` tồn tại

**Trạng thái:** `.gitignore` và 2 file tài liệu **đã làm xong**. Còn lại là các bước thao tác tay dưới đây.

- [ ] **Step 1: Xác nhận thư mục không bị track**

Run: `git status --short && git check-ignore -v bot-telegram/secrets.md`
Expected: `git status` chỉ hiện `M .gitignore`; `check-ignore` in ra `.gitignore:2:bot-telegram/`.

- [ ] **Step 2: Tạo bot**

Theo `bot-telegram/README.md` Bước 1: @BotFather → `/newbot` → tên `iOS FC`, username `ios_ipay_fc_bot` → `/setcommands` → `/setdescription`.

- [ ] **Step 3: Ghi `BOT_TOKEN` vào `bot-telegram/secrets.md`**

Thay `<dán sau khi làm Bước 1>` bằng token thật. **Không** dán token vào bất kỳ file nào khác.

- [ ] **Step 4: Sinh và ghi `WEBHOOK_SECRET`**

Run: `openssl rand -hex 32`
Ghi kết quả vào `bot-telegram/secrets.md`.

- [ ] **Step 5: Kiểm tra token sống**

Run (thay `<BOT_TOKEN>`): `curl -sS "https://api.telegram.org/bot<BOT_TOKEN>/getMe"`
Expected: `{"ok":true,...,"username":"ios_ipay_fc_bot",...}`

- [ ] **Step 6: Commit**

```bash
git add .gitignore
git commit -m "chore: bỏ qua thư mục bot-telegram"
```

---

### Task 2: Bảng `telegram_links` + `telegram_sent`

**Files:**
- Create: `supabase/05_telegram.sql` (không commit được)

**Interfaces:**
- Consumes: `public.players(pid)`, `public.current_pid()` từ `01_schema.sql`
- Produces: bảng `public.telegram_links(pid, chat_id, token, token_exp, linked_at)`, bảng `public.telegram_sent(date, pid, kind, sent_at)`; `authenticated` chỉ `select (pid, linked_at)` dòng của mình; `service_role` đủ quyền cả hai bảng

- [ ] **Step 1: Viết `supabase/05_telegram.sql`**

```sql
-- =====================================================================
--  top-seven · Bot Telegram
--  Chạy SAU 02_rls.sql. Hướng dẫn đầy đủ: bot-telegram/README.md
--
--  File này CHẠY LẠI ĐƯỢC bao nhiêu lần cũng được (drop policy if exists trước
--  mỗi create): Postgres không có "create policy if not exists", chạy lần hai mà
--  thiếu dòng drop là lỗi 42710 "policy already exists".
--
--  Cột của 2 bảng này phải khớp toState() trong js/schema.js.
-- =====================================================================

-- ===== telegram_links: pid <-> chat Telegram ==========================
-- Client KHÔNG ghi bảng này. Token do Edge Function tạo (op=link), chat_id do
-- webhook đặt — cả hai là service_role. Nếu để client upsert thì PostgREST sinh
-- INSERT ... ON CONFLICT DO UPDATE chạm cả chat_id, và phải thêm một trigger canh
-- cột kiểu t_players_guard để tài khoản bị chiếm không trỏ chat_id sang người khác
-- mà dội tin vào họ. Không cho ghi thì không cần canh.
create table if not exists public.telegram_links (
  pid       text primary key references public.players(pid) on delete cascade,
  chat_id   bigint unique,      -- NULL = chưa liên kết xong / đã ngắt
  token     text unique,        -- token dùng 1 lần, NULL sau khi liên kết
  token_exp timestamptz,
  linked_at timestamptz
);

-- ===== telegram_sent: sổ chống gửi trùng =============================
-- Có dòng = đã gửi. Nhờ nó cron chạy mỗi 15 phút mà không nhắc lại, và cửa sổ
-- gửi có thể rộng mà vẫn an toàn.
--
-- date CỐ Ý KHÔNG có FK sang events: tin 'open' gửi khi CHƯA ai đăng ký, mà dòng
-- events chỉ xuất hiện khi có người đăng ký (xem ensure_event / js/domain.js
-- ensureEvt). Có FK thì tin đầu tiên của mỗi buổi không bao giờ gửi được.
create table if not exists public.telegram_sent (
  date    date not null,
  pid     text not null references public.players(pid) on delete cascade,
  kind    text not null check (kind in ('open','nudge','today','cancelled','restored')),
  sent_at timestamptz not null default now(),
  primary key (date, pid, kind)
);

-- ===== Quyền =========================================================
-- Supabase mặc định GRANT ALL cho anon/authenticated trên bảng mới trong schema
-- public => phải revoke trước rồi grant đúng thứ cần.
revoke all on public.telegram_links, public.telegram_sent from anon, authenticated;

-- authenticated chỉ cần biết "mình đã kết nối chưa" -> 2 cột, không có chat_id:
-- chat_id là danh tính Telegram của người ta, chỉ service_role đọc.
grant select (pid, linked_at) on public.telegram_links to authenticated;

-- anon KHÔNG có quyền gì. Hệ quả bắt buộc ở client: tables() trong js/supabase.js
-- phải bỏ telegram_links khi chưa đăng nhập. Xin bảng không có quyền thì Postgres
-- trả 42501 (PostgREST gói thành HTTP 401) và làm chết CẢ lượt load.

-- service_role bỏ qua RLS nhưng KHÔNG bỏ qua GRANT, và project Supabase mới không
-- auto-grant cho role nào trên bảng mới. Thiếu 2 dòng này thì Edge Function trả
-- 42501 và lỗi hiện ra rất lệch hướng.
grant select, insert, update, delete on public.telegram_links to service_role;
grant select, insert, update, delete on public.telegram_sent  to service_role;

-- ===== RLS ===========================================================
alter table public.telegram_links enable row level security;
alter table public.telegram_sent  enable row level security;

-- Chỉ dòng của chính mình. Admin cũng KHÔNG đọc được dòng người khác (cố ý).
drop policy if exists tg_links_read on public.telegram_links;
create policy tg_links_read on public.telegram_links for select to authenticated
  using (pid = public.current_pid());

-- telegram_sent: không có policy nào => authenticated không select được dòng nào
-- kể cả khi lỡ được grant. Chỉ service_role (bỏ qua RLS) nhìn thấy.
```

- [ ] **Step 2: Chạy file trong SQL Editor**

Dashboard → SQL Editor → New query → dán toàn bộ `supabase/05_telegram.sql` → Run.
Expected: `Success. No rows returned`.

- [ ] **Step 3: Kiểm tra bảng và quyền**

```sql
select table_name from information_schema.tables
where table_schema = 'public' and table_name like 'telegram%' order by 1;

select grantee, table_name, privilege_type from information_schema.role_table_grants
where table_name like 'telegram%' order by grantee, table_name, privilege_type;
```

Expected:
- Truy vấn 1: đúng 2 dòng `telegram_links`, `telegram_sent`.
- Truy vấn 2: `service_role` có SELECT/INSERT/UPDATE/DELETE trên **cả hai** bảng;
  `authenticated` chỉ có SELECT trên `telegram_links`; **không có dòng nào của `anon`**.

- [ ] **Step 4: Kiểm tra chạy lại được**

Chạy lại y nguyên file lần thứ hai trong SQL Editor.
Expected: `Success`, không có lỗi `42710 policy already exists`.

- [ ] **Step 5: Không commit**

Run: `git status --short`
Expected: không có file nào của `supabase/` xuất hiện (thư mục nằm trong `.gitignore`).

---

### Task 3: Edge Function — khung, xác thực 3 nhánh, `op=whoami`

**Files:**
- Create: `supabase/functions/telegram/index.ts` (không commit được)

**Interfaces:**
- Consumes: bảng của Task 2; secrets `BOT_TOKEN`, `WEBHOOK_SECRET`; `SUPABASE_URL` + khoá bí mật do Supabase inject
- Produces: hằng số `TZ_OFFSET`/`SCHED`/`REG`/`REMIND`; helper ngày `vn()`, `shiftKey()`, `todayKey()`, `alignKey()`, `kickoff()`, `endTime()`, `deadline()`, `regOpenAt()`, `upcoming(n, now)`, `fmtDate(k)`; helper HTTP `sr()`, `srJson()`, `tg()`, `esc()`, `eqConst()`; endpoint `POST {op:"whoami"}`

- [ ] **Step 1: Viết khối đầu file — hằng số, lịch, helper**

```ts
// File này chạy trên Deno ở phía Supabase, KHÔNG phải trong trình duyệt hay Node.
// Editor không bật Deno sẽ báo đỏ "Cannot find name 'Deno'" — đó là tiếng ồn của
// editor, không phải lỗi thật. Kiểm tra đúng bằng: deno check index.ts
//
// Bot Telegram @ios_ipay_fc_bot: nhắc lịch, đăng ký / huỷ đăng ký, thông báo huỷ-khôi phục.
// Deploy: Dashboard → Edge Functions → Via Editor, tên "telegram", và PHẢI TẮT
// "Verify JWT" — Telegram không gửi được header Authorization.
// Hướng dẫn đầy đủ: bot-telegram/README.md (không nằm trong repo).

/* ===== Hằng số lịch — PHẢI KHỚP js/config.js =====
   Deno không đọc được js/config.js lúc chạy nên buộc phải có bản sao ở đây.
   ĐỔI LỊCH ĐÁ = SỬA CẢ HAI CHỖ.
   (Tiền lệ cùng kiểu: EMAIL_DOMAIN trong admin-users/index.ts) */
const TZ_OFFSET = 7;   // Edge Function chạy UTC; đội đá theo giờ Việt Nam
const SCHED = {
  weekday: 2, time: "18:00", durationMin: 90,
  venue: "Sân bóng La Thành", opponent: "Android đáng ghét", seasonStart: "2026-12-08",
};
const REG = { maxPlayers: 12, openDaysBefore: 5, closeHoursBefore: 6 };

// Giờ gửi tin, theo giờ Việt Nam. Chỉ có ở đây (app không cần biết).
const REMIND = { openHour: 9, nudgeHour: 17, todayHour: 9 };

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

/* ===== Ngày tháng =====
   Mọi mốc giờ tính TƯỜNG MINH theo +07:00. Dùng Date.UTC rồi trừ TZ_OFFSET, không
   bao giờ dùng getHours()/new Date(y,m,d) — chúng theo giờ máy, mà máy ở đây là UTC. */
const pad2 = (n: number) => String(n).padStart(2, "0");
const parts = (k: string) => k.split("-").map(Number) as [number, number, number];

// Mốc "hour:min giờ Việt Nam của ngày k (dịch dayShift ngày)" -> Date thật
function vn(k: string, hour: number, min = 0, dayShift = 0) {
  const [y, m, d] = parts(k);
  return new Date(Date.UTC(y, m - 1, d + dayShift, hour - TZ_OFFSET, min));
}
const shiftKey = (k: string, days: number) => {
  const [y, m, d] = parts(k);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const dowOf = (k: string) => { const [y, m, d] = parts(k); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
// Hôm nay theo giờ Việt Nam, không theo UTC: 06:00 giờ VN là 23:00 UTC HÔM TRƯỚC.
const todayKey = (now: Date) => new Date(now.getTime() + TZ_OFFSET * 3600000).toISOString().slice(0, 10);
const alignKey = (k: string) => shiftKey(k, (SCHED.weekday - dowOf(k) + 7) % 7);

const kickoff = (k: string) => vn(k, +SCHED.time.slice(0, 2), +SCHED.time.slice(3));
const endTime = (k: string) => new Date(kickoff(k).getTime() + SCHED.durationMin * 60000);
const deadline = (k: string) => new Date(kickoff(k).getTime() - REG.closeHoursBefore * 3600000);
// 00:00 giờ VN của ngày cách buổi đá openDaysBefore ngày — khớp regOpenAt trong js/domain.js
const regOpenAt = (k: string) => vn(k, 0, 0, -REG.openDaysBefore);

const START = alignKey(SCHED.seasonStart);
// n buổi tới theo lịch cố định. KHÔNG lọc buổi đã huỷ — phía gọi tự lọc theo
// events.cancelled, vì chỉ nó mới biết cần bỏ qua hay vẫn phải nói về buổi đó.
function upcoming(n: number, now = new Date()) {
  let k = alignKey(todayKey(now));
  while (endTime(k) <= now) k = shiftKey(k, 7);
  if (k < START) k = START;
  const res: string[] = [];
  for (let i = 0; i < n; i++, k = shiftKey(k, 7)) res.push(k);
  return res;
}
const fmtDate = (k: string) => { const [y, m, d] = parts(k); return `${WEEKDAYS[dowOf(k)]}, ${pad2(d)}/${pad2(m)}/${y}`; };

// esc() cho tin Telegram gửi parse_mode: HTML. Cùng kỷ luật với esc() trong
// js/utils.js — tên cầu thủ là chuỗi người dùng nhập.
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
```

- [ ] **Step 2: Viết khối khoá bí mật + HTTP (nối tiếp cùng file)**

```ts
/* ===== Khoá bí mật =====
   Y như admin-users/index.ts: thử lần lượt 3 nguồn nên hầu như không phải khai tay. */
const URL_ = Deno.env.get("SUPABASE_URL")!;
const secretKeys = (() => {
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); } catch { return {}; }
})();
const SR = Deno.env.get("SERVICE_ROLE_KEY")
  ?? secretKeys.default
  ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!SR) throw new Error("Thiếu khoá bí mật: thêm secret SERVICE_ROLE_KEY cho function");

// Chỉ TÊN biến, không bao giờ trả về giá trị khoá. Dùng để chẩn đoán qua op whoami.
const KEY_SOURCE = Deno.env.get("SERVICE_ROLE_KEY") ? "SERVICE_ROLE_KEY"
  : secretKeys.default ? "SUPABASE_SECRET_KEYS.default"
  : "SUPABASE_SERVICE_ROLE_KEY";

// Key kiểu cũ là JWT (eyJ…) nên đi được ở Authorization; key mới (sb_secret_…) KHÔNG
// phải JWT, chỉ được đặt ở header apikey.
const isJwt = SR.startsWith("eyJ");

const BOT = Deno.env.get("BOT_TOKEN");
if (!BOT) throw new Error("Thiếu secret BOT_TOKEN (xem bot-telegram/README.md bước 4)");
const HOOK = Deno.env.get("WEBHOOK_SECRET");
if (!HOOK) throw new Error("Thiếu secret WEBHOOK_SECRET (xem bot-telegram/README.md bước 4)");

const enc = encodeURIComponent;

const sr = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}${path}`, {
    ...init,
    headers: {
      apikey: SR,
      ...(isJwt ? { Authorization: `Bearer ${SR}` } : {}),
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

// Lỗi quyền của Postgres (42501) phải nói thẳng ra câu grant cần chạy: service_role
// bỏ qua RLS nhưng KHÔNG bỏ qua GRANT, và nhầm hai thứ này rất tốn thời gian.
async function srJson(path: string, init: RequestInit = {}) {
  const r = await sr(path, init);
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    let code = "";
    try { code = JSON.parse(body)?.code || ""; } catch { /* không phải JSON */ }
    const hint = code === "42501"
      ? " — chạy: grant select, insert, update, delete on public.telegram_links, public.telegram_sent to service_role;"
      : "";
    throw new Error(`REST ${r.status} ${path.split("?")[0]}${hint}: ${body.slice(0, 200)}`);
  }
  return r.status === 204 ? null : await r.json().catch(() => null);
}

const MIN = { Prefer: "return=minimal" };

/* ===== Telegram Bot API ===== */
// KHÔNG log body của request (có token liên kết trong /start) và không log BOT_TOKEN.
async function tg(method: string, body: unknown) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ ok: false, description: "không parse được phản hồi" }));
  // "message is not modified" là bình thường khi editMessageText gửi lại nội dung y cũ.
  if (!j.ok && !String(j.description ?? "").includes("message is not modified")) {
    console.error(`tg ${method} lỗi ${j.error_code}: ${j.description}`);
  }
  return j;
}

// So sánh thời gian hằng: webhook secret là cổng duy nhất của nhánh Telegram.
function eqConst(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let v = 0;
  for (let i = 0; i < x.length; i++) v |= x[i] ^ y[i];
  return v === 0;
}
```

- [ ] **Step 3: Viết `Deno.serve` với 3 nhánh xác thực + `op=whoami`**

```ts
// Chỉ cho phép đúng các origin của app (op=link/unlink/cancelled/restored gọi từ
// trình duyệt). Webhook của Telegram không phải trình duyệt nên không cần CORS.
const ALLOW = ["https://xhiew.github.io", "http://localhost:8000", "http://127.0.0.1:8000"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": ALLOW.includes(origin ?? "") ? origin! : ALLOW[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
});

Deno.serve(async req => {
  const h = cors(req.headers.get("origin"));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  /* ===== Nhánh 1: webhook của Telegram =====
     verify_jwt đã tắt, nên header secret này là cổng duy nhất. */
  const hook = req.headers.get("x-telegram-bot-api-secret-token");
  if (hook !== null) {
    if (!eqConst(hook, HOOK)) return json({ error: "Sai secret" }, 401);
    // Telegram coi MỌI 200 là "đã nhận xong". Lỗi bên trong vẫn trả 200: để nó gửi
    // lại update thì chỉ lặp lại đúng lỗi đó mãi, và chặn cả các update sau.
    try { await onUpdate(await req.json()); }
    catch (e) { console.error("update lỗi:", e instanceof Error ? e.message : e); }
    return json({ ok: true });
  }

  /* ===== Nhánh 2 & 3: cron hoặc app ===== */
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!bearer) return json({ error: "Chưa đăng nhập" }, 401);

  const isCron = eqConst(bearer, SR);

  // Người gọi là app: hỏi GoTrue token này là ai (không tự giải JWT), rồi lấy
  // pid/role TỪ DATABASE theo uid — không bao giờ tin field trong body.
  let acc: { pid: string | null; role: string } | null = null;
  if (!isCron) {
    const me = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SR, Authorization: `Bearer ${bearer}` } });
    if (!me.ok) return json({ error: `GoTrue không nhận token (${me.status}). Đăng xuất rồi đăng nhập lại.` }, 401);
    const uid = (await me.json())?.id;
    if (!uid) return json({ error: "GoTrue không trả về user id" }, 401);
    try {
      acc = (await srJson(`/rest/v1/accounts?select=pid,role&auth_user_id=eq.${uid}`))?.[0] ?? null;
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "Không đọc được bảng accounts" }, 502);
    }
    if (!acc) return json({ error: "Tài khoản này chưa được gắn vào bảng accounts" }, 403);
  }

  let body: Record<string, string> = {};
  try { body = await req.json(); } catch { /* không có body */ }

  // Chẩn đoán: trả về đúng những gì người gọi vốn đã biết về chính mình.
  if (body.op === "whoami") {
    const links = isCron ? (await srJson(`/rest/v1/telegram_links?select=pid`))?.length ?? 0 : null;
    return json({ caller: isCron ? "cron" : "app", account: acc, keySource: KEY_SOURCE, links });
  }

  return json({ error: `op không hợp lệ: ${String(body.op ?? "")}` }, 400);
});

// Tạm thời để webhook không làm sập file khi chưa viết Task 4.
async function onUpdate(_u: unknown) { /* Task 4 */ }
```

- [ ] **Step 4: Kiểm tra cú pháp**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: `Check file:///...index.ts` và không có dòng `error:`.
Nếu máy chưa có Deno: `brew install deno`.

- [ ] **Step 5: Deploy + đặt secrets**

Theo `bot-telegram/README.md` Bước 4: Dashboard → Edge Functions → Via Editor, tên `telegram`, dán file. **Tắt Verify JWT.** Thêm secrets `BOT_TOKEN`, `WEBHOOK_SECRET`.

- [ ] **Step 6: Kiểm tra 3 nhánh xác thực**

```bash
F=https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/telegram

# (a) không header nào -> 401
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$F" -H 'Content-Type: application/json' -d '{"op":"whoami"}'

# (b) secret webhook sai -> 401
curl -sS -X POST "$F" -H 'X-Telegram-Bot-Api-Secret-Token: sai-be-bet' -d '{}'

# (c) service_role -> whoami của cron
curl -sS -X POST "$F" -H "Authorization: Bearer <SERVICE_ROLE_KEY>" \
  -H 'Content-Type: application/json' -d '{"op":"whoami"}'
```

Expected:
- (a) `401`
- (b) `{"error":"Sai secret"}`
- (c) `{"caller":"cron","account":null,"keySource":"...","links":0}`

Nếu (c) trả lỗi có chữ `42501`: chạy đúng câu `grant` mà nó in ra.

- [ ] **Step 7: Không commit**

Run: `git status --short`
Expected: không có file nào của `supabase/`.

---

### Task 4: Webhook — `/start <token>` liên kết, `/huylienket`

**Files:**
- Modify: `supabase/functions/telegram/index.ts` (thay hàm `onUpdate` tạm ở Task 3)

**Interfaces:**
- Consumes: `srJson()`, `tg()`, `esc()`, `enc`, `MIN` (Task 3); bảng `telegram_links` (Task 2)
- Produces: `onUpdate(u)`, `linkOf(chatId)` → `{ pid } | null`, `playerName(pid)` → `string`, `unlinkPid(pid)`

- [ ] **Step 1: Thay hàm `onUpdate` tạm bằng khối thật**

Xoá dòng `async function onUpdate(_u: unknown) { /* Task 4 */ }` ở cuối file, thay bằng:

```ts
/* ===== Đọc dữ liệu (service_role) ===== */
const linkOf = async (chatId: number) =>
  (await srJson(`/rest/v1/telegram_links?select=pid&chat_id=eq.${chatId}`))?.[0] ?? null;

const playerName = async (pid: string) =>
  (await srJson(`/rest/v1/players?select=name&pid=eq.${enc(pid)}`))?.[0]?.name ?? pid;

const unlinkPid = (pid: string) =>
  srJson(`/rest/v1/telegram_links?pid=eq.${enc(pid)}`, {
    method: "PATCH", headers: MIN,
    body: JSON.stringify({ chat_id: null, linked_at: null, token: null, token_exp: null }),
  });

const say = (chatId: number, text: string, kb?: unknown) =>
  tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: kb, link_preview_options: { is_disabled: true } });

/* ===== Webhook ===== */
async function onUpdate(u: any) {
  if (u?.callback_query) return await onCallback(u.callback_query);
  const msg = u?.message;
  const chatId = msg?.chat?.id;
  const text = String(msg?.text ?? "").trim();
  if (!chatId || !text) return;

  // Lệnh trong group có dạng /lich@ios_ipay_fc_bot
  const cmd = text.split(/\s+/)[0].split("@")[0];
  const arg = text.slice(text.split(/\s+/)[0].length).trim();

  if (cmd === "/start") return await onStart(chatId, arg);
  if (cmd === "/lich") return await onLich(chatId);
  if (cmd === "/huylienket") return await onUnlink(chatId);
  await say(chatId, "Mình hiểu <b>/lich</b> (xem buổi tới và đăng ký) và <b>/huylienket</b>.");
}

async function onStart(chatId: number, token: string) {
  if (!token) {
    return void await say(chatId, "Mở app <b>iOS FC</b> → Tài khoản → <b>Kết nối Telegram</b>, rồi bấm vào link nó mở ra.");
  }
  const row = (await srJson(`/rest/v1/telegram_links?select=pid,token_exp&token=eq.${enc(token)}`))?.[0];
  if (!row || !row.token_exp || new Date(row.token_exp).getTime() < Date.now()) {
    return void await say(chatId, "Mã liên kết hết hạn hoặc đã dùng. Mở app rồi bấm <b>Kết nối Telegram</b> lần nữa.");
  }
  // chat_id là unique: một tài khoản Telegram chỉ gắn được một cầu thủ. Nếu chat này
  // đang gắn người khác thì nhả ra trước, không thì INSERT sau vi phạm unique.
  await srJson(`/rest/v1/telegram_links?chat_id=eq.${chatId}&pid=neq.${enc(row.pid)}`, {
    method: "PATCH", headers: MIN, body: JSON.stringify({ chat_id: null, linked_at: null }),
  });
  await srJson(`/rest/v1/telegram_links?pid=eq.${enc(row.pid)}`, {
    method: "PATCH", headers: MIN,
    // token về NULL ngay: token dùng 1 lần, mở lại cùng link phải báo hết hạn.
    body: JSON.stringify({ chat_id: chatId, linked_at: new Date().toISOString(), token: null, token_exp: null }),
  });
  const name = await playerName(row.pid);
  await say(chatId, `Đã kết nối với <b>${esc(name)}</b> ✅\nTừ giờ mình nhắc lịch đá ở đây. Gõ /lich để xem buổi tới.`);
}

async function onUnlink(chatId: number) {
  const link = await linkOf(chatId);
  if (!link) return void await say(chatId, "Chat này chưa kết nối với tài khoản nào.");
  await unlinkPid(link.pid);
  await say(chatId, "Đã ngắt kết nối. Mình sẽ không nhắc lịch ở đây nữa.");
}

// Tạm thời để file không sập khi chưa viết Task 6.
async function onCallback(_cq: any) { /* Task 6 */ }
async function onLich(chatId: number) { await say(chatId, "Sắp có."); /* Task 6 */ }
```

- [ ] **Step 2: Kiểm tra cú pháp**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: không có dòng `error:`.

- [ ] **Step 3: Deploy lại + trỏ webhook**

Dán lại file vào Dashboard editor → Deploy. Rồi chạy `setWebhook` theo `bot-telegram/README.md` Bước 5.

Run: `curl -sS "https://api.telegram.org/bot<BOT_TOKEN>/getWebhookInfo"`
Expected: `"pending_update_count":0`, không có `last_error_message`.

- [ ] **Step 4: Thử `/start` không token**

Gửi `/start` cho `@ios_ipay_fc_bot` trong Telegram.
Expected: bot trả câu hướng dẫn mở app.

- [ ] **Step 5: Thử liên kết bằng token tạo tay**

Trong SQL Editor (thay `p1` bằng pid thật của anh):

```sql
insert into public.telegram_links (pid, token, token_exp)
values ('p1', 'test-token-123', now() + interval '10 minutes')
on conflict (pid) do update
  set token = excluded.token, token_exp = excluded.token_exp;
```

Rồi mở `https://t.me/ios_ipay_fc_bot?start=test-token-123`.
Expected: bot trả "Đã kết nối với **<tên p1>** ✅".

```sql
select pid, chat_id is not null as linked, token, linked_at from public.telegram_links;
-- linked = true, token = NULL
```

- [ ] **Step 6: Thử dùng lại token đã dùng**

Mở lại đúng link `https://t.me/ios_ipay_fc_bot?start=test-token-123`.
Expected: "Mã liên kết hết hạn hoặc đã dùng."

- [ ] **Step 7: Thử `/huylienket`**

Gửi `/huylienket`.
Expected: "Đã ngắt kết nối." và `select chat_id from telegram_links where pid='p1'` → `NULL`.

- [ ] **Step 8: Không commit**

Run: `git status --short`
Expected: không có file nào của `supabase/`.

---

### Task 5: App — nút "Kết nối Telegram"

**Files:**
- Modify: `js/config.js`, `js/supabase.js`, `js/schema.js`, `js/db.js`, `js/views/account.js`
- Modify: `supabase/functions/telegram/index.ts` (thêm `op=link`, `op=unlink`)

**Interfaces:**
- Consumes: `callTelegram` dựa trên `BASE`/`KEY`/`session`/`fresh()` có sẵn trong `js/supabase.js`
- Produces:
  - Function: `POST {op:"link"}` → `{ token: string }`; `POST {op:"unlink"}` → `{ ok: true }`
  - `js/config.js`: `TELEGRAM = { bot: "ios_ipay_fc_bot" }`
  - `js/supabase.js`: `tgToken(): Promise<string>`, `tgUnlink(): Promise<object>`, `tgNotify(date: string, kind: "cancelled"|"restored"): Promise<object>`
  - `js/db.js`: re-export 3 hàm trên
  - `state.data.telegram[pid] === true` khi đã kết nối

- [ ] **Step 1: Thêm `op=link` / `op=unlink` vào function**

Trong `Deno.serve`, ngay **trước** dòng `return json({ error: \`op không hợp lệ...\` }, 400);`:

```ts
  /* ===== App gọi: tạo token liên kết =====
     pid lấy từ DB theo uid. Admin có pid NULL (không có dòng players) nên không
     kết nối được — cố ý: tin nhắc là chuyện của cầu thủ. */
  if (body.op === "link" || body.op === "unlink") {
    if (isCron) return json({ error: "op này chỉ dành cho app" }, 400);
    const pid = acc!.pid;
    if (!pid) return json({ error: "HLV Trưởng không có hồ sơ cầu thủ nên không kết nối được Telegram" }, 400);

    if (body.op === "unlink") {
      await unlinkPid(pid);
      return json({ ok: true });
    }
    // 24 byte -> base64url 32 ký tự, dưới giới hạn 64 ký tự payload `start` của Telegram
    const raw = crypto.getRandomValues(new Uint8Array(24));
    const token = btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await srJson(`/rest/v1/telegram_links?on_conflict=pid`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ pid, token, token_exp: new Date(Date.now() + 600000).toISOString() }]),
    });
    return json({ token });
  }

  /* ===== App (admin) gọi: thông báo huỷ / khôi phục — Task 8 ===== */
```

- [ ] **Step 2: `deno check` + deploy lại**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: không có `error:`.
Rồi dán lại vào Dashboard editor → Deploy.

- [ ] **Step 3: Thêm `TELEGRAM` vào `js/config.js`**

Nối vào cuối file:

```js
// Bot Telegram nhắc lịch & đăng ký. Chỉ username công khai của bot — BOT_TOKEN nằm
// trong Secrets của Edge Function, KHÔNG bao giờ vào repo.
// Lịch/giới hạn đăng ký ở trên có BẢN SAO trong supabase/functions/telegram/index.ts
// (Deno không đọc được file này lúc chạy): đổi lịch là phải sửa cả hai chỗ.
export const TELEGRAM = { bot: "ios_ipay_fc_bot" };
```

- [ ] **Step 4: `js/supabase.js` — `cols()` và `tables()`**

Thay khối `cols`/`sel` hiện có:

```js
const cols = table => table !== "accounts" ? "*"
  : signedIn() ? "pid,username,role" : "pid,username";
const sel = table => rest(`${table}?select=${cols(table)}`);
```

bằng:

```js
const cols = table =>
  table === "accounts" ? (signedIn() ? "pid,username,role" : "pid,username")
  // chat_id không cấp cho client (danh tính Telegram của người ta); chỉ cần biết
  // "đã kết nối chưa"
  : table === "telegram_links" ? "pid,linked_at"
  : "*";
const sel = table => rest(`${table}?select=${cols(table)}`);
```

Và thay dòng `const TABLES = [...]` bằng:

```js
const TABLES = ["players", "events", "registrations", "event_players", "lineups", "accounts", "avatars"];
// telegram_links KHÔNG cấp quyền cho anon (xem supabase/05_telegram.sql). Xin bảng
// không có quyền thì Postgres trả 42501, PostgREST gói thành HTTP 401 và làm chết
// CẢ lượt load -> màn đăng nhập trắng. Vì vậy chỉ nạp khi đã đăng nhập.
const tables = () => (signedIn() ? [...TABLES, "telegram_links"] : TABLES);
```

Trong `load()`, thay 2 dòng:

```js
      const rows = await Promise.all(TABLES.map(sel));
      state.data = toState(Object.fromEntries(TABLES.map((n, i) => [n, rows[i] || []])));
```

bằng:

```js
      const tb = tables();
      const rows = await Promise.all(tb.map(sel));
      state.data = toState(Object.fromEntries(tb.map((n, i) => [n, rows[i] || []])));
```

Và trong nhánh fallback `data.json` của `load()`, thêm `d.telegram ??= {};` vào dòng khởi tạo:

```js
    d.players ??= {}; d.events ??= {}; d.pins ??= {}; d.accounts ??= {}; d.avatars ??= {}; d.telegram ??= {};
```

- [ ] **Step 5: `js/supabase.js` — `callTelegram` + 3 hàm**

Thêm ngay sau hàm `adminUsers`:

```js
/* ===== Bot Telegram =====
   Function `telegram` giữ BOT_TOKEN, và tự tra pid/role trong DB theo uid của token
   — client không gửi pid, không ghi bảng telegram_links. */
async function callTelegram(body) {
  if (!(await fresh())) throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại giúp mình");
  const r = await fetch(`${BASE}/functions/v1/telegram`, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Lỗi ${r.status} khi gọi bot Telegram`);
  return j;
}

export const tgToken = () => callTelegram({ op: "link" }).then(j => j.token);
export const tgUnlink = () => callTelegram({ op: "unlink" });
// kind: "cancelled" | "restored"
export const tgNotify = (date, kind) => callTelegram({ op: kind, date });
```

- [ ] **Step 6: `js/schema.js` — map bảng mới**

Thay dòng khởi tạo trong `toState`:

```js
  const d = { players: {}, events: {}, pins: {}, accounts: {}, avatars: {} };
```

bằng:

```js
  const d = { players: {}, events: {}, pins: {}, accounts: {}, avatars: {}, telegram: {} };
```

Và thêm ngay trước `return prune(d);`:

```js
  // telegram_links: client chỉ được select (pid, linked_at) dòng của chính mình, nên
  // bảng này luôn có 0 hoặc 1 dòng. Chỉ cần biết "đã kết nối chưa".
  for (const r of t.telegram_links || []) if (r.linked_at) d.telegram[r.pid] = true;
```

- [ ] **Step 7: `js/db.js` — re-export**

Thêm ngay sau khối `deleteAvatarFile`:

```js
/* ===== Bot Telegram =====
   Token liên kết và lệnh gửi thông báo đều do Edge Function `telegram` làm (nó giữ
   BOT_TOKEN). Giống uploadAvatarFile: CHỜ MẠNG thật, không xếp vào hàng đợi op —
   phải có token rồi mới mở được link Telegram. */
export const tgToken = isSupabase ? sb.tgToken
  : async () => { throw new Error("Backend json không có bot Telegram"); };
export const tgUnlink = isSupabase ? sb.tgUnlink : async () => {};
export const tgNotify = isSupabase ? sb.tgNotify : async () => {};
```

- [ ] **Step 8: `js/views/account.js` — dòng trong menu**

Sửa import dòng 2–8:

```js
import { ACCOUNTS, PIN_LEN, SUPABASE, TELEGRAM } from "../config.js";
import { state, REPO, hasToken, saveToken, load, isSupabase, tgToken, tgUnlink as tgUnlinkCall } from "../db.js";
```

(`tgUnlink as tgUnlinkCall`: action cũng tên `tgUnlink`, không đổi tên thì nó tự gọi chính nó.)

Và thêm `confirmDialog`, `busyBtn` vào import từ `../ui.js`.

Thêm hàm dựng dòng, ngay trước `function menuSheet()`:

```js
// Kết nối Telegram: chỉ cầu thủ. Admin có pid NULL nên không có dòng telegram_links.
const tgRow = pid => state.data.telegram?.[pid]
  ? `<button class="li" data-act="tgUnlink">${icon("share")}<span class="grow">Telegram</span><span class="chip st-open">Đã kết nối</span></button>`
  : `<button class="li" data-act="tgLink">${icon("share")}<span class="grow">Kết nối Telegram</span><span class="chip st-pending">Chưa kết nối</span></button>`;
```

Trong `menuSheet()`, thêm dòng vào khối `${!adm ? ...}` — ngay sau nút "Đổi mã PIN":

```js
      <button class="li" data-act="changePin">${icon("lock")}<span class="grow">Đổi mã PIN</span>${icon("chevronRight", 16)}</button>
      ${tgRow(u.id)}` : ""}
```

- [ ] **Step 9: `js/views/account.js` — 2 action**

Thêm vào object `actions`, ngay trước `async reload()`:

```js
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
```

- [ ] **Step 10: Kiểm tra trong trình duyệt**

Run: `python3 -m http.server 8000` rồi mở `http://localhost:8000`

1. Đăng nhập bằng tài khoản cầu thủ → Tài khoản → thấy dòng **Kết nối Telegram** / chip "Chưa kết nối".
2. Bấm → Telegram mở ra → bấm Bắt đầu → bot trả "Đã kết nối với <tên anh> ✅".
3. Về app → "Tải lại dữ liệu" → chip đổi thành **Đã kết nối**.
4. Bấm dòng đó → xác nhận → chip về "Chưa kết nối".
5. DevTools Console: **không có lỗi đỏ**.

Expected: cả 5 bước đúng như trên.

- [ ] **Step 11: Kiểm tra bẫy 42501 — màn đăng nhập khi chưa đăng nhập**

Đăng xuất, rồi tải lại trang (`Cmd+Shift+R`).
Expected: màn đăng nhập hiện đủ mặt mọi người; Console **không** có lỗi `401`; header **không** hiện chip lỗi đồng bộ. Nếu có → `tables()` chưa đúng.

- [ ] **Step 12: Đăng nhập bằng HLV Trưởng**

Expected: menu Tài khoản của admin **không** có dòng Telegram.

- [ ] **Step 13: Commit**

```bash
git add js/config.js js/supabase.js js/schema.js js/db.js js/views/account.js
git commit -m "feat: kết nối tài khoản Telegram trong tab Tài khoản"
```

---

### Task 6: Thẻ buổi đá, nút Đi / Không đi, `/lich`

**Files:**
- Modify: `supabase/functions/telegram/index.ts` (thay 2 hàm tạm `onCallback`, `onLich`)

**Interfaces:**
- Consumes: helper ngày + `srJson()` + `say()` + `linkOf()` (Task 3, 4)
- Produces:
  - `ctxOf(k)` → `{ names: Map<string,string>, cancelled: boolean, regs: Reg[], confirmed: Reg[], waitlist: Reg[] }`
  - `cardOf(k, pid, ctx)` → `{ text: string, kb: object | undefined }` (thuần, không gọi mạng)
  - `onCallback(cq)`, `onLich(chatId)`
  - `callback_data` có dạng `r:<YYYY-MM-DD>:<yes|no>`

- [ ] **Step 1: Thêm khối đọc dữ liệu + dựng thẻ**

Thêm ngay trước hàm `onUpdate`:

```ts
/* ===== Dữ liệu một buổi đá =====
   Gom 3 truy vấn vào MỘT ctx rồi truyền xuống: dựng thẻ cho 15 người mà mỗi người
   lại query lại là 45 request cho một lượt nhắc. */
type Reg = { pid: string; status: string; t: string | number };
type Ctx = {
  names: Map<string, string>;
  cancelled: boolean;
  regs: Reg[];
  confirmed: Reg[];
  waitlist: Reg[];
};

async function ctxOf(k: string): Promise<Ctx> {
  const [players, events, regsRaw] = await Promise.all([
    srJson(`/rest/v1/players?select=pid,name`),
    srJson(`/rest/v1/events?select=cancelled&date=eq.${k}`),
    srJson(`/rest/v1/registrations?select=pid,status,t&date=eq.${k}`),
  ]);
  const names = new Map<string, string>((players ?? []).map((p: any) => [p.pid, p.name]));
  // Bỏ đăng ký của cầu thủ đã bị xoá, y như regLists() trong js/domain.js
  const regs: Reg[] = (regsRaw ?? []).filter((r: Reg) => names.has(r.pid));
  // t là bigint -> PostgREST trả về STRING. Không Number() thì "1796291458723" so
  // sánh theo thứ tự chữ và thứ tự chốt sai hoàn toàn.
  const yes = regs.filter(r => r.status === "yes").sort((a, b) => Number(a.t) - Number(b.t));
  return {
    names,
    cancelled: !!(events ?? [])[0]?.cancelled,
    regs,
    confirmed: yes.slice(0, REG.maxPlayers),
    waitlist: yes.slice(REG.maxPlayers),
  };
}

const regOpenNow = (k: string, ctx: Ctx, now = new Date()) =>
  !ctx.cancelled && now >= regOpenAt(k) && now < deadline(k);

// Thuần, không gọi mạng: dùng cho cả tin nhắc, /lich, và sửa tin sau khi bấm nút.
function cardOf(k: string, pid: string, ctx: Ctx) {
  const nameOf = (p: string) => esc(ctx.names.get(p) ?? p);
  let s = `<b>${fmtDate(k)} · ${SCHED.time}</b>\n${esc(SCHED.venue)} · vs ${esc(SCHED.opponent)}`;
  if (ctx.cancelled) s += `\n\n⚠️ <b>Trận đã bị huỷ</b>`;

  const i = ctx.confirmed.findIndex(r => r.pid === pid);
  const w = ctx.waitlist.findIndex(r => r.pid === pid);
  const mine = ctx.regs.find(r => r.pid === pid);
  s += i >= 0 ? `\n\nBạn: <b>chốt</b> (#${i + 1}/${REG.maxPlayers})`
    : w >= 0 ? `\n\nBạn: <b>danh sách chờ</b> (#${w + 1})`
    : mine?.status === "no" ? `\n\nBạn: <b>không đi</b>`
    : `\n\nBạn: <b>chưa trả lời</b>`;

  s += `\n\nChốt (${ctx.confirmed.length}/${REG.maxPlayers}): ${ctx.confirmed.map(r => nameOf(r.pid)).join(", ") || "—"}`;
  if (ctx.waitlist.length) s += `\nChờ: ${ctx.waitlist.map(r => nameOf(r.pid)).join(", ")}`;

  const kb = regOpenNow(k, ctx)
    ? { inline_keyboard: [[
        { text: "✅ Đi", callback_data: `r:${k}:yes` },
        { text: "❌ Không đi", callback_data: `r:${k}:no` },
      ]] }
    : undefined;
  return { text: s, kb };
}
```

- [ ] **Step 2: Thay 2 hàm tạm bằng khối thật**

Xoá:

```ts
async function onCallback(_cq: any) { /* Task 6 */ }
async function onLich(chatId: number) { await say(chatId, "Sắp có."); /* Task 6 */ }
```

Thay bằng:

```ts
async function onCallback(cq: any) {
  const chatId = cq?.message?.chat?.id;
  const answer = (text: string, alert = true) =>
    tg("answerCallbackQuery", { callback_query_id: cq.id, text, show_alert: alert });
  if (!chatId) return;

  const link = await linkOf(chatId);
  if (!link) return void await answer("Chưa kết nối tài khoản. Mở app → Tài khoản → Kết nối Telegram.");

  const m = /^r:(\d{4}-\d{2}-\d{2}):(yes|no)$/.exec(String(cq.data ?? ""));
  if (!m) return void await answer("Nút này mình không hiểu.");
  const [, k, status] = m;

  const ctx = await ctxOf(k);
  // Thứ tự 3 lần chặn này là có ý: huỷ trận nói trước, vì nó là lý do mạnh nhất.
  if (ctx.cancelled) return void await answer("Bạn không thể thao tác vì trận đấu bị huỷ");
  const now = new Date();
  if (now < regOpenAt(k)) {
    // Tính ngày mở từ KHOÁ NGÀY, không từ regOpenAt().getUTCDate(): 00:00 giờ VN là
    // 17:00 UTC NGÀY HÔM TRƯỚC, nên đọc ngày/tháng theo UTC sẽ in lệch 1 ngày.
    const [, om, od] = parts(shiftKey(k, -REG.openDaysBefore));
    return void await answer(`Chưa mở đăng ký. Mở từ ${pad2(od)}/${pad2(om)}.`);
  }
  if (now >= deadline(k)) return void await answer("Đã quá giờ khoá đăng ký");

  // t PHẢI do function đặt: t_reg_guard có nhánh thoát cho service_role nên nó KHÔNG
  // điền hộ, mà domain.js sắp xếp danh sách chốt / chờ theo t. Để trống là mất thứ tự.
  // Không cần tạo dòng events trước: trigger t_ensure_event làm hộ.
  await srJson(`/rest/v1/registrations?on_conflict=date,pid`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ date: k, pid: link.pid, status, t: Date.now() }]),
  });

  await answer(status === "yes" ? "Đã ghi: đi đá ⚽️" : "Đã ghi: không đi", false);

  // Đọc lại để thẻ hiện đúng thứ tự chốt / chờ sau khi ghi
  const after = await ctxOf(k);
  const { text, kb } = cardOf(k, link.pid, after);
  await tg("editMessageText", {
    chat_id: chatId, message_id: cq.message.message_id,
    text, parse_mode: "HTML", reply_markup: kb,
    link_preview_options: { is_disabled: true },
  });
}

async function onLich(chatId: number) {
  const link = await linkOf(chatId);
  if (!link) return void await say(chatId, "Chưa kết nối tài khoản. Mở app → Tài khoản → <b>Kết nối Telegram</b>.");
  let shown = 0;
  // upcoming() không lọc buổi đã huỷ nên lấy dư rồi bỏ, để vẫn đủ 3 buổi còn hiệu lực
  for (const k of upcoming(6)) {
    if (shown >= 3) break;
    const ctx = await ctxOf(k);
    if (ctx.cancelled) continue;
    const { text, kb } = cardOf(k, link.pid, ctx);
    await say(chatId, text, kb);
    shown++;
  }
  if (!shown) await say(chatId, "Chưa có buổi nào trong lịch.");
}
```

- [ ] **Step 3: `deno check` + deploy lại**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: không có `error:`. Rồi dán lại vào Dashboard editor → Deploy.

- [ ] **Step 4: Thử `/lich`**

Liên kết lại tài khoản (app → Kết nối Telegram), rồi gửi `/lich`.
Expected: 3 tin, mỗi tin là một buổi tới, có ngày/giờ/sân/đối thủ, dòng "Bạn: chưa trả lời", và 2 nút **✅ Đi** / **❌ Không đi** (chỉ buổi nào đang mở đăng ký mới có nút).

- [ ] **Step 5: Bấm ✅ Đi**

Expected: toast nhỏ "Đã ghi: đi đá ⚽️"; tin tự sửa thành "Bạn: **chốt** (#n/12)" và tên mình xuất hiện trong dòng "Chốt".

```sql
select pid, status, t from public.registrations where date = '<ngày đó>' order by t;
-- có dòng của mình, t là epochMs cỡ 13 chữ số
```

- [ ] **Step 6: Bấm ❌ Không đi**

Expected: tin đổi thành "Bạn: **không đi**", tên mình rời khỏi danh sách Chốt.

- [ ] **Step 7: Kiểm tra app thấy đúng**

Mở app → Lịch đấu → buổi đó.
Expected: trạng thái đăng ký khớp với lần bấm cuối trong Telegram.

- [ ] **Step 8: Chặn khi quá giờ khoá**

Trong SQL Editor, tạm làm buổi gần nhất "đã quá giờ": không sửa được giờ, nên thử bằng buổi **trong quá khứ** — gửi `/lich` thì nó không hiện buổi cũ, vậy kiểm bằng cách bấm lại nút của một tin cũ sau khi đã qua deadline (hoặc tạm đổi `REG.closeHoursBefore` thành `200` trong function, deploy, bấm, rồi **trả lại `6`** và deploy lại).
Expected: popup "Đã quá giờ khoá đăng ký", và `registrations` **không** đổi.

- [ ] **Step 9: Không commit**

Run: `git status --short`
Expected: không có file nào của `supabase/`.

---

### Task 7: Lịch nhắc — `op=cron` + `pg_cron`

**Files:**
- Modify: `supabase/functions/telegram/index.ts`
- Create: `supabase/06_telegram_cron.sql`

**Interfaces:**
- Consumes: `ctxOf()`, `cardOf()`, `upcoming()`, `vn()`, `deadline()`, `kickoff()`, `REMIND` (Task 3, 6)
- Produces: `linkedAll()` → `{ pid, chat_id }[]`, `send(pid, chatId, text, kb)` → `boolean`, `markSent(k, pid, kind)`, `runCron(now)` → `{ sent, skipped }`; endpoint `POST {op:"cron"}`

- [ ] **Step 1: Thêm khối gửi + cron vào function**

Thêm ngay trước `Deno.serve`:

```ts
/* ===== Gửi tin ===== */
const linkedAll = async (): Promise<{ pid: string; chat_id: number }[]> =>
  (await srJson(`/rest/v1/telegram_links?select=pid,chat_id&chat_id=not.is.null`)) ?? [];

// 403 = người dùng block bot / xoá chat. Gửi mãi cũng vô ích -> ngắt liên kết luôn,
// không thì mỗi lượt cron lại tốn một request và một dòng log lỗi.
async function send(pid: string, chatId: number, text: string, kb?: unknown) {
  const j = await tg("sendMessage", {
    chat_id: chatId, text, parse_mode: "HTML", reply_markup: kb,
    link_preview_options: { is_disabled: true },
  });
  if (!j.ok && j.error_code === 403) await unlinkPid(pid);
  return !!j.ok;
}

// ignore-duplicates: ghi 2 lần cùng (date,pid,kind) thì lần sau không sao
const markSent = (k: string, pid: string, kind: string) =>
  srJson(`/rest/v1/telegram_sent?on_conflict=date,pid,kind`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify([{ date: k, pid, kind }]),
  });

const HEAD: Record<string, string> = {
  open: "⚽️ <b>Mở đăng ký!</b>",
  nudge: "⏰ <b>Mai đá rồi</b>, chưa thấy bạn trả lời.",
  today: "📣 <b>Chiều nay đá nhé!</b>",
};

/* ===== Lịch nhắc =====
   Cron chạy mỗi 15 phút. Mỗi mốc có CỬA SỔ [at, until): vào cửa sổ thì gửi cho những
   ai chưa có dòng trong telegram_sent. Cửa sổ rộng là cố ý — một lượt cron trượt
   (function lỗi, pg_net nghẽn) thì lượt sau vẫn gửi bù, và sổ telegram_sent lo
   chuyện không gửi trùng. */
async function runCron(now = new Date()) {
  const out = { sent: 0, skipped: 0, dates: [] as string[] };
  const links = await linkedAll();
  if (!links.length) return out;

  // 2 buổi là đủ: mốc sớm nhất (open) chỉ cách buổi đá openDaysBefore = 5 ngày.
  for (const k of upcoming(2, now)) {
    const ctx = await ctxOf(k);
    if (ctx.cancelled) continue;
    out.dates.push(k);

    const answered = new Set(ctx.regs.map(r => r.pid));
    const yesPids = [...ctx.confirmed, ...ctx.waitlist].map(r => r.pid);

    const due = [
      // 09:00 giờ VN của ngày mở đăng ký (= trước buổi đá openDaysBefore ngày)
      { kind: "open", at: vn(k, REMIND.openHour, 0, -REG.openDaysBefore), until: deadline(k), who: links.map(l => l.pid) },
      // 17:00 giờ VN hôm trước buổi đá, chỉ ai chưa bấm gì
      { kind: "nudge", at: vn(k, REMIND.nudgeHour, 0, -1), until: deadline(k), who: links.filter(l => !answered.has(l.pid)).map(l => l.pid) },
      // 09:00 giờ VN ngày đá, chỉ ai đã bấm Đi (gồm cả danh sách chờ)
      { kind: "today", at: vn(k, REMIND.todayHour), until: kickoff(k), who: yesPids },
    ];

    const sent = (await srJson(`/rest/v1/telegram_sent?select=pid,kind&date=eq.${k}`)) ?? [];

    for (const d of due) {
      if (now < d.at || now >= d.until) continue;
      const done = new Set(sent.filter((s: any) => s.kind === d.kind).map((s: any) => s.pid));
      for (const pid of d.who) {
        if (done.has(pid)) { out.skipped++; continue; }
        const l = links.find(x => x.pid === pid);
        if (!l) continue;                       // chưa liên kết thì bỏ qua, không phải lỗi
        const { text, kb } = cardOf(k, pid, ctx);
        if (await send(pid, l.chat_id, `${HEAD[d.kind]}\n\n${text}`, kb)) {
          await markSent(k, pid, d.kind);
          out.sent++;
        }
      }
    }
  }
  return out;
}
```

- [ ] **Step 2: Thêm `op=cron` vào `Deno.serve`**

Ngay trước `return json({ error: \`op không hợp lệ...\` }, 400);`:

```ts
  if (body.op === "cron") {
    // Chỉ pg_cron (service_role). Admin cũng không gọi được: không có lý do, và tránh
    // bấm tay thành gửi hàng loạt ngoài ý muốn.
    if (!isCron) return json({ error: "op=cron chỉ dành cho pg_cron" }, 403);
    return json(await runCron());
  }
```

- [ ] **Step 3: `deno check` + deploy lại**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: không có `error:`. Rồi dán lại vào Dashboard editor → Deploy.

- [ ] **Step 4: Gọi tay `op=cron` lần 1**

```bash
curl -sS -X POST "https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/telegram" \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" \
  -H 'Content-Type: application/json' -d '{"op":"cron"}'
```

Expected: `{"sent":n,"skipped":0,"dates":["YYYY-MM-DD","YYYY-MM-DD"]}`. Nếu đang trong cửa sổ của một mốc thì `sent > 0` và Telegram có tin tới; nếu chưa tới mốc nào thì `sent: 0` — cả hai đều đúng, đọc `dates` để biết nó đang xét buổi nào.

- [ ] **Step 5: Gọi tay `op=cron` lần 2 — kiểm tra chống trùng**

Chạy lại y lệnh trên.
Expected: `sent: 0`, và `skipped` bằng số tin đã gửi ở lần 1. **Không** có tin mới trong Telegram.

```sql
select date, pid, kind, sent_at from public.telegram_sent order by sent_at desc;
```

- [ ] **Step 6: Kiểm tra múi giờ**

```sql
select now(), now() at time zone 'Asia/Ho_Chi_Minh' as gio_vn;
```

Đối chiếu: với buổi đá Thứ 3 18:00, mốc `today` phải là 09:00 giờ VN **cùng ngày**, tức `02:00Z`. Kiểm bằng cách gọi `op=cron` lúc 08:50 VN (chưa gửi `today`) và 09:05 VN (gửi). Nếu bot nhắc lệch 7 tiếng → `TZ_OFFSET` hoặc `vn()` sai.

- [ ] **Step 7: Viết `supabase/06_telegram_cron.sql`**

```sql
-- =====================================================================
--  top-seven · Lịch nhắc của bot Telegram
--  Chạy SAU 05_telegram.sql, và SAU khi đã bật 2 extension:
--    Dashboard → Database → Extensions → bật `pg_cron` và `pg_net`.
--
--  TRƯỚC KHI CHẠY: thay <SERVICE_ROLE_KEY> bằng Settings → API Keys → service_role
--  (hoặc Secret key). Khoá được lưu vào VAULT, không viết thẳng vào cron.job — nếu
--  không thì ai đọc được cron.job là đọc được khoá bỏ qua RLS.
--
--  File này CHẠY LẠI ĐƯỢC: unschedule trước khi schedule.
-- =====================================================================

-- ===== Lưu khoá vào Vault ============================================
-- Tên cố định 'telegram_sr_key'. Chạy lại thì xoá bí mật cũ trước.
delete from vault.secrets where name = 'telegram_sr_key';
select vault.create_secret('<SERVICE_ROLE_KEY>', 'telegram_sr_key',
  'service_role key để pg_cron gọi Edge Function telegram');

-- ===== Job 15 phút một lần ===========================================
-- Vì sao 15 phút chứ không phải đúng mốc: 3 mốc nhắc (09:00 ngày mở, 17:00 hôm
-- trước, 09:00 ngày đá) đều suy ra từ SCHEDULE trong js/config.js. Khai 3 job theo
-- giờ cố định là nhân bản lịch sang cron, đổi lịch đá mà quên sửa là nhắc sai. Quét
-- định kỳ thì function tự tính mốc, và sổ telegram_sent lo chuyện không gửi trùng.
select cron.unschedule('telegram_cron')
where exists (select 1 from cron.job where jobname = 'telegram_cron');

select cron.schedule('telegram_cron', '*/15 * * * *', $job$
  select net.http_post(
    url     := 'https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/telegram',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                     where name = 'telegram_sr_key')
    ),
    body    := jsonb_build_object('op', 'cron'),
    timeout_milliseconds := 55000
  );
$job$);
```

- [ ] **Step 8: Bật extension rồi chạy file**

Dashboard → Database → Extensions → bật `pg_cron`, `pg_net`. Rồi SQL Editor → dán `06_telegram_cron.sql` (đã thay `<SERVICE_ROLE_KEY>`) → Run.
Expected: `Success`.

- [ ] **Step 9: Kiểm tra job chạy thật**

```sql
select jobid, jobname, schedule, active from cron.job where jobname = 'telegram_cron';
```
Expected: 1 dòng, `*/15 * * * *`, `active = true`.

Chờ tới mốc 15 phút gần nhất rồi:

```sql
select status, start_time, return_message from cron.job_run_details
where jobname = 'telegram_cron' order by start_time desc limit 3;
```
Expected: `status = 'succeeded'`.

```sql
select * from net._http_response order by created desc limit 3;
```
Expected: `status_code = 200`, `content` chứa `"sent"`.

- [ ] **Step 10: Không commit**

Run: `git status --short`
Expected: không có file nào của `supabase/`.

---

### Task 8: Thông báo huỷ / khôi phục trận

**Files:**
- Modify: `supabase/functions/telegram/index.ts`
- Modify: `js/views/event.js`

**Interfaces:**
- Consumes: `tgNotify(date, kind)` từ `js/db.js` (Task 5); `linkedAll()`, `send()`, `markSent()`, `ctxOf()`, `cardOf()` (Task 6, 7)
- Produces: `notifyCancel(k, kind)` → `number` (số tin gửi được); endpoint `POST {op:"cancelled"|"restored", date}` → `{ ok: true, sent: n }`

- [ ] **Step 1: Thêm `notifyCancel` vào function**

Thêm ngay sau `runCron`:

```ts
/* ===== Huỷ / khôi phục trận =====
   App gọi SAU khi đã ghi thành công và đã flush(). Function nhận thẳng date + loại
   tin, nhưng vẫn đọc lại ctx để thẻ hiện đúng trạng thái và đúng bộ nút. */
async function notifyCancel(k: string, kind: "cancelled" | "restored") {
  const links = await linkedAll();
  if (!links.length) return 0;

  // Huỷ -> khôi phục -> huỷ lần nữa: khoá (date,pid,kind) sẽ chặn lần huỷ thứ hai
  // trong im lặng. Xoá cả hai loại trước khi gửi thì mỗi lần đổi trạng thái đều tới.
  await srJson(`/rest/v1/telegram_sent?date=eq.${k}&kind=in.(cancelled,restored)`, {
    method: "DELETE", headers: MIN,
  });

  const ctx = await ctxOf(k);
  const head = kind === "cancelled"
    ? `⚠️ <b>Trận ${fmtDate(k)} đã bị huỷ</b>`
    : `✅ <b>Trận ${fmtDate(k)} đã được khôi phục</b>`;

  let n = 0;
  for (const l of links) {
    const { text, kb } = cardOf(k, l.pid, ctx);
    if (await send(l.pid, l.chat_id, `${head}\n\n${text}`, kb)) {
      await markSent(k, l.pid, kind);
      n++;
    }
  }
  return n;
}
```

- [ ] **Step 2: Thêm 2 op vào `Deno.serve`**

Thay dòng comment `/* ===== App (admin) gọi: thông báo huỷ / khôi phục — Task 8 ===== */` (đặt ở Task 5) bằng:

```ts
  if (body.op === "cancelled" || body.op === "restored") {
    // Chỉ admin: role lấy TỪ DB theo uid, không bao giờ tin field trong body.
    if (isCron || acc?.role !== "admin") return json({ error: "Chỉ HLV Trưởng làm được việc này" }, 403);
    const k = String(body.date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return json({ error: "date không hợp lệ" }, 400);
    return json({ ok: true, sent: await notifyCancel(k, body.op) });
  }
```

- [ ] **Step 3: `deno check` + deploy lại**

Run: `cd supabase/functions/telegram && deno check index.ts`
Expected: không có `error:`. Rồi dán lại vào Dashboard editor → Deploy.

- [ ] **Step 4: Gọi `tgNotify` trong `js/views/event.js`**

Sửa import dòng 3:

```js
import { state, setRegistration, setRegistrationAdmin, setCancelled, setEventResult, flush, tgNotify } from "../db.js";
```

Trong action `toggleCancel`, sau dòng `if (!write(setCancelled(...))) return refreshSheet();` thêm:

```js
    // flush() TRƯỚC khi gọi bot: setCancelled đi qua hàng đợi debounce 700ms của
    // js/supabase.js, mà function đọc lại events để dựng thẻ — không chờ ghi xong
    // thì tin "khôi phục" vẫn kèm dòng "Trận đã bị huỷ".
    await flush();
    // Không await: tin Telegram không được chặn điều hướng. Lỗi thì nói rõ là
    // "đã lưu nhưng chưa gửi được", không phải "lưu thất bại".
    tgNotify(k, cancelled ? "restored" : "cancelled")
      .catch(e => toast(`Đã lưu, nhưng chưa gửi được thông báo Telegram: ${e.message}`, "error"));
```

- [ ] **Step 5: Thử huỷ trận**

Chạy `python3 -m http.server 8000`, đăng nhập **HLV Trưởng** → Lịch đấu → một buổi sắp tới → **Huỷ trận đấu** → xác nhận.
Expected:
- App nhảy sang tab "Đã huỷ", buổi đó nằm trong đó.
- Telegram (tài khoản đã liên kết) nhận tin "⚠️ **Trận <ngày> đã bị huỷ**" kèm thẻ có dòng "Trận đã bị huỷ", **không có nút**.

- [ ] **Step 6: Bấm nút cũ của buổi đã huỷ**

Cuộn lên tin `/lich` cũ của buổi đó (tin đó vẫn còn nút) → bấm **✅ Đi**.
Expected: popup **"Bạn không thể thao tác vì trận đấu bị huỷ"**, và `registrations` không đổi.

- [ ] **Step 7: Thử khôi phục**

App (admin) → tab "Đã huỷ" → buổi đó → **Khôi phục**.
Expected:
- Telegram nhận "✅ **Trận <ngày> đã được khôi phục**" kèm thẻ **có** 2 nút.
- Bấm **✅ Đi** → ghi được, thẻ đổi sang "Bạn: chốt (#n/12)".

- [ ] **Step 8: Thử huỷ lần thứ hai (kiểm tra sổ không chặn oan)**

Huỷ lại buổi đó.
Expected: **vẫn** nhận được tin huỷ (không bị `telegram_sent` chặn).

- [ ] **Step 9: Kiểm tra cầu thủ không gọi được op admin**

Đăng nhập bằng tài khoản cầu thủ, mở DevTools Console:

```js
const { tgNotify } = await import("./js/db.js");
await tgNotify("2026-12-15", "cancelled").catch(e => e.message);
```

Expected: `"Chỉ HLV Trưởng làm được việc này"`.

- [ ] **Step 10: Commit**

```bash
git add js/views/event.js
git commit -m "feat: thông báo Telegram khi huỷ hoặc khôi phục trận"
```

---

## Sau khi xong cả 8 task

- [ ] Chạy hết **Checklist kiểm tra cuối** trong `bot-telegram/README.md`.
- [ ] `git log --oneline main..HEAD` — phải thấy đúng 4 commit (gitignore, Task 5, Task 8, và commit spec/plan), không có file nào của `supabase/` hay `bot-telegram/`.
- [ ] `git status --short` sạch.
- [ ] Mở `supabase/functions/telegram/index.ts`, đối chiếu khối hằng số với `js/config.js`: `weekday`, `time`, `durationMin`, `venue`, `opponent`, `seasonStart`, `maxPlayers`, `openDaysBefore`, `closeHoursBefore` — **9 giá trị phải khớp từng cái**.
- [ ] Đọc lại `supabase/README.md`: thêm một dòng ở đầu trỏ sang `bot-telegram/README.md` cho bot.

## Những chỗ cố ý KHÔNG làm (YAGNI)

- Không nhắc vào group chat — đã chốt là DM riêng.
- Không có tin "bạn vừa được đẩy từ chờ lên chốt" (không chọn trong brainstorming).
- Không đưa luật `regOpen` vào RLS — `02_rls.sql` đã giải thích vì sao, và function cũng chặn ở tầng của nó.
- Không có bot nhập kết quả / xếp đội hình.
- Không dọn `telegram_sent` tự động — bảng rất nhỏ; câu `delete` thủ công có trong `bot-telegram/README.md`.
