# Lệnh `/nextmatch` + đổi nhãn nút — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm lệnh `/nextmatch` in **một** thẻ cho buổi đá gần nhất kèm 2 nút, đổi nhãn nút thành `✅ Đăng ký` / `❌ Nghỉ` ở mọi nơi, và cho bot nhận lệnh viết hoa.

**Architecture:** Chỉ sửa `supabase/functions/telegram/index.ts` (Edge Function, Deno) cộng 2 file tài liệu. Thêm một handler `onNextMatch`, đổi 2 nhãn nút trong `cardOf` (nơi duy nhất dựng bàn phím, nên nhãn mới tự áp cho cron và mọi lệnh), đổi 3 chuỗi ăn theo, và `.toLowerCase()` trên tên lệnh. Không thêm bảng, không thêm quyền SQL, không đụng `js/`.

**Tech Stack:** Deno (TypeScript), Telegram Bot API, PostgREST qua `service_role`. Spec: `docs/superpowers/specs/2026-12-23-telegram-nextmatch-design.md`.

## Global Constraints

- **Repo không có test runner.** `CLAUDE.md`: "không build, không dependency, không test". Phép kiểm tự động duy nhất là `deno check`. **Không được dựng test framework / package.json / dependency** để thoả mãn TDD — đó là phá quy tắc zero-dependency của repo. Không task nào dưới đây có bước TDD, và không được tự bịa ra.
- **Chạy `deno check` từ thư mục của function:** `cd supabase/functions/telegram && deno check index.ts`. Baseline hiện tại: **exit 0**. Editor không bật Deno báo `Cannot find name 'Deno'` — tiếng ồn của editor, không phải lỗi thật.
- **`callback_data` TUYỆT ĐỐI không đổi**: phải giữ `r:${k}:yes` và `r:${k}:no`. Telegram giữ nút trong lịch sử chat vĩnh viễn và `onCallback` khớp bằng regex `/^r:(\d{4}-\d{2}-\d{2}):(yes|no)$/`. Đổi là mọi tin bot đã gửi từ trước có nút chết, không sửa ngược được.
- **Chỉ `.toLowerCase()` trên `cmd`, KHÔNG trên `text`.** `arg` của `/start` là token liên kết base64url — **phân biệt hoa thường**. Hạ chữ cả `text` là mọi link `?start=` hỏng và không ai liên kết được nữa.
- **UI và comment code viết bằng tiếng Việt** — quy ước của repo, giữ nguyên.
- Mọi chuỗi do người dùng nhập phải qua `esc()` trước khi nối vào tin (`parse_mode: "HTML"`). `cardOf` đã tự `esc()` tên cầu thủ.
- Giữ `<b>` cân bằng: thẻ lệch là Telegram từ chối cả tin với HTTP 400.
- Không log `BOT_TOKEN`, token liên kết, hay body của update.
- **`supabase/` và `bot-telegram/` đều nằm trong `.gitignore` và chưa bao giờ được track.** Nên **không commit** file nào dưới hai thư mục đó — kể cả `git add -f`. Thay đổi chỉ sống trên đĩa rồi được dán lên Supabase Dashboard. Chỉ `docs/` là trackable. Hệ quả: **không có git range để review** — controller dựng diff từ snapshot trước/sau mỗi task.
- Commit message (chỉ áp dụng cho `docs/`): một dòng ngắn, conventional commit. **Không** thêm dòng co-author / attribution.

## File Structure

| File | Trách nhiệm | Thay đổi |
|---|---|---|
| `supabase/functions/telegram/index.ts` | Toàn bộ bot | Sửa — Task 1, 2 |
| `supabase/README.md` §12 | Tóm tắt cách dựng bot + bảng lệnh | Sửa — Task 3 |
| `bot-telegram/README.md` | Hướng dẫn triển khai 7 bước + checklist | Sửa — Task 3 |

Không tách file mới: repo deploy bằng cách **dán một file** vào Dashboard editor nên thư mục `_shared/` không dùng được. File hiện ~650 dòng, plan này thêm ~20 dòng.

---

### Task 1: Nhãn nút `✅ Đăng ký` / `❌ Nghỉ` và 3 chuỗi ăn theo

