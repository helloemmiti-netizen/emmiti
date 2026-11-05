import http from 'node:http';
import { readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
const clone = x => structuredClone(x);
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const publicPost = p => Object.fromEntries(Object.entries(p).filter(([k]) => !['draft','version','updatedAt'].includes(k)));
const safeURL = u => typeof u === 'string' && (u.startsWith('https://') || /^\/?(assets|photos|thumbs|uploads)\//.test(u)) && !u.includes('..');
const text = (v, max = 1000) => typeof v === 'string' ? v.slice(0,max) : '';
const nonce = () => randomBytes(32).toString('hex');

export async function createApp({preview=false, dataFile=path.join(ROOT,'.local','data.json'), root=ROOT, passwordHash=process.env.ADMIN_PASSWORD_HASH, appOrigin=process.env.APP_ORIGIN, metricsURL='https://emmiti-counter.helloemmiti.workers.dev/all'} = {}) {
  if (!preview && !passwordHash) throw new Error('Set ADMIN_PASSWORD_HASH before starting in production mode. See README.md.');
  if (!preview && !/^https:\/\/[^/]+$/.test(appOrigin||'')) throw new Error('Set APP_ORIGIN to the HTTPS production origin, without a trailing slash.');
  let db;
  try { db=JSON.parse(await readFile(dataFile,'utf8')); }
  catch(e) {
    if (e.code !== 'ENOENT') throw e;
    const seed=JSON.parse(await readFile(path.join(root,'seed.json'),'utf8'));
    db={...seed,suggestions:[],createdAt:new Date().toISOString()};
  }
  const sessions=new Map(), limits=new Map();
  let writeQueue=Promise.resolve(), mutationQueue=Promise.resolve();
  const persist=() => {
    const serialized=JSON.stringify(db,null,2);
    writeQueue=writeQueue.catch(()=>{}).then(async()=>{
      await mkdir(path.dirname(dataFile),{recursive:true,mode:0o700});
      await writeFile(dataFile+'.tmp',serialized,{mode:0o600});
      await rename(dataFile+'.tmp',dataFile);
    });
    return writeQueue;
  };
  const transaction=fn => {
    const next=mutationQueue.catch(()=>{}).then(async()=>{
      const backup=clone(db);
      try { const result=await fn(); await persist(); return result; }
      catch(e) {db=backup;throw e;}
    });
    mutationQueue=next;return next;
  };
  const rate=(key,max,ms)=>{
    const now=Date.now(), old=limits.get(key);
    const entry=old&&old.expires>now?old:{count:0,expires:now+ms};
    if (++entry.count>max) fail(429,'Too many attempts. Please try again later.');
    limits.set(key,entry);
    if(limits.size>2000) for(const [k,v] of limits) if(v.expires<now) limits.delete(k);
  };
  const server=http.createServer(async(req,res)=>{
    const origin=preview?`http://${req.headers.host}`:appOrigin;
    const url=new URL(req.url,origin);
    const headers={
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
      'X-Frame-Options':'DENY',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    };
    const send=(status,data,extra={})=>{res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra});res.end(JSON.stringify(data));};
    const cookie=req.headers.cookie?.match(/(?:^|;\s*)emmiti_session=([a-f0-9]+)/)?.[1];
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
      if(!req.headers['content-type']?.startsWith('application/json')) fail(415,'Send JSON data.');
      let value='',size=0;
      for await(const chunk of req){size+=chunk.length;if(size>max)fail(413,'This upload is too large.');value+=chunk;}
      try{return JSON.parse(value);}catch{fail(400,'Invalid JSON.');}
    };
    try {
      if(preview&&!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(req.headers.host||''))fail(403,'Use the local preview address.');
      if(url.pathname==='/api/public'&&req.method==='GET') {
        return send(200,{posts:db.posts.filter(p=>p.status==='published').map(publicPost),config:db.config,assets:db.assets,preview});
      }
      if(url.pathname==='/api/session'&&req.method==='GET') return send(200,{authenticated:logged,csrf:logged?session.csrf:null,preview});
      if(url.pathname==='/api/session'&&req.method==='POST') {
        if(req.headers.origin!==origin)fail(403,'This request must come from this site.');
        rate('login:'+req.socket.remoteAddress,10,15*60*1000);
        const input=await body(4096);
        if(!preview) {
          const [salt,expected]=passwordHash.split(':');
          if(!salt||!/^[a-f0-9]{128}$/.test(expected||''))fail(503,'Authentication is not configured.');
          const actual=scryptSync(text(input.password,512),salt,64);
          if(!timingSafeEqual(actual,Buffer.from(expected,'hex')))fail(401,'Incorrect password.');
        } else if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
          fail(403,'Preview sign-in is only available on this computer.');
        }
        const key=nonce(),csrf=nonce();
        sessions.set(key,{csrf,expires:Date.now()+8*60*60*1000});
        return send(200,{authenticated:true,csrf,preview},{'Set-Cookie':`emmiti_session=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${preview?'':'; Secure'}`});
      }
      if(url.pathname==='/api/logout'&&req.method==='POST'){
        mutate();sessions.delete(cookie);return send(200,{ok:true},{'Set-Cookie':'emmiti_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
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
        if(preview)return send(200,{counted:false,reason:'Preview visits do not affect metrics.'});
        const key='view:'+createHash('sha256').update(req.socket.remoteAddress+String(id)).digest('hex');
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
        const uploadDir=path.join(path.dirname(dataFile),'uploads');
        await mkdir(uploadDir,{recursive:true,mode:0o700});
        await writeFile(path.join(uploadDir,name),bytes);
        const asset={id,src:'/uploads/'+name,title:text(input.title,120)||'New poster',collection:'Uploads',enabled:input.kind!=='hero'};
        await transaction(()=>{db.assets.push(asset);});
        return send(200,{asset});
      }
      if(url.pathname==='/api/suggestions'&&req.method==='POST'){
        if(req.headers.origin!==origin)fail(403,'Invalid origin.');
        rate('suggest:'+req.socket.remoteAddress,5,60*1000);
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
      if(url.pathname.startsWith('/api/'))fail(404,'Endpoint not found.');
      if(!['GET','HEAD'].includes(req.method))fail(405,'Method not allowed.');
      let relative=decodeURIComponent(url.pathname).replace(/^\/+/,'');
      if(relative===''||relative==='studio'||relative==='studio/')relative=relative.startsWith('studio')?'studio.html':'index.html';
      if(relative.split('/').some(x=>x.startsWith('.')||x==='..'))fail(404,'Not found.');
      const allowed=['index.html','studio.html','404.html','app.js','studio.js','shared.js','style.css','studio.css'];
      if(!allowed.includes(relative)&&!['assets/','photos/','thumbs/','uploads/'].some(p=>relative.startsWith(p)))fail(404,'Not found.');
      const filepath=relative.startsWith('uploads/')?path.join(path.dirname(dataFile),relative):path.join(root,relative);
      const ext=path.extname(relative).toLowerCase();
      if(!MIME[ext])fail(404,'Not found.');
      const info=await stat(filepath);
      if(!info.isFile())fail(404,'Not found.');
      const etag=`"${info.size}-${Math.floor(info.mtimeMs)}"`;
      if(req.headers['if-none-match']===etag){res.writeHead(304,headers);return res.end();}
      res.writeHead(200,{...headers,'Content-Type':MIME[ext],ETag:etag,'Cache-Control':ext==='.html'?'no-cache':(['.js','.css'].includes(ext)?'public, max-age=0, must-revalidate':'public, max-age=86400'),'Content-Length':info.size});
      res.end(req.method==='HEAD'?undefined:await readFile(filepath));
    } catch(error){
      if(res.headersSent){res.end();return;}
      send(error.status||(error.code==='ENOENT'?404:500),{error:error.status?error.message:error.code==='ENOENT'?'Not found.':'Something went wrong. Please try again.'});
      if(!error.status&&error.code!=='ENOENT')console.error(error.message);
    }
  });
  await persist();
  return server;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const preview=process.argv.includes('--preview');
  const server=await createApp({preview,dataFile:process.env.EMMITI_DATA_FILE||undefined});
  const port=Number(process.env.PORT)||4317;
  server.listen(port,preview?'127.0.0.1':(process.env.BIND_HOST||'127.0.0.1'),()=>console.log(`Emmiti ${preview?'local preview':'server'}: http://127.0.0.1:${port}\nStudio: http://127.0.0.1:${port}/studio${preview?'\nLocal changes only. Live publishing is disabled.':''}`));
}
