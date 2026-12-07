// Cho phép "Thêm vào màn hình chính". Luôn hỏi server bản mới nhất (bỏ qua cache HTTP), mất mạng thì dùng bản đã lưu.
const C = "ios-team-v4";   // v4: xoá cache cũ để ép tải client mới (đường dẫn avatar theo auth.uid())
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" })
    .then(r => { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
