import { auth, db, ADMIN_UIDS, googleProvider } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, Timestamp, writeBatch, limit } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
let currentUser = null, currentPanels = [], currentAds = [], currentSponsors = [], selectedImageUrl = "", selectedAppImageUrl = "", processedAppLogo = null, selectedAppCoverUrl = "", processedAppCover = null;
function message(id, text, error=false) { const el=$(id); el.textContent=text; el.classList.toggle("error",error); }
async function pwHash(pw){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("idolx:"+pw));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function youtubeId(v){const s=String(v||"").trim();if(!s)return "";let m=s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/);if(m)return m[1];if(/^[A-Za-z0-9_-]{11}$/.test(s))return s;return null;}
async function passwordField(inputId,clearId,existingId){if($(clearId)?.checked)return "";const v=$(inputId)?.value.trim();if(v)return pwHash(v);if(existingId){try{const s=await getDoc(doc(db,"panels",existingId));return s.data()?.downloadPasswordHash||"";}catch(_){return "";}}return "";}

// Download links are stored sealed (ix1.) so the public Firestore read does
// not hand out plain URLs; user.js decodes only after OTP/sponsor steps.
// Deterrent, not encryption — see the note in user.js.
const _vk=String.fromCharCode(73,100,111,108,88,33,80,97,110,101,108,35,50,48,50,54,36,118,97,117,108,116);
function vaultEncode(v,field){const s=String(v||"").trim();if(!s||s.startsWith("ix1."))return s;const d=new TextEncoder().encode(s);const k=_vk+":"+field;const x=d.map((b,i)=>b^k.charCodeAt(i%k.length));let t="";x.forEach(b=>t+=String.fromCharCode(b));return "ix1."+btoa(t).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function vaultDecode(v,field){const s=String(v||"");if(!s.startsWith("ix1."))return s;try{const b=atob(s.slice(4).replace(/-/g,"+").replace(/_/g,"/"));const k=_vk+":"+field;const x=Uint8Array.from(b,(c,i)=>c.charCodeAt(0)^k.charCodeAt(i%k.length));const out=new TextDecoder().decode(x);if(/^https?:\/\//i.test(out))return out;const plain=new TextDecoder().decode(Uint8Array.from(b,c=>c.charCodeAt(0)));return /^https?:\/\//i.test(plain)?plain:out;}catch{return "";}}
// Update-link history (18 Dec): newest-first list per form; legacy single
// latestUpdateUrl migrates into the list on edit. Saved as updateLinks[]
// plus latestUpdateUrl/latestUpdateAt/updateInfo synced to the newest entry.
const updateHistState={panel:[],app:[]};
function histFromDoc(p){
  const hist=Array.isArray(p.updateLinks)?p.updateLinks:[];
  const out=hist.filter(e=>e&&e.url).map(e=>({url:vaultDecode(e.url,"latestUpdateUrl"),info:e.info||"",addedAt:typeof e.addedAt==="number"?e.addedAt:(e.addedAt&&typeof e.addedAt.toMillis==="function"?e.addedAt.toMillis():(e.addedAt&&typeof e.addedAt.seconds==="number"?e.addedAt.seconds*1000:0))}));
  if(!out.length&&p.latestUpdateUrl)out.push({url:vaultDecode(p.latestUpdateUrl,"latestUpdateUrl"),info:p.updateInfo||"",addedAt:p.latestUpdateAt?(typeof p.latestUpdateAt.toMillis==="function"?p.latestUpdateAt.toMillis():(typeof p.latestUpdateAt.seconds==="number"?p.latestUpdateAt.seconds*1000:new Date(p.latestUpdateAt).getTime()||0)):0});
  return out;
}
function renderUpdateHistory(kind){
  const box=$(kind+"UpdateHistory");if(!box)return;box.innerHTML="";
  const list=updateHistState[kind];
  if(!list.length){box.innerHTML='<p class="muted">Ekhono kono updated link nai.</p>';return;}
  list.forEach((e,i)=>{
    const row=document.createElement("div");row.className="update-history-row";
    const txt=document.createElement("span");
    const d=e.addedAt?new Date(e.addedAt).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"";
    txt.textContent=(i===0?"🆕 ":"⬆ ")+(d?d+" · ":"")+(e.info?e.info+" · ":"")+e.url;
    const del=document.createElement("button");del.type="button";del.className="mini-btn danger-btn";del.textContent="Delete";
    del.addEventListener("click",async()=>{if(await askConfirm("Ei updated link-ta history theke delete korba?")){list.splice(i,1);renderUpdateHistory(kind);}});
    row.append(txt,del);box.append(row);
  });
}
function collectUpdateHistory(kind,newUrlId,newInfoId){
  const list=[...updateHistState[kind]];
  const nu=$(newUrlId)?.value.trim()||"";
  if(nu)list.unshift({url:nu,info:$(newInfoId)?.value.trim()||"",addedAt:Date.now()});
  return list;
}
function historyFields(list){
  const newest=list[0];
  return {
    updateLinks:list.map(e=>({url:vaultEncode(e.url,"latestUpdateUrl"),info:e.info||"",addedAt:e.addedAt||Date.now()})),
    latestUpdateUrl:newest?vaultEncode(newest.url,"latestUpdateUrl"):"",
    latestUpdateAt:newest?new Date(newest.addedAt||Date.now()):"",
    updateInfo:newest?(newest.info||""):""
  };
}
// In-page confirm modal (23 Dec 2026): native window.confirm() gets
// dismissed by automation/embedded browsers, which blocked SAFE MERGE
// restore. Same yes/no logic, rendered in-page with Confirm/Cancel.
function askConfirm(text){
  return new Promise(resolve=>{
    document.getElementById("ixConfirmModal")?.remove();
    const wrap=document.createElement("div");wrap.id="ixConfirmModal";
    wrap.setAttribute("role","alertdialog");wrap.setAttribute("aria-modal","true");
    wrap.style.cssText="position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(8,4,20,.72)";
    const box=document.createElement("div");
    box.style.cssText="max-width:420px;width:100%;background:linear-gradient(160deg,#241243,#150a2e);border:1px solid rgba(255,200,80,.45);border-radius:18px;padding:22px;color:#fff;box-shadow:0 24px 60px rgba(0,0,0,.55);font:inherit";
    const msg=document.createElement("p");msg.textContent=text;
    msg.style.cssText="margin:0 0 18px;line-height:1.55;font-size:15px";
    const row=document.createElement("div");
    row.style.cssText="display:flex;gap:10px;justify-content:flex-end";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel";
    cancel.style.cssText="padding:11px 20px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font-weight:700;cursor:pointer";
    const ok=document.createElement("button");ok.type="button";ok.textContent="Confirm";
    ok.style.cssText="padding:11px 22px;border-radius:999px;border:0;background:linear-gradient(90deg,#8b3dff,#ffc850);color:#1a0b33;font-weight:800;cursor:pointer";
    const done=v=>{document.removeEventListener("keydown",onKey);wrap.remove();resolve(v);};
    const onKey=e=>{if(e.key==="Escape")done(false);if(e.key==="Enter")done(true);};
    cancel.onclick=()=>done(false);ok.onclick=()=>done(true);
    wrap.addEventListener("click",e=>{if(e.target===wrap)done(false);});
    document.addEventListener("keydown",onKey);
    row.append(cancel,ok);box.append(msg,row);wrap.append(box);document.body.append(wrap);ok.focus();
  });
}
function toast(text) { const el=$("toast"); el.textContent=text; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); }
// Lamp gate first (15 Dec 2026): even with a saved Firebase session, the
// dark lamp room shows first. Dashboard/login reveal only after chain pull.
let lampOn = $("loginPanel").classList.contains("lamp-on");
let lampRevealTimer = null;
function setAdminView(user) {
  const allowed = !!user && ADMIN_UIDS.includes(user.uid);
  const reveal = allowed && lampOn;
  clearTimeout(lampRevealTimer);
  if (reveal) {
    // Keep the lit lamp visible first (video: chain -> light glows -> login),
    // only then swap to dashboard. Instant hide made the glow invisible.
    $("loginPanel").classList.remove("hidden");
    $("dashboard").classList.add("hidden");
    lampRevealTimer = setTimeout(() => {
      if (lampOn && currentUser && ADMIN_UIDS.includes(currentUser.uid)) {
        $("loginPanel").classList.add("hidden");
        $("dashboard").classList.remove("hidden");
      }
    }, 1500);
  } else {
    $("loginPanel").classList.remove("hidden");
    $("dashboard").classList.add("hidden");
  }
  if (user && !allowed) { message("loginMessage", "This account is not authorized as an administrator.", true); signOut(auth); }
}
window.addEventListener("lamp-toggle", e => { lampOn = !!e.detail?.on; setAdminView(currentUser); });
onAuthStateChanged(auth, user => { currentUser=user; setAdminView(user); if (user && ADMIN_UIDS.includes(user.uid)) { subscribePanels(); subscribeUsers(); subscribeReports(); subscribeAds(); subscribeSponsors(); loadSponsorSettings(); initProfessionalTools(); } });


$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); message("loginMessage", "Signing in...");
  try { await signInWithEmailAndPassword(auth, $("adminEmail").value.trim(), $("adminPassword").value); }
  catch (err) { message("loginMessage", "Login failed: " + (err.code || err.message || "Unknown error"), true); }
});
$("googleAdminLoginBtn").addEventListener("click", async () => {
  message("loginMessage", "Opening Google sign-in...");
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const details = {
      "auth/popup-blocked": "Popup blocked. Allow popups or open the site in Chrome.",
      "auth/popup-closed-by-user": "Google sign-in was closed before completion.",
      "auth/unauthorized-domain": "This Netlify domain is not authorized in Firebase Authentication.",
      "auth/operation-not-allowed": "Google sign-in is not enabled in Firebase.",
      "auth/account-exists-with-different-credential": "This email already uses another sign-in method. Use email/password or link Google in Firebase."
    };
    message("loginMessage", details[err.code] || `Google login failed: ${err.code || err.message || "Unknown error"}`, true);
    console.error("Admin Google login error:", err);
  }
});

$("logoutBtn").addEventListener("click", () => signOut(auth));


