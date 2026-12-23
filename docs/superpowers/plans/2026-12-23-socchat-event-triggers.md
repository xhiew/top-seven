# Báo Socchat theo thay đổi dữ liệu — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đăng tin vào kênh Socchat ngay khi có người đăng ký/huỷ đăng ký, khi trận bị huỷ/mở lại, và khi tỷ số được cập nhật.

**Architecture:** Năm trigger Postgres (tự viết, không dùng Database Webhooks của Dashboard) gọi `net.http_post` sang op `event` mới của Edge Function `socchat` sẵn có. Khoá `service_role` đọc từ Vault theo tên secret. Không đụng `js/`.

**Tech Stack:** Postgres (Supabase) + plpgsql + pg_net + Vault; Deno (Edge Function); không có framework test trong repo.

**Spec:** `docs/superpowers/specs/2026-12-23-socchat-event-triggers-design.md`
**Spec nền:** `docs/superpowers/specs/2026-12-22-socchat-webhook-design.md` (§1 = đặc tả API Socchat dò được)

## Global Constraints

- Socchat **không** render markdown/HTML. Chỉ `\n` có tác dụng. Không `<b>`, không `**`, không `<br>`.
- URL webhook Socchat mang token trong query string → **chỉ** nằm trong secret `SOCCHAT_WEBHOOK_URL`. Không vào repo, không vào SQL, không vào log. Mọi lỗi đi qua `msg()`/`redact()`.
- Khoá `service_role` vào SQL **chỉ** qua tên secret Vault (`socchat_sr_key`), không bao giờ là giá trị.
- Edge Function chạy **UTC**; đội đá giờ Việt Nam. Mọi mốc giờ dựng bằng `Date.UTC(...)` trừ `TZ_OFFSET`. **Không bao giờ** `getHours()` / `new Date(y,m,d)`.
- Hằng số lịch đã có **BỐN** bản sao (`js/config.js`, `functions/telegram`, `functions/zalo`, `functions/socchat`). Kế hoạch này **không** thêm bản sao thứ năm.
- Tên cầu thủ **bắt buộc** qua `oneLine()` trước khi nối vào tin. Đây là kiểm soát bảo mật: `\n` là ký tự cấu trúc duy nhất của tin Socchat.
- `date` trong payload **bắt buộc** khớp `/^\d{4}-\d{2}-\d{2}$/` trước khi dùng. `ctxOf()` nội suy nó thẳng vào URL PostgREST (`index.ts:192-194`) → thiếu kiểm là lỗ tiêm truy vấn.
- `events.cancelled` là `boolean` **nullable**; `us`/`them` mặc định NULL. Mọi so sánh trong `WHEN` dùng `is distinct from`, không dùng `<>`.
- `supabase/` nằm trong `.gitignore` → **code của task 1–3 không vào git**. Khối code trong kế hoạch này là bản nháp tham khảo; bản chuẩn là file trên đĩa.
- Commit message: một dòng ngắn, conventional commit. **Không** thêm trailer co-author.

## Cấu trúc file

| File | Việc | Vào git? |
|---|---|---|
| `supabase/11_socchat_events.sql` | **Tạo.** 2 hàm trợ giúp + 4 hàm trigger + 5 trigger + revoke | không (`.gitignore:1`) |
| `supabase/functions/socchat/index.ts` | **Sửa.** Thêm `EventKind`, `fmtShort`, `regLine`, `eventContent`, nhánh `op=event` | không (`.gitignore:1`) |
| `supabase/README.md` | **Sửa.** Mục runbook cho `11_...sql` + nghiệm thu | không (`.gitignore:1`) |
| `CLAUDE.md` | **Sửa.** Một gạch đầu dòng cho `11_...sql` | không — `~/.gitignore_global:7` loại file này |
| `docs/superpowers/specs/2026-12-23-...md` | **Sửa** nếu phát sinh lệch | có |

---

### Task 1: SQL — hàm trợ giúp, hàm trigger, trigger, revoke

**Files:**
- Create: `supabase/11_socchat_events.sql`

**Interfaces:**
- Consumes: `public.is_admin()`, `public.current_pid()` (`01_schema.sql:79,84`); secret Vault `socchat_sr_key` (`10_socchat_cron.sql:24`); `net.http_post` (pg_net).
- Produces: payload gửi sang Edge Function — `{op:'event', kind, date, pid?, byAdmin?, us?, them?}`. Task 3 đọc đúng hình dạng này.

- [ ] **Step 1: Viết file**

> **CẢNH BÁO — BẢN CHUẨN LÀ FILE TRÊN ĐĨA.** Khối SQL dưới đây là bản trong plan, đã được cập nhật cho khớp `supabase/11_socchat_events.sql` trên đĩa. Nhưng `supabase/` nằm trong `.gitignore` nên git KHÔNG giữ bản nào; nếu hai bản lệch nhau thì tin file trên đĩa. Sau các đợt sửa, bản chuẩn khác bản nháp ban đầu ở: (1) `socchat_post` có khối `exception when others then raise warning ...; return;` để lỗi gửi tin không cuốn ngược lệnh ghi của cầu thủ; (2) có **năm** trigger, thêm `socchat_notify_reg_del()` + `t_socchat_reg_del` (AFTER DELETE, dùng `old.`, chặn cascade khi xoá cầu thủ/trận) và nó gửi `kind='reg_del'`; (3) nhánh thoát chung gom vào `socchat_skip()`, được revoke như `socchat_post`.

