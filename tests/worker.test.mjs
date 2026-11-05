import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile,readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { scryptSync } from 'node:crypto';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';

const origin='https://emmiti.test',password='test-only-worker-password';
const salt='test-worker-salt';
const passwordHash=salt+':'+scryptSync(password,salt,64).toString('hex');
let mf,dir,cookie,csrf,post,suggestion,upload;
function runtime(overrides={}) {
  const options=convertV4MiniflareOptions({
    name:'emmiti-test',modules:true,scriptPath:new URL('../dist-worker/index.js',import.meta.url).pathname,
    compatibilityDate:'2026-11-05',compatibilityFlags:['nodejs_compat'],
    durableObjects:{SITE:{className:'EmmitiStore',useSQLite:true}},
    bindings:{APP_ORIGIN:origin,ADMIN_PASSWORD_HASH:passwordHash,COUNT_VIEWS:'true',...overrides},
    serviceBindings:{ASSETS:()=>new Response('Not found',{status:404})}
  });
  return new Miniflare({...options,resourcePersistencePath:dir});
}
async function call(url,method='GET',body,headers={}) {
  return mf.dispatchFetch(origin+url,{method,headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.10',...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
before(async()=>{dir=await mkdtemp(path.join(os.tmpdir(),'emmiti-worker-'));mf=runtime();await mf.ready;});
after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});

test('Worker seeds original writing, and public assets exclude all private sources',async()=>{
  const data=await (await call('/api/public')).json();
  assert.equal(data.preview,false);
  const original=JSON.parse(await readFile(new URL('../posts.json',import.meta.url)));
  assert.equal(data.posts.length,original.length);
  for(const p of original)for(const key of ['id','title','content','date','excerpt','lens','tags'])assert.deepEqual(data.posts.find(x=>x.id===p.id)[key],p[key]);
  const files=await readdir(new URL('../dist-public',import.meta.url));
  for(const name of ['seed.json','posts.json','worker','server','.local','.dev.vars','wrangler.jsonc','package.json'])assert.ok(!files.includes(name),name);
  const headers=await readFile(new URL('../dist-public/_headers',import.meta.url),'utf8');
  assert.match(headers,/frame-ancestors 'none'/);
});
test('Cloudflare login enforces password, origin and secure cookies',async()=>{
  assert.equal((await call('/api/admin')).status,401);
  assert.equal((await call('/api/session','POST',{password},{Origin:'https://attacker.invalid'})).status,403);
  assert.equal((await call('/api/session','POST',{password:'wrong'})).status,401);
  const response=await call('/api/session','POST',{password});
  assert.equal(response.status,200,await response.clone().text());
  const set=response.headers.get('set-cookie');
  for(const flag of ['HttpOnly','Secure','SameSite=Strict'])assert.ok(set.includes(flag));
  cookie=set.split(';')[0];csrf=(await response.json()).csrf;
  assert.equal((await call('/api/posts','POST',{}, {'X-CSRF-Token':'wrong'})).status,403);
  post=(await (await call('/api/admin')).json()).posts[0];
});
test('Cloudflare saves private drafts and rejects simultaneous stale edits',async()=>{
  const draft={...post,title:'Private version',content:'చిత్రం 🎬 '.repeat(9000)};
  const body={id:post.id,version:post.version,action:'draft',post:draft};
  const results=await Promise.all([call('/api/posts','POST',body),call('/api/posts','POST',body)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const saved=(await results.find(r=>r.status===200).json()).post;
  assert.equal(saved.draft.content,draft.content);
  const pub=(await (await call('/api/public')).json()).posts.find(p=>p.id===post.id);
  assert.equal(pub.content,post.content);assert.equal(pub.draft,undefined);
  post=saved;
});
test('Cloudflare persists views without counting duplicate visits',async()=>{
  const previous=(await (await call('/api/admin')).json()).metrics[post.id]||0;
  assert.equal((await (await call('/api/view','POST',{id:post.id})).json()).counted,true);
  assert.equal((await (await call('/api/view','POST',{id:post.id})).json()).counted,false);
  assert.equal((await (await call('/api/admin')).json()).metrics[post.id],previous+1);
});
test('Cloudflare validates suggestions and stores private inbox entries',async()=>{
  assert.equal((await call('/api/suggestions','POST',{message:'a'})).status,400);
  assert.equal((await call('/api/suggestions','POST',{message:'A private reader suggestion'})).status,200);
  suggestion=(await (await call('/api/admin')).json()).suggestions[0];
  assert.equal(suggestion.message,'A private reader suggestion');
  assert.equal((await call('/api/suggestions','PATCH',{id:suggestion.id,reviewed:true})).status,200);
  assert.equal((await (await call('/api/public')).json()).suggestions,undefined);
});
test('Cloudflare uploads use durable binary storage and validate image signatures',async()=>{
  assert.equal((await call('/api/upload','POST',{data:'data:image/png;base64,aGVsbG8='})).status,400);
  const bytes=await readFile(new URL('../assets/hero-800.webp',import.meta.url));
  const response=await call('/api/upload','POST',{data:'data:image/webp;base64,'+bytes.toString('base64'),title:'Test upload'});
  assert.equal(response.status,200,await response.clone().text());upload=(await response.json()).asset;
  assert.match(upload.src,/^\/uploads\/[a-f0-9]{20}\.webp$/);
  const loaded=await call(upload.src);assert.equal(loaded.headers.get('content-type'),'image/webp');
  assert.deepEqual(Buffer.from(await loaded.arrayBuffer()),bytes);
  assert.equal((await call(upload.src,'HEAD')).status,200);
});
test('Cloudflare survives restart with drafts, uploads, sessions and view deduplication intact',async()=>{
  await mf.dispose();mf=runtime();await mf.ready;
  const admin=await call('/api/admin');assert.equal(admin.status,200);
  const data=await admin.json();
  assert.deepEqual(data.posts.find(p=>p.id===post.id),post);
  assert.equal(data.suggestions.find(s=>s.id===suggestion.id).reviewed,true);
  assert.equal((await call(upload.src)).status,200);
  assert.equal((await (await call('/api/view','POST',{id:post.id})).json()).counted,false);
  const published=await call('/api/posts','POST',{id:post.id,version:post.version,action:'publish',post:post.draft});
  assert.equal(published.status,200);
  assert.equal((await (await call('/api/public')).json()).posts.find(p=>p.id===post.id).content,post.draft.content);
});
test('Cloudflare applies persisted login limits and logout invalidates the session',async()=>{
  for(let i=0;i<10;i++)assert.equal((await call('/api/session','POST',{password:'wrong'},{'CF-Connecting-IP':'192.0.2.20'})).status,401);
  await mf.dispose();mf=runtime();await mf.ready;
  assert.equal((await call('/api/session','POST',{password},{'CF-Connecting-IP':'192.0.2.20'})).status,429);
  const out=await call('/api/logout','POST',{});assert.equal(out.status,200);assert.match(out.headers.get('set-cookie'),/Secure/);
  assert.equal((await call('/api/admin')).status,401);
});
test('Cloudflare fails closed without a production password and staging visits do not count',async()=>{
  await mf.dispose();mf=runtime({ADMIN_PASSWORD_HASH:'',COUNT_VIEWS:'false'});await mf.ready;
  assert.equal((await call('/api/session','POST',{password},{'CF-Connecting-IP':'192.0.2.30'})).status,503);
  assert.equal((await (await call('/api/view','POST',{id:post.id},{'CF-Connecting-IP':'192.0.2.31'})).json()).counted,false);
});
