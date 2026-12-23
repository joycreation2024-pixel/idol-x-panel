// Public-data edge layer (22 Dec 2026, Cloudflare migration phase 1).
// Goal: visitors stop reading Firestore directly (free quota: 50k reads/day).
// Order of sources, safest first:
//   1. Cloudflare D1 (env.DB) once bound + synced  -> ~5M row reads/day free
//   2. Cloudflare KV (env.PUBLIC_CACHE) snapshot if bound
//   3. Firestore REST, edge-cached 10 min (shared by ALL visitors, so
//      Firestore sees a handful of reads instead of one set per visitor)
// Nothing is deleted from Firestore; it stays the source of truth until the
// owner decides otherwise. The browser client also keeps its direct
// Firestore fallback if this endpoint is unavailable.
const FS = "https://firestore.googleapis.com/v1/projects/idol-x-panel/databases/(default)/documents";
export const ADMIN_EMAIL = "joy.creation2024@gmail.com";
export const FIREBASE_PROJECT = "idol-x-panel";

function fieldValue(v) {
  if (!v || typeof v !== "object") return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) {
    const ms = Date.parse(v.timestampValue);
    return Number.isFinite(ms) ? { seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6 } : v.timestampValue;
  }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fieldValue);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fieldValue(x)]));
  return undefined;
}
function docToObj(doc) {
  const o = { id: String(doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields || {})) o[k] = fieldValue(v);
  return o;
}
const timeMs = (t) => (t && typeof t.seconds === "number" ? t.seconds * 1000 : Date.parse(t || "") || 0);
const byNewest = (a, b) => timeMs(b.createdAt) - timeMs(a.createdAt);

