// POST /api/sync — admin-only: copy current Firestore public data into
// Cloudflare D1 (and KV). Firestore remains untouched (read-only here).
// Auth: the admin's existing Firebase ID token (Authorization: Bearer …),
// verified server-side; only the owner email may sync. No passwords move.
import { fetchFromFirestore, verifyFirebaseToken, writeToD1, ADMIN_EMAIL } from "../_lib/public-data.js";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});

export async function onRequestPost(context) {
  const auth = context.request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const user = await verifyFirebaseToken(token);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (user.email !== ADMIN_EMAIL) return json({ error: "admin-only" }, 403);
  if (!context.env?.DB && !context.env?.PUBLIC_CACHE) {
    return json({ error: "no-binding", hint: "Bind D1 as DB (and/or KV as PUBLIC_CACHE) in Pages settings first — see docs/CLOUDFLARE-MIGRATION.md" }, 409);
  }
  try {
    const payload = await fetchFromFirestore(token);
    const d1 = await writeToD1(context.env, payload);
    let kv = false;
    if (context.env?.PUBLIC_CACHE) {
      await context.env.PUBLIC_CACHE.put("public_payload", JSON.stringify(payload), { expirationTtl: 86400 });
      kv = true;
    }
    return json({ ok: true, panels: payload.panels.length, d1, kv, syncedAt: new Date().toISOString() });
  } catch (e) {
    return json({ error: "sync-failed", detail: String(e?.message || e).slice(0, 200) }, 502);
  }
}
