# Chuẩn hoá tập lệnh Telegram + `/register`, `/unregister` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cầu thủ đăng ký / huỷ đăng ký buổi đá bằng lệnh `/register`, `/unregister` trong chat Telegram, và tập lệnh của bot đổi sang `/schedule`, `/register`, `/unregister`, `/unlink`.

**Architecture:** Chỉ sửa **một** file code: `supabase/functions/telegram/index.ts` (Edge Function chạy trên Deno ở Supabase). Thêm 3 hàm (`openFrom`, `writeReg`, `findOpen`) và 1 handler (`onRegister`), rút phần ghi của `onCallback` ra dùng chung, rồi đổi tên lệnh trong `onUpdate`. Không thêm bảng, không thêm quyền SQL, không đụng `js/` phía app.

**Tech Stack:** Deno (TypeScript), Telegram Bot API, PostgREST qua `service_role`. Spec: `docs/superpowers/specs/2026-12-23-telegram-commands-design.md`.

## Global Constraints

- **Repo không có test runner.** `CLAUDE.md`: "không build, không dependency, không test". Phép kiểm tự động duy nhất là `deno check`; phần còn lại kiểm bằng tay trong Telegram thật. **Không được dựng test framework mới** để thoả mãn TDD — đó là thêm dependency vào một repo zero-dependency.
- **Chạy `deno check` từ thư mục của function:** `cd supabase/functions/telegram && deno check index.ts`. Baseline hiện tại: **không lỗi**. Editor không bật Deno sẽ báo đỏ `Cannot find name 'Deno'` — đó là tiếng ồn của editor, không phải lỗi thật.
- **Sửa `index.ts` là phải deploy lại bằng tay**: Supabase Dashboard → Edge Functions → `telegram` → Via Editor → dán toàn bộ file → Deploy. Supabase **không** tự áp code mới. Mọi bước kiểm tay bên dưới đều phải deploy trước.
- **UI và comment code viết bằng tiếng Việt** — quy ước của repo, giữ nguyên.
- **Mọi chuỗi do người dùng nhập phải qua `esc()`** trước khi nối vào tin Telegram (`parse_mode: "HTML"`). Tên cầu thủ là chuỗi người dùng nhập.
- **Không log** `BOT_TOKEN`, token liên kết, hay body của update.
- Hằng số lịch (`SCHED`, `REG`) trong file này có **4 bản sao** (`js/config.js`, `functions/telegram`, `functions/zalo`, `functions/socchat`). Plan này **không** đổi hằng số nào, nên không phải đồng bộ 4 nơi.
- Commit message: một dòng ngắn, conventional commit. **Không** thêm dòng co-author / attribution.
- **`supabase/` nằm trong `.gitignore` và CHƯA BAO GIỜ được track** (`git log --all -- supabase/`
  rỗng; repo public `xhiew/top-seven`). Nên **không commit** file nào dưới `supabase/` — kể cả
  `git add -f`. Thay đổi của Task 1–4 chỉ sống trên đĩa rồi được dán lên Supabase Dashboard.
  Chỉ `docs/` là trackable. Hệ quả: **không có git range để review** — controller dựng diff từ
  snapshot trước/sau mỗi task trong `.superpowers/sdd/<plan>/snap/`.

## File Structure

| File | Trách nhiệm | Thay đổi |
|---|---|---|
| `supabase/functions/telegram/index.ts` | Toàn bộ bot: webhook, thẻ buổi đá, cron nhắc lịch | Sửa — Task 1, 2, 3 |
| `supabase/README.md` §12 | Hướng dẫn dựng bot | Sửa — Task 4 (thêm bảng lệnh + nội dung `/setcommands`) |
| `docs/superpowers/specs/2026-12-23-telegram-commands-design.md` | Spec | Chỉ đọc |

Không tách file mới: repo deploy bằng cách **dán một file** vào Dashboard editor, nên thư mục `_shared/` không dùng được (xem comment đầu `admin-users/index.ts`). File hiện 594 dòng, plan này thêm ~55 dòng — vẫn trong tầm giữ được trong đầu.