```sql
-- =====================================================================
--  11_socchat_events.sql — báo Socchat khi DỮ LIỆU đổi (trigger)
--
--  Khác 10_socchat_cron.sql: file kia đẩy tin theo GIỜ (pg_cron), file này
--  đẩy tin theo THAY ĐỔI DÒNG.
--
--  PHỤ THUỘC: chạy sau 09_socchat.sql và 10_socchat_cron.sql (dùng lại
--  secret Vault 'socchat_sr_key' do 10 tạo).
--
--  KHÔNG có chỗ trống nào phải thay: URL dự án là công khai (js/config.js:65),
--  khoá thì lấy từ Vault theo TÊN. Chạy lại nhiều lần được.
--
--  VÌ SAO KHÔNG DÙNG "Database Webhooks" CỦA DASHBOARD: payload của nó có đúng
--  5 trường (type, table, schema, record, old_record) — không mang auth.uid()
--  nên không phân biệt được HLV làm hộ, và không chặn được seed; ngoài ra khoá
--  nằm literal trong định nghĩa trigger. Xem spec §2.
-- =====================================================================

-- ===== Hàm trợ giúp ==================================================

-- Nhánh thoát chung. Theo đúng khuôn reg_guard() ở 01_schema.sql:142:
--   auth.uid() IS NULL  = SQL Editor (03_seed.sql, vá tay) -> phải im lặng,
--                         không thì chạy lại seed là bắn vài chục tin.
--   service_role        = Edge Function -> im lặng.
create or replace function public.socchat_skip() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is null or coalesce(auth.role(), '') = 'service_role'
$$;

-- Gửi payload sang Edge Function socchat. Gom vào một chỗ để URL chỉ xuất hiện
-- một lần.
create or replace function public.socchat_post(payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text;
begin
  select decrypted_secret into k
    from vault.decrypted_secrets where name = 'socchat_sr_key';
  -- Chưa chạy 10_socchat_cron.sql thì im lặng, không làm hỏng lệnh ghi của người dùng.
  if k is null then return; end if;

  perform net.http_post(
    url     := 'https://wrdljdygxktqvhkglhsk.supabase.co/functions/v1/socchat',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || k),
    body    := payload || jsonb_build_object('op', 'event'),
    timeout_milliseconds := 5000);
exception when others then
  -- Tin chat hỏng TUYỆT ĐỐI không được cuốn ngược lệnh ghi của cầu thủ.
  -- raise warning vào log Postgres, KHÔNG raise exception.
  raise warning 'socchat_post thất bại: %', sqlerrm;
  return;
end $$;

-- !!! BẮT BUỘC: PostgREST phơi MỌI function trong schema public thành endpoint
-- RPC, và 02_rls.sql KHÔNG revoke execute trên function (chỉ grant thêm ở :48),
-- nên mặc định PUBLIC gọi được. Không có dòng revoke này thì bất kỳ cầu thủ nào
-- đã đăng nhập cũng POST được /rest/v1/rpc/socchat_post và giả mạo tin vào kênh
-- đội mà không cần dữ liệu nào đổi.
-- Bốn hàm *_notify_* thì KHÔNG cần revoke: chúng trả về `trigger`, PostgREST từ
-- chối phơi, và gọi thẳng bằng SQL cũng lỗi. Revoke chúng còn rủi ro chặn nhầm
-- lúc trigger bắn.
revoke all on function public.socchat_post(jsonb)  from public, anon, authenticated;
revoke all on function public.socchat_skip()       from public, anon, authenticated;

-- ===== registrations: đăng ký / huỷ đăng ký ==========================

create or replace function public.socchat_notify_reg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.socchat_skip() then return null; end if;
  -- Không báo thay đổi của trận đã qua.
  if new.date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then return null; end if;

  perform public.socchat_post(jsonb_build_object(
    'kind',    case when new.status = 'yes' then 'reg_yes' else 'reg_no' end,
    'date',    new.date,
    'pid',     new.pid,
    -- HLV thao tác hộ người khác. current_pid() của admin là NULL (admin không có
    -- dòng trong players) nên is distinct from luôn đúng với mọi pid thật.
    'byAdmin', public.is_admin() and new.pid is distinct from public.current_pid()));
  return null;
end $$;

-- Tách INSERT và UPDATE thành HAI trigger: mệnh đề WHEN không tham chiếu được
-- OLD trên trigger INSERT, gộp lại là lỗi cú pháp.
drop trigger if exists t_socchat_reg_ins on public.registrations;
create trigger t_socchat_reg_ins after insert on public.registrations
  for each row execute function public.socchat_notify_reg();

drop trigger if exists t_socchat_reg_upd on public.registrations;
create trigger t_socchat_reg_upd after update on public.registrations
  for each row when (old.status is distinct from new.status)
  execute function public.socchat_notify_reg();

-- DELETE: app phát delRegistration khi HLV bấm "bỏ khỏi danh sách" (js/db.js:56).
create or replace function public.socchat_notify_reg_del() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.socchat_skip() then return null; end if;
  if old.date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then return null; end if;

  -- CHẶN CASCADE. Xoá một cầu thủ sẽ cascade xuống MỌI dòng đăng ký của họ
  -- (01_schema.sql:35 `on delete cascade`) — xoá người có 10 trận là 10 tin dội
  -- vào kênh. Postgres xoá dòng cha TRƯỚC, nên lúc trigger này chạy thì dòng
  -- players đã biến mất; kiểm sự tồn tại là chặn được.
  if not exists (select 1 from public.players where pid = old.pid) then return null; end if;
  -- Tương tự cho cascade từ events (app không xoá events, đây là phòng xa).
  if not exists (select 1 from public.events  where date = old.date) then return null; end if;

  perform public.socchat_post(jsonb_build_object(
    'kind',    'reg_del',
    'date',    old.date,
    'pid',     old.pid,
    'byAdmin', public.is_admin() and old.pid is distinct from public.current_pid()));
  return null;
end $$;

drop trigger if exists t_socchat_reg_del on public.registrations;
create trigger t_socchat_reg_del after delete on public.registrations
  for each row execute function public.socchat_notify_reg_del();

-- ===== events: huỷ trận / mở lại =====================================

create or replace function public.socchat_notify_cancel() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.socchat_skip() then return null; end if;
  if new.date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then return null; end if;

  perform public.socchat_post(jsonb_build_object(
    'kind', case when new.cancelled is true then 'cancel' else 'uncancel' end,
    'date', new.date));
  return null;
end $$;

-- is distinct from, KHÔNG <>: cancelled là boolean NULLABLE (01_schema.sql:27).
-- NULL <> true cho ra NULL -> WHEN coi như sai -> lần huỷ ĐẦU TIÊN không bao giờ báo.
drop trigger if exists t_socchat_cancel on public.events;
create trigger t_socchat_cancel after update on public.events
  for each row when (old.cancelled is distinct from new.cancelled)
  execute function public.socchat_notify_cancel();

-- ===== events: tỷ số =================================================

create or replace function public.socchat_notify_score() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.socchat_skip() then return null; end if;
  -- Cho phép nhập bù kết quả muộn, nhưng chặn một lần nhập bù hàng loạt kết quả cũ.
  if new.date < (now() at time zone 'Asia/Ho_Chi_Minh')::date - 7 then return null; end if;
  -- Xoá tỷ số không phải là "kết quả".
  if new.us is null or new.them is null then return null; end if;

  perform public.socchat_post(jsonb_build_object(
    'kind', 'score', 'date', new.date, 'us', new.us, 'them', new.them));
  return null;
end $$;

-- events_score_both (01_schema.sql:29) buộc us/them luôn đổi cùng nhau, nhưng
-- vẫn kiểm cả hai cho chắc.
drop trigger if exists t_socchat_score on public.events;
create trigger t_socchat_score after update on public.events
  for each row when (old.us is distinct from new.us
                  or old.them is distinct from new.them)
  execute function public.socchat_notify_score();

-- events chỉ AFTER UPDATE, KHÔNG INSERT: dòng events do t_ensure_event tạo hộ
-- khi có người đăng ký đầu tiên (01_schema.sql:104), lúc đó cancelled/us/them
-- đều NULL — bắn ở INSERT là báo lại điều tin đăng ký đã nói.
```

