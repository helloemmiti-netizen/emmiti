import './build-cloudflare.mjs';
import {cp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
await cp(path.join(root,'public-journal.json'),path.join(root,'dist-public','public-journal.json'));
