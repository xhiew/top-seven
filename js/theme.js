// Chủ đề sáng/tối. Nguồn sự thật duy nhất là <html data-theme> — script inline
// trong index.html đã đặt nó trước khi paint, module này chỉ đổi và lưu lựa chọn.
import { bus } from "./ui.js";

const KEY = "theme";
const BAR = { light: "#f3f4f7", dark: "#0b0d12" };   // phải khớp --bg trong css/app.css

// "" = chưa từng chọn tay, tức là đang đi theo hệ thống
const saved = () => {
  try { const t = localStorage[KEY]; return t === "light" || t === "dark" ? t : ""; }
  catch { return ""; }
};

export const theme = () => document.documentElement.dataset.theme === "dark" ? "dark" : "light";

function apply(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = BAR[t];
}

export function toggleTheme() {
  const t = theme() === "dark" ? "light" : "dark";
  apply(t);
  // Safari ở chế độ riêng tư chặn ghi: vẫn đổi được, chỉ không nhớ sang lần sau
  try { localStorage[KEY] = t; } catch { /* bỏ qua */ }
}

// Chưa chọn tay thì vẫn tự đổi theo hệ thống như trước khi có nút này
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", e => {
  if (saved()) return;
  apply(e.matches ? "dark" : "light");
  bus.render();   // icon trên header phải đổi theo
});