async function fsList(collection, pageSize, token, pageToken = "") {
  const url = `${FS}/${collection}?pageSize=${Math.min(pageSize, 1000)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
  const init = token
    ? { headers: { authorization: `Bearer ${token}` } }
    : { cf: { cacheTtl: 600, cacheTtlByStatus: { "200-299": 600, "404": 60, "500-599": 30 }, cacheEverything: true } };
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`firestore ${collection} ${r.status}`);
  const d = await r.json();
  const docs = (d.documents || []).map(docToObj);
  if (d.nextPageToken && docs.length < pageSize) {
    return docs.concat(await fsList(collection, pageSize - docs.length, token, d.nextPageToken));
  }
  return docs;
}
async function fsDoc(path, token) {
  const init = token
    ? { headers: { authorization: `Bearer ${token}` } }
    : { cf: { cacheTtl: 600, cacheEverything: true } };
  const r = await fetch(`${FS}/${path}`, init);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`firestore ${path} ${r.status}`);
  return docToObj(await r.json());
}

// One payload with everything the public pages need, in the exact shapes
// user.js already consumes from Firestore (timestamps as {seconds}).
export async function fetchFromFirestore(token) {
  const [panels, advertisements, sponsors, notifications, downloadEvents, panelReviews, downloadSponsor, maintenance] =
    await Promise.all([
      fsList("panels", 2000, token),
      fsList("advertisements", 100, token).catch(() => []),
      fsList("sponsors", 100, token).catch(() => []),
      fsList("notifications", 50, token).catch(() => []),
      fsList("downloadEvents", 500, token).catch(() => []),
      fsList("panelReviews", 500, token).catch(() => []),
      fsDoc("siteSettings/downloadSponsor", token).catch(() => null),
      fsDoc("siteSettings/maintenance", token).catch(() => null),
    ]);
  // Private items never leave the server in public payloads (22 Dec 2026);
  // unlisted stay so direct links work, client hides them from lists/search.
  const visiblePanels=panels.filter(p=>String(p.visibility||"public").toLowerCase()!=="private");
  visiblePanels.sort(byNewest);
  notifications.sort(byNewest);
  downloadEvents.sort(byNewest);
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: "firestore",
    panels: visiblePanels,
    advertisements,
    sponsors,
    notifications: notifications.filter((n) => n.status === "active").slice(0, 20),
    downloadEvents: downloadEvents.slice(0, 500),
    panelReviews: panelReviews.filter((r) => r.status === "approved").slice(0, 500),
    siteSettings: { downloadSponsor, maintenance },
  };
}

// D1 hard limit: a single row/string maxes at ~2MB. The full catalogue
// (33 items, cover/logo as data: URLs up to ~650k chars each) is many MB,
// so storing the whole payload in ONE public_meta row always failed
// (23 Dec 2026: admin auto-seed silently 502'd, share previews stayed on
// the generic logo). Storage is now split: public_meta holds the payload
// WITHOUT panels; each panel/app is its own public_items row, slimmed to
// fit the row limit. readFromD1 reassembles the exact payload shape.
const D1_ROW_LIMIT = 1_900_000;

export function slimItemForD1(panel) {
  const p = { ...panel };
  delete p.downloadPassword;
  delete p.password;
  const fits = () => JSON.stringify(p).length <= D1_ROW_LIMIT;
  if (fits()) return p;
  if (Array.isArray(p.screenshots)) { p.screenshots = p.screenshots.slice(0, 2); if (fits()) return p; }
  delete p.screenshots; if (fits()) return p;
  if (typeof p.logoUrl === "string" && p.logoUrl.startsWith("data:")) { p.logoUrl = ""; if (fits()) return p; }
  if (typeof p.coverUrl === "string" && p.coverUrl.startsWith("data:")) { p.coverUrl = ""; if (fits()) return p; }
  for (const k of Object.keys(p)) {
    if (typeof p[k] === "string" && p[k].length > 200_000) p[k] = "";
  }
  return p;
}

export function slimMetaForD1(payload) {
  const meta = { ...payload, panels: [], panelCount: (payload.panels || []).length };
  const fits = () => JSON.stringify(meta).length <= D1_ROW_LIMIT;
  if (fits()) return meta;
  meta.downloadEvents = []; meta.panelReviews = [];
  if (fits()) return meta;
  // Ads/sponsors/notifications can carry data: images too; drop oversized
  // ones rather than losing the whole seed.
  for (const key of ["advertisements", "sponsors", "notifications"]) {
    if (!Array.isArray(meta[key])) continue;
    meta[key] = meta[key].map((x) => {
      if (!x || typeof x !== "object") return x;
      const c = { ...x };
      for (const k of Object.keys(c)) {
        if (typeof c[k] === "string" && c[k].startsWith("data:") && c[k].length > 300_000) c[k] = "";
      }
      return c;
    });
    if (fits()) return meta;
  }
  meta.advertisements = []; meta.sponsors = []; meta.notifications = [];
  return meta;
}

export async function readFromD1(env) {
  if (!env?.DB) return null;
  try {
    const row = await env.DB.prepare("SELECT value_json, updated_at FROM public_meta WHERE key = 'public_payload'").first();
    if (!row?.value_json) return null;
    const payload = JSON.parse(row.value_json);
    if (!Array.isArray(payload.panels) || !payload.panels.length) {
      const items = await env.DB.prepare("SELECT data_json FROM public_items").all();
      payload.panels = (items?.results || [])
        .map((r) => { try { return JSON.parse(r.data_json); } catch { return null; } })
        .filter((x) => x && x.id && x.name);
      payload.panels.sort(byNewest);
    }
    if (!payload.panels.length) return null;
    payload.source = "d1";
    payload.syncedAt = row.updated_at;
    return payload;
  } catch { return null; }
}

export async function writeToD1(env, payload) {
  if (!env?.DB) return { stored: false, reason: "no-db-binding" };
  const now = new Date().toISOString();
  const panels = (payload.panels || []).map(slimItemForD1);
  const stmts = [
    env.DB.prepare("INSERT INTO public_meta (key, value_json, updated_at) VALUES ('public_payload', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value_json = ?1, updated_at = ?2")
      .bind(JSON.stringify(slimMetaForD1(payload)), now),
    env.DB.prepare("DELETE FROM public_items"),
  ];
  for (const p of panels) {
    stmts.push(env.DB.prepare(
      "INSERT INTO public_items (id, type, name, category, data_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ).bind(String(p.id), p.type === "app" ? "app" : "panel", String(p.name || ""), String(p.category || ""), JSON.stringify(p), now));
  }
  await env.DB.batch(stmts);
  return { stored: true, items: panels.length, syncedAt: now };
}

export async function getPublicPayload(env) {
  const d1 = await readFromD1(env);
  if (d1 && Array.isArray(d1.panels) && d1.panels.length) return d1;
  if (env?.PUBLIC_CACHE) {
    try {
      const kv = await env.PUBLIC_CACHE.get("public_payload", "json");
      if (kv?.panels?.length) { kv.source = "kv"; return kv; }
    } catch { /* fall through */ }
  }
  const payload = await fetchFromFirestore();
  // Opportunistically warm KV/D1 so the next visitor is edge-served.
  // D1 auto-seed (23 Dec 2026): first successful Firestore read after a
  // quota reset seeds D1 by itself, no admin action needed.
  if (env?.PUBLIC_CACHE) { try { await env.PUBLIC_CACHE.put("public_payload", JSON.stringify(payload), { expirationTtl: 3600 }); } catch {} }
  if (env?.DB && payload.panels?.length) { try { await writeToD1(env, payload); } catch {} }
  return payload;
}

// Verify a Firebase ID token without any secret, the way Firebase docs
// prescribe: RS256 signature against Google's securetoken JWKS, then pin
// audience/issuer/expiry. (23 Dec 2026: the previous implementation used
// oauth2.googleapis.com/tokeninfo, which validates Google OAuth ID tokens,
// NOT Firebase securetoken JWTs — it rejected the real admin's token, so
// /api/sync always answered "unauthorized" and D1 never seeded.)
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let _jwksCache = { keys: null, expiresAt: 0 };

async function fetchJwks() {
  if (_jwksCache.keys && Date.now() < _jwksCache.expiresAt) return _jwksCache.keys;
  const r = await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error("jwks " + r.status);
  const d = await r.json();
  const keys = Array.isArray(d.keys) ? d.keys : [];
  const maxAge = Number((r.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
  _jwksCache = { keys, expiresAt: Date.now() + Math.min(maxAge, 86400) * 1000 };
  return keys;
}

const b64urlToBytes = (s) => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const b64urlToJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

// Detailed result for diagnosable error codes (no secrets in codes):
// { user } on success, { error: "no-token"|"malformed"|"bad-alg"|
// "unknown-kid"|"bad-signature"|"expired"|"wrong-aud"|"wrong-iss"|
// "jwks-unavailable" } on failure. Optional deps for tests: { jwks, now }.
export async function verifyFirebaseTokenDetailed(idToken, deps = {}) {
  if (!idToken || typeof idToken !== "string") return { error: "no-token" };
  if (idToken.length > 8192) return { error: "malformed" };
  const parts = idToken.split(".");
  if (parts.length !== 3) return { error: "malformed" };
  let header, claims;
  try { header = b64urlToJson(parts[0]); claims = b64urlToJson(parts[1]); }
  catch { return { error: "malformed" }; }
  if (header.alg !== "RS256" || !header.kid) return { error: "bad-alg" };
  if (claims.aud !== FIREBASE_PROJECT) return { error: "wrong-aud" };
  if (claims.iss !== "https://securetoken.google.com/" + FIREBASE_PROJECT) return { error: "wrong-iss" };
  const now = deps.now ?? Math.floor(Date.now() / 1000);
  if (!claims.sub || typeof claims.sub !== "string") return { error: "malformed" };
  if (Number(claims.exp) <= now) return { error: "expired" };
  if (Number(claims.iat) > now + 300) return { error: "malformed" };
  let keys;
  try { keys = deps.jwks || await fetchJwks(); }
  catch { return { error: "jwks-unavailable" }; }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return { error: "unknown-kid" };
  try {
    const key = await crypto.subtle.importKey(
      "jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) return { error: "bad-signature" };
  } catch { return { error: "bad-signature" }; }
  return { user: {
    uid: claims.sub, email: claims.email || "", name: claims.name || "",
    picture: claims.picture || "", exp: Number(claims.exp),
  } };
}

export async function verifyFirebaseToken(idToken) {
  const { user } = await verifyFirebaseTokenDetailed(idToken);
  return user || null;
}
