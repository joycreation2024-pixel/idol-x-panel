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
  function collapseEmptyAds(){document.querySelectorAll('.third-party-ad-wrap,.adsterra-banner-wrap,.ad-slot-wrap').forEach(function(w){var has=w.querySelector('iframe,img');var h=w.getBoundingClientRect().height;if(!has||h<40)w.classList.add('ad-wrap-empty');else w.classList.remove('ad-wrap-empty');});}
  setTimeout(collapseEmptyAds,3500);setTimeout(collapseEmptyAds,8000);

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
  addEventListener('popstate',function(){setView(viewFromLocation(),'top');});
  addEventListener('hashchange',function(){var v=viewFromLocation();if(v!=='detail')setView(v,location.hash==='#trendingSection'?'trendingSection':location.hash==='#about'?'about':'top');});
  setView(viewFromLocation(),location.hash==='#trendingSection'?'trendingSection':location.hash==='#about'?'about':null);
})();