- [ ] **Step 2: Kiểm cấu trúc bằng grep**

```bash
cd "$(git rev-parse --show-toplevel)"
F=supabase/11_socchat_events.sql
echo "-- revoke socchat_post (BẮT BUỘC):"; grep -c 'revoke all on function public.socchat_post' $F
echo "-- 5 trigger:";                      grep -c '^create trigger t_socchat_' $F
echo "-- 5 drop trigger if exists:";       grep -c '^drop trigger if exists t_socchat_' $F
echo "-- không dùng <> trong WHEN:";       grep -n 'when (.*<>' $F || echo "   sạch"
echo "-- không có khoá thật:";             grep -nE 'eyJ|sb_secret_|sb_publishable_' $F || echo "   sạch"
echo "-- không có URL Socchat:";           grep -n 'webhook-socchat' $F || echo "   sạch"
echo "-- security definer (2 trợ giúp + 4 trigger = 6):"; grep -c 'security definer' $F
```

Mong đợi: `1`, `5`, `5`, `sạch`, `sạch`, `sạch`, `6`.

- [ ] **Step 3: Chạy thật trên Postgres nếu có Docker (CÓ ĐIỀU KIỆN)**

Bước này chứng minh ba thứ chỉ đọc không chắc được: cú pháp, `WHEN` có hợp lệ không, và `is distinct from` có bắn đúng với NULL không.

```bash
docker version >/dev/null 2>&1 || { echo "SKIPPED: Docker daemon chưa chạy"; exit 0; }
```

Nếu SKIPPED thì ghi vào báo cáo và dừng ở Step 2. Nếu chạy được:

```bash
S=/private/tmp/claude-1617214562/s/170166047931/scratchpad
cat > $S/stub.sql <<'SQL'
create schema if not exists auth;
create schema if not exists vault;
create schema if not exists net;
create table public.players (pid text primary key, name text);
create table public.events (
  date date primary key, us smallint, them smallint, note text,
  cancelled boolean, formation text,
  constraint events_score_both check ((us is null) = (them is null)));
create table public.registrations (
  date date not null references public.events(date) on delete cascade,
  pid text not null references public.players(pid) on delete cascade,
  status text not null check (status in ('yes','no')), t bigint not null,
  primary key (date, pid));
-- Giả lập phiên: đổi giá trị để mô phỏng cầu thủ / admin / SQL Editor
create table public.fake_session (uid uuid, role text, pid text, admin boolean);
insert into public.fake_session values ('00000000-0000-0000-0000-000000000001','authenticated','p1',false);
create function auth.uid() returns uuid language sql stable as $$ select uid from public.fake_session $$;
create function auth.role() returns text language sql stable as $$ select role from public.fake_session $$;
create function public.current_pid() returns text language sql stable as $$ select pid from public.fake_session $$;
create function public.is_admin() returns boolean language sql stable as $$ select admin from public.fake_session $$;
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('socchat_sr_key','KHOA-GIA');
-- net.http_post ghi vào bảng thay vì gọi mạng -> đếm được số tin
create table public.sent (body jsonb, at timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
                              headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language plpgsql as $$
  begin insert into public.sent(body) values (body); return 1; end $$;
create role anon; create role authenticated;
SQL

cat > $S/probe.sql <<'SQL'
\set ON_ERROR_STOP on
insert into public.players values ('p1','Nam'), ('p2','Tuấn');
insert into public.events(date) values (current_date + 7);
truncate public.sent;

-- 1. cầu thủ đăng ký -> 1 tin reg_yes
insert into public.registrations values (current_date + 7, 'p1', 'yes', 1);
-- 2. đổi status -> 1 tin reg_no
update public.registrations set status='no' where pid='p1';
-- 3. ghi lại CÙNG status -> KHÔNG tin nào (WHEN chặn)
update public.registrations set status='no' where pid='p1';
-- 4. huỷ trận lần đầu: NULL -> true. Đây là ca mà <> sẽ nuốt mất.
update public.events set cancelled = true where date = current_date + 7;
-- 5. mở lại
update public.events set cancelled = false where date = current_date + 7;
-- 6. nhập tỷ số
update public.events set us=3, them=2 where date = current_date + 7;
-- 7. SQL Editor (không JWT) -> KHÔNG tin nào
update public.fake_session set uid = null, role = '';
insert into public.registrations values (current_date + 7, 'p2', 'yes', 2);

select jsonb_pretty(jsonb_agg(body order by at)) as da_gui from public.sent;
select count(*) as so_tin from public.sent;
SQL

cp supabase/11_socchat_events.sql "$S/11.sql"
docker run --rm -v "$S":/w -e POSTGRES_PASSWORD=x --name sc-probe -d postgres:16 >/dev/null
sleep 8
docker exec -i sc-probe psql -U postgres -q -v ON_ERROR_STOP=1 -f /w/stub.sql
docker exec -i sc-probe psql -U postgres -q -v ON_ERROR_STOP=1 -f /w/11.sql
docker exec -i sc-probe psql -U postgres -f /w/probe.sql
docker rm -f sc-probe >/dev/null
```

**Mong đợi:** `so_tin = 5`, `da_gui` đúng thứ tự `reg_yes`, `reg_no`, `cancel`, `uncancel`, `score`. Bước 3 và bước 7 **không** sinh tin nào.

Đối chiếu khi sai:
- `so_tin = 6` → `WHEN` của `t_socchat_reg_upd` hỏng (bước 3 lọt), hoặc nhánh `auth.uid() IS NULL` hỏng (bước 7 lọt).
- thiếu tin `cancel` → `is distinct from` đã bị viết thành `<>`; `NULL <> true` ra NULL nên lần huỷ đầu tiên bị nuốt.
- bước 4 hoặc 6 ra **hai** tin → hai trigger trên `events` cùng bắn; kiểm lại mệnh đề `WHEN`.

Nếu `create trigger … when (old.status …)` trên INSERT bị gộp nhầm, `psql` sẽ dừng ngay ở Step này với lỗi `ERROR: ... OLD is not allowed in INSERT trigger`.

- [ ] **Step 4: Commit**

Không có gì để commit — `supabase/` bị gitignore. Ghi vào báo cáo: file đã tạo, kết quả Step 2 và Step 3.

---

### Task 2: Edge Function — kiểu dữ liệu và hàm dựng tin (thuần)

**Files:**
- Modify: `supabase/functions/socchat/index.ts`

**Interfaces:**
- Consumes: `Ctx`, `oneLine`, `fmtDate`, `hhmm`, `kickoff`, `parts`, `pad2`, `dowOf`, `WEEKDAYS`, `SCHED`, `REG` — tất cả đã có trong file.
- Produces: `EventKind`, `EVENT_KINDS`, `fmtShort(k)`, `eventContent(...)`. Task 3 gọi `eventContent`.

- [ ] **Step 1: Thêm kiểu, ngay dưới `type Kind` (`index.ts:36`)**

```ts
type EventKind = "reg_yes" | "reg_no" | "reg_del" | "cancel" | "uncancel" | "score";
const EVENT_KINDS: readonly EventKind[] = ["reg_yes", "reg_no", "reg_del", "cancel", "uncancel", "score"];
```

- [ ] **Step 2: Thêm `fmtShort`, cạnh `fmtDate` (`index.ts:81`)**

```ts
// "Thứ ba 29/12" — dạng ngắn cho tin sự kiện, vốn chỉ dài một dòng.
const fmtShort = (k: string) => { const [, m, d] = parts(k); return `${WEEKDAYS[dowOf(k)]} ${pad2(d)}/${pad2(m)}`; };
```

> **CẢNH BÁO — MÃ NHÁP, BẢN CHUẨN LÀ FILE TRÊN ĐĨA.** Bản chuẩn là `supabase/functions/socchat/index.ts` (`supabase/` nằm trong `.gitignore` nên git không giữ bản nào). Sau các đợt sửa, bản chuẩn khác bản nháp ban đầu ở: (1) `EventKind`/`EVENT_KINDS` có thêm `reg_del`; (2) `regLine` nhận `kind` thay cho boolean `yes`: `reg_yes` = `✅ … đăng ký`, `reg_no` = `❌ … báo nghỉ` (từ của app, **không** phải "huỷ đăng ký" — xem `js/views/event.js:150`), `reg_del` = `❌ HLV bỏ <tên> khỏi danh sách` (không `byAdmin`: `<tên> rời danh sách`).

- [ ] **Step 3: Thêm hàm dựng tin, giữa `boardOf` và khối chú thích của `postSocchat`**

Chèn theo mốc, đừng theo số dòng: ngay sau dấu `}` đóng của `boardOf`, và **trước** khối `/* ... */` mở đầu cho `postSocchat`.