---

### Task 1: Hàm dùng chung `openFrom`, `writeReg` — rút ra từ `onCallback`

Thuần refactor: hành vi của nút inline **không đổi**. Làm riêng một task để nếu nút hỏng thì biết chắc là do bước này.

**Files:**
- Modify: `supabase/functions/telegram/index.ts` — thêm `openFrom` sau `regOpenAt` (~dòng 51), thêm `writeReg` trước `/* ===== Webhook ===== */` (~dòng 239), sửa `onCallback` (~dòng 302–327)
- Test: không có file test (xem Global Constraints)

**Interfaces:**
- Consumes: `parts`, `shiftKey`, `pad2`, `REG`, `srJson`, kiểu `Ctx` — đã có sẵn trong file
- Produces:
  - `const openFrom = (k: string) => string` — ngày mở đăng ký dạng `"dd/mm"`
  - `async function writeReg(k: string, pid: string, status: "yes" | "no", ctx: Ctx): Promise<boolean>` — `true` = có ghi, `false` = trạng thái đã đúng sẵn nên cố ý không ghi

- [ ] **Step 1: Thêm `openFrom` ngay sau `regOpenAt`**

Tìm dòng này trong `supabase/functions/telegram/index.ts`:

```ts
// 00:00 giờ VN của ngày cách buổi đá openDaysBefore ngày — khớp regOpenAt trong js/domain.js
const regOpenAt = (k: string) => vn(k, 0, 0, -REG.openDaysBefore);
```

Chèn **ngay sau** nó:

```ts
// Ngày mở đăng ký, dạng "dd/mm". Tính từ KHOÁ NGÀY, KHÔNG từ regOpenAt(k).getUTCDate():
// 00:00 giờ VN là 17:00 UTC NGÀY HÔM TRƯỚC, nên đọc ngày/tháng theo UTC in lệch 1 ngày.
const openFrom = (k: string) => {
  const [, om, od] = parts(shiftKey(k, -REG.openDaysBefore));
  return `${pad2(od)}/${pad2(om)}`;
};
```

- [ ] **Step 2: Thêm `writeReg` ngay trước phần Webhook**

Tìm dòng phân mục này:

```ts
/* ===== Webhook ===== */
```

Chèn **ngay trước** nó:

```ts
/* ===== Ghi đăng ký (service_role) =====
   Dùng chung cho nút inline và hai lệnh /register, /unregister. */
// true = có ghi. false = trạng thái đang có ĐÃ đúng nên CỐ Ý không ghi: ghi lại t sẽ đẩy
// người đã chốt xuống cuối hàng (app cũng chặn việc này).
async function writeReg(k: string, pid: string, status: "yes" | "no", ctx: Ctx) {
  if (ctx.regs.find(r => r.pid === pid)?.status === status) return false;
  // t PHẢI do function đặt: t_reg_guard có nhánh thoát cho service_role nên nó KHÔNG
  // điền hộ, mà domain.js sắp xếp danh sách chốt / chờ theo t. Để trống là mất thứ tự.
  // Không cần tạo dòng events trước: trigger t_ensure_event làm hộ.
  await srJson(`/rest/v1/registrations?on_conflict=date,pid`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ date: k, pid, status, t: Date.now() }]),
  });
  return true;
}
```

- [ ] **Step 3: Cho `onCallback` dùng `openFrom`**

Trong `onCallback`, thay **toàn bộ** khối này:

```ts
  if (now < regOpenAt(k)) {
    // Tính ngày mở từ KHOÁ NGÀY, không từ regOpenAt().getUTCDate(): 00:00 giờ VN là
    // 17:00 UTC NGÀY HÔM TRƯỚC, nên đọc ngày/tháng theo UTC sẽ in lệch 1 ngày.
    const [, om, od] = parts(shiftKey(k, -REG.openDaysBefore));
    return void await answer(`Chưa mở đăng ký. Mở từ ${pad2(od)}/${pad2(om)}.`);
  }
```

bằng một dòng:

```ts
  if (now < regOpenAt(k)) return void await answer(`Chưa mở đăng ký. Mở từ ${openFrom(k)}.`);
```

- [ ] **Step 4: Cho `onCallback` dùng `writeReg`**

Trong `onCallback`, thay **toàn bộ** khối này (chú ý thụt lề sai sẵn có của khối `srJson`, cứ xoá cả):

```ts
  // Bấm lại đúng trạng thái đang có thì KHÔNG ghi: ghi lại t sẽ đẩy người đã chốt xuống
  // cuối hàng (app cũng chặn việc này).
  const cur = ctx.regs.find(r => r.pid === link.pid)?.status;
  if (cur !== status) {
  // t PHẢI do function đặt: t_reg_guard có nhánh thoát cho service_role nên nó KHÔNG
  // điền hộ, mà domain.js sắp xếp danh sách chốt / chờ theo t. Để trống là mất thứ tự.
  // Không cần tạo dòng events trước: trigger t_ensure_event làm hộ.
  await srJson(`/rest/v1/registrations?on_conflict=date,pid`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ date: k, pid: link.pid, status, t: Date.now() }]),
  });
  }
```

bằng:

```ts
  // Bấm lại đúng trạng thái đang có thì KHÔNG ghi — xem writeReg.
  await writeReg(k, link.pid, status as "yes" | "no", ctx);
```

`status` ra từ `/^r:(\d{4}-\d{2}-\d{2}):(yes|no)$/` nên kiểu tĩnh của nó là `string`; regex đã bảo đảm giá trị, `as` chỉ nói lại điều đó cho TypeScript.

- [ ] **Step 5: Kiểm kiểu**

```bash
cd supabase/functions/telegram && deno check index.ts
```

Expected: không in ra gì (0 lỗi). Nếu báo `'parts' is declared but never used` hoặc tương tự thì **không** xoá hàm đó — `parts` vẫn dùng ở `fmtDate`, `dowOf`; lỗi kiểu đó nghĩa là Step 3/4 thay nhầm chỗ.

- [ ] **Step 6: Kiểm tay — nút inline không hồi quy**

Deploy (Dashboard → Edge Functions → `telegram` → Via Editor → dán cả file → Deploy), rồi:

1. Gõ `/lich` trong chat riêng với bot → nhận thẻ buổi tới có nút.
2. Bấm **✅ Đi** → hiện toast "Đã ghi: đi đá ⚽️", thẻ tự sửa thành `Bạn: chốt (#n/12)`.
3. Bấm **✅ Đi** lần nữa → thẻ **không đổi vị trí `#n`** (phép thử "không ghi đè `t`").
4. Bấm **❌ Không đi** → thẻ đổi thành `Bạn: không đi`.
5. Mở app → Lịch → buổi đó: trạng thái khớp với bước 4.

- [ ] **Step 7: KHÔNG commit**

`supabase/` bị gitignore (xem Global Constraints) — **đừng** `git add`, đừng `git add -f`.
Báo lại là đã sửa xong trên đĩa; controller tự chụp snapshot để review.

---

### Task 2: `findOpen` + lệnh `/register`, `/unregister`

**Files:**
- Modify: `supabase/functions/telegram/index.ts` — thêm `findOpen` và `onRegister` sau `writeReg`, nối 2 lệnh vào `onUpdate`
- Test: không có file test (xem Global Constraints)

**Interfaces:**
- Consumes: `writeReg`, `openFrom` (Task 1); `upcoming`, `ctxOf`, `deadline`, `regOpenAt`, `fmtDate`, `cardOf`, `linkOf`, `say`, kiểu `Ctx` — đã có sẵn
- Produces:
  - `async function findOpen(now?: Date): Promise<{ k: string; ctx: Ctx } | { err: string }>`
  - `async function onRegister(chatId: number, status: "yes" | "no"): Promise<void>`

- [ ] **Step 1: Thêm `findOpen` và `onRegister` ngay sau `writeReg`**

Chèn **ngay sau** hàm `writeReg` (vẫn ở trên `/* ===== Webhook ===== */`):

