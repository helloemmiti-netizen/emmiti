import { getStore } from '@netlify/blobs';
import seed from '../../seed.json' with { type: 'json' };
import { createBackend } from '../backend.mjs';

export const config={path:['/api/*','/uploads/*']};
export default async (request,context)=>{
  const environment={
    APP_ORIGIN: process.env.APP_ORIGIN||context.site.url,
    ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
    COUNT_VIEWS: process.env.COUNT_VIEWS||'false'
  };
  const handler=createBackend({
    store:getStore({name:'emmiti-journal-v1',consistency:'strong'}),
    uploads:getStore({name:'emmiti-uploads-v1',consistency:'strong'}),
    seed,environment
  });
  return handler(request,context.ip);
};
