import { auth, db, googleProvider } from "./firebase.js";
import { onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { addDoc, collection, doc, getDoc, getDocs, orderBy, query, where, limit, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import { ADSENSE_PUBLISHER_ID, ADSENSE_AUTO_ADS_ENABLED } from "./ads-config.js";
import { CHANNEL_URL, cachedSubscribeVerified, ensureMemberProfile, isSubscribeVerified, recordActivity, verifySubscribe } from "./member.js?v=2";

const $ = (id) => document.getElementById(id);
// LOW-PROFILE MODE (18 Dec 2026, user-approved): downloads temporarily paused.
// Re-enable later by setting this to false and bumping user.js?v= in the HTML.
const DOWNLOADS_PAUSED = false; // resumed 19 Dec 2026 at user order
const DOWNLOADS_PAUSED_TEXT = "⏸ Downloads temporarily paused — update coming";
let panels = [];
let advertisements = [];
let sponsors = [];
let downloadSponsorSettings = { enabled: true, url: "ix1.IRAbHCsbf04PFw1TXlhcGEsEBlpYWwoXFlZYSlZENEMIf1AKXD1CNlcLAQoaUQcFV0JDWRBa", delaySeconds: 4 };
let sponsorCountdownTimer = null;
let pendingDownloadUrl = ""; // sealed (ix1.) value, decoded at Continue click
let pendingDownloadField = "downloadUrl";
let pendingDownloadPanel = null;
let sponsorProceeding = false;
// Sponsor modal must NEVER stick (owner recording 23 Dec): one close path
// clears timer, pending download and countdown state every time.
function closeSponsorModal(){
  if(sponsorCountdownTimer){clearInterval(sponsorCountdownTimer);sponsorCountdownTimer=null;}
  sponsorProceeding=false;
  pendingDownloadUrl="";pendingDownloadField="downloadUrl";pendingDownloadPanel=null;
  const dialog=$("downloadSponsorDialog"),btn=$("continueDownloadLink"),st=$("sponsorCountdownStatus");
  if(dialog)dialog.classList.add("hidden");
  if(btn){btn.disabled=true;btn.classList.add("is-disabled");btn.textContent="Continue to download";}
  if(st)st.textContent="Please wait while the sponsor page opens.";
}
let activeFilter = "all";
let panelsLoaded=false;const PAGE_SIZE=24;let panelVisible=PAGE_SIZE,appVisible=48;const APP_PAGE_SIZE=48;
function skeletonHTML(n=6){return Array.from({length:n},()=>'<div class="skeleton-card" aria-hidden="true"><div class="sk sk-img"></div><div class="sk sk-line w70"></div><div class="sk sk-line"></div><div class="sk sk-btn"></div></div>').join("")+'<span class="sr-only" role="status">Loading...</span>';}
function loadMoreBtn(id,label,fn){let b=document.getElementById(id);if(!b){b=document.createElement("button");b.id=id;b.type="button";b.className="load-more-btn";b.onclick=fn;}b.textContent=label;return b;}
let downloadCounts = {};
let leaderDownloads = {}; let leaderReviews = {};
let downloadRecentCounts = {};
let reviewStats = {};
let publicReviews = [];
let soundOn = true;
let audioContext;
// Login-required download gate (user, 19 Dec 2026): wait for Firebase to
// restore any existing session before deciding, so logged-in users are
// never bounced to /login by a slow auth check.
let _authReadyResolve;const authReady=new Promise(r=>{_authReadyResolve=r;});
async function requireLoginForDownload(){
  await Promise.race([authReady,new Promise(r=>setTimeout(r,3500))]);
  if(auth.currentUser)return true;
  toast("Download korte age login koro 🔐");
  const next=encodeURIComponent(location.pathname+location.search);
  setTimeout(()=>{location.href="/login?next="+next;},650);
  return false;
}
// Subscribe-verify download gate (user, 21 Dec 2026): download korte hoile
// obossoi @IdolXPanelOfficial subscribe verify korte hobe. Order: login
// first, then subscribe verify, then OTP/sponsor/ads as before. Every
// panel/app path funnels through wireDownload; proceed() and the sponsor
// Continue re-check so logout/unverify mid-flow cannot bypass it.
// Admin exempt so the owner is never locked out of his own site.
const SUBSCRIBE_GATE_ADMIN="joy.creation2024@gmail.com";
function openSubscribeGate(){
  return new Promise(resolve=>{
    document.querySelector(".sub-overlay")?.remove();
    const ov=document.createElement("div");ov.className="pw-overlay sub-overlay";
    ov.innerHTML=`<div class="pw-card" role="dialog" aria-modal="true"><button class="pw-close" aria-label="Close">✕</button><div class="pw-icon">▶️</div><h2 class="pw-title">Subscribe must 🔥</h2><p class="pw-sub">Download korte hoile age <b>@IdolXPanelOfficial</b> channel subscribe korte hobe.<br>Subscribe na korle download hobe na.</p><a class="primary-btn full-btn" href="${CHANNEL_URL}" target="_blank" rel="noopener" style="display:block;text-decoration:none;margin:14px 0 10px">▶ Channel Subscribe Koro</a><button class="primary-btn full-btn sub-verify" type="button">✅ Subscribe Korechi — Verify Koro</button><p class="pw-msg sub-msg"></p><small>Subscribe check er jonno Google ekbar permission chaibe — ekbar dilei hobe, pore ar na.</small></div>`;
    document.body.append(ov);
    const msg=ov.querySelector(".sub-msg"),btn=ov.querySelector(".sub-verify");
    const close=ok=>{ov.remove();resolve(ok);};
    ov.querySelector(".pw-close").onclick=()=>close(false);
    ov.addEventListener("click",e=>{if(e.target===ov)close(false);});
    btn.onclick=async()=>{
      btn.disabled=true;msg.textContent="Checking…";msg.style.color="#b8a9cc";
      try{
        const ok=await verifySubscribe();
        if(ok){toast("Subscribe verified ✅ Download khullo 🔥");close(true);}
        else{msg.textContent="❌ Subscribe paoa jay nai — age channel subscribe kore abar verify koro";msg.style.color="#fda4af";btn.disabled=false;}
      }catch(e){
        console.warn("Subscribe verify failed",e);
        const declined=["auth/popup-closed-by-user","auth/cancelled-popup-request","auth/user-cancelled"].includes(e&&e.code)||String(e&&e.message||"").includes("access_denied");
        msg.textContent=declined?"Permission na dile subscribe check hobe na, download-o khulbe na. Bhoy nai — sudhu subscribe kina dekhe. Abar try koro 👇":"❌ Verify hoy nai — abar try koro";
        msg.style.color="#fda4af";btn.disabled=false;btn.textContent="🔁 Abar Verify Koro";
      }
    };
  });
}
async function requireSubscribeForDownload(){
  // Subscribe gate removed (user, 23 Dec 2026): users had trouble
  // downloading because of subscribe verification. Login only now;
  // subscribe stays optional via banners/channel links.
  return requireLoginForDownload();
}

function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2800);
}
function clickSound() {
  if (!soundOn) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioContext ||= new Ctx();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine"; oscillator.frequency.setValueAtTime(620, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(880, audioContext.currentTime + 0.055);
    gain.gain.setValueAtTime(0.045, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.09);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    oscillator.start(); oscillator.stop(audioContext.currentTime + 0.095);
  } catch (_) {}
}
document.addEventListener("click", (e) => { if (e.target.closest("button,a")) clickSound(); });
// ---- Download-link vault (16 Dec 2026) ----
// Deterrent only, NOT real security: a static site must ship everything the
// browser needs, so a determined person can still decode this or read the
// public Firestore data in the Network tab. What this stops is the easy
// Inspect-element / view-source / hover copy of a plain download href before
// the OTP + sponsor steps, which is how most visitors would bypass ads.
// Real protection needs a server (e.g. Cloudflare Worker + secret store)
// that only releases the link after OTP verification.
const _vk=String.fromCharCode(73,100,111,108,88,33,80,97,110,101,108,35,50,48,50,54,36,118,97,117,108,116);
function vaultEncode(v,field){const d=new TextEncoder().encode(String(v||""));const k=_vk+":"+field;const x=d.map((b,i)=>b^k.charCodeAt(i%k.length));let s="";x.forEach(b=>s+=String.fromCharCode(b));return "ix1."+btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function vaultDecode(v,field){const s=String(v||"");if(!s.startsWith("ix1."))return s;try{const b=atob(s.slice(4).replace(/-/g,"+").replace(/_/g,"/"));const k=_vk+":"+field;const x=Uint8Array.from(b,(c,i)=>c.charCodeAt(0)^k.charCodeAt(i%k.length));const out=new TextDecoder().decode(x);if(/^https?:\/\//i.test(out))return out;const plain=new TextDecoder().decode(Uint8Array.from(b,c=>c.charCodeAt(0)));return /^https?:\/\//i.test(plain)?plain:out;}catch{return "";}}
const linkVault=new Map();
const SEALED_FIELDS=["downloadUrl","latestUpdateUrl","originalApkUrl"];
function sealPanelLinks(p){for(const f of SEALED_FIELDS){const v=p[f];if(v){linkVault.set(p.id+":"+f,String(v).startsWith("ix1.")?v:vaultEncode(v,f));p[f]="";}else linkVault.delete(p.id+":"+f);}
  // Update-link history (18 Dec): seal each entry URL into vault, keep info/date visible.
  const hist=Array.isArray(p.updateLinks)?p.updateLinks:[];
  hist.forEach((e,i)=>{const v=e&&e.url;if(v){linkVault.set(p.id+":updateLink:"+i,String(v).startsWith("ix1.")?v:vaultEncode(v,"latestUpdateUrl"));e.url="";}else linkVault.delete(p.id+":updateLink:"+i);});
  return p;}
function updateHistory(p){
  // Newest-first entries {key,info,addedAt}; legacy single latestUpdateUrl migrates in.
  const hist=Array.isArray(p.updateLinks)?p.updateLinks:[];
  const out=hist.map((e,i)=>({key:"updateLink:"+i,info:(e&&e.info)||"",addedAt:(e&&e.addedAt)||0})).filter(e=>hasSealed(p,e.key));
  if(!out.length&&hasSealed(p,"latestUpdateUrl"))out.push({key:"latestUpdateUrl",info:p.updateInfo||"",addedAt:p.latestUpdateAt||0});
  return out;
}
function fmtDate(v){const ms=v?(typeof v.toMillis==="function"?v.toMillis():(typeof v.seconds==="number"?v.seconds*1000:new Date(v).getTime())):0;return ms?new Date(ms).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"";}

// --- features (21 Dec 2026): status/info, screenshots, broken-link report ---
function itemTime(p){const c=p.updatedAt||p.createdAt;if(!c)return 0;if(typeof c.toMillis==="function")return c.toMillis();if(typeof c.seconds==="number")return c.seconds*1000;const t=new Date(c).getTime();return Number.isFinite(t)?t:0;}
function visibilityOf(p){const v=String(p.visibility||"public").toLowerCase();return ["unlisted","private"].includes(v)?v:"public";}
const isPublicItem=p=>visibilityOf(p)==="public";
const publicItems=()=>panels.filter(isPublicItem);
function statusOf(p){const v=String(p.workingStatus||p.status||"working").toLowerCase();return ["testing","broken"].includes(v)?v:"working";}
function statusMeta(p){return {working:{icon:"✅",label:"Working",cls:"is-working"},testing:{icon:"🧪",label:"Testing",cls:"is-testing"},broken:{icon:"⛔",label:"Broken",cls:"is-broken"}}[statusOf(p)];}
function statusBadge(p){const m=statusMeta(p);const b=document.createElement("span");b.className="status-badge "+m.cls;b.textContent=m.icon+" "+m.label;b.title="Working status: "+m.label;return b;}
function rootLabel(p){return String(p.rootRequired||"no").toLowerCase()==="yes"?"Root required":"No root";}
function cleanVersion(v){let s=String(v||"").trim().replace(/^version\s*/i,"").replace(/^v(?=[0-9])/i,"").replace(/\.+$/,"").trim();if(!s||/^(new|updated|latest|ob56)$/i.test(s))return s.toUpperCase()==="OB56"?"OB56":"Latest";return s;}
function versionLabel(p){const v=cleanVersion(p.version);return v==="Latest"?"Latest update":"v"+v;}
function cleanCategory(p){let s=String(p.category||"").trim().replace(/\s+/g," ");if(/^free\s?fire$/i.test(s))return "Free Fire";if(!s)return isApp(p)?"App":"Panel";return s.replace(/\b\w/g,c=>c.toUpperCase());}
function ratingLabel(p){const r=reviewStats[p.id];return r?.count?`★ ${Math.min(5,Math.max(0,r.avg)).toFixed(1)} (${r.count})`:"New";}
function cleanSize(s){return String(s||"").trim().replace(/\s+/g," ").toUpperCase();}
function itemFacts(p){const upd=itemTime(p)?fmtDate(p.updatedAt||p.createdAt):"";return [rootLabel(p),versionLabel(p),cleanSize(p.size),upd?"Updated "+upd:""].filter(Boolean).join(" · ");}
function setBottomNav(view){document.querySelectorAll(".mobile-bottom-nav a[data-bottom-view]").forEach(a=>{const on=a.dataset.bottomView===view;a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});}
// --- Personal: favorites + recently viewed (21 Dec 2026, localStorage only, lightweight) ---
const storeGet=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return Array.isArray(v)?v:d;}catch{return d;}};
const storeSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};

// --- Firestore quota saver (21 Dec 2026) ---
// Public data is stale-while-revalidate from localStorage: cached panels/apps
// render instantly (even if the daily free quota is exhausted), fresh cache
// skips Firestore entirely, and stale cache refreshes once in background.
// Admin (admin.js) deliberately keeps realtime listeners.
const FS_CACHE_TTL={panels:5*60e3,settings:15*60e3,maintenance:5*60e3,notices:60*60e3,ads:60*60e3,sponsors:60*60e3,stats:6*60*60e3};
const _fsInflight=new Map();
const _clone=v=>{try{return structuredClone(v);}catch{return JSON.parse(JSON.stringify(v));}};
function _cacheSanitize(v){
  if(!v||typeof v!=="object"){
    if(typeof v==="string"&&v.startsWith("data:")&&v.length>2000)return "";
    return v;
  }
  if(typeof v.toMillis==="function"&&typeof v.seconds==="number")return {seconds:v.seconds,nanoseconds:v.nanoseconds||0};
  if(Array.isArray(v))return v.map(_cacheSanitize);
  const out={};for(const[k,x]of Object.entries(v))out[k]=_cacheSanitize(x);return out;
}
function fsCacheRead(key){
  try{const x=JSON.parse(localStorage.getItem("idolx-fs-v4-"+key));return x&&typeof x.t==="number"&&"v"in x?x:null;}catch{return null;}
}
function fsCacheWrite(key,value){
  const payload=JSON.stringify({t:Date.now(),v:_cacheSanitize(value)});
  try{localStorage.setItem("idolx-fs-v4-"+key,payload);}
  catch{
    for(const k of ["downloadStats","reviewStats","ads","notices"])try{localStorage.removeItem("idolx-fs-v4-"+k);}catch{}
    try{localStorage.setItem("idolx-fs-v4-"+key,payload);}catch{}
  }
}
// Panel thumbnails are stored as data: URLs in Firestore (admin upload).
// localStorage cache strips them (quota), which made cards fall back to
// generated initial tiles on cached loads. Keep the images in IndexedDB
// (much larger quota) and merge them back into cached panel data.
let _imgDbPromise=null;
function _imgDb(){return _imgDbPromise||(_imgDbPromise=new Promise(res=>{try{const r=indexedDB.open("idolx-images",1);r.onupgradeneeded=()=>r.result.createObjectStore("imgs");r.onsuccess=()=>res(r.result);r.onerror=()=>res(null);}catch{res(null);}}));}
async function savePanelImages(items){const db=await _imgDb();if(!db)return;try{await new Promise(done=>{const tx=db.transaction("imgs","readwrite");const st=tx.objectStore("imgs");for(const p of items||[])for(const f of["logoUrl","coverUrl"])if(p&&typeof p[f]==="string"&&p[f].startsWith("data:")&&p[f].length>2000)st.put(p[f],p.id+":"+f);tx.oncomplete=()=>done();tx.onerror=()=>done();tx.onabort=()=>done();});}catch{}}
async function mergePanelImages(items){
  const list=Array.isArray(items)?items:[];
  const need=list.filter(p=>p&&(!p.logoUrl||!p.coverUrl));
  if(!need.length)return list;
  const db=await _imgDb();if(!db)return list;
  // One getAll+getAllKeys pass for every image. The old per-item gets with a
  // 900ms race timed out once the catalogue passed ~200 apps, so cached
  // panels rendered with generated tiles instead of their real thumbnails.
  try{
    const {keys,vals}=await new Promise(done=>{
      try{
        const st=db.transaction("imgs").objectStore("imgs");
        const kr=st.getAllKeys(),vr=st.getAll();let keys=null,vals=null;
        const fin=()=>{if(keys&&vals)done({keys,vals});};
        kr.onsuccess=()=>{keys=kr.result;fin();};vr.onsuccess=()=>{vals=vr.result;fin();};
        kr.onerror=vr.onerror=()=>done({keys:[],vals:[]});
      }catch{done({keys:[],vals:[]});}
    });
    const byKey=new Map();keys.forEach((k,i)=>byKey.set(k,vals[i]));
    for(const p of need)for(const f of["logoUrl","coverUrl"])if(!p[f]&&byKey.get(p.id+":"+f))p[f]=byKey.get(p.id+":"+f);
  }catch{}
  return list;
}
function cachedFirestore(key,ttl,fetcher,apply,{lazy=false,onError=null,staleIf=null}={}){
  const cached=fsCacheRead(key);
  if(cached){try{apply(_clone(cached.v));}catch(e){console.warn("Cached "+key+" render failed",e);}}
  const forced=!!(cached&&staleIf&&(()=>{try{return staleIf(cached.v);}catch{return false;}})());
  if(cached&&!forced&&Date.now()-cached.t<ttl)return Promise.resolve(cached.v);
  const failAt=Number(localStorage.getItem("idolx-fs-fail-"+key)||0);
  if(Date.now()-failAt<30*60e3){if(!cached&&onError)onError(new Error("quota-backoff"));return Promise.resolve(cached?.v);}
  if(_fsInflight.has(key))return _fsInflight.get(key);
  const run=async()=>{
    const lockKey="idolx-fs-lock-"+key;
    const lockAt=Number(localStorage.getItem(lockKey)||0);
    if(cached&&!forced&&Date.now()-lockAt<15e3)return cached.v;
    try{localStorage.setItem(lockKey,String(Date.now()));}catch{}
    try{
      const value=await fetcher();
      fsCacheWrite(key,value);
      try{localStorage.removeItem("idolx-fs-fail-"+key);}catch{}
      apply(_clone(value));
      return value;
    }catch(e){
      try{localStorage.setItem("idolx-fs-fail-"+key,String(Date.now()));}catch{}
      console.warn(key+" unavailable; keeping cached data",e);
      if(!cached&&onError)onError(e);
      return cached?.v;
    }finally{
      try{localStorage.removeItem(lockKey);}catch{}
      _fsInflight.delete(key);
    }
  };
  let promise;
  if(lazy){
    promise=new Promise(resolve=>{
      const go=()=>{if(document.hidden){setTimeout(go,5000);return;}run().then(resolve);};
      if("requestIdleCallback"in window)requestIdleCallback(go,{timeout:cached?4000:1800});
      else setTimeout(go,cached?1500:700);
    });
  }else promise=run();
  _fsInflight.set(key,promise);
  return promise;
}

// --- Cloudflare edge public data (22 Dec 2026 migration phase 1) ---
// One shared /api/public-data response (D1/KV/edge-cached Firestore)
// replaces per-visitor Firestore reads. Any failure -> null -> the
// existing direct-Firestore fetcher below runs unchanged. Same-origin
// only, so the GitHub mirror / local preview simply skip the edge.
let _edgePayloadPromise=null;
function edgePayload(){
  if(_edgePayloadPromise)return _edgePayloadPromise;
  _edgePayloadPromise=(async()=>{
    try{
      if(!/(^|\.)pages\.dev$/.test(location.hostname)&&location.hostname!=="idol-x-panelofficial.pages.dev")return null;
      const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),4500);
      const r=await fetch("/api/public-data",{signal:ctl.signal,headers:{accept:"application/json"}});
      clearTimeout(t);
      if(!r.ok)return null;
      const d=await r.json();
      return d&&Array.isArray(d.panels)?d:null;
    }catch{return null;}
  })();
  return _edgePayloadPromise;
}
function panelCacheValue(items){
  return items.map(p=>{
    const c={...p,__sealed:{}};
    for(const f of SEALED_FIELDS){const v=linkVault.get(p.id+":"+f);if(v)c.__sealed[f]=v;c[f]="";}
    if(Array.isArray(p.updateLinks))c.updateLinks=p.updateLinks.map((e,i)=>({...e,url:"",__sealed:linkVault.get(p.id+":updateLink:"+i)||""}));
    return c;
  });
}
function restoreCachedPanels(items){
  return (Array.isArray(items)?items:[]).map(p=>{
    const c={...p};const sealed=c.__sealed||{};delete c.__sealed;
    for(const f of SEALED_FIELDS){if(sealed[f])linkVault.set(c.id+":"+f,sealed[f]);else linkVault.delete(c.id+":"+f);c[f]="";}
    if(Array.isArray(c.updateLinks))c.updateLinks=c.updateLinks.map((e,i)=>{const x={...e};if(x.__sealed)linkVault.set(c.id+":updateLink:"+i,x.__sealed);delete x.__sealed;x.url="";return x;});
    return c;
  });
}
function sponsorCacheValue(items){return items.map(x=>({...x,targetUrl:"",__sealed:linkVault.get("sponsor:"+x.id)||""}));}
function restoreCachedSponsors(items){
  return (Array.isArray(items)?items:[]).map(x=>{const c={...x};if(c.__sealed)linkVault.set("sponsor:"+c.id,c.__sealed);delete c.__sealed;c.targetUrl="";return c;});
}
let favorites=storeGet("idolx-favorites",[]);
let recentViews=storeGet("idolx-recent-views",[]);
const isFav=p=>favorites.includes(p.id);
function favBtn(p,cls="fav-btn"){
  const b=document.createElement("button");b.type="button";b.className=cls;b.dataset.favId=p.id;
  const paint=()=>{const on=isFav(p);b.textContent=on?"❤️":"🤍";b.classList.toggle("is-fav",on);b.setAttribute("aria-pressed",String(on));b.title=on?"Favorite theke sorao":"Favorite e rakho";b.setAttribute("aria-label",(on?"Remove favorite ":"Add favorite ")+(p.name||"item"));};
  paint();
  b.onclick=e=>{e.preventDefault();e.stopPropagation();
    favorites=isFav(p)?favorites.filter(x=>x!==p.id):[p.id,...favorites].slice(0,60);
    storeSet("idolx-favorites",favorites);
    document.querySelectorAll(`[data-fav-id="${CSS.escape(p.id)}"]`).forEach(x=>{const on=isFav(p);x.textContent=x.classList.contains("detail-fav")?(on?"❤️ Favorited":"🤍 Favorite"):(on?"❤️":"🤍");x.classList.toggle("is-fav",on);x.setAttribute("aria-pressed",String(on));});
    toast(isFav(p)?"Favorite e add hoise ❤️":"Favorite theke sorano hoise");
    renderPersonal();
  };
  return b;
}
function recordRecentView(p){
  recentViews=[p.id,...recentViews.filter(x=>x!==p.id)].slice(0,12);
  storeSet("idolx-recent-views",recentViews);
}
function miniCard(p){
  const c=document.createElement("article");c.className="mini-card";
  const main=document.createElement("button");main.type="button";main.className="mini-main";main.setAttribute("aria-label","Open "+(p.name||"item"));
  if(p.logoUrl){const img=document.createElement("img");img.src=p.logoUrl;img.alt="";img.loading="lazy";img.decoding="async";img.width=320;img.height=180;img.onerror=()=>img.remove();main.append(img);}
  const t=document.createElement("span");t.className="mini-name";t.textContent=p.name||"Untitled";
  const m=document.createElement("small");m.textContent=(isApp(p)?"📱 App":"🎮 Panel")+" · "+statusMeta(p).label+(downloadCounts[p.id]?" · ↓ "+downloadCounts[p.id]:"");
  main.append(t,m);main.onclick=()=>openPanel(p);
  c.append(main,favBtn(p,"fav-btn mini-fav"));
  return c;
}
function personalSection(id,title,items,clearFn){
  let sec=$(id);
  if(!items.length){sec?.remove();return null;}
  if(!sec){
    sec=document.createElement("section");sec.id=id;sec.className="personal-section";
    const anchor=$("trendingSection")||$("panels");
    if(anchor)anchor.before(sec);else $("publicMain")?.append(sec);
  }
  sec.innerHTML="";
  const head=document.createElement("div");head.className="personal-head";
  const h=document.createElement("h2");h.textContent=title;
  const clear=document.createElement("button");clear.type="button";clear.className="personal-clear";clear.textContent="Clear";clear.onclick=clearFn;
  head.append(h,clear);
  const row=document.createElement("div");row.className="mini-row";
  items.forEach(p=>row.append(miniCard(p)));
  sec.append(head,row);
  return sec;
}
function renderPersonal(){
  if(!$("publicMain")||!panels.length)return;
  const byId=new Map(panels.map(p=>[p.id,p]));
  personalSection("favoritesSection","❤️ My Favorites",favorites.map(id=>byId.get(id)).filter(p=>p&&isPublicItem(p)),
    ()=>{favorites=[];storeSet("idolx-favorites",favorites);renderPersonal();render();renderApps();});
  document.getElementById("recentSection")?.remove(); // Recently Viewed moved to Profile > History (23 Dec 2026)
}
function screenshotsOf(p){
  const raw=Array.isArray(p.screenshots)?p.screenshots:(typeof p.screenshots==="string"?p.screenshots.split(/[\n,]+/):[]);
  const shots=raw.map(x=>String(x||"").trim()).filter(x=>/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(x)||safeUrl(x)!=="#").slice(0,6);
  if(shots.length)return shots;
  // No admin screenshots yet (21 Dec 2026): Play Store-style preview row from
  // the item's own cover/logo + its YouTube video thumbnail, so every detail
  // page has a gallery. Admin screenshots replace this automatically.
  const yt=youtubeVideoId(p.youtubeUrl);
  return [...new Set([p.coverUrl,p.logoUrl,yt?`https://img.youtube.com/vi/${yt}/hqdefault.jpg`:""]
    .map(x=>String(x||"").trim()).filter(x=>x&&safeUrl(x)!=="#"))].slice(0,6);
}
function openScreenshotLightbox(shots,start=0,name="Screenshot"){
  let i=start;const ov=document.createElement("div");ov.className="shot-lightbox";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-label",name+" screenshots");
  ov.innerHTML='<button type="button" class="shot-close" aria-label="Close">✕</button><button type="button" class="shot-prev" aria-label="Previous screenshot">‹</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="shot-next" aria-label="Next screenshot">›</button>';
  const img=ov.querySelector("img"),cap=ov.querySelector("figcaption");
  const paint=()=>{img.src=shots[i];img.alt=name+" screenshot "+(i+1);cap.textContent=(i+1)+" / "+shots.length;ov.querySelector(".shot-prev").disabled=shots.length<2;ov.querySelector(".shot-next").disabled=shots.length<2;};
  const close=()=>{document.removeEventListener("keydown",key);ov.remove();};
  const move=d=>{i=(i+d+shots.length)%shots.length;paint();};
  const key=e=>{if(e.key==="Escape")close();if(e.key==="ArrowLeft")move(-1);if(e.key==="ArrowRight")move(1);};
  ov.querySelector(".shot-close").onclick=close;ov.querySelector(".shot-prev").onclick=()=>move(-1);ov.querySelector(".shot-next").onclick=()=>move(1);
  ov.addEventListener("click",e=>{if(e.target===ov)close();});
  let sx=null;ov.addEventListener("pointerdown",e=>sx=e.clientX);ov.addEventListener("pointerup",e=>{if(sx!==null&&Math.abs(e.clientX-sx)>42)move(e.clientX<sx?1:-1);sx=null;});
  document.addEventListener("keydown",key);document.body.append(ov);paint();ov.querySelector(".shot-close").focus();
}
function buildDetailImage(p){
  // Old detail layout: plain cover/logo on the left, info on the right.
  // Screenshots (only if admin added any): Play Store style horizontal row BELOW the cover.
  const wrap=document.createElement("div");wrap.className="detail-media";
  const cover=document.createElement("div");cover.className="detail-cover-wrap";
  const img=document.createElement("img");img.decoding="async";img.fetchPriority="high";img.width=960;img.height=540;
  img.src=(isApp(p)&&p.coverUrl)?p.coverUrl:(p.logoUrl||"/idol-x-panel/idol-x-logo.jpg?v=logo3");
  img.alt=(p.name||"IDOL X PANEL")+" cover";if(isApp(p)&&p.coverUrl)img.className="detail-cover";
  img.onerror=()=>{img.onerror=null;img.src="/idol-x-panel/idol-x-logo.jpg?v=logo3";};
  cover.append(img,statusBadge(p));wrap.append(cover);
  const shots=screenshotsOf(p);
  // Generated Play Store-style previews from the item's OWN cover/logo/YouTube
  // thumbnail only (no third-party screenshots): 3 phone-frame cards.
  const row=document.createElement("div");row.className="shot-row";row.setAttribute("aria-label",(p.name||"Item")+" preview screenshots");
  const hero=shots[0]||"/idol-x-panel/idol-x-logo.jpg?v=logo3";
  const slides=[
    {src:hero,kicker:statusMeta(p).icon+" "+statusMeta(p).label,title:p.name||"IDOL X PANEL",sub:cleanCategory(p)+" · "+versionLabel(p)},
    {src:shots[1]||hero,kicker:"✨ Preview",title:rootLabel(p)+" · "+cleanCategory(p),sub:(p.size?cleanSize(p.size)+" · ":"")+(downloadCounts[p.id]||0)+" downloads · "+ratingLabel(p)},
    {src:shots[2]||shots[1]||hero,kicker:"⬇ Download",title:"Easy Download",sub:"Login → OTP → sponsor → download"}
  ];
  slides.forEach((s,i)=>{
    const b=document.createElement("button");b.type="button";b.className="shot-item shot-generated";b.setAttribute("aria-label","Preview "+(i+1)+": "+s.title);
    const t=document.createElement("img");t.src=s.src;t.alt="";t.loading="lazy";t.decoding="async";t.width=360;t.height=640;t.onerror=()=>{t.onerror=null;t.src="/idol-x-panel/idol-x-logo.jpg?v=logo3";};
    const ov=document.createElement("span");ov.className="shot-overlay";
    const k=document.createElement("small");k.textContent=s.kicker;
    const tt=document.createElement("strong");tt.textContent=s.title;
    const sb=document.createElement("em");sb.textContent=s.sub;
    ov.append(k,tt,sb);b.append(t,ov);
    b.onclick=()=>openScreenshotLightbox(slides.map(x=>x.src),i,p.name||"IDOL X PANEL");
    row.append(b);
  });
  wrap.append(row);
  return wrap;
}
function buildItemInfo(p){
  const rating=reviewStats[p.id],m=statusMeta(p),upd=itemTime(p)?fmtDate(p.updatedAt||p.createdAt):"",tested=p.lastTestedAt?fmtDate(p.lastTestedAt):"";
  const rows=[["Status",m.icon+" "+m.label]];
  rows.push(["Version",versionLabel(p)]);
  if(p.edition)rows.push(["Edition",p.edition]);
  if(p.size)rows.push(["File size",cleanSize(p.size)]);
  if(upd)rows.push(["Update date",upd]);
  if(tested)rows.push(["Last tested",tested]);
  if(p.androidVersion)rows.push(["Android",p.androidVersion]);
  rows.push(["Root",rootLabel(p)]);
  rows.push(["Category",cleanCategory(p)]);
  if(isApp(p)){rows.push(["License",p.license||"Free"]);if(p.packageName||p.package)rows.push(["Package",p.packageName||p.package]);}
  rows.push(["Uploaded by",p.developer||"IDOL X PANEL"]);
  if(downloadCounts[p.id])rows.push(["Downloads",String(downloadCounts[p.id])]);
  if(rating?.count)rows.push(["Rating",`★ ${rating.avg.toFixed(1)} (${rating.count} reviews)`]);
  const sec=document.createElement("section");sec.className="app-detail-sec item-info-sec";
  const h=document.createElement("h2");h.textContent=isApp(p)?"App Information":"Panel Information";sec.append(h);
  const table=document.createElement("div");table.className="app-info-table";
  rows.forEach(([k,v])=>{const r=document.createElement("div");r.className="app-info-row";const kk=document.createElement("span");kk.textContent=k;const vv=document.createElement("b");vv.textContent=v;r.append(kk,vv);table.append(r);});
  sec.append(table);return sec;
}
function openBrokenReport(p){
  if(!auth.currentUser){toast("Report korte age login koro 🔐");location.href="/login?next="+encodeURIComponent(location.pathname+location.search);return;}
  const ov=document.createElement("div");ov.className="pw-overlay report-overlay";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-labelledby","reportTitle");
  ov.innerHTML=`<form class="pw-card report-card"><button type="button" class="report-close" aria-label="Close">✕</button><div class="eyebrow"><i></i> REPORT BROKEN LINK</div><h2 id="reportTitle">Link kaj kortese na?</h2><p class="report-item"></p><label>Problem ki?<select name="reason" required><option value="broken-link">Download link kaj kore na</option><option value="download-failed">Download hoy na / file nai</option><option value="wrong-file">Wrong file ashe</option><option value="password">Password kaj kore na</option><option value="other">Other problem</option></select></label><label>Note (optional)<textarea name="note" maxlength="300" rows="3" placeholder="Ki problem hocche likho..."></textarea></label><p class="pw-msg" role="status"></p><button class="primary-btn full-btn" type="submit">🚨 Report pathao</button></form>`;
  ov.querySelector(".report-item").textContent=p.name||"IDOL X PANEL";
  const form=ov.querySelector("form"),msg=ov.querySelector(".pw-msg"),btn=form.querySelector("[type=submit]");
  const close=()=>ov.remove();ov.querySelector(".report-close").onclick=close;ov.addEventListener("click",e=>{if(e.target===ov)close();});
  form.addEventListener("submit",async e=>{
    e.preventDefault();btn.disabled=true;msg.textContent="Report pathano hocche...";
    try{
      const u=auth.currentUser;
      await setDoc(doc(db,"brokenReports",`${p.id}_${u.uid}`),{panelId:p.id,panelName:String(p.name||"Item").slice(0,100),itemType:isApp(p)?"app":"panel",uid:u.uid,userName:String(u.displayName||"Member").slice(0,80),userEmail:String(u.email||"").slice(0,120),reason:form.reason.value,note:form.note.value.trim().slice(0,300),status:"open",pageUrl:panelUrl(p),createdAt:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true});
      toast("Report peyechi ✅ Admin check korbe.");close();
    }catch(err){console.error(err);msg.textContent="Report pathano jayni. Abar try koro.";btn.disabled=false;}
  });
  document.body.append(ov);form.reason.focus();
}

