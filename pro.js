// IDOL X PANEL — professional UX layer (no Firebase / ad logic here)
(function(){
  var nav=document.getElementById('mainNav'),toggle=document.getElementById('navToggle');
  if(nav&&toggle){var overlay=document.createElement('div');overlay.className='nav-overlay';overlay.setAttribute('aria-hidden','true');document.body.appendChild(overlay);
    function setNav(open){nav.classList.toggle('open',open);toggle.classList.toggle('is-open',open);toggle.setAttribute('aria-expanded',open);toggle.setAttribute('aria-label',open?'Close menu':'Open menu');document.body.classList.toggle('nav-open',open&&innerWidth<1024);}
    toggle.addEventListener('click',function(){setNav(!nav.classList.contains('open'));});
    overlay.addEventListener('click',function(){setNav(false);});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&nav.classList.contains('open')){setNav(false);toggle.focus();}});
    nav.addEventListener('click',function(e){if(e.target.closest('a'))setNav(false);});
    addEventListener('resize',function(){if(innerWidth>=1024)setNav(false);});}
  var top=document.getElementById('backToTop'),bar=document.getElementById('scrollProgress');
  function onScroll(){var y=scrollY,h=document.documentElement.scrollHeight-innerHeight;
    if(top)top.classList.toggle('show',y>600);
    if(bar)bar.style.width=(h>0?(y/h*100):0)+'%';}
  var ticking=false;addEventListener('scroll',function(){if(!ticking){ticking=true;requestAnimationFrame(function(){onScroll();ticking=false;});}},{passive:true});onScroll();
  if(top)top.addEventListener('click',function(){scrollTo({top:0,behavior:'smooth'});});
  // global search (top header only): "/" shortcut focuses it; live result count
  var input=document.getElementById('globalSearchInput'),grid=document.getElementById('panelGrid');
  addEventListener('keydown',function(e){if(document.body.classList.contains('panel-detail-mode'))return;if(e.key==='/'&&input&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();input.scrollIntoView({behavior:'smooth',block:'center'});input.focus({preventScroll:true});}});
  function updateCount(){if(!grid)return;var n=grid.querySelectorAll('.panel-card').length;
    var badge=document.getElementById('panelCountBadge');if(badge&&n)badge.textContent=n;var hc=document.getElementById('heroPanelCount');if(hc&&n)hc.textContent=n;}
  if(grid)new MutationObserver(updateCount).observe(grid,{childList:true});

  // v12: collapse empty ad containers (black gaps) + clean home URL on pages.dev
  if(location.hostname.endsWith('.pages.dev')){document.querySelectorAll('a.brand').forEach(function(a){a.setAttribute('href','/');});}
  function collapseEmptyAds(){
    document.querySelectorAll('.third-party-ad-wrap,.adsterra-banner-wrap,.ad-slot-wrap,.ad-slot,.adsterra-banner-slot,.third-party-ad-slot').forEach(function(w){
      var media=[].slice.call(w.querySelectorAll('iframe,img,ins,object,embed'));
      var live=media.some(function(m){var r=m.getBoundingClientRect();return r.height>=24&&r.width>=24;});
      var text=(w.textContent||'').replace(/ADVERTISEMENT/gi,'').trim();
      w.classList.toggle('ad-wrap-empty',!live&&!text);
    });
  }
  [600,1800,3500,8000,15000].forEach(function(t){setTimeout(collapseEmptyAds,t);});
  var adObs=new MutationObserver(function(){clearTimeout(window.__ixAdT);window.__ixAdT=setTimeout(collapseEmptyAds,900);});
  adObs.observe(document.body,{childList:true,subtree:true});
  setTimeout(function(){adObs.disconnect();},25000);

  // v29 separate views: / = chooser, /panels = only panels, /apps = only apps
  var TITLES={home:'IDOL X PANEL — Free Fire Gaming Panels, Updates & Downloads',panels:'🎮 Free Fire Panels — IDOL X PANEL',apps:'📱 Mod APK / Apps — IDOL X PANEL'};
  function viewFromLocation(){
    var path=location.pathname.replace(/\/+$/,''),h=location.hash;
    if(path.includes('/panel/')||path.includes('/app/'))return 'detail';
    if(path.endsWith('/panels')||h==='#panels'||h==='#trendingSection')return 'panels';
    if(path.endsWith('/apps')||h==='#apps')return 'apps';
    return 'home';
  }
  function syncBottomNav(view){
    // Detail pages keep their parent tab lit: /panel/* -> Panels, /app/* -> Apps.
    var tab=view==='detail'?(location.pathname.includes('/app/')?'apps':'panels'):view;
    document.querySelectorAll('.mobile-bottom-nav a[data-bottom-view]').forEach(function(a){
      var on=a.dataset.bottomView===tab;
      a.classList.toggle('active',on);
      if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    });
  }
  function setView(view,scroll){
    syncBottomNav(view);
    if(view==='detail')return;
    document.documentElement.dataset.view=view;
    document.title=TITLES[view]||TITLES.home;
    document.querySelectorAll('.nav-cat-panels,.cat-tab-panels').forEach(function(a){a.setAttribute('aria-current',view==='panels'?'page':'false');});
    document.querySelectorAll('.nav-cat-apps,.cat-tab-apps').forEach(function(a){a.setAttribute('aria-current',view==='apps'?'page':'false');});
    document.querySelectorAll('#mainNav a').forEach(function(a){
      var href=a.getAttribute('href')||'',on=false;
      if(view==='panels')on=a.classList.contains('nav-cat-panels');
      else if(view==='apps')on=a.classList.contains('nav-cat-apps');
      else if(view==='home')on=(href==='/'||href==='/idol-x-panel/'||href==='/idol-x-panel');
      a.classList.toggle('active',on);
      if(on)a.setAttribute('aria-current','page');
      else if(a.getAttribute('aria-current')==='page')a.removeAttribute('aria-current');
    });
    if(scroll==='top')window.scrollTo({top:0,behavior:'smooth'});
    else if(scroll){var el=document.getElementById(scroll);if(el)setTimeout(function(){el.scrollIntoView({behavior:'smooth'});},60);}
  }
  document.addEventListener('click',function(e){
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    var a=e.target.closest('a[href]');if(!a||a.target==='_blank')return;
    var url;try{url=new URL(a.href,location.href);}catch(_){return;}
    if(url.origin!==location.origin)return;
    var path=url.pathname.replace(/\/+$/,'')||'/';
    var view=null,scroll='top';
    if(path==='/panels'||path.endsWith('/panels')){view='panels';if(url.hash==='#trendingSection')scroll='trendingSection';}
    else if(path==='/apps'||path.endsWith('/apps'))view='apps';
    else if(path==='/'||path==='/idol-x-panel'){view='home';if(url.hash==='#about')scroll='about';}
    else return;
    e.preventDefault();
    if(document.body.classList.contains('panel-detail-mode')){
      document.body.classList.remove('panel-detail-mode');
      document.documentElement.classList.remove('panel-deep-link','panel-detail-ready');
      var d=document.getElementById('panelDetail');if(d){d.classList.add('hidden');d.innerHTML='';}
    }
    history.pushState({view:view},'',url.pathname+url.hash);
    setView(view,scroll);
  });
  addEventListener('popstate',function(){setView(viewFromLocation(),null);}); // Back: keep list + scroll (user.js restores), never force top/Home
  addEventListener('hashchange',function(){var v=viewFromLocation();if(v!=='detail')setView(v,location.hash==='#trendingSection'?'trendingSection':location.hash==='#about'?'about':'top');});

  // Floating gift/ad widget guard: shrink + move right above bottom nav so it
  // never covers Telegram/Share/report buttons. Ad stays visible/clickable.
  function tameFloaters(){
    document.querySelectorAll('body > div, body > a, body > iframe').forEach(function(el){
      if(el.id&&/toast|backToTop|panelDetail|publicMain/.test(el.id))return;
      var cs=getComputedStyle(el);if(cs.position!=='fixed')return;
      var r=el.getBoundingClientRect();if(r.width<40||r.width>260||r.height<40||r.height>260)return;
      if(r.bottom<innerHeight-170)return;
      var txt=(el.textContent||'')+(el.getAttribute&&el.getAttribute('aria-label')||'');
      var img=el.querySelector&&el.querySelector('img');
      if(!/🎁|gift|reward/i.test(txt)&&!(img&&/gift|reward/i.test((img.alt||'')+(img.src||''))))return;
      el.classList.add('ix-ad-float');
      el.style.setProperty('left','auto','important');
      el.style.setProperty('right','10px','important');
      el.style.setProperty('bottom','calc(var(--bottom-nav-h,64px) + 18px)','important');
      el.style.setProperty('margin','0','important');
    });
  }
  [800,2000,4000,8000].forEach(function(t){setTimeout(tameFloaters,t);});
  new MutationObserver(function(){clearTimeout(window.__ixFloatT);window.__ixFloatT=setTimeout(tameFloaters,500);}).observe(document.body,{childList:true});

  // v21: invisible full-screen ad overlays eat the first tap (2-3 taps to
  // open anything). Neutralise only transparent fixed layers covering most
  // of the viewport; visible ad creatives and in-slot ads stay clickable.
  function tameOverlays(){
    document.querySelectorAll('body div, body iframe, body a, body ins').forEach(function(el){
      if(el.id&&/toast|backToTop|panelDetail|publicMain|idol-intro|downloadSponsorDialog/.test(el.id))return;
      if(el.closest&&el.closest('.adsterra-banner-wrap,.third-party-ad-wrap,.ad-slot-wrap,header,footer,nav,.mobile-bottom-nav,.nav-overlay,.download-sponsor-overlay,.gs-results,.panel-detail,#panelDetail,main,section'))return;
      var cs=getComputedStyle(el);
      if(cs.position!=='fixed'||cs.pointerEvents==='none')return;
      var r=el.getBoundingClientRect();
      if(r.width<innerWidth*.6||r.height<innerHeight*.45)return;
      var bg=cs.backgroundColor||'';
      var m=bg.match(/rgba\([^)]*,\s*([0-9.]+)\)/);
      var transparent=bg==='transparent'||(m&&parseFloat(m[1])<0.08);
      var visibleArea=0;
      [].slice.call(el.querySelectorAll('iframe,img,video')).forEach(function(mm){var mr=mm.getBoundingClientRect();if(mr.width>40&&mr.height>40)visibleArea+=mr.width*mr.height;});
      var mostlyEmpty=visibleArea<(r.width*r.height)*0.25&&!(el.textContent||'').trim();
      var invisible=parseFloat(cs.opacity)<0.08||cs.visibility==='hidden';
      if((transparent||invisible)&&mostlyEmpty)el.style.setProperty('pointer-events','none','important');
    });
  }
  [500,1500,3500,8000,15000].forEach(function(t){setTimeout(tameOverlays,t);});
  var ovObs=new MutationObserver(function(){clearTimeout(window.__ixOvT);window.__ixOvT=setTimeout(tameOverlays,350);});
  ovObs.observe(document.body,{childList:true});
  setInterval(tameOverlays,2500);
  // Re-check right before a tap lands, so a late invisible overlay can
  // never eat the owner's first tap.
  var lastOvCheck=0;
  function ovCheck(){var n=Date.now();if(n-lastOvCheck<250)return;lastOvCheck=n;tameOverlays();}
  addEventListener('pointerdown',ovCheck,true);
  addEventListener('touchstart',ovCheck,{capture:true,passive:true});
  setView(viewFromLocation(),location.hash==='#trendingSection'?'trendingSection':location.hash==='#about'?'about':null);
})();

// Drag-to-scroll for horizontal rows (23 Dec 2026): mouse drag on PC/laptop/
// TV/desktop-mode, finger swipe stays native. Click suppressed after real drag.
(function(){
  var SEL='.app-row,.mini-row,.shot-row,.trending-row';
  document.addEventListener('pointerdown',function(e){
    if(e.pointerType!=='mouse'||e.button!==0)return;
    var row=e.target.closest&&e.target.closest(SEL);if(!row)return;
    var startX=e.clientX,startScroll=row.scrollLeft,moved=false;
    function mv(ev){var dx=ev.clientX-startX;if(Math.abs(dx)>6)moved=true;if(moved){row.scrollLeft=startScroll-dx;ev.preventDefault();}}
    function up(){removeEventListener('pointermove',mv);removeEventListener('pointerup',up);
      if(moved){var kill=function(c){c.preventDefault();c.stopPropagation();};
        row.addEventListener('click',kill,{capture:true,once:true});
        setTimeout(function(){row.removeEventListener('click',kill,true);},350);}}
    addEventListener('pointermove',mv);addEventListener('pointerup',up);
  });
})();