// --- feature admin fields (21 Dec 2026): status/info + screenshots ---
function featureFields(prefix){
  const shots=($(prefix+"Screenshots")?.value||"").split(/\n+/).map(x=>x.trim()).filter(Boolean).slice(0,6);
  return {visibility:["unlisted","private"].includes($(prefix+"Visibility")?.value)?$(prefix+"Visibility").value:"public",workingStatus:$(prefix+"WorkingStatus")?.value||"working",lastTestedAt:$(prefix+"LastTested")?.value||"",androidVersion:$(prefix+"AndroidVersion")?.value.trim()||"",rootRequired:$(prefix+"RootRequired")?.value==="yes"?"yes":"no",screenshots:shots};
}
function validScreenshots(prefix){return featureFields(prefix).screenshots.every(validHttpUrl);}
function fillFeatureFields(prefix,item){
  if($(prefix+"Visibility"))$(prefix+"Visibility").value=["unlisted","private"].includes(item.visibility)?item.visibility:"public";
  if($(prefix+"WorkingStatus"))$(prefix+"WorkingStatus").value=["testing","broken"].includes(item.workingStatus)?item.workingStatus:"working";
  if($(prefix+"LastTested"))$(prefix+"LastTested").value=typeof item.lastTestedAt==="string"?item.lastTestedAt.slice(0,10):"";
  if($(prefix+"AndroidVersion"))$(prefix+"AndroidVersion").value=item.androidVersion||"";
  if($(prefix+"RootRequired"))$(prefix+"RootRequired").value=item.rootRequired==="yes"?"yes":"no";
  if($(prefix+"Screenshots"))$(prefix+"Screenshots").value=(Array.isArray(item.screenshots)?item.screenshots:[]).join("\n");
}
function statusLabel(v){return {testing:"🧪 Testing",broken:"⛔ Broken"}[v]||"✅ Working";}
function visibilityOf(p){return ["unlisted","private"].includes(p.visibility)?p.visibility:"public";}
function visibilityLabel(v){return {unlisted:"🔗 Unlisted",private:"🔒 Private"}[v]||"🌐 Public";}

// ---- Separate admin sections: Panels tab / Apps tab (15 Dec 2026) ----
function switchAdminTab(tab){
  const apps=tab==="apps",banners=tab==="banners",users=tab==="users",reports=tab==="reports";
  $("panelsSection")?.classList.toggle("hidden",apps||banners||users||reports);
  $("appsSection")?.classList.toggle("hidden",!apps);
  $("bannersSection")?.classList.toggle("hidden",!banners);
  $("usersSection")?.classList.toggle("hidden",!users);
  $("reportsSection")?.classList.toggle("hidden",!reports);
  $("panelsOnlyTools")?.classList.toggle("hidden",apps||banners||users||reports);
  $("tabPanelsBtn")?.classList.toggle("active",!apps&&!banners&&!users);
  $("tabAppsBtn")?.classList.toggle("active",apps);
  $("tabBannersBtn")?.classList.toggle("active",banners);
  $("tabUsersBtn")?.classList.toggle("active",users);
  $("tabReportsBtn")?.classList.toggle("active",reports);
  $("tabPanelsBtn")?.setAttribute("aria-selected",String(!apps&&!banners&&!users));
  $("tabAppsBtn")?.setAttribute("aria-selected",String(apps));
  $("tabBannersBtn")?.setAttribute("aria-selected",String(banners));
  $("tabUsersBtn")?.setAttribute("aria-selected",String(users));
  $("tabReportsBtn")?.setAttribute("aria-selected",String(reports));
  try{history.replaceState(null,"",apps?"#apps":banners?"#banners":users?"#users":reports?"#reports":"#panels");}catch(e){}
}
$("tabPanelsBtn")?.addEventListener("click",()=>switchAdminTab("panels"));
$("tabAppsBtn")?.addEventListener("click",()=>switchAdminTab("apps"));
$("tabBannersBtn")?.addEventListener("click",()=>switchAdminTab("banners"));
$("tabUsersBtn")?.addEventListener("click",()=>switchAdminTab("users"));
$("tabReportsBtn")?.addEventListener("click",()=>switchAdminTab("reports"));
if(location.hash==="#apps")switchAdminTab("apps");
if(location.hash==="#banners")switchAdminTab("banners");
if(location.hash==="#users")switchAdminTab("users");
if(location.hash==="#reports")switchAdminTab("reports");

renderUpdateHistory("panel");renderUpdateHistory("app");
function subscribePanels() {
  const q=query(collection(db,"panels"),orderBy("createdAt","desc"));
  onSnapshot(q, snap => { currentPanels=snap.docs.map(d=>({id:d.id,...d.data()})); if(currentPanels.length&&!window.__edgeSeedDone){scheduleEdgeSync();} renderManageList(); renderSponsorPanelChoices(); if($("analyticsPanelCount"))$("analyticsPanelCount").textContent=currentPanels.filter(p=>p.type!=="app").length; },
    err => { $("manageList").textContent="Could not load panels. Check Firestore rules."; if($("appManageList"))$("appManageList").textContent="Could not load apps. Check Firestore rules."; console.error(err); });
}
function makeManageRow(p, editFn){
  const row=document.createElement("div"); row.className="manage-item";
  const thumb=document.createElement("div"); thumb.className="manage-thumb";
  if(p.logoUrl){const im=document.createElement("img");im.src=p.logoUrl;im.alt="";thumb.append(im);}else thumb.textContent="X";
  const info=document.createElement("div"); info.className="manage-info";
  const name=document.createElement("b"); name.textContent=p.name||"Untitled";
  const sub=document.createElement("small"); sub.textContent=[visibilityLabel(visibilityOf(p)),statusLabel(p.workingStatus),p.category,p.version,p.size].filter(Boolean).join(" · ");
  info.append(name,sub);
  const actions=document.createElement("div"); actions.className="manage-actions";
  const vis=document.createElement("button");vis.className="mini-btn";vis.textContent=visibilityLabel(visibilityOf(p));vis.title="Click: Public → Unlisted → Private";vis.addEventListener("click",async()=>{const order=["public","unlisted","private"];const next=order[(order.indexOf(visibilityOf(p))+1)%3];vis.disabled=true;try{await updateDoc(doc(db,"panels",p.id),{visibility:next,updatedAt:serverTimestamp()});}catch(e){vis.disabled=false;alert("Visibility change hoilo na: "+(e.message||e));}});
  const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.addEventListener("click",()=>editFn(p));
  const del=document.createElement("button");del.className="mini-btn danger-btn";del.textContent="Delete";del.addEventListener("click",()=>removePanel(p));
  actions.append(vis,edit,del);row.append(thumb,info,actions);return row;
}
function renderManageList() {
  const panels=currentPanels.filter(p=>p.type!=="app");
  const apps=currentPanels.filter(p=>p.type==="app");
  $("panelCount").textContent=panels.length;
  $("manageList").innerHTML="";
  if (!panels.length) $("manageList").innerHTML='<p class="muted">No panels published yet. Add your first panel.</p>';
  else panels.forEach(p=>$("manageList").append(makeManageRow(p,editPanel)));
  if($("appCount"))$("appCount").textContent=apps.length;
  if($("appManageList")){
    $("appManageList").innerHTML="";
    if(!apps.length)$("appManageList").innerHTML='<p class="muted">No apps published yet. Add your first app.</p>';
    else apps.forEach(p=>$("appManageList").append(makeManageRow(p,editApp)));
  }
}
// ---- Panels section (previous settings, unchanged) ----
function editPanel(p) {
  switchAdminTab("panels");
  $("panelId").value=p.id; $("panelName").value=p.name||""; $("panelDescription").value=p.description||"";
  $("panelPassword").value="";$("panelPasswordClear").checked=false;$("panelPassword").placeholder=p.downloadPasswordHash?"🔐 Password set ache — notun likhle change hobe":"e.g. 5454 — blank = no password";$("panelCategory").value=p.category||""; $("panelVersion").value=p.version||""; if($("panelSize"))$("panelSize").value=p.size||""; fillFeatureFields("panel",p); $("panelDownload").value=vaultDecode(p.downloadUrl,"downloadUrl"); if($("panelYoutube"))$("panelYoutube").value=p.youtubeUrl||""; updateHistState.panel=histFromDoc(p);renderUpdateHistory("panel");if($("panelNewUpdateUrl"))$("panelNewUpdateUrl").value="";if($("panelNewUpdateInfo"))$("panelNewUpdateInfo").value="";
  selectedImageUrl=p.logoUrl||""; $("imagePreviewWrap").classList.toggle("hidden",!selectedImageUrl);
  if(selectedImageUrl)$("imagePreview").src=selectedImageUrl;
  $("formTitle").textContent="Edit panel";$("savePanelBtn").textContent="Save changes ↗";
  $("cancelEditBtn").classList.remove("hidden");$("panelsSection")?.scrollIntoView({behavior:"smooth"});
}
function resetForm() {
  $("panelForm").reset();$("panelId").value="";selectedImageUrl="";updateHistState.panel=[];renderUpdateHistory("panel");
  $("imagePreviewWrap").classList.add("hidden");$("formTitle").textContent="Add new panel";
  $("savePanelBtn").textContent="Publish panel ↗";$("cancelEditBtn").classList.add("hidden");message("panelMessage","");
}
$("cancelEditBtn").addEventListener("click",resetForm);
// ---- Apps section (own form/list) ----
function appCategoryValue(){
  const sel=$("appCategorySelect"),cus=$("appCategoryCustom");
  if(!sel)return "";
  return sel.value==="__custom"?(cus?.value.trim()||""):sel.value;
}
function setAppCategory(v){
  const sel=$("appCategorySelect"),cus=$("appCategoryCustom");if(!sel)return;
  const opts=[...sel.options].map(o=>o.value);
  if(opts.includes(v)){sel.value=v;if(cus){cus.value="";cus.style.display="none";}}
  else if(v){sel.value="__custom";if(cus){cus.value=v;cus.style.display="block";}}
  else{sel.value="";if(cus){cus.value="";cus.style.display="none";}}
}
$("appCategorySelect")?.addEventListener("change",()=>{const cus=$("appCategoryCustom");if(cus)cus.style.display=$("appCategorySelect").value==="__custom"?"block":"none";});
function editApp(p) {
  switchAdminTab("apps");
  $("appId").value=p.id; $("appName").value=p.name||""; $("appDescription").value=p.description||"";
  $("appPassword").value="";$("appPasswordClear").checked=false;$("appPassword").placeholder=p.downloadPasswordHash?"🔐 Password set ache — notun likhle change hobe":"e.g. 5454 — blank = no password";setAppCategory(p.category||""); $("appVersion").value=p.version||""; $("appSize").value=p.size||""; fillFeatureFields("app",p);
  $("appDownload").value=vaultDecode(p.downloadUrl,"downloadUrl"); if($("appYoutube"))$("appYoutube").value=p.youtubeUrl||""; updateHistState.app=histFromDoc(p);renderUpdateHistory("app");if($("appNewUpdateUrl"))$("appNewUpdateUrl").value="";if($("appNewUpdateInfo"))$("appNewUpdateInfo").value="";
  $("appOriginalUrl").value=vaultDecode(p.originalApkUrl,"originalApkUrl");
  if($("appAbout"))$("appAbout").value=p.about||"";
  if($("appDeveloper"))$("appDeveloper").value=p.developer||"";
  if($("appEdition"))$("appEdition").value=p.edition||"";
  if($("appPlayUrl"))$("appPlayUrl").value=p.playStoreUrl||"";
  if($("appStoreUrl"))$("appStoreUrl").value=p.appStoreUrl||"";
  selectedAppImageUrl=p.logoUrl||""; $("appLogoUrl").value=/^https?:/.test(p.logoUrl||"")?p.logoUrl:"";
  $("appImagePreviewWrap").classList.toggle("hidden",!selectedAppImageUrl);
  if(selectedAppImageUrl)$("appImagePreview").src=selectedAppImageUrl;
  selectedAppCoverUrl=p.coverUrl||"";processedAppCover=null;
  if($("appCoverUrl"))$("appCoverUrl").value=/^https?:/.test(p.coverUrl||"")?p.coverUrl:"";
  $("appCoverPreviewWrap")?.classList.toggle("hidden",!selectedAppCoverUrl);
  if(selectedAppCoverUrl&&$("appCoverPreview"))$("appCoverPreview").src=selectedAppCoverUrl;
  $("appFormTitle").textContent="📱 Edit app — version & links update koro";
  $("saveAppBtn").textContent="💾 Save app update ↗";
  $("cancelAppEditBtn").classList.remove("hidden");$("appsSection")?.scrollIntoView({behavior:"smooth"});
}
function resetAppForm() {
  $("appForm").reset();$("appId").value="";updateHistState.app=[];renderUpdateHistory("app");selectedAppImageUrl="";processedAppLogo=null;selectedAppCoverUrl="";processedAppCover=null;setAppCategory("");
  $("appImagePreviewWrap").classList.add("hidden");$("appCoverPreviewWrap")?.classList.add("hidden");$("appFormTitle").textContent="Add new app";
  $("saveAppBtn").textContent="📱 Publish app ↗";$("cancelAppEditBtn").classList.add("hidden");message("appMessage","");
}
$("cancelAppEditBtn")?.addEventListener("click",resetAppForm);
$("appLogoUrl")?.addEventListener("input",()=>{const v=$("appLogoUrl").value.trim();if(validHttpUrl(v)){$("appImagePreview").src=v;$("appImagePreviewWrap").classList.remove("hidden");}});
$("appCoverUrl")?.addEventListener("input",()=>{const v=$("appCoverUrl").value.trim();if(validHttpUrl(v)){$("appCoverPreview").src=v;$("appCoverPreviewWrap").classList.remove("hidden");}});
$("appCoverImage")?.addEventListener("change",async()=>{
  const file=$("appCoverImage").files[0];processedAppCover=null;if(!file)return;
  if(file.size>5*1024*1024){message("appMessage","Cover image must be 5 MB or smaller.",true);$("appCoverImage").value="";return;}
  if(!file.type.startsWith("image/")){message("appMessage","Please select a cover image file.",true);$("appCoverImage").value="";return;}
  try{
    message("appMessage","Cover 960×540 (16:9) kore nicchi...");
    const dataUrl=await compressCover(file,"");
    processedAppCover={file,dataUrl};
    $("appCoverPreview").src=dataUrl;$("appCoverPreviewWrap").classList.remove("hidden");
    message("appMessage","Cover ready: 960×540 ✓");
  }catch(err){console.error(err);message("appMessage",err?.message||"Cover process kora jayni.",true);$("appCoverImage").value="";}
});
function bindImagePreview(inputId,msgId,previewId,wrapId){
  $(inputId)?.addEventListener("change",()=>{
    const file=$(inputId).files[0];if(!file)return;
    if(file.size>5*1024*1024){message(msgId,"Original image must be 5 MB or smaller.",true);$(inputId).value="";return;}
    if(!file.type.startsWith("image/")){message(msgId,"Please select an image file.",true);return;}
    $(previewId).src=URL.createObjectURL(file);$(wrapId).classList.remove("hidden");
  });
}
bindImagePreview("panelImage","panelMessage","imagePreview","imagePreviewWrap");
$("appImage")?.addEventListener("change",async()=>{
  const file=$("appImage").files[0];processedAppLogo=null;if(!file)return;
  if(file.size>5*1024*1024){message("appMessage","Original image must be 5 MB or smaller.",true);$("appImage").value="";return;}
  if(!file.type.startsWith("image/")){message("appMessage","Please select an image file.",true);$("appImage").value="";return;}
  try{
    message("appMessage","Logo 512×512 (1:1) kore nicchi...");
    const dataUrl=await compressLogo(file,"",true);
    processedAppLogo={file,dataUrl};
    $("appImagePreview").src=dataUrl;$("appImagePreviewWrap").classList.remove("hidden");
    message("appMessage","Logo ready: 512×512 ✓");
  }catch(err){console.error(err);message("appMessage",err?.message||"Logo process kora jayni.",true);$("appImage").value="";}
});
function validHttpUrl(value) { try { const u=new URL(value);return ["https:","http:"].includes(u.protocol); } catch{return false;} }

