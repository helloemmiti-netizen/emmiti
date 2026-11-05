import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';

// JSON is chunked below SQLite's per-row limit. Individual records are compared
// before writes, so one view count does not rewrite all articles and posters.
const CHUNK = 64_000;
const collections = ['posts','assets','suggestions'];
export class SiteStorage {
  constructor(storage, seed) {
    this.storage = storage;
    this.sql = storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT, part INTEGER, value TEXT NOT NULL, PRIMARY KEY(key,part))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS expiry (bucket TEXT, key TEXT, value TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(bucket,key))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS expiry_time ON expiry(expires)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS uploads (name TEXT, part INTEGER, bytes BLOB NOT NULL, PRIMARY KEY(name,part))');
    if (!this.sql.exec("SELECT 1 FROM records WHERE key='meta' LIMIT 1").toArray().length) {
      this.atomic(()=>this.save({...structuredClone(seed),suggestions:[],createdAt:new Date().toISOString()}));
    }
  }
  atomic(fn) { return this.storage.transactionSync(fn); }
  strings() {
    const result=new Map();
    for (const row of this.sql.exec('SELECT key,value FROM records ORDER BY key,part')) result.set(row.key,(result.get(row.key)||'')+row.value);
    return result;
  }
  load() {
    const records=this.strings();
    const {order,...db}=JSON.parse(records.get('meta'));
    for(const collection of collections) db[collection]=(order[collection]||[]).map(id=>JSON.parse(records.get(collection+':'+id)));
    return db;
  }
  save(db) {
    const previous=this.strings(), next=new Map(),order={};
    const meta={...db};
    for(const collection of collections) {
      order[collection]=db[collection].map(item=>item.id);
      for(const item of db[collection]) next.set(collection+':'+item.id,JSON.stringify(item));
      delete meta[collection];
    }
    next.set('meta',JSON.stringify({...meta,order}));
    for(const [key,value] of next) {
      if(previous.get(key)===value)continue;
      this.sql.exec('DELETE FROM records WHERE key=?',key);
      for(let offset=0,part=0;offset<value.length;part++) {
        let end=Math.min(offset+CHUNK,value.length);
        // Do not split an emoji/surrogate pair across UTF-8 SQLite strings.
        const last=value.charCodeAt(end-1);
        if(end<value.length&&last>=0xD800&&last<=0xDBFF)end--;
        this.sql.exec('INSERT INTO records VALUES (?,?,?)',key,part,value.slice(offset,end));
        offset=end;
      }
    }
    for(const key of previous.keys())if(!next.has(key))this.sql.exec('DELETE FROM records WHERE key=?',key);
  }
  expiringMap(bucket) {
    this.sql.exec('DELETE FROM expiry WHERE expires<=?',Date.now());
    const hash=key=>createHash('sha256').update(String(key)).digest('hex');
    return {
      get:key=>{
        if(!key)return undefined;
        const row=this.sql.exec('SELECT value FROM expiry WHERE bucket=? AND key=? AND expires>?',bucket,hash(key),Date.now()).toArray()[0];
        return row?JSON.parse(row.value):undefined;
      },
      set:(key,value)=>this.sql.exec('INSERT OR REPLACE INTO expiry VALUES (?,?,?,?)',bucket,hash(key),JSON.stringify(value),value.expires),
      delete:key=>this.sql.exec('DELETE FROM expiry WHERE bucket=? AND key=?',bucket,hash(key))
    };
  }
  putUpload(name,bytes) {
    for(let offset=0,part=0;offset<bytes.length;offset+=512_000,part++) this.sql.exec('INSERT INTO uploads VALUES (?,?,?)',name,part,bytes.subarray(offset,offset+512_000));
  }
  getUpload(name) {
    const rows=this.sql.exec('SELECT bytes FROM uploads WHERE name=? ORDER BY part',name).toArray();
    return rows.length?Buffer.concat(rows.map(row=>Buffer.from(row.bytes))):null;
  }
}