```ts
// Buổi gần nhất ĐANG mở đăng ký, cho /register và /unregister.
// Buổi đã huỷ hoặc đã quá giờ khoá thì bỏ qua, xét buổi kế. Nhưng buổi CHƯA tới giờ mở
// thì DỪNG ngay: regOpenAt(k) tăng đều theo k nên buổi sau chắc chắn cũng chưa mở —
// `continue` ở nhánh đó là báo nhầm "chưa có buổi nào" thay vì "mở từ dd/mm".
// Quét 3 buổi: openDaysBefore = 5 nên chỉ buổi gần nhất mới có thể đang mở, 2 buổi dư là
// để nhảy qua buổi bị huỷ / đã khoá.
async function findOpen(now = new Date()): Promise<{ k: string; ctx: Ctx } | { err: string }> {
  for (const k of upcoming(3, now)) {
    const ctx = await ctxOf(k);
    if (ctx.cancelled) continue;
    if (now >= deadline(k)) continue;
    if (now < regOpenAt(k)) {
      return { err: `Chưa mở đăng ký cho <b>${fmtDate(k)}</b>. Mở từ ${openFrom(k)}.` };
    }
    return { k, ctx };
  }
  return { err: "Chưa có buổi nào mở đăng ký." };
}

// /register (status "yes") và /unregister (status "no"). Trả lời bằng CHÍNH thẻ buổi đá
// của /schedule, kèm nút, để người ta thấy ngay mình chốt hay vào danh sách chờ và đổi ý
// được mà không phải gõ lệnh.
async function onRegister(chatId: number, status: "yes" | "no") {
  const link = await linkOf(chatId);
  if (!link) {
    return void await say(chatId, "Chưa kết nối tài khoản. Mở app → Tài khoản → <b>Kết nối Telegram</b>.");
  }
  const found = await findOpen();
  if ("err" in found) return void await say(chatId, found.err);

  const wrote = await writeReg(found.k, link.pid, status, found.ctx);
  const head = wrote
    ? (status === "yes" ? "✅ <b>Đã đăng ký</b>" : "❌ <b>Đã ghi: không đi</b>")
    : (status === "yes" ? "ℹ️ <b>Bạn đã đăng ký buổi này rồi</b>" : "ℹ️ <b>Bạn đã báo không đi rồi</b>");

  // Có ghi thì PHẢI đọc lại: thẻ phải hiện đúng vị trí #n/12 hoặc danh sách chờ SAU lần
  // ghi này. Không ghi thì ctx cũ vẫn đúng — đỡ 3 truy vấn.
  const after = wrote ? await ctxOf(found.k) : found.ctx;
  const { text, kb } = cardOf(found.k, link.pid, after);
  await say(chatId, `${head}\n\n${text}`, kb);
}
```

- [ ] **Step 2: Nối 2 lệnh vào `onUpdate`**

Trong `onUpdate`, tìm:

```ts
  if (cmd === "/lich") return await onLich(chatId);
```

Chèn **ngay sau** nó:

```ts
  if (cmd === "/register") return await onRegister(chatId, "yes");
  if (cmd === "/unregister") return await onRegister(chatId, "no");
```

Task 3 sẽ đổi tên `/lich` → `/schedule`; task này cố ý **chưa** đụng vào nó, để bước kiểm tay dưới đây so được lệnh mới với lệnh cũ đã chạy tốt.

- [ ] **Step 3: Kiểm kiểu**

```bash
cd supabase/functions/telegram && deno check index.ts
```

Expected: không in ra gì (0 lỗi).

- [ ] **Step 4: Kiểm tay — đường đi thuận**

Deploy, rồi trong chat riêng với bot. Trước khi bắt đầu, vào app đặt trạng thái của mình ở buổi gần nhất về **"không đi"** (hoặc bỏ khỏi danh sách) để bước 1 là một lần ghi thật.

