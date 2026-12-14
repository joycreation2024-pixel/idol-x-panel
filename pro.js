// IDOL X PANEL — professional UX layer (no Firebase / ad logic here)
(function(){
  var nav=document.getElementById('mainNav'),toggle=document.getElementById('navToggle');
  if(nav&&toggle){toggle.addEventListener('click',function(){var open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',open);toggle.classList.toggle('is-open',open);toggle.setAttribute('aria-label',open?'Close menu':'Open menu');});
    document.addEventListener('click',function(e){if(nav.classList.contains('open')&&!e.target.closest('.site-header')){nav.classList.remove('open');toggle.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');}});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&nav.classList.contains('open')){nav.classList.remove('open');toggle.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');toggle.focus();}});nav.addEventListener('click',function(e){if(e.target.closest('a')){nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');toggle.classList.remove('is-open');toggle.setAttribute('aria-label','Open menu');}});}
  var top=document.getElementById('backToTop'),bar=document.getElementById('scrollProgress');
  function onScroll(){var y=scrollY,h=document.documentElement.scrollHeight-innerHeight;
    if(top)top.classList.toggle('show',y>600);
    if(bar)bar.style.width=(h>0?(y/h*100):0)+'%';}
  addEventListener('scroll',onScroll,{passive:true});onScroll();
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
})();
