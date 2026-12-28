import {$,$$,esc,date,readTime,imageURL,safeLink,icon,ticket,contentHTML,brand,api,toast} from './shared.js';
let data,route='',focus=false;
const LEGACY_API='https://emmiti-counter.helloemmiti.workers.dev';
async function publicData(){try{const remote=await api('/api/public');if(!Array.isArray(remote.posts)||!Array.isArray(remote.assets)||!remote.config)throw new Error('Invalid public response');return remote;}catch{const response=await fetch('/public-journal.json',{cache:'no-cache'});if(!response.ok)throw new Error('The journal is temporarily unavailable.');const cached=await response.json();if(!Array.isArray(cached.posts)||!Array.isArray(cached.assets)||!cached.config)throw new Error('The journal is temporarily unavailable.');return cached;}}
async function submitThought(input){if(!data.staticFallback)return api('/api/suggestions',{method:'POST',body:JSON.stringify(input)});if(input.website)return;const response=await fetch(LEGACY_API+'/suggest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:input.message})});if(!response.ok||!(await response.json()).success)throw new Error('Could not send your suggestion. Please try again later.');}
const pref=(k,f)=>{try{return localStorage.getItem(k)??f;}catch{return f;}};
const store=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
const savedTheme=pref('emmiti-theme','dark');document.body.classList.toggle('light',savedTheme==='light');
let motion=pref('emmiti-motion','on')==='on';
let fontSize=Number(pref('emmiti-reading-size','19'))||19;
function setMotion(){syncFireworks();document.body.classList.toggle('motion-paused',!motion);$$('[data-motion]').forEach(b=>{b.innerHTML=icon(motion?'pause':'play',13)+(motion?'Pause animations':'Play animations');b.setAttribute('aria-pressed',String(!motion));});}
function header(){
 $('#header').innerHTML=brand()+`<nav class="site-nav" aria-label="Main navigation">${nav()}</nav><div class="header-actions"><button class="icon-button" data-search aria-label="Search posts">${icon('search',18)}</button><button class="icon-button theme-control" data-theme aria-label="Switch colour theme">${icon(document.body.classList.contains('light')?'moon':'sun',18)}</button><button class="icon-button mobile-menu" id="menu-toggle" aria-expanded="false" aria-label="Open menu">${icon('menu',19)}</button></div><nav class="mobile-nav" aria-label="Mobile navigation">${nav()}<button data-theme>Light / dark</button></nav>`;
 $('.brand small').textContent=data.config.description;
 $('#menu-toggle').onclick=()=>{const open=$('.mobile-nav').classList.toggle('open');$('#menu-toggle').setAttribute('aria-expanded',String(open));};
}
function nav(){return [['home','Home'],['craft','The Craft Lens'],['life','The Life Lens'],['about','About']].map(([id,title])=>`<a href="#${id}" ${route===id?'class="active" aria-current="page"':''}>${title}</a>`).join('');}
function footer(){
 $('#footer').innerHTML=`<div class="site-footer"><p class="footer-note">Cinema, life. And everything that stays with us.</p><div class="footer-links"><a href="#about">About Emmiti</a><button data-suggest>Got a suggestion?</button>${data.config.social?`<a href="${esc(safeLink(data.config.social))}" target="_blank" rel="noopener">@helloemmiti ↗</a>`:''}${data.config.letterboxd?`<a href="${esc(safeLink(data.config.letterboxd))}" target="_blank" rel="noopener">Letterboxd ↗</a>`:''}</div><div class="footer-controls"><button data-motion></button><span>·</span><button data-theme>${icon('sun',13)} Light / dark</button></div><span>© ${new Date().getFullYear()} Emmiti</span> <span aria-hidden="true"> · </span> ${data.staticFallback?'<span>Studio temporarily unavailable</span>':'<a href="/studio">Studio</a>'}</div>`;
 setMotion();
}
function rails(){
 const all=data.assets.filter(a=>a.enabled);if(!all.length){$$('.film-rail').forEach(el=>el.innerHTML='');return;}
 // Start at a different point in the curated reel, keeping the administrator's order intact.
 const start=Math.floor(Math.random()*all.length),shuffled=[...all.slice(start),...all.slice(0,start)];
 [$('.rail-left'),$('.rail-right')].forEach((el,index)=>{
  const set=shuffled.filter((_,i)=>i%2===index);const usable=set.length?set:shuffled;
  const pictures=usable.map((a,i)=>{const p=data.posts.find(p=>p.image===a.src);return `<${p?'a':'span'} ${p?`href="#post-${encodeURIComponent(p.id)}" aria-label="Read about ${esc(a.title)}"`:''} class="film-frame"><img src="${esc(imageURL(a.src))}" alt="${esc(a.title)} poster" width="130" height="195" loading="${i<3?'eager':'lazy'}" decoding="async"></${p?'a':'span'}>`;}).join('');
  el.innerHTML=`<div class="film-track"><div class="film-set">${pictures}</div><div class="film-set" aria-hidden="true" inert>${pictures}</div></div>`;
 });
}
function doodles(){
 const shapes=[
  '<path d="m20 2 5 12 13 1-10 9 3 14-11-8-11 8 3-14L2 15l13-1Z"/>',
  '<path d="M20 34C-8 17 3-4 20 9 37-4 48 17 20 34Z"/>',
  '<path d="M4 33C1 17 17 38 21 20S26 0 36 5"/>',
  '<circle cx="20" cy="20" r="16"/><circle cx="13" cy="12" r="4"/><circle cx="27" cy="13" r="4"/><circle cx="12" cy="27" r="4"/><circle cx="26" cy="27" r="4"/><path d="M36 20q10 12-1 17"/>',
  '<path d="M20 3v34M3 20h34M8 8l24 24M8 32 24-24"/>',
  '<path d="m23 2-15 21h12l-3 15 16-23H21Z"/>',
  '<path d="M15 29V9l18-5v20M15 15l18-5"/><ellipse cx="10" cy="30" rx="5" ry="4"/><ellipse cx="28" cy="25" rx="5" ry="4"/>',
  '<path d="m20 3 17 17-17 17L3 20Z"/><circle cx="20" cy="20" r="6"/>'
 ];
 const doodles=Array.from({length:48},(_,i)=>{
  const side=i%2?'right':'left',size=i%7===0?48:24+(i%3)*7;
  return `<svg class="doodle" aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" style="${side}:${2+(i*7)%21}%;top:${Math.floor(i/2)*4.1+.5}%;width:${size}px;height:${size}px;--tilt:${i*17%50-25}deg;--drift-delay:-${i%9}s">${shapes[i%shapes.length]}</svg>`;
 }).join('');
 $('#decor').innerHTML=doodles;
}
function filterNav(active){return `<nav class="filters" aria-label="Filter writing">${[['home','All'],['craft','Craft'],['life','Life']].map(([k,v])=>`<a href="#${k}" class="${active===k?'active':''}" ${active===k?'aria-current="page"':''}>${v}</a>`).join('')}</nav>`;}
function home(which){
 const isHome=which==='home',title=isHome?'Latest Posts':which==='craft'?'The Craft Lens':'The Life Lens';
 const posts=data.posts.filter(p=>isHome||p.lens===which);
 const hero=data.config.hero==='assets/hero-800.webp'?`<img src="assets/hero-480.webp" srcset="assets/hero-480.webp 480w, assets/hero-800.webp 800w" sizes="(max-width:600px) 210px, 265px" alt="SAINMA — Emmiti’s original cinema collage" width="265" height="304" fetchpriority="high">`:`<img src="${esc(imageURL(data.config.hero))}" alt="Emmiti cinema collage" width="265" height="304" fetchpriority="high">`;
 $('#main').innerHTML=`${isHome?`<section class="hero" aria-label="Emmiti cinema collage">${hero}</section>`:''}<section class="home-content ${isHome?'':'collection-page'}"><div class="section-top"><h1>${title}</h1>${filterNav(which)}</div>${!isHome?`<p class="collection-intro">${which==='craft'?'Looking closer at the storytelling, technique and choices behind a film.':'The lives we see on screen. The things they leave behind in ours.'}</p>`:''}<div class="ticket-list">${posts.length?posts.map(p=>ticket(p)).join(''):'<p class="empty-state">Nothing here just yet. More writing is on its way.</p>'}</div></section>`;
 document.title=`${isHome?'Emmiti — Cinema, life & everything in between':title+' — Emmiti'}`;
}
function article(id,postOverride){
 const p=postOverride||data.posts.find(p=>p.id===id);if(!p)return notFound();
 const next=data.posts.find(x=>x.id!==id&&x.lens===p.lens)||data.posts.find(x=>x.id!==id);
 const isDraft=!!postOverride;
 $('#main').innerHTML=`<div class="reading-progress" aria-hidden="true"></div><article class="reading-wrap">${isDraft?'<p class="local-article-note">Draft preview — this version is not publicly published.</p>':''}<a href="#home" class="text-link reading-back">${icon('back',16)} All posts</a><div class="article-film"><img src="${esc(imageURL(p.image))}" alt="${esc(p.film)} poster" width="49" height="69"><div><span class="badge">The ${esc(p.lens)} lens</span><strong>${esc(p.film||'A cinema note')}${p.year?' · '+esc(p.year):''}</strong></div></div><h1>${esc(p.title)}</h1>${p.excerpt?`<p class="article-deck">${esc(p.excerpt)}</p>`:''}<div class="article-toolbar"><span class="date">${date(p.date)} · ${readTime(p)} min read</span><div class="reading-controls"><button data-font="-1" aria-label="Decrease text size">A−</button><button data-font="1" aria-label="Increase text size">A+</button><button id="focus-reading" aria-pressed="false">${icon('eye',15)} Focus</button><button id="share-post">${icon('share',15)} Share</button></div></div><div class="article-body">${contentHTML(p)}</div>${p.letterboxdUrl?`<div class="reading-footer-actions"><a class="text-link" href="${esc(safeLink(p.letterboxdUrl))}" target="_blank" rel="noopener">Read on Letterboxd ↗</a></div>`:''}${next?`<section class="read-next"><p class="eyebrow">Stay for another story</p>${ticket(next,{mini:true})}</section>`:''}</article>`;
 document.title=p.title+' — Emmiti';document.querySelector('meta[property="og:title"]').content=p.title;document.querySelector('meta[property="og:description"]').content=p.excerpt||data.config.description;
 document.documentElement.style.setProperty('--read-size',fontSize+'px');
 $('#focus-reading').onclick=()=>{focus=!focus;document.body.classList.toggle('focus-reading',focus);$('#focus-reading').setAttribute('aria-pressed',String(focus));$('#focus-reading').innerHTML=icon('eye',15)+(focus?' Exit focus':' Focus');updateProgress();};
 $$('[data-font]').forEach(b=>b.onclick=()=>{fontSize=Math.max(16,Math.min(26,fontSize+Number(b.dataset.font)));store('emmiti-reading-size',fontSize);document.documentElement.style.setProperty('--read-size',fontSize+'px');updateProgress();});
 $('#share-post').onclick=async()=>{try{if(navigator.share)await navigator.share({title:p.title,url:location.href});else{await navigator.clipboard.writeText(location.href);toast('Article link copied.');}}catch(e){if(e.name!=='AbortError')toast('Copy the address from your browser to share this story.');}};
 if(!isDraft&&!data.preview){if(data.staticFallback)fetch(LEGACY_API+'/?id='+encodeURIComponent(id)+'&hit=1').catch(()=>{});else api('/api/view',{method:'POST',body:JSON.stringify({id})}).catch(()=>{});}
 requestAnimationFrame(updateProgress);
}
function updateProgress(){const b=$('.article-body'),bar=$('.reading-progress');if(!b||!bar)return;const box=b.getBoundingClientRect(),total=b.offsetHeight-innerHeight*.5;const amount=Math.min(1,Math.max(0,(innerHeight*.35-box.top)/Math.max(1,total)));bar.style.transform=`scaleX(${amount})`;}
function about(){document.title='About — Emmiti';$('#main').innerHTML=`<article class="about-page"><p class="eyebrow">Behind the lens</p><h1>About Emmiti.</h1>${data.config.about.split(/\n\s*\n/).map(p=>`<p>${esc(p)}</p>`).join('')}<p class="about-sign">Cinema, life, and everything in between.</p><button class="button" data-suggest>Leave a thought ${icon('arrow',15)}</button></article>`;}
function notFound(){document.title='Story not found — Emmiti';$('#main').innerHTML='<div class="error-panel"><h1>This reel is missing.</h1><p>The story may have moved or is still a draft.</p><a class="button" href="#home">Back to the journal</a></div>';}
async function router(){
 route=decodeURIComponent(location.hash.slice(1)||'home');
 if(route==='admin'){if(data.staticFallback){route='home';location.hash='home';toast('Studio is temporarily unavailable while the server is configured.');return;}location.href='/studio';return;}
 focus=false;document.body.classList.remove('focus-reading');document.body.classList.toggle('reading-page',route.startsWith('post-')||route.startsWith('preview-'));
 header();
 document.querySelector('meta[name=description]').content=data.config.description;document.querySelector('meta[property="og:title"]').content='Emmiti — Cinema, life & everything in between';document.querySelector('meta[property="og:description"]').content=data.config.description;
 if(['home','life','craft'].includes(route))home(route);
 else if(route==='about')about();
 else if(route.startsWith('post-'))article(route.slice(5));
 else if(route.startsWith('preview-')){try{const admin=await api('/api/admin');const p=admin.posts.find(p=>p.id===route.slice(8));if(!p)return notFound();article(p.id,{...p,...p.draft});}catch{$('#main').innerHTML='<div class="error-panel"><h1>Sign in to preview this draft.</h1><a class="button" href="/studio">Open studio</a></div>';}}
 else notFound();
 footer();window.scrollTo({top:0,behavior:'instant'});
}
function suggestion(){
 const d=$('#suggest-dialog');d.innerHTML=`<div class="dialog-top"><h2>Leave a thought.</h2><button class="icon-button" data-close aria-label="Close">${icon('close')}</button></div><p class="hint">A film to write about? Something that stayed with you? I’m listening.</p><form id="suggest-form"><label class="field"><span>Your suggestion</span><textarea name="message" maxlength="2000" minlength="3" required placeholder="Your thoughts…"></textarea></label><label class="honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p class="form-error" role="alert"></p><button class="button button-primary" type="submit">Send thought ${icon('arrow',15)}</button>${data.preview?'<p class="hint">Preview: this will be saved only in your local studio.</p>':''}</form>`;d.showModal();
 $('#suggest-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type=submit]',f);b.disabled=true;try{await submitThought(Object.fromEntries(new FormData(f)));f.innerHTML=`<p class="form-success">${icon('check',20)} Thank you. Your thought has been received${data.preview?' in this local preview':''}.</p><button class="button" type="button" data-close>Close</button>`;}catch(err){$('.form-error',f).textContent=err.message;b.disabled=false;}};
}
function search(){const d=$('#search-dialog');d.innerHTML=`<div class="dialog-top"><h2>Find a story.</h2><button class="icon-button" data-close aria-label="Close">${icon('close')}</button></div><label class="field"><span>Search by film, title or theme</span><input id="post-search" type="search" autofocus placeholder="Try Jersey, life, love…" autocomplete="off"></label><div id="search-results"></div>`;d.showModal();const update=()=>{const q=$('#post-search').value.trim().toLowerCase(),items=data.posts.filter(p=>[p.title,p.film,p.excerpt,...p.tags].join(' ').toLowerCase().includes(q));$('#search-results').innerHTML=items.length?items.map(p=>`<a class="search-result" href="#post-${encodeURIComponent(p.id)}" data-close><img src="${esc(imageURL(p.image))}" alt="" width="37" height="54"><span><strong>${esc(p.cardTitle||p.title)}</strong><small>${esc(p.film)} · ${esc(p.lens)} · ${readTime(p)} min</small></span></a>`).join(''):'<p class="empty-state">No stories match that search.</p>';};$('#post-search').oninput=update;update();}
document.addEventListener('click',e=>{if(e.target.closest('.skip')){e.preventDefault();$('#main').focus();return;}if(e.target.closest('[data-theme]')){document.body.classList.toggle('light');store('emmiti-theme',document.body.classList.contains('light')?'light':'dark');}if(e.target.closest('[data-motion]')){motion=!motion;store('emmiti-motion',motion?'on':'off');setMotion();}if(e.target.closest('[data-suggest]'))suggestion();if(e.target.closest('[data-search]'))search();if(e.target.closest('[data-close]'))e.target.closest('dialog')?.close();});
document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('tab-hidden',document.hidden);syncFireworks();});window.addEventListener('scroll',updateProgress,{passive:true});window.addEventListener('resize',updateProgress,{passive:true});
async function init(){try{data=await publicData();document.documentElement.style.setProperty('--speed',data.config.speed+'s');document.documentElement.style.setProperty('--neon',data.config.neon/100);if(pref('emmiti-motion',null)===null)motion=data.config.motion;if(data.preview){$('#preview-banner').hidden=false;$('#preview-banner').innerHTML='LOCAL PREVIEW · Your live site is unchanged <a href="/studio">Open studio ↗</a>';}doodles();await router();window.addEventListener('hashchange',()=>router().catch(e=>toast(e.message)));(window.requestIdleCallback||setTimeout)(rails);}
catch(e){$('#main').innerHTML=`<div class="error-panel"><h1>The journal couldn’t load.</h1><p>${esc(e.message)}</p><button class="button" id="retry">Try again</button></div>`;$('#retry').onclick=init;}}