1. `/register` → nhận `✅ Đã đăng ký` + thẻ, dòng `Bạn: chốt (#n/12)`.
2. Mở app → đúng tên mình trong danh sách chốt, đúng vị trí `#n`.
3. `/register` lần hai → `ℹ️ Bạn đã đăng ký buổi này rồi`, **`#n` giữ nguyên**.
4. `/unregister` → `❌ Đã ghi: không đi`, thẻ `Bạn: không đi`.
5. `/unregister` lần hai → `ℹ️ Bạn đã báo không đi rồi`.
6. Bấm nút **✅ Đi** ngay trên thẻ vừa nhận → vẫn ghi được (nút trên thẻ của lệnh cũng sống).

- [ ] **Step 5: Kiểm tay — ba nhánh không ghi được**

1. **Buổi bị huỷ:** app (tài khoản HLV Trưởng) → huỷ buổi gần nhất → `/register` → bot nhảy sang **buổi kế tiếp** và CHỈ có thể báo lỗi: dòng đầu `⚠️ Trận … đã bị huỷ.`, rồi `Chưa mở đăng ký cho <ngày buổi kế>. Mở từ dd/mm.`. Nếu bot trả **thẻ** của một buổi sau thì đó là **lỗi** (`findOpen` không bao giờ trả buổi nào khác ngoài buổi gần nhất). Khôi phục lại buổi vừa huỷ sau khi kiểm xong.
2. **Ngày "mở từ" có lệch 1 ngày không:** lấy ngày đá trong câu báo, đếm lùi tay đúng `REG.openDaysBefore = 5` ngày → phải khớp `dd/mm` bot in ra. Lệch 1 ngày = `openFrom` đã bị sửa sang đọc theo UTC.
3. **Đã quá giờ khoá:** trong `index.ts` tạm đổi `closeHoursBefore: 6` thành `closeHoursBefore: 200`, deploy, `/register` → bot phải **bỏ qua** buổi gần nhất và CHỈ báo lỗi: dòng đầu `⏰ Đã quá giờ khoá đăng ký cho ….`, rồi "Chưa mở đăng ký cho <buổi kế>" — trả thẻ của buổi sau là **lỗi**. Chạy bước này khi còn **hơn ~1,5 ngày** trước buổi gần nhất, nếu không buổi kế cũng quá hạn khoá đã bị đẩy lên và câu trả lời thành "Chưa có buổi nào mở đăng ký." thay vì câu mong đợi. **Đổi lại `6` và deploy lại ngay sau khi kiểm** — quên là khoá đăng ký sai trên bot thật.

- [ ] **Step 6: KHÔNG commit**

`supabase/` bị gitignore (xem Global Constraints) — **đừng** `git add`, đừng `git add -f`.

---

### Task 3: Đổi tên lệnh sang `/schedule`, `/unlink`

**Files:**
- Modify: `supabase/functions/telegram/index.ts` — `onUpdate` (~dòng 252–254), `onStart` (câu cuối), `onCallback` (câu "tin quá cũ"), đổi tên `onLich` → `onSchedule`
- Test: không có file test (xem Global Constraints)

**Interfaces:**
- Consumes: `onRegister` (Task 2), `onUnlink`, `onLich` — đã có sẵn
- Produces: `async function onSchedule(chatId: number): Promise<void>` (đổi tên từ `onLich`, thân hàm giữ nguyên)

- [ ] **Step 1: Đổi 3 dòng định tuyến lệnh + câu trả lời mặc định**

Trong `onUpdate`, thay khối này:

```ts
  if (cmd === "/lich") return await onLich(chatId);
  if (cmd === "/register") return await onRegister(chatId, "yes");
  if (cmd === "/unregister") return await onRegister(chatId, "no");
  if (cmd === "/huylienket") return await onUnlink(chatId);
  await say(chatId, "Mình hiểu <b>/lich</b> (xem buổi tới và đăng ký) và <b>/huylienket</b>.");
```

bằng:

```ts
  if (cmd === "/schedule") return await onSchedule(chatId);
  if (cmd === "/register") return await onRegister(chatId, "yes");
  if (cmd === "/unregister") return await onRegister(chatId, "no");
  if (cmd === "/unlink") return await onUnlink(chatId);
  await say(chatId,
    "Mình hiểu 4 lệnh:\n"
    + "<b>/schedule</b> — xem 3 buổi đá tới\n"
    + "<b>/register</b> — đăng ký đi đá\n"
    + "<b>/unregister</b> — huỷ đăng ký\n"
    + "<b>/unlink</b> — huỷ liên kết tài khoản");
```

- [ ] **Step 2: Đổi tên hàm `onLich` → `onSchedule`**

Tìm:

```ts
async function onLich(chatId: number) {
```

Đổi thành:

```ts
async function onSchedule(chatId: number) {
```

Thân hàm **giữ nguyên** — nó đã làm đúng việc "3 buổi tới". Chỉ có **một** chỗ gọi hàm này, đã sửa ở Step 1.

- [ ] **Step 3: Sửa 2 câu chữ còn nhắc tên lệnh cũ**

Trong `onStart`, tìm:

```ts
  await say(chatId, `Đã kết nối với <b>${esc(name)}</b> ✅\nTừ giờ mình nhắc lịch đá ở đây. Gõ /lich để xem buổi tới.`);
```

Đổi thành:

```ts
  await say(chatId, `Đã kết nối với <b>${esc(name)}</b> ✅\nTừ giờ mình nhắc lịch đá ở đây. Gõ /schedule để xem buổi tới, /register để đăng ký.`);
```

Trong `onCallback`, tìm:

```ts
  if (!chatId) return void await answer("Tin nhắn này đã quá cũ, mở lại bằng /lich.");
```

Đổi thành:

```ts
  if (!chatId) return void await answer("Tin nhắn này đã quá cũ, mở lại bằng /schedule.");
```

- [ ] **Step 4: Sửa 2 comment nhắc tên lệnh cũ**

Hai comment dưới đây thành sai sau khi đổi tên lệnh. Sửa luôn, vì chính thay đổi này làm
chúng sai (`CLAUDE.md` §3: dọn đúng phần mình làm bẩn).

Trên `cardOf`, tìm:

```ts
// Thuần, không gọi mạng: dùng cho cả tin nhắc, /lich, và sửa tin sau khi bấm nút.
```

Đổi thành:

```ts
// Thuần, không gọi mạng: dùng cho cả tin nhắc, /schedule, /register, và sửa tin sau khi bấm nút.
```

Trong `onUpdate`, tìm:

```ts
  // Lệnh trong group có dạng /lich@ios_ipay_fc_bot
```

Đổi thành:

```ts
  // Lệnh trong group có dạng /schedule@ios_ipay_fc_bot
```

- [ ] **Step 5: Không còn chỗ nào nhắc lệnh cũ**

```bash
grep -n "lich\|huylienket" supabase/functions/telegram/index.ts
```

Expected: **không có dòng nào**. (`grep` này cố ý không có dấu `/` đứng đầu để bắt cả tên hàm `onLich` lẫn chuỗi `/lich`.)

- [ ] **Step 6: Kiểm kiểu**

```bash
cd supabase/functions/telegram && deno check index.ts
```

Expected: không in ra gì (0 lỗi). Báo `Cannot find name 'onLich'` nghĩa là Step 2 sót một chỗ gọi.

- [ ] **Step 7: Kiểm tay — tập lệnh mới**

Deploy, rồi:

1. `/schedule` → 3 thẻ buổi tới, có nút (y như `/lich` trước đây).
2. `/lich` → câu trả lời mặc định liệt kê 4 lệnh.
3. `/register` → vẫn đăng ký được (không hồi quy Task 2).
4. `/unlink` → "Đã ngắt kết nối. Mình sẽ không nhắc lịch ở đây nữa."
5. Sau khi đã ngắt: `/register` và `/schedule` → câu hướng dẫn mở app, **không** lỗi.
6. Liên kết lại từ app (Tài khoản → Kết nối Telegram) → câu chào mới nhắc `/schedule` và `/register`.
7. Gọi tay `op=cron` một lượt (theo `bot-telegram/README.md`) → tin nhắc vẫn gửi và vẫn có nút.