Làm riêng một task vì nó đụng vào đường đi của **mọi** tin nhắn bot gửi (cron, `/schedule`, `/register`, tin huỷ trận). Hỏng ở đây thì phải biết ngay là do bước này.

**Files:**
- Modify: `supabase/functions/telegram/index.ts` — `cardOf` (~dòng 235-240), `onRegister` (~dòng 311-316), `onCallback` (~dòng 403)

**Interfaces:**
- Consumes: `cardOf`, `onRegister`, `onCallback` — đã có sẵn
- Produces: không có API mới; chỉ đổi chuỗi hiển thị

- [ ] **Step 1: Đổi 2 nhãn nút trong `cardOf`**

Tìm:

```ts
  const kb = regOpenNow(k, ctx)
    ? { inline_keyboard: [[
        { text: "✅ Đi", callback_data: `r:${k}:yes` },
        { text: "❌ Không đi", callback_data: `r:${k}:no` },
      ]] }
    : undefined;
```

Đổi thành:

```ts
  // ĐỔI NHÃN THÌ ĐƯỢC, ĐỔI callback_data THÌ KHÔNG: Telegram giữ nút trong lịch sử chat
  // vĩnh viễn, và onCallback khớp bằng regex /^r:(\d{4}-\d{2}-\d{2}):(yes|no)$/. Đổi
  // callback_data là mọi tin bot đã gửi từ trước có nút chết, không sửa ngược được.
  const kb = regOpenNow(k, ctx)
    ? { inline_keyboard: [[
        { text: "✅ Đăng ký", callback_data: `r:${k}:yes` },
        { text: "❌ Nghỉ", callback_data: `r:${k}:no` },
      ]] }
    : undefined;
```

- [ ] **Step 2: Đổi toast nhánh "no" trong `onCallback`**

Tìm:

```ts
  await answer(status === "yes" ? "Đã ghi: đi đá ⚽️" : "Đã ghi: không đi", false);
```

Đổi thành:

```ts
  await answer(status === "yes" ? "Đã ghi: đi đá ⚽️" : "Đã ghi: nghỉ", false);
```

Nhánh `"yes"` giữ nguyên — nó đã khớp với nhãn "Đăng ký".

- [ ] **Step 3: Đổi 2 header nhánh "no" trong `onRegister`**

Tìm:

```ts
  const head = status === "no"
    ? (wrote ? "❌ <b>Đã ghi: không đi</b>" : "ℹ️ <b>Bạn đã báo không đi rồi</b>")
```

Đổi thành:

```ts
  const head = status === "no"
    ? (wrote ? "❌ <b>Đã ghi: nghỉ</b>" : "ℹ️ <b>Bạn đã báo nghỉ rồi</b>")
```

Ba dòng còn lại của biểu thức (`waiting ? ... : ...`) **giữ nguyên**, không đụng vào.

- [ ] **Step 4: Dòng trạng thái trong thân thẻ KHÔNG đổi**

Kiểm chứng, không sửa gì. Chạy:

```bash
grep -n 'Bạn: <b>' supabase/functions/telegram/index.ts
```

Expected: 4 dòng, vẫn là `chốt`, `danh sách chờ`, `không đi`, `chưa trả lời`. Đó là **trạng thái**, không phải nhãn nút, và phải khớp với chữ app đang hiện. Nếu bạn đã lỡ đổi chúng, hoàn lại.

- [ ] **Step 5: `callback_data` còn nguyên**

```bash
grep -n 'callback_data:' supabase/functions/telegram/index.ts
```

Expected: đúng 2 dòng, `` callback_data: `r:${k}:yes` `` và `` callback_data: `r:${k}:no` ``. Khác đi là hỏng nặng — xem Global Constraints.

Chú ý dấu hai chấm trong `'callback_data:'`. Bỏ nó đi thì grep ra **4** dòng, vì comment ở Step 1 nhắc chữ `callback_data` hai lần — đếm 4 ở đó là bình thường, không phải lỗi.

- [ ] **Step 6: Kiểm kiểu**

```bash
cd supabase/functions/telegram && deno check index.ts
```

