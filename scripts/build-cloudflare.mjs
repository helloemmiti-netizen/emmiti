import { writeFile,mkdir,rm,cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SECURITY_HEADERS } from '../worker/security.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.join(root,'dist-public');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
// Explicit allowlist: never publish seed, private data, server code or secrets.
for(const name of ['index.html','studio.html','404.html','app.js','studio.js','shared.js','style.css','studio.css','assets','photos','thumbs']) {
  await cp(path.join(root,name),path.join(out,name),{recursive:true});
}
await writeFile(path.join(out,'_headers'),'/*\n'+Object.entries(SECURITY_HEADERS).map(([k,v])=>`  ${k}: ${v}`).join('\n')+'\n/assets/*\n  Cache-Control: public, max-age=86400\n/*.js\n  Cache-Control: public, max-age=0, must-revalidate\n/*.css\n  Cache-Control: public, max-age=0, must-revalidate\n');
console.log('Public assets prepared; backend and private data excluded.');