// Compress the selected logo in the browser and store a small WebP data URL
// in Firestore. This avoids requiring Firebase Cloud Storage / Blaze billing.
async function compressLogo(file, existingUrl="", square512=false) {
  if (!file) return existingUrl;
  if (!("createImageBitmap" in window)) throw new Error("Your browser cannot process this image. Try Chrome.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (square512) {
    // App logo: center-crop to 1:1, always output exactly 512x512
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = Math.round((bitmap.width - side) / 2);
    const sy = Math.round((bitmap.height - side) / 2);
    canvas.width = 512; canvas.height = 512;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, 512, 512);
  } else {
    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close?.();
  let quality = 0.72;
  let dataUrl = canvas.toDataURL("image/webp", quality);
  while (dataUrl.length > 600000 && quality > 0.35) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL("image/webp", quality);
  }
  if (dataUrl.length > 650000) throw new Error("Logo is too detailed/large after compression. Choose a smaller image.");
  return dataUrl;
}
// App cover: center-crop to exact 16:9, output 960x540 WebP data URL.
async function compressCover(file, existingUrl="") {
  if (!file) return existingUrl;
  if (!("createImageBitmap" in window)) throw new Error("Your browser cannot process this image. Try Chrome.");
  const bitmap = await createImageBitmap(file);
  const target = 16/9, srcRatio = bitmap.width/bitmap.height;
  let sw, sh, sx, sy;
  if (srcRatio > target) { sh = bitmap.height; sw = Math.round(sh*target); sx = Math.round((bitmap.width-sw)/2); sy = 0; }
  else { sw = bitmap.width; sh = Math.round(sw/target); sx = 0; sy = Math.round((bitmap.height-sh)/2); }
  const canvas = document.createElement("canvas");
  canvas.width = 960; canvas.height = 540;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, 960, 540);
  bitmap.close?.();
  let quality = 0.7;
  let dataUrl = canvas.toDataURL("image/webp", quality);
  while (dataUrl.length > 420000 && quality > 0.32) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL("image/webp", quality);
  }
  if (dataUrl.length > 480000) throw new Error("Cover is too detailed/large after compression. Choose a simpler cover.");
  return dataUrl;
}
function publishErrorText(err){
  return err?.code === "permission-denied" ? "Firestore permission denied. Check Admin UID and Firestore Rules." :
    err?.code === "resource-exhausted" ? "Firestore document size limit reached. Use a smaller logo." :
    (err?.message || "Unknown error");
}

$("panelForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid)){message("panelMessage","Admin access required.",true);return;}
  const name=$("panelName").value.trim(), downloadUrl=$("panelDownload").value.trim();
  const ytRaw=$("panelYoutube")?.value.trim()||"", ytId=youtubeId(ytRaw);
  if(ytRaw&&!ytId){message("panelMessage","YouTube link thik na — youtu.be/... ba youtube.com/watch?v=... link dao.",true);return;}
  const youtubeUrl=ytId?`https://www.youtube.com/watch?v=${ytId}`:"";
  if(!validHttpUrl(downloadUrl)){message("panelMessage","Enter a valid http or https download link.",true);return;}
  if(!validScreenshots("panel")){message("panelMessage","Screenshot URL gula valid http/https link hote hobe, ek line-e ekta.",true);return;}
  const panelLatest=$("panelNewUpdateUrl")?.value.trim()||""; if(panelLatest&&!validHttpUrl(panelLatest)){message("panelMessage","Updated link must be a valid http or https link.",true);return;}
  const file=$("panelImage").files[0];
  $("savePanelBtn").disabled=true;message("panelMessage",file?"Compressing logo and publishing...":"Publishing panel...");
  try{
    const logoUrl=await compressLogo(file,selectedImageUrl);
    const data={...historyFields(collectUpdateHistory("panel","panelNewUpdateUrl","panelNewUpdateInfo")),downloadPasswordHash:await passwordField("panelPassword","panelPasswordClear",$("panelId").value),name,description:$("panelDescription").value.trim(),category:$("panelCategory").value.trim(),version:$("panelVersion").value.trim(),size:$("panelSize")?.value.trim()||"",...featureFields("panel"),type:"panel",downloadUrl:vaultEncode(downloadUrl,"downloadUrl"),youtubeUrl,logoUrl,updatedAt:serverTimestamp()};
    const id=$("panelId").value;
    if(id){await updateDoc(doc(db,"panels",id),data);await logAdminAction("panel.update",id,"Updated panel: "+data.name);toast("Panel updated successfully.");}
    else{data.createdAt=serverTimestamp();const created=await addDoc(collection(db,"panels"),data);await logAdminAction("panel.create",created.id,"Created panel: "+data.name);toast("Panel published successfully.");}
    resetForm();
  }catch(err){
    console.error(err);
    message("panelMessage","Publish failed: "+publishErrorText(err),true);
  }finally{$("savePanelBtn").disabled=false;}
});