Expected: exit code 0.

- [ ] **Step 7: KHÔNG commit**

`supabase/` bị gitignore (xem Global Constraints) — **đừng** `git add`, đừng `git add -f`.

- [ ] **Step 8: Kiểm tay**

Deploy (Dashboard → Edge Functions → `telegram` → Via Editor → dán cả file → Deploy), rồi:

1. `/schedule` → 3 thẻ, nút ghi `✅ Đăng ký` / `❌ Nghỉ`.
2. Bấm `❌ Nghỉ` → toast `Đã ghi: nghỉ`; thẻ sửa thành `Bạn: không đi` (dòng này **không** đổi chữ).
3. `/unregister` → header `❌ Đã ghi: nghỉ`. Gõ lần hai liền → `ℹ️ Bạn đã báo nghỉ rồi`.
4. **Cuộn lên một tin nhắn CŨ** bot gửi trước lần deploy này (nút còn ghi `❌ Không đi`) → bấm nút đó → **vẫn ghi được**. Đây là phép thử `callback_data`; hỏng bước này là phải hoàn tác ngay.
5. Gọi tay `op=cron` một lượt (cách gọi ở `bot-telegram/README.md` Bước 6) → tin nhắc vẫn gửi, và nút trong tin nhắc cũng mang nhãn mới. Phép thử "`cardOf` là nơi duy nhất dựng bàn phím".

---

### Task 2: Lệnh `/nextmatch` + nhận lệnh viết hoa

**Files:**
- Modify: `supabase/functions/telegram/index.ts` — thêm `onNextMatch` ngay sau `onSchedule`; sửa `onUpdate` (dòng `const cmd`, định tuyến, câu liệt kê lệnh)

**Interfaces:**
- Consumes: `linkOf`, `say`, `upcoming`, `ctxOf`, `fmtDate`, `cardOf`, `onSchedule` — đã có sẵn
- Produces: `async function onNextMatch(chatId: number): Promise<void>`

- [ ] **Step 1: Thêm `onNextMatch` ngay sau `onSchedule`**

Tìm cuối hàm `onSchedule` — dòng cuối của nó là:

```ts
  if (!shown) await say(chatId, "Chưa có buổi nào trong lịch.");
}
```

Chèn **ngay sau** dấu `}` đó:

```ts

// /nextmatch — MỘT thẻ cho buổi gần nhất. CỐ Ý không dùng findOpen: hàm đó nhảy qua buổi đã
// quá giờ khoá để tìm buổi GHI ĐƯỢC, còn đây là lệnh XEM — chiều ngày đá vẫn phải nói về
// buổi hôm đó chứ không phải buổi tuần sau.
async function onNextMatch(chatId: number) {
  const link = await linkOf(chatId);
  if (!link) {
    return void await say(chatId, "Chưa kết nối tài khoản. Mở app → Tài khoản → <b>Kết nối Telegram</b>.");
  }
  const k = upcoming(1)[0];
  const ctx = await ctxOf(k);
  // Buổi gần nhất bị huỷ thì DỪNG, không nhảy sang buổi sau: người đọc sẽ tưởng buổi sau là
  // buổi tuần này. Muốn nhìn xa hơn thì /schedule.
  if (ctx.cancelled) {
    return void await say(chatId,
      `⚠️ <b>Trận gần nhất (${fmtDate(k)}) đã bị huỷ.</b>\nLiên hệ HLV Trưởng để biết thêm.`);
  }
  // Không tự bỏ nút: cardOf đã bỏ bộ nút khi chưa mở / đã khoá đăng ký. Một nguồn sự thật.
  const { text, kb } = cardOf(k, link.pid, ctx);
  await say(chatId, text, kb);
}
```

- [ ] **Step 2: Hạ chữ thường tên lệnh — CHỈ `cmd`, không phải `text`**

Tìm:

```ts
  // Lệnh trong group có dạng /schedule@ios_ipay_fc_bot
  const cmd = text.split(/\s+/)[0].split("@")[0];
```

Đổi thành:

```ts
  // Lệnh trong group có dạng /schedule@ios_ipay_fc_bot.
  // toLowerCase CHỈ áp cho cmd, TUYỆT ĐỐI không cho cả `text`: arg của /start là token liên
  // kết base64url, phân biệt hoa thường — hạ chữ nó là mọi link ?start= hỏng vĩnh viễn.
  const cmd = text.split(/\s+/)[0].split("@")[0].toLowerCase();
```

Dòng `const arg = ...` ngay bên dưới **giữ nguyên** — nó cắt từ `text` gốc nên token không bị đụng.

- [ ] **Step 3: Định tuyến `/nextmatch` và đổi câu liệt kê thành 5 lệnh**

Tìm:

```ts
  if (cmd === "/schedule") return await onSchedule(chatId);
```

Chèn **ngay trước** nó:

```ts
  if (cmd === "/nextmatch") return await onNextMatch(chatId);
```

Rồi tìm câu liệt kê lệnh:

```ts
  await say(chatId,
    "Mình hiểu 4 lệnh:\n"
    + "<b>/schedule</b> — xem 3 buổi đá tới\n"
    + "<b>/register</b> — đăng ký đi đá\n"
    + "<b>/unregister</b> — huỷ đăng ký\n"
    + "<b>/unlink</b> — huỷ liên kết tài khoản");
```

Đổi thành:

```ts
  await say(chatId,
    "Mình hiểu 5 lệnh:\n"
    + "<b>/nextmatch</b> — trận sắp tới\n"
    + "<b>/schedule</b> — xem 3 buổi đá tới\n"
    + "<b>/register</b> — đăng ký đi đá\n"
    + "<b>/unregister</b> — huỷ đăng ký\n"
    + "<b>/unlink</b> — huỷ liên kết tài khoản");
```

- [ ] **Step 4: Token của `/start` không bị hạ chữ**

```bash
grep -n 'const arg = \|toLowerCase' supabase/functions/telegram/index.ts
```

Expected: **hai** `toLowerCase` trong cả file —

- một trên dòng `const cmd = ...` (của task này),
- một **có sẵn từ trước** ở `const bearer = auth.toLowerCase()...` trong `Deno.serve` (xử lý header `Authorization`, không liên quan).

Dòng `const arg = text.slice(...)` phải **không** có `toLowerCase`. Thấy `text.toLowerCase()` ở bất kỳ đâu là hỏng — xem Global Constraints.

- [ ] **Step 5: Kiểm kiểu**

```bash
cd supabase/functions/telegram && deno check index.ts
```

Expected: exit code 0.

- [ ] **Step 6: KHÔNG commit**

`supabase/` bị gitignore — **đừng** `git add`, đừng `git add -f`.

- [ ] **Step 7: Kiểm tay**

Deploy, rồi:

1. `/nextmatch` → **một** thẻ, đúng buổi gần nhất, nút `✅ Đăng ký` / `❌ Nghỉ`.
2. `/nextMatch` (chữ M hoa) → chạy y hệt bước 1. Đây là phép thử Step 2.
3. **Liên kết lại tài khoản từ app** (Tài khoản → Kết nối Telegram) → vẫn kết nối được. Đây là phép thử token `/start` không bị hạ chữ; hỏng bước này thì không ai liên kết được nữa.
4. Gõ một lệnh không có thật, ví dụ `/abc` → bot liệt kê **5** lệnh.
5. HLV huỷ buổi gần nhất → `/nextmatch` → câu `⚠️ Trận gần nhất (<ngày>) đã bị huỷ. Liên hệ HLV Trưởng…`, **không** nút, và **không** hiện buổi sau. Khôi phục lại buổi sau khi kiểm.
6. Chiều ngày đá sau 12:00 → `/nextmatch` vẫn hiện thẻ **buổi hôm đó** (không nút), không nói về buổi tuần sau. Phép thử "không dùng `findOpen`".
7. `/unlink` rồi `/nextmatch` → câu hướng dẫn mở app, không lỗi. Liên kết lại sau khi kiểm.

---

### Task 3: Menu BotFather + 2 file tài liệu

**Files:**
- Modify: `supabase/README.md` §12 — bảng lệnh + khối `/setcommands`
- Modify: `bot-telegram/README.md` — khối `/setcommands` ở Bước 1, và checklist cuối

