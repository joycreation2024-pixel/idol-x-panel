/* IDOL X PANEL service worker v13 — instant admin open + auto-update.
   Admin shell HTML: cache-first / stale-while-revalidate (tap -> instant
   splash from cache, fresh HTML fetched in background for next open).
   Versioned static assets (?v=...): cache-first, version bump busts.
   Other static: stale-while-revalidate. Public HTML: network-first.
   Never caches Firebase/Auth/API/POST or cross-origin responses. */
const CACHE = "idolx-static-v44";
const SHELL = [
  "/admin",
  "/idol-x-panel/styles.css?v=80",
  "/idol-x-panel/rewards.js?v=2",
  "/idol-x-panel/admin.js?v=47",
  "/idol-x-panel/putul-sprite.webp?v=2",
  "/idol-x-panel/putul.js?v=4",
  "/admin.webmanifest",
  "/site.webmanifest",
  "/icon-192.png?v=logo3",
  "/icon-512.png?v=logo3",
  "/icon-maskable-512.png?v=logo3",
  "/apple-touch-icon.png?v=logo3",
  "/icon.svg?v=logo3",
  "/idol-x-logo.jpg?v=logo3",
  "/favicon.ico?v=logo3",
];
const STATIC_RE = /\.(?:css|js|png|jpe?g|svg|webp|gif|ico|webmanifest|woff2?|ttf)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))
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

function putInCache(key, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isAdminShell = url.pathname === "/admin" || url.pathname === "/admin.html";
  if (isAdminShell) {
    // Instant open: serve cached shell (inline splash) immediately,
    // refresh it in the background so code changes land on next open.
    event.respondWith(
      caches.match("/admin").then((hit) => {
        const net = fetch(req)
          .then((res) => putInCache("/admin", res))
          .catch(() => hit);
        if (hit) {
          event.waitUntil(net.catch(() => {}));
          return hit;
        }
        return net;
      })
    );
    return;
  }

  const isStatic = STATIC_RE.test(url.pathname);
  const isVersioned = isStatic && url.search.includes("v=");

  if (isVersioned) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => putInCache(req, res)))
    );
    return;
  }

  if (isStatic) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => putInCache(req, res)).catch(() => hit);
        if (hit) {
          event.waitUntil(net.catch(() => {}));
          return hit;
        }
        return net;
      })
    );
    return;
  }

  // Public HTML and everything else: network-first, cache fallback offline.
  event.respondWith(
    fetch(req)
      .then((res) => res)
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        throw new Error("offline");
      })
  );
});