$("appForm")?.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid)){message("appMessage","Admin access required.",true);return;}
  const name=$("appName").value.trim(), downloadUrl=$("appDownload").value.trim(), category=appCategoryValue();
  const ytRaw=$("appYoutube")?.value.trim()||"", ytId=youtubeId(ytRaw);
  if(ytRaw&&!ytId){message("appMessage","YouTube link thik na — youtu.be/... ba youtube.com/watch?v=... link dao.",true);return;}
  const youtubeUrl=ytId?`https://www.youtube.com/watch?v=${ytId}`:"";
  if(!category){message("appMessage","App category select koro.",true);return;}
  if(!validHttpUrl(downloadUrl)){message("appMessage","Enter a valid http or https download link.",true);return;}
  if(!validScreenshots("app")){message("appMessage","Screenshot URL gula valid http/https link hote hobe, ek line-e ekta.",true);return;}
  for(const id of ["appNewUpdateUrl","appOriginalUrl","appPlayUrl","appStoreUrl"]){const v=$(id)?.value.trim();if(v&&!validHttpUrl(v)){message("appMessage","Latest/Original/Store link must be a valid http or https link.",true);return;}}
  const file=$("appImage").files[0];
  $("saveAppBtn").disabled=true;message("appMessage",file?"Logo 512×512 kore publishing...":"Publishing app...");
  try{
    let logoUrl=(file&&processedAppLogo&&processedAppLogo.file===file)?processedAppLogo.dataUrl:await compressLogo(file,selectedAppImageUrl,true);
    const logoUrlField=$("appLogoUrl")?.value.trim();
    if(!file&&logoUrlField){if(!validHttpUrl(logoUrlField)){message("appMessage","Icon/logo URL must be a valid http or https link.",true);return;} logoUrl=logoUrlField;}
    const coverFile=$("appCoverImage")?.files[0];
    let coverUrl=(coverFile&&processedAppCover&&processedAppCover.file===coverFile)?processedAppCover.dataUrl:await compressCover(coverFile,selectedAppCoverUrl);
    const coverUrlField=$("appCoverUrl")?.value.trim();
    if(!coverFile&&coverUrlField){if(!validHttpUrl(coverUrlField)){message("appMessage","Cover URL must be a valid http or https link.",true);return;} coverUrl=coverUrlField;}
    const data={...historyFields(collectUpdateHistory("app","appNewUpdateUrl","appNewUpdateInfo")),downloadPasswordHash:await passwordField("appPassword","appPasswordClear",$("appId").value),name,description:$("appDescription").value.trim(),category,version:$("appVersion").value.trim(),type:"app",size:$("appSize").value.trim(),...featureFields("app"),originalApkUrl:$("appOriginalUrl").value.trim()?vaultEncode($("appOriginalUrl").value,"originalApkUrl"):"",about:$("appAbout")?.value.trim()||"",developer:$("appDeveloper")?.value.trim()||"",edition:$("appEdition")?.value.trim()||"",playStoreUrl:$("appPlayUrl")?.value.trim()||"",appStoreUrl:$("appStoreUrl")?.value.trim()||"",downloadUrl:vaultEncode(downloadUrl,"downloadUrl"),youtubeUrl,logoUrl,coverUrl,updatedAt:serverTimestamp()};
    const id=$("appId").value;
    if(id){await updateDoc(doc(db,"panels",id),data);await logAdminAction("app.update",id,"Updated app: "+data.name);toast("App updated successfully.");}
    else{data.createdAt=serverTimestamp();const created=await addDoc(collection(db,"panels"),data);await logAdminAction("app.create",created.id,"Created app: "+data.name);toast("App published successfully.");}
    resetAppForm();
  }catch(err){
    console.error(err);
    message("appMessage","Publish failed: "+publishErrorText(err),true);
  }finally{$("saveAppBtn").disabled=false;}
});
async function removePanel(p){
  const kind=p.type==="app"?"app":"panel";
  if(!await askConfirm(`Delete "${p.name}"? This cannot be undone.`))return;
  try{await deleteDoc(doc(db,"panels",p.id));await logAdminAction(kind+".delete",p.id,"Deleted "+kind+": "+p.name);toast(kind==="app"?"App deleted.":"Panel deleted.");}
  catch(e){console.error(e);toast("Delete failed. Check admin permissions.");}
}

// Direct advertisement management (separate collection; existing panel records remain untouched).
function subscribeAds() {
  onSnapshot(collection(db, "advertisements"), snap => {
    currentAds = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (Number(a.priority)||1) - (Number(b.priority)||1));
    renderAds(); renderBannerAdmin();
  }, err => { $("adList").textContent = "Could not load advertisements. Check Firestore rules."; console.error(err); });
}
function renderAds() {
  const directAds = currentAds.filter(a => a.position !== "banner_slider");
  $("adCount").textContent = directAds.length;
  const list = $("adList"); list.innerHTML = "";
  if (!directAds.length) { list.innerHTML = '<p class="muted">No advertisements added yet.</p>'; return; }
  directAds.forEach(ad => {
    const row = document.createElement("div"); row.className = "manage-item";
    const thumb = document.createElement("div"); thumb.className = "manage-thumb";
    if (ad.imageUrl) { const img = document.createElement("img"); img.src = ad.imageUrl; img.alt = ""; img.loading = "lazy"; thumb.append(img); } else thumb.textContent = "AD";
    const info = document.createElement("div"); info.className = "manage-info";
    const name = document.createElement("b"); name.textContent = ad.name || "Untitled ad";
    const sub = document.createElement("small"); sub.textContent = `${ad.position || "home_top"} · ${ad.status || "inactive"}`;
    info.append(name, sub);
    const actions = document.createElement("div"); actions.className = "manage-actions";
    const edit = document.createElement("button"); edit.className = "mini-btn"; edit.textContent = "Edit"; edit.addEventListener("click", () => editAd(ad));
    const del = document.createElement("button"); del.className = "mini-btn danger-btn"; del.textContent = "Delete"; del.addEventListener("click", async () => {
      if (!await askConfirm(`Delete advertisement "${ad.name}"?`)) return;
      try { await deleteDoc(doc(db, "advertisements", ad.id)); await logAdminAction("advertisement.delete",ad.id,"Deleted advertisement: "+ad.name); toast("Advertisement deleted."); }
      catch (e) { console.error(e); toast("Delete failed. Check admin permissions."); }
    });
    actions.append(edit, del); row.append(thumb, info, actions); list.append(row);
  });
}
function editAd(ad) {
  $("adId").value = ad.id; $("adName").value = ad.name || ""; $("adImageUrl").value = ad.imageUrl || "";
  $("adTargetUrl").value = ad.targetUrl || ""; $("adPosition").value = ad.position || "home_top";
  $("adPriority").value = ad.priority || 1; $("adStart").value = ad.startDate || ""; $("adEnd").value = ad.endDate || "";
  $("adStatus").value = ad.status || "inactive"; $("saveAdBtn").textContent = "Save changes ↗";
  $("cancelAdEdit").classList.remove("hidden"); window.scrollTo({top: document.body.scrollHeight, behavior: "smooth"});
}
function resetAdForm() {
  $("adForm").reset(); $("adId").value = ""; $("adPriority").value = "1";
  $("saveAdBtn").textContent = "Save advertisement ↗"; $("cancelAdEdit").classList.add("hidden"); message("adMessage", "");
}
$("cancelAdEdit").addEventListener("click", resetAdForm);
$("adForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!currentUser || !ADMIN_UIDS.includes(currentUser.uid)) { message("adMessage", "Admin access required.", true); return; }
  const imageUrl = $("adImageUrl").value.trim(), targetUrl = $("adTargetUrl").value.trim();
  if (!validHttpUrl(imageUrl) || !validHttpUrl(targetUrl)) { message("adMessage", "Enter valid http/https image and target URLs.", true); return; }
  const startDate = $("adStart").value, endDate = $("adEnd").value;
  if (startDate && endDate && endDate < startDate) { message("adMessage", "End date must be on or after start date.", true); return; }
  const data = { name: $("adName").value.trim(), imageUrl, targetUrl, position: $("adPosition").value,
    priority: Math.round(Math.max(1, Math.min(99, Number($("adPriority").value) || 1))), startDate, endDate,
    status: $("adStatus").value, type: "direct", updatedAt: serverTimestamp() };
  $("saveAdBtn").disabled = true; message("adMessage", "Saving advertisement...");
  try {
    const id = $("adId").value;
    if (id) { await updateDoc(doc(db, "advertisements", id), data); await logAdminAction("advertisement.update",id,"Updated advertisement: "+data.name); toast("Advertisement updated."); }
    else { data.createdAt = serverTimestamp(); const created=await addDoc(collection(db, "advertisements"), data); await logAdminAction("advertisement.create",created.id,"Created advertisement: "+data.name); toast("Advertisement added."); }
    resetAdForm();
  } catch (err) { console.error(err); message("adMessage", err?.code === "permission-denied" ? "Permission denied. Publish the updated Firestore rules." : (err.message || "Could not save advertisement."), true); }
  finally { $("saveAdBtn").disabled = false; }
});