function hasSealed(p,f){const v=linkVault.get(p.id+":"+f);return !!v&&v!=="ix1."&&!!openSealed(p,f);}
function openSealed(p,f){return safeUrl(vaultDecode(linkVault.get(p.id+":"+f)||"",String(f).startsWith("updateLink:")?"latestUpdateUrl":f));}
function sealSponsor(s){if(s.targetUrl){linkVault.set("sponsor:"+s.id,String(s.targetUrl).startsWith("ix1.")?s.targetUrl:vaultEncode(s.targetUrl,"sponsorUrl"));s.targetUrl="";}return s;}
// Inspect deterrents (bypassable via browser menu / disabling JS): polite
// toast instead of silent failure. Inputs keep normal right-click/paste.
document.addEventListener("contextmenu",e=>{if(e.target.closest("input,textarea,[contenteditable]"))return;e.preventDefault();toast("🔒 IDOL X PANEL — download button diyei download koro");});
document.addEventListener("keydown",e=>{const k=(e.key||"").toLowerCase();const blocked=e.key==="F12"||((e.ctrlKey||e.metaKey)&&e.shiftKey&&["i","j","c"].includes(k))||((e.ctrlKey||e.metaKey)&&k==="u");if(blocked){e.preventDefault();toast("🔒 IDOL X PANEL — download button diyei download koro");}});

// Background music: original generated loop (music-data.js, lazy-loaded only
// after first interaction, ~92KB mp3), low volume, preference remembered.
let bgMusic=null,bgMusicLoading=false;
soundOn=localStorage.getItem("idolx-music")!=="off";
function syncSoundBtn(){$("soundToggle").classList.toggle("muted",!soundOn);$("soundToggle").textContent=soundOn?"♫":"♪";$("soundToggle").setAttribute("aria-pressed",String(soundOn));}
syncSoundBtn();
async function startBgMusic(){
  if(!soundOn||bgMusicLoading)return;
  if(bgMusic){bgMusic.play().catch(()=>{});return;}
  bgMusicLoading=true;
  try{
    const {MUSIC_B64}=await import("./music-data.js");
    const bytes=Uint8Array.from(atob(MUSIC_B64),c=>c.charCodeAt(0));
    bgMusic=new Audio(URL.createObjectURL(new Blob([bytes],{type:"audio/mpeg"})));
    bgMusic.loop=true;bgMusic.volume=0.15;bgMusic.preload="none";
    if(soundOn)await bgMusic.play();
  }catch(e){console.warn("Background music unavailable",e);}
  bgMusicLoading=false;
}
document.addEventListener("pointerdown",()=>startBgMusic(),{once:true});
document.addEventListener("keydown",()=>startBgMusic(),{once:true});
$("soundToggle").addEventListener("click", () => {
  soundOn = !soundOn; localStorage.setItem("idolx-music",soundOn?"on":"off"); syncSoundBtn();
  if(soundOn)startBgMusic();else bgMusic?.pause();
  toast(soundOn ? "Music on ♫" : "Music off");
});
$("year").textContent = new Date().getFullYear();

$("googleLogin").addEventListener("click", () => { location.href = "/login"; });
$("userChip").addEventListener("click", () => { location.href = "/profile"; });
function paintUserStatus(user, verified) {
  const el = $("userStatus"); if (!el || !user) return;
  el.textContent = verified ? "Verified ✅" : "Logged in · Subscribe baki";
  el.classList.toggle("verified", !!verified);
  $("userChip").title = verified
    ? "Logged in + subscribe verified ✅ — tap for profile"
    : "Logged in — subscribe verify baki, tap for profile";
}
onAuthStateChanged(auth, async user => {
  _authReadyResolve(user);
  if(user&&currentDetailId==="__not_found__"&&panels.length)handleDeepLink();
  renderLeaderboard();
  $("googleLogin").classList.toggle("hidden", !!user);
  $("userChip").classList.toggle("hidden", !user);
  if (user) {
    // Instant badge from on-device cache, then confirm from profile doc.
    paintUserStatus(user, cachedSubscribeVerified(user));
    ensureMemberProfile(user).then(async p => {
      const v = !!(p && (p.subscribedVerified || p.subscribe_verified)) || await isSubscribeVerified(user);
      if (auth.currentUser?.uid === user.uid) paintUserStatus(user, v);
    });
    const name=user.displayName||"Account";$("userName").textContent=name.split(" ")[0];
    const ph=$("userPhoto"),ini=$("userInitial");ini.textContent=(name.trim()[0]||"A").toUpperCase();
    if(user.photoURL){ph.src=user.photoURL;ph.classList.remove("hidden");ini.classList.add("hidden");ph.onerror=()=>{ph.classList.add("hidden");ini.classList.remove("hidden");};}else{ph.removeAttribute("src");ph.classList.add("hidden");ini.classList.remove("hidden");}
  }
});

