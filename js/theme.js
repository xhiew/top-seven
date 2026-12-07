// Chủ đề sáng/tối. Nguồn sự thật duy nhất là <html data-theme> — script inline
// trong index.html đã đặt nó trước khi paint, module này chỉ đổi và lưu lựa chọn.
// Không gọi bus.render(): công tắc đổi hình hoàn toàn bằng CSS theo data-theme,
// mà render lại header sẽ tạo element mới và transition trượt không bao giờ chạy.
const KEY = "theme";

// "" = chưa từng chọn tay, tức là đang đi theo hệ thống
const saved = () => {
  try { const t = localStorage[KEY]; return t === "light" || t === "dark" ? t : ""; }
  catch { return ""; }
};

export const theme = () => document.documentElement.dataset.theme === "dark" ? "dark" : "light";

function apply(t) {
  const dark = t === "dark";
  document.documentElement.dataset.theme = t;
  // Lấy màu thanh trạng thái từ chính --bg đã đổi theo data-theme, không chép lại
  // giá trị sang đây: getPropertyValue ép tính lại style nên đọc được bản mới ngay.
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (bg) document.querySelector('meta[name="theme-color"]').content = bg;
  const sw = document.querySelector(".theme-sw");
  if (sw) {
    sw.setAttribute("aria-checked", dark);
    sw.title = dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
  }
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
});
