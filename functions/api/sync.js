// POST /api/sync — admin-only: copy current public data into Cloudflare
// D1 (and KV). Firestore remains untouched (read-only here).
// Auth: the admin's existing Firebase ID token (Authorization: Bearer …),
// verified server-side; only the owner email may sync. No passwords move.
//
// Two modes (23 Dec 2026):
//  1. Body { panels: [...] } from the admin client, which already holds the
//     catalogue in memory. This seeds D1 with ZERO Firestore reads, so it
//     works even while Firestore free quota is exhausted (the state that
//     broke share-preview thumbnails). Panels merge into the existing D1
//     payload so ads/sponsors/notices already stored are preserved.
//  2. No body: re-read Firestore server-side (original behaviour).
import { fetchFromFirestore, verifyFirebaseTokenDetailed, writeToD1, readFromD1, ADMIN_EMAIL } from "../_lib/public-data.js";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});

const MAX_PANELS = 2000;
const MAX_BODY_BYTES = 24 * 1024 * 1024;

export function sanitizeClientPanels(input) {
  if (!Array.isArray(input)) return null;
  const panels = input
    .filter((p) => p && typeof p === "object" && p.id && p.name)
    .slice(0, MAX_PANELS)
    // Private items never enter the public payload (same rule as Firestore path).
    .filter((p) => String(p.visibility || "public").toLowerCase() !== "private")
    .map((p) => {
      const c = { ...p };
      delete c.downloadPassword; delete c.password;
      if (Array.isArray(c.screenshots)) c.screenshots = c.screenshots.slice(0, 6);
      return c;
    });
  return panels.length ? panels : null;
}

export async function onRequestPost(context) {
  const auth = context.request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { user, error } = await verifyFirebaseTokenDetailed(token);
  if (!user) return json({ error: error === "no-token" ? "no-token" : "bad-token:" + error }, 401);
  if (user.email !== ADMIN_EMAIL) return json({ error: "not-admin" }, 403);
  if (!context.env?.DB && !context.env?.PUBLIC_CACHE) {
    return json({ error: "no-binding", hint: "Bind D1 as DB (and/or KV as PUBLIC_CACHE) in Pages settings first — see docs/CLOUDFLARE-MIGRATION.md" }, 409);
  }
  try {
    let payload = null;
    let mode = "firestore";
    const len = Number(context.request.headers.get("content-length") || 0);
    if (len > MAX_BODY_BYTES) return json({ error: "payload-too-large", bytes: len, max: MAX_BODY_BYTES }, 413);
    const raw = await context.request.text().catch(() => "");
    if (raw.length > MAX_BODY_BYTES) return json({ error: "payload-too-large", bytes: raw.length, max: MAX_BODY_BYTES }, 413);
    if (raw.trim()) {
      const body = (() => { try { return JSON.parse(raw); } catch { return null; } })();
      const panels = sanitizeClientPanels(body?.panels);
      if (panels) {
        const existing = await readFromD1(context.env).catch(() => null);
        payload = {
          version: 1,
          generatedAt: new Date().toISOString(),
          source: "admin-sync",
          panels,
          advertisements: existing?.advertisements || [],
          sponsors: existing?.sponsors || [],
          notifications: existing?.notifications || [],
          downloadEvents: existing?.downloadEvents || [],
          panelReviews: existing?.panelReviews || [],
          siteSettings: existing?.siteSettings || { downloadSponsor: null, maintenance: null },
        };
        mode = "admin-payload";
      } else {
        return json({ error: "invalid-panels" }, 400);
      }
    }
    if (!payload) payload = await fetchFromFirestore(token);
    const d1 = await writeToD1(context.env, payload);
    if (context.env?.DB && !d1.stored) return json({ error: "d1-write-failed", d1 }, 502);
    let kv = false;
    if (context.env?.PUBLIC_CACHE) {
      await context.env.PUBLIC_CACHE.put("public_payload", JSON.stringify(payload), { expirationTtl: 86400 });
      kv = true;
    }
    return json({ ok: true, mode, panels: payload.panels.length, d1, kv, syncedAt: new Date().toISOString() });
  } catch (e) {
    return json({ error: "sync-failed", detail: String(e?.message || e).slice(0, 200) }, 502);
  }
}