function panelBaseSlug(p){return String(p.name||"panel").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"panel";}
function panelSlug(p){return `${panelBaseSlug(p)}-${String(p.id).slice(0,6).toLowerCase()}`;}
const SITE_BASE=new URL(document.baseURI).pathname.replace(/\/+$/,"");
const SITE_ORIGIN="https://idol-x-panelofficial.pages.dev";
function isApp(p){return p&&p.type==="app";}
function panelPath(p){const base=location.hostname.endsWith(".pages.dev")?"":SITE_BASE;return `${base}/${isApp(p)?"app":"panel"}/${encodeURIComponent(panelSlug(p))}`;}
function panelUrl(p){return `${SITE_ORIGIN}/${isApp(p)?"app":"panel"}/${encodeURIComponent(panelSlug(p))}`;}
async function copyText(t){
  try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(t);return true;}}catch{}
  try{
    const i=document.createElement("textarea");i.value=t;i.setAttribute("readonly","");
    i.style.cssText="position:fixed;top:0;left:0;width:2px;height:2px;opacity:0";
    document.body.append(i);i.focus();i.select();i.setSelectionRange(0,t.length);
    const ok=document.execCommand("copy");i.remove();if(ok)return true;
  }catch{}
  return false;
}
async function sharePanel(p){
  const url=panelUrl(p);
  // User rule: card click = auto-copy immediately, no share sheet, no manual copy.
  if(await copyText(url)){toast("Link copied ✅");return;}
  window.prompt("Copy this link:",url);
}
function openShareMenu(p){
  document.querySelector(".share-overlay")?.remove();
  const url=panelUrl(p);
  const ov=document.createElement("div");ov.className="pw-overlay share-overlay";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-label","Share");
  // Owner rule (23 Dec 2026): share format is "Name - URL" only,
  // no extra brand/"dekho" text.
  const shareText=`${p.name||"IDOL X PANEL"} - ${url}`;
  const links=[
    ["💬 WhatsApp",`https://wa.me/?text=${encodeURIComponent(shareText)}`],
    ["✈️ Telegram",`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent((p.name||"IDOL X PANEL")+" -")}`],
    ["📘 Facebook",`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
    ["𝕏 X / Twitter",`https://twitter.com/intent/tweet?text=${encodeURIComponent((p.name||"IDOL X PANEL")+" -")}&url=${encodeURIComponent(url)}`]
  ];
  ov.innerHTML=`<div class="pw-card share-card"><button class="pw-close" aria-label="Close">✕</button><h2 class="pw-title">Share koro 🔗</h2><p class="pw-sub"></p><div class="share-grid"></div><button type="button" class="primary-btn full-btn share-copy">🔗 Copy Link</button></div>`;
  ov.querySelector(".pw-sub").textContent=p.name||"IDOL X PANEL";
  const grid=ov.querySelector(".share-grid");
  links.forEach(([label,href])=>{const a=document.createElement("a");a.className="secondary-btn share-opt";a.textContent=label;a.href=href;a.target="_blank";a.rel="noopener noreferrer";grid.append(a);});
  if(navigator.share){const b=document.createElement("button");b.type="button";b.className="secondary-btn share-opt";b.textContent="📲 More apps";b.onclick=async()=>{try{await navigator.share({text:shareText});ov.remove();}catch{}};grid.append(b);}
  ov.querySelector(".share-copy").onclick=async()=>{await sharePanel(p);ov.remove();};
  const close=()=>ov.remove();
  ov.querySelector(".pw-close").onclick=close;
  ov.addEventListener("click",e=>{if(e.target===ov)close();});
  document.body.append(ov);
}
// --- Share-link detail view: /panel/<slug> opens ONLY that panel, like a YouTube video link ---
let currentDetailId=null;let currentDetailSlug=null;
// Back navigation (23 Dec 2026): detail Back must return to the list the
// visitor came from (Apps/Panels/Home) with scroll/filter/search intact,
// never dump them on Home. Direct share-link entry seeds its section list
// underneath, so phone Back lands on Apps/Panels, not Home/external.
function listViewFromLocation(){const p=location.pathname.replace(/\/+$/,"");if(p.endsWith("/apps")||location.hash==="#apps")return "apps";if(p.endsWith("/panels")||location.hash==="#panels"||location.hash==="#trendingSection")return "panels";return "home";}
function sectionPath(view){const base=location.hostname.endsWith(".pages.dev")?"":SITE_BASE;return base+(view==="home"?"/":"/"+view);}
try{if("scrollRestoration" in history)history.scrollRestoration="manual";}catch(e){}
let ixRowScroll={};
function saveRowScroll(){ixRowScroll={};document.querySelectorAll(".app-row,.mini-row,.shot-row,.trending-row").forEach((r,i)=>{if(r.scrollLeft)ixRowScroll[(r.id||"row"+i)]=r.scrollLeft;});}
function restoreRowScroll(){document.querySelectorAll(".app-row,.mini-row,.shot-row,.trending-row").forEach((r,i)=>{const v=ixRowScroll[r.id||"row"+i];if(v)r.scrollLeft=v;});}
(function seedDirectDetail(){
  const seg=location.pathname.includes("/app/")?"/app/":location.pathname.includes("/panel/")?"/panel/":null;
  const q=new URLSearchParams(location.search);
  const queryDetail=q.has("app")?"apps":q.has("panel")?"panels":null;
  if(!seg&&!queryDetail)return;
  if(history.state&&history.state.ixDetail)return; // already seeded / SPA entry
  const view=seg==="/app/"?"apps":seg==="/panel/"?"panels":queryDetail;
  const detailUrl=location.pathname+location.search+location.hash;
  try{history.replaceState({view:view,ixScroll:0},"",sectionPath(view));
      history.pushState({ixDetail:true,ixFromList:true,ixSection:view},"",detailUrl);}catch(e){}
})();
const HOME_TITLE="IDOL X PANEL — Free Fire Gaming Panels, Updates & Downloads";
function deepLinkQuery(){
  const q=new URLSearchParams(location.search).get("panel")||new URLSearchParams(location.search).get("app");
  if(q)return q.trim().replace(/\/+$/,"").toLowerCase();
  for(const seg of ["/panel/","/app/"]){
    const _pi=location.pathname.indexOf(seg);
    if(_pi>=0){
      try{return decodeURIComponent(location.pathname.slice(_pi+seg.length)).trim().replace(/\/+$/,"").toLowerCase();}
      catch{return location.pathname.slice(_pi+seg.length).trim().replace(/\/+$/,"").toLowerCase();}
    }
  }
  return "";
}
function findPanelBySlug(q){
  if(!q)return null;
  return panels.find(x=>panelSlug(x)===q||String(x.id).toLowerCase()===q)
      || panels.find(x=>panelBaseSlug(x)===q||panelSlug(x).startsWith(q+"-"))
      || panels.find(x=>q.startsWith(panelBaseSlug(x)+"-"))
      || panels.find(x=>{const tail=q.split("-").pop();return tail.length>=4&&String(x.id).toLowerCase().startsWith(tail);})
      || null;
}
function setPanelMeta(p){
  const set=(sel,val)=>{const el=document.querySelector(sel);if(el&&val)el.setAttribute("content",val);};
  let sd=document.getElementById("detail-schema");
  if(p){
    const app=isApp(p),url=panelUrl(p),name=p.name||(app?"Gaming App":"Free Fire Panel");
    document.title=app?`${name} — Android App Download | IDOL X PANEL`:`${name} — Free Fire Panel Download OB56 | IDOL X PANEL`;
    const raw=String(p.description||p.about||"").replace(/\s+/g," ").trim();
    const d=(raw||`${name} download with working status, version information, ratings and safety warnings on IDOL X PANEL.`).slice(0,160);
    set('meta[property="og:title"]',document.title);set('meta[name="description"]',d);set('meta[property="og:description"]',d);set('meta[name="twitter:title"]',document.title);set('meta[name="twitter:description"]',d);set('meta[property="og:type"]',"website");
    if(p.logoUrl){set('meta[name="twitter:image"]',p.logoUrl);set('meta[property="og:image"]',p.logoUrl);}
    set('meta[property="og:url"]',url);
    const c=document.querySelector('link[rel="canonical"]');if(c)c.href=url;
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(a=>a.href=url);
    if(!sd){sd=document.createElement("script");sd.type="application/ld+json";sd.id="detail-schema";document.head.appendChild(sd);}
    const item={"@type":"SoftwareApplication","name":name,"description":d,"url":url,"applicationCategory":"GameApplication","operatingSystem":"Android","inLanguage":"en","publisher":{"@id":SITE_ORIGIN+"/#organization"}};
    if(p.logoUrl)item.image=p.logoUrl;
    item.softwareVersion=cleanVersion(p.version);
    const upd=p.updatedAt||p.createdAt;const dt=upd&&upd.seconds?new Date(upd.seconds*1000):(upd?new Date(upd):null);
    if(dt&&!isNaN(dt))item.dateModified=dt.toISOString();
    sd.textContent=JSON.stringify({"@context":"https://schema.org","@graph":[item,{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":SITE_ORIGIN+"/"},{"@type":"ListItem","position":2,"name":app?"Gaming Apps":"Free Fire Panels","item":SITE_ORIGIN+(app?"/apps":"/panels")},{"@type":"ListItem","position":3,"name":name,"item":url}]}]});
  }else{
    if(sd)sd.remove();
    document.title=HOME_TITLE;
    set('meta[property="og:title"]',HOME_TITLE);
    set('meta[property="og:url"]',SITE_ORIGIN+"/");
    const c=document.querySelector('link[rel="canonical"]');if(c)c.href=SITE_ORIGIN+"/";
  }
}
function enterDetailMode(){
  document.body.classList.add("panel-detail-mode");
  document.documentElement.classList.add("panel-deep-link","panel-detail-ready");
  document.documentElement.dataset.view="detail";
}
function exitDetailMode(pushHome=true,view="home"){
  closeSponsorModal();
  currentDetailId=null;currentDetailSlug=null;
  document.body.classList.remove("panel-detail-mode","detail-is-app");
  document.documentElement.classList.remove("panel-deep-link","panel-detail-ready");
  const d=$("panelDetail");if(d){d.classList.add("hidden");d.innerHTML="";}
  setPanelMeta(null);
  document.documentElement.dataset.view=view;
  renderTrending();renderApps();renderPersonal();
  setBottomNav(view);if(pushHome){history.pushState({view:view,ixScroll:0},"",sectionPath(view));}
}
function playDownloadFill(link){link.classList.remove("is-filling");void link.offsetWidth;link.classList.add("is-filling");setTimeout(()=>link.classList.remove("is-filling"),950);}


// OTP typing sounds (user, 17 Dec): soft "tuk" key tap per digit,
// success chime / error buzz. WebAudio synthesized, no audio file.
// Respects the site music toggle (soundOn / idolx-music).
let otpAudioCtx=null;
function otpCtx(){
  if(typeof soundOn!=="undefined"&&!soundOn)return null;
  try{
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;
    if(!otpAudioCtx||otpAudioCtx.state==="closed")otpAudioCtx=new AC();
    if(otpAudioCtx.state!=="running")otpAudioCtx.resume().catch(()=>{});
    return otpAudioCtx;
  }catch(e){return null;}
}
function otpTone(freq,dur,type="sine",vol=0.12,delay=0,slideTo=null){
  const ctx=otpCtx();if(!ctx)return;
  try{
    const t0=ctx.currentTime+delay;
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t0);
    if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
    g.gain.setValueAtTime(0.0001,t0);
    g.gain.exponentialRampToValueAtTime(vol,t0+0.008);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(g).connect(ctx.destination);o.start(t0);o.stop(t0+dur+0.02);
  }catch(e){}
}
function otpTap(pos=0){
  // short filtered noise "tuk" + soft body tone, pitch rises per position
  const ctx=otpCtx();if(!ctx)return;
  try{
    const t0=ctx.currentTime;
    const len=Math.max(1,ctx.sampleRate*0.03|0);
    const buf=ctx.createBuffer(1,len,ctx.sampleRate),d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
    const src=ctx.createBufferSource();src.buffer=buf;
    const f=ctx.createBiquadFilter();f.type="bandpass";f.frequency.value=1800+pos*220;f.Q.value=1.1;
    const g=ctx.createGain();g.gain.setValueAtTime(0.16,t0);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.045);
    src.connect(f).connect(g).connect(ctx.destination);src.start(t0);
  }catch(e){}
  otpTone(620+pos*70,0.055,"sine",0.05,0,420+pos*50);
  try{navigator.vibrate&&navigator.vibrate(8);}catch(e){}
}
function otpBack(){otpTone(300,0.06,"sine",0.06,0,210);try{navigator.vibrate&&navigator.vibrate(8);}catch(e){}}
function otpSuccess(){otpTone(784,0.14,"sine",0.11);otpTone(1175,0.22,"sine",0.11,0.11);try{navigator.vibrate&&navigator.vibrate([12,40,18]);}catch(e){}}
function otpError(){otpTone(196,0.18,"square",0.045,0,147);otpTone(147,0.22,"square",0.045,0.13,110);try{navigator.vibrate&&navigator.vibrate([25,50,25]);}catch(e){}}

// ---- Download password gate (OTP style, 15 Dec 2026) ----
async function pwHash(pw){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("idolx:"+pw));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function openPasswordGate(p,onOk){
  if(DOWNLOADS_PAUSED){toast(DOWNLOADS_PAUSED_TEXT);return;}
  document.querySelector(".pw-overlay")?.remove();
  const ov=document.createElement("div");ov.className="pw-overlay";
  ov.innerHTML=`<div class="pw-card" role="dialog" aria-modal="true"><span class="pw-notch"></span><button class="pw-close" aria-label="Close">✕</button><h2 class="pw-title">Let's verify your download</h2><p class="pw-sub">Video te deya 4-digit password-ta dao.<br>It'll auto-verify once entered.<br><b>${(p.name||"").replace(/</g,"&lt;")}</b></p><div class="pw-stage"><div class="pw-boxes">${"<input inputmode='numeric' maxlength='1' aria-label='Password digit'>".repeat(4)}</div><div class="pw-success"><span class="pw-ring"></span><span class="pw-check">✓</span><b>Verified &amp; Secured 🛡️</b></div></div><input class="pw-text hidden" placeholder="Password" autocomplete="off"><p class="pw-msg"></p><button class="primary-btn full-btn pw-verify hidden">Verify & Download ↗</button><small>Password na janle video ta dekho 👀</small></div>`;
  document.body.append(ov);
  const boxes=[...ov.querySelectorAll(".pw-boxes input")],text=ov.querySelector(".pw-text"),msg=ov.querySelector(".pw-msg"),card=ov.querySelector(".pw-card");
  let useText=false;
  boxes.forEach((b,i)=>{b.addEventListener("input",()=>{const had=b.value;b.value=b.value.replace(/[^0-9]/g,"");if(b.value)otpTap(i);if(b.value&&i<3)boxes[i+1].focus();if(boxes.every(x=>x.value))verify();});
    b.addEventListener("keydown",e=>{if(e.key==="Backspace"){otpBack();if(!b.value&&i>0)boxes[i-1].focus();}if(e.key==="Enter")verify();});});
  ov.querySelector(".pw-close").onclick=()=>ov.remove();
  ov.addEventListener("click",e=>{if(e.target===ov)ov.remove();});
  // long-press / toggle for non-4-digit passwords
  const toggle=document.createElement("button");toggle.className="pw-toggle";toggle.textContent="Password 4-digit na? Ekhane likho";toggle.onclick=()=>{useText=!useText;ov.querySelector(".pw-stage").classList.toggle("hidden",useText);text.classList.toggle("hidden",!useText);ov.querySelector(".pw-verify").classList.toggle("hidden",!useText);if(useText)text.focus();};
  card.append(toggle);
  async function verify(){
    const pw=useText?text.value.trim():boxes.map(b=>b.value).join("");
    if(!pw){msg.textContent="Password dao";return;}
    if(await pwHash(pw)===p.downloadPasswordHash){
      otpSuccess();
      boxes.forEach(b=>b.blur());
      card.classList.add("pw-orbit");msg.textContent="Verifying…";msg.style.color="#4ade80";
      // Exact video orbit: boxes gather to a diamond around the centre,
      // rotate together as one group a full turn, then merge into the
      // centre where the green check appears. No side split, no early vanish.
      const stage=ov.querySelector(".pw-stage").getBoundingClientRect();
      const cx=stage.left+stage.width/2, cy=stage.top+stage.height/2, R=54;
      boxes.forEach((b,i)=>{
        const r=b.getBoundingClientRect();
        const sx=(r.left+r.width/2)-cx, sy=(r.top+r.height/2)-cy; // start offset from centre
        const a0=-Math.PI/2+i*Math.PI/2; // top, right, bottom, left
        const frames=[{transform:"translate(0px,0px) rotate(0deg) scale(1)",opacity:1,offset:0}];
        // gather into diamond (0 -> .18)
        frames.push({transform:`translate(${Math.cos(a0)*R-sx}px,${Math.sin(a0)*R-sy}px) rotate(0deg) scale(.92)`,opacity:1,offset:.18});
        // group orbit: full 360deg turn, boxes tilt with the group (.18 -> .78)
        for(let k=1;k<=12;k++){
          const a=a0+k*Math.PI/6;
          frames.push({transform:`translate(${Math.cos(a)*R-sx}px,${Math.sin(a)*R-sy}px) rotate(${k*30}deg) scale(.92)`,opacity:1,offset:.18+.6*k/12});
        }
        // merge into centre (.78 -> 1), fade only at the very end under the check
        frames.push({transform:`translate(${-sx}px,${-sy}px) rotate(360deg) scale(.8)`,opacity:1,offset:.93});
        frames.push({transform:`translate(${-sx}px,${-sy}px) rotate(360deg) scale(.75)`,opacity:0,offset:1});
        b.animate(frames,{duration:2300,easing:"cubic-bezier(.45,.05,.35,1)",fill:"forwards"});
      });
      setTimeout(()=>{card.classList.add("pw-done");ov.querySelector(".pw-title").textContent="Verified successfully";ov.querySelector(".pw-sub").innerHTML="Your download has been verified.";msg.textContent="";},2150);
      setTimeout(()=>{ov.remove();onOk();},2900);
    }else{
      otpError();
      card.classList.remove("pw-shake");void card.offsetWidth;card.classList.add("pw-shake");
      msg.textContent="❌ Wrong password — video-te dekho";msg.style.color="#fda4af";
      boxes.forEach(b=>b.value="");text.value="";(useText?text:boxes[0]).focus();
    }
  }
  ov.querySelector(".pw-verify").onclick=verify;
  text.addEventListener("keydown",e=>{if(e.key==="Enter")verify();else if(e.key==="Backspace")otpBack();else if(e.key.length===1)otpTap(Math.min(text.value.length,3));});
  setTimeout(()=>boxes[0].focus(),80);
}
function wireDownload(link,p,field="downloadUrl"){
  link.removeAttribute("href");link.setAttribute("role","button");link.tabIndex=0;
  if(DOWNLOADS_PAUSED){
    link.textContent=DOWNLOADS_PAUSED_TEXT;link.classList.add("is-paused");link.setAttribute("aria-disabled","true");
    link.addEventListener("click",e=>{e.preventDefault();toast(DOWNLOADS_PAUSED_TEXT);});
    link.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toast(DOWNLOADS_PAUSED_TEXT);}});
    return;
  }
  link.addEventListener("click",()=>playDownloadFill(link));
  if(!hasSealed(p,field)){
    link.addEventListener("click",e=>{e.preventDefault();toast("Download link is not available.");});
    return;
  }
  const assignedSponsor=sponsors.find(item=>item.status==="active"&&Array.isArray(item.panelIds)&&item.panelIds.includes(p.id));
  const fallbackSealed=downloadSponsorSettings.enabled?downloadSponsorSettings.url:"";
  const proceed=async()=>{
    // Login gate re-check (19 Dec audit): every panel/app download path
    // (card, detail old/new/update-history, original APK, latest row)
    // funnels through wireDownload, and the final release re-verifies
    // login so logging out during OTP cannot bypass it.
    if(!(await requireSubscribeForDownload()))return;
    // Decode only here: after OTP verification (or the click itself when
    // the panel has no password), never while rendering the page.
    const targetUrl=openSealed(p,field);
    if(targetUrl==="#"){toast("Download link is not available.");return;}
    const sponsorSealed=assignedSponsor?linkVault.get("sponsor:"+assignedSponsor.id):fallbackSealed;
    const sponsorUrl=sponsorSealed?safeUrl(vaultDecode(sponsorSealed,"sponsorUrl")):"#";
    if(sponsorUrl!=="#"){
      if(pendingDownloadUrl&&!$("downloadSponsorDialog")?.classList.contains("hidden"))return; // already open: no duplicate sponsor tab
      const sponsorWindow=window.open(sponsorUrl,"_blank","noopener,noreferrer");
      if(sponsorWindow){try{sponsorWindow.opener=null;}catch(_){}}
      pendingDownloadUrl=linkVault.get(p.id+":"+field);pendingDownloadField=field;pendingDownloadPanel=p;
      startSponsorCountdown(assignedSponsor?.delaySeconds||downloadSponsorSettings.delaySeconds||4,assignedSponsor?.name||"Sponsor");
    }else{
      recordDownloadEvent(p);window.open(targetUrl,"_blank","noopener,noreferrer");
    }
  };
  // Only change (user, 16 Dec): OTP modal waits until the download button
  // light/line fill animation (.75s in styles.css) fully completes +100ms.
  // Flow order otherwise exactly as before.
  link.addEventListener("click",async e=>{e.preventDefault();if(!(await requireSubscribeForDownload()))return;if(p.downloadPasswordHash)setTimeout(()=>openPasswordGate(p,proceed),850);else proceed();});
  link.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();link.click();}});
}
function buildRating(p,label){
  const rateBtn=document.createElement("button");rateBtn.type="button";rateBtn.className="panel-rate-toggle";
  rateBtn.innerHTML=label?`<span>${label}</span>`:"<span>RATE THIS PANEL</span> <small>Share your rating</small>";
  const rateForm=document.createElement("form");rateForm.className="panel-review-form hidden";
  const stars=document.createElement("select");stars.required=true;stars.setAttribute("aria-label","Rating");for(let n=5;n>=1;n--){const o=document.createElement("option");o.value=String(n);o.textContent=`${n} star${n>1?"s":""}`;stars.append(o);}
  const comment=document.createElement("input");comment.maxLength=500;comment.placeholder="Share a short review (optional)";
  const submit=document.createElement("button");submit.type="submit";submit.className="mini-btn";submit.textContent="Submit review";
  const hint=document.createElement("small");hint.className="field-hint";hint.textContent="Sign in with Google to submit a rating.";
  rateBtn.addEventListener("click",()=>{rateForm.classList.toggle("hidden");rateBtn.setAttribute("aria-expanded",String(!rateForm.classList.contains("hidden")));});
  rateBtn.setAttribute("aria-expanded","false");
  rateForm.addEventListener("submit",async ev=>{ev.preventDefault();if(!auth.currentUser){toast("Please sign in with Google first.");return;}try{const reviewId=`${p.id}_${auth.currentUser.uid}`;await setDoc(doc(db,"panelReviews",reviewId),{panelId:p.id,panelName:p.name||"Panel",rating:Number(stars.value),comment:comment.value.trim(),uid:auth.currentUser.uid,status:"pending",createdAt:serverTimestamp()},{merge:true});recordActivity("review",`Rated ${p.name||"Panel"} ${stars.value}★`,{panelId:p.id,panelName:p.name,detail:comment.value.trim()});if(comment.value.trim())recordActivity("comment",`Commented on ${p.name||"Panel"}`,{panelId:p.id,panelName:p.name,detail:comment.value.trim()});toast("Review submitted for moderation.");rateForm.classList.add("hidden");rateBtn.setAttribute("aria-expanded","false");}catch(err){console.error(err);toast("Could not submit review. Please try again.");}});
  rateForm.append(stars,comment,submit,hint);
  return {rateBtn,rateForm};
}
function openPanel(p,push=true){
  if(push){
    const fromDetail=!!currentDetailId;
    if(!fromDetail){saveRowScroll();try{history.replaceState(Object.assign({},history.state,{view:listViewFromLocation(),ixScroll:window.scrollY}),"",location.pathname+location.search+location.hash);}catch(e){}}
    history.pushState({panel:p.id,ixDetail:true,ixFromList:!fromDetail,ixSection:isApp(p)?"apps":"panels"},"",panelPath(p));
  }
  showPanelDetail(p);
}
function detailBack(p){
  const section=isApp(p)?"apps":"panels";
  if(history.state&&history.state.ixFromList){history.back();return;}
  exitDetailMode(true,section);window.scrollTo({top:0,behavior:"smooth"});
}
// Play Store button only for packages verified live on Google Play
// (checked 23 Dec 2026: each details page returned 200; Mobile Legends
// verified in BD region. 404 excluded: AdGuard, Clean Master, Real Racing 3,
// ES File Explorer, Kiwi Browser, Microsoft Lens + earlier APKPure etc). Apps whose
// package is not listed here (e.g. APKPure, MT Manager, SHAREit,
// Split APKs Installer — Play returned 404) get no Play button,
// even if a playStoreUrl was saved in admin data.
const PLAY_VERIFIED_PACKAGES=new Set(["com.adobe.psmobile","com.ecosia.android","com.adobe.firefly","com.imaginstudio.imagetools.pixellab","com.iudesk.android.photo.editor","com.neuralprisma","com.ai.polyverse.mirror","com.womboai.wombodream","com.handycloset.android.photolayers","com.avcrbt.funimate","com.magisto","com.snowcorp.vita","com.storybeat","com.pexels.app","com.behance.behance","com.adsk.sketchbook","com.brakefield.painter","jp.ne.ibis.ibispaintx.app","com.medibang.android.paint.tablet","org.krita","com.tophatch.concepts","com.vblast.flipaclip","vStudio.Android.Camera360","com.cyworld.camera","com.meitu.makeup","com.caddish_hedgehog.hedgecam2","com.google.android.apps.photosgo","org.fossify.gallery","deckers.thibault.aves","com.kii.safe","com.aspiro.tidal","com.qobuz.music","com.anghami","com.hungama.myplay.activity","com.iloen.melon","com.skysoft.kkbox.android","com.aimp.player","in.krosbits.musicolet","com.rhmsoft.pulsar","code.name.monkey.retromusic","com.Project100Pi.themusicplayer","com.mixvibes.crossdjfree","com.pacemaker","com.mixvibes.remixlive","com.soundtrap.studioapp","com.ovelin.guitartuna","com.bilkon.easypiano","com.tencent.wesing","com.smule.autorap","com.androidrocker.voicechanger","com.openai.chatgpt","com.google.android.apps.bard","com.anthropic.claude","ai.perplexity.app.android","ai.character.app","ai.replika.app","com.grammarly.android.keyboard","com.quillbot.mobile","com.suno.android","com.cliffweitzman.speechify2","com.starryai","com.microsoft.designer","com.figma.mirror","com.bsplayer.bspandroid.free","com.deepseek.chat","ai.x.grok","com.bitstrips.imoji","me.zepeto.main","com.fimo.camera","com.blackmagicdesign.android.blackmagiccam","com.arashivision.insta360akiko","jp.co.canon.ic.cameraconnect","com.nikon.snapbridge.cmru","com.bandcamp.android","com.mixcloud.player","com.audiomack","com.streema.simpleradio","com.jonathanpuckey.radiogarden","com.pandora.android","fm.player","com.podbean.app.podcast","com.genius.android","com.melodis.midomiMusicIdentifier.freemium","com.songsterr","com.bytestorm.artflow","com.pixel.art.coloring.color.number","org.readera","com.flyersoft.moonreader","com.deepl.mobiletranslator","com.microsoft.translator","com.shenyaocn.android.usbcamera","com.reincubate.camo","com.tayasui.sketches","com.thinkyeah.galleryvault","com.google.android.apps.cultural","com.fivehundredpx.viewer","com.memrise.android.memrisecompanion","md.obsidian","com.google.android.apps.chromecast.app","com.kapp.ifont","com.vkontakte.android","ru.ok.android","com.nhn.android.search","com.mewe","com.truthsocial.android.app","com.gettr.gettr","com.rumble.battles","com.nextdoor","com.meetup","com.eventbrite.attendee","com.goodreads","com.letterboxd.letterboxd","co.yellw.yellowapp","com.xiaomi.midrop","com.viki.android","com.vimeo.android.videoapp","com.crunchyroll.crunchyroid","com.yy.hiyo","com.xingin.xhs","com.bilibili.app.in","in.startv.hotstar","com.imvu.mobilecordova","com.lockwoodpublishing.avakinlife","com.clubhouse.app","com.eterno","com.nis.app","com.facebook.talk","network.loki.messenger","org.briarproject.briar.android","io.element.android.x","chat.simplex.app","com.wire","chat.rocket.android","com.mattermost.rn","com.loudtalks","com.rebelvox.voxer","com.google.android.apps.messaging","com.textra","com.p1.chompsms","com.tencent.mobileqq","com.alibaba.android.rimet","com.pinger.textfree","com.adhoclabs.burner","com.hushed.release","com.textmeinc.textme","me.dingtone.app.im","com.rebtel.android","com.juphoon.justalk","com.eyecon.global","app.source.getcontact","gogolook.callgogolook2","com.webascender.callerid","com.callapp.contacts","com.google.android.dialer","com.mobillium.airalo","de.mobileconcepts.cyberghost","com.privateinternetaccess.android","com.ixolit.ipvanish","com.goldenfrog.vyprvpn.app","com.astrill.astrillvpn","com.gaditek.purevpnics","net.torguard.openvpn.client","hideme.android.vpn","com.security.xvpn.z35kb","com.free.vpn.super.hotspot.open","com.fast.free.unblock.secure.vpn","com.simplexsolutionsinc.vpn_unlimited","app.intra","com.celzero.bravedns","org.getlantern.lantern","org.outline.android.client","org.amnezia.vpn","com.wireguard.android","net.openvpn.openvpn","de.blinkt.openvpn","com.tailscale.ipn","com.zerotier.one","com.hidemyass.hidemyassprovpn","org.mozilla.firefox.vpn","com.bitdefender.vpn","com.avira.vpn","com.avg.android.vpn","com.avast.android.vpn","com.symantec.securewifi","com.northghost.touchvpn","com.chrome.beta","com.chrome.dev","com.chrome.canary","org.mozilla.firefox_beta","org.mozilla.fenix","jp.co.fenrir.android.sleipnir","com.mi.globalbrowser.mini","com.mi.globalbrowser","com.heytap.browser","org.adblockplus.browser","com.avast.android.secure.browser","com.avg.android.secure.browser","net.quetta.browser","com.brave.browser_beta","com.sec.android.app.sbrowser.beta","com.google.android.calculator","com.samsung.android.app.notes","com.microsoft.office.onenote","com.google.android.apps.walletnfcrel","com.phonepe.app","com.google.android.apps.nbu.paisa.user","com.amazon.mShop.android.shopping","com.zzkko","com.flipkart.android","com.sec.android.app.shealth","com.adobe.reader","net.one97.paytm","com.contextlogic.wish","com.alibaba.intl.android.apps.poseidon","com.lazada.android","com.meesho.supply","com.google.earth","com.nordvpn.android","com.expressvpn.vpn","com.avast.android.mobilesecurity","com.antivirus","com.symantec.mobilesecurity","tw.mobileapp.qrcode.banner","com.adobe.scan.android","com.socialnmobile.dictapps.notepad.color.note","com.squareup.cash","com.samsung.android.spay","com.ebay.mobile","com.walmart.android","com.myntra.android","com.jumia.android","de.zalando.mobile","com.ubercab.eats","com.application.zomato","in.swiggy.android","net.skyscanner.android.main","com.tripadvisor.tripadvisor","com.tranzmate","ee.mtakso.client","com.grabtaxi.passenger","com.gojek.app","com.didiglobal.passenger","com.olacabs.customer","com.rapido.passenger","com.flightradar24free","com.byjus.thelearningapp","com.fitbit.FitbitMobile","org.iggymedia.periodtracker","org.malwarebytes.antimalware","com.metago.astro","com.wordreference","com.fusionmedia.investing","com.tradingview.tradingviewapp","com.coinbase.android","com.revolut.revolut","com.venmo","com.dd.doordash","com.talabat","com.expedia.bookings","com.hcom.android","com.traveloka.android","com.vedantu.app","com.remind101","com.busuu.android.enc","com.babbel.mobile.android.en","com.atistudios.mondly.languages","com.xiaomi.wearable","com.garmin.android.apps.connectmobile","com.nike.plusgps","com.runtastic.android","com.arena.banglalinkmela.app","com.authy.authy","com.surfshark.vpnclient.android","com.bitdefender.security","nextapp.fx","com.lastpass.lpandroid","com.thegrizzlylabs.geniusscan.free","com.indymobileapp.document.scanner","com.foxit.mobile.pdf.lite","com.xodo.pdf.reader","com.ilovepdf.www","com.anydo","com.google.android.apps.tasks","com.realbyteapps.moneymanagerfree","com.droid4you.application.wallet","com.Splitwise.SplitwiseMobile","com.instacart.client","com.grubhub.android","com.deliveroo.orderapp","org.edx.mobile","com.sololearn","com.getmimo","com.chegg","com.ichi2.anki","com.bdjobs.app","com.amaze.filemanager","com.pickaboo.app","com.othoba.android","com.learnprogramming.codecamp","com.arogga.app","com.supercell.boombeach","com.scopely.monopolygo","com.dreamgames.royalkingdom","net.wooga.junes_journey_hidden_object_mystery_game","com.tripledot.woodoku","com.easybrain.sudoku.android","com.gma.water.sort.puzzle","com.peoplefun.wordcross","com.chess","com.miniclip.soccerstars","eu.nordeus.topeleven.android","com.playdemic.golf.android","com.gameloft.android.ANMP.GloftM5HM","com.madfingergames.deadtrigger2","com.pikpok.dr2.play","com.ninjakiwi.bloonstdbattles","com.my.defense","com.dxx.firenow","com.poncle.vampiresurvivors","com.halfbrick.dantheman","com.halfbrick.jetpackjoyride","com.halfbrick.fruitninja","com.yodo1.crossyroad","com.nintendo.zara","com.nianticlabs.pikmin","com.ludia.jw2","com.bandainamcoent.dblegends_ww","jp.konami.duellinks","com.blizzard.wtcg.hearthstone","com.riotgames.legendsofruneterra","com.riotgames.league.teamfighttactics","com.nvsgames.snap","com.kabam.marvelbattle","com.wb.goog.injustice.brawler2017","com.wb.goog.mkx","com.kitkagames.fallbuddies","com.mkarpenko.worldbox","com.tgc.sky.android","com.miHoYo.bh3global","com.nexon.bluearchive","com.proximabeta.nikke","com.YoStarEN.AzurLane","com.aniplex.fategrandorder.en","com.devsisters.ck","com.netease.eve.en","com.notdoppler.earntodie2","com.hutchgames.rebelracing","zombie.survival.craft.z","com.ea.game.simcitymobile_row","com.merriamwebster","com.movile.playkids.pkxd","com.outfit7.mytalkingtom2","com.outfit7.talkingtomgoldrun","com.disney.emojimatch_goo","com.tinyco.potter","com.amazon.avod.thirdpartyclient","com.hulu.plus","com.wbd.stream","com.peacocktv.peacockandroid","com.cbs.app","com.tubitv","tv.pluto.android","com.plexapp.android","com.dazn","com.espn.score_center","com.july.cricinfo","com.cricbuzz.android","net.aljazeera.english","com.thomsonreuters.reuters","com.guardian","com.nytimes.android","com.bloomberg.android.plus","com.france24.androidapp","com.bskyb.skynews.android","com.overdrive.mobile.android.libby","com.hoopladigital.android","com.scribd.app.reader0","com.blinkslabs.blinkist.android","com.headway.books","bn.ereader","com.tapastic","com.marvel.unlimited","com.yahoo.mobile.client.android.mail","com.box.android","com.dubox.drive","com.clearchannel.iheartradio.controller","tunein.player","fr.neamar.kiss","app.olauncher","com.beforesoft.launcher","ru.execbit.aiolauncher","mega.privacy.android.app","com.menny.android.anysoftkeyboard","ru.yandex.androidkeyboard","com.wunderground.android.weather","com.handmark.expressweather","com.acmeaom.android.myradar","com.google.ar.lens","com.kraken.trade","com.onepassword.android",
"com.picsart.studio","com.adobe.lrmobile","com.canva.editor","com.codeway.wonder","com.bendingspoons.dawn.ai","com.lensa.app","com.lightricks.facetune.free","photo.editor.photoeditor.photoeditorpro","vsin.t16_funny_photo","com.vicman.toonmeapp","com.wemagineai.voila","com.tickettothemoon.gradient.photo","com.snowcorp.epik","com.campmobile.snow","com.snowcorp.soda.android","com.camerasideas.trimmer","com.xvideostudio.videoeditor","com.videoeditorpro.android","vinkle.video.editor","com.tempo.video.edit","com.instagram.basel","com.prism.live","com.streamlabs","com.dolby.dolby234","com.easybrain.make.music","com.agminstruments.drumpadmachine","com.gamestar.perfectpiano","com.yousician.yousician","com.joytunes.simplypiano","com.ultimateguitar.tabs","ai.moises","com.jazarimusic.voloco","me.rapchat.rapchat","com.ntrack.studio.demo","com.hitrolab.audioeditor","ringtone.maker.mp3.cutter.audio","com.herman.ringtone","net.zedge.android","com.backdrops.wallpapers","com.shanga.walli","com.snapchat.android","com.bereal.ft","com.bd.nproject","video.like","com.kwai.video","com.kwai.bulldog","in.mohalla.video","com.eterno.shortvideos","io.chingari.app","in.mohalla.sharechat","com.zing.zalo","com.kakao.talk","com.google.android.apps.googlevoice","com.enflick.android.TextNow","com.talkatone.android","im.thebot.messenger","com.azarlive.android","com.badoo.mobile","com.tinder","com.bumble.app","co.hinge.app","com.okcupid.okcupid","com.pof.android","com.hellotalk","ch.protonvpn.android","com.windscribe.vpn","com.tunnelbear.android","hotspotshield.android.vpn","free.vpn.unblock.proxy.turbovpn","com.psiphon3","net.mullvad.mullvadvpn","com.adguard.vpn","org.torproject.android","org.torproject.torbrowser","com.opera.gx","com.startpage.app","org.mozilla.focus","com.naver.whale","com.mx.browser","com.apusapps.browser","com.google.android.apps.maps","com.pathao.user","com.shohoz.rides","com.daraz.android","com.alibaba.aliexpresshd","com.global.foodpanda.android","com.bikroy","com.rokomari","com.chaldal.poached","com.ubercab","sinet.startup.inDriver","com.booking","com.agoda.mobile.consumer","com.airbnb.android","ctrip.english","com.binance.dev","com.wallet.crypto.trustapp","com.paypal.android.p2pmobile","com.transferwise.android","com.payoneer.android","com.dbbl.mbs.apps.main","bd.com.upay.customer","org.khanacademy.android","org.coursera.android","com.udemy.android","com.microblink.photomath","co.brainly","com.quizlet.quizletandroid","com.google.android.apps.classroom","notion.id","com.ticktick.task","com.microsoft.todos","cc.forestapp","com.strava","com.myfitnesspal.android","com.google.android.apps.fitness","com.getsomeheadspace.android","com.calm.android","com.waze","com.einnovation.temu","com.roblox.client","com.king.candycrushsaga","com.king.candycrushsodasaga","com.playrix.gardenscapes","com.playrix.homescapes","com.playrix.township","com.supercell.hayday","net.peakgames.toonblast","net.peakgames.amy","com.playrix.fishdomdd.gplay","com.smallgiantgames.empires","com.plarium.raidlegends","com.lilithgame.hgame.gp","com.com2us.smon.normal.freefull.google.kr.android.common","com.YoStarEN.Arknights","com.kurogame.wutheringwaves.global","com.HoYoverse.Nap","com.levelinfinite.hotta.gp","com.blizzard.diablo.immortal","com.nianticlabs.pokemongo","jp.pokemon.pokemonunite","com.riotgames.league.wildrift","com.igg.android.lordsmobile","com.lilithgame.roc.gp","com.gof.global","com.gameloft.android.ANMP.GloftA9HM","com.gameloft.android.ANMP.GloftA8HM","com.naturalmotion.customstreetracer2","com.nintendo.zaka","com.sega.sonicdash","com.ChillyRoom.DungeonShooter","com.outfit7.mytalkingtomfree","com.outfit7.mytalkingangela2","com.tocaboca.tocalifeworld","com.nekki.shadowfight3","com.nextwave.wcc3","com.habby.archero","com.olzhas.carparking.multyplayer","com.zuuks.bus.simulator.ultimate","com.proximabeta.aoemobile","com.teslacoilsw.launcher","com.microsoft.launcher","bitpit.launcher","ginlemon.flowerfree","com.actionlauncher.playstore","com.google.android.inputmethod.latin","com.touchtype.swiftkey","com.accuweather.android","com.weather.Weather","com.windyty.android","com.aws.android","bbc.mobile.news.ww","com.cnn.mobile.android.phone","com.mcc.prothomalo","flipboard.app","com.google.android.apps.magazines","com.devhd.feedly","jp.gocro.smartnews.android","com.particlenews.newsbreak","com.medium.reader","wp.wattpad","com.naver.linewebtoon","com.amazon.kindle","com.audible.application","com.google.android.apps.books","com.kobobooks.android","deezer.android.app","com.jio.media.jiobeats","com.gaana","com.afmobi.boomplayer","com.amazon.mp3","com.apple.android.music","com.maxmpz.audioplayer","fm.castbox.audiobook.radio.podcast","au.com.shiftyjelly.pocketcasts","com.bambuna.podcastaddict","com.azure.authenticator","com.google.android.apps.authenticator2","com.x8bit.bitwarden","ch.protonmail.android",
"com.niksoftware.snapseed","com.mxtech.videoplayer.ad","com.alightcreative.motion",
"eu.faircode.netguard","com.frontrow.vlog","com.facebook.katana",
"com.rsupport.mvagent","com.apkmirror.helper.prod","org.zwanoo.android.speedtest",
"com.whatsapp.w4b","org.videolan.vlc","org.mozilla.firefox",
"com.emanuelef.remote_capture","com.rarlab.rar","com.google.android.youtube",
"com.lipinic.ping","com.google.android.apps.nbu.files","com.brave.browser",
"com.lemon.lvoverseas","ru.zdevs.zarchiver","videoeditor.videorecorder.screenrecorder",
"com.dts.freefiremax","moe.shizuku.privileged.api","eu.tsoml.graphicssettings",
"com.hecorat.screenrecorder.free","com.dts.freefireth","org.telegram.messenger",
"com.nexstreaming.app.kinemasterfree","com.internet.speed.meter.lite","by4a.setedit22",
"com.whatsapp","com.zhiliaoapp.musically","com.android.chrome",
"com.arlosoft.macrodroid","com.instagram.android","com.spotify.music",
"cn.wps.moffice_eng","com.HoYoverse.hkrpgoversea","com.Slack",
"com.UCMobile.intl","com.activision.callofduty.shooter","com.adobe.spark.post",
"com.alohamobile.browser","com.alphainventor.filemanager","com.ansangha.drdriving",
"com.appsomniacs.da2","com.bKash.customerapp","com.bandlab.bandlab",
"com.bigwinepot.nwdn.international","com.camerasideas.instashot","com.cloudmosa.puffinFree",
"com.commsource.beautyplus","com.cpuid.cpu_z","com.cxinventor.file.explorer",
"com.cyberlink.actiondirector","com.cyberlink.photodirector","com.cyberlink.powerdirector.DRA140225_01",
"com.cyberlink.youperfect","com.dailymotion.dailymotion","com.discord",
"com.disney.disneyplus","com.dreamgames.royalmatch","com.dropbox.android",
"com.duckduckgo.mobile.android","com.duolingo","com.dvloper.granny",
"com.ea.game.nfs14_row","com.ea.game.pvz2_row","com.ea.gp.fifamobile",
"com.everimaging.photoeffectstudio","com.evernote","com.facebook.lite",
"com.facebook.orca","com.finalwire.aida64","com.fingersoft.hillclimb",
"com.firsttouchgames.dls7","com.ghisler.android.TotalCommander","com.google.android.apps.docs",
"com.google.android.apps.docs.editors.docs","com.google.android.apps.docs.editors.sheets","com.google.android.apps.docs.editors.slides",
"com.google.android.apps.dynamite","com.google.android.apps.photos","com.google.android.apps.tachyon",
"com.google.android.apps.translate","com.google.android.apps.youtube.music","com.google.android.calendar",
"com.google.android.gm","com.google.android.keep","com.gopro.smarty",
"com.handycloset.android.eraser","com.imangi.templerun2","com.imo.android.imoim",
"com.innersloth.spacemafia","com.instagram.barcelona","com.intsig.camscanner",
"com.joeware.android.gpulumera","com.kick.mobile","com.kiloo.subwaysurf",
"com.konasl.nagad","com.levelinfinite.sgameGlobal","com.lightricks.videoleap",
"com.lightx","com.linecorp.b612.android","com.linecorp.foodcam.android",
"com.linkedin.android","com.lonelycatgames.Xplore","com.ludo.king",
"com.magicv.airbrush","com.miHoYo.GenshinImpact","com.microsoft.emmx",
"com.microsoft.office.excel","com.microsoft.office.officehubrow","com.microsoft.office.outlook",
"com.microsoft.office.powerpoint","com.microsoft.office.word","com.microsoft.skydrive",
"com.microsoft.teams","com.miniclip.carrom","com.miniclip.eightballpool",
"com.mt.mtxx.mtxx","com.musixmatch.android.lyrify","com.mycompany.app.soulbrowser",
"com.nekki.shadowfight","com.netflix.mediaclient","com.opera.browser",
"com.opera.mini.native","com.paget96.batteryguru","com.pamsys.lexisaudioeditor",
"com.photogrid.collage.videomaker","com.photoroom.app","com.pinterest",
"com.piriform.ccleaner","com.pixlr.express","com.prequel.app",
"com.pubg.imobile","com.quora.android","com.quvideo.xiaoying",
"com.reddit.frontpage","com.robtopx.geometryjumplite","com.rovio.baba",
"com.sec.android.app.sbrowser","com.shallwaystudio.nodevideo","com.shazam.android",
"com.skgames.trafficrider","com.smule.singandroid","com.sonyliv",
"com.soundcloud.android","com.starmakerinteractive.starmaker","com.supercell.brawlstars",
"com.supercell.clashofclans","com.supercell.clashroyale","com.tencent.ig",
"com.tencent.mm","com.todoist","com.transsion.phoenix",
"com.trello","com.truecaller","com.tumblr",
"com.twitter.android","com.venticake.retrica","com.viber.voip",
"com.vivaldi.browser","com.vsco.cam","com.winzip.android",
"com.wondershare.filmorago","com.xt.retouchoversea","com.yandex.browser",
"flar2.devcheck","im.vector.app","io.faceapp",
"jp.konami.pesam","jp.naver.line.android","mark.via.gp",
"me.pou.app","mobi.mgeek.TunnyBrowser","net.sourceforge.opencamera",
"org.jitsi.meet","org.joa.zipperplus7","org.joinmastodon.android",
"org.thoughtcrime.securesms","org.thunderdog.challegram","pl.solidexplorer2",
"sg.bigo.live","tv.twitch.android.app","us.zoom.videomeetings",
"video.mojo","xyz.blueskyweb.app","com.mobile.legends"]);
function verifiedPlayStoreUrl(u){
  try{
    const url=new URL(String(u||""));
    if(url.hostname!=="play.google.com")return "";
    return PLAY_VERIFIED_PACKAGES.has(url.searchParams.get("id")||"")?url.href:"";
  }catch{return "";}
}
function showPanelDetail(p){
  if(visibilityOf(p)==="private"&&auth.currentUser?.email!==SUBSCRIBE_GATE_ADMIN){showPanelNotFound();return;}
  if(currentDetailId===p.id&&$("panelDetail")&&!$("panelDetail").classList.contains("hidden"))return;
  currentDetailId=p.id;currentDetailSlug=panelBaseSlug(p);
  enterDetailMode();document.body.classList.toggle("detail-is-app",isApp(p));setBottomNav(isApp(p)?"apps":"panels");setPanelMeta(p);recordRecentView(p);renderTrending();renderApps();renderPersonal();
  let d=$("panelDetail");
  if(!d){d=document.createElement("section");d.id="panelDetail";d.className="panel-detail";$("publicMain").prepend(d);}
  d.className="panel-detail";d.innerHTML="";
  const back=document.createElement("button");back.type="button";back.className="secondary-btn detail-back";back.textContent=isApp(p)?"← All apps":"← All panels";
  back.onclick=()=>detailBack(p);
  const img=buildDetailImage(p);
  const eyebrow=document.createElement("div");eyebrow.className="eyebrow detail-eyebrow";
  eyebrow.innerHTML=isApp(p)?"<i></i> APP DETAILS":"<i></i> PANEL DETAILS";
  const h=document.createElement("h1");h.textContent=p.name||"Untitled panel";
  const desc=document.createElement("p");desc.className="detail-desc";
  desc.textContent=p.description||(isApp(p)?"Rare app from IDOL X PANEL.":"Latest panel update from IDOL X PANEL.");
  const meta=document.createElement("p");meta.className="panel-meta";
  const rating=reviewStats[p.id];
  meta.textContent=isApp(p)?[cleanCategory(p),versionLabel(p),cleanSize(p.size),rating?.count?`★ ${rating.avg.toFixed(1)}`:"",downloadCounts[p.id]?`↓ ${downloadCounts[p.id]} downloads`:""].filter(Boolean).join(" · ")
    :`${statusMeta(p).icon} ${statusMeta(p).label} · ${rootLabel(p)} · ${cleanCategory(p).toUpperCase()} · ${versionLabel(p).toUpperCase()}${p.size?" · "+cleanSize(p.size):""}${itemTime(p)?" · Updated "+fmtDate(p.updatedAt||p.createdAt):""} · ↓ ${downloadCounts[p.id]||0} downloads · ${ratingLabel(p)}`;
  const row=document.createElement("div");row.className="detail-actions";
  const updHist=updateHistory(p);const dl=document.createElement("a");dl.className="download-btn";dl.textContent=isApp(p)?"⬇ Download APK ↗":(updHist.length?"⬇ Old Download Link ↗":"Download panel ↗");
  wireDownload(dl,p);
  const share=document.createElement("button");share.type="button";share.className="secondary-btn detail-share";share.textContent="🔗 Share";
  share.onclick=()=>openShareMenu(p);
  const fav=favBtn(p,"secondary-btn detail-fav");fav.textContent=isFav(p)?"❤️ Favorited":"🤍 Favorite";
  const {rateBtn,rateForm}=buildRating(p,isApp(p)?"Rating app":"Rating panel");
  rateBtn.classList.add("detail-rate");
  const reportBtn=document.createElement("button");reportBtn.type="button";reportBtn.className="secondary-btn detail-report";reportBtn.textContent="🚨 Report broken link";reportBtn.onclick=()=>openBrokenReport(p);
  const tgBot=document.createElement("a");tgBot.className="secondary-btn detail-tg-bot";tgBot.href="https://t.me/IdolXPanelBot";tgBot.target="_blank";tgBot.rel="noopener";tgBot.textContent="🤖 Telegram Bot ↗";tgBot.title="Telegram bot diye download koro";
  row.append(dl,tgBot,share,fav,reportBtn,rateBtn,rateForm);
  let extraEl=null,updateInfoEl=null;
  if(updHist.length||(isApp(p)&&hasSealed(p,"originalApkUrl"))||p.updateInfo){
    extraEl=document.createElement("div");extraEl.className="detail-actions app-extra-actions";
    updHist.forEach((e,i)=>{const a=document.createElement("a");const d=fmtDate(e.addedAt);
      if(i===0){a.className="download-btn app-latest-btn";a.textContent=isApp(p)?`⬆ Latest Update${p.version?" "+p.version:""}${d?" · "+d:""} ↗`:`🆕 Updated/New Link${p.version?" "+p.version:""}${d?" · "+d:""} ↗`;a.title="New updated link — eitai use koro";}
      else{a.className="secondary-btn app-old-update-btn";a.textContent=`⬆ Updated Link${d?" · "+d:""} ↗`;a.title="Ager updated link";}
      if(e.info)a.title+=" — "+e.info;
      wireDownload(a,p,e.key);extraEl.append(a);});
    if(isApp(p)&&hasSealed(p,"originalApkUrl")){const a=document.createElement("a");a.className="secondary-btn app-original-btn";a.textContent="📦 Original APK ↗";wireDownload(a,p,"originalApkUrl");extraEl.append(a);}
    const newestInfo=(updHist[0]&&updHist[0].info)||p.updateInfo;
    if(newestInfo){updateInfoEl=document.createElement("p");updateInfoEl.className="detail-desc app-update-info";updateInfoEl.textContent="🆕 "+newestInfo;}
  }
  const socials=document.createElement("div");socials.className="detail-socials social-row";socials.setAttribute("aria-label","IDOL X PANEL social channels");
  [["YouTube","▶","https://www.youtube.com/@IdolXPanelOfficial"],["WhatsApp Channel","✆","https://whatsapp.com/channel/0029Vb99Lg81CYoOeeqVAu1Q"],["Instagram","◎","https://www.instagram.com/idol_x_panel"],["Telegram","✈","https://t.me/IDOLx_PANEL"],["Telegram Bot","🤖","https://t.me/IdolXPanelBot"]].forEach(([label,icon,href])=>{const a=document.createElement("a");a.href=href;a.target="_blank";a.rel="noopener";a.setAttribute("aria-label",label);a.title=label;a.textContent=icon;socials.append(a);});
  const follow=document.createElement("p");follow.className="detail-follow";follow.textContent="Follow IDOL X PANEL for new panels & updates:";
  const topbar=document.createElement("div");topbar.className="detail-topbar";topbar.append(back,eyebrow);
  const info=document.createElement("div");info.className="detail-info";info.append(topbar,h,desc,meta);
  if(extraEl&&!isApp(p)&&updHist.length)info.append(extraEl); // Updated/New first, history, Old below
  info.append(row);
  if(extraEl&&!(!isApp(p)&&updHist.length))info.append(extraEl);
  if(updateInfoEl)info.append(updateInfoEl);
  const legal=document.createElement("p");legal.className="detail-disclaimer"+(isApp(p)?" app-disclaimer":"");legal.textContent=isApp(p)?"All app names, logos and trademarks belong to their respective owners. IDOL X PANEL is not affiliated with or endorsed by them; files are provided for user convenience. Owners may request removal via our ":"IDOL X PANEL is an independent fan community, not affiliated with or endorsed by Garena, Free Fire, or any app/game owner. All names, logos and trademarks belong to their respective owners.";const dmca=document.createElement("a");dmca.href="/dmca";dmca.textContent=isApp(p)?"DMCA page":" Copyright / takedown requests";legal.append(dmca);if(isApp(p))legal.append(document.createTextNode(" and it will be removed promptly."));
  info.append(follow,socials,legal);
  d.append(img,info);
  const ytId=youtubeVideoId(p.youtubeUrl);
  if(ytId){
    const vsec=document.createElement("section");vsec.className="app-detail-sec yt-video-sec";
    const vh=document.createElement("h2");vh.textContent="▶ Watch Video";vsec.append(vh);
    const wrap=document.createElement("div");wrap.className="yt-embed";
    const frame=document.createElement("iframe");
    frame.src=`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`;
    frame.title=`${p.name||"IDOL X PANEL"} — YouTube video`;
    frame.loading="lazy";frame.allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen=true;frame.referrerPolicy="strict-origin-when-cross-origin";
    wrap.append(frame);vsec.append(wrap);
    const watch=document.createElement("a");watch.className="secondary-btn yt-watch-btn";
    watch.textContent="▶ Watch on YouTube ↗";
    watch.href=`https://www.youtube.com/watch?v=${ytId}`;watch.target="_blank";watch.rel="noopener noreferrer";
    vsec.append(watch);d.append(vsec);
  }
  d.append(buildItemInfo(p));
  if(isApp(p)){
    // APKPure-style app detail: About + App Information + store links (only real filled data).
    const aboutText=(p.about||"").trim();
    if(aboutText||p.updateInfo){
      const sec=document.createElement("section");sec.className="app-detail-sec";
      const sh=document.createElement("h2");sh.textContent=`About ${p.name||"this app"}`;sec.append(sh);
      if(aboutText){const ap=document.createElement("p");ap.className="app-about-text";ap.textContent=aboutText;sec.append(ap);}
      d.append(sec);
    }
    if(p.updateInfo){
      const wsec=document.createElement("section");wsec.className="app-detail-sec";
      const wh=document.createElement("h2");wh.textContent="What's New";wsec.append(wh);
      const wp=document.createElement("p");wp.className="app-about-text";wp.textContent=p.updateInfo;wsec.append(wp);
      d.append(wsec);
    }
    const stores=[["▶ Available on Google Play Store",verifiedPlayStoreUrl(p.playStoreUrl)],["🍎 Available on App Store",p.appStoreUrl]]
      .filter(([,u])=>safeUrl(u)!=="#");
    if(stores.length){
      const ssec=document.createElement("section");ssec.className="app-detail-sec app-store-links";
      stores.forEach(([label,u])=>{const a=document.createElement("a");a.className="secondary-btn app-store-btn";
        a.textContent=label+" ↗";a.href=safeUrl(u);a.target="_blank";a.rel="noopener noreferrer";ssec.append(a);});
      d.append(ssec);
    }
    const related=panels.filter(x=>isPublicItem(x)&&isApp(x)&&x.id!==p.id&&panelBaseSlug(x)!==panelBaseSlug(p))
      .sort((a,b)=>((downloadCounts[b.id]||0)-(downloadCounts[a.id]||0))||(appTime(b)-appTime(a))).slice(0,12);
    if(related.length){
      const rsec=document.createElement("section");rsec.className="app-detail-sec";
      const rh=document.createElement("h2");rh.textContent="Popular Apps";rsec.append(rh);
      const rrow=document.createElement("div");rrow.className="app-row";
      related.forEach(x=>rrow.append(buildAppTile(x)));
      rsec.append(rrow);d.append(rsec);
    }
  }
  if(!isApp(p)){
    const toks=new Set(panelBaseSlug(p).split("-").filter(t=>t.length>2));
    const relScore=x=>panelBaseSlug(x).split("-").filter(t=>toks.has(t)).length*10+(x.category===p.category?5:0)+Math.min(5,(downloadCounts[x.id]||0)/20)+(statusOf(x)==="working"?1:0);
    const rel=panels.filter(x=>isPublicItem(x)&&!isApp(x)&&x.id!==p.id&&panelBaseSlug(x)!==panelBaseSlug(p))
      .sort((a,b)=>relScore(b)-relScore(a)).slice(0,8);
    if(rel.length){
      const rsec=document.createElement("section");rsec.className="app-detail-sec related-sec";
      const rh=document.createElement("h2");rh.textContent="Related Panels";rsec.append(rh);
      const rrow=document.createElement("div");rrow.className="app-row";
      rel.forEach(x=>rrow.append(buildAppTile(x)));
      rsec.append(rrow);d.append(rsec);
    }
  }
  document.documentElement.style.scrollBehavior="auto";window.scrollTo({top:0,behavior:"instant"});requestAnimationFrame(()=>{document.documentElement.style.scrollBehavior="";});
}
function showPanelNotFound(){
  currentDetailId="__not_found__";
  enterDetailMode();setBottomNav(location.pathname.includes("/app/")?"apps":"panels");setPanelMeta(null);
  document.title="Panel not found — IDOL X PANEL";
  let d=$("panelDetail");
  if(!d){d=document.createElement("section");d.id="panelDetail";$("publicMain").prepend(d);}
  d.className="panel-detail panel-not-found";d.innerHTML="";
  const h=document.createElement("h1");h.textContent="Panel not found";
  const desc=document.createElement("p");desc.className="detail-desc";
  desc.textContent="This panel link may be old or the panel was removed. Browse the latest panels instead.";
  const back=document.createElement("button");back.className="primary-btn";back.textContent="← See all panels";
  back.onclick=()=>{if(history.state&&history.state.ixFromList)history.back();else{exitDetailMode(true,location.pathname.includes("/app/")?"apps":"panels");window.scrollTo({top:0,behavior:"smooth"});}};
  d.append(h,desc,back);
  document.documentElement.style.scrollBehavior="auto";window.scrollTo({top:0,behavior:"instant"});requestAnimationFrame(()=>{document.documentElement.style.scrollBehavior="";});
}
function handleDeepLink(ev){
  const q=deepLinkQuery();
  if(!q){
    if(currentDetailId){
      const view=(ev&&ev.state&&ev.state.view)||listViewFromLocation();
      const y=ev&&ev.state&&typeof ev.state.ixScroll==="number"?ev.state.ixScroll:null;
      exitDetailMode(false,view);
      requestAnimationFrame(()=>{restoreRowScroll();if(y!==null)window.scrollTo({top:y,behavior:"auto"});});
    }
    return;
  }
  if(!panels.length)return; // still loading: early <html> class keeps the list hidden
  const p=findPanelBySlug(q);
  if(p&&visibilityOf(p)==="private"&&!auth.currentUser){Promise.race([authReady,new Promise(r=>setTimeout(r,3500))]).then(()=>{if(deepLinkQuery()===q)showPanelDetail(p);});return;}
  if(p)showPanelDetail(p);else if(currentDetailId!=="__not_found__")showPanelNotFound();
}
window.addEventListener("popstate",handleDeepLink);
// Nav anchors point at sections hidden in detail mode: leave detail first, then scroll.
document.addEventListener("click",e=>{
  if(!document.body.classList.contains("panel-detail-mode"))return;
  const a=e.target.closest('a[href^="#"]');if(!a)return;
  const target=document.querySelector(a.getAttribute("href"));
  if(!target)return;
  e.preventDefault();exitDetailMode(true);
  target.scrollIntoView({behavior:"smooth"});
});
function safeUrl(value) {
  try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) ? u.href : "#"; }
  catch { return "#"; }
}
function youtubeVideoId(v){
  const s=String(v||"").trim();if(!s)return "";
  const m=s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/);
  if(m)return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s)?s:"";
}
function ytBadge(p){
  if(!youtubeVideoId(p.youtubeUrl))return null;
  const b=document.createElement("span");b.className="yt-badge";b.textContent="▶";b.title="Video ache — click kore dekho";b.setAttribute("aria-label","Has video");
  return b;
}
function renderSponsorShowcase() {
  const section = $("sponsorShowcase"), track = $("sponsorLogoTrack");
  if (!section || !track) return;
  const active = sponsors.filter(s => s.status === "active" && safeUrl(s.logoUrl) !== "#" && linkVault.has("sponsor:"+s.id));
  track.replaceChildren(); section.classList.toggle("hidden", active.length === 0);
  if (!active.length) return;
  // Duplicate once for a seamless marquee; each logo remains a normal accessible link.
  [...active, ...active].forEach((sponsor, index) => {
    const link = document.createElement("a"); link.className = "sponsor-logo-card";
    link.rel = "sponsored nofollow noopener noreferrer"; link.setAttribute("role","button"); link.tabIndex=0; link.addEventListener("click",e=>{e.preventDefault();const u=safeUrl(vaultDecode(linkVault.get("sponsor:"+sponsor.id)||"","sponsorUrl"));if(u!=="#")window.open(u,"_blank","noopener,noreferrer");});
    link.setAttribute("aria-label", `Visit ${sponsor.name || "sponsor"}`);
    const media = sponsor.mediaType === "video" ? document.createElement("video") : document.createElement("img"); media.src = safeUrl(sponsor.logoUrl); media.alt = sponsor.name || "Sponsor logo"; media.referrerPolicy = "no-referrer"; if(media.tagName==="IMG"){media.loading="lazy";media.decoding="async";}
    if (sponsor.mediaType === "video") { media.autoplay = true; media.muted = true; media.loop = true; media.playsInline = true; media.preload = "metadata"; } else { media.loading = index < active.length ? "eager" : "lazy"; }
    const name = document.createElement("span"); name.textContent = sponsor.name || "Sponsor";
    link.append(media,name); track.append(link);
  });
  track.style.setProperty("--sponsor-count", active.length);
}

