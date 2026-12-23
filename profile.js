import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import { CHANNEL_URL, cachedSubscribeVerified, ensureMemberProfile, invalidateMemberProfile, isSubscribeVerified, verifySubscribe } from "./member.js?v=2";

const $ = (id) => document.getElementById(id);
const ICON = { download: "⬇", review: "★", comment: "💬", join: "🎉", subscribe: "▶", login: "🔐" };
let activity = [], filter = "all", currentUser = null;

$("subLink").href = CHANNEL_URL;
function fmt(v) {
  const ms = v ? (typeof v.toMillis === "function" ? v.toMillis()
    : typeof v.seconds === "number" ? v.seconds * 1000 : new Date(v).getTime()) : 0;
  return ms ? new Date(ms).toLocaleString("en-GB",
    { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
}
function ago(v) {
  const ms = v?.toMillis ? v.toMillis() : (typeof v?.seconds === "number" ? v.seconds * 1000 : 0);
  if (!ms) return "";
  const s = (Date.now() - ms) / 1000;
  if (s < 3600) return Math.max(1, Math.floor(s / 60)) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  return Math.floor(s / 86400) + "d ago";
}
function renderActivity() {
  const list = $("activityList"); list.innerHTML = "";
  const rows = activity.filter(a => filter === "all" || a.type === filter);
  if (!rows.length) { list.innerHTML = '<li class="muted">Ekhono kichu nai — panel download/review korlei ekhane dekhabe.</li>'; return; }
  for (const a of rows) {
    const li = document.createElement("li");
    const ico = document.createElement("span"); ico.className = "activity-ico"; ico.textContent = ICON[a.type] || "•";
    const mid = document.createElement("div");
    const b = document.createElement("b"); b.textContent = a.title || a.type;
    const sm = document.createElement("small");
    sm.textContent = [a.panelName, a.detail, fmt(a.createdAt)].filter(Boolean).join(" · ");
    mid.append(b, sm);
    const when = document.createElement("span"); when.className = "activity-when"; when.textContent = ago(a.createdAt);
    li.append(ico, mid, when); list.append(li);
  }
}
document.querySelectorAll(".activity-filters .filter").forEach(btn =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".activity-filters .filter").forEach(x => x.classList.remove("active"));
    btn.classList.add("active"); filter = btn.dataset.f; renderActivity();
  }));

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  $("profileLoading").classList.add("hidden");
  if (!user) { $("profileGuest").classList.remove("hidden"); return; }
  $("profileBody").classList.remove("hidden");
  const profile = await ensureMemberProfile(user) || {};
  const name = profile.displayName || user.displayName || "Idol X Member";
  $("pName").textContent = name;
  $("nameInput").value = name;
  $("pEmail").textContent = user.email || "";
  const photo = profile.photoURL || user.photoURL;
  if (photo) { $("pPhoto").src = photo; $("pInitial").style.display = "none"; }
  else { $("pPhoto").style.display = "none"; $("pInitial").textContent = (name.trim()[0] || "A").toUpperCase(); }
  const joinedMs = profile.joinedAt?.toMillis ? profile.joinedAt.toMillis()
    : typeof profile.joinedAt?.seconds === "number" ? profile.joinedAt.seconds * 1000
    : user.metadata?.creationTime ? new Date(user.metadata.creationTime).getTime() : Date.now();
  const days = Math.max(0, Math.floor((Date.now() - joinedMs) / 86400000));
  $("pJoined").textContent = fmt(profile.joinedAt || user.metadata?.creationTime);
  $("pMemberTime").textContent = days === 0 ? "joined today 🎉" : `member for ${days} day${days > 1 ? "s" : ""}`;
  $("statDays").textContent = days;
  $("statDownloads").textContent = profile.totalDownloads || 0;
  $("statReviews").textContent = profile.totalReviews || 0;
  $("statComments").textContent = profile.totalComments || 0;
  if (profile.subscribedVerified || cachedSubscribeVerified(user) || await isSubscribeVerified(user)) {
    $("pSubState").innerHTML = "▶ Channel subscribe: <b>Verified ✅</b>";
    $("verifyBtn").textContent = "Verified ✅"; $("verifyBtn").disabled = true;
  }
  try {
    // Activity cached 1h (stale still shown if quota is exhausted);
    // recordActivity clears this key so new downloads/reviews appear.
    const actKey = "idolx-activity-" + user.uid;
    let actCache = null;
    try { actCache = JSON.parse(localStorage.getItem(actKey)); } catch {}
    if (actCache && Date.now() - actCache.t < 60 * 60 * 1000) {
      activity = actCache.v;
    } else {
      try {
        const snap = await getDocs(query(collection(db, "users", user.uid, "activity"),
          orderBy("createdAt", "desc"), limit(50)));
        activity = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const clean = activity.map(a => ({ ...a,
          createdAt: a.createdAt?.seconds ? { seconds: a.createdAt.seconds, nanoseconds: a.createdAt.nanoseconds || 0 } : a.createdAt }));
        try { localStorage.setItem(actKey, JSON.stringify({ t: Date.now(), v: clean })); } catch {}
      } catch (e) {
        if (actCache?.v) activity = actCache.v; else throw e;
      }
    }
    // Counters can lag if rules were not live yet; show the larger truth.
    const count = t => activity.filter(a => a.type === t).length;
    $("statDownloads").textContent = Math.max(profile.totalDownloads || 0, count("download"));
    $("statReviews").textContent = Math.max(profile.totalReviews || 0, count("review"));
    $("statComments").textContent = Math.max(profile.totalComments || 0, count("comment"));
  } catch (e) { console.warn(e); }
  renderActivity();
});