// Unlimited panel-wise sponsor manager. Sponsor records live in their own collection;
// existing panel and advertisement documents are never rewritten by these operations.
function subscribeSponsors() {
  onSnapshot(collection(db, "sponsors"), snap => {
    currentSponsors = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (Number(a.sortOrder)||0) - (Number(b.sortOrder)||0));
    renderSponsors(); renderSponsorPanelChoices();
  }, err => { $("sponsorList").textContent = "Could not load sponsors. Check Firestore rules."; console.error(err); });
}
function assignedSponsorForPanel(panelId, exceptId="") {
  return currentSponsors.find(s => s.id !== exceptId && s.status === "active" && Array.isArray(s.panelIds) && s.panelIds.includes(panelId));
}
function renderSponsorPanelChoices(selectedIds=[]) {
  const wrap = $("sponsorPanelChoices"); if (!wrap) return;
  wrap.replaceChildren();
  const sponsorPanels=currentPanels.filter(p=>p.type!=="app");
  if (!sponsorPanels.length) { wrap.innerHTML = '<p class="muted">Publish a panel first, then assign sponsors here.</p>'; return; }
  sponsorPanels.forEach(panel => {
    const owner = assignedSponsorForPanel(panel.id, $("sponsorId")?.value || "");
    const label = document.createElement("label"); label.className = "sponsor-panel-option";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = panel.id; cb.checked = selectedIds.includes(panel.id);
    cb.disabled = !!owner && !selectedIds.includes(panel.id);
    const text = document.createElement("span"); text.textContent = panel.name || "Untitled panel";
    const note = document.createElement("small"); note.textContent = owner ? `Assigned to ${owner.name}` : (panel.category || "Available");
    label.append(cb, text, note); wrap.append(label);
  });
}
function renderSponsors() {
  $("sponsorCount").textContent = currentSponsors.length;
  const list = $("sponsorList"); list.replaceChildren();
  if (!currentSponsors.length) { list.innerHTML = '<p class="muted">No sponsors added yet. Add your first sponsor.</p>'; return; }
  currentSponsors.forEach(sponsor => {
    const row = document.createElement("div"); row.className = "manage-item";
    const thumb = document.createElement("div"); thumb.className = "manage-thumb sponsor-manage-thumb";
    const media = sponsor.mediaType === "video" ? document.createElement("video") : document.createElement("img"); media.src = sponsor.logoUrl || ""; media.alt = ""; if (sponsor.mediaType === "video") { media.muted = true; media.autoplay = true; media.loop = true; media.playsInline = true; } thumb.append(media);
    const info = document.createElement("div"); info.className = "manage-info";
    const name = document.createElement("b"); name.textContent = sponsor.name || "Sponsor";
    const sub = document.createElement("small");
    const count = Array.isArray(sponsor.panelIds) ? sponsor.panelIds.length : 0;
    sub.textContent = `${count} panel(s) · ${sponsor.status || "inactive"}`; info.append(name,sub);
    const actions = document.createElement("div"); actions.className = "manage-actions";
    const edit = document.createElement("button"); edit.className = "mini-btn"; edit.textContent = "Edit"; edit.addEventListener("click",()=>editSponsor(sponsor));
    const del = document.createElement("button"); del.className = "mini-btn danger-btn"; del.textContent = "Delete"; del.addEventListener("click",async()=>{
      if (!await askConfirm(`Delete sponsor "${sponsor.name}"?`)) return;
      try { await deleteDoc(doc(db,"sponsors",sponsor.id)); await logAdminAction("sponsor.delete",sponsor.id,"Deleted sponsor: "+sponsor.name); toast("Sponsor deleted."); }
      catch(err) { console.error(err); toast("Delete failed. Check Firestore rules."); }
    });
    actions.append(edit,del); row.append(thumb,info,actions); list.append(row);
  });
}
function editSponsor(sponsor) {
  $("sponsorId").value=sponsor.id; $("sponsorName").value=sponsor.name||"";
  $("sponsorLogoUrl").value=sponsor.logoUrl||""; $("sponsorMediaType").value=sponsor.mediaType||"image"; $("sponsorTargetUrl").value=vaultDecode(sponsor.targetUrl,"sponsorUrl");
  $("sponsorDelaySeconds").value=sponsor.delaySeconds||4; $("sponsorStatus").value=sponsor.status||"active";
  renderSponsorPanelChoices(Array.isArray(sponsor.panelIds)?sponsor.panelIds:[]);
  $("saveSponsorBtn").textContent="Save sponsor changes ↗"; $("cancelSponsorEdit").classList.remove("hidden");
  window.scrollTo({top:document.getElementById("sponsorManager").offsetTop,behavior:"smooth"});
}
function resetSponsorForm() {
  $("sponsorForm").reset(); $("sponsorId").value=""; $("sponsorDelaySeconds").value="4";
  $("saveSponsorBtn").textContent="Add sponsor ↗"; $("cancelSponsorEdit").classList.add("hidden");
  message("sponsorMessage",""); renderSponsorPanelChoices();
}
$("cancelSponsorEdit").addEventListener("click",resetSponsorForm);
$("sponsorForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid)){message("sponsorMessage","Admin access required.",true);return;}
  const name=$("sponsorName").value.trim(), logoUrl=$("sponsorLogoUrl").value.trim(), mediaType=$("sponsorMediaType").value, targetUrl=$("sponsorTargetUrl").value.trim();
  const mediaExtOk = mediaType === "video" ? /\.mp4(?:$|[?#])/i.test(logoUrl) : /\.(gif|webp|png|jpe?g|avif)(?:$|[?#])/i.test(logoUrl);
  if(!validHttpUrl(logoUrl)||!validHttpUrl(targetUrl)||!mediaExtOk){message("sponsorMessage", mediaType === "video" ? "Enter a direct MP4 URL ending in .mp4." : "Enter a direct GIF, WebP, PNG or JPG image URL.",true);return;}
  const panelIds=[...$("sponsorPanelChoices").querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
  if(!panelIds.length){message("sponsorMessage","Select at least one published panel for this sponsor.",true);return;}
  const id=$("sponsorId").value;
  const conflict=panelIds.map(pid=>assignedSponsorForPanel(pid,id)).find(Boolean);
  if(conflict){message("sponsorMessage",`One selected panel is already assigned to ${conflict.name}. Edit that sponsor first.`,true);return;}
  const delaySeconds=Math.round(Math.max(3,Math.min(10,Number($("sponsorDelaySeconds").value)||4)));
  const data={name,logoUrl,mediaType,targetUrl:vaultEncode(targetUrl,"sponsorUrl"),panelIds,delaySeconds,status:$("sponsorStatus").value,updatedAt:serverTimestamp()};
  const btn=$("saveSponsorBtn"); btn.disabled=true; message("sponsorMessage","Saving sponsor...");
  try {
    if(id){await updateDoc(doc(db,"sponsors",id),data);await logAdminAction("sponsor.update",id,"Updated sponsor: "+name);toast("Sponsor updated.");}
    else {data.createdAt=serverTimestamp();data.sortOrder=currentSponsors.length+1;const created=await addDoc(collection(db,"sponsors"),data);await logAdminAction("sponsor.create",created.id,"Created sponsor: "+name);toast("Sponsor added.");}
    resetSponsorForm();
  } catch(err){console.error(err);message("sponsorMessage",err?.code==="permission-denied"?"Permission denied. Publish the sponsors Firestore rule first.":(err.message||"Could not save sponsor."),true);}
  finally{btn.disabled=false;}
});

// Mandatory sponsor visit destination used before panel downloads. Original download URLs are preserved.
async function loadSponsorSettings() {
  try {
    const snap = await getDoc(doc(db, "siteSettings", "downloadSponsor"));
    const data = snap.exists() ? snap.data() : {};
    $("sponsorEnabled").checked = data.enabled === true;
    $("sponsorUrl").value = vaultDecode(data.url,"sponsorUrl");
    $("sponsorDelay").value = data.delaySeconds || 4;
    message("sponsorSettingsMessage", "Sponsor settings loaded.");
  } catch (err) {
    console.error(err);
    message("sponsorSettingsMessage", "Could not load sponsor settings. Check Firestore rules.", true);
  }
}
$("sponsorSettingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!currentUser || !ADMIN_UIDS.includes(currentUser.uid)) { message("sponsorSettingsMessage", "Admin access required.", true); return; }
  const enabled = $("sponsorEnabled").checked;
  const url = $("sponsorUrl").value.trim();
  const delaySeconds = Math.round(Math.max(3, Math.min(10, Number($("sponsorDelay").value) || 4)));
  if (enabled && !validHttpUrl(url)) { message("sponsorSettingsMessage", "Enter a valid sponsor URL or turn the feature off.", true); return; }
  const btn = $("saveSponsorSettingsBtn"); btn.disabled = true;
  message("sponsorSettingsMessage", "Saving sponsor settings...");
  try {
    await setDoc(doc(db, "siteSettings", "downloadSponsor"), {
      enabled, url: vaultEncode(url,"sponsorUrl"), delaySeconds, updatedAt: serverTimestamp(), updatedBy: currentUser.uid
    });
    await logAdminAction("sponsor.settings.update","siteSettings/downloadSponsor",enabled?"Enabled mandatory sponsor visit":"Updated mandatory sponsor visit settings");
    message("sponsorSettingsMessage", "Saved. Sponsor opens first; Continue appears after the countdown and leads to the existing download steps.");
    toast("Sponsor visit settings saved.");
  } catch (err) {
    console.error(err);
    message("sponsorSettingsMessage", err?.code === "permission-denied" ? "Permission denied. Add the siteSettings rule and Publish it." : (err.message || "Could not save settings."), true);
  } finally { btn.disabled = false; }
});


// -----------------------------------------------------------------------------
// Professional tools: analytics, announcements, maintenance, moderation, logs,
// and application-data backup. Existing panel/ad/sponsor flows above are retained.
// -----------------------------------------------------------------------------
const BACKUP_COLLECTIONS = ["panels", "advertisements", "sponsors", "siteSettings", "notifications", "panelReviews", "downloadEvents", "brokenReports"];
let pendingRestore = null;
let professionalToolsInitialized = false;
function safeTextDate(value) {
  try { return value?.toDate ? value.toDate().toLocaleString() : (value ? new Date(value).toLocaleString() : "—"); }
  catch { return "—"; }
}
// Cloudflare D1 sync (22 Dec 2026): after any public-data change, ask the
// edge to refresh its D1/KV copy from Firestore. Fire-and-forget with the
// admin's own Firebase token; failure changes nothing (Firestore is still
// source of truth, edge falls back to it). Debounced 4s.
let _edgeSyncTimer=null;
// Downscale a data: image for the edge payload. Full catalogue with
// original covers/logos is many MB and D1 rows cap at ~2MB, which is why
// the first auto-seed silently failed (23 Dec 2026). 640px cover is plenty
// for cards + share-preview thumbnails.
async function edgeImage(url,maxW,maxChars){
  if(typeof url!=="string"||!url.startsWith("data:"))return url||"";
  if(url.length<=maxChars)return url;
  try{
    const img=new Image();await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url;});
    const scale=Math.min(1,maxW/Math.max(1,img.naturalWidth));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
    let q=0.72,out=canvas.toDataURL("image/webp",q);
    while(out.length>maxChars&&q>0.35){q-=0.1;out=canvas.toDataURL("image/webp",q);}
    return out.length<=maxChars*1.5?out:"";
  }catch(_){return "";}
}
async function buildEdgePanels(){
  return Promise.all(currentPanels.map(async p=>{
    const c={...p};delete c.downloadPassword;delete c.password;
    c.coverUrl=await edgeImage(p.coverUrl,640,110000);
    c.logoUrl=await edgeImage(p.logoUrl,384,70000);
    if(Array.isArray(p.screenshots))c.screenshots=await Promise.all(p.screenshots.slice(0,4).map(x=>edgeImage(x,480,70000)));
    return c;
  }));
}
function scheduleEdgeSync(){
  clearTimeout(_edgeSyncTimer);
  _edgeSyncTimer=setTimeout(async()=>{
    try{
      if(!currentUser||!currentPanels.length)return;
      const panels=await buildEdgePanels();
      const postSync=async force=>{
        const token=await currentUser.getIdToken(force);
        const res=await fetch("/api/sync",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({panels})});
        return {res,data:await res.json().catch(()=>({}))};
      };
      let {res,data}=await postSync(false);
      if(res.status===401){({res,data}=await postSync(true));}
      if(res.ok&&data.ok){
        if(!window.__edgeSeedDone){window.__edgeSeedDone=true;toast("Edge sync ✅ "+data.panels+" panels (share thumbnail live)");}
        console.info("Edge sync ok",data);
      }else{
        console.warn("Edge sync failed",res.status,data);
        toast("Edge sync fail: "+(data.error||res.status));
      }
    }catch(e){console.warn("Edge sync skipped",e);toast("Edge sync fail: "+(e.message||e));}
  },4000);
}
async function logAdminAction(action, target, description, metadata={}) {
  if (!currentUser || !ADMIN_UIDS.includes(currentUser.uid)) return;
  if(/^(panel|app|advertisement|sponsor|notification|maintenance|banner|review)\./.test(action))scheduleEdgeSync();
  try { await addDoc(collection(db,"adminActivityLogs"), { adminUid: currentUser.uid, action, target: String(target||""), description: String(description||"").slice(0,240), metadata, createdAt: serverTimestamp() }); }
  catch (e) { console.warn("Activity log could not be saved:", e); }
}
function initProfessionalTools() {
  if (professionalToolsInitialized) return;
  professionalToolsInitialized = true;
  subscribeProfessionalLists();
  loadMaintenanceSettings();
  refreshAnalytics();
  document.getElementById("noticeForm").addEventListener("submit", saveNotice);
  document.getElementById("cancelNoticeEdit").addEventListener("click", resetNoticeForm);
  document.getElementById("maintenanceForm").addEventListener("submit", saveMaintenance);
  document.getElementById("exportBackupBtn").addEventListener("click", exportBackup);
  document.getElementById("restoreBackupFile").addEventListener("change", previewBackup);
  document.getElementById("confirmRestoreBtn").addEventListener("click", confirmRestore);
}
function subscribeProfessionalLists() {
  onSnapshot(query(collection(db,"notifications"), orderBy("createdAt","desc"), limit(50)), snap => {
    const items=snap.docs.map(d=>({id:d.id,...d.data()}));
    $("analyticsNoticeCount").textContent=items.filter(x=>x.status==="active").length;
    renderNoticeList(items);
  }, e=>{console.warn("Notifications unavailable",e);$("noticeList").textContent="Could not load announcements. Check Firestore Rules.";});
  onSnapshot(query(collection(db,"panelReviews"), orderBy("createdAt","desc"), limit(100)), snap => {
    const items=snap.docs.map(d=>({id:d.id,...d.data()}));
    $("reviewCount").textContent=items.length; $("analyticsReviewCount").textContent=items.filter(x=>x.status!=="approved").length;
    renderReviewList(items);
  }, e=>{console.warn("Reviews unavailable",e);$("reviewList").textContent="No review access. Check Firestore Rules.";});
  onSnapshot(query(collection(db,"adminActivityLogs"),orderBy("createdAt","desc"),limit(40)),snap=>{
    const items=snap.docs.map(d=>({id:d.id,...d.data()})); $("activityCount").textContent=items.length; renderActivityList(items);
  },e=>{console.warn("Activity logs unavailable",e);$("activityList").textContent="Activity logs unavailable. Publish merged Firestore Rules.";});
}
async function refreshAnalytics() {
  $("analyticsPanelCount").textContent=currentPanels.filter(p=>p.type!=="app").length;
  try {
    const [events, notices, reviews] = await Promise.all([
      getDocs(query(collection(db,"downloadEvents"),limit(500))),
      getDocs(query(collection(db,"notifications"),limit(100))),
      getDocs(query(collection(db,"panelReviews"),limit(100)))
    ]);
    $("analyticsDownloadCount").textContent=events.size;
    $("analyticsNoticeCount").textContent=notices.docs.filter(d=>d.data().status==="active").length;
    $("analyticsReviewCount").textContent=reviews.docs.filter(d=>d.data().status!=="approved").length;
  } catch(e) { console.warn("Analytics partially unavailable",e); $("analyticsDownloadCount").textContent="—"; }
}
function renderNoticeList(items) {
  const list=$("noticeList"); list.replaceChildren();
  if(!items.length){list.innerHTML='<p class="muted">No announcements yet.</p>';return;}
  items.forEach(item=>{
    const row=document.createElement("div");row.className="manage-item";
    const info=document.createElement("div");info.className="manage-info";
    const title=document.createElement("b");title.textContent=item.title||"Announcement";
    const sub=document.createElement("small");sub.textContent=`${item.priority||"normal"} · ${item.status||"inactive"} · ${safeTextDate(item.createdAt)}`;info.append(title,sub);
    const actions=document.createElement("div");actions.className="manage-actions";
    const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.onclick=()=>{ $("noticeId").value=item.id;$("noticeTitle").value=item.title||"";$("noticeBody").value=item.body||"";$("noticePriority").value=item.priority||"normal";$("noticeStatus").value=item.status||"inactive";$("noticeExpiry").value=item.expiryDate||"";$("saveNoticeBtn").textContent="Save changes ↗";$("cancelNoticeEdit").classList.remove("hidden"); };
    const del=document.createElement("button");del.className="mini-btn danger-btn";del.textContent="Delete";del.onclick=async()=>{if(!await askConfirm(`Delete announcement “${item.title}”?`))return;try{await deleteDoc(doc(db,"notifications",item.id));await logAdminAction("notification.delete",item.id,"Deleted announcement");toast("Announcement deleted.");}catch(e){toast("Delete failed. Check Rules.");}};
    actions.append(edit,del);row.append(info,actions);list.append(row);
  });
}
function resetNoticeForm(){$("noticeForm").reset();$("noticeId").value="";$("saveNoticeBtn").textContent="Publish announcement ↗";$("cancelNoticeEdit").classList.add("hidden");message("noticeMessage","");}
async function saveNotice(e){e.preventDefault();if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid))return;
  const title=$("noticeTitle").value.trim(),body=$("noticeBody").value.trim();if(!title||!body)return;
  const data={title,body,priority:$("noticePriority").value,status:$("noticeStatus").value,expiryDate:$("noticeExpiry").value,updatedAt:serverTimestamp(),updatedBy:currentUser.uid};
  try{const id=$("noticeId").value;if(id){await updateDoc(doc(db,"notifications",id),data);await logAdminAction("notification.update",id,"Updated announcement");}else{data.createdAt=serverTimestamp();const ref=await addDoc(collection(db,"notifications"),data);await logAdminAction("notification.create",ref.id,"Published announcement");}resetNoticeForm();toast("Announcement saved.");}catch(err){console.error(err);message("noticeMessage",err.code==="permission-denied"?"Permission denied. Publish merged Rules first.":(err.message||"Save failed."),true);}}