// --- Panel tabs: All / Latest / Trending genuinely change the list ---
// All = every panel (sort dropdown applies) · Latest = newest 12, newest first
// Trending = most downloaded first (rating breaks ties), rank badges shown.
const LATEST_LIMIT = 12;
let renderToken = 0;
function panelTime(p){
  const c=p.createdAt;
  if(!c)return 0;
  if(typeof c.toMillis==="function")return c.toMillis();
  if(typeof c.seconds==="number")return c.seconds*1000;
  const t=new Date(c).getTime();return Number.isFinite(t)?t:0;
}
function tabMeta(){
  return {
    all:{title:'🎮 Free Fire <span>Panels</span>',sub:"Only Free Fire panels here — headshot, guild glory & latest updates.",label:"all panels"},
    latest:{title:'🎮 Latest <span>Panels</span>',sub:"Newest panels first — fresh updates on top.",label:"latest panels"},
    trending:{title:'🎮 Trending <span>Panels</span>',sub:"Most downloaded panels first — community favourites.",label:"trending panels"}
  }[activeFilter]||{title:'All <span>Panels</span>',sub:"Every panel in one place — pick your favourite.",label:"all panels"};
}
function syncTabUI(){
  document.querySelectorAll(".filter[data-filter]").forEach(x=>{
    const on=x.dataset.filter===activeFilter;
    x.classList.toggle("active",on);x.setAttribute("aria-selected",String(on));
  });
  const meta=tabMeta(),t=$("panelSectionTitle"),sub=$("panelSectionSub");
  if(panelSearchQuery){
    const label=panelSearchQuery.split("|")[0].trim();
    if(t)t.innerHTML=`🔍 <span></span> Panels`;
    if(t)t.querySelector("span").textContent=label.toUpperCase();
    if(sub)sub.textContent=`"${label}" related sob panel ekhane — banner theke eshecho.`;
  }else{
    if(t)t.innerHTML=meta.title;
    if(sub)sub.textContent=meta.sub;
  }
}
const panelSearchQuery=(new URLSearchParams(location.search).get("q")||"").trim();
function sortedPanels(){
  const category=$("categoryFilter")?.value||"all";const status=$("statusFilter")?.value||"all";
  const terms=panelSearchQuery.toLowerCase().split("|").map(s=>s.trim()).filter(Boolean);
  let shown=panels.filter(p=>isPublicItem(p)&&!isApp(p)).filter(p=>{
    if(category!=="all"&&cleanCategory(p)!==category)return false;
    if(status!=="all"&&statusOf(p)!==status)return false;
    if(!terms.length)return true;
    const hay=`${p.name||""} ${p.description||""} ${p.category||""} ${p.version||""} ${p.size||""} ${statusMeta(p).label} ${rootLabel(p)}`.toLowerCase();
    return terms.some(term=>hay.includes(term));
  });
  const byNewest=(a,b)=>panelTime(b)-panelTime(a);
  if(activeFilter==="latest"){
    shown.sort(byNewest);
    shown=shown.slice(0,LATEST_LIMIT);
  }else if(activeFilter==="trending"){
    shown.sort((a,b)=>((downloadCounts[b.id]||0)-(downloadCounts[a.id]||0))
      ||((reviewStats[b.id]?.avg||0)-(reviewStats[a.id]?.avg||0))
      ||((reviewStats[b.id]?.count||0)-(reviewStats[a.id]?.count||0))
      ||byNewest(a,b));
  }else{
    const sortMode=$("sortFilter")?.value||"newest";
    shown.sort((a,b)=>sortMode==="popular"?((downloadCounts[b.id]||0)-(downloadCounts[a.id]||0)||byNewest(a,b))
      :sortMode==="rated"?((reviewStats[b.id]?.avg||0)-(reviewStats[a.id]?.avg||0)||byNewest(a,b))
      :sortMode==="oldest"?(panelTime(a)-panelTime(b)):sortMode==="updated"?(itemTime(b)-itemTime(a)||byNewest(a,b)):sortMode==="name"?String(a.name||"").localeCompare(String(b.name||""))
      :byNewest(a,b));
  }
  return shown;
}
function fallbackThumb(p){
  // Beautiful generated cover (never initials): purple/gold art, big name.
  const name=String(p.name||"Idol X Panel").trim();
  let h=0;for(const c of name)h=(h*31+c.charCodeAt(0))%360;
  const el=document.createElement("span");el.className="fallback-thumb";
  el.style.setProperty("--fh",String(255+(h%70)));
  el.innerHTML=`<i class="ft-glow"></i><span class="ft-badge">🎮</span><small class="ft-name"></small><em class="ft-brand">IDOL X PANEL</em>`;
  el.querySelector(".ft-name").textContent=name.length>42?name.slice(0,41)+"…":name;
  return el;
}
function buildPanelCard(p,index){
  const card=document.createElement("article");card.className="panel-card card-enter"+(isApp(p)?" app-card":"");
  card.style.setProperty("--i",String(Math.min(index,11)));
  const image=document.createElement("div");image.className="panel-image";
  const _yt=youtubeVideoId(p.youtubeUrl);const realThumb=p.coverUrl||p.logoUrl||(_yt?`https://img.youtube.com/vi/${_yt}/hqdefault.jpg`:"");
  if(realThumb){const img=document.createElement("img");img.src=realThumb;img.alt="";img.loading="lazy";img.decoding="async";img.width=512;img.height=512;img.onerror=()=>img.replaceWith(fallbackThumb(p));image.append(img);}
  else image.append(fallbackThumb(p));
  if(!isApp(p)){const tag=document.createElement("span");tag.className="panel-tag";tag.textContent=cleanCategory(p);image.append(tag);}
  const badge=statusBadge(p);
  if(isApp(p)){badge.classList.add("status-badge-inline","app-status-badge");card.append(favBtn(p,"fav-btn app-fav-btn"));}
  else image.append(badge,favBtn(p));
  const yb=ytBadge(p);if(yb)image.append(yb);
  if(activeFilter==="trending"&&!isApp(p)){
    const rank=document.createElement("span");rank.className="panel-rank";
    rank.textContent=`#${index+1} 🔥 ${downloadCounts[p.id]||0}`;image.append(rank);
  }else if(activeFilter==="latest"&&index<3&&!isApp(p)){
    const rank=document.createElement("span");rank.className="panel-rank panel-rank-new";
    rank.textContent=index===0?"🆕 NEWEST":"🆕 NEW";image.append(rank);
  }
  const body=document.createElement("div");body.className="panel-card-body";
  if(isApp(p))body.append(badge);
  const title=document.createElement("h3");title.textContent=p.name||(isApp(p)?"Untitled app":"Untitled panel");
  const catLine=document.createElement("div");catLine.className="app-cat-line";catLine.textContent=isApp(p)?cleanCategory(p):"";
  const desc=document.createElement("p");desc.textContent=p.description||(isApp(p)?"Rare app from IDOL X PANEL.":"Latest panel update from IDOL X PANEL.");
  const meta=document.createElement("div");meta.className="panel-meta";
  const version=document.createElement("span");version.textContent=versionLabel(p).toUpperCase()+(p.size?` · ${cleanSize(p.size)}`:"");
  const date=document.createElement("span");date.textContent=fmtDate(p.createdAt)||"NEW";
  meta.append(version,date);
  const link=document.createElement("a");link.className="download-btn";link.textContent=isApp(p)?"Download app  ↗":"Download panel  ↗";
  wireDownload(link,p);
  const facts=document.createElement("div");facts.className="item-facts";facts.textContent=itemFacts(p);facts.title=facts.textContent;
  const metric=document.createElement("div");metric.className="panel-rating-meta";metric.textContent=isApp(p)?([versionLabel(p),cleanSize(p.size)].filter(Boolean).join(" · ")):`↓ ${downloadCounts[p.id]||0} downloads · ${ratingLabel(p)}`;
  const {rateBtn,rateForm}=buildRating(p);
  const shareBtn=document.createElement("button");shareBtn.type="button";shareBtn.className="panel-share-btn";shareBtn.textContent="🔗";shareBtn.title="Copy / Share link";shareBtn.setAttribute("aria-label","Copy share link");shareBtn.onclick=()=>sharePanel(p);
  card.style.cursor="pointer";card.setAttribute("role","link");card.tabIndex=0;card.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target===card)openPanel(p);});card.setAttribute("aria-label","Open "+(p.name||"item"));
  card.addEventListener("click",e=>{if(e.target.closest("a,button,input,select,textarea,label,.rate-form"))return;openPanel(p);});
  card.id="panel-"+panelSlug(p);
  if(isApp(p)){const chips=document.createElement("div");chips.className="app-chips";[statusMeta(p).icon+" "+statusMeta(p).label,rootLabel(p)].forEach(t=>{const c=document.createElement("span");c.className="app-chip";c.textContent=t;chips.append(c);});
    if(p.updateInfo){const u=document.createElement("p");u.className="app-update-info";u.textContent="🆕 "+p.updateInfo;body.append(title,catLine,desc,u,meta,chips,facts,metric,link,shareBtn,rateBtn,rateForm);}
    else body.append(title,catLine,desc,meta,chips,facts,metric,link,shareBtn,rateBtn,rateForm);}
  else body.append(title,catLine,desc,meta,facts,metric,link,shareBtn,rateBtn,rateForm);
  card.append(image,body);
  return card;
}
function render(animate=false){
  const grid=$("panelGrid");if(!grid)return;
  if(!panelsLoaded){if(!grid.querySelector(".skeleton-card"))grid.innerHTML=skeletonHTML();return;}
  syncTabUI();
  const shown=sortedPanels();
  const meta=tabMeta(),count=$("resultCount");
  const visible=shown.slice(0,panelVisible);
  if(count)count.textContent=panels.length?`Showing ${visible.length} of ${shown.length} panels · ${meta.label}`:"";
  $("emptyState").classList.toggle("hidden",shown.length!==0||panels.filter(p=>isPublicItem(p)&&!isApp(p)).length===0);
  const swap=()=>{
    const frag=document.createDocumentFragment();
    visible.forEach((p,i)=>frag.append(buildPanelCard(p,i)));
    grid.replaceChildren(frag);
    document.getElementById("panelLoadMore")?.remove();
    if(shown.length>visible.length)grid.after(loadMoreBtn("panelLoadMore",`Load More Panels (${shown.length-visible.length} more) ↓`,()=>{panelVisible+=PAGE_SIZE;render();}));
  };
  const token=++renderToken;
  const reduce=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(animate&&!reduce&&grid.querySelector(".panel-card")){
    // Keep old cards visible (never a black gap), gently dip, then swap + stagger in.
    grid.style.minHeight=grid.offsetHeight+"px";
    grid.classList.add("grid-switching");
    setTimeout(()=>{
      if(token!==renderToken)return;
      swap();
      requestAnimationFrame(()=>{grid.classList.remove("grid-switching");
        setTimeout(()=>{if(token===renderToken)grid.style.minHeight="";},480);});
    },150);
  }else{
    grid.classList.remove("grid-switching");grid.style.minHeight="";
    swap();
  }
}
$("categoryFilter")?.addEventListener("change",()=>{panelVisible=PAGE_SIZE;render(true);});
$("statusFilter")?.addEventListener("change",()=>{panelVisible=PAGE_SIZE;render(true);});
$("sortFilter")?.addEventListener("change",()=>{panelVisible=PAGE_SIZE;
  // Manual sort = back to the All view so tab + dropdown never contradict.
  if(activeFilter!=="all"){activeFilter="all";}
  render(true);
});
$("filterRow").addEventListener("click",e=>{
  const btn=e.target.closest("[data-filter]");if(!btn)return;
  if(btn.dataset.filter===activeFilter)return;
  activeFilter=btn.dataset.filter;panelVisible=PAGE_SIZE;
  const sort=$("sortFilter");
  if(sort)sort.value=activeFilter==="trending"?"popular":"newest";
  render(true);
});
function trackAdEvent(eventName, ad, position) {
  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, { ad_name: ad?.name || "Google AdSense", ad_position: position || "unknown", ad_provider: ad ? "direct" : "adsense" });
  }
}
function isAdInDateRange(ad) {
  const today = new Date();
  const localToday = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  return (!ad.startDate || ad.startDate <= localToday) && (!ad.endDate || ad.endDate >= localToday);
}