```ts
/* ===== Tin sự kiện =====
   Trả về null = KHÔNG đăng gì (cầu thủ đã bị xoá, hoặc tỷ số vừa bị xoá).
   Tên cầu thủ BẮT BUỘC qua oneLine(): "\n" là ký tự cấu trúc duy nhất của tin
   Socchat, nên một cái tên chứa xuống dòng giả mạo được cả một dòng tin. */
function regLine(k: string, ctx: Ctx, pid: string, kind: "reg_yes" | "reg_no" | "reg_del", byAdmin: boolean): string | null {
  const name = ctx.names.get(pid);
  if (name === undefined) return null;            // cầu thủ đã bị xoá khỏi players
  const who = oneLine(name);
  const yes = kind === "reg_yes";
  // reg_no = "báo nghỉ" (từ của app), kể cả khi chưa từng đăng ký.
  // reg_del = HLV bỏ khỏi danh sách (chỉ HLV xoá được dòng đăng ký).
  const verb = yes ? "đăng ký" : "báo nghỉ";
  const actor = kind === "reg_del"
    ? (byAdmin ? `HLV bỏ ${who} khỏi danh sách` : `${who} rời danh sách`)
    : byAdmin ? `HLV ${verb} hộ ${who}` : `${who} ${verb}`;

  // Vị trí trong danh sách chờ, nếu suất đã đầy.
  const wl = ctx.waitlist.findIndex(r => r.pid === pid);
  const tail = yes && wl >= 0
    ? `vào DS chờ #${wl + 1}`
    : `${ctx.confirmed.length}/${REG.maxPlayers} đã chốt`;

  return `${yes ? "✅" : "❌"} ${actor} · ${fmtShort(k)} · ${tail}`;
}

function eventContent(
  kind: EventKind, k: string, ctx: Ctx,
  pid: string | null, byAdmin: boolean, us: number | null, them: number | null,
): string | null {
  if (kind === "reg_yes" || kind === "reg_no" || kind === "reg_del") {
    return pid === null ? null : regLine(k, ctx, pid, kind, byAdmin);
  }
  const when = `${fmtDate(k)} · ${hhmm(kickoff(k))} · ${SCHED.venue}`;
  if (kind === "cancel")   return `🚫 HUỶ TRẬN\n${when}`;
  if (kind === "uncancel") return `✅ TRẬN ĐẤU MỞ LẠI\n${when}`;

  // score. Dùng Thắng/Hoà/Thua thay vì in tên đội: in tên đội đòi thêm bản sao
  // của TEAM.short (js/config.js:2) vào file này.
  if (us === null || them === null) return null;
  const verb = us > them ? "Thắng" : us < them ? "Thua" : "Hoà";
  const prep = us === them ? "với" : "trước";
  return `⚽️ KẾT QUẢ · ${fmtDate(k)}\n${verb} ${us} - ${them} ${prep} ${SCHED.opponent}`;
}
```

- [ ] **Step 4: `deno check`**

```bash
cd "$(git rev-parse --show-toplevel)/supabase/functions/socchat" && deno check index.ts
```
Mong đợi: thoát 0, không chẩn đoán nào. `deno check` **không** báo biến thừa — đó là `deno lint`; đừng đi tìm cảnh báo không bao giờ xuất hiện.

- [ ] **Step 5: Dò hàm dựng tin trên chính file thật**

Chép file rồi nối đoạn dò vào bản chép — **không** khai báo lại phép tính, phải gọi đúng hàm trong file.

```bash
cd "$(git rev-parse --show-toplevel)"
S=/private/tmp/claude-1617214562/s/170166047931/scratchpad
cp supabase/functions/socchat/index.ts "$S/p.ts"
cat >> "$S/p.ts" <<'TS'
const K = "2026-12-29";                       // thứ ba, là ngày đá thật
const nm = new Map<string, string>([["p1", "Nam"], ["p2", "Tuấn"], ["p9", "Kẻ\nGiả Mạo"]]);
// wl phải truyền tường minh: để p1 trong DS chờ ở mọi ca thì ca "7/12 đã chốt"
// không bao giờ chạy tới nhánh sĩ số.
const mk = (n: number, wl: string[] = []): Ctx => ({
  names: nm, cancelled: false,
  confirmed: Array.from({ length: n }, (_, i) => ({ pid: `c${i}`, status: "yes", t: i })),
  waitlist: wl.map((pid, i) => ({ pid, status: "yes", t: 90 + i })),
});
const show = (s: string | null) => console.log(JSON.stringify(s));
show(eventContent("reg_yes",  K, mk(7),  "p1", false, null, null));
show(eventContent("reg_no",   K, mk(7),  "p1", false, null, null));
show(eventContent("reg_yes",  K, mk(12, ["w0", "p1"]), "p1", false, null, null)); // đầy -> DS chờ #2
show(eventContent("reg_no",   K, mk(7),  "p1", true,  null, null));   // HLV báo nghỉ hộ
show(eventContent("reg_del",  K, mk(7),  "p1", true,  null, null));   // HLV bỏ khỏi DS
show(eventContent("reg_yes",  K, mk(7),  "xx", false, null, null));   // pid lạ -> null
show(eventContent("reg_yes",  K, mk(7),  "p9", false, null, null));   // tên có \n
show(eventContent("cancel",   K, mk(7),  null, false, null, null));
show(eventContent("uncancel", K, mk(7),  null, false, null, null));
show(eventContent("score",    K, mk(7),  null, false, 3, 2));
show(eventContent("score",    K, mk(7),  null, false, 1, 3));
show(eventContent("score",    K, mk(7),  null, false, 2, 2));
show(eventContent("score",    K, mk(7),  null, false, null, null));   // xoá tỷ số -> null
Deno.exit(0);
TS
SUPABASE_URL=http://x SERVICE_ROLE_KEY=x SOCCHAT_WEBHOOK_URL=http://127.0.0.1:9 \
  deno run --allow-env --allow-net "$S/p.ts"