async function loadMaintenanceSettings(){try{const snap=await getDoc(doc(db,"siteSettings","maintenance"));const d=snap.exists()?snap.data():{};$("maintenanceEnabled").checked=d.enabled===true;$("maintenanceTitle").value=d.title||"We’ll be back soon";$("maintenanceMessage").value=d.message||"IDOL X PANEL is currently being updated. Please visit again shortly.";$("maintenanceReturn").value=d.returnAt||"";message("maintenanceStatus","Settings loaded.");}catch(e){message("maintenanceStatus","Could not load maintenance settings. Publish merged Rules.",true);}}
async function saveMaintenance(e){e.preventDefault();if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid))return;const data={enabled:$("maintenanceEnabled").checked,title:$("maintenanceTitle").value.trim(),message:$("maintenanceMessage").value.trim(),returnAt:$("maintenanceReturn").value,updatedAt:serverTimestamp(),updatedBy:currentUser.uid};try{await setDoc(doc(db,"siteSettings","maintenance"),data);await logAdminAction("maintenance.update","siteSettings/maintenance",data.enabled?"Enabled maintenance mode":"Disabled maintenance mode");message("maintenanceStatus","Maintenance settings saved.");toast("Maintenance settings updated.");}catch(e){console.error(e);message("maintenanceStatus",e.code==="permission-denied"?"Permission denied. Publish merged Rules.":e.message,true);}}
function renderReviewList(items){const list=$("reviewList");list.replaceChildren();if(!items.length){list.innerHTML='<p class="muted">No reviews or reports yet.</p>';return;}items.forEach(r=>{const row=document.createElement("div");row.className="manage-item";const info=document.createElement("div");info.className="manage-info";const title=document.createElement("b");title.textContent=`${r.panelName||r.panelId||"Panel"} · ${Number(r.rating)||0}/5 ★`;const sub=document.createElement("small");sub.textContent=`${r.comment||r.type||"No comment"} · ${r.status||"pending"}`;info.append(title,sub);const actions=document.createElement("div");actions.className="manage-actions";const approve=document.createElement("button");approve.className="mini-btn";approve.textContent="Approve";approve.onclick=async()=>{try{await updateDoc(doc(db,"panelReviews",r.id),{status:"approved",moderatedAt:serverTimestamp(),moderatedBy:currentUser.uid});await logAdminAction("review.approve",r.id,"Approved panel review");}catch(e){toast("Could not approve review.");}};const del=document.createElement("button");del.className="mini-btn danger-btn";del.textContent="Delete";del.onclick=async()=>{if(!await askConfirm("Delete this review?"))return;try{await deleteDoc(doc(db,"panelReviews",r.id));await logAdminAction("review.delete",r.id,"Deleted panel review");}catch(e){toast("Could not delete review.");}};actions.append(approve,del);row.append(info,actions);list.append(row);});}
function renderActivityList(items){const list=$("activityList");list.replaceChildren();if(!items.length){list.innerHTML='<p class="muted">No admin activity recorded yet.</p>';return;}items.forEach(x=>{const row=document.createElement("div");row.className="manage-item";const info=document.createElement("div");info.className="manage-info";const title=document.createElement("b");title.textContent=x.description||x.action||"Admin action";const sub=document.createElement("small");sub.textContent=`${x.action||"action"} · ${safeTextDate(x.createdAt)}`;info.append(title,sub);row.append(info);list.append(row);});}
function encodeBackupValue(v){if(v&&typeof v.toDate==="function")return {__idolType:"timestamp",value:v.toDate().toISOString()};if(Array.isArray(v))return v.map(encodeBackupValue);if(v&&typeof v==="object"){const out={};for(const [k,val] of Object.entries(v))out[k]=encodeBackupValue(val);return out;}return v;}
function decodeBackupValue(v){if(Array.isArray(v))return v.map(decodeBackupValue);if(v&&typeof v==="object"){if(v.__idolType==="timestamp"&&typeof v.value==="string")return Timestamp.fromDate(new Date(v.value));const out={};for(const [k,val] of Object.entries(v))out[k]=decodeBackupValue(val);return out;}return v;}
async function exportBackup(){const btn=$("exportBackupBtn");btn.disabled=true;message("backupMessage","Preparing backup...");try{const collections={};for(const name of BACKUP_COLLECTIONS){if(name==="siteSettings"){const settings=[];for(const id of ["downloadSponsor","maintenance"]){const one=await getDoc(doc(db,"siteSettings",id));if(one.exists())settings.push({id,data:encodeBackupValue(one.data())});}collections[name]=settings;}else{const snap=await getDocs(collection(db,name));collections[name]=snap.docs.map(d=>({id:d.id,data:encodeBackupValue(d.data())}));}}const backup={format:"idol-x-panel-firestore-backup",version:1,projectId:"idol-x-panel",exportedAt:new Date().toISOString(),collections};const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`idol-x-panel-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);await logAdminAction("backup.export","application-data","Exported Firestore application backup",{collections:BACKUP_COLLECTIONS});message("backupMessage","Backup exported successfully.");}catch(e){console.error(e);message("backupMessage",e.code==="permission-denied"?"Permission denied while exporting. Check admin Rules.":e.message,true);}finally{btn.disabled=false;}}
async function previewBackup(e){const file=e.target.files?.[0];pendingRestore=null;$("confirmRestoreBtn").classList.add("hidden");$("restorePreview").classList.add("hidden");if(!file)return;if(file.size>15*1024*1024){message("backupMessage","Backup file is larger than 15 MB.",true);return;}try{const parsed=JSON.parse(await file.text());if(parsed.format!=="idol-x-panel-firestore-backup"||parsed.version!==1||parsed.projectId!=="idol-x-panel"||!parsed.collections||typeof parsed.collections!=="object")throw new Error("This is not a supported IDOL X PANEL backup.");const allowed=BACKUP_COLLECTIONS;const summary=Object.entries(parsed.collections).filter(([k,v])=>allowed.includes(k)&&Array.isArray(v)).map(([k,v])=>`${k}: ${v.length} records`);if(!summary.length)throw new Error("No supported collections found.");pendingRestore=parsed;$("restorePreview").textContent=`Backup from ${parsed.exportedAt||"unknown date"}\n${summary.join("\n")}\n\nRestore mode: SAFE MERGE (existing documents not in this backup will remain untouched).`;$("restorePreview").classList.remove("hidden");$("confirmRestoreBtn").classList.remove("hidden");message("backupMessage","Backup validated. Review the preview before confirming.");}catch(err){message("backupMessage",err.message||"Invalid backup file.",true);}}
async function confirmRestore(){if(!pendingRestore||!currentUser||!ADMIN_UIDS.includes(currentUser.uid))return;if(!await askConfirm("Restore this backup using safe merge? Existing records not included in the backup will NOT be deleted. Continue?"))return;const btn=$("confirmRestoreBtn");btn.disabled=true;let total=0;try{for(const [name,records] of Object.entries(pendingRestore.collections)){if(!BACKUP_COLLECTIONS.includes(name)||!Array.isArray(records))continue;for(let i=0;i<records.length;i+=400){const batch=writeBatch(db);for(const rec of records.slice(i,i+400)){if(!rec||typeof rec.id!=="string"||!rec.id||!rec.data||typeof rec.data!=="object")continue;if(name==="siteSettings"&&!(["downloadSponsor","maintenance"].includes(rec.id)))continue;batch.set(doc(db,name,rec.id),decodeBackupValue(rec.data),{merge:true});total++;}await batch.commit();}}await logAdminAction("backup.restore","application-data","Restored application backup using merge",{records:total});message("backupMessage",`Restore complete. ${total} documents merged. No unrelated documents were deleted.`);toast("Backup restored safely.");pendingRestore=null;$("confirmRestoreBtn").classList.add("hidden");$("restorePreview").classList.add("hidden");}catch(e){console.error(e);message("backupMessage",`Restore stopped after ${total} documents. ${e.message||"Check Firestore Rules."}`,true);}finally{btn.disabled=false;}}


// --- Home banner slider admin (16 Dec 2026): stored as advertisements docs
// position="banner_slider"; defaults mirror user.js DEFAULT_BANNERS. ---
const DEFAULT_BANNERS_ADMIN=[
 {bannerKey:"welcome",theme:"welcome",icon:"X",kicker:"WELCOME",name:"IDOL X PANEL",subtitle:"Free Fire Panel & Gaming Tech Hub",buttonText:"Explore Panels →",targetUrl:"/panels",imageUrl:"/banners/welcome.svg?v=2",priority:1,status:"active"},
 {bannerKey:"ob56",theme:"ob56",icon:"🔥",kicker:"NEW UPDATE",name:"OB56 PANELS",subtitle:"Latest Headshot Panels & Mod APK",buttonText:"Download Now →",targetUrl:"/panels?q=OB56%7COB55%7Cv55",imageUrl:"/banners/ob56.svg?v=2",priority:2,status:"active"},
 {bannerKey:"glory",theme:"glory",icon:"🤖",kicker:"GUILD GLORY",name:"GUILD GLORY BOT",subtitle:"Free & Pro Glory Bots",buttonText:"Use Bot →",targetUrl:"/panels?q=glory",imageUrl:"/banners/glory.svg?v=2",priority:3,status:"active"},
 {bannerKey:"whatsapp",theme:"whatsapp",icon:"💬",kicker:"JOIN US",name:"WHATSAPP CHANNEL",subtitle:"Daily Updates, Keys & Passwords First",buttonText:"Join Channel →",targetUrl:"https://whatsapp.com/channel/0029Vb99Lg81CYoOeeqVAu1Q",imageUrl:"/banners/whatsapp.svg?v=2",priority:4,status:"active"},
 {bannerKey:"instagram",theme:"instagram",icon:"📸",kicker:"FOLLOW US",name:"INSTAGRAM",subtitle:"@idol_x_panel — Reels & Updates Daily",buttonText:"Follow Now →",targetUrl:"https://www.instagram.com/idol_x_panel",imageUrl:"/banners/instagram.svg?v=2",priority:5,status:"active"},
 {bannerKey:"telegram",theme:"telegram",icon:"✈️",kicker:"JOIN US",name:"TELEGRAM",subtitle:"@IDOLx_PANEL — Fast Updates & Files",buttonText:"Join Telegram →",targetUrl:"https://t.me/IDOLx_PANEL",imageUrl:"/banners/telegram.svg?v=2",priority:6,status:"active"},
 {bannerKey:"youtube",theme:"youtube",icon:"▶️",kicker:"SUBSCRIBE",name:"YOUTUBE",subtitle:"IDOL X PANEL — Panels & Documentary",buttonText:"Subscribe Now →",targetUrl:"https://www.youtube.com/@IdolXPanelOfficial",imageUrl:"/banners/youtube.svg?v=2",priority:7,status:"active"}
];
let selectedBannerImage="";
function mergedBannersAdmin(){
  const overrides=new Map(currentAds.filter(a=>a.position==="banner_slider").map(a=>[a.bannerKey||a.id,a]));
  const merged=DEFAULT_BANNERS_ADMIN.map(d=>({...d,...(overrides.get(d.bannerKey)||{}),bannerKey:d.bannerKey,isDefault:!overrides.has(d.bannerKey)}));
  overrides.forEach((a,key)=>{if(!DEFAULT_BANNERS_ADMIN.some(d=>d.bannerKey===key))merged.push({...a,bannerKey:key,isDefault:false});});
  return merged.sort((a,b)=>(Number(a.priority)||99)-(Number(b.priority)||99));
}
function renderBannerAdmin(){
  const list=$("bannerList");if(!list)return;
  const banners=mergedBannersAdmin();
  $("bannerCount").textContent=banners.filter(b=>b.status!=="inactive").length+" on";
  list.innerHTML="";
  banners.forEach(b=>{
    const row=document.createElement("div");row.className="manage-item";
    const thumb=document.createElement("div");thumb.className="manage-thumb";
    if(b.imageUrl){const img=document.createElement("img");img.src=b.imageUrl;img.alt="";img.loading="lazy";thumb.append(img);}else thumb.textContent=b.icon||"🎞️";
    const info=document.createElement("div");info.className="manage-info";
    const name=document.createElement("b");name.textContent=`${b.priority||"–"}. ${b.name||"Banner"}`;
    const sub=document.createElement("small");sub.textContent=`${b.status==="inactive"?"Off":"On"}${b.isDefault?" · default":" · edited"} · ${b.targetUrl||""}`;
    info.append(name,sub);
    const actions=document.createElement("div");actions.className="manage-actions";
    const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.addEventListener("click",()=>editBanner(b));
    const toggle=document.createElement("button");toggle.className="mini-btn";toggle.textContent=b.status==="inactive"?"On koro":"Off koro";
    toggle.addEventListener("click",async()=>{await saveBannerDoc({...b,status:b.status==="inactive"?"active":"inactive"});});
    actions.append(edit,toggle);
    if(!b.isDefault){
      const reset=document.createElement("button");reset.className="mini-btn danger-btn";reset.textContent=DEFAULT_BANNERS_ADMIN.some(d=>d.bannerKey===b.bannerKey)?"Reset":"Delete";
      reset.addEventListener("click",async()=>{
        if(!await askConfirm(`"${b.name}" ${reset.textContent.toLowerCase()} korba?`))return;
        try{await deleteDoc(doc(db,"advertisements",b.id));await logAdminAction("banner.delete",b.id,"Reset/deleted banner: "+b.name);toast("Banner "+reset.textContent.toLowerCase()+" hoye gese.");}
        catch(e){console.error(e);toast("Failed. Check admin permissions.");}
      });
      actions.append(reset);
    }
    row.append(thumb,info,actions);list.append(row);
  });
}
function editBanner(b){
  $("bannerId").value=b.isDefault?"":(b.id||"");$("bannerKey").value=b.bannerKey||"";
  $("bannerKicker").value=b.kicker||"";$("bannerIcon").value=b.icon||"";
  $("bannerName").value=b.name||"";$("bannerSubtitle").value=b.subtitle||"";
  $("bannerButton").value=b.buttonText||"";$("bannerTheme").value=b.theme||"welcome";
  $("bannerLink").value=b.targetUrl||"";$("bannerPriority").value=b.priority||8;
  $("bannerStatus").value=b.status==="inactive"?"inactive":"active";
  selectedBannerImage=b.imageUrl||"";
  $("bannerImageUrl").value=/^https?:\/\//.test(selectedBannerImage)?selectedBannerImage:"";
  $("bannerImageClear").checked=false;$("bannerImage").value="";
  if(selectedBannerImage){$("bannerImagePreview").src=selectedBannerImage;$("bannerImagePreviewWrap").classList.remove("hidden");}
  else $("bannerImagePreviewWrap").classList.add("hidden");
  $("bannerFormTitle").textContent="Edit banner: "+(b.name||"");
  $("saveBannerBtn").textContent="Save changes ↗";$("cancelBannerEdit").classList.remove("hidden");
  switchAdminTab("banners");window.scrollTo({top:0,behavior:"smooth"});
}
function resetBannerForm(){
  $("bannerForm").reset();$("bannerId").value="";$("bannerKey").value="";$("bannerPriority").value="8";
  selectedBannerImage="";$("bannerImagePreviewWrap").classList.add("hidden");
  $("bannerFormTitle").textContent="Add / edit banner";$("saveBannerBtn").textContent="Save banner ↗";
  $("cancelBannerEdit").classList.add("hidden");message("bannerMessage","");
}
async function compressBannerImage(file){
  if(!file)return "";
  if(!("createImageBitmap" in window))throw new Error("Your browser cannot process this image. Try Chrome.");
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1600/bitmap.width,700/bitmap.height);
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  let quality=.78,dataUrl=canvas.toDataURL("image/webp",quality);
  while(dataUrl.length>700000&&quality>.35){quality-=.08;dataUrl=canvas.toDataURL("image/webp",quality);}
  if(dataUrl.length>750000)throw new Error("Image too large after compression. Chhoto image dao.");
  return dataUrl;
}
async function saveBannerDoc(b){
  if(!currentUser||!ADMIN_UIDS.includes(currentUser.uid)){message("bannerMessage","Admin access required.",true);return false;}
  const data={position:"banner_slider",type:"banner",bannerKey:b.bannerKey||("custom-"+Date.now()),
    name:String(b.name||"Banner").slice(0,60),kicker:String(b.kicker||"").slice(0,30),icon:[...String(b.icon||"✦")].slice(0,4).join(""),
    subtitle:String(b.subtitle||"").slice(0,120),buttonText:String(b.buttonText||"Open →").slice(0,30),
    theme:b.theme||"welcome",targetUrl:b.targetUrl,imageUrl:b.imageUrl||"",
    priority:Math.round(Math.max(1,Math.min(99,Number(b.priority)||8))),
    status:b.status==="inactive"?"inactive":"active",updatedAt:serverTimestamp()};
  try{
    if(b.id&&!b.isDefault){await updateDoc(doc(db,"advertisements",b.id),data);await logAdminAction("banner.update",b.id,"Updated banner: "+data.name);}
    else{const docId="banner_"+data.bannerKey;await setDoc(doc(db,"advertisements",docId),data,{merge:true});await logAdminAction("banner.create",docId,"Created banner: "+data.name);}
    toast("Banner live hoye gese ✓");return true;
  }catch(err){console.error(err);message("bannerMessage",err?.code==="permission-denied"?"Permission denied. Check admin Rules.":(err.message||"Save failed."),true);return false;}
}
$("cancelBannerEdit")?.addEventListener("click",resetBannerForm);
$("bannerImage")?.addEventListener("change",async()=>{
  const file=$("bannerImage").files[0];if(!file)return;
  try{selectedBannerImage=await compressBannerImage(file);$("bannerImagePreview").src=selectedBannerImage;$("bannerImagePreviewWrap").classList.remove("hidden");message("bannerMessage","Image ready ✓");}
  catch(err){message("bannerMessage",err.message,true);$("bannerImage").value="";}
});
$("bannerForm")?.addEventListener("submit",async e=>{
  e.preventDefault();
  const link=$("bannerLink").value.trim();
  if(!validHttpUrl(link)&&link!=="/"&&!/^\/[^\/]/.test(link)){message("bannerMessage","Valid link dao: https://... or /panels",true);return;}
  const urlImage=$("bannerImageUrl").value.trim();
  if(urlImage&&!validHttpUrl(urlImage)){message("bannerMessage","Image URL valid na.",true);return;}
  $("saveBannerBtn").disabled=true;message("bannerMessage","Saving banner...");
  const ok=await saveBannerDoc({id:$("bannerId").value,bannerKey:$("bannerKey").value,
    kicker:$("bannerKicker").value.trim(),icon:$("bannerIcon").value.trim(),name:$("bannerName").value.trim(),
    subtitle:$("bannerSubtitle").value.trim(),buttonText:$("bannerButton").value.trim(),theme:$("bannerTheme").value,
    targetUrl:link,imageUrl:$("bannerImageClear").checked?"":(urlImage||selectedBannerImage),
    priority:$("bannerPriority").value,status:$("bannerStatus").value});
  $("saveBannerBtn").disabled=false;
  if(ok)resetBannerForm();
});

// ---- Users / members (21 Dec 2026): total, list, per-user activity ----
let usersSubscribed=false;
function fmtUserTime(v){const ms=v?(typeof v.toMillis==="function"?v.toMillis():typeof v.seconds==="number"?v.seconds*1000:new Date(v).getTime()):0;return ms?new Date(ms).toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"}):"—";}
function subscribeUsers(){
  if(usersSubscribed)return;usersSubscribed=true;
  onSnapshot(query(collection(db,"users"),orderBy("joinedAt","desc"),limit(500)),snap=>{
    const users=snap.docs.map(d=>({id:d.id,...d.data()}));
    if($("userCount"))$("userCount").textContent=users.length;
    if($("userTotalCount"))$("userTotalCount").textContent=users.length;
    if($("statTotalUsers"))$("statTotalUsers").textContent=users.length;
    if($("statUserDownloads"))$("statUserDownloads").textContent=users.reduce((n,u)=>n+(u.totalDownloads||0),0);
    if($("statUserReviews"))$("statUserReviews").textContent=users.reduce((n,u)=>n+(u.totalReviews||0),0);
    if($("statUserSubs"))$("statUserSubs").textContent=users.filter(u=>u.subscribedVerified).length;
    const list=$("userList");if(!list)return;list.innerHTML="";
    if(!users.length){list.innerHTML='<p class="muted">Ekhono kono member nai — user login korlei ekhane ashbe. (Firestore rules publish kora ache kina check koro.)</p>';return;}
    users.forEach(u=>{
      const row=document.createElement("button");row.type="button";row.className="manage-item";row.style.cssText="width:100%;text-align:left;cursor:pointer;color:inherit";
      const thumb=document.createElement("span");thumb.className="manage-thumb";
      if(u.photoURL){const img=document.createElement("img");img.src=u.photoURL;img.alt="";img.referrerPolicy="no-referrer";thumb.append(img);}
      else thumb.textContent=(u.displayName||"M").trim()[0].toUpperCase();
      const info=document.createElement("span");info.className="manage-info";
      const b=document.createElement("b");b.textContent=(u.displayName||"Member")+(u.subscribedVerified?" ▶✅":"");
      const sm=document.createElement("small");
      sm.textContent=`${u.email||""} · Joined ${fmtUserTime(u.joinedAt)} · Last seen ${fmtUserTime(u.lastSeenAt)}`;
      const sm2=document.createElement("small");
      sm2.textContent=`⬇ ${u.totalDownloads||0} downloads · ★ ${u.totalReviews||0} reviews · 💬 ${u.totalComments||0} comments`;
      info.append(b,sm,sm2);row.append(thumb,info);
      row.addEventListener("click",()=>showUserActivity(u));
      list.append(row);
    });
  },err=>{const list=$("userList");if(list)list.innerHTML='<p class="muted">Users load hoyni — Firestore rules-e users admin-read publish koro.</p>';console.warn(err);});
}
async function showUserActivity(u){
  $("userDetail")?.classList.remove("hidden");
  if($("userDetailName"))$("userDetailName").textContent=u.displayName||"Member";
  if($("userDetailMeta"))$("userDetailMeta").textContent=`${u.email||""} · Joined ${fmtUserTime(u.joinedAt)} · ⬇ ${u.totalDownloads||0} · ★ ${u.totalReviews||0} · 💬 ${u.totalComments||0}${u.subscribedVerified?" · Subscribe verified ✅":""}`;
  const list=$("userActivityList");if(!list)return;list.innerHTML='<p class="muted">Loading activity...</p>';
  try{
    const snap=await getDocs(query(collection(db,"users",u.id,"activity"),orderBy("createdAt","desc"),limit(100)));
    list.innerHTML="";
    if(snap.empty){list.innerHTML='<p class="muted">Ekhono kono activity nai.</p>';return;}
    const icons={download:"⬇",review:"★",comment:"💬",join:"🎉",subscribe:"▶"};
    snap.docs.forEach(d=>{const x=d.data();const row=document.createElement("div");row.className="manage-item";
      const ico=document.createElement("span");ico.className="manage-thumb";ico.textContent=icons[x.type]||"•";
      const info=document.createElement("span");info.className="manage-info";
      const b=document.createElement("b");b.textContent=x.title||x.type;
      const sm=document.createElement("small");sm.textContent=[x.panelName,x.detail,fmtUserTime(x.createdAt)].filter(Boolean).join(" · ");
      info.append(b,sm);row.append(ico,info);list.append(row);});
    $("userDetail")?.scrollIntoView({behavior:"smooth",block:"start"});
  }catch(e){list.innerHTML='<p class="muted">Activity load hoyni.</p>';console.warn(e);}
}


// ---- Broken-link reports (21 Dec 2026) ----
let reportsSubscribed=false,currentReports=[],reportFilter="open";
function subscribeReports(){
  if(reportsSubscribed)return;reportsSubscribed=true;
  onSnapshot(query(collection(db,"brokenReports"),orderBy("createdAt","desc"),limit(200)),snap=>{
    currentReports=snap.docs.map(d=>({id:d.id,...d.data()}));renderReports();
  },err=>{const list=$("reportList");if(list)list.innerHTML='<p class="muted">Reports load hoyni — Firestore rules publish koro.</p>';console.warn(err);});
}
function renderReports(){
  const open=currentReports.filter(r=>r.status!=="resolved");
  if($("reportCount"))$("reportCount").textContent=currentReports.length;
  if($("reportOpenCount"))$("reportOpenCount").textContent=open.length;
  if($("reportTabCount"))$("reportTabCount").textContent=open.length?`(${open.length})`:"";
  const list=$("reportList");if(!list)return;list.innerHTML="";
  const shown=currentReports.filter(r=>reportFilter==="all"||(reportFilter==="resolved"?r.status==="resolved":r.status!=="resolved"));
  if(!shown.length){list.innerHTML='<p class="muted">Ekhane kono report nai 🎉</p>';return;}
  const reasons={"broken-link":"Download link kaj kore na","download-failed":"Download hoy na / file nai","wrong-file":"Wrong file","password":"Password kaj kore na",other:"Other"};
  shown.forEach(r=>{
    const row=document.createElement("div");row.className="manage-item report-item";
    const ico=document.createElement("span");ico.className="manage-thumb";ico.textContent=r.status==="resolved"?"✅":"🚨";
    const info=document.createElement("span");info.className="manage-info";
    const b=document.createElement("b");b.textContent=(r.panelName||"Item")+" — "+(reasons[r.reason]||r.reason||"Report");
    const sm=document.createElement("small");sm.textContent=[r.itemType==="app"?"📱 App":"🎮 Panel",r.userName,r.userEmail,fmtUserTime(r.createdAt)].filter(Boolean).join(" · ");
    info.append(b,sm);
    if(r.note){const note=document.createElement("small");note.textContent="“"+r.note+"”";info.append(note);}
    const actions=document.createElement("span");actions.className="manage-actions";
    if(r.pageUrl){const openBtn=document.createElement("a");openBtn.className="mini-btn";openBtn.textContent="Open";openBtn.href=r.pageUrl;openBtn.target="_blank";openBtn.rel="noopener";actions.append(openBtn);}
    const toggle=document.createElement("button");toggle.type="button";toggle.className="mini-btn";toggle.textContent=r.status==="resolved"?"Reopen":"✅ Resolve";
    toggle.onclick=async()=>{toggle.disabled=true;try{await updateDoc(doc(db,"brokenReports",r.id),{status:r.status==="resolved"?"open":"resolved",resolvedAt:r.status==="resolved"?null:serverTimestamp(),updatedAt:serverTimestamp()});toast(r.status==="resolved"?"Report reopened.":"Report resolved ✅");}catch(e){console.error(e);toast("Update failed — rules check koro.");toggle.disabled=false;}};
    const del=document.createElement("button");del.type="button";del.className="mini-btn danger-btn";del.textContent="Delete";
    del.onclick=async()=>{if(!await askConfirm("Ei report delete korba?"))return;try{await deleteDoc(doc(db,"brokenReports",r.id));toast("Report deleted.");}catch(e){console.error(e);toast("Delete failed.");}};
    actions.append(toggle,del);row.append(ico,info,actions);list.append(row);
  });
}
document.querySelectorAll("[data-report-filter]").forEach(btn=>btn.addEventListener("click",()=>{
  reportFilter=btn.dataset.reportFilter;
  document.querySelectorAll("[data-report-filter]").forEach(x=>x.classList.toggle("active",x===btn));
  renderReports();
}));