- [ ] **Step 8: KHÔNG commit**

`supabase/` bị gitignore (xem Global Constraints) — **đừng** `git add`, đừng `git add -f`.

---

### Task 4: Menu BotFather + tài liệu

**Files:**
- Modify: `supabase/README.md` — §12 "Bot Telegram (tuỳ chọn)"
- Test: không có file test (xem Global Constraints)

**Interfaces:**
- Consumes: tập lệnh cuối cùng từ Task 3
- Produces: không có code

- [ ] **Step 1: Khai báo menu lệnh ở @BotFather**

Nhắn `@BotFather` → `/setcommands` → chọn bot `ios_ipay_fc_bot` → dán **đúng 4 dòng** này:

```
schedule - Xem 3 buổi đá tới
register - Đăng ký đi đá
unregister - Huỷ đăng ký
unlink - Huỷ liên kết tài khoản
```

**Không** khai báo `start`: nó chỉ dùng cho deep-link `?start=<token>` do app mở, gõ tay không có tác dụng gì.

- [ ] **Step 2: Kiểm tay — menu hiện đúng**

Trong chat riêng với bot, gõ `/` → hiện đúng 4 lệnh trên, **không** có `start`. Nếu menu chưa đổi: thoát hẳn Telegram rồi mở lại (client cache danh sách lệnh).

- [ ] **Step 3: Ghi tập lệnh vào `supabase/README.md`**

Trong `supabase/README.md`, tìm dòng này ở §12:

```markdown
Các bước chi tiết (tạo bot, secret, webhook, kiểm tra) ở `bot-telegram/README.md`.
```

Chèn **ngay trước** nó:

````markdown
Tập lệnh của bot (định nghĩa trong `onUpdate` của `functions/telegram/index.ts`):

| Lệnh | Việc |
|---|---|
| `/schedule` | 3 buổi tới, mỗi buổi một thẻ kèm nút Đi / Không đi |
| `/register` | Đăng ký buổi gần nhất đang mở đăng ký |
| `/unregister` | Ghi "không đi" cho buổi gần nhất đang mở đăng ký |
| `/unlink` | Ngắt liên kết |
| `/start <token>` | Liên kết — app mở sẵn deep-link, **không** khai báo trong menu |

Menu lệnh (danh sách hiện ra khi gõ `/`) khai báo **tay** ở `@BotFather` → `/setcommands`,
nên nó sống NGOÀI repo: **đổi tên lệnh trong `index.ts` là phải vào BotFather dán lại**,
không thì menu chỉ người ta gõ lệnh đã không còn. Nội dung dán vào:

```
schedule - Xem 3 buổi đá tới
register - Đăng ký đi đá
unregister - Huỷ đăng ký
unlink - Huỷ liên kết tài khoản
```
````

- [ ] **Step 4: KHÔNG commit**

`supabase/README.md` cũng bị gitignore — **đừng** `git add`, đừng `git add -f`.

---

## Việc KHÔNG làm trong plan này

Ghi ra để người triển khai không "tiện tay" sửa (`CLAUDE.md` §3 Surgical Changes):

- **Không** đụng `runCron`, `notifyCancel`, `deliver`, `claim`, bảng `telegram_sent`.
- **Không** đụng SQL: `05_telegram.sql` đã cấp đủ `select, insert, update` trên `registrations` cho `service_role`; `/unregister` ghi `status = 'no'` nên **không** cần `delete`.
- **Không** đụng `js/` — app không nhắc tên lệnh nào.
- **Không** đụng bot Zalo / Socchat.
- **Không** sửa các file trong `docs/superpowers/plans/` và `specs/` của tháng 12 — đó là hồ sơ lịch sử của lần làm trước.
- `supabase/README.md` §12 có một câu đã cũ từ trước plan này: *"Hằng số lịch có **2 bản phải khớp nhau**"* — thực tế giờ là **4** bản (`js/config.js` + 3 function). Đây là lỗi sẵn có, **không** sửa trong plan này; báo lại cho chủ repo quyết định.