function createFireworks() {
  const canvas = document.createElement('canvas');
  canvas.id='fx-canvas';canvas.setAttribute('aria-hidden','true');
  document.body.append(canvas);
  if (!canvas.getContext('2d')) {
    return { celebrate(){}, launchAt(){}, setEnabled(){}, _disabled: true };
  }
  const ctx = canvas.getContext('2d');
  const COLORS = ['#FFD700', '#FF1493', '#00D4FF', '#FF00FF', '#FFEA00', '#FFFFFF'];
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let W = 0, H = 0;
  let rockets = [];
  let sparks = [];
  let running = false;
  let enabled = false;
  let frame = 0, timer = 0;
  let lastT = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.width = Math.floor(innerWidth * dpr);
    H = canvas.height = Math.floor(innerHeight * dpr);
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
  }
  resize();
  addEventListener('resize', resize);

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];

  function explode(x, y, color) {
    const n = (30 + (Math.random() * 30 | 0));
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(1.5, 6) * dpr;
      sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1, decay: rand(0.012, 0.028),
        color: Math.random() < 0.2 ? '#FFFFFF' : color,
        size: rand(1.4, 2.6) * dpr
      });
    }
  }

  function launchAt(px, py) {
    if (!enabled || rockets.length >= 3 || sparks.length > 160) return;
    // Burst target (CSS px -> device px). Spread across most of the viewport.
    const tx = (px != null ? px : rand(W * 0.15, W * 0.85) / dpr) * dpr;
    const ty = (py != null ? py : rand(H * 0.15, H * 0.8) / dpr) * dpr;

    // Pick a random edge to enter from: 0 bottom, 1 top, 2 left, 3 right.
    const edge = Math.random() * 4 | 0;
    const m = 14 * dpr; // spawn just off-screen
    let ox, oy;
    if (edge === 0)      { ox = rand(0, W); oy = H + m; }   // bottom
    else if (edge === 1) { ox = rand(0, W); oy = -m; }       // top
    else if (edge === 2) { ox = -m;        oy = rand(0, H); } // left
    else                 { ox = W + m;     oy = rand(0, H); } // right

    // Velocity vector pointing from origin toward the target.
    const dx = tx - ox, dy = ty - oy;
    const dist = Math.hypot(dx, dy) || 1;
    const spd = rand(8, 13) * dpr;
    rockets.push({
      x: ox, y: oy, tx, ty,
      vx: dx / dist * spd,
      vy: dy / dist * spd,
      color: pick(COLORS),
      ttl: 220 // safety frames
    });
    start();
  }

  function celebrate(count = 4) {
    if (!enabled) return;
    let i = 0;
    const fire = () => {
      if (!enabled) return;
      launchAt(null, null);
      if (++i < count) setTimeout(fire, rand(160, 360));
    };
    fire();
  }

  function step(t) {
    if (!running) return;
    const dt = Math.min((t - lastT) / 16.67, 2.5) || 1;
    lastT = t;
    ctx.clearRect(0, 0, W, H);

    // rockets flying in from their edge toward the burst point
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.ttl -= dt;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
      // Explode once we reach/overshoot the target (dot of remaining vector with velocity flips sign)
      const reached = ((r.tx - r.x) * r.vx + (r.ty - r.y) * r.vy) <= 0;
      if (reached || r.ttl <= 0) {
        explode(r.x, r.y, r.color);
        rockets.splice(i, 1);
      }
    }

    // sparks
    ctx.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 0.05 * dpr * dt;   // gravity
      s.vx *= 0.985; s.vy *= 0.985; // drag
      s.life -= s.decay * dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(s.life, 0);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (rockets.length || sparks.length) {
      frame = requestAnimationFrame(step);
    } else {
      running = false;
      ctx.clearRect(0, 0, W, H);
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastT = performance.now();
    frame = requestAnimationFrame(step);
  }

  function setEnabled(on) {
    if(enabled===!!on)return;
    enabled=!!on;
    if(enabled){resize();launchAt(null,null);scheduleAuto();}
    else {
      clearTimeout(timer);cancelAnimationFrame(frame);running=false;
      rockets.length=0;sparks.length=0;ctx.clearRect(0,0,W,H);
    }
  }
  function scheduleAuto() {
    timer=setTimeout(()=>{if(!enabled)return;launchAt(null,null);scheduleAuto();},rand(2600,4200));
  }

  return { celebrate, launchAt, setEnabled, _disabled: false };
}
const fireworks=createFireworks();
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
function syncFireworks(){fireworks.setEnabled(motion&&!reducedMotion.matches&&!document.hidden&&!document.body.classList.contains('reading-page')&&!focus);}
reducedMotion.addEventListener('change',syncFireworks);
init();