rm -f "$S/p.ts"
```

**Mong đợi, từng dòng:**

```
"✅ Nam đăng ký · Thứ ba 29/12 · 7/12 đã chốt"
"❌ Nam báo nghỉ · Thứ ba 29/12 · 7/12 đã chốt"
"✅ Nam đăng ký · Thứ ba 29/12 · vào DS chờ #2"
"❌ HLV báo nghỉ hộ Nam · Thứ ba 29/12 · 7/12 đã chốt"
"❌ HLV bỏ Nam khỏi danh sách · Thứ ba 29/12 · 7/12 đã chốt"
null
"✅ Kẻ Giả Mạo đăng ký · Thứ ba 29/12 · 7/12 đã chốt"
"🚫 HUỶ TRẬN\nThứ ba, 29/12/2026 · 18:00 · Sân bóng La Thành"
"✅ TRẬN ĐẤU MỞ LẠI\nThứ ba, 29/12/2026 · 18:00 · Sân bóng La Thành"
"⚽️ KẾT QUẢ · Thứ ba, 29/12/2026\nThắng 3 - 2 trước Android đáng ghét"
"⚽️ KẾT QUẢ · Thứ ba, 29/12/2026\nThua 1 - 3 trước Android đáng ghét"
"⚽️ KẾT QUẢ · Thứ ba, 29/12/2026\nHoà 2 - 2 với Android đáng ghét"
null
```

Dòng thứ 6 là bài kiểm bảo mật: `Kẻ\nGiả Mạo` phải thành `Kẻ Giả Mạo` **một dòng**. Nếu thấy `\n` còn trong chuỗi thì `oneLine()` đã bị bỏ sót và tin có thể bị giả mạo.

- [ ] **Step 6: Commit** — không có gì để commit (gitignore). Ghi kết quả vào báo cáo.

---

### Task 3: Edge Function — nhánh `op=event`

**Files:**
- Modify: `supabase/functions/socchat/index.ts`

**Interfaces:**
- Consumes: `eventContent`, `EVENT_KINDS` (Task 2); `ctxOf`, `postSocchat`, `json`, `isCron`, `HOOK_URL` (đã có).
- Produces: endpoint `op=event` nhận payload Task 1 gửi.

- [ ] **Step 1: Thêm hàm đọc số, cạnh `oneLine` (`index.ts:109`)**

```ts
// us/them đến từ payload của trigger. DB đã check 0..99 (01_schema.sql:24), nhưng
// không tin payload: NaN lọt vào tin nhắn thì tin nhắn sai, không ai biết vì sao.
const smallint = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99 ? v : null;
```

> **CẢNH BÁO — MÃ NHÁP, BẢN CHUẨN LÀ FILE TRÊN ĐĨA.** Bản chuẩn là `supabase/functions/socchat/index.ts` (`supabase/` nằm trong `.gitignore` nên git không giữ bản nào). Sau các đợt sửa, bản chuẩn khác bản nháp ban đầu ở: (1) handler trả `{ result }` hoặc `{ skipped: true }`, **không** phải `{ ok, result }`; (2) `body.byAdmin` phải ép kiểu `(body.byAdmin as unknown) === true` — `body` được khai báo `Record<string,string>` ở `index.ts:454`, viết thẳng `=== true` thì `deno check` báo **TS2367**; (3) `EVENT_KINDS` mà nhánh này đối chiếu nay gồm cả `reg_del`.

- [ ] **Step 2: Thêm nhánh `op=event`, NGAY TRƯỚC `if (body.op === "cron")` (`index.ts:450`)**

```ts
  /* Trigger database gọi vào đây (11_socchat_events.sql). Chỉ service_role:
     cầu thủ gọi được là giả mạo được tin trong kênh đội.
     KHÔNG đi qua claim()/deliver(): sổ socchat_sent khoá (date, kind) chỉ hợp với
     tin một-lần-một-tuần, còn sự kiện thì nhiều lần mỗi tuần. pg_net bắn-rồi-quên,
     mất tin thì mất luôn — đã thống nhất ở spec §7. */
  if (body.op === "event") {
    if (!isCron) return json({ error: "op=event chỉ dành cho trigger database" }, 403);
    if (!HOOK_URL) return json({ error: "Thiếu secret SOCCHAT_WEBHOOK_URL (xem supabase/README.md)" }, 500);

    const kind = String(body.kind ?? "") as EventKind;
    if (!EVENT_KINDS.includes(kind)) {
      return json({ error: `kind không hợp lệ: ${oneLine(body.kind)}` }, 400);
    }

    // BẮT BUỘC: ctxOf() nội suy k thẳng vào URL PostgREST (index.ts:192-194).
    // Thiếu dòng này là lỗ tiêm truy vấn qua payload.
    const k = String(body.date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) {
      return json({ error: `date không hợp lệ: ${oneLine(body.date)}` }, 400);
    }

    const ctx = await ctxOf(k);
    const content = eventContent(
      kind, k, ctx,
      body.pid === undefined || body.pid === null ? null : oneLine(body.pid),
      (body.byAdmin as unknown) === true, // body gõ Record<string,string>, JSON thật có boolean
      smallint(body.us), smallint(body.them),
    );
    if (content === null) return json({ skipped: true });
    return json({ result: await postSocchat(content) });
  }

