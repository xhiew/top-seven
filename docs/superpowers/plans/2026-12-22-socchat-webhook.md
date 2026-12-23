# Thông báo lịch thi đấu qua webhook Socchat — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đăng tự động 3 tin nhắc lịch thi đấu mỗi tuần vào một kênh Socchat của đội, qua incoming webhook có sẵn.

**Architecture:** `pg_cron` quét mỗi 15 phút → gọi Edge Function `socchat` → function tự tính mốc từ hằng số lịch, đọc đăng ký qua PostgREST bằng `service_role`, dựng tin text thuần rồi POST sang webhook Socchat. Bảng `socchat_sent` khoá `(date, kind)` là sổ chống gửi trùng — bắt buộc, vì Socchat **không** idempotent. Soi gương `functions/zalo/index.ts` nhưng bỏ hết phần hai chiều: không webhook về, không liên kết tài khoản, không nhắn riêng.

**Tech Stack:** Deno (Supabase Edge Functions), Postgres 15 + RLS, PostgREST, `pg_cron`, `pg_net`, Supabase Vault.

## Global Constraints

- Đặc tả Socchat là **kết quả dò bằng request thật**, chép nguyên từ spec §1 — không suy đoán thêm:
  - `POST https://<SOCCHAT_HOST>/api/v2/webhooks/<channelId>/messages?token=<TOKEN>`
  - Body: `{"clientMessageId": "<chuỗi bất kỳ>", "content": "<chuỗi>"}` — cả hai **bắt buộc**; `content` phải là **String** (object/array → `MALFORMED_JSON`).
  - `content` là **text thuần**: `\n` giữ nguyên; markdown (`**`, `_`, `` ` ``) và HTML (`<br>`, `&#10;`) **hiện nguyên văn**; emoji + dấu tiếng Việt OK.
  - `clientMessageId` **KHÔNG** chống trùng — gửi lại y hệt ra 2 tin.
  - `200 {"success":true,"data":{"status":"accepted"}}` nghĩa là **đã nhận**, KHÔNG phải đã phát.
- Hằng số lịch phải khớp `js/config.js`, `functions/telegram/index.ts`, `functions/zalo/index.ts`:
  - `TZ_OFFSET = 7`
  - `SCHED = { weekday: 2, time: "18:00", durationMin: 90, venue: "Sân bóng La Thành", opponent: "Android đáng ghét", seasonStart: "2026-12-08" }`
  - `REG = { maxPlayers: 12, openDaysBefore: 5, closeHoursBefore: 6 }`
- Chỉ có ở function này: `REMIND = { openHour: 9, todayHour: 9, soonHour: 16, soonMin: 30 }`, `APP_URL = "https://xhiew.github.io/top-seven/"`.
- Tên cố định, **không** được trùng bot khác: Vault secret `socchat_sr_key`, cron job `socchat_cron`, lịch `*/15 * * * *`, Edge Function secret `SOCCHAT_WEBHOOK_URL`.
- **Verify JWT: TẮT** khi deploy. Khoá `sb_secret_…` không phải JWT nên cổng Verify JWT chặn mọi lượt cron trước khi vào code.
- **Không bao giờ log `SOCCHAT_WEBHOOK_URL`** — nó mang token trong query string. Mọi thông điệp lỗi phải đi qua `msg()` để che.
- UI và comment code viết **tiếng Việt** (quy ước repo).
- Commit: **một dòng** conventional commit, **không** trailer co-author (quy ước `CLAUDE.md` của chủ repo).
- Repo **không có test runner**. Cổng nghiệm thu thật của mỗi task ghi rõ trong task đó: `deno check`, truy vấn SQL Editor, `curl`, và **nhìn kênh Socchat bằng mắt**. Không task nào được coi là xong chỉ vì code biên dịch được.
- `supabase/` nằm trong `.gitignore` → **không commit** file SQL / Edge Function. Chỉ commit tài liệu trong `docs/` và `CLAUDE.md`.

---

## Cấu trúc file

| File | Trách nhiệm | Commit? |
|---|---|---|
| `supabase/09_socchat.sql` | bảng `socchat_sent`, grant, RLS | không (gitignore) |
| `supabase/functions/socchat/index.ts` | toàn bộ logic: hằng số, cửa sổ thời gian, dựng tin, gửi, sổ, HTTP handler | không (gitignore) — nghĩa là git không giữ bản nào của function này, file trên đĩa là bản duy nhất |
| `supabase/10_socchat_cron.sql` | Vault secret + job `socchat_cron` | không (gitignore) |
| `supabase/README.md` | hướng dẫn setup từng bước | không (gitignore) |
| `CLAUDE.md` | mô tả file mới + sửa "CẢ BA chỗ" → "CẢ BỐN chỗ" | không — `~/.gitignore_global:7` loại file này nên không có commit nào, nội dung chỉ nằm trên đĩa |
| `js/config.js` | sửa comment dòng 80 "CẢ BA chỗ" → "CẢ BỐN chỗ" | **có** |
| `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md` | sửa §5 cửa sổ `open` | **có** |

Edge Function nằm trong **một file** vì Dashboard deploy "Via Editor" chỉ nhận một file — đây là lý do gốc của bản sao hằng số lịch thứ tư, không phải lười.

---

## Lệch so với spec (phải đọc trước khi làm)

1. **Cửa sổ `open` đổi `until` từ `deadline(k)` (12:00 ngày đá) thành `09:00 ngày đá`.** Spec §5 ghi `deadline(k)`, nhưng như thế cửa sổ `open` chồng lấn cửa sổ `today` trong khoảng 09:00–12:00 ngày đá: cron chết nhiều ngày rồi sống lại lúc 10:00 ngày đá sẽ bắn `open` + `today` liền nhau — đúng cái lý do đã cắt cửa sổ `today` ở 16:30. Đổi thành 09:00 thì ba cửa sổ **lợp kín và không chồng nhau**. Task 6 sửa lại spec cho khớp.
2. **Spec §2 ghi "không sửa file nào trong `js/`", nhưng Task 6 sửa một dòng comment ở `js/config.js:80`** ("CẢ BA chỗ" → "CẢ BỐN chỗ"). Chỉ là comment, không đổi hành vi; để nguyên thì comment nói sai sự thật.

---

## Task 1: Bảng `socchat_sent`

**Files:**
- Create: `supabase/09_socchat.sql`

**Interfaces:**
- Consumes: hàm/bảng có sẵn từ `01_schema.sql` (`public.players`), không phụ thuộc task nào.
- Produces: bảng `public.socchat_sent(date date, kind text, sent_at timestamptz)`, khoá chính `(date, kind)`, `kind in ('open','today','soon')`. Task 3 ghi/xoá bảng này qua PostgREST.

- [ ] **Step 1: Viết file SQL**

```sql
-- =====================================================================
--  top-seven · Thông báo lịch thi đấu qua webhook Socchat
--  Chạy SAU 05_telegram.sql. Hướng dẫn đầy đủ: supabase/README.md
--
--  PHỤ THUỘC 05_telegram.sql: file đó đã cấp cho service_role quyền trên
--  players / events / registrations. File này KHÔNG lặp lại các câu grant đó.
--  Chạy 09 mà chưa chạy 05 thì function chết với 42501 ngay ở ctxOf().
--
--  File này CHẠY LẠI ĐƯỢC bao nhiêu lần cũng được: create table if not exists,
--  và CỐ Ý không tạo policy nào nên không cần dòng drop policy như 07_zalo.sql.
-- =====================================================================

-- ===== socchat_sent: sổ chống gửi trùng ==============================
-- Có dòng = đã đăng. Nhờ nó cron chạy mỗi 15 phút mà không đăng lại.
--
-- KHÔNG có cột pid — khác hẳn zalo_sent/telegram_sent: Socchat là KÊNH CHUNG,
-- một tin cho cả đội, nên khoá là (date, kind).
--
-- Bảng này BẮT BUỘC phải có: webhook Socchat nhận clientMessageId nhưng KHÔNG
-- chống trùng theo nó (dò ngày 2026-12-22: cùng id ra 2 messageId, 2 tin trong
-- kênh). Thiếu sổ thì mỗi lượt cron là một tin.
--
-- date CỐ Ý KHÔNG có FK sang events: tin 'open' đăng khi CHƯA ai đăng ký, mà
-- dòng events chỉ xuất hiện khi có người đăng ký (trigger t_ensure_event). Có FK
-- thì tin đầu tiên của mỗi buổi không bao giờ đăng được.
create table if not exists public.socchat_sent (
  date    date not null,
  kind    text not null check (kind in ('open','today','soon')),
  sent_at timestamptz not null default now(),
  primary key (date, kind)
);

-- ===== Quyền =========================================================
-- Supabase mặc định GRANT ALL cho anon/authenticated trên bảng mới trong schema
-- public => phải revoke trước. Client KHÔNG BAO GIỜ đọc bảng này, nên không cấp
-- gì cả (khác zalo_links vốn cấp 2 cột cho authenticated).
revoke all on public.socchat_sent from anon, authenticated;

-- service_role bỏ qua RLS nhưng KHÔNG bỏ qua GRANT, và project Supabase mới
-- không auto-grant cho role nào trên bảng mới. Thiếu dòng này thì Edge Function
-- trả 42501 và lỗi hiện ra rất lệch hướng ("Chỉ HLV Trưởng làm được việc này").
-- delete là cần thật: deliver() nhả suất khi Socchat từ chối rõ ràng.
grant select, insert, delete on public.socchat_sent to service_role;

-- ===== RLS ===========================================================
-- Bật RLS và KHÔNG tạo policy nào => authenticated/anon không select được dòng
-- nào kể cả khi lỡ được grant. Chỉ service_role (bỏ qua RLS) nhìn thấy.
alter table public.socchat_sent enable row level security;
```

- [ ] **Step 2: Chạy file trong Dashboard → SQL Editor**

Dán toàn bộ nội dung `supabase/09_socchat.sql` và bấm Run. Mong đợi: `Success. No rows returned`.

- [ ] **Step 3: Nghiệm thu bảng, quyền và RLS**

Chạy trong SQL Editor:

```sql
-- 1) Bảng tồn tại, đúng cột
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'socchat_sent'
order by ordinal_position;

-- 2) RLS đã bật
select relrowsecurity from pg_class where oid = 'public.socchat_sent'::regclass;

-- 3) anon/authenticated KHÔNG có quyền; service_role CÓ
select has_table_privilege('anon','public.socchat_sent','select')          as anon_select,
       has_table_privilege('authenticated','public.socchat_sent','select') as auth_select,
       has_table_privilege('service_role','public.socchat_sent','insert')  as sr_insert,
       has_table_privilege('service_role','public.socchat_sent','delete')  as sr_delete;

-- 4) check constraint chặn kind lạ
insert into public.socchat_sent(date, kind) values ('2026-12-29','nudge');
```

Mong đợi:
1. 3 dòng: `date`/`date`/`NO`, `kind`/`text`/`NO`, `sent_at`/`timestamp with time zone`/`NO`
2. `relrowsecurity = true`
3. `anon_select = false`, `auth_select = false`, `sr_insert = true`, `sr_delete = true`
4. **LỖI** `new row for relation "socchat_sent" violates check constraint` — nếu câu này chèn được thì `check` viết sai, phải sửa trước khi đi tiếp

- [ ] **Step 4: Chạy lại file lần hai để chắc nó idempotent**

Dán lại y nguyên và Run. Mong đợi: `Success`, không lỗi `42710`/`42P07`.

- [ ] **Step 5: Không commit**

`supabase/` nằm trong `.gitignore`. Xác nhận bằng:

```bash
git status --short          # mong đợi: không có dòng nào cho supabase/
```

---

## Task 2: Edge Function — hằng số, cửa sổ thời gian, đọc dữ liệu, dựng tin

**Files:**
- Create: `supabase/functions/socchat/index.ts`

**Interfaces:**
- Consumes: bảng `public.socchat_sent` (Task 1); bảng `players`/`events`/`registrations` có sẵn.
- Produces, cho Task 3 và 4 dùng:
  - `type Kind = "open" | "today" | "soon"`
  - `type Ctx = { names: Map<string,string>; cancelled: boolean; confirmed: Reg[]; waitlist: Reg[] }`
  - `dueWindows(k: string): { kind: Kind; at: Date; until: Date }[]`
  - `upcoming(n: number, now?: Date): string[]`
  - `ctxOf(k: string): Promise<Ctx>`
  - `boardOf(k: string, ctx: Ctx, kind: Kind): string`
  - `srJson(path: string, init?: RequestInit): Promise<any>`
  - `msg(e: unknown): string` — che `SOCCHAT_WEBHOOK_URL` trong thông điệp lỗi
  - `eqConst(a: string, b: string): boolean`
  - hằng: `SR`, `URL_`, `KEY_SOURCE`, `HOOK_URL`, `REG`, `SCHED`, `REMIND`, `APP_URL`, `MIN`

- [ ] **Step 1: Tạo file với phần nền**

> **CẢNH BÁO — MÃ NHÁP TRƯỚC KHI REVIEW.** Khối mã Task 2 này là bản nháp, đừng chép làm nguồn. Bản chuẩn là `supabase/functions/socchat/index.ts` trên đĩa (459 dòng sau đợt sửa cuối, 454 lúc review; `supabase/` nằm trong `.gitignore` nên git không giữ bản nào). Bản chuẩn khác khối dưới đây ở bốn chỗ đã review: (1) `op=whoami` chỉ đọc sổ `socchat_sent` khi `isCron || admin`; (2) `msg()`/`redact()` che `token=` theo hình dạng chứ không so khớp nguyên văn; (3) `throw` cấp module khi thiếu secret đã chuyển vào handler để `whoami` vẫn chẩn đoán được; (4) `OutageError` bị xoá vì là mã chết.

```ts
// File này chạy trên Deno ở phía Supabase, KHÔNG phải trong trình duyệt hay Node.
// Editor không bật Deno sẽ báo đỏ "Cannot find name 'Deno'" — đó là tiếng ồn của
// editor, không phải lỗi thật. Kiểm tra đúng bằng: deno check index.ts
//
// Socchat: đăng 3 tin nhắc lịch mỗi tuần vào MỘT kênh chung, qua incoming webhook.
// MỘT CHIỀU: không nhận lệnh, không liên kết tài khoản, không nhắn riêng ai.
// Vì vậy file này KHÔNG có nhánh webhook, KHÔNG có bảng *_links, KHÔNG đụng js/.
//
// Deploy: Dashboard → Edge Functions → Via Editor, tên "socchat", và PHẢI TẮT
// "Verify JWT" — khoá sb_secret_… không phải JWT nên cổng đó chặn mọi lượt cron
// trước khi vào được code, mà cron.job_run_details vẫn báo 'succeeded'.
//
// Đặc tả webhook Socchat (dò bằng request thật, không có tài liệu công khai):
// docs/superpowers/specs/2026-12-22-socchat-webhook-design.md §1

/* ===== Hằng số lịch — PHẢI KHỚP js/config.js, functions/telegram/index.ts
   VÀ functions/zalo/index.ts.
   Deno không đọc được js/config.js lúc chạy, và Dashboard deploy Via Editor chỉ
   nhận MỘT file nên không import chung được.
   ĐỔI LỊCH ĐÁ = SỬA CẢ BỐN CHỖ. */
const TZ_OFFSET = 7;   // Edge Function chạy UTC; đội đá theo giờ Việt Nam
const SCHED = {
  weekday: 2, time: "18:00", durationMin: 90,
  venue: "Sân bóng La Thành", opponent: "Android đáng ghét", seasonStart: "2026-12-08",
};
const REG = { maxPlayers: 12, openDaysBefore: 5, closeHoursBefore: 6 };

// Giờ đăng tin, theo giờ Việt Nam. Chỉ có ở đây (app không cần biết).
const REMIND = { openHour: 9, todayHour: 9, soonHour: 16, soonMin: 30 };

// Link app để cầu thủ bấm vào đăng ký. Công khai, không phải bí mật.
const APP_URL = "https://xhiew.github.io/top-seven/";

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

type Kind = "open" | "today" | "soon";
type Reg = { pid: string; status: "yes" | "no"; t: number | string };
type Ctx = {
  names: Map<string, string>;
  cancelled: boolean;
  confirmed: Reg[];
  waitlist: Reg[];
};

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
const soonAt = (k: string) => vn(k, REMIND.soonHour, REMIND.soonMin);

const START = alignKey(SCHED.seasonStart);
// n buổi tới theo lịch cố định. KHÔNG lọc buổi đã huỷ — runCron tự lọc theo
// events.cancelled.
function upcoming(n: number, now = new Date()) {
  let k = alignKey(todayKey(now));
  while (endTime(k) <= now) k = shiftKey(k, 7);
  if (k < START) k = START;
  const res: string[] = [];
  for (let i = 0; i < n; i++, k = shiftKey(k, 7)) res.push(k);
  return res;
}
const fmtDate = (k: string) => { const [y, m, d] = parts(k); return `${WEEKDAYS[dowOf(k)]}, ${pad2(d)}/${pad2(m)}/${y}`; };
// Giờ:phút theo giờ Việt Nam của một Date thật
const hhmm = (d: Date) => {
  const t = new Date(d.getTime() + TZ_OFFSET * 3600000);
  return `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`;
};

/* Ba cửa sổ [at, until) LỢP KÍN và KHÔNG CHỒNG NHAU (D = ngày đá):
     open  [09:00 (D-5), 09:00 (D) )
     today [09:00 (D)  , 16:30 (D) )
     soon  [16:30 (D)  , 18:00 (D) )
   Không chồng nhau là CỐ Ý: nếu để open chạy tới hạn chốt 12:00 như bên Zalo thì
   một lượt cron chết nhiều ngày rồi sống lại lúc 10:00 ngày đá sẽ bắn open + today
   liền nhau. Cửa sổ RỘNG cũng là cố ý: trượt một lượt cron thì lượt sau đăng bù,
   và sổ socchat_sent lo chuyện không đăng trùng. */
function dueWindows(k: string): { kind: Kind; at: Date; until: Date }[] {
  return [
    { kind: "open",  at: vn(k, REMIND.openHour, 0, -REG.openDaysBefore), until: vn(k, REMIND.todayHour) },
    { kind: "today", at: vn(k, REMIND.todayHour), until: soonAt(k) },
    { kind: "soon",  at: soonAt(k), until: kickoff(k) },
  ];
}

/* ===== Làm sạch chuỗi người dùng nhập =====
   KHÔNG có esc(): Socchat không render HTML/markdown, nên esc() chỉ làm tên hiện
   ra "&amp;". Thay vào đó phải bóp mọi khoảng trắng về một dấu cách: "\n" là ký tự
   CẤU TRÚC DUY NHẤT của tin Socchat, nên một cái tên chứa xuống dòng có thể giả mạo
   thêm dòng "Chốt: 12/12" trong tin. Đây là kiểm soát bảo mật, không phải thẩm mỹ. */
const oneLine = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/* ===== Khoá bí mật =====
   Y như admin-users/index.ts, telegram/index.ts và zalo/index.ts: thử lần lượt 3
   nguồn nên hầu như không phải khai tay. */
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

// URL đầy đủ KÈM token, vd https://<SOCCHAT_HOST>/api/v2/webhooks/<id>/messages?token=<TOKEN>
// Token nằm trong query string là thiết kế của Socchat, phía ta không sửa được.
// Giảm nhẹ: nó CHỈ tồn tại ở đây, không vào repo, không vào cron.job, không vào log.
const HOOK_URL = Deno.env.get("SOCCHAT_WEBHOOK_URL");
if (!HOOK_URL) throw new Error("Thiếu secret SOCCHAT_WEBHOOK_URL (xem supabase/README.md)");

// Che URL (mang token) khỏi MỌI thông điệp lỗi trước khi log hay trả về.
const msg = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return m.split(HOOK_URL!).join("***");
};

// So sánh thời gian hằng: dùng để nhận ra người gọi là pg_cron.
function eqConst(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let v = 0;
  for (let i = 0; i < x.length; i++) v |= x[i] ^ y[i];
  return v === 0;
}

/* ===== PostgREST (service_role) ===== */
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
    const table = path.replace(/^\/rest\/v1\//, "").split("?")[0];
    const hint = code === "42501"
      ? ` — service_role thiếu quyền trên bảng "${table}". socchat_sent thì chạy lại supabase/09_socchat.sql; players/events/registrations thì chạy lại supabase/05_telegram.sql.`
      : "";
    throw new Error(`REST ${r.status} ${path.split("?")[0]}${hint}: ${body.slice(0, 200)}`);
  }
  return r.status === 204 ? null : await r.json().catch(() => null);
}

const MIN = { Prefer: "return=minimal" };
```

- [ ] **Step 2: Thêm `ctxOf` và `boardOf` vào cuối file**

```ts
/* ===== Đọc dữ liệu một buổi đá ===== */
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
    confirmed: yes.slice(0, REG.maxPlayers),
    waitlist: yes.slice(REG.maxPlayers),
  };
}

/* ===== Dựng tin =====
   KHÔNG <b>, KHÔNG markdown: Socchat hiện nguyên văn mọi ký tự định dạng. Phân cấp
   bằng emoji + dòng trống. Chỉ "\n" là có tác dụng thật. */
const HEAD: Record<Kind, string> = {
  open:  "⚽️ MỞ ĐĂNG KÝ",
  today: "📣 HÔM NAY ĐÁ NHÉ",
  soon:  "🏃 RA SÂN THÔI",
};

// Thuần, không gọi mạng. KHÁC cardOf() của bot Zalo: bỏ dòng "Bạn: …" vì kênh
// chung không có "bạn", và chọn chân tin theo mốc.
function boardOf(k: string, ctx: Ctx, kind: Kind): string {
  const nameOf = (p: string) => oneLine(ctx.names.get(p) ?? p);
  const list = (rs: Reg[]) => rs.map(r => nameOf(r.pid)).join(", ");
  // 16:30 -> 18:00 = 90 phút. Tính ra chứ không viết cứng: đổi REMIND.soonMin mà
  // quên sửa con số trong tin thì tin nói sai.
  const mins = Math.round((kickoff(k).getTime() - soonAt(k).getTime()) / 60000);

  const lines: string[] = [HEAD[kind], ""];
  lines.push(kind === "soon"
    ? `${fmtDate(k)} · ${SCHED.time} · còn ${mins} phút`
    : `${fmtDate(k)} · ${SCHED.time}`);
  lines.push(`${oneLine(SCHED.venue)} · vs ${oneLine(SCHED.opponent)}`);
  lines.push("");

  const n = ctx.confirmed.length;
  if (kind === "soon") {
    // 16:30 thì đăng ký đã khoá từ 12:00 (closeHoursBefore = 6) nên danh sách này
    // là chốt hạ, không mời đăng ký nữa.
    lines.push(`Đội hình ra sân (${n}/${REG.maxPlayers})${n ? ": " + list(ctx.confirmed) : ""}`);
  } else {
    lines.push(`Chốt: ${n}/${REG.maxPlayers}${n ? " — " + list(ctx.confirmed) : ""}`);
  }
  if (ctx.waitlist.length) lines.push(`Chờ: ${ctx.waitlist.length} — ${list(ctx.waitlist)}`);
  if (kind === "open")  lines.push(`Đăng ký: ${APP_URL}`);
  if (kind === "today") lines.push(`Khoá đăng ký lúc ${hhmm(deadline(k))} hôm nay.`);
  return lines.join("\n");
}
```

- [ ] **Step 3: Kiểm kiểu**

Run: `cd supabase/functions/socchat && deno check index.ts`

Mong đợi: `Check file:///…/index.ts` và **không có lỗi**.

`deno check` chỉ kiểm kiểu, **không** báo "unused" — nên việc `dueWindows`, `eqConst`,
`MIN`, `KEY_SOURCE` chưa ai gọi ở bước này là bình thường và sẽ không hiện ra gì.
Task 3 và 4 dùng tới chúng.

Nếu chưa có Deno: `brew install deno`.

- [ ] **Step 4: Nghiệm thu phép tính cửa sổ bằng một script dùng một lần**

Phép tính cửa sổ là chỗ dễ sai nhất (múi giờ + 3 mốc phải lợp kín). Chạy kiểm tạm, **không** lưu vào repo:

```bash
cat > /tmp/kiem-cua-so.ts <<'TS'
const TZ_OFFSET = 7;
const SCHED = { weekday: 2, time: "18:00", durationMin: 90, seasonStart: "2026-12-08" };
const REG = { openDaysBefore: 5, closeHoursBefore: 6 };
const REMIND = { openHour: 9, todayHour: 9, soonHour: 16, soonMin: 30 };
const parts = (k: string) => k.split("-").map(Number) as [number, number, number];
function vn(k: string, hour: number, min = 0, dayShift = 0) {
  const [y, m, d] = parts(k);
  return new Date(Date.UTC(y, m - 1, d + dayShift, hour - TZ_OFFSET, min));
}
const kickoff = (k: string) => vn(k, +SCHED.time.slice(0, 2), +SCHED.time.slice(3));
const soonAt = (k: string) => vn(k, REMIND.soonHour, REMIND.soonMin);
const dueWindows = (k: string) => [
  { kind: "open",  at: vn(k, REMIND.openHour, 0, -REG.openDaysBefore), until: vn(k, REMIND.todayHour) },
  { kind: "today", at: vn(k, REMIND.todayHour), until: soonAt(k) },
  { kind: "soon",  at: soonAt(k), until: kickoff(k) },
];
const vnStr = (d: Date) => new Date(d.getTime() + TZ_OFFSET * 3600000).toISOString().replace("T", " ").slice(0, 16);
const k = "2026-12-29";   // thứ ba
console.log("buổi đá:", k, "giờ bóng lăn (VN):", vnStr(kickoff(k)));
for (const w of dueWindows(k)) console.log(`${w.kind.padEnd(6)} [${vnStr(w.at)} , ${vnStr(w.until)})`);
const ws = dueWindows(k);
console.log("lợp kín, không chồng:",
  ws[0].until.getTime() === ws[1].at.getTime() && ws[1].until.getTime() === ws[2].at.getTime());
console.log("soon kết thúc đúng giờ bóng lăn:", ws[2].until.getTime() === kickoff(k).getTime());
TS
deno run /tmp/kiem-cua-so.ts
```

Mong đợi **đúng từng dòng**:

```
buổi đá: 2026-12-29 giờ bóng lăn (VN): 2026-12-29 18:00
open   [2026-12-24 09:00 , 2026-12-29 09:00)
today  [2026-12-29 09:00 , 2026-12-29 16:30)
soon   [2026-12-29 16:30 , 2026-12-29 18:00)
lợp kín, không chồng: true
soon kết thúc đúng giờ bóng lăn: true
```

Sai bất kỳ dòng nào thì **dừng lại sửa `dueWindows`/`vn` trước khi đi tiếp** — sai múi giờ ở đây nghĩa là cả năm tin đăng sai giờ. Xong thì `rm /tmp/kiem-cua-so.ts`.

- [ ] **Step 5: Không commit** — `git status --short` phải không có dòng nào cho `supabase/`.

---

## Task 3: Gửi tin, sổ chống trùng, và vòng cron

**Files:**
- Modify: `supabase/functions/socchat/index.ts` (thêm vào cuối, sau `boardOf`)

**Interfaces:**
- Consumes từ Task 2: `HOOK_URL`, `msg`, `srJson`, `MIN`, `upcoming`, `dueWindows`, `ctxOf`, `boardOf`, `Kind`.
- Produces cho Task 4:
  - `postSocchat(content: string): Promise<"sent" | "rejected" | "unknown">`
  - `runCron(now?: Date): Promise<{ sent: number; skipped: number; dates: string[]; outage: boolean }>`

- [ ] **Step 1: Thêm transport + sổ + deliver + runCron**

> **CẢNH BÁO — MÃ NHÁP TRƯỚC KHI REVIEW.** Khối mã Task 3 này (kể cả `OutageError`) là bản nháp, đừng chép làm nguồn. Bản chuẩn là `supabase/functions/socchat/index.ts` trên đĩa (459 dòng sau đợt sửa cuối, 454 lúc review; `supabase/` nằm trong `.gitignore` nên git không giữ bản nào). Bản chuẩn khác khối dưới đây ở bốn chỗ đã review: (1) `op=whoami` chỉ đọc sổ `socchat_sent` khi `isCron || admin`; (2) `msg()`/`redact()` che `token=` theo hình dạng chứ không so khớp nguyên văn; (3) `throw` cấp module khi thiếu secret đã chuyển vào handler để `whoami` vẫn chẩn đoán được; (4) `OutageError` bị xoá vì là mã chết.

```ts
/* ===== Gửi tin sang Socchat =====
   Đặc tả dò được (spec §1): body BẮT BUỘC có clientMessageId và content, content
   phải là String. HTTP 200 + success:true nghĩa là Socchat ĐÃ NHẬN ("accepted"),
   KHÔNG chứng minh tin đã hiện trong kênh — vì vậy mới có op=test để nhìn bằng mắt.

   clientMessageId sinh ngẫu nhiên mỗi lần: Socchat KHÔNG dùng nó để chống trùng
   (dò ngày 2026-12-22: cùng id ra 2 messageId), nên không có lý do gì để nó ổn định.
   Việc chống trùng do socchat_sent lo. */
async function postSocchat(content: string): Promise<"sent" | "rejected" | "unknown"> {
  let r: Response;
  try {
    r = await fetch(HOOK_URL!, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientMessageId: crypto.randomUUID(), content }),
    });
  } catch (e) {
    // Mạng hỏng giữa chừng: KHÔNG biết tin đã tới hay chưa -> mơ hồ, phải giữ suất.
    console.error("Socchat không gọi được:", msg(e));
    return "unknown";
  }
  const body = await r.text().catch(() => "");
  if (r.ok) {
    try { if (JSON.parse(body)?.success === true) return "sent"; } catch { /* không phải JSON */ }
    // 2xx mà thân không nói success:true -> không dám khẳng định đã gửi.
    console.error(`Socchat trả 2xx nhưng thân lạ: ${body.slice(0, 200)}`);
    return "unknown";
  }
  // TUYỆT ĐỐI không log HOOK_URL ở đây: nó mang token trong query string.
  console.error(`Socchat từ chối ${r.status}: ${body.slice(0, 200)}`);
  // 4xx = sai body/sai token, chắc chắn chưa gửi -> nhả suất để lượt sau thử lại.
  // 5xx = có thể đã nhận rồi mới hỏng -> mơ hồ, giữ suất.
  return r.status >= 500 ? "unknown" : "rejected";
}

/* ===== Sổ chống gửi trùng =====
   Giành suất TRƯỚC khi gửi. Tính duy nhất do DATABASE bảo đảm (primary key
   (date, kind) của socchat_sent), không phải do select trước: ignore-duplicates +
   return=representation chỉ trả về dòng vừa chèn ĐƯỢC, nên mảng rỗng = lượt cron
   khác (hoặc lần đăng trước) đã giữ suất này. Hai lượt chồng nhau không thể cùng thắng. */
const claim = async (k: string, kind: Kind) => {
  const r = await srJson(`/rest/v1/socchat_sent?on_conflict=date,kind`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify([{ date: k, kind }]),
  });
  return Array.isArray(r) && r.length > 0;
};
const unclaim = (k: string, kind: Kind) =>
  srJson(`/rest/v1/socchat_sent?date=eq.${k}&kind=eq.${kind}`, { method: "DELETE", headers: MIN });

class OutageError extends Error {}

/* Đăng MỘT tin, không bao giờ ném.
   Trả "sent" | "dup" (đã có suất) | "fail" | "unknown" (mơ hồ, GIỮ suất).
   Đánh đổi (không-đăng-trùng > đủ tin): chỉ nhả suất khi Socchat từ chối RÕ RÀNG
   (4xx) nên chắc chắn chưa gửi. Kết quả mơ hồ (mạng hỏng / 5xx: tin có thể đã tới)
   thì GIỮ suất — kênh có thể lỡ một tin, nhưng không bao giờ nhận hai tin giống nhau. */
async function deliver(k: string, kind: Kind, content: string) {
  let won: boolean;
  try {
    won = await claim(k, kind);
  } catch (e) {
    console.error(`giành suất ${kind} ${k} lỗi:`, msg(e));
    return "fail";   // chưa giữ suất, chưa gửi gì: lượt sau thử lại
  }
  if (!won) return "dup";

  const res = await postSocchat(content);
  if (res === "sent") return "sent";
  if (res === "rejected") {
    await unclaim(k, kind).catch(e => console.error(`nhả suất ${kind} ${k} lỗi:`, msg(e)));
    return "fail";
  }
  return "unknown";
}

/* ===== Vòng cron =====
   Cron chạy mỗi 15 phút. Mỗi buổi đá có 3 cửa sổ lợp kín (xem dueWindows), nên mỗi
   thời điểm chỉ có TỐI ĐA MỘT mốc tới hạn cho mỗi buổi.
   Quét 2 buổi là đủ: mốc sớm nhất (open) chỉ cách buổi đá openDaysBefore = 5 ngày. */
async function runCron(now = new Date()) {
  const out = { sent: 0, skipped: 0, dates: [] as string[], outage: false };
  try {
    for (const k of upcoming(2, now)) {
      const due = dueWindows(k).filter(d => now >= d.at && now < d.until);
      if (!due.length) continue;

      const ctx = await ctxOf(k);
      // Buổi đã huỷ: im lặng hoàn toàn. Telegram/Zalo đã nhắn riêng việc huỷ
      // (spec §8 — cố ý không làm ở đây).
      if (ctx.cancelled) continue;
      out.dates.push(k);

      for (const d of due) {
        const r = await deliver(k, d.kind, boardOf(k, ctx, d.kind));
        // Kết quả MƠ HỒ = coi là SỰ CỐ, dừng cả lượt. Sự cố Socchat/mạng ập đến
        // đồng loạt chứ không rải ngẫu nhiên, nên chạy tiếp chỉ đốt thêm suất của
        // buổi sau — mà suất mơ hồ thì bị GIỮ, không lượt nào thử lại nữa.
        if (r === "unknown") throw new OutageError();
        if (r === "sent") out.sent++;
        else out.skipped++;
      }
    }
  } catch (e) {
    if (e instanceof OutageError) {
      console.error("DỪNG LƯỢT CRON: Socchat không phản hồi rõ ràng, để lượt sau");
      out.outage = true;
    } else throw e;
  }
  return out;
}
```

- [ ] **Step 2: Kiểm kiểu**

Run: `cd supabase/functions/socchat && deno check index.ts`
Mong đợi: không lỗi. (`eqConst`, `KEY_SOURCE`, `runCron`, `postSocchat` vẫn chưa ai gọi — Task 4 dùng tới; `deno check` không báo gì về việc đó.)

- [ ] **Step 3: Soát bằng mắt ba điểm dễ sai**

Đọc lại đoạn vừa thêm và xác nhận:
1. `claim()` dùng `Prefer: resolution=ignore-duplicates,return=representation` — **không** phải `return=minimal`. Dùng `minimal` thì `r` luôn rỗng, `claim` luôn trả `false`, và **không tin nào được đăng bao giờ**.
2. `postSocchat` không có `console.log`/`console.error` nào chứa `HOOK_URL`.
3. `deliver` chỉ gọi `unclaim` ở nhánh `rejected`, **không** ở nhánh `unknown`.

- [ ] **Step 4: Không commit** — `git status --short` phải không có dòng nào cho `supabase/`.

---

## Task 4: HTTP handler, các op, và deploy

**Files:**
- Modify: `supabase/functions/socchat/index.ts` (thêm `Deno.serve` vào cuối file)

**Interfaces:**
- Consumes từ Task 2–3: `SR`, `URL_`, `KEY_SOURCE`, `eqConst`, `srJson`, `msg`, `upcoming`, `dueWindows`, `postSocchat`, `runCron`.
- Produces: HTTP API với 3 op — `whoami`, `test`, `cron`. Task 5 (cron SQL) gọi `op=cron`.

- [ ] **Step 1: Thêm handler**

> **CẢNH BÁO — MÃ NHÁP TRƯỚC KHI REVIEW.** Khối mã Task 4 này (handler, `whoami`) là bản nháp, đừng chép làm nguồn. Bản chuẩn là `supabase/functions/socchat/index.ts` trên đĩa (459 dòng sau đợt sửa cuối, 454 lúc review; `supabase/` nằm trong `.gitignore` nên git không giữ bản nào). Bản chuẩn khác khối dưới đây ở bốn chỗ đã review: (1) `op=whoami` chỉ đọc sổ `socchat_sent` khi `isCron || admin`; (2) `msg()`/`redact()` che `token=` theo hình dạng chứ không so khớp nguyên văn; (3) `throw` cấp module khi thiếu secret đã chuyển vào handler để `whoami` vẫn chẩn đoán được; (4) `OutageError` bị xoá vì là mã chết.

```ts
/* ===== HTTP =====
   KHÔNG có nhánh webhook: Socchat không gọi ngược lại bao giờ.
   KHÔNG có CORS: không trình duyệt nào gọi function này (js/ không đụng tới). */
Deno.serve(async req => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
      },
    });

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!bearer) return json({ error: "Chưa đăng nhập" }, 401);

  const isCron = eqConst(bearer, SR);

  // Người gọi là người thật: hỏi GoTrue token này là ai (không tự giải JWT), rồi lấy
  // role TỪ DATABASE theo uid — không bao giờ tin field trong body.
  let acc: { pid: string | null; role: string } | null = null;
  if (!isCron) {
    const me = await fetch(`${URL_}/auth/v1/user`, {
      headers: { apikey: SR, Authorization: `Bearer ${bearer}` },
    });
    if (!me.ok) return json({ error: `GoTrue không nhận token (${me.status}). Đăng xuất rồi đăng nhập lại.` }, 401);
    const uid = (await me.json())?.id;
    if (!uid) return json({ error: "GoTrue không trả về user id" }, 401);
    try {
      acc = (await srJson(`/rest/v1/accounts?select=pid,role&auth_user_id=eq.${uid}`))?.[0] ?? null;
    } catch (e) {
      return json({ error: msg(e) }, 502);
    }
    if (!acc) return json({ error: "Tài khoản này chưa được gắn vào bảng accounts" }, 403);
  }

  let body: Record<string, string> = {};
  try { body = await req.json(); } catch { /* không có body */ }

  /* Chẩn đoán. Trả kèm bảng cửa sổ của 2 buổi tới để kiểm phép tính múi giờ ngay
     trên môi trường thật — repo không có test runner, đây là cách duy nhất xác minh
     3 mốc mà không phải đợi cả tuần. KHÔNG BAO GIỜ trả giá trị khoá hay HOOK_URL. */
  if (body.op === "whoami") {
    const now = new Date();
    const windows = upcoming(2, now).flatMap(k =>
      dueWindows(k).map(d => ({
        date: k, kind: d.kind,
        at: d.at.toISOString(), until: d.until.toISOString(),
        due: now >= d.at && now < d.until,
      })));
    let sent: unknown = null;
    try { sent = await srJson(`/rest/v1/socchat_sent?select=date,kind,sent_at&order=sent_at.desc&limit=5`); }
    catch (e) { sent = msg(e); }
    return json({
      caller: isCron ? "cron" : "app",
      account: acc,
      keySource: KEY_SOURCE,
      now: now.toISOString(),
      windows,
      sent,
    });
  }

  /* Gửi một tin thử NGAY. Cần thật sự: Socchat trả "accepted" chứ không xác nhận đã
     phát, nên không có op này thì không cách nào biết job sống hay chết câm.
     Không ghi socchat_sent — tin thử không được chiếm suất của mốc thật. */
  if (body.op === "test") {
    if (!isCron && acc?.role !== "admin") return json({ error: "Chỉ HLV Trưởng làm được việc này" }, 403);
    const res = await postSocchat(`🔧 Tin thử từ Edge Function socchat · ${new Date().toISOString()}`);
    return json({ result: res });
  }

  if (body.op === "cron") {
    // Chỉ pg_cron (service_role). Admin cũng không gọi được: tránh bấm tay thành
    // đăng hàng loạt ngoài ý muốn.
    if (!isCron) return json({ error: "op=cron chỉ dành cho pg_cron" }, 403);
    return json(await runCron());
  }

  return json({ error: `op không hợp lệ: ${String(body.op ?? "")}` }, 400);
});
```

- [ ] **Step 2: Kiểm kiểu lần cuối**

Run: `cd supabase/functions/socchat && deno check index.ts`
Mong đợi: không lỗi, và giờ không còn cảnh báo unused nào đáng kể.

- [ ] **Step 3: Tạo 2 secret cho function**

Dashboard → Edge Functions → **Secrets**, thêm:

| Tên | Giá trị |
|---|---|
| `SOCCHAT_WEBHOOK_URL` | URL webhook Socchat **đầy đủ kèm `?token=…`** |
| `SERVICE_ROLE_KEY` | Settings → API Keys → `service_role` (hoặc Secret key) |

`SERVICE_ROLE_KEY` có thể bỏ nếu project đã có `SUPABASE_SECRET_KEYS`/`SUPABASE_SERVICE_ROLE_KEY` — `KEY_SOURCE` trong `op=whoami` sẽ cho biết function thực tế lấy khoá từ đâu.

- [ ] **Step 4: Deploy**

Dashboard → Edge Functions → **Deploy a new function** → Via Editor → tên **`socchat`** → dán toàn bộ `index.ts` → **TẮT "Verify JWT"** → Deploy.

- [ ] **Step 5: Nghiệm thu `op=whoami` — cổng chặn, không qua thì dừng**

```bash
SR='<service_role key>'
PROJ='https://wrdljdygxktqvhkglhsk.supabase.co'
curl -sS -X POST "$PROJ/functions/v1/socchat" \
  -H "Authorization: Bearer $SR" -H 'Content-Type: application/json' \
  -d '{"op":"whoami"}' | python3 -m json.tool
```

Mong đợi:
- `"caller": "cron"` — **nếu ra `"app"` hoặc 401 thì khoá đang lệch**: khoá bạn dán khác khoá function lấy được. Dừng lại, so với `keySource`, sửa secret rồi deploy lại. Lệch khoá thì mọi tin nhắc im lặng không được đăng, và `cron.job_run_details` vẫn báo `succeeded`.
- `"sent": []` — bảng `socchat_sent` đọc được (nếu ra chuỗi lỗi chứa `42501` thì chạy lại `09_socchat.sql`).
- `windows` có **6 phần tử** (2 buổi × 3 mốc), và với mỗi buổi: `open.until === today.at`, `today.until === soon.at`, `soon.until` đúng 18:00 giờ VN (tức `11:00:00.000Z`).

- [ ] **Step 6: Nghiệm thu `op=test` — nhìn kênh bằng mắt**

```bash
curl -sS -X POST "$PROJ/functions/v1/socchat" \
  -H "Authorization: Bearer $SR" -H 'Content-Type: application/json' \
  -d '{"op":"test"}'
```

Mong đợi `{"result":"sent"}` **và** một tin `🔧 Tin thử từ Edge Function socchat · …` hiện trong kênh Socchat. HTTP 200 **không đủ** — phải nhìn thấy tin. `"rejected"` nghĩa là sai URL/token trong secret; `"unknown"` nghĩa là mạng hoặc Socchat 5xx.

- [ ] **Step 7: Nghiệm thu `op=cron` chạy tay, gồm cả tính chống trùng**

```bash
# Lượt 1
curl -sS -X POST "$PROJ/functions/v1/socchat" \
  -H "Authorization: Bearer $SR" -H 'Content-Type: application/json' -d '{"op":"cron"}'
# Lượt 2, ngay sau đó
curl -sS -X POST "$PROJ/functions/v1/socchat" \
  -H "Authorization: Bearer $SR" -H 'Content-Type: application/json' -d '{"op":"cron"}'
```

Mong đợi, tuỳ thời điểm chạy:
- **Ngoài mọi cửa sổ** (thường gặp): cả hai lượt trả `{"sent":0,"skipped":0,"dates":[],"outage":false}`, kênh không có tin mới. Đây là kết quả **đúng**, không phải hỏng.
- **Trong một cửa sổ**: lượt 1 trả `"sent":1` và kênh có đúng 1 tin; lượt 2 trả `"sent":0,"skipped":1` và **kênh không có tin thứ hai** — đây là bằng chứng sổ `socchat_sent` hoạt động.

Muốn chủ động rơi vào cửa sổ để kiểm (không phải đợi): tạm sửa `REMIND` cho khớp giờ hiện tại, deploy, chạy, xem kênh, rồi **trả `REMIND` về đúng `{ openHour: 9, todayHour: 9, soonHour: 16, soonMin: 30 }` và deploy lại**. Sau khi kiểm xong nhớ dọn sổ:

```sql
delete from public.socchat_sent;   -- xoá dấu vết các lượt kiểm thử
```

- [ ] **Step 8: Không commit** — `git status --short` phải không có dòng nào cho `supabase/`.

---

## Task 5: Lịch chạy tự động (`pg_cron`)

**Files:**
- Create: `supabase/10_socchat_cron.sql`

**Interfaces:**
- Consumes: Edge Function `socchat` đã deploy và `op=cron` đã nghiệm thu xong ở Task 4.
- Produces: job `socchat_cron` chạy `*/15 * * * *`.

- [ ] **Step 1: Bật 2 extension nếu chưa có**

Dashboard → Database → Extensions → bật `pg_cron` và `pg_net`. (Đã bật sẵn nếu bot Telegram/Zalo đang chạy.)

- [ ] **Step 2: Viết file SQL**

```sql
-- =====================================================================
--  top-seven · Lịch đăng tin Socchat
--  Chạy SAU 09_socchat.sql, SAU khi đã deploy Edge Function "socchat",
--  và SAU khi đã bật 2 extension: pg_cron và pg_net.
--
--  TRƯỚC KHI CHẠY: thay <SERVICE_ROLE_KEY> bằng Settings → API Keys → service_role
--  (hoặc Secret key) — PHẢI LÀ CÙNG MỘT KHOÁ mà function lấy được: trước khi dán,
--  gọi op=whoami bằng đúng khoá này và chỉ tiếp tục nếu nó trả "caller":"cron".
--  Lệch khoá thì mọi tin im lặng không được đăng mà cron vẫn báo 'succeeded'.
--  <SERVICE_ROLE_KEY> chỉ là CHỖ TRỐNG: đừng để lại khoá thật trong file.
--  Khoá được lưu vào VAULT, không viết thẳng vào cron.job — nếu không thì ai đọc
--  được cron.job là đọc được khoá bỏ qua RLS.
--
--  URL webhook Socchat KHÔNG nằm ở đây: cron chỉ biết gọi Edge Function; URL (mang
--  token trong query string) chỉ tồn tại trong secret SOCCHAT_WEBHOOK_URL.
--
--  File này CHẠY LẠI ĐƯỢC: unschedule trước khi schedule.
-- =====================================================================

-- ===== Lưu khoá vào Vault ============================================
-- Tên cố định 'socchat_sr_key' — KHÁC 'telegram_sr_key' và 'zalo_sr_key'.
-- Ba job độc lập, dùng chung tên là sửa cái này hỏng cái kia.
delete from vault.secrets where name = 'socchat_sr_key';
select vault.create_secret('<SERVICE_ROLE_KEY>', 'socchat_sr_key',
  'service_role key để pg_cron gọi Edge Function socchat');

-- CẢNH BÁO: cron.job_run_details.status luôn là 'succeeded' vì net.http_post chỉ XẾP
-- request. Bằng chứng thật: select status_code, content from net._http_response
-- order by created desc; mong đợi status_code = 200 và content chứa "sent".

-- ===== Job 15 phút một lần ===========================================
-- Vì sao 15 phút chứ không phải đúng mốc: 3 mốc (09:00 ngày mở, 09:00 và 16:30 ngày
-- đá) đều suy ra từ SCHEDULE trong js/config.js. Khai 3 job theo giờ cố định là nhân
-- bản lịch sang cron, đổi lịch đá mà quên sửa là đăng sai. Quét định kỳ thì function
-- tự tính mốc, và sổ socchat_sent lo chuyện không đăng trùng.
select cron.unschedule('socchat_cron')
where exists (select 1 from cron.job where jobname = 'socchat_cron');

select cron.schedule('socchat_cron', '*/15 * * * *', $job$
  select net.http_post(
    url     := 'https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/socchat',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                     where name = 'socchat_sr_key')
    ),
    body    := jsonb_build_object('op', 'cron'),
    timeout_milliseconds := 55000
  );
$job$);
```

- [ ] **Step 3: Chạy file**

Thay `<SERVICE_ROLE_KEY>` bằng khoá thật (đúng khoá đã nghiệm thu ở Task 4 Step 5), dán vào SQL Editor, Run.

- [ ] **Step 4: Xác nhận job đã đăng ký**

```sql
select jobname, schedule, active from cron.job where jobname = 'socchat_cron';
```

Mong đợi một dòng: `socchat_cron | */15 * * * * | t`.

- [ ] **Step 5: Đợi một lượt rồi đọc BẰNG CHỨNG THẬT**

Đợi tới mốc 15 phút kế (vd 10:15, 10:30), rồi:

```sql
select status_code, left(content, 200) as content, created
from net._http_response order by created desc limit 5;
```

Mong đợi `status_code = 200` và `content` là JSON của `runCron`, vd
`{"sent":0,"skipped":0,"dates":[],"outage":false}`.

**Không** đọc `cron.job_run_details` để kết luận — nó luôn `succeeded`.

Nếu `status_code = 401`: khoá trong Vault lệch khoá của function. Chạy lại Step 3 với đúng khoá.
Nếu không có dòng nào: `pg_net` chưa bật, hoặc job chưa tới lượt.

- [ ] **Step 6: Không commit** — `git status --short` phải không có dòng nào cho `supabase/`.

---

## Task 6: Tài liệu

**Files:**
- Modify: `supabase/README.md` (thêm mục mới ở cuối) — không commit
- Modify: `CLAUDE.md` — commit
- Modify: `js/config.js:80` — commit
- Modify: `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md` §5 — commit

- [ ] **Step 1: Thêm mục hướng dẫn vào `supabase/README.md`**

Thêm vào cuối file:

```markdown
## Socchat — thông báo lịch thi đấu vào kênh chung

Đăng 3 tin mỗi tuần vào một kênh Socchat: mở đăng ký (09:00 ngày mở, 5 ngày trước
trận), hôm nay đá (09:00 ngày đá), ra sân (16:30 ngày đá). Một chiều — không nhận
lệnh, không liên kết tài khoản.

Thiết kế đầy đủ, gồm đặc tả webhook dò được bằng request thật:
`docs/superpowers/specs/2026-12-22-socchat-webhook-design.md`.

1. **Chạy `09_socchat.sql`** trong SQL Editor (tạo bảng `socchat_sent`).
2. **Tạo secret** ở Edge Functions → Secrets:
   - `SOCCHAT_WEBHOOK_URL` — URL webhook đầy đủ kèm `?token=…`.
     **Chỉ nằm ở đây**: không vào repo, không vào `cron.job`, không vào log.
   - `SERVICE_ROLE_KEY` — nếu project chưa có `SUPABASE_SECRET_KEYS`.
3. **Deploy function `socchat`** (Via Editor, dán `functions/socchat/index.ts`).
   **TẮT "Verify JWT"** — khoá `sb_secret_…` không phải JWT nên cổng đó chặn mọi
   lượt cron trước khi vào được code.
4. **Kiểm khoá trước khi đi tiếp.** Gọi `op=whoami` bằng service_role key; chỉ tiếp
   tục nếu trả `"caller":"cron"`. Lệch khoá thì mọi tin im lặng không được đăng.
5. **Kiểm đường gửi.** Gọi `op=test`, rồi **nhìn kênh Socchat bằng mắt**. HTTP 200
   không đủ: Socchat trả `status:"accepted"` chứ không xác nhận đã phát.
6. **Chạy `10_socchat_cron.sql`** (nhớ thay `<SERVICE_ROLE_KEY>`).
7. **Nghiệm thu:** `select status_code, left(content,200), created from
   net._http_response order by created desc limit 5;` — mong đợi 200.
   Đừng tin `cron.job_run_details`, nó luôn `succeeded`.

Dọn sau khi kiểm thử: `delete from public.socchat_sent;`

Gỡ hẳn: `select cron.unschedule('socchat_cron');`
rồi `delete from vault.secrets where name = 'socchat_sr_key';`
```

- [ ] **Step 2: Cập nhật `CLAUDE.md`**

Ở mục **SQL & Edge Function**, thêm hai gạch đầu dòng (đặt sau dòng `04_avatars.sql`, giữ thứ tự số file):

```markdown
- `supabase/09_socchat.sql` — bảng `socchat_sent` (sổ chống đăng trùng, khoá `(date, kind)` — **không** có `pid` vì Socchat là kênh chung), grant cho `service_role`, RLS bật mà **không policy nào**.
- `supabase/10_socchat_cron.sql` — Vault secret `socchat_sr_key` + job `socchat_cron` mỗi 15 phút gọi Edge Function `socchat`.
```

Ở danh sách Edge Function, thêm:

```markdown
- `supabase/functions/socchat/index.ts` — đăng 3 tin nhắc lịch mỗi tuần vào **một kênh Socchat chung** (mở đăng ký / hôm nay đá / 16:30 ra sân). Một chiều: không webhook về, không liên kết tài khoản, không đụng `js/`. Webhook Socchat **không** render markdown/HTML và **không** idempotent — xem `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md` §1. **Sửa file này thì phải deploy lại.**
```

Thêm vào mục **Lưu ý quan trọng**:

```markdown
- **Hằng số lịch giờ có BỐN bản sao**: `js/config.js`, `supabase/functions/telegram/index.ts`, `supabase/functions/zalo/index.ts`, `supabase/functions/socchat/index.ts`. Đổi lịch đá là phải sửa **cả bốn**. Nguyên nhân gốc: Dashboard deploy "Via Editor" chỉ nhận một file nên không import chung được.
- **URL webhook Socchat mang token trong query string** (thiết kế của Socchat, không sửa được từ phía ta). Nó **chỉ** được phép tồn tại trong secret `SOCCHAT_WEBHOOK_URL` của Edge Function — không vào repo, không vào `cron.job`, không vào log. Mọi thông điệp lỗi trong `functions/socchat/index.ts` phải đi qua `msg()` để che URL.
```

- [ ] **Step 3: Sửa comment đếm bản sao**

Tìm mọi chỗ còn ghi ba bản sao:

```bash
grep -rn 'CẢ BA CHỖ\|CẢ BA chỗ' js/ supabase/functions/
```

Sửa `js/config.js:80` từ:

```js
// VÀ supabase/functions/zalo/index.ts: đổi lịch là phải sửa CẢ BA chỗ.
```

thành:

```js
// supabase/functions/zalo/index.ts VÀ supabase/functions/socchat/index.ts:
// đổi lịch là phải sửa CẢ BỐN chỗ.
```

Sửa `supabase/functions/zalo/index.ts:17` từ `ĐỔI LỊCH ĐÁ = SỬA CẢ BA CHỖ.` thành `ĐỔI LỊCH ĐÁ = SỬA CẢ BỐN CHỖ.` (file này không commit, nhưng vẫn phải sửa cho khớp sự thật).

- [ ] **Step 4: Sửa spec §5 cho khớp code**

Trong `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md`, bảng §5, dòng `open`: đổi cột `until` từ

```
| `open` | 09:00 ngày mở đăng ký (trận − 5 ngày) | `deadline(k)` = 12:00 ngày đá | lịch trận + link đăng ký |
```

thành

```
| `open` | 09:00 ngày mở đăng ký (trận − 5 ngày) | **09:00 ngày đá** | lịch trận + link đăng ký |
```

và thêm ngay dưới bảng:

```markdown
Ba cửa sổ **lợp kín và không chồng nhau**. Cửa sổ `open` dừng đúng lúc `today` bắt
đầu, không chạy tới hạn chốt 12:00: nếu để chồng lấn, một lượt cron chết nhiều ngày
rồi sống lại lúc 10:00 ngày đá sẽ bắn `open` + `today` liền nhau — đúng cái lý do đã
cắt cửa sổ `today` ở 16:30.
```

(Câu giải thích cũ về cửa sổ `today` nằm ngay sau bảng — giữ nguyên, đoạn mới bổ sung cho `open`.)

- [ ] **Step 5: Nghiệm thu tài liệu**

```bash
# Không còn chỗ nào nói ba bản sao
grep -rn 'CẢ BA CHỖ\|CẢ BA chỗ' js/ supabase/functions/ CLAUDE.md || echo "OK: không còn 'CẢ BA'"

# Spec không lọt token/channelId thật.
# Bắt theo HÌNH DẠNG, không nhúng giá trị thật: chính file plan này cũng nằm trong repo public,
# nên nhúng token vào câu kiểm là tự công bố thứ mình đang canh.
grep -nE 'token=[A-Za-z0-9_-]{8,}|[0-9]{15,}' docs/superpowers/specs/2026-12-22-socchat-webhook-design.md \
  || echo "OK: spec sạch"

# Chỉ 3 file được stage, không có supabase/
git status --short
```

Mong đợi: hai dòng `OK:`, và `git status --short` chỉ liệt kê `CLAUDE.md`, `js/config.js`, `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md`.

- [ ] **Step 6: Commit**

```bash
git add CLAUDE.md js/config.js docs/superpowers/specs/2026-12-22-socchat-webhook-design.md
git commit -m "docs: ghi chú bot Socchat và bản sao hằng số lịch thứ tư"
```

Một dòng, không trailer co-author (quy ước `CLAUDE.md`).

---

## Nghiệm thu toàn bộ

Sau Task 6, chạy lại cho chắc:

```sql
-- Job sống
select jobname, schedule, active from cron.job where jobname = 'socchat_cron';
-- Lượt gọi gần nhất trả 200
select status_code, left(content, 200), created from net._http_response
order by created desc limit 3;
-- Sổ sạch, sẵn sàng cho mốc thật đầu tiên
select * from public.socchat_sent order by sent_at desc;
```

Và **việc cuối cần làm bằng tay, không code nào thay được**: xoá 6 tin thử còn sót
trong kênh Socchat từ lúc dò đặc tả (`[tin thử] webhook iOS FC`, 2 bản `[tin thử 2]`,
`[tin thử 3]`, `123`, `ALPHA/BETA`) cùng các tin `🔧 Tin thử từ Edge Function socchat`
của Task 4. Webhook chỉ gửi được, không xoá được.