// --- Home banner slider (16 Dec 2026): defaults + admin overrides stored as
// advertisements docs with position="banner_slider" (existing public-read /
// admin-write collection; no Firestore rules change). Admin edit wins by
// bannerKey; status "inactive" hides that banner; priority = order. ---
const DEFAULT_BANNERS=[
 {bannerKey:"welcome",theme:"welcome",icon:"X",kicker:"WELCOME",name:"IDOL X PANEL",subtitle:"Free Fire Panel & Gaming Tech Hub",buttonText:"Explore Panels →",targetUrl:"/panels",imageUrl:"/banners/welcome.svg?v=2",priority:1,status:"active"},
 {bannerKey:"ob56",theme:"ob56",icon:"🔥",kicker:"NEW UPDATE",name:"OB56 PANELS",subtitle:"Latest Headshot Panels & Mod APK",buttonText:"Download Now →",targetUrl:"/panels?q=OB56%7COB55%7Cv55",imageUrl:"/banners/ob56.svg?v=2",priority:2,status:"active"},
 {bannerKey:"glory",theme:"glory",icon:"🤖",kicker:"GUILD GLORY",name:"GUILD GLORY BOT",subtitle:"Free & Pro Glory Bots",buttonText:"Use Bot →",targetUrl:"/panels?q=glory",imageUrl:"/banners/glory.svg?v=2",priority:3,status:"active"},
 {bannerKey:"whatsapp",theme:"whatsapp",icon:"💬",kicker:"JOIN US",name:"WHATSAPP CHANNEL",subtitle:"Daily Updates, Keys & Passwords First",buttonText:"Join Channel →",targetUrl:"https://whatsapp.com/channel/0029Vb99Lg81CYoOeeqVAu1Q",imageUrl:"/banners/whatsapp.svg?v=2",priority:4,status:"active"},
 {bannerKey:"instagram",theme:"instagram",icon:"📸",kicker:"FOLLOW US",name:"INSTAGRAM",subtitle:"@idol_x_panel — Reels & Updates Daily",buttonText:"Follow Now →",targetUrl:"https://www.instagram.com/idol_x_panel",imageUrl:"/banners/instagram.svg?v=2",priority:5,status:"active"},
 {bannerKey:"telegram",theme:"telegram",icon:"✈️",kicker:"JOIN US",name:"TELEGRAM",subtitle:"@IDOLx_PANEL — Fast Updates & Files",buttonText:"Join Telegram →",targetUrl:"https://t.me/IDOLx_PANEL",imageUrl:"/banners/telegram.svg?v=2",priority:6,status:"active"},
 {bannerKey:"youtube",theme:"youtube",icon:"▶️",kicker:"SUBSCRIBE",name:"YOUTUBE",subtitle:"IDOL X PANEL — Panels & Documentary",buttonText:"Subscribe Now →",targetUrl:"https://www.youtube.com/@IdolXPanelOfficial",imageUrl:"/banners/youtube.svg?v=2",priority:7,status:"active"}
];
let bannerIndex=0,bannerTimer=null,bannerSignature="",bannerCount=0;
function bannerLink(value){
  const v=String(value||"").trim();
  if(/^\/[^\/]/.test(v)||v==="/")return v;
  try{const u=new URL(v);return["https:","http:"].includes(u.protocol)?u.href:"#";}catch{return"#";}
}
function bannerImage(value){
  const v=String(value||"").trim();
  if(/^data:image\/(png|jpe?g|webp|gif);base64,/.test(v))return v;
  return bannerLink(v)==="#"?"":bannerLink(v);
}
function mergedBanners(){
  const overrides=new Map(advertisements.filter(a=>a.position==="banner_slider").map(a=>[a.bannerKey||a.id,a]));
  const merged=DEFAULT_BANNERS.map(d=>({...d,...(overrides.get(d.bannerKey)||{}),bannerKey:d.bannerKey}));
  overrides.forEach((a,key)=>{if(!DEFAULT_BANNERS.some(d=>d.bannerKey===key))merged.push({theme:"welcome",icon:"✦",kicker:"FEATURED",buttonText:"Open →",...a,bannerKey:key});});
  return merged.filter(b=>b.status!=="inactive"&&isAdInDateRange(b)&&bannerLink(b.targetUrl)!=="#")
    .sort((a,b)=>(Number(a.priority)||99)-(Number(b.priority)||99));
}
function bannerGo(i){
  if(!bannerCount)return;
  bannerIndex=((i%bannerCount)+bannerCount)%bannerCount;
  const track=$("bannerTrack");if(track)track.style.transform=`translateX(-${bannerIndex*100}%)`;
  document.querySelectorAll("#bannerDots .banner-dot").forEach((d,j)=>{d.classList.toggle("on",j===bannerIndex);d.setAttribute("aria-selected",String(j===bannerIndex));});
}
function bannerAuto(){
  clearInterval(bannerTimer);
  if(bannerCount<2||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  bannerTimer=setInterval(()=>{if(!document.hidden)bannerGo(bannerIndex+1);},3200);
}
function renderBannerSlider(){
  const wrap=$("bannerSliderWrap"),track=$("bannerTrack"),dots=$("bannerDots");
  if(!wrap||!track||!dots)return;
  const banners=mergedBanners();
  const sig=JSON.stringify(banners.map(b=>[b.bannerKey,b.name,b.kicker,b.subtitle,b.buttonText,b.targetUrl,b.imageUrl,b.icon,b.theme,b.priority]));
  if(sig===bannerSignature)return;
  bannerSignature=sig;bannerCount=banners.length;bannerIndex=0;
  wrap.classList.toggle("hidden",bannerCount===0);
  track.replaceChildren();dots.replaceChildren();
  banners.forEach((b,i)=>{
    const slide=document.createElement("section");
    slide.className=`banner-slide banner-theme-${/^[a-z0-9-]+$/i.test(b.theme||"")?b.theme:"welcome"}`;
    slide.setAttribute("role","group");slide.setAttribute("aria-label",`${i+1} of ${bannerCount}: ${b.name||"Banner"}`);
    const imgSrc=bannerImage(b.imageUrl);
    if(/^\/banners\/(welcome|ob56|glory|whatsapp|instagram|telegram|youtube)\.svg$/.test(imgSrc))slide.classList.add("banner-art");
    if(imgSrc){const img=document.createElement("img");img.className="banner-bg";img.src=imgSrc;img.alt="";img.loading=i?"lazy":"eager";if(!i)img.fetchPriority="high";img.width=1600;img.height=700;img.decoding="async";img.referrerPolicy="no-referrer";const shade=document.createElement("div");shade.className="banner-shade";slide.append(img,shade);}
    const kicker=document.createElement("div");kicker.className="banner-kicker";kicker.textContent=b.kicker||"FEATURED";
    const title=document.createElement("h2");title.textContent=b.name||"IDOL X PANEL";
    const sub=document.createElement("p");sub.textContent=b.subtitle||"";
    const btn=document.createElement("a");btn.className="banner-btn";btn.textContent=b.buttonText||"Open →";btn.href=bannerLink(b.targetUrl);
    if(/^https?:\/\//.test(btn.href)){btn.target="_blank";btn.rel="noopener";}
    btn.addEventListener("click",e=>e.stopPropagation());
    const icon=document.createElement("div");icon.className="banner-icon";icon.setAttribute("aria-hidden","true");icon.textContent=b.icon||"X";
    slide.append(kicker,title,sub,btn,icon);
    slide.addEventListener("click",()=>{if(/^https?:\/\//.test(btn.href))window.open(btn.href,"_blank","noopener");else location.href=btn.href;});
    track.append(slide);
    const dot=document.createElement("button");dot.type="button";dot.className="banner-dot";dot.setAttribute("role","tab");
    dot.setAttribute("aria-label",`Show banner ${i+1}: ${b.name||""}`);
    dot.addEventListener("click",()=>{bannerGo(i);bannerAuto();});
    dots.append(dot);
  });
  bannerGo(0);bannerAuto();
}
(function initBannerSlider(){
  const slider=$("bannerSlider");if(!slider)return;
  renderBannerSlider();
  $("bannerPrev")?.addEventListener("click",()=>{bannerGo(bannerIndex-1);bannerAuto();});
  $("bannerNext")?.addEventListener("click",()=>{bannerGo(bannerIndex+1);bannerAuto();});
  slider.addEventListener("mouseenter",()=>clearInterval(bannerTimer));
  slider.addEventListener("mouseleave",bannerAuto);
  slider.addEventListener("focusin",()=>clearInterval(bannerTimer));
  slider.addEventListener("focusout",bannerAuto);
  let startX=null;
  slider.addEventListener("pointerdown",e=>{startX=e.clientX;clearInterval(bannerTimer);});
  slider.addEventListener("pointerup",e=>{
    if(startX===null)return;
    const dx=e.clientX-startX;startX=null;
    if(Math.abs(dx)>42)bannerGo(bannerIndex+(dx<0?1:-1));
    bannerAuto();
  });
  slider.addEventListener("pointercancel",()=>{startX=null;bannerAuto();});
})();

function renderAdvertisements() {
  renderBannerSlider();
  document.querySelectorAll("[data-ad-position]").forEach(slot => {
    const position = slot.dataset.adPosition;
    slot.replaceChildren(); slot.classList.add("hidden");
    const ad = advertisements.filter(a => a.status === "active" && a.position === position && isAdInDateRange(a))
      .sort((a,b) => (Number(a.priority)||1) - (Number(b.priority)||1))[0];
    if (!ad || !ad.imageUrl || !ad.targetUrl) return;
    const wrap = document.createElement("div"); wrap.className = "direct-ad-card";
    const label = document.createElement("span"); label.className = "ad-disclosure"; label.textContent = "SPONSORED";
    const link = document.createElement("a"); link.href = safeUrl(ad.targetUrl); link.target = "_blank"; link.rel = "sponsored nofollow noopener noreferrer"; link.setAttribute("aria-label", `Sponsored: ${ad.name || "Advertisement"}`);
    if (link.href === "#") return;
    const img = document.createElement("img"); img.src = safeUrl(ad.imageUrl); img.alt = ad.name || "Sponsored advertisement"; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
    link.append(img); link.addEventListener("click", () => trackAdEvent("direct_ad_click", ad, position));
    wrap.append(label, link); slot.append(wrap); slot.classList.remove("hidden");
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { trackAdEvent("direct_ad_impression", ad, position); observer.disconnect(); }
      }, { threshold: 0.5 });
      observer.observe(wrap);
    } else trackAdEvent("direct_ad_impression", ad, position);
  });
}
// Mandatory sponsor visit gate. The sponsor opens in a separate tab; after the countdown,
// Continue sends the visitor to the panel's original download URL (which may be the existing
// YouTube/WhatsApp subscription gate). We cannot inject UI into a third-party sponsor domain.
function startSponsorCountdown(seconds = 4, sponsorName = "Sponsor") {
  const dialog = $("downloadSponsorDialog");
  const continueButton = $("continueDownloadLink");
  const sponsorStatus = $("sponsorCountdownStatus");
  let remaining = Math.max(3, Math.min(10, Number(seconds) || 4));
  sponsorProceeding=false;
  if (sponsorCountdownTimer) clearInterval(sponsorCountdownTimer);
  ensureSponsorCloseButton();
  continueButton.disabled = true;
  continueButton.classList.add("is-disabled");
  continueButton.textContent = `Continue to download (${remaining}s)`;
  sponsorStatus.textContent = `${sponsorName} opened in a new tab. Please wait a moment.`;
  dialog.classList.remove("hidden");
  sponsorCountdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) continueButton.textContent = `Continue to download (${remaining}s)`;
    else {
      clearInterval(sponsorCountdownTimer); sponsorCountdownTimer = null;
      continueButton.disabled = false;
      continueButton.classList.remove("is-disabled");
      continueButton.textContent = "Continue to download ↗";
      sponsorStatus.textContent = "You can now continue to the existing download steps.";
    }
  }, 1000);
}
function ensureSponsorCloseButton(){
  const dialog=$("downloadSponsorDialog");if(!dialog)return;
  let x=dialog.querySelector(".download-sponsor-close");
  if(!x){x=document.createElement("button");x.type="button";x.className="download-sponsor-close";x.setAttribute("aria-label","Close");x.textContent="\u00d7";dialog.querySelector(".download-sponsor-dialog")?.prepend(x);}
  if(!x.dataset.wired){x.dataset.wired="1";x.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();closeSponsorModal();});}
}
ensureSponsorCloseButton();
$("downloadSponsorDialog")?.addEventListener("click",e=>{if(e.target===$("downloadSponsorDialog"))closeSponsorModal();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("downloadSponsorDialog")?.classList.contains("hidden"))closeSponsorModal();});
// Modal never survives navigation (bottom nav / internal links / back).
window.addEventListener("popstate",()=>closeSponsorModal());
document.addEventListener("click",e=>{
  const a=e.target.closest&&e.target.closest("a[data-bottom-view],a[href^='/']");
  if(a&&!$("downloadSponsorDialog")?.classList.contains("hidden"))closeSponsorModal();
},true);
$("continueDownloadLink").addEventListener("click",()=>playDownloadFill($("continueDownloadLink")));
$("continueDownloadLink").addEventListener("click", async e => {
  e.preventDefault();e.stopPropagation();
  const btn=$("continueDownloadLink");
  if(sponsorProceeding)return; // one proceed only, extra taps ignored
  if (DOWNLOADS_PAUSED) { closeSponsorModal(); toast(DOWNLOADS_PAUSED_TEXT); return; }
  if (btn.disabled) return; // countdown still running
  if (!pendingDownloadUrl) { closeSponsorModal(); toast("Download link is not available. Abar try koro."); return; }
  sponsorProceeding=true;btn.disabled=true;btn.textContent="Opening download\u2026";
  const sealed=pendingDownloadUrl,field=pendingDownloadField,panel=pendingDownloadPanel;
  try{
    if(!(await requireSubscribeForDownload())){closeSponsorModal();return;}
    const dest=safeUrl(vaultDecode(sealed,String(field).startsWith("updateLink:")?"latestUpdateUrl":field));
    if(dest==="#"){closeSponsorModal();toast("Download link is not available.");return;}
    if(panel)recordDownloadEvent(panel); // fire-and-forget: never block Continue
    closeSponsorModal(); // close BEFORE leaving, so Back returns to a clean page
    const win=window.open(dest,"_blank","noopener,noreferrer");
    if(win){try{win.opener=null;}catch(_){}}
    else window.location.assign(dest); // popup blocked: same-tab fallback
  }catch(err){console.warn("Continue download failed",err);closeSponsorModal();toast("Download open hoilo na, abar try koro.");}
});
cachedFirestore("downloadSponsor",FS_CACHE_TTL.settings,async()=>{
  const edge=await edgePayload();
  const snapshot=edge?null:await getDoc(doc(db,"siteSettings","downloadSponsor"));
  const data=edge?(edge.siteSettings?.downloadSponsor||null):(snapshot.exists()?snapshot.data():null);
  return data
    ? { enabled: data.enabled === true, url: !data.url ? "" : (String(data.url).startsWith("ix1.") ? data.url : (safeUrl(data.url) === "#" ? "" : vaultEncode(data.url,"sponsorUrl"))), delaySeconds: Number(data.delaySeconds) || 4 }
    : { enabled: true, url: "ix1.IRAbHCsbf04PFw1TXlhcGEsEBlpYWwoXFlZYSlZENEMIf1AKXD1CNlcLAQoaUQcFV0JDWRBa", delaySeconds: 4 };
},settings=>{downloadSponsorSettings=settings;render();},{lazy:true});