```

- [ ] **Step 3: `deno check`**

```bash
cd "$(git rev-parse --show-toplevel)/supabase/functions/socchat" && deno check index.ts
```
Mong đợi: thoát 0.

- [ ] **Step 4: Kiểm phân quyền và kiểm đầu vào bằng grep**

```bash
cd "$(git rev-parse --show-toplevel)/supabase/functions/socchat"
echo "-- op=event chặn non-cron:"; grep -n 'op=event chỉ dành cho trigger' index.ts
echo "-- regex ngày:";             grep -n 'd{4}-' index.ts
echo "-- không claim/unclaim trong nhánh event:"
sed -n '/body.op === "event"/,/^  }$/p' index.ts | grep -n 'claim\|deliver' || echo "   sạch"
echo "-- không lọt HOOK_URL vào console:"; grep -n 'console\.[a-z]*(.*HOOK_URL' index.ts || echo "   sạch"
```

- [ ] **Step 5: Chạy thử nhánh op=event trên file thật, có máy chủ Socchat giả**

```bash
cd "$(git rev-parse --show-toplevel)"
S=/private/tmp/claude-1617214562/s/170166047931/scratchpad
cp supabase/functions/socchat/index.ts "$S/q.ts"
# Máy chủ giả đóng BA vai: GoTrue, PostgREST, và Socchat. Thiếu vai GoTrue thì
# bearer sai bị chặn ngay ở bước hỏi "token này là ai" (index.ts:392) và không
# bao giờ chạy tới nhánh 403 của op=event — tức là bài kiểm phân quyền vô nghĩa.
cat > "$S/fake.ts" <<'TS'
Deno.serve({ port: 8787 }, async (r) => {
  const u = new URL(r.url);
  if (u.pathname === "/auth/v1/user")     return Response.json({ id: "u1" });
  if (u.pathname === "/rest/v1/accounts") return Response.json([{ pid: "p1", role: "player" }]);
  if (u.pathname.startsWith("/rest/v1/")) return Response.json([]);
  console.log("SOCCHAT NHẬN:", (await r.json()).content);
  return Response.json({ success: true, data: { messageId: "1", status: "accepted" } });
});
TS
deno run --allow-net "$S/fake.ts" &
FAKE=$!; sleep 2
SUPABASE_URL=http://127.0.0.1:8787 SERVICE_ROLE_KEY=KEY \
SOCCHAT_WEBHOOK_URL=http://127.0.0.1:8787/hook?token=BIMAT \
  deno run --allow-env --allow-net "$S/q.ts" &
FN=$!; sleep 3

echo "— 1. người dùng thường (không phải cron) -> 403"
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8000 \
  -H 'Authorization: Bearer SAI' -H 'Content-Type: application/json' \
  -d '{"op":"event","kind":"cancel","date":"2026-12-29"}'
echo "— 2. kind bậy -> 400"
curl -s -X POST localhost:8000 -H 'Authorization: Bearer KEY' \
  -H 'Content-Type: application/json' -d '{"op":"event","kind":"xxx","date":"2026-12-29"}'; echo
echo "— 3. date bậy (thử tiêm) -> 400"
curl -s -X POST localhost:8000 -H 'Authorization: Bearer KEY' \
  -H 'Content-Type: application/json' \
  -d '{"op":"event","kind":"cancel","date":"2026-12-29&select=*"}'; echo
kill $FN $FAKE 2>/dev/null; rm -f "$S/q.ts" "$S/fake.ts"
```

**Mong đợi:** `403`; `{"error":"kind không hợp lệ: xxx"}`; `{"error":"date không hợp lệ: 2026-12-29&select=*"}`.

- Ca 1 chứng minh cầu thủ đã đăng nhập (role `player`) vẫn **không** gọi được `op=event`. Nếu ra `200` thì kênh đội giả mạo được tin.
- Ca 3 là bài kiểm tiêm truy vấn. Nếu ra `200` thì regex ngày đã bị bỏ sót và `ctxOf` đã nối chuỗi lạ vào URL PostgREST.
- Không ca nào được in `SOCCHAT NHẬN:` — cả ba đều phải bị chặn trước khi gửi tin.

Cổng mặc định của `Deno.serve` là 8000; máy bận cổng đó thì đổi và ghi lại trong báo cáo.

- [ ] **Step 6: Commit** — không có gì để commit (gitignore).

---

### Task 4: Runbook, CLAUDE.md, đồng bộ spec

**Files:**
- Modify: `supabase/README.md`
- Modify: `CLAUDE.md`
- Modify: `docs/superpowers/specs/2026-12-23-socchat-event-triggers-design.md` (chỉ nếu Task 1–3 phát sinh lệch)

- [ ] **Step 1: Thêm mục vào `supabase/README.md`, ngay sau mục Socchat hiện có (dòng ~307)**

```markdown
### Báo theo thay đổi dữ liệu (trigger)

Chạy **sau** `09_socchat.sql` và `10_socchat_cron.sql` — nó dùng lại secret Vault
`socchat_sr_key` do `10` tạo.

1. SQL Editor → dán toàn bộ `11_socchat_events.sql` → Run.
   Không có chỗ trống nào phải thay. Chạy lại nhiều lần được.
2. Kiểm 5 trigger đã vào:
   ```sql
   select tgname, tgrelid::regclass as bang, pg_get_triggerdef(oid) as dinh_nghia
     from pg_trigger where tgname like 't_socchat%' order by tgname;
   ```
   Phải thấy đúng 5 dòng: `t_socchat_cancel`, `t_socchat_reg_del`, `t_socchat_reg_ins`,
   `t_socchat_reg_upd`, `t_socchat_score`.
