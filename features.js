// IDOL X PANEL — improvement layer (localStorage only, no Firebase writes)
(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
function ls(k,d){try{var v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function toast(m){var t=$("toast");if(!t)return;t.textContent=m;t.classList.add("show");setTimeout(function(){t.classList.remove("show")},2600)}

// ---------- Dark / Light theme ----------
var theme=ls("ix-theme","dark");
function applyTheme(){document.documentElement.dataset.theme=theme;var b=$("themeToggle");if(b){b.textContent=theme==="light"?"🌙":"☀️";b.setAttribute("aria-label",theme==="light"?"Switch to dark mode":"Switch to light mode")}}
var actions=document.querySelector(".header-actions");
if(actions&&!$("themeToggle")){var tb=document.createElement("button");tb.className="icon-btn";tb.id="themeToggle";tb.type="button";tb.title="Dark / Light mode";
 tb.onclick=function(){theme=theme==="light"?"dark":"light";save("ix-theme",theme);applyTheme();toast(theme==="light"?"Light mode ☀️":"Dark mode 🌙")};
 var sound=$("soundToggle");actions.insertBefore(tb,sound||null);}
applyTheme();

// ---------- Nav links ----------
var nav=$("mainNav");
if(nav&&!nav.querySelector(".nav-tools")){var mk=function(href,label,cls){var a=document.createElement("a");a.href=href;a.textContent=label;a.className=cls;return a};
 var about=[].slice.call(nav.querySelectorAll("a")).find(function(a){return /About/.test(a.textContent)});
 [mk("/#tools","🛠️ Tools","nav-tools"),mk("/#news","📰 News","nav-news"),mk("/#my","⭐ My","nav-my")].forEach(function(a){nav.insertBefore(a,about||null)});}

// ---------- Sections ----------
var main=$("publicMain");if(!main)return;
function section(id,html){var s=document.createElement("section");s.id=id;s.className="ix-sec";s.innerHTML=html;return s}
var statsSec=section("liveStats",'<div class="ix-stats">'+
 [["statPanels","🎮 Panels"],["statApps","📱 Mod APK Apps"],["statDownloads","⬇️ Downloads"],["statNews","📰 Announcements"]].map(function(x){
 return '<div class="ix-stat"><strong id="'+x[0]+'">0</strong><span>'+x[1]+'</span></div>'}).join("")+'</div>');
var popSec=section("popular",'<div class="section-heading"><div><div class="eyebrow"><i></i> MOST DOWNLOADED</div><h2>🔥 Popular <span>Downloads</span></h2><p>Community-r sobcheye beshi download kora panel &amp; app.</p></div></div><div id="popularGrid" class="popular-grid"><p class="muted">Loading popular downloads…</p></div>');
var catPicker=document.querySelector(".cat-picker");
if(catPicker){catPicker.after(popSec);catPicker.after(statsSec);}
else{main.prepend(popSec);main.prepend(statsSec);}

var toolsSec=section("tools",
 '<div class="section-heading"><div><div class="eyebrow"><i></i> FREE GAMING TOOLS</div><h2>🛠️ Gaming <span>Tools</span></h2><p>Stylish name, nickname, bio, sensitivity, HUD &amp; DPI — sob free, ek click-e copy.</p></div></div>'+
 '<div class="tools-grid">'+
 '<div class="tool-card"><h3>✨ Stylish Name Generator</h3><input id="toolNameInput" maxlength="24" placeholder="Tomar name likho, e.g. IDOL"><button class="primary-btn tool-btn" id="toolNameBtn" type="button">Generate</button><div id="toolNameOut" class="tool-out"></div></div>'+
 '<div class="tool-card"><h3>🎮 Nickname Generator</h3><select id="toolNickStyle"><option value="pro">Pro / Esports</option><option value="cute">Cute</option><option value="dark">Dark / Attitude</option></select><button class="primary-btn tool-btn" id="toolNickBtn" type="button">Generate Nickname</button><div id="toolNickOut" class="tool-out"></div></div>'+
 '<div class="tool-card"><h3>💬 Gaming Bio Generator</h3><input id="toolBioInput" maxlength="24" placeholder="Tomar name / guild"><button class="primary-btn tool-btn" id="toolBioBtn" type="button">Generate Bio</button><div id="toolBioOut" class="tool-out"></div></div>'+
 '<div class="tool-card"><h3>🎯 Sensitivity Guide</h3><label class="tool-label">Device RAM<select id="toolSensRam"><option value="low">2–3 GB (Low)</option><option value="mid" selected>4–6 GB (Mid)</option><option value="high">8 GB+ (High)</option></select></label><button class="primary-btn tool-btn" id="toolSensBtn" type="button">Show Sensitivity</button><div id="toolSensOut" class="tool-out"></div></div>'+
 '<div class="tool-card"><h3>🕹️ Custom HUD Guide</h3><div class="tool-out tool-static"><p><b>2-Finger:</b> Fire button 55–65% size, right side middle. Jump right-top, crouch niche.</p><p><b>3-Finger:</b> Left index = fire (top-left), right thumb = scope/jump.</p><p><b>4-Finger Claw:</b> Dui index top corner-e fire + scope, thumbs movement + aim. Training-e 7 din practice koro.</p></div></div>'+
 '<div class="tool-card"><h3>🖱️ DPI Information</h3><label class="tool-label">Screen size (inch)<input id="toolDpiInch" type="number" min="4" max="8" step="0.1" value="6.5"></label><button class="primary-btn tool-btn" id="toolDpiBtn" type="button">Suggest DPI</button><div id="toolDpiOut" class="tool-out"></div></div>'+
 '</div>'+
 '<div class="tool-card tips-card"><h3>💡 Tips &amp; Tricks</h3><ul class="tips-list"><li>Headshot-er jonno drag up + scope sensitivity balance rakho, ekbare max dio na.</li><li>Dummy / guest ID diye panel test koro — main ID risk nio na.</li><li>OB update-er por panel kaj na korle website-e latest version check koro.</li><li>Guild Glory bot use-er age guild leader permission nio.</li><li>Download password video-te dekhano hoy — video ta full dekho.</li></ul></div>');

var newsSec=section("news",'<div class="section-heading"><div><div class="eyebrow"><i></i> FREE FIRE NEWS</div><h2>📰 Latest <span>News &amp; Updates</span></h2><p>Admin announcement thekei live news — new update, panel release, maintenance.</p></div></div><div id="newsList" class="news-list"><p class="muted">Loading news…</p></div>');

var mySec=section("my",'<div class="section-heading"><div><div class="eyebrow"><i></i> YOUR SPACE</div><h2>⭐ My <span>Dashboard</span></h2><p>Favorites, download history &amp; notifications — ei device-ei save thake.</p></div></div>'+
 '<div class="tools-grid">'+
 '<div class="tool-card"><h3>👤 Profile Settings</h3><label class="tool-label">Display name<input id="profileName" maxlength="30" placeholder="Tomar name"></label><button class="primary-btn tool-btn" id="profileSave" type="button">Save Profile</button><p class="muted" id="profileMsg"></p></div>'+
 '<div class="tool-card"><h3>❤️ Favorites</h3><div id="favList" class="tool-out"><p class="muted">Panel/app card-e ❤️ chap dile ekhane ashbe.</p></div></div>'+
 '<div class="tool-card"><h3>⬇️ Download History</h3><div id="historyList" class="tool-out"><p class="muted">Download korle history ekhane dekhabe.</p></div><button class="secondary-btn tool-btn" id="historyClear" type="button">Clear History</button></div>'+
 '<div class="tool-card"><h3>🔔 Notification Center</h3><div id="notifList" class="tool-out"><p class="muted">No notifications yet.</p></div><button class="secondary-btn tool-btn" id="notifRead" type="button">Mark all read</button></div>'+
 '</div>');

var community=document.querySelector(".community");
if(community){community.before(toolsSec);community.before(newsSec);community.before(mySec);}
else{main.append(toolsSec,newsSec,mySec);}

// ---------- Tools logic ----------
function copyRow(text){var b=document.createElement("button");b.type="button";b.className="copy-row";b.innerHTML="<span>"+esc(text)+"</span><small>Copy</small>";
 b.onclick=function(){var done=function(){toast("Copied ✅")};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,function(){toast("Copy failed")});
  else{var i=document.createElement("textarea");i.value=text;document.body.append(i);i.select();try{document.execCommand("copy");done()}catch(e){toast("Copy failed")}i.remove()}};
 return b}
function fill(id,items){var o=$(id);if(!o)return;o.replaceChildren();items.forEach(function(t){o.append(copyRow(t))})}
var maps={a:"ᴀ",b:"ʙ",c:"ᴄ",d:"ᴅ",e:"ᴇ",f:"ꜰ",g:"ɢ",h:"ʜ",i:"ɪ",j:"ᴊ",k:"ᴋ",l:"ʟ",m:"ᴍ",n:"ɴ",o:"ᴏ",p:"ᴘ",q:"ǫ",r:"ʀ",s:"ꜱ",t:"ᴛ",u:"ᴜ",v:"ᴠ",w:"ᴡ",x:"x",y:"ʏ",z:"ᴢ"};
function smallCaps(s){return s.toLowerCase().split("").map(function(c){return maps[c]||c}).join("")}
$("toolNameBtn").onclick=function(){var n=($("toolNameInput").value.trim()||"IDOL");
 fill("toolNameOut",["乂 "+n+" 乂","꧁༺ "+n+" ༻꧂","⚡"+smallCaps(n)+"⚡","『 "+n+" 』","亗 "+n+" 亗","✿ "+n+" ✿","☠ "+n+" ☠","★ "+smallCaps(n)+" ★"])};
var nickParts={pro:[["Shadow","Ghost","Viper","Sniper","Blaze","Rogue","Titan","Storm"],["X","FF","OP","YT","Pro","99","07","BD"]],
 cute:[["Misti","Choco","Panda","Kitty","Momo","Bubli"],["Chan","Pie","X","BD","07","Love"]],
 dark:[["Dark","Death","Blood","Night","Venom","Reaper"],["King","X","Soul","OP","666","FF"]]};
$("toolNickBtn").onclick=function(){var p=nickParts[$("toolNickStyle").value]||nickParts.pro,out=[];
 for(var i=0;i<6;i++){var a=p[0][Math.floor(Math.random()*p[0].length)],b=p[1][Math.floor(Math.random()*p[1].length)];
  out.push(["乂 "+a+b+" 乂","꧁"+a+"•"+b+"꧂","⚡"+a+b+"⚡"][i%3])}
 fill("toolNickOut",out)};
$("toolBioBtn").onclick=function(){var n=($("toolBioInput").value.trim()||"IDOL X");
 fill("toolBioOut",["⚡ "+n+" | Headshot King 👑","🔥 "+n+" — Booyah is my habit","🎮 "+n+" | Guild Glory Hunter","💀 "+n+" | Don't test my aim","🇧🇩 "+n+" | Bangladesh FF Community"])};
var sens={low:"General 195–200 · Red Dot 185–195 · 2x 175–185 · 4x 160–170 · Sniper 100–110 · Free Look 70–80",
 mid:"General 185–195 · Red Dot 175–185 · 2x 165–175 · 4x 150–160 · Sniper 95–105 · Free Look 65–75",
 high:"General 175–185 · Red Dot 165–175 · 2x 155–165 · 4x 140–150 · Sniper 90–100 · Free Look 60–70"};
$("toolSensBtn").onclick=function(){fill("toolSensOut",[sens[$("toolSensRam").value]||sens.mid])};
$("toolDpiBtn").onclick=function(){var inch=parseFloat($("toolDpiInch").value)||6.5;
 var dpi=inch<=5.5?"480–520":inch<=6.2?"520–560":inch<=6.7?"560–600":"600–640";
 fill("toolDpiOut",["Suggested DPI: "+dpi+" ("+inch+" inch) — Developer Options theke change koro, age original DPI note kore rakho."])};

// ---------- Profile ----------
var profile=ls("ix-profile",{});
if(profile.name)$("profileName").value=profile.name;
$("profileSave").onclick=function(){profile.name=$("profileName").value.trim();save("ix-profile",profile);
 $("profileMsg").textContent=profile.name?("Saved ✅ Welcome, "+profile.name+"!"):"Saved ✅";toast("Profile saved ✅")};
$("historyClear").onclick=function(){save("ix-history",[]);renderMy();toast("History cleared")};
$("notifRead").onclick=function(){var items=(window.IX&&IX.getAnnouncements&&IX.getAnnouncements())||[];
 save("ix-notif-read",items.map(function(n){return n.id}));renderMy();toast("All notifications read ✅")};

// ---------- Data rendering ----------
function countUp(el,target){if(!el)return;var start=Number(el.dataset.v||0);el.dataset.v=target;
 if(start===target){el.textContent=target;return}var t0=performance.now();
 function step(t){var p=Math.min(1,(t-t0)/700);el.textContent=Math.round(start+(target-start)*p);if(p<1)requestAnimationFrame(step)}
 requestAnimationFrame(step)}
function renderData(){
 var IX=window.IX;if(!IX||!IX.getPanels)return;
 var panels=IX.getPanels(),counts=IX.getCounts(),news=IX.getAnnouncements?IX.getAnnouncements():[];
 var pc=panels.filter(function(p){return !IX.isApp(p)}).length,ac=panels.filter(IX.isApp).length;
 var totalDl=Object.keys(counts).reduce(function(s,k){return s+(counts[k]||0)},0);
 countUp($("statPanels"),pc);countUp($("statApps"),ac);countUp($("statDownloads"),totalDl);countUp($("statNews"),news.length);
 // Popular downloads (panels + apps, most downloaded first)
 var grid=$("popularGrid");
 if(grid){var top=panels.slice().sort(function(a,b){return (counts[b.id]||0)-(counts[a.id]||0)||IX.panelTime(b)-IX.panelTime(a)}).slice(0,6);
  grid.replaceChildren();
  if(!top.length)grid.innerHTML='<p class="muted">No downloads yet — panels coming soon.</p>';
  top.forEach(function(p,i){var c=document.createElement("button");c.type="button";c.className="popular-card";
   c.innerHTML='<span class="popular-rank">#'+(i+1)+'</span>'+(p.logoUrl?'<img loading="lazy" decoding="async" alt="" src="'+esc(p.logoUrl)+'">':'<span class="popular-x">X</span>')+
    '<span class="popular-meta"><b>'+esc(p.name||"Untitled")+'</b><small>'+(IX.isApp(p)?"📱 APP":"🎮 PANEL")+(p.version?" · "+esc(p.version):"")+'</small></span>'+
    '<span class="popular-count">⬇️ '+(counts[p.id]||0)+'</span>';
   c.onclick=function(){IX.openPanel(p)};grid.append(c)});}
 // News from announcements
 var nl=$("newsList");
 if(nl){nl.replaceChildren();
  if(!news.length)nl.innerHTML='<p class="muted">No news right now — new update ashle ekhane paba. WhatsApp channel-eo follow koro!</p>';
  news.forEach(function(n){var a=document.createElement("article");a.className="news-card";
   var date=n.createdAt&&n.createdAt.toDate?n.createdAt.toDate().toLocaleDateString():"";
   a.innerHTML='<small>'+esc((n.priority||"normal").toUpperCase())+(date?" · "+esc(date):"")+'</small><h3>'+esc(n.title||"Announcement")+'</h3><p>'+esc(n.body||"")+'</p>';
   nl.append(a)});}
 renderMy();
}
function renderMy(){
 var IX=window.IX,panels=IX&&IX.getPanels?IX.getPanels():[];
 var favs=ls("ix-favs",[]),fl=$("favList");
 if(fl){var favPanels=panels.filter(function(p){return favs.indexOf(p.id)>=0});fl.replaceChildren();
  if(!favPanels.length)fl.innerHTML='<p class="muted">Panel/app card-e ❤️ chap dile ekhane ashbe.</p>';
  favPanels.forEach(function(p){var b=document.createElement("button");b.type="button";b.className="copy-row";
   b.innerHTML="<span>"+(IX.isApp(p)?"📱 ":"🎮 ")+esc(p.name||"Untitled")+"</span><small>Open</small>";
   b.onclick=function(){IX.openPanel(p)};fl.append(b)});}
 var hist=ls("ix-history",[]),hl=$("historyList");
 if(hl){hl.replaceChildren();
  if(!hist.length)hl.innerHTML='<p class="muted">Download korle history ekhane dekhabe.</p>';
  hist.slice(0,10).forEach(function(h){var d=document.createElement("p");d.className="hist-row";
   d.textContent=(h.type==="app"?"📱 ":"🎮 ")+(h.name||"Download")+" — "+new Date(h.at).toLocaleDateString();hl.append(d)});}
 var news=IX&&IX.getAnnouncements?IX.getAnnouncements():[],read=ls("ix-notif-read",[]),nl=$("notifList");
 if(nl){nl.replaceChildren();
  if(!news.length)nl.innerHTML='<p class="muted">No notifications yet.</p>';
  news.slice(0,8).forEach(function(n){var d=document.createElement("p");d.className="hist-row"+(read.indexOf(n.id)>=0?" is-read":" is-unread");
   d.textContent=(read.indexOf(n.id)>=0?"🔔 ":"🆕 ")+(n.title||"Announcement");nl.append(d)});}
}
window.addEventListener("ix-data",renderData);
window.addEventListener("ix-favs",renderMy);
setTimeout(renderData,1200);setTimeout(renderData,3500);
})();
