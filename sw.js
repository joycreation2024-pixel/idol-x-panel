/* IDOL X PANEL service worker — fast repeat opens + auto-update.
   HTML: network-first (new code lands on next open), cache fallback offline.
   Versioned static assets (?v=...): cache-first (instant), version bump busts.
   Other static: stale-while-revalidate. Never caches Firebase/Auth/API/POST. */
const CACHE = "idolx-static-v2";
const SHELL = [
  "/admin",
  "/idol-x-panel/styles.css?v=54",
  "/idol-x-panel/admin.js?v=39",
  "/admin.webmanifest",
  "/icon.svg",
];
const STATIC_RE = /\.(?:css|js|png|jpe?g|svg|webp|gif|ico|webmanifest|woff2?|ttf)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})
  );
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
  if (url.origin !== self.location.origin) return;

  const isStatic = STATIC_RE.test(url.pathname);
  const isVersioned = isStatic && url.search.includes("v=");

  if (isVersioned) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  if (isStatic) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && (url.pathname === "/admin" || url.pathname === "/admin.html")) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/admin", copy)).catch(() => {});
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
