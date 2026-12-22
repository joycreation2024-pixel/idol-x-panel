// POST /api/session — professional server-side session check (phase 2 auth).
// Firebase Auth stays the identity provider: existing email/password and
// Google users keep working exactly as before (password hashes cannot and
// do not move). The browser sends its Firebase ID token once; we verify it
// server-side and set an HttpOnly cookie so future Cloudflare APIs can
// recognise the member without trusting client-side state alone.
// GET /api/session -> who the cookie belongs to (verified again).
// DELETE /api/session -> clear cookie (Firebase sign-out stays client-side).
import { verifyFirebaseToken, ADMIN_EMAIL } from "../_lib/public-data.js";

const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra },
});
const cookie = (value, maxAge) =>
  `idolx_session=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export async function onRequestPost(context) {
  let token = "";
  try { token = (await context.request.json())?.idToken || ""; } catch {}
  const user = await verifyFirebaseToken(token);
  if (!user) return json({ error: "unauthorized" }, 401);
  const maxAge = Math.max(60, Math.min(3600, user.exp - Math.floor(Date.now() / 1000)));
  return json(
    { ok: true, uid: user.uid, email: user.email, name: user.name, admin: user.email === ADMIN_EMAIL },
    200, { "set-cookie": cookie(encodeURIComponent(token), maxAge) }
  );
}

export async function onRequestGet(context) {
  const raw = (context.request.headers.get("cookie") || "").match(/(?:^|;\s*)idolx_session=([^;]+)/)?.[1] || "";
  const user = raw ? await verifyFirebaseToken(decodeURIComponent(raw)) : null;
  if (!user) return json({ ok: false }, 401);
  return json({ ok: true, uid: user.uid, email: user.email, name: user.name, admin: user.email === ADMIN_EMAIL });
}

export async function onRequestDelete() {
  return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
}
