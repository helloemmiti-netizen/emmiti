export const $=(s,root=document)=>root.querySelector(s);
export const $$=(s,root=document)=>[...root.querySelectorAll(s)];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const date=s=>{const d=new Date(s+'T12:00:00');return isNaN(d)?'Undated':d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});};
export const readTime=p=>Math.max(1,Math.ceil((p.content||'').trim().split(/\s+/).length/200));
export const number=v=>Number(v||0).toLocaleString('en-IN');
export const imageURL=u=>typeof u==='string'&&!u.includes('..')&&(/^(?:\/)?(?:assets|photos|thumbs|uploads)\//.test(u)||/^https:\/\//.test(u))?u:'assets/icon.svg';
export const safeLink=u=>/^https?:\/\//.test(u||'')?u:'#';
export const icon=(name,size=20)=>{
 const paths={search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',moon:'<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',back:'<path d="M21 12H4m6-6-6 6 6 6"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="m8 4 12 8-12 8Z"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',edit:'<path d="m14 5 5 5M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15Z"/>',plus:'<path d="M12 4v16M4 12h16"/>',post:'<path d="M14 3H5v18h14V8Zm0 0v5h5M8 12h8m-8 4h6"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 3 4-6 5 7"/>',settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',chat:'<path d="M21 11a8 8 0 0 1-8 8H6l-4 3V11a9 9 0 0 1 19 0Z"/>',link:'<path d="m10 7 3-3a5 5 0 0 1 7 7l-3 3M7 10l-3 3a5 5 0 0 0 7 7l3-3M8 16l8-8"/>',share:'<path d="M12 16V2m-5 5 5-5 5 5M5 12H3v10h18V12h-2"/>',logout:'<path d="M9 3H3v18h6m6-14 5 5-5 5M8 12h12"/>',copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/>',check:'<path d="m5 12 4 4L20 5"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M3 16v5h18v-5"/>',down:'<path d="m6 9 6 6 6-6"/>',up:'<path d="m6 15 6-6 6 6"/>'};
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.post}</svg>`;
};
export function toast(message){const el=$('#toast');if(!el)return;el.textContent=message;el.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('visible'),4200);}
export async function api(url,options={}){const r=await fetch(url,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});let data;try{data=await r.json();}catch{throw new Error('The server did not respond. Check your connection and retry.');}if(!r.ok)throw Object.assign(new Error(data.error||'Request failed.'),{status:r.status});return data;}
export function ticket(p,{mini=false,preview=false}={}){
 const title=p.cardTitle||p.title,src=imageURL(p.image);
 return `<a class="ticket ${mini?'ticket-mini':''}" href="${preview?'#':'#post-'+encodeURIComponent(p.id)}" ${preview?'data-preview-ticket':''} aria-label="Read ${esc(p.title)}"><span class="ticket-punch" aria-hidden="true"></span><div class="ticket-poster"><img src="${esc(src)}" alt="${esc(p.film||'Film')} poster" width="57" height="78" loading="lazy" style="object-position:50% ${Number.isFinite(Number(p.posterPosition))?Number(p.posterPosition):50}%"><span class="print-grain" aria-hidden="true"></span></div><div class="ticket-copy"><span class="ticket-lens">${esc(p.lens||'Life')}</span><h3>${esc(title)}</h3><span class="ticket-meta">${date(p.date)} <span>·</span> ${readTime(p)} min</span></div><span class="ticket-stub"><span class="ticket-number">${String(p.serial||0).padStart(6,'0')}</span><span class="admit">ADMIT ONE</span>${icon('arrow',14)}</span></a>`;
}
function inline(s){return esc(s).replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/?(?:assets|uploads|photos)\/[^\s)]+)\)/g,(_,a,u)=>`<img src="${imageURL(u)}" alt="${a}" loading="lazy">`).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>');}
export function contentHTML(p){
 let value=p.content||'';
 if(value.startsWith(p.title+'\n'))value=value.slice(p.title.length).trimStart();
 if(p.format!=='markdown')return value.split(/\n\s*\n/).map(x=>`<p>${esc(x).replace(/\n/g,'<br>')}</p>`).join('');
 return value.split(/\n\s*\n/).map(block=>{
  if(/^#{1,3} /.test(block)){const level=Math.min(4,block.match(/^#+/)[0].length+1);return `<h${level}>${inline(block.replace(/^#+ /,''))}</h${level}>`;}
  if(/^> /.test(block))return `<blockquote>${inline(block.replace(/^> /gm,''))}</blockquote>`;
  if(/^[-*] /.test(block))return '<ul>'+block.split('\n').map(x=>'<li>'+inline(x.replace(/^[-*] /,''))+'</li>').join('')+'</ul>';
  return '<p>'+inline(block).replace(/\n/g,'<br>')+'</p>';
 }).join('');
}
export const brand=(studio=false)=>`<a class="brand" href="${studio?'/studio':'#home'}"><span class="brand-mark">E</span><span><strong>Emmiti ?</strong><small>${studio?'STUDIO':'Cinema, life & everything in between.'}</small></span></a>`;
