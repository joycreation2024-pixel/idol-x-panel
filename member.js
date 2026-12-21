// Idol X membership profile + activity (21 Dec 2026, user request).
// Data: users/{uid} profile doc + users/{uid}/activity/{autoId} events.
// Requires updated firestore.rules (users own-read/write) published in
// Firebase console before live use; until then writes fail silently and
// the site keeps working exactly as before.
import { auth, db } from "./firebase.js";
import { GoogleAuthProvider, linkWithPopup, reauthenticateWithPopup } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { addDoc, collection, doc, getDoc, increment, serverTimestamp, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

export const CHANNEL_ID = "UCQtIXHacO1mCvF_TKO8KTFQ"; // @IdolXPanelOfficial
export const CHANNEL_URL = "https://www.youtube.com/@IdolXPanelOfficial?sub_confirmation=1";

const COUNT_FIELD = { download: "totalDownloads", review: "totalReviews", comment: "totalComments" };

// Create the member doc on first login; refresh last-seen afterwards.
// Never overwrites an edited displayName.
export async function ensureMemberProfile(user) {
  if (!user) return null;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const joined = user.metadata?.creationTime ? new Date(user.metadata.creationTime) : new Date();
      await setDoc(ref, {
        displayName: user.displayName || "Idol X Member",
        email: user.email || "",
        photoURL: user.photoURL || "",
        provider: user.providerData?.[0]?.providerId || "password",
        joinedAt: joined,
        lastSeenAt: serverTimestamp(),
        totalDownloads: 0, totalReviews: 0, totalComments: 0,
        subscribedVerified: false, subscribedVerifiedAt: null,
      });
      await addDoc(collection(db, "users", user.uid, "activity"),
        { type: "join", title: "Joined IDOL X PANEL", createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { lastSeenAt: serverTimestamp() });
    }
    return (await getDoc(ref)).data();
  } catch (e) { console.warn("Member profile unavailable", e); return null; }
}

// Record one activity event + bump its counter. Fire-and-forget safe.
export async function recordActivity(type, title, extra = {}) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, "users", user.uid, "activity"), {
      type, title: String(title || "").slice(0, 160),
      panelId: extra.panelId || "", panelName: String(extra.panelName || "").slice(0, 120),
      detail: String(extra.detail || "").slice(0, 300),
      createdAt: serverTimestamp(),
    });
    const field = COUNT_FIELD[type];
    if (field) await updateDoc(doc(db, "users", user.uid), { [field]: increment(1), lastSeenAt: serverTimestamp() });
  } catch (e) { console.warn("Activity not recorded", e); }
}

// Download gate (21 Dec 2026, user order): download korte hoile obossoi
// subscribe verify korte hobe. Verified state lives on users/{uid}
// (subscribedVerified, set by verifySubscribe below). Session cache covers
// the case where the API check passed but the profile write failed (e.g.
// Firestore rules not yet published) so a proven subscriber is not locked
// out; it never grants access without a passed API check or saved flag.
const _sessionVerified = new Set();
// Verified state also cached on-device per uid, so after one verify the
// user is never asked again on this device even before Firestore loads.
const _lsKey = uid => "idolx-sub-verified-" + uid;
function _cacheVerified(uid) {
  _sessionVerified.add(uid);
  try { localStorage.setItem(_lsKey(uid), "1"); } catch (_) {}
}
export function cachedSubscribeVerified(user = auth.currentUser) {
  if (!user) return false;
  if (_sessionVerified.has(user.uid)) return true;
  try { return localStorage.getItem(_lsKey(user.uid)) === "1"; } catch (_) { return false; }
}
export async function isSubscribeVerified(user = auth.currentUser) {
  if (!user) return false;
  if (cachedSubscribeVerified(user)) { _sessionVerified.add(user.uid); return true; }
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const d = snap.exists() ? snap.data() : null;
    if (d && (d.subscribedVerified === true || d.subscribe_verified === true)) {
      _cacheVerified(user.uid);
      return true;
    }
  } catch (e) { console.warn("Subscribe state unavailable", e); }
  return false;
}

// Real subscribe check, client-side: re-auth with YouTube read-only scope,
// then ask YouTube API if this Google account subscribes to the channel.
// Limits: needs Google (not email/password) login; YouTube Data API must be
// enabled on the Firebase Google Cloud project; consent screen in Testing
// mode only allows test users until published/verified; result is stored
// client-side so it is a soft gate, not server-proof like the bot's.
// Finish subscribe check with a token from the SAME Google login popup
// (login page) — no second login. Returns true/false, throws on API error.
export async function verifySubscribeWithToken(token, user = auth.currentUser) {
  if (!user) throw new Error("login-required");
  if (await isSubscribeVerified(user)) return true;
  if (!token) throw new Error("no-token");
  const r = await fetch(
    `https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&forChannelId=${CHANNEL_ID}`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error("youtube-api-" + r.status);
  const data = await r.json();
  const subscribed = Array.isArray(data.items) && data.items.length > 0;
  if (subscribed) {
    _cacheVerified(user.uid);
    try {
      await ensureMemberProfile(user);
      await updateDoc(doc(db, "users", user.uid),
        { subscribedVerified: true, subscribe_verified: true, subscribedVerifiedAt: serverTimestamp() });
    } catch (e) { console.warn("Subscribe flag not saved", e); }
    await recordActivity("subscribe", "Subscribed to @IdolXPanelOfficial ✅");
  }
  return subscribed;
}

// One-time verify for users already logged in (e.g. email/password):
// already-verified users return instantly with NO popup / re-login.
export async function verifySubscribe() {
  const user = auth.currentUser;
  if (!user) throw new Error("login-required");
  if (await isSubscribeVerified(user)) return true;
  const provider = new GoogleAuthProvider();
  provider.addScope("https://www.googleapis.com/auth/youtube.readonly");
  if (user.email) provider.setCustomParameters({ login_hint: user.email });
  const hasGoogle = (user.providerData || []).some(p => p.providerId === "google.com");
  const cred = hasGoogle
    ? await reauthenticateWithPopup(user, provider)
    : await linkWithPopup(user, provider);
  const token = GoogleAuthProvider.credentialFromResult(cred)?.accessToken;
  return verifySubscribeWithToken(token, user);
}
