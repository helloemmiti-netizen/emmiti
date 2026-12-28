import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import seed from '../seed.json' with {type:'json'};
import {createBackend} from '../netlify/backend.mjs';
class FakeBlob{
  constructor(){this.map=new Map();this.etag=0;}
  async getWithMetadata(key){const e=this.map.get(key);return e?structuredClone(e):null;}
  async setJSON(key,data,options){const e=this.map.get(key);
    if(options.onlyIfNew&&e||options.onlyIfMatch&&e?.etag!==options.onlyIfMatch)return {modified:false};
    this.map.set(key,{data:structuredClone(data),etag:String(++this.etag)});return {modified:true};}
  async set(key,data){this.map.set(key,{data});return {modified:true};}
  async get(key){return this.map.get(key)?.data??null;}
}
const origin='https://emmiti.example';
const store=new FakeBlob(),uploads=new FakeBlob();
const password='test-password-do-not-use';
const environment={APP_ORIGIN:origin,ADMIN_PASSWORD_HASH:'test-salt:'+scryptSync(password,'test-salt',64).toString('hex'),COUNT_VIEWS:'true'};
const make=()=>createBackend({store,uploads,seed,environment});
const call=(api,path,method='GET',data,headers={})=>api(new Request(origin+path,{method,headers:{origin,...(data?{'content-type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})}),'test');
test('public data, authentication, and concurrent suggestions survive recreated handlers',async()=>{
  let api=make(),r=await call(api,'/api/public');assert.equal(r.status,200);assert.equal((await r.json()).posts.length,6);
  r=await call(api,'/api/admin');assert.equal(r.status,401);
  r=await call(api,'/api/session','POST',{password});assert.equal(r.status,200);
  const session=await r.json(),cookie=r.headers.get('set-cookie').split(';')[0];
  assert.ok(session.csrf);assert.ok(cookie.startsWith('emmiti_session='));
  api=make();r=await call(api,'/api/admin','GET',undefined,{cookie});assert.equal(r.status,200);
  const replies=await Promise.all([call(make(),'/api/suggestions','POST',{message:'First test suggestion'}),call(make(),'/api/suggestions','POST',{message:'Second test suggestion'})]);
  assert.ok(replies.every(x=>x.status===200));
  r=await call(make(),'/api/admin','GET',undefined,{cookie});assert.equal((await r.json()).suggestions.length,2);
  r=await call(make(),'/api/config','PUT',{description:'Unauthorized change'},{cookie});assert.equal(r.status,403);
  r=await call(make(),'/api/session','POST',{password},{origin:'https://untrusted.example'});assert.equal(r.status,403);
  r=await call(make(),'/api/logout','POST',{}, {cookie,'x-csrf-token':session.csrf});assert.equal(r.status,200);
  r=await call(make(),'/api/admin','GET',undefined,{cookie});assert.equal(r.status,401);
});