// Public announcement center. Only active and unexpired notices are displayed.
// Pinned announcement (18 Dec 2026): YouTube channel issue, appeal in progress.
// Shown first inside the existing announcement center and merged with Firestore
// notices; deduped if the same title is later published from the admin
// Announcement Manager. Remove this pinned item once the channel is back.
const PINNED_ANNOUNCEMENT=null; // removed 19 Dec, all back to normal
function renderAnnouncements(firestoreItems){
  const items=firestoreItems;
  const list=$("notificationList");if(!list)return;list.replaceChildren();
  const seen=new Set(storeGet("idolx-announcements-seen",[]));
  const unread=items.filter(n=>n.id&&!seen.has(n.id)).length;
  const pill=$("notificationCount");
  pill.textContent=unread?`${unread} NEW`:items.length;
  pill.title=unread?`${unread} new announcement`:`${items.length} announcement`;
  $("notificationCenter").classList.toggle("is-empty",!items.length);
  items.forEach(n=>{
    const card=document.createElement("article");card.className=`notification-card priority-${n.priority||"normal"}`;
    const meta=document.createElement("div");meta.className="notification-meta";
    const tag=document.createElement("small");tag.textContent=(n.priority||"normal").toUpperCase();meta.append(tag);
    if(n.id&&!seen.has(n.id)){const nb=document.createElement("em");nb.className="notification-new";nb.textContent="NEW";meta.append(nb);}
    const when=fmtDate(n.createdAt);
    if(when){const d=document.createElement("span");d.className="notification-date";d.textContent="🗓 "+when;meta.append(d);}
    const title=document.createElement("b");title.textContent=n.title||"Announcement";
    const body=document.createElement("p");body.textContent=n.body||"";
    card.append(meta,title,body);list.append(card);
  });
  // Mark seen for next visit; NEW badges stay visible during this visit.
  if(items.length)storeSet("idolx-announcements-seen",items.map(n=>n.id).filter(Boolean).slice(0,40));
}
cachedFirestore("notices",FS_CACHE_TTL.notices,async()=>{
  const edge=await edgePayload();
  if(edge)return edge.notifications||[];
  const snap=await getDocs(query(collection(db,"notifications"),where("status","==","active"),orderBy("createdAt","desc"),limit(20)));
  return snap.docs.map(d=>({id:d.id,...d.data()}));
},items=>{
  const now=new Date().toISOString().slice(0,10);
  renderAnnouncements((items||[]).filter(n=>n.status==="active"&&(!n.expiryDate||n.expiryDate>=now)));
},{lazy:true,onError:()=>renderAnnouncements([])});

