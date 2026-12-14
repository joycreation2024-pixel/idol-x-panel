import { auth, db, googleProvider } from "./firebase.js";
import { onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { addDoc, collection, doc, onSnapshot, orderBy, query, where, limit, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import { ADSENSE_PUBLISHER_ID, ADSENSE_AUTO_ADS_ENABLED } from "./ads-config.js";

const $ = (id) => document.getElementById(id);
let panels = [];
let advertisements = [];
let sponsors = [];
let downloadSponsorSettings = { enabled: true, url: "https://araplhn.org/4/0df96996a1d64e0ecf6edf9c77af58e6", delaySeconds: 4 };
let sponsorCountdownTimer = null;
let pendingDownloadUrl = "";
let pendingDownloadPanel = null;
let activeFilter = "all";
let downloadCounts = {};
let reviewStats = {};
let publicReviews = [];
let soundOn = true;
let audioContext;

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
$("soundToggle").addEventListener("click", () => {
  soundOn = !soundOn; $("soundToggle").classList.toggle("muted", !soundOn);
  $("soundToggle").textContent = soundOn ? "♫" : "♪"; toast(soundOn ? "Sound on" : "Sound off");
});
$("year").textContent = new Date().getFullYear();

$("googleLogin").addEventListener("click", async () => {
  try { await signInWithPopup(auth, googleProvider); toast("Signed in successfully"); }
  catch (e) { toast(e.code === "auth/popup-closed-by-user" ? "Sign-in cancelled" : "Google sign-in failed. Check Firebase settings."); }
});
$("userChip").addEventListener("click", async () => {
  if (confirm("Sign out from IDOL X PANEL?")) await signOut(auth);
});
onAuthStateChanged(auth, user => {
  $("googleLogin").classList.toggle("hidden", !!user);
  $("userChip").classList.toggle("hidden", !user);
  if (user) {
    $("userName").textContent = user.displayName?.split(" ")[0] || "Account";
    $("userPhoto").src = user.photoURL || "";
  }
});

function panelSlug(p){const base=String(p.name||"panel").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"panel";return `${base}-${String(p.id).slice(0,6).toLowerCase()}`;}
function panelUrl(p){return `${location.origin}/panel/${encodeURIComponent(panelSlug(p))}`;}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true;}catch{const i=document.createElement("textarea");i.value=t;document.body.append(i);i.select();const ok=document.execCommand("copy");i.remove();return ok;}}
async function sharePanel(p){const url=panelUrl(p);if(navigator.share){try{await navigator.share({title:p.name||"IDOL X PANEL",text:`${p.name||"Panel"} — IDOL X PANEL`,url});return;}catch(e){if(e.name==="AbortError")return;}}toast(await copyText(url)?"Panel link copied ✅":"Copy failed");}
function openPanel(p,push=true){if(push)history.pushState({panel:p.id},"",panelUrl(p));showPanelDetail(p);}
function showPanelDetail(p){document.title=`${p.name||"Panel"} — IDOL X PANEL`;let d=$("panelDetail");if(!d){d=document.createElement("section");d.id="panelDetail";d.className="panel-detail";$("publicMain").prepend(d);}d.innerHTML="";const back=document.createElement("button");back.className="secondary-btn";back.textContent="← All panels";back.onclick=()=>{history.pushState({},"",location.pathname);d.remove();document.title="IDOL X PANEL — Gaming Hub";$("panels").scrollIntoView({behavior:"smooth"});};const img=document.createElement("img");img.src=p.logoUrl||"/idol-x-logo.jpg";img.alt=p.name||"";const h=document.createElement("h1");h.textContent=p.name||"Untitled panel";const desc=document.createElement("p");desc.textContent=p.description||"Latest panel update from IDOL X PANEL.";const meta=document.createElement("p");meta.className="panel-meta";meta.textContent=`${p.category||"PANEL"} · ${p.version?"VERSION "+p.version:"LATEST UPDATE"} · ↓ ${downloadCounts[p.id]||0} downloads`;const row=document.createElement("div");row.className="detail-actions";const dl=document.createElement("a");dl.className="download-btn";dl.textContent="Download panel ↗";dl.href=safeUrl(p.downloadUrl);dl.target="_blank";dl.rel="noopener noreferrer";const copy=document.createElement("button");copy.className="secondary-btn";copy.textContent="🔗 Copy link";copy.onclick=async()=>toast(await copyText(panelUrl(p))?"Panel link copied ✅":"Copy failed");const share=document.createElement("button");share.className="secondary-btn";share.textContent="↗ Share";share.onclick=()=>sharePanel(p);row.append(dl,copy,share);const info=document.createElement("div");info.append(back,h,desc,meta,row);d.append(img,info);d.scrollIntoView({behavior:"smooth"});}
function handleDeepLink(){const q=new URLSearchParams(location.search).get("panel")||decodeURIComponent(location.pathname.replace(/^\/panel\//,""));if(!q||q===location.pathname||!panels.length)return;const p=panels.find(x=>panelSlug(x)===q||x.id===q);if(p)showPanelDetail(p);}
window.addEventListener("popstate",()=>{const q=new URLSearchParams(location.search).get("panel")||location.pathname.startsWith("/panel/");if(!q){$("panelDetail")?.remove();return;}handleDeepLink();});
function safeUrl(value) {
  try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) ? u.href : "#"; }
  catch { return "#"; }
}
function renderSponsorShowcase() {
  const section = $("sponsorShowcase"), track = $("sponsorLogoTrack");
  if (!section || !track) return;
  const active = sponsors.filter(s => s.status === "active" && safeUrl(s.logoUrl) !== "#" && safeUrl(s.targetUrl) !== "#");
  track.replaceChildren(); section.classList.toggle("hidden", active.length === 0);
  if (!active.length) return;
  // Duplicate once for a seamless marquee; each logo remains a normal accessible link.
  [...active, ...active].forEach((sponsor, index) => {
    const link = document.createElement("a"); link.className = "sponsor-logo-card";
    link.href = safeUrl(sponsor.targetUrl); link.target = "_blank"; link.rel = "sponsored nofollow noopener noreferrer";
    link.setAttribute("aria-label", `Visit ${sponsor.name || "sponsor"}`);
    const media = sponsor.mediaType === "video" ? document.createElement("video") : document.createElement("img"); media.src = safeUrl(sponsor.logoUrl); media.alt = sponsor.name || "Sponsor logo"; media.referrerPolicy = "no-referrer";
    if (sponsor.mediaType === "video") { media.autoplay = true; media.muted = true; media.loop = true; media.playsInline = true; media.preload = "metadata"; } else { media.loading = index < active.length ? "eager" : "lazy"; }
    const name = document.createElement("span"); name.textContent = sponsor.name || "Sponsor";
    link.append(media,name); track.append(link);
  });
  track.style.setProperty("--sponsor-count", active.length);
}

function render() {
  const search = $("searchInput").value.trim().toLowerCase();
  let shown = panels.filter(p => {
    const matches = `${p.name || ""} ${p.description || ""} ${p.category || ""} ${p.version || ""}`.toLowerCase().includes(search);
    const latest = activeFilter !== "latest" || !!p.createdAt;
    const category = $("categoryFilter")?.value || "all";
    return matches && latest && (category === "all" || (p.category || "Other") === category);
  });
  const sortMode = $("sortFilter")?.value || "newest";
  shown.sort((a,b) => sortMode === "popular" ? (downloadCounts[b.id]||0)-(downloadCounts[a.id]||0) : sortMode === "rated" ? (reviewStats[b.id]?.avg||0)-(reviewStats[a.id]?.avg||0) : sortMode === "oldest" ? ((a.createdAt?.toMillis?.()||0)-(b.createdAt?.toMillis?.()||0)) : ((b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0)));
  $("panelGrid").innerHTML = "";
  $("emptyState").classList.toggle("hidden", shown.length !== 0);
  if (!shown.length) return;
  for (const p of shown) {
    const card = document.createElement("article"); card.className = "panel-card";
    const image = document.createElement("div"); image.className = "panel-image";
    if (p.logoUrl) { const img = document.createElement("img"); img.src = p.logoUrl; img.alt = ""; img.loading = "lazy"; image.append(img); }
    else { const fallback = document.createElement("span"); fallback.className = "fallback-x"; fallback.textContent = "X"; image.append(fallback); }
    const tag = document.createElement("span"); tag.className = "panel-tag"; tag.textContent = p.category || "PANEL"; image.append(tag);
    const body = document.createElement("div"); body.className = "panel-card-body";
    const title = document.createElement("h3"); title.textContent = p.name || "Untitled panel";
    const desc = document.createElement("p"); desc.textContent = p.description || "Latest panel update from IDOL X PANEL.";
    const meta = document.createElement("div"); meta.className = "panel-meta";
    const version = document.createElement("span"); version.textContent = p.version ? `VERSION ${p.version}` : "LATEST UPDATE";
    const date = document.createElement("span"); date.textContent = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleDateString() : "NEW";
    meta.append(version, date);
    const link = document.createElement("a"); link.className = "download-btn"; link.href = safeUrl(p.downloadUrl); link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Download panel  ↗";
    if (link.href === "#") { link.removeAttribute("target"); link.addEventListener("click", e => { e.preventDefault(); toast("Download link is not available."); }); }
    else {
      const assignedSponsor = sponsors.find(item => item.status === "active" && Array.isArray(item.panelIds) && item.panelIds.includes(p.id));
      const fallbackEnabled = downloadSponsorSettings.enabled && safeUrl(downloadSponsorSettings.url) !== "#";
      if (assignedSponsor || fallbackEnabled) {
        link.addEventListener("click", e => {
          e.preventDefault();
          const sponsorUrl = assignedSponsor ? safeUrl(assignedSponsor.targetUrl) : safeUrl(downloadSponsorSettings.url);
          if (sponsorUrl !== "#") {
            const sponsorWindow = window.open(sponsorUrl, "_blank", "noopener,noreferrer");
            if (sponsorWindow) { try { sponsorWindow.opener = null; } catch (_) {} }
          }
          pendingDownloadUrl = safeUrl(p.downloadUrl); pendingDownloadPanel = p;
          startSponsorCountdown(assignedSponsor?.delaySeconds || downloadSponsorSettings.delaySeconds || 4, assignedSponsor?.name || "Sponsor");
        });
      } else {
        link.addEventListener("click", () => recordDownloadEvent(p));
      }
    }
    const metric = document.createElement("div"); metric.className="panel-rating-meta"; metric.textContent=`↓ ${downloadCounts[p.id]||0} downloads · ★ ${(reviewStats[p.id]?.avg||0).toFixed(1)} (${reviewStats[p.id]?.count||0})`;
    const rateBtn=document.createElement("button");rateBtn.type="button";rateBtn.className="panel-rate-toggle";rateBtn.innerHTML="★ <span>RATE THIS PANEL</span> <small>Share your rating</small>";
    const rateForm=document.createElement("form");rateForm.className="panel-review-form hidden";
    const stars=document.createElement("select");stars.required=true;stars.setAttribute("aria-label","Rating");for(let n=5;n>=1;n--){const o=document.createElement("option");o.value=String(n);o.textContent=`${n} star${n>1?"s":""}`;stars.append(o);}
    const comment=document.createElement("input");comment.maxLength=500;comment.placeholder="Share a short review (optional)";
    const submit=document.createElement("button");submit.type="submit";submit.className="mini-btn";submit.textContent="Submit review";
    const hint=document.createElement("small");hint.className="field-hint";hint.textContent="Sign in with Google to submit a rating.";
    rateBtn.addEventListener("click",()=>{rateForm.classList.toggle("hidden");});
    rateForm.addEventListener("submit",async ev=>{ev.preventDefault();if(!auth.currentUser){toast("Please sign in with Google first.");return;}try{const reviewId=`${p.id}_${auth.currentUser.uid}`;await setDoc(doc(db,"panelReviews",reviewId),{panelId:p.id,panelName:p.name||"Panel",rating:Number(stars.value),comment:comment.value.trim(),uid:auth.currentUser.uid,status:"pending",createdAt:serverTimestamp()},{merge:true});toast("Review submitted for moderation.");rateForm.classList.add("hidden");}catch(err){console.error(err);toast("Could not submit review. Please try again.");}});
    const shareBtn=document.createElement("button");shareBtn.type="button";shareBtn.className="panel-share-btn";shareBtn.textContent="🔗 Copy / Share link";shareBtn.onclick=()=>sharePanel(p);image.style.cursor="pointer";title.style.cursor="pointer";image.onclick=()=>openPanel(p);title.onclick=()=>openPanel(p);card.id="panel-"+panelSlug(p);rateForm.append(stars,comment,submit,hint);body.append(title,desc,meta,metric,link,shareBtn,rateBtn,rateForm); card.append(image, body); $("panelGrid").append(card);
  }
}
$("searchInput").addEventListener("input", render);
$("categoryFilter")?.addEventListener("change",render);
$("sortFilter")?.addEventListener("change",render);
$("filterRow").addEventListener("click", e => {
  const btn = e.target.closest("[data-filter]"); if (!btn) return;
  activeFilter = btn.dataset.filter;
  document.querySelectorAll(".filter").forEach(x => x.classList.toggle("active", x === btn)); render();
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
function renderAdvertisements() {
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
    const img = document.createElement("img"); img.src = safeUrl(ad.imageUrl); img.alt = ad.name || "Sponsored advertisement"; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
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
  if (sponsorCountdownTimer) clearInterval(sponsorCountdownTimer);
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
$("continueDownloadLink").addEventListener("click", async e => {
  e.preventDefault();
  if ($("continueDownloadLink").disabled || !pendingDownloadUrl || pendingDownloadUrl === "#") return;
  if(pendingDownloadPanel) await recordDownloadEvent(pendingDownloadPanel);
  window.location.assign(pendingDownloadUrl);
});
onSnapshot(doc(db, "siteSettings", "downloadSponsor"), snapshot => {
  const data = snapshot.exists() ? snapshot.data() : null;
  downloadSponsorSettings = data
    ? { enabled: data.enabled === true, url: safeUrl(data.url) === "#" ? "" : data.url, delaySeconds: Number(data.delaySeconds) || 4 }
    : { enabled: true, url: "https://araplhn.org/4/0df96996a1d64e0ecf6edf9c77af58e6", delaySeconds: 4 };
  render();
}, error => console.warn("Download sponsor settings unavailable:", error));


// Public announcement center. Only active and unexpired notices are displayed.
onSnapshot(query(collection(db,"notifications"),where("status","==","active"),orderBy("createdAt","desc"),limit(20)),snap=>{
  const now=new Date().toISOString().slice(0,10);const items=snap.docs.map(d=>({id:d.id,...d.data()})).filter(n=>n.status==="active"&&(!n.expiryDate||n.expiryDate>=now));
  const list=$("notificationList");list.replaceChildren();$("notificationCount").textContent=items.length;
  if(!items.length){list.innerHTML='<p class="muted">No new announcements right now.</p>';$("notificationCenter").classList.add("is-empty");return;}
  $("notificationCenter").classList.remove("is-empty");items.forEach(n=>{const card=document.createElement("article");card.className=`notification-card priority-${n.priority||"normal"}`;const title=document.createElement("b");title.textContent=n.title||"Announcement";const body=document.createElement("p");body.textContent=n.body||"";const tag=document.createElement("small");tag.textContent=(n.priority||"normal").toUpperCase();card.append(tag,title,body);list.append(card);});
},err=>console.warn("Announcements unavailable",err));

// Maintenance mode is public-readable; admin.html remains independent and accessible.
onSnapshot(doc(db,"siteSettings","maintenance"),snap=>{
  const d=snap.exists()?snap.data():{};const screen=$("maintenanceScreen");if(!screen)return;
  screen.classList.toggle("hidden",d.enabled!==true);if(d.enabled===true){$("maintenancePublicTitle").textContent=d.title||"We’ll be back soon";$("maintenancePublicMessage").textContent=d.message||"IDOL X PANEL is being updated.";$("maintenancePublicReturn").textContent=d.returnAt?`Estimated return: ${new Date(d.returnAt).toLocaleString()}`:"";$("publicMain").classList.add("maintenance-active");}
  else $("publicMain").classList.remove("maintenance-active");
},err=>console.warn("Maintenance setting unavailable",err));

// Approximate, client-reported download events; no personal identifiers are stored.
onSnapshot(query(collection(db,"downloadEvents"),orderBy("createdAt","desc"),limit(500)),snap=>{
  downloadCounts={};snap.docs.forEach(d=>{const x=d.data();if(x.panelId)downloadCounts[x.panelId]=(downloadCounts[x.panelId]||0)+1;});
  renderTrending();render();
},err=>console.warn("Download stats unavailable",err));
onSnapshot(query(collection(db,"panelReviews"),where("status","==","approved"),limit(500)),snap=>{
  reviewStats={};snap.docs.forEach(d=>{const r=d.data();if(!r.panelId)return;const x=reviewStats[r.panelId]||(reviewStats[r.panelId]={sum:0,count:0,avg:0});x.sum+=Number(r.rating)||0;x.count++;x.avg=x.sum/x.count;});renderTrending();render();
},err=>console.warn("Review stats unavailable",err));
function renderTrending(){
  const section=$("trendingSection"),grid=$("trendingGrid");
  if(!section||!grid)return;
  grid.replaceChildren();
  const top=[...panels]
    .filter(p=>(downloadCounts[p.id]||0)>0)
    .sort((a,b)=>(downloadCounts[b.id]||0)-(downloadCounts[a.id]||0))
    .slice(0,6);

  // Keep the homepage clean until genuine download activity exists.
  section.classList.toggle("hidden",top.length===0);
  if(!top.length)return;

  top.forEach((p,index)=>{
    // Make the entire Trending card open the same URL as its Download button.
    const panelUrl = safeUrl(p.downloadUrl);
    const card=document.createElement(panelUrl === "#" ? "article" : "a");
    card.className="trending-card";
    if(panelUrl !== "#"){
      card.href=panelUrl(p);card.removeAttribute("target");
      card.target="_blank";
      card.rel="noopener noreferrer";
      card.setAttribute("aria-label",`Open ${p.name || "Panel"} download link`);
    }
    const image=document.createElement("div");
    image.className="trending-card-image";
    const showFallback=()=>{
      image.replaceChildren();
      const fallback=document.createElement("span");
      fallback.className="fallback-x";fallback.textContent="X";image.append(fallback);
    };
    if(p.logoUrl){
      const img=document.createElement("img");
      // Match Latest Panels: use the stored logo URL directly (safeUrl rejects some valid storage URLs).
      img.src=p.logoUrl;img.alt=(p.name||"Panel")+" logo";img.loading="lazy";
      img.onerror=showFallback;
      image.append(img);
    }else showFallback();
    const rank=document.createElement("span");
    rank.className="trending-rank";rank.textContent=`#${index+1} TRENDING`;
    const name=document.createElement("b");name.textContent=p.name||"Panel";
    const category=document.createElement("small");category.textContent=p.category||"PANEL";
    const count=document.createElement("span");
    count.className="trending-count";
    count.textContent=`🔥 ${downloadCounts[p.id]||0} downloads`;
    card.append(image,rank,name,category,count);
    grid.append(card);
  });
}
async function recordDownloadEvent(panel){try{const key=`idolx-download-${panel.id}`;const last=Number(localStorage.getItem(key)||0);if(Date.now()-last<12*60*60*1000)return;localStorage.setItem(key,String(Date.now()));await addDoc(collection(db,"downloadEvents"),{panelId:panel.id,panelName:String(panel.name||"Panel").slice(0,100),createdAt:serverTimestamp()});}catch(e){console.warn("Download event was not recorded",e);}}

function setupAdSense() {
  // AdSense is intentionally off until Google approves this site and a valid publisher ID is configured.
  if (!ADSENSE_AUTO_ADS_ENABLED || !/^ca-pub-\d{16}$/.test(ADSENSE_PUBLISHER_ID)) return;
  const script = document.createElement("script"); script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_PUBLISHER_ID)}`;
  script.crossOrigin = "anonymous"; document.head.append(script);
}
setupAdSense();
onSnapshot(collection(db, "sponsors"), snapshot => {
  sponsors = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderSponsorShowcase(); render();
}, error => console.warn("Sponsor list unavailable:", error));

const adsQuery = collection(db, "advertisements");
onSnapshot(adsQuery, snapshot => {
  advertisements = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderAdvertisements();
}, error => { console.warn("Advertisement list unavailable:", error); });

const panelsQuery = query(collection(db, "panels"), orderBy("createdAt", "desc"));
onSnapshot(panelsQuery, snapshot => {
  panels = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  const cats=[...new Set(panels.map(p=>p.category||"Other"))].sort();const select=$("categoryFilter");if(select){const old=select.value;select.innerHTML='<option value="all">All categories</option>';cats.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;select.append(o);});select.value=cats.includes(old)?old:"all";}
  render();
  renderTrending();
  handleDeepLink();
}, error => {
  $("panelGrid").innerHTML = "";
  $("emptyState").classList.remove("hidden");
  $("emptyState").textContent = "Could not load panels. Please check your internet connection.";
  console.error(error);
});