**Interfaces:**
- Consumes: tập lệnh cuối cùng từ Task 2
- Produces: không có code

- [ ] **Step 1: Khai báo menu ở @BotFather**

Nhắn `@BotFather` → `/setcommands` → chọn `ios_ipay_fc_bot` → dán **đúng 5 dòng**:

```
nextmatch - Trận sắp tới
schedule - Xem 3 buổi đá tới
register - Đăng ký đi đá
unregister - Huỷ đăng ký
unlink - Huỷ liên kết tài khoản
```

**Không** khai báo `start`: nó chỉ dùng cho deep-link `?start=<token>` do app mở.

- [ ] **Step 2: Kiểm tay — menu hiện đúng**

Gõ `/` trong chat riêng với bot → hiện đúng **5** lệnh, `nextmatch` đứng đầu, **không** có `start`. Chưa đổi thì thoát hẳn Telegram rồi mở lại (client cache danh sách lệnh).

- [ ] **Step 3: Cập nhật `supabase/README.md`**

Trong bảng lệnh ở §12, tìm dòng:

```markdown
| `/schedule` | 3 buổi tới, mỗi buổi một thẻ kèm nút Đi / Không đi |
```

Đổi thành **hai** dòng (thêm `/nextmatch` lên trên, và sửa tên nút trong mô tả):

```markdown
| `/nextmatch` | Một thẻ cho buổi gần nhất, kèm nút Đăng ký / Nghỉ |
| `/schedule` | 3 buổi tới, mỗi buổi một thẻ kèm nút Đăng ký / Nghỉ |
```

Rồi trong khối `/setcommands` của file đó, tìm:

```
schedule - Xem 3 buổi đá tới
```

Chèn **ngay trước** nó:

```
nextmatch - Trận sắp tới
```

- [ ] **Step 4: Cập nhật `bot-telegram/README.md`**

Trong khối `/setcommands` ở Bước 1, tìm:

```
schedule - Xem 3 buổi đá tới
```

Chèn **ngay trước** nó:

```
nextmatch - Trận sắp tới
```

Rồi trong "Checklist kiểm tra cuối", tìm:

```markdown
- [ ] `/schedule` → 3 buổi tới, có nút
```

Chèn **ngay trước** nó:

```markdown
- [ ] `/nextmatch` → MỘT thẻ, buổi gần nhất, nút `✅ Đăng ký` / `❌ Nghỉ`
- [ ] `/nextMatch` (chữ M hoa) → chạy y hệt
- [ ] HLV huỷ buổi gần nhất → `/nextmatch` báo đã huỷ + liên hệ HLV, KHÔNG hiện buổi sau
- [ ] Bấm nút trên một tin CŨ (nhãn `❌ Không đi`) → vẫn ghi được (`callback_data` không đổi)
```

- [ ] **Step 5: KHÔNG commit**

Cả `supabase/README.md` lẫn `bot-telegram/README.md` đều bị gitignore — **đừng** `git add`, đừng `git add -f`. Sau bước này `git status --porcelain` phải vẫn rỗng.

---

## Việc KHÔNG làm trong plan này

Ghi ra để người triển khai không "tiện tay" sửa (`CLAUDE.md` §3 Surgical Changes):

- **Không** đổi `callback_data` — xem Global Constraints.
- **Không** đổi dòng trạng thái `Bạn: chốt / danh sách chờ / không đi / chưa trả lời` trong thân thẻ; nó phải khớp với chữ app đang hiện.
- **Không** đổi các chuỗi nhánh "yes" (`Đã ghi: đi đá ⚽️`, `✅ Đã đăng ký`, `ℹ️ Bạn đã đăng ký buổi này rồi`, `⏳ Đã ghi tên — bạn đang ở danh sách chờ`).
- **Không** đụng `findOpen`, `writeReg`, `runCron`, `notifyCancel`, `onSchedule` — chúng dùng lại `cardOf` nên tự có nhãn mới.
- **Không** đụng SQL, `js/`, bot Zalo / Socchat.
- **Không** sửa các spec/plan cũ trong `docs/superpowers/` — hồ sơ lịch sử.
