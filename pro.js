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
  // search: clear button + "/" shortcut + live result count
  var input=document.getElementById('searchInput'),clear=document.getElementById('searchClear'),count=document.getElementById('resultCount'),grid=document.getElementById('panelGrid');
  if(input&&clear){input.addEventListener('input',function(){clear.classList.toggle('hidden',!input.value);});
    clear.addEventListener('click',function(){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));clear.classList.add('hidden');input.focus();});}
  addEventListener('keydown',function(e){if(document.body.classList.contains('panel-detail-mode'))return;if(e.key==='/'&&input&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();input.focus();input.scrollIntoView({behavior:'smooth',block:'center'});}});
  function updateCount(){if(!grid)return;var n=grid.querySelectorAll('.panel-card').length;
    if(count&&n)count.textContent='Showing '+n+' panel'+(n===1?'':'s');
    var badge=document.getElementById('panelCountBadge');if(badge&&n&&!input.value)badge.textContent=n;var hc=document.getElementById('heroPanelCount');if(hc&&n)hc.textContent=n;}
  if(grid)new MutationObserver(updateCount).observe(grid,{childList:true});
  // reveal on scroll
  if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){en.target.classList.add('revealed');io.unobserve(en.target);}});},{threshold:.08});
    document.querySelectorAll('.hero,.stats-row,.community,.trending-section,.notification-center').forEach(function(el){el.classList.add('reveal');io.observe(el);});}

  // v12: collapse empty ad containers (black gaps) + clean home URL on pages.dev
  if(location.hostname.endsWith('.pages.dev')){document.querySelectorAll('a.brand').forEach(function(a){a.setAttribute('href','/');});}
  function collapseEmptyAds(){document.querySelectorAll('.third-party-ad-wrap,.adsterra-banner-wrap,.ad-slot-wrap').forEach(function(w){var has=w.querySelector('iframe,img');var h=w.getBoundingClientRect().height;if(!has||h<40)w.classList.add('ad-wrap-empty');else w.classList.remove('ad-wrap-empty');});}
  setTimeout(collapseEmptyAds,3500);setTimeout(collapseEmptyAds,8000);
})();