$("nameForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("nameInput").value.trim();
  if (!name || !currentUser) return;
  try {
    await updateDoc(doc(db, "users", currentUser.uid),
      { displayName: name, updatedAt: serverTimestamp() });
    await updateProfile(currentUser, { displayName: name }).catch(() => {});
    invalidateMemberProfile(currentUser);
    $("pName").textContent = name;
    $("nameMsg").textContent = "Name saved ✅";
  } catch (err) { $("nameMsg").textContent = "Save hoyni — abar try koro."; }
});

$("verifyBtn").addEventListener("click", async () => {
  const msg = $("verifyMsg"); msg.textContent = "Google check hocche…";
  try {
    const ok = await verifySubscribe();
    if (ok) {
      msg.textContent = "Subscribe verified ✅";
      $("pSubState").innerHTML = "▶ Channel subscribe: <b>Verified ✅</b>";
      $("verifyBtn").textContent = "Verified ✅"; $("verifyBtn").disabled = true;
    } else msg.textContent = "Subscribe paoa jayni — age subscribe kore abar verify koro.";
  } catch (err) {
    const declined=["auth/popup-closed-by-user","auth/cancelled-popup-request","auth/user-cancelled"].includes(err&&err.code)||String(err.message||"").includes("access_denied");
    msg.textContent = declined
      ? "Permission na dile check hobe na. Bhoy nai — sudhu subscribe kina dekhe. Abar try koro 👇"
      : String(err.message || "").includes("youtube-api")
      ? "YouTube check ekhono setup hoyni — pore abar try koro."
      : "Verify hoyni — abar try koro.";
  }
});

$("signOutBtn").addEventListener("click", async () => {
  if (confirm("Sign out from IDOL X PANEL?")) { await signOut(auth); location.href = "/"; }
});

// --- History: recently viewed panels/apps (23 Dec 2026, moved from home) ---
const histIds=()=>{try{const v=JSON.parse(localStorage.getItem("idolx-recent-views"));return Array.isArray(v)?v:[];}catch{return[];}};
const histSlug=p=>`${String(p.name||"panel").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"panel"}-${String(p.id).slice(0,6).toLowerCase()}`;
async function renderHistory(){
  const list=$("historyList"),clear=$("historyClear");if(!list)return;
  const ids=histIds();
  if(!ids.length){list.innerHTML='<p class="muted">Ekhono kichu dekho nai — panel/app khulle ekhane history thakbe.</p>';clear?.classList.add("hidden");return;}
  let items=[];
  try{const r=await fetch("/api/public-data",{headers:{accept:"application/json"}});if(r.ok){const d=await r.json();items=Array.isArray(d.panels)?d.panels:[];}}catch{}
  if(!items.length){try{items=JSON.parse(localStorage.getItem("idolx-fs-v3-panels"))?.v||[];}catch{}}
  const byId=new Map(items.map(p=>[p.id,p]));
  const rows=ids.map(id=>byId.get(id)).filter(p=>p&&(!p.visibility||p.visibility==="public"));
  if(!rows.length){list.innerHTML='<p class="muted">History load hoyni — ektu pore abar try koro.</p>';return;}
  list.innerHTML="";
  for(const p of rows){
    const a=document.createElement("a");a.className="history-item";
    a.href=`/${p.type==="app"?"app":"panel"}/${encodeURIComponent(histSlug(p))}`;
    if(p.logoUrl&&!String(p.logoUrl).startsWith("data:")){const img=document.createElement("img");img.src=p.logoUrl;img.alt="";img.loading="lazy";img.onerror=()=>img.remove();a.append(img);}
    const mid=document.createElement("div");
    const b=document.createElement("b");b.textContent=p.name||"Untitled";
    const sm=document.createElement("small");sm.textContent=(p.type==="app"?"📱 App":"🎮 Panel")+(p.version?" · v"+String(p.version).replace(/^v/i,""):"")+(p.size?" · "+p.size:"");
    mid.append(b,sm);a.append(mid);list.append(a);
  }
  clear?.classList.remove("hidden");
}
$("historyToggle")?.addEventListener("click",()=>{
  const body=$("historyBody"),btn=$("historyToggle");
  const open=body.classList.toggle("hidden")===false;
  btn.setAttribute("aria-expanded",String(open));
  if(open)renderHistory();
});
$("historyClear")?.addEventListener("click",()=>{
  try{localStorage.removeItem("idolx-recent-views");}catch{}
  renderHistory();
});
