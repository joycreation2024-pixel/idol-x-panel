/* IDOL X PANEL service worker — network-first so code updates appear
   automatically on next open. Cache is only an offline fallback for
   static assets. Never caches Firebase/Auth/API responses or POSTs. */
const CACHE = "idolx-static-v1";
const STATIC_RE = /\.(?:css|js|png|jpe?g|svg|webp|gif|ico|webmanifest|woff2?|ttf)$/i;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase/Auth/ads: untouched

  const isStatic = STATIC_RE.test(url.pathname);
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (isStatic && res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        throw new Error("offline");
      })
  );
});
