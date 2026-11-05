import { DurableObject } from 'cloudflare:workers';
import seed from '../seed.json';
import { SiteStorage } from './storage.mjs';
import { handleAPI } from './api.mjs';
import { SECURITY_HEADERS } from './security.mjs';

export class EmmitiStore extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.store=new SiteStorage(ctx.storage,seed);
  }
  async fetch(request) {
    const url=new URL(request.url);
    if(url.pathname.startsWith('/uploads/')) {
      const match=url.pathname.match(/^\/uploads\/([a-f0-9]{20}\.(webp|jpeg|png))$/);
      if(!match||!['GET','HEAD'].includes(request.method))return new Response('Not found',{status:404});
      const bytes=this.store.getUpload(match[1]);
      if(!bytes)return new Response('Not found',{status:404});
      const headers={...SECURITY_HEADERS,'Content-Type':'image/'+match[2],'Cache-Control':'public, max-age=31536000, immutable','Content-Length':String(bytes.length)};
      return new Response(request.method==='HEAD'?null:bytes,{headers});
    }
    return handleAPI(request,this.env,this.store);
  }
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/uploads/')) {
      return env.SITE.get(env.SITE.idFromName('emmiti-production')).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};
