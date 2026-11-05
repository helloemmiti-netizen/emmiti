import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { SECURITY_HEADERS } from './security.mjs';

const clone = x => structuredClone(x);
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const publicPost = p => Object.fromEntries(Object.entries(p).filter(([k]) => !['draft','version','updatedAt'].includes(k)));
const safeURL = u => typeof u === 'string' && (u.startsWith('https://') || /^\/?(assets|photos|thumbs|uploads)\//.test(u)) && !u.includes('..');
const text = (v, max = 1000) => typeof v === 'string' ? v.slice(0,max) : '';
const nonce = () => randomBytes(32).toString('hex');

// Same endpoint contract as the local Node preview, backed by Durable Object SQLite.
export async function handleAPI(request, env, store) {
  const preview=false, origin=env.APP_ORIGIN;
  const url=new URL(request.url);
  const req={method:request.method,headers:Object.fromEntries(request.headers)};
  const send=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{...SECURITY_HEADERS,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
  let db=store.load();
  // Reload and commit synchronously: an awaited request body or legacy fetch may
  // allow another request to finish; its data must never be overwritten.
  const transaction=fn=>store.atomic(()=>{db=store.load();const result=fn();store.save(db);return result;});
  const sessions=store.expiringMap('sessions'),limits=store.expiringMap('limits');
  const ipKey=createHash('sha256').update(request.headers.get('CF-Connecting-IP')||'unknown').digest('hex');
  const rate=(key,max,ms)=>{
    const now=Date.now(),old=limits.get(key);
    const entry=old&&old.expires>now?old:{count:0,expires:now+ms};
    entry.count++;limits.set(key,entry);
    if(entry.count>max)fail(429,'Too many attempts. Please try again later.');
  };
  const cookie=req.headers.cookie?.match(/(?:^|;\s*)emmiti_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session=sessions.get(cookie);
  const logged=!!session&&session.expires>Date.now();
  if(session&&!logged)sessions.delete(cookie);
  const requireAuth=()=>{if(!logged)fail(401,'Please sign in to the studio.');};
  const mutate=()=>{
    if(req.headers.origin!==origin)fail(403,'This request must come from this site.');
    requireAuth();
    if(req.headers['x-csrf-token']!==session.csrf)fail(403,'Session verification failed. Reload and try again.');
  };
  const body=async(max=2_500_000)=>{
    if(!req.headers['content-type']?.startsWith('application/json'))fail(415,'Send JSON data.');
    if(Number(req.headers['content-length'])>max)fail(413,'This upload is too large.');
    const reader=request.body?.getReader();if(!reader)fail(400,'Invalid JSON.');
    const decoder=new TextDecoder();let value='',size=0;
    for(;;){const {done,value:chunk}=await reader.read();if(done)break;size+=chunk.byteLength;if(size>max){await reader.cancel();fail(413,'This upload is too large.');}value+=decoder.decode(chunk,{stream:true});}
    value+=decoder.decode();
    try{const parsed=JSON.parse(value);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'Invalid JSON.');return parsed;}catch{fail(400,'Invalid JSON.');}
  };
  const metricsURL='https://emmiti-counter.helloemmiti.workers.dev/all';
  try {
    if(!/^https:\/\/[^/]+$/.test(origin||''))fail(503,'The site origin is not configured.');
    if(url.pathname==='/api/health'&&req.method==='GET')return send(200,{ok:true,storage:'durable',authenticationConfigured:!!env.ADMIN_PASSWORD_HASH,countsEnabled:env.COUNT_VIEWS==='true'});
      if(url.pathname==='/api/public'&&req.method==='GET') {
        return send(200,{posts:db.posts.filter(p=>p.status==='published').map(publicPost),config:db.config,assets:db.assets,preview});
      }
      if(url.pathname==='/api/session'&&req.method==='GET') return send(200,{authenticated:logged,csrf:logged?session.csrf:null,preview});
      if(url.pathname==='/api/session'&&req.method==='POST') {
        if(req.headers.origin!==origin)fail(403,'This request must come from this site.');
        rate('login:'+ipKey,10,15*60*1000);
        const input=await body(4096);
        const [salt,expected]=(env.ADMIN_PASSWORD_HASH||'').split(':');
        if(!salt||!/^[a-f0-9]{128}$/.test(expected||''))fail(503,'The studio password has not been configured yet.');
        const actual=scryptSync(text(input.password,512),salt,64);
        if(!timingSafeEqual(actual,Buffer.from(expected,'hex')))fail(401,'Incorrect password.');
        const key=nonce(),csrf=nonce();
        sessions.set(key,{csrf,expires:Date.now()+8*60*60*1000});
        return send(200,{authenticated:true,csrf,preview},{'Set-Cookie':`emmiti_session=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${preview?'':'; Secure'}`});
      }
      if(url.pathname==='/api/logout'&&req.method==='POST'){
        mutate();sessions.delete(cookie);return send(200,{ok:true},{'Set-Cookie':'emmiti_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure'});
      }
      if(url.pathname==='/api/admin'&&req.method==='GET'){
        requireAuth();const metrics={...db.metrics};
        for(const [id,n] of Object.entries(db.localViews||{}))metrics[id]=(metrics[id]||0)+n;
        return send(200,{...db,metrics,preview,csrf:session.csrf});
      }
      if(url.pathname==='/api/metrics/refresh'&&req.method==='POST'){
        mutate();
        const response=await fetch(metricsURL,{signal:AbortSignal.timeout(10000)});
        if(!response.ok) fail(502,'The existing view counter is unavailable. Your saved counts are unchanged.');
        const incoming=await response.json();
        if(!incoming||Array.isArray(incoming)||typeof incoming!=='object')fail(502,'Unexpected metrics response.');
        const next=Object.fromEntries(Object.entries(incoming).filter(([k,v])=>typeof v==='number'&&v>=0&&Number.isFinite(v)));
        await transaction(()=>{db.metrics=next;db.metricsAt=new Date().toISOString();});
        const metrics={...db.metrics};
        for(const [id,n] of Object.entries(db.localViews||{}))metrics[id]=(metrics[id]||0)+n;
        return send(200,{metrics,metricsAt:db.metricsAt});
      }
      if(url.pathname==='/api/view'&&req.method==='POST'){
        if(req.headers.origin!==origin)fail(403,'Invalid origin.');
        const {id}=await body(2048);
        if(!db.posts.some(p=>p.id===id&&p.status==='published'))fail(404,'Post not found.');
        if(env.COUNT_VIEWS!=='true')return send(200,{counted:false,reason:'Counts are paused until launch.'});
        const key='view:'+createHash('sha256').update(ipKey+':'+String(id)).digest('hex');
        const old=limits.get(key);
        if(old?.expires>Date.now())return send(200,{counted:false});
        limits.set(key,{expires:Date.now()+30*60*1000});
        await transaction(()=>{db.localViews??={};db.localViews[id]=(db.localViews[id]||0)+1;});
        return send(200,{counted:true});
      }
      if(url.pathname==='/api/posts'&&req.method==='POST'){
        mutate();const input=await body();
        const outcome=await transaction(()=>{
          const id=text(input.id,200);
          let p=db.posts.find(p=>p.id===id);
          if(p&&p.version!==input.version)fail(409,'This post changed in another window. Reload before saving.');
          const incoming=input.post||{};
          const title=text(incoming.title,500).trim();
          if(!title)fail(400,'Give your post a title first.');
          if(!['draft','publish'].includes(input.action))fail(400,'Choose save draft or publish.');
          const record={
            title,cardTitle:text(incoming.cardTitle,120),excerpt:text(incoming.excerpt,800),
            content:text(incoming.content,150000),lens:['life','craft'].includes(incoming.lens)?incoming.lens:'life',
            tags:Array.isArray(incoming.tags)?incoming.tags.slice(0,20).map(t=>text(t,100)):[],
            film:text(incoming.film,160),year:text(incoming.year,4),
            image:safeURL(incoming.image)?incoming.image:'',
            posterPosition:Math.max(0,Math.min(100,Number.isFinite(Number(incoming.posterPosition))?Number(incoming.posterPosition):50)),
            date:/^\d{4}-\d{2}-\d{2}$/.test(incoming.date||'')?incoming.date:new Date().toISOString().slice(0,10),
            letterboxd:text(incoming.letterboxd,150000),
            letterboxdUrl:/^https:\/\/(?:www\.)?(?:letterboxd\.com|boxd\.it)\//.test(incoming.letterboxdUrl||'')?text(incoming.letterboxdUrl,500):'',
            spoilers:!!incoming.spoilers,format:incoming.format==='markdown'?'markdown':'plain'
          };
          if(input.action==='publish'&&!record.content.trim())fail(400,'Write some content before publishing.');
          if(!p) {
            const base=(id||title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100)||'post');
            const newId=db.posts.some(p=>p.id===base)?base+'-'+randomBytes(3).toString('hex'):base;
            p={id:newId,...record,status:'draft',version:0,serial:db.nextSerial++};
            db.posts.unshift(p);
          }
          if(input.action==='draft'&&p.status==='published')p.draft=record;
          else {Object.assign(p,record);p.status=input.action==='publish'?'published':'draft';delete p.draft;}
          p.updatedAt=new Date().toISOString();p.version++;
          return clone(p);
        });
        return send(200,{post:outcome});
      }
      if(url.pathname==='/api/config'&&req.method==='PUT'){
        mutate();const input=await body(20000);
        await transaction(()=>{
          db.config={...db.config,description:text(input.description,300),hero:safeURL(input.hero)?input.hero:db.config.hero,
            speed:Math.max(40,Math.min(240,Number(input.speed)||120)),neon:Math.max(0,Math.min(100,Number(input.neon)||0)),
            motion:input.motion!==false,
            social:/^https:\/\//.test(input.social||'')?text(input.social,500):'',
            letterboxd:/^https:\/\/(?:www\.)?letterboxd\.com\//.test(input.letterboxd||'')?text(input.letterboxd,500):'',
            about:text(input.about,20000)};
        });
        return send(200,{config:db.config});
      }
      if(url.pathname==='/api/assets'&&req.method==='PUT'){
        mutate();const input=await body(50000);
        if(!Array.isArray(input.assets))fail(400,'Expected a poster collection.');
        await transaction(()=>{
          if(input.assets.length!==db.assets.length||new Set(input.assets.map(a=>a.id)).size!==db.assets.length)fail(400,'Refresh your poster collection before saving.');
          db.assets=input.assets.map(a=>{
            const old=db.assets.find(x=>x.id===a.id);if(!old)fail(400,'Unknown poster.');
            return {...old,title:text(a.title,120)||old.title,enabled:!!a.enabled,collection:text(a.collection,80)};
          });
        });
        return send(200,{assets:db.assets});
      }
      if(url.pathname==='/api/upload'&&req.method==='POST'){
        mutate();const input=await body(3_000_000);
        const matched=String(input.data||'').match(/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
        if(!matched)fail(400,'Choose a JPEG, PNG or WebP image.');
        const bytes=Buffer.from(matched[2],'base64');
        if(bytes.length>2_000_000)fail(413,'Use an image under 2 MB.');
        const valid=matched[1]==='webp'?bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP':matched[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
        if(!valid)fail(400,'The file is not a valid supported image.');
        const id=randomBytes(10).toString('hex'),name=id+'.'+matched[1];
        const asset={id,src:'/uploads/'+name,title:text(input.title,120)||'New poster',collection:'Uploads',enabled:input.kind!=='hero'};
        await transaction(()=>{store.putUpload(name,bytes);db.assets.push(asset);});
        return send(200,{asset});
      }
      if(url.pathname==='/api/suggestions'&&req.method==='POST'){
        if(req.headers.origin!==origin)fail(403,'Invalid origin.');
        rate('suggest:'+ipKey,5,60*1000);
        const input=await body(10000);
        if(input.website)return send(200,{ok:true});
        const message=text(input.message,2000).trim();
        if(message.length<3)fail(400,'Please write a little more.');
        await transaction(()=>{db.suggestions.unshift({id:nonce().slice(0,16),message,reviewed:false,date:new Date().toISOString(),preview});});
        return send(200,{ok:true,preview});
      }
      if(url.pathname==='/api/suggestions'&&req.method==='PATCH'){
        mutate();const input=await body(2048);
        await transaction(()=>{const item=db.suggestions.find(s=>s.id===input.id);if(!item)fail(404,'Suggestion not found.');item.reviewed=!!input.reviewed;});
        return send(200,{ok:true});
      }
    fail(404,'Endpoint not found.');
  } catch(error) {
    if(!error.status)console.error('Emmiti API failure:',error.name);
    return send(error.status||500,{error:error.status?error.message:'Something went wrong. Please try again.'});
  }
}