// Maintenance mode is public-readable; admin.html remains independent and accessible.
cachedFirestore("maintenance",FS_CACHE_TTL.maintenance,async()=>{
  const edge=await edgePayload();
  if(edge)return edge.siteSettings?.maintenance||{};
  const snap=await getDoc(doc(db,"siteSettings","maintenance"));
  return snap.exists()?snap.data():{};
},d=>{
  const screen=$("maintenanceScreen");if(!screen)return;
  screen.classList.toggle("hidden",d.enabled!==true);if(d.enabled===true){$("maintenancePublicTitle").textContent=d.title||"We’ll be back soon";$("maintenancePublicMessage").textContent=d.message||"IDOL X PANEL is being updated.";$("maintenancePublicReturn").textContent=d.returnAt?`Estimated return: ${new Date(d.returnAt).toLocaleString()}`:"";$("publicMain").classList.add("maintenance-active");}
  else $("publicMain").classList.remove("maintenance-active");
},{lazy:true});

// Approximate, client-reported download events; no personal identifiers are stored.
// Stats are the quota killer (500+500 docs): cache only aggregates for
// 6 hours and refresh lazily at idle, never on every page view.
cachedFirestore("downloadStats",FS_CACHE_TTL.stats,async()=>{
  const edge=await edgePayload();
  const snap=edge?null:await getDocs(query(collection(db,"downloadEvents"),orderBy("createdAt","desc"),limit(500)));
  const counts={},recent={},leaders={},dayAgo=Date.now()-24*60*60*1000;
  (edge?(edge.downloadEvents||[]).map(x=>({data:()=>x})):snap.docs).forEach(d=>{const x=d.data();if(x.uid)leaders[x.uid]=(leaders[x.uid]||0)+1;if(!x.panelId)return;counts[x.panelId]=(counts[x.panelId]||0)+1;
    const t=x.createdAt?.toMillis?x.createdAt.toMillis():(x.createdAt?.seconds?x.createdAt.seconds*1000:0);
    if(t>dayAgo)recent[x.panelId]=(recent[x.panelId]||0)+1;});
  return {counts,recent,leaders};
},agg=>{
  downloadCounts=agg?.counts||{};downloadRecentCounts=agg?.recent||{};leaderDownloads=agg?.leaders||{};
  renderTrending();render();renderApps();renderLeaderboard();
},{lazy:true});
cachedFirestore("reviewStats",FS_CACHE_TTL.stats,async()=>{
  const edge=await edgePayload();
  const snap=edge?null:await getDocs(query(collection(db,"panelReviews"),where("status","==","approved"),limit(500)));
  const stats={},leaders={};
  (edge?(edge.panelReviews||[]).map(x=>({data:()=>x})):snap.docs).forEach(d=>{const r=d.data();if(r.uid)leaders[r.uid]=(leaders[r.uid]||0)+1;if(!r.panelId)return;const x=stats[r.panelId]||(stats[r.panelId]={sum:0,count:0,avg:0});x.sum+=Number(r.rating)||0;x.count++;x.avg=x.sum/x.count;});
  return {stats,leaders};
},agg=>{
  reviewStats=agg?.stats||{};leaderReviews=agg?.leaders||{};
  renderTrending();render();renderApps();renderLeaderboard();
},{lazy:true});
// Leaderboard (21 Dec 2026): real member activity only — downloads x10 +
// approved reviews x25, aggregated from the same public snapshots already
// loaded above (no extra Firestore reads). Names are not public, so members
// show as Member •••XXXX; the signed-in user's own row is highlighted.
function leaderTier(score){return score>=700?"👑 VIP":score>=300?"🥇 Gold":score>=100?"🥈 Silver":"🥉 Bronze";}
function renderLeaderboard(){
  const host=$("leaderboardList");if(!host)return;
  const scores=new Map();
  const add=(uid,pts,kind)=>{if(!uid)return;const x=scores.get(uid)||{uid,score:0,downloads:0,reviews:0};x.score+=pts;x[kind]++;scores.set(uid,x);};
  Object.entries(leaderDownloads).forEach(([uid,n])=>{for(let i=0;i<n;i++)add(uid,10,"downloads");});
  Object.entries(leaderReviews).forEach(([uid,n])=>{for(let i=0;i<n;i++)add(uid,25,"reviews");});
  const ranked=[...scores.values()].sort((a,b)=>b.score-a.score||b.downloads-a.downloads);
  host.replaceChildren();
  if(!ranked.length){const e=document.createElement("p");e.className="muted";e.textContent="Ekhono keu rank e nai — login kore prothom download / review korlei tomar naam uthbe 🏆";host.append(e);return;}
  const me=auth.currentUser?.uid||"";
  const row=(x,rank)=>{
    const r=document.createElement("div");r.className="leader-row"+(x.uid===me?" is-me":"");
    const rk=document.createElement("span");rk.className="leader-rank rank-"+rank;rk.textContent=rank<=3?["🥇","🥈","🥉"][rank-1]:rank;
    const main=document.createElement("div");main.className="leader-main";
    const name=document.createElement("b");name.textContent=x.uid===me?"You 👑":"Member •••"+String(x.uid).slice(-4).toUpperCase();
    const sub=document.createElement("small");sub.textContent=`${leaderTier(x.score)} · ⬇ ${x.downloads} download · ★ ${x.reviews} review`;
    main.append(name,sub);
    const sc=document.createElement("div");sc.className="leader-score";
    const strong=document.createElement("strong");strong.textContent=x.score;
    const lab=document.createElement("small");lab.textContent="POINTS";sc.append(strong,lab);
    r.append(rk,main,sc);return r;
  };
  const list=document.createElement("div");list.className="leaderboard-list";
  ranked.slice(0,8).forEach((x,i)=>list.append(row(x,i+1)));
  const myIdx=ranked.findIndex(x=>x.uid===me);
  if(me&&myIdx>=8)list.append(row(ranked[myIdx],myIdx+1));
  host.append(list);
}
function renderTrending(){
  const section=$("trendingSection"),grid=$("trendingGrid");
  if(!section||!grid)return;
  grid.replaceChildren();
  const top=[...panels]
    .filter(p=>isPublicItem(p)&&!isApp(p)&&p.id!==currentDetailId&&panelBaseSlug(p)!==currentDetailSlug&&(downloadCounts[p.id]||0)>0)
    .sort((a,b)=>(downloadCounts[b.id]||0)-(downloadCounts[a.id]||0))
    .slice(0,6);

  // Keep the homepage clean until genuine download activity exists.
  section.classList.toggle("hidden",top.length===0);
  if(!top.length)return;

  top.forEach((p,index)=>{
    // Make the entire Trending card open the same URL as its Download button.
    const card=document.createElement("a");
    card.className="trending-card";
    card.href=panelUrl(p);
    card.setAttribute("aria-label",`Open ${p.name || "Panel"}`);
    card.addEventListener("click",e=>{e.preventDefault();openPanel(p);});
    const image=document.createElement("div");
    image.className="trending-card-image";
    const showFallback=()=>{
      image.replaceChildren();
      image.append(fallbackThumb(p));
    };
    if(p.coverUrl||p.logoUrl){
      const img=document.createElement("img");
      // Match Latest Panels: use the stored logo URL directly (safeUrl rejects some valid storage URLs).
      img.src=p.coverUrl||p.logoUrl;img.alt=(p.name||"Panel")+" logo";img.loading="lazy";img.decoding="async";
      img.onerror=showFallback;
      image.append(img);
    }else showFallback();
    const rank=document.createElement("span");
    rank.className="trending-rank";rank.textContent=`#${index+1} TRENDING`;
    const name=document.createElement("b");name.textContent=p.name||"Panel";
    const category=document.createElement("small");category.textContent=cleanCategory(p);
    const count=document.createElement("span");
    count.className="trending-count";
    count.textContent=`🔥 ${downloadCounts[p.id]||0} downloads`;
    const st=statusBadge(p);st.classList.add("status-badge-inline");const fc=document.createElement("small");fc.className="item-facts";fc.textContent=itemFacts(p);
    card.append(image,rank,name,category,st,fc,count);
    grid.append(card);
  });
}
async function recordDownloadEvent(panel){try{const key=`idolx-download-${panel.id}`;const last=Number(localStorage.getItem(key)||0);if(Date.now()-last<12*60*60*1000)return;localStorage.setItem(key,String(Date.now()));await addDoc(collection(db,"downloadEvents"),{panelId:panel.id,panelName:String(panel.name||"Panel").slice(0,100),uid:auth.currentUser?.uid||"",createdAt:serverTimestamp()});recordActivity("download",`Downloaded ${panel.name||"Panel"}`,{panelId:panel.id,panelName:panel.name});}catch(e){console.warn("Download event was not recorded",e);}}

