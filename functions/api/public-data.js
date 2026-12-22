// GET /api/public-data — panels/apps/ads/sponsors/notices/settings/stats
// from Cloudflare edge (D1 -> KV -> edge-cached Firestore). Public data
// only: the same documents Firestore already serves publicly. Download
// links inside stay sealed (ix1.) exactly as stored; login + subscribe +
// OTP gates in the client are unchanged.
import { getPublicPayload } from "../_lib/public-data.js";

export async function onRequestGet(context) {
  try {
    const payload = await getPublicPayload(context.env);
    return new Response(JSON.stringify(payload), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=120, s-maxage=600, stale-while-revalidate=3600",
        "x-idolx-source": payload.source || "edge",
      },
    });
  } catch (e) {
    // Client falls back to direct Firestore on any non-200.
    return new Response(JSON.stringify({ error: "public-data-unavailable" }), {
      status: 503,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
}
