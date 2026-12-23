// /api/referral — referral traffic counting on Cloudflare D1.
// GET: this month's top referrers (+ ?code=IX-XXXXXX for own invites).
// POST {code, own}: count one ?ref= arrival, deduped server-side.
// Fail-soft: any error returns ok:false and the site works as before.
import { handleReferralGet, handleReferralPost } from "../_lib/referral.js";

export const onRequestGet = handleReferralGet;
export const onRequestPost = handleReferralPost;
