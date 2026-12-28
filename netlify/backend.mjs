import { createHash } from 'node:crypto';
import { handleAPI } from '../worker/api.mjs';
import { SECURITY_HEADERS } from '../worker/security.mjs';

const KEY='journal-v1';
const hash=key=>createHash('sha256').update(String(key)).digest('hex');
const copy=structuredClone;
const failure=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{...SECURITY_HEADERS,'Content-Type':'application/json','Cache-Control':'no-store'}});
class RequestStorage {
  constructor(state){this.state=state;this.pendingUploads=new Map();}
  load(){return copy(this.state.db);}
  save(db){this.state.db=copy(db);}
  atomic(fn){const old=copy(this.state),uploads=new Map(this.pendingUploads);try{return fn();}catch(error){this.state=old;this.pendingUploads=uploads;throw error;}}
  expiringMap(bucket){
    const map=this.state[bucket]??={};
    for(const [key,value] of Object.entries(map))if(value.expires<=Date.now())delete map[key];
    return {get:key=>key?map[hash(key)]:undefined,set:(key,value)=>{map[hash(key)]=value;},delete:key=>{delete map[hash(key)];}};
  }
  putUpload(name,bytes){this.pendingUploads.set(name,Uint8Array.from(bytes));}
}
const initial=seed=>({db:{...copy(seed),suggestions:[],createdAt:new Date().toISOString()},sessions:{},limits:{}});
export function createBackend({store,uploads,seed,environment}){
  return async function handle(request,ip='unknown'){
    const url=new URL(request.url);
    if(url.origin!==environment.APP_ORIGIN)return failure(403,'Invalid site origin.');
    try{
      if(url.pathname.startsWith('/uploads/')){
        const match=url.pathname.match(/^\/uploads\/([a-f0-9]{20}\.(webp|jpeg|png))$/);
        if(!match||!['GET','HEAD'].includes(request.method))return failure(404,'Not found.');
        const current=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
        if(!current?.data?.db?.assets?.some(a=>a.src==='/uploads/'+match[1]))return failure(404,'Not found.');
        const image=await uploads.get(match[1],{type:'arrayBuffer',consistency:'strong'});
        if(!image)return failure(404,'Not found.');
        return new Response(request.method==='HEAD'?null:image,{headers:{...SECURITY_HEADERS,'Content-Type':'image/'+match[2],'Content-Length':String(image.byteLength),'Cache-Control':'public, max-age=31536000, immutable'}});
      }
      // Bound buffered request bodies before retrying conditional writes.
      let body;
      if(request.body){const reader=request.body.getReader();let size=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>3_000_000){await reader.cancel();return failure(413,'Request too large.');}chunks.push(value);}body=Buffer.concat(chunks);}
      const headers=new Headers(request.headers);headers.set('CF-Connecting-IP',ip);
      for(let attempt=0;attempt<5;attempt++){
        const entry=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
        const state=entry?.data??initial(seed);
        const before=JSON.stringify(state);
        const storage=new RequestStorage(copy(state));
        const response=await handleAPI(new Request(request.url,{method:request.method,headers,...(body?{body}: {})}),environment,storage);
        if(entry&&JSON.stringify(storage.state)===before&&storage.pendingUploads.size===0)return response;
        // Uploads are staged under random names before the state references them.
        // Uncommitted images are not publicly served.
        for(const [name,bytes] of storage.pendingUploads){await uploads.set(name,bytes.buffer,{onlyIfNew:true});}
        const result=await store.setJSON(KEY,storage.state,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
        if(result.modified)return response;
      }
      return failure(409,'The journal changed while saving. Please retry.');
    }catch(err){console.error('Persistent studio failure',err.name);return failure(503,'The studio storage is temporarily unavailable.');}
  };
}