function setupAdSense() {
  // AdSense is intentionally off until Google approves this site and a valid publisher ID is configured.
  if (!ADSENSE_AUTO_ADS_ENABLED || !/^ca-pub-\d{16}$/.test(ADSENSE_PUBLISHER_ID)) return;
  const script = document.createElement("script"); script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_PUBLISHER_ID)}`;
  script.crossOrigin = "anonymous"; document.head.append(script);
}
setupAdSense();
cachedFirestore("sponsors",FS_CACHE_TTL.sponsors,async()=>{
  const edge=await edgePayload();
  if(edge)return sponsorCacheValue((edge.sponsors||[]).map(x=>sealSponsor({...x})));
  const snapshot=await getDocs(collection(db,"sponsors"));
  return sponsorCacheValue(snapshot.docs.map(d=>sealSponsor({id:d.id,...d.data()})));
},items=>{
  sponsors=restoreCachedSponsors(items);
  renderSponsorShowcase();render();
},{lazy:true});
cachedFirestore("ads",FS_CACHE_TTL.ads,async()=>{
  const edge=await edgePayload();
  if(edge)return edge.advertisements||[];
  const snapshot=await getDocs(collection(db,"advertisements"));
  return snapshot.docs.map(d=>({id:d.id,...d.data()}));
},items=>{
  advertisements=Array.isArray(items)?items:[];
  renderAdvertisements();
},{lazy:true});


// --- Rare Apps section: same Firestore "panels" collection, type==="app" ---
// APKPure-style store sections (16 Dec 2026): Discover / Popular / Latest Update.
// Honest data only: Popular ranks by real download events (last 24h when any
// exist, else all-time and the heading says so); ★ shows only real ratings.
function appTime(p){const c=p.updatedAt||p.createdAt;if(!c)return 0;if(typeof c.toMillis==="function")return c.toMillis();if(typeof c.seconds==="number")return c.seconds*1000;const t=new Date(c).getTime();return Number.isFinite(t)?t:0;}
function appIconEl(p,cls){
  const box=document.createElement("span");box.className=cls;
  if(p.logoUrl){const img=document.createElement("img");img.src=p.logoUrl;img.alt="";img.loading="lazy";img.decoding="async";img.width=512;img.height=512;img.onerror=()=>{box.replaceChildren(fallbackThumb(p));};box.append(img);}
  else box.append(fallbackThumb(p));
  return box;
}
function appMetaText(p){
  const r=reviewStats[p.id];
  if(r?.count)return `★ ${r.avg.toFixed(1)}`;
  if(downloadCounts[p.id])return `↓ ${downloadCounts[p.id]}`;
  return cleanCategory(p);
}
function buildAppTile(p,rank){
  const tile=document.createElement("button");tile.type="button";tile.className="app-tile"+(isApp(p)?" is-app":"");
  tile.setAttribute("aria-label",`Open ${p.name||"app"}`);
  if(rank){const b=document.createElement("span");b.className="app-rank rank-"+rank;b.textContent=rank;tile.append(b);}
  if(p.coverUrl&&!rank){
    tile.classList.add("app-tile-cover");
    const cov=document.createElement("span");cov.className="app-cover";
    const img=document.createElement("img");img.src=p.coverUrl;img.alt="";img.loading="lazy";img.decoding="async";img.width=960;img.height=540;
    img.onerror=()=>{cov.replaceWith(appIconEl(p,"app-icon"));tile.classList.remove("app-tile-cover");};
    cov.append(img);tile.append(cov);
  }else tile.append(appIconEl(p,"app-icon"));
  const yb=ytBadge(p);if(yb)tile.append(yb);
  const name=document.createElement("span");name.className="app-tile-name";name.textContent=p.name||"Untitled app";
  const meta=document.createElement("span");meta.className="app-tile-meta";meta.textContent=statusMeta(p).icon+" "+statusMeta(p).label+" · "+rootLabel(p)+" · "+appMetaText(p);
  tile.append(name,meta);
  if(isApp(p)){const vs=document.createElement("span");vs.className="app-tile-vs";vs.textContent=[versionLabel(p),cleanSize(p.size)].filter(Boolean).join(" · ");tile.append(vs);}
  tile.onclick=()=>openPanel(p);
  return tile;
}
function buildAppLatestRow(p){
  const row=document.createElement("article");row.className="app-latest-row";
  const main=document.createElement("button");main.type="button";main.className="app-latest-main";
  main.setAttribute("aria-label",`Open ${p.name||"app"}`);
  const txt=document.createElement("span");txt.className="app-latest-text";
  const name=document.createElement("b");name.textContent=p.name||"Untitled app";
  const sub=document.createElement("small");
  const d=appTime(p)?new Date(appTime(p)).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"";
  sub.textContent=[cleanCategory(p),versionLabel(p),cleanSize(p.size),statusMeta(p).icon+" "+statusMeta(p).label,rootLabel(p),d?`Update: ${d}`:""].filter(Boolean).join(" · ");
  txt.append(name,sub);
  main.append(appIconEl(p,"app-icon app-icon-sm"),txt);
  main.onclick=()=>openPanel(p);
  row.addEventListener("click",e=>{if(e.target.closest("a,button"))return;openPanel(p);});
  const dl=document.createElement("a");dl.className="app-dl-btn";dl.textContent="Download";
  wireDownload(dl,p);
  row.append(main,dl);
  return row;
}
let _discoverObserver=null;
function fillDiscover(items){
  const sec=$("appDiscoverSec"),row=$("appDiscoverRow");if(!sec||!row)return;
  sec.classList.toggle("hidden",!items.length);
  if(_discoverObserver){_discoverObserver.disconnect();_discoverObserver=null;}
  row.replaceChildren();row.scrollLeft=0;
  const CHUNK=24;let shown=0;
  const sentinel=document.createElement("span");sentinel.className="discover-sentinel";sentinel.setAttribute("aria-hidden","true");
  const append=()=>{
    const frag=document.createDocumentFragment();
    items.slice(shown,shown+CHUNK).forEach(p=>frag.append(buildAppTile(p)));
    shown=Math.min(items.length,shown+CHUNK);
    sentinel.remove();row.append(frag);
    if(shown<items.length)row.append(sentinel);
    else if(_discoverObserver){_discoverObserver.disconnect();_discoverObserver=null;}
  };
  append();
  if(shown<items.length&&"IntersectionObserver"in window){
    _discoverObserver=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))append();},{root:row,rootMargin:"0px 600px 0px 0px"});
    _discoverObserver.observe(sentinel);
  }else if(shown<items.length){
    const onScroll=()=>{if(row.scrollLeft+row.clientWidth>row.scrollWidth-600){append();if(shown>=items.length)row.removeEventListener("scroll",onScroll);}};
    row.addEventListener("scroll",onScroll,{passive:true});
  }
}
function renderAppShowcase(apps){
  const wrap=$("appShowcase");if(!wrap)return;
  wrap.classList.toggle("hidden",!apps.length);
  if(!apps.length)return;
  const byNew=(a,b)=>appTime(b)-appTime(a);
  const fill=(secId,rowId,items,build)=>{
    const sec=$(secId),row=$(rowId);if(!sec||!row)return;
    sec.classList.toggle("hidden",!items.length);
    const frag=document.createDocumentFragment();
    items.forEach((p,i)=>frag.append(build(p,i)));
    row.replaceChildren(frag);
  };
  fillDiscover([...apps].sort(byNew));
  const hasRecent=apps.some(p=>(downloadRecentCounts[p.id]||0)>0);
  const title=$("appPopularTitle");
  if(title)title.textContent=hasRecent?"Popular Apps in Last 24 Hours":"Popular Apps";
  const popular=apps.filter(p=>p.id!==currentDetailId&&panelBaseSlug(p)!==currentDetailSlug).sort((a,b)=>
    ((hasRecent?(downloadRecentCounts[b.id]||0)-(downloadRecentCounts[a.id]||0):0))
    ||((downloadCounts[b.id]||0)-(downloadCounts[a.id]||0))
    ||((reviewStats[b.id]?.avg||0)-(reviewStats[a.id]?.avg||0))
    ||byNew(a,b)).slice(0,8);
  fill("appPopularSec","appPopularRow",popular,(p,i)=>buildAppTile(p,i<3?i+1:0));
  fill("appLatestSec","appLatestList",[...apps].sort(byNew).slice(0,8),p=>buildAppLatestRow(p));
}
function renderApps(){
  const grid=$("appGrid");
  if(!panelsLoaded){if(grid&&!grid.querySelector(".skeleton-card"))grid.innerHTML=skeletonHTML();return;}
  const apps=panels.filter(p=>isPublicItem(p)&&isApp(p));
  renderAppShowcase(apps);
  if(!grid)return;
  const cats=[...new Set(apps.map(p=>cleanCategory(p)))].sort();
  const select=$("appCategoryFilter");
  if(select){const old=select.value;select.innerHTML='<option value="all">All categories</option>';cats.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;select.append(o);});select.value=cats.includes(old)?old:"all";}
  const category=select?.value||"all";const status=$("appStatusFilter")?.value||"all";const sortMode=$("appSortFilter")?.value||"updated";
  const shown=apps.filter(p=>(category==="all"||cleanCategory(p)===category)&&(status==="all"||statusOf(p)===status))
    .sort((a,b)=>sortMode==="popular"?((downloadCounts[b.id]||0)-(downloadCounts[a.id]||0)||itemTime(b)-itemTime(a))
      :sortMode==="rated"?((reviewStats[b.id]?.avg||0)-(reviewStats[a.id]?.avg||0)||itemTime(b)-itemTime(a))
      :sortMode==="oldest"?(panelTime(a)-panelTime(b))
      :sortMode==="newest"?(panelTime(b)-panelTime(a))
      :sortMode==="name"?String(a.name||"").localeCompare(String(b.name||""))
      :(itemTime(b)-itemTime(a)||panelTime(b)-panelTime(a)));
  const count=$("appResultCount");
  const visible=shown.slice(0,appVisible);
  if(count)count.textContent=apps.length?`Showing ${visible.length} of ${shown.length} apps`:"";
  $("appEmptyState")?.classList.toggle("hidden",shown.length!==0);
  const frag=document.createDocumentFragment();
  visible.forEach((p,i)=>frag.append(buildPanelCard(p,i)));
  grid.replaceChildren(frag);
  document.getElementById("appLoadMore")?.remove();
  if(shown.length>visible.length)grid.after(loadMoreBtn("appLoadMore",`Load More Apps (${shown.length-visible.length} more) ↓`,()=>{appVisible+=APP_PAGE_SIZE;renderApps();}));
}
$("appCategoryFilter")?.addEventListener("change",()=>{appVisible=APP_PAGE_SIZE;renderApps();});
$("appStatusFilter")?.addEventListener("change",()=>{appVisible=APP_PAGE_SIZE;renderApps();});
$("appSortFilter")?.addEventListener("change",()=>{appVisible=APP_PAGE_SIZE;renderApps();});


// --- Global header search: panels + apps, labeled ---
(function(){
  const input=$("globalSearchInput"),box=$("globalSearchResults"),clearBtn=$("globalSearchClear");
  if(!input||!box)return;
  const hide=()=>box.classList.add("hidden");
  const recentSearches=()=>storeGet("idolx-recent-searches",[]);
  const saveSearch=q=>{q=q.trim();if(q.length<2)return;storeSet("idolx-recent-searches",[q,...recentSearches().filter(x=>x.toLowerCase()!==q.toLowerCase())].slice(0,6));};
  function chipRow(label,words){
    if(!words.length)return;
    const h=document.createElement("p");h.className="gs-head";h.textContent=label;box.append(h);
    const row=document.createElement("div");row.className="gs-chips";
    words.forEach(w=>{const c=document.createElement("button");c.type="button";c.className="gs-chip";c.textContent=w;
      c.onclick=()=>{input.value=w;run();input.focus();};row.append(c);});
    box.append(row);
  }
  const syncClear=()=>clearBtn?.classList.toggle("hidden",!input.value);
  function run(){
    syncClear();
    const q=input.value.trim().toLowerCase();
    box.replaceChildren();
    if(q.length<2){
      // Suggestions on focus: recent searches + trending names (gaming-store style)
      chipRow("🕘 Recent searches",recentSearches());
      chipRow("🔥 Trending searches",publicItems().sort((a,b)=>(downloadCounts[b.id]||0)-(downloadCounts[a.id]||0)).slice(0,6).map(p=>p.name).filter(Boolean));
      if(box.children.length)box.classList.remove("hidden");else hide();
      return;
    }
    const terms=q.split(/\s+/).filter(Boolean);
    const score=p=>{
      const name=(p.name||"").toLowerCase(),hay=`${name} ${p.description||""} ${p.category||""} ${p.version||""} ${p.size||""} ${statusMeta(p).label} ${rootLabel(p)}`.toLowerCase();
      let sc=0;
      if(name.startsWith(q))sc+=50; else if(name.includes(q))sc+=30;
      terms.forEach(t=>{if(name.includes(t))sc+=10;else if(hay.includes(t))sc+=3;});
      return sc;
    };
    const hits=publicItems().map(p=>[score(p),p]).filter(([sc])=>sc>0)
      .sort((a,b)=>b[0]-a[0]||(downloadCounts[b[1].id]||0)-(downloadCounts[a[1].id]||0))
      .slice(0,9).map(([,p])=>p);
    if(!hits.length){
      const e=document.createElement("p");e.className="gs-empty";e.textContent="No panel or app found for \u201C"+input.value.trim()+"\u201D — egula try koro:";
      box.append(e);
      chipRow("🔥 Popular",publicItems().sort((a,b)=>(downloadCounts[b.id]||0)-(downloadCounts[a.id]||0)).slice(0,5).map(p=>p.name).filter(Boolean));
      box.classList.remove("hidden");return;
    }
    hits.forEach(p=>{
      const b=document.createElement("button");b.type="button";b.className="gs-item";b.setAttribute("role","option");
      const badge=document.createElement("span");badge.className="gs-badge "+(isApp(p)?"gs-badge-app":"gs-badge-panel");
      badge.textContent=isApp(p)?"\uD83D\uDCF1 APP":"\uD83C\uDFAE PANEL";
      const txt=document.createElement("span");txt.className="gs-text";
      const t=document.createElement("b");t.textContent=p.name||"Untitled";
      const m=document.createElement("small");m.textContent=cleanCategory(p)+" \u00B7 "+versionLabel(p)+(p.size?" \u00B7 "+cleanSize(p.size):"");
      txt.append(t,m);
      if(p.logoUrl){const th=document.createElement("img");th.className="gs-thumb";th.src=p.logoUrl;th.alt="";th.loading="lazy";th.decoding="async";th.width=96;th.height=96;th.onerror=()=>th.remove();b.append(th);}
      b.append(badge,txt);
      b.onclick=()=>{saveSearch(input.value);hide();input.blur();openPanel(p);};
      box.append(b);
    });
    box.classList.remove("hidden");
  }
  input.addEventListener("input",run);
  input.addEventListener("focus",()=>{document.body.classList.add("search-open");run();});
  input.addEventListener("blur",()=>setTimeout(()=>document.body.classList.remove("search-open"),180));
  clearBtn?.addEventListener("click",()=>{input.value="";syncClear();run();input.focus();});
  const fitResults=()=>{const vv=window.visualViewport;if(!vv)return;const top=input.getBoundingClientRect().bottom;box.style.setProperty("--gs-max-height",Math.max(150,vv.height-top-18)+"px");};
  window.visualViewport?.addEventListener("resize",fitResults);
  input.addEventListener("focus",fitResults);
  input.addEventListener("keydown",e=>{
    if(e.key==="Escape"){hide();input.blur();}
    if(e.key==="Enter"){e.preventDefault();const first=box.querySelector(".gs-item.gs-active")||box.querySelector(".gs-item");if(first)first.click();}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();const items=[...box.querySelectorAll(".gs-item")];if(!items.length)return;let idx=items.findIndex(x=>x.classList.contains("gs-active"));items.forEach(x=>x.classList.remove("gs-active"));idx=e.key==="ArrowDown"?Math.min(idx+1,items.length-1):Math.max(idx-1,0);items[idx].classList.add("gs-active");items[idx].scrollIntoView({block:"nearest"});}
  });
  document.addEventListener("click",e=>{if(!$("globalSearch")?.contains(e.target))hide();});
})();

async function applyPanels(items){
  items=await mergePanelImages(items);
  panelsLoaded=true;
  panels=restoreCachedPanels(items);
  const cats=[...new Set(panels.filter(p=>isPublicItem(p)&&!isApp(p)).map(p=>cleanCategory(p)))].sort();const select=$("categoryFilter");if(select){const old=select.value;select.innerHTML='<option value="all">All categories</option>';cats.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;select.append(o);});select.value=cats.includes(old)?old:"all";}
  const pc=panels.filter(p=>isPublicItem(p)&&!isApp(p)).length,ac=panels.filter(p=>isPublicItem(p)&&isApp(p)).length;
  const set=(id,t)=>{const e=$(id);if(e)e.textContent=t;};
  set("heroPanelCount",pc+"+");set("heroAppCount",ac?ac+"+":"New");
  set("catPanelCount",pc+" panels →");set("catAppCount",ac?ac+" apps →":"Coming soon →");
  render();renderApps();renderTrending();renderPersonal();handleDeepLink();
}
cachedFirestore("panels",FS_CACHE_TTL.panels,async()=>{
  const edge=await edgePayload();
  if(edge?.panels?.length){const items=edge.panels.map(p=>sealPanelLinks({...p}));savePanelImages(items);return panelCacheValue(items);}
  const snapshot=await getDocs(query(collection(db,"panels"),orderBy("createdAt","desc")));
  const items=snapshot.docs.map(d=>sealPanelLinks({id:d.id,...d.data()}));savePanelImages(items);return panelCacheValue(items);
},applyPanels,{staleIf:v=>Array.isArray(v)&&v.some(p=>p&&p.type!=="app"&&(!p.visibility||p.visibility==="public")&&!p.logoUrl&&!p.coverUrl),onError:error=>{
  panelsLoaded=true;
  const grid=$("panelGrid");if(grid)grid.innerHTML="";
  const empty=$("emptyState");
  if(empty){empty.classList.remove("hidden");empty.textContent="Could not load panels. Please check your internet connection.";}
  if(deepLinkQuery())showPanelNotFound();
  console.error(error);
}});