3. Kiểm `socchat_post` và `socchat_skip` KHÔNG ai gọi được qua RPC (nếu không, cầu thủ giả mạo được tin):
   ```sql
   select r as vai,
          has_function_privilege(r, 'public.socchat_post(jsonb)', 'execute') as post_goi_duoc,
          has_function_privilege(r, 'public.socchat_skip()',      'execute') as skip_goi_duoc
     from unnest(array['authenticated','anon','public']) as r;
   ```
   Cả ba hàng, cả hai cột phải trả **`false`**. Trả `true` là lỗ hổng — chạy lại câu `revoke` trong file.
4. Nghiệm thu bằng mắt, trong app:
   - Đăng ký một suất → kênh nhận `✅ … · n/12 đã chốt` trong vài giây.
   - Cầu thủ bấm Nghỉ → `❌ <tên> báo nghỉ` (kể cả khi trước đó chưa đăng ký).
   - HLV báo nghỉ hộ cầu thủ khác → tin phải ghi **HLV báo nghỉ hộ <tên>**.
   - HLV chọn "bỏ khỏi danh sách" → `❌ HLV bỏ <tên> khỏi danh sách`, sĩ số giảm 1.
   - Xoá hẳn một cầu thủ đang có đăng ký trận tương lai → kênh KHÔNG được nhận tin nào (chặn cascade).
   - Nhập tỷ số → `⚽️ KẾT QUẢ`. Sửa lại tỷ số → tin thứ hai (đúng thiết kế).
   - Huỷ trận → `🚫 HUỶ TRẬN`. Mở lại → `✅ TRẬN ĐẤU MỞ LẠI`.
   - Bấm Lưu ở form kết quả mà **không sửa gì** → **không** được có tin nào.
5. Không thấy tin thì đọc **body**, đừng chỉ nhìn mã:
   ```sql
   select status_code, left(content, 200) as noi_dung, created
     from net._http_response order by created desc limit 10;
   ```
   - `401` = khoá trong Vault không khớp khoá function đang dùng.
   - `403 op=event chỉ dành cho trigger database` = như trên.
   - `404` = chưa deploy function `socchat`.
   - Không có dòng nào = trigger không bắn, HOẶC **thất bại im lặng**: khối `exception` của
     `socchat_post` nuốt lỗi nên khi pg_net/Vault hỏng sẽ không có dòng nào trong
     `net._http_response`. Tìm chuỗi `socchat_post thất bại` trong Postgres Logs.
   - Trigger không bắn: kiểm `auth.uid()` có NULL không
     (SQL Editor thì im lặng là đúng thiết kế), và kiểm giá trị có đổi thật không.

**Tắt khẩn cấp** (kênh bị ngập, cần im ngay) — không cần xoá gì:
```sql
alter table public.registrations disable trigger t_socchat_reg_ins;
alter table public.registrations disable trigger t_socchat_reg_upd;
alter table public.registrations disable trigger t_socchat_reg_del;
alter table public.events        disable trigger t_socchat_cancel;
alter table public.events        disable trigger t_socchat_score;
```
Bật lại thì thay `disable` bằng `enable`.
```

- [ ] **Step 2: Thêm vào `CLAUDE.md`, cạnh gạch đầu dòng của `10_socchat_cron.sql`**

```markdown
- `supabase/11_socchat_events.sql` — 5 trigger báo Socchat khi dữ liệu đổi (đăng ký/báo nghỉ/bỏ khỏi danh sách,
  huỷ trận/mở lại, tỷ số) qua op `event` của Edge Function `socchat`. **Không** dùng
  "Database Webhooks" của Dashboard: payload của nó không mang `auth.uid()` nên không
  phân biệt được HLV làm hộ và không chặn được seed — xem spec §2. Hàm `socchat_post()`
  **bắt buộc** phải `revoke` khỏi `authenticated`: PostgREST phơi mọi function trong
  `public` thành RPC, thiếu revoke là cầu thủ giả mạo được tin trong kênh đội.
```

- [ ] **Step 3: Kiểm chéo lần cuối**

```bash
cd "$(git rev-parse --show-toplevel)"
echo "-- hằng số lịch vẫn khớp cả bốn bản sao:"
grep -h 'weekday: 2\|closeHoursBefore: 6\|maxPlayers: 12' js/config.js \
  supabase/functions/{telegram,zalo,socchat}/index.ts | sort | uniq -c
echo "-- không bản sao TEAM.short nào lọt vào socchat:"
grep -n 'iOS' supabase/functions/socchat/index.ts || echo "   sạch"
echo "-- không credential trong file theo dõi:"
grep -rnE 'eyJ|sb_secret_' docs/ js/ CLAUDE.md || echo "   sạch"
echo "-- deno check lần cuối:"
(cd supabase/functions/socchat && deno check index.ts && echo "   PASS")
```

- [ ] **Step 4: Commit tài liệu**

```bash
git add docs/superpowers/specs/2026-12-23-socchat-event-triggers-design.md
git commit -m "docs: đồng bộ spec trigger Socchat với bản cài đặt"
```
(Bỏ qua nếu spec không đổi. `supabase/README.md` và `CLAUDE.md` bị gitignore — không commit được.)

---

## Lệch so với spec

- Spec §3 mô tả thân hàm gộp Vault + `http_post` ngay trong `socchat_notify_reg()`. Kế hoạch tách thành `socchat_post(jsonb)` dùng chung cho cả bốn hàm trigger, để URL chỉ xuất hiện một lần. **Kéo theo một yêu cầu bảo mật mới spec chưa có:** phải `revoke` hàm đó khỏi `anon`/`authenticated`, vì PostgREST phơi nó thành RPC. Nếu Task 1 đổi hướng này thì phải cập nhật spec §3 và §6 ở Task 4.
- Spec §8 bước 9–10 (lưu không đổi gì, chạy lại seed) nay kiểm được **tự động** ở Task 1 Step 3 khi có Docker, không phải chờ nghiệm thu tay.
