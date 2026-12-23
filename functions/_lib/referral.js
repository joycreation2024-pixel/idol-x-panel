// Referral traffic counting (23 Dec 2026, owner-approved).
// Visitors arriving via ?ref=IX-XXXXXX count once per code+visitor.
// Privacy: only a SHA-256 hash of (code|IP|user-agent), the invite code,
// month bucket and timestamp are stored in D1 — never raw IP/UA/personal
// data. Points stay device-local in rewards.js; this only powers the
// "Top Referrers" recognition board. No dollar-per-visit promise anywhere.
export const CODE_RE = /^IX-[A-Z2-9]{6}$/;

export function normalizeCode(v) {
  const code = String(v || "").trim().toUpperCase();
  return CODE_RE.test(code) ? code : "";
}

// Month bucket in Bangladesh time so the board resets with the audience.
export function monthKey(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit",
  }).format(d); // YYYY-MM
}

export async function dedupeKey(code, ip, ua, salt = "") {
  const data = new TextEncoder().encode(`${salt}|${code}|${ip || "unknown"}|${ua || ""}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function ensureTable(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS referral_hits (" +
    "dedupe_key TEXT PRIMARY KEY, code TEXT NOT NULL, month TEXT NOT NULL, created_at INTEGER NOT NULL)"
  ).run();
  await db.prepare(
    "CREATE INDEX IF NOT EXISTS idx_referral_hits_month_code ON referral_hits(month, code)"
  ).run();
}

// Count one arrival. Once ever per code+visitor (dedupe_key PK + OR IGNORE).
export async function recordHit(db, { code, ip, ua, salt, now = new Date() }) {
  const key = await dedupeKey(code, ip, ua, salt);
  const res = await db.prepare(
    "INSERT OR IGNORE INTO referral_hits (dedupe_key, code, month, created_at) VALUES (?1, ?2, ?3, ?4)"
  ).bind(key, code, monthKey(now), Math.floor(now.getTime() / 1000)).run();
  return (res?.meta?.changes || 0) > 0;
}

export async function topReferrers(db, month, limit = 10) {
  const { results } = await db.prepare(
    "SELECT code, COUNT(*) AS invites FROM referral_hits WHERE month = ?1 " +
    "GROUP BY code ORDER BY invites DESC, code ASC LIMIT ?2"
  ).bind(month, limit).all();
  return (results || []).map(r => ({ code: r.code, invites: Number(r.invites) || 0 }));
}

export async function referralStats(db, month, code = "") {
  const totalRow = await db.prepare(
    "SELECT COUNT(*) AS n FROM referral_hits WHERE month = ?1"
  ).bind(month).first();
  const out = { month, total: Number(totalRow?.n) || 0, top: await topReferrers(db, month) };
  if (code) {
    const mine = await db.prepare(
      "SELECT SUM(month = ?2) AS this_month, COUNT(*) AS all_time FROM referral_hits WHERE code = ?1"
    ).bind(code, month).first();
    out.mine = {
      code,
      thisMonth: Number(mine?.this_month) || 0,
      allTime: Number(mine?.all_time) || 0,
    };
  }
  return out;
}

const json = (obj, status = 200, cache = "no-store") => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
});

export async function handleReferralGet(context) {
  const db = context.env?.DB;
  const month = monthKey();
  if (!db) return json({ ok: false, month, total: 0, top: [] });
  try {
    await ensureTable(db);
    const code = normalizeCode(new URL(context.request.url).searchParams.get("code"));
    const stats = await referralStats(db, month, code);
    return json({ ok: true, ...stats }, 200, "public, max-age=300, s-maxage=300, stale-while-revalidate=600");
  } catch {
    return json({ ok: false, month, total: 0, top: [] });
  }
}

export async function handleReferralPost(context) {
  const db = context.env?.DB;
  let body = {};
  try { body = await context.request.json(); } catch {}
  const code = normalizeCode(body?.code);
  const own = normalizeCode(body?.own);
  if (!code) return json({ ok: false, counted: false, error: "bad-code" }, 400);
  if (own && own === code) return json({ ok: true, counted: false, reason: "self" });
  if (!db) return json({ ok: false, counted: false });
  try {
    await ensureTable(db);
    const h = context.request.headers;
    const ip = h.get("cf-connecting-ip") ||
      String(h.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const counted = await recordHit(db, {
      code, ip, ua: h.get("user-agent") || "",
      salt: context.env?.REFERRAL_SALT || "idolx-referral-v1",
    });
    return json({ ok: true, counted });
  } catch {
    return json({ ok: false, counted: false });
  }
}
