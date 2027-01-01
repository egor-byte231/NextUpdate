const unsafe=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror|gun|rifle|ammunition/i;
const agent="NextUpdateStudio/1.1 (https://nextupdate-studio.pages.dev)";
const plain=(v,n=250)=>String(v||"").replace(/<[^>]*>/g," ").replace(/&(?:amp|nbsp|quot|lt|gt|#\d+);/g," ").replace(/\s+/g," ").trim().slice(0,n);
function httpsURL(v){try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port?u:null}catch{return null}}
function validURL(v,host){const u=httpsURL(v);return u?.hostname===host?u.href:null}
function fileURL(v){const u=httpsURL(v);if(!u)return null;const h=u.hostname,p=u.pathname;
 if(h==="upload.wikimedia.org"&&p.startsWith("/wikipedia/commons/"))return u.href;
 if((h==="live.staticflickr.com"||/^farm\d+\.staticflickr\.com$/.test(h))&&/\.(jpe?g|png)$/i.test(p))return u.href;
 if(h==="ids.si.edu"&&p==="/ids/deliveryService")return u.href;
 if(h==="images.pexels.com"&&p.startsWith("/photos/"))return u.href;
 if(h==="videos.pexels.com"&&p.endsWith(".mp4"))return u.href;
 if(h==="cdn.pixabay.com"&&(/^\/video\/.*\.mp4$/i.test(p)||/^\/photo\/.*\.(jpe?g|png|webp)$/i.test(p)))return u.href;
 if(h==="storage.coverr.co"&&/^\/videos\/[\w-]+(?:\/(?:preview|download))?$/.test(p))return u.href;
 if(h==="archive.org"&&/^\/download\/[\w.-]+\/.+\.(mp4|webm)$/i.test(p))return u.href;
 if(/^ia\d+\.(?:us\.)?archive\.org$/.test(h)&&/^\/\d+\/items\/[\w.-]+\/.+\.(mp4|webm)$/i.test(p))return u.href;
 if(["tile.loc.gov","stream-media.loc.gov","media.europeana.eu"].includes(h)&&/\.(mp4|webm)$/i.test(p))return u.href;
 return null;
}
function safeLicense(name,url,author){
 const u=validURL(String(url||"").replace(/^http:\/\/creativecommons\.org\//,"https://creativecommons.org/"),"creativecommons.org");if(!u)return null;const p=new URL(u).pathname;
 if(/^\/publicdomain\/(zero|mark)\/1\.0\/?$/.test(p))return {license:/zero/.test(p)?"CC0 1.0":"Public Domain",licenseURL:u};
 if(/^\/licenses\/by\/(1\.0|2\.0|2\.5|3\.0|4\.0)\/?$/.test(p)&&author)return {license:plain(name,30)||"CC BY",licenseURL:u};
 return null;
}
async function request(url,headers={}){const r=await fetch(url,{headers:{"User-Agent":agent,"Accept":"application/json",...headers},signal:AbortSignal.timeout(7000),redirect:"error"});if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();if(d.error)throw Error("Search unavailable");return d}
const params=o=>new URLSearchParams(o);
const imageMime=/^image\/(jpeg|png|webp)$/;
async function openverse(q,source){
 const d=await request("https://api.openverse.org/v1/images/?"+params({q,license:"cc0,pdm,by",page_size:"20",...(source?{source}:{})}));
 return (d.results||[]).flatMap((x,index)=>{
  const url=fileURL(x.url),page=httpsURL(x.foreign_landing_url),author=plain(x.creator,160),title=plain(x.title,160);
  const lic=safeLicense(x.license==="by"?"CC BY "+x.license_version:x.license,x.license_url,author);
  if(!url||!page||!lic||x.mature||x.sensitive_image||!title||unsafe.test(title)||unsafe.test(plain(x.description,300))||Number(x.filesize)>16*1024*1024||Number(x.width)<600||Number(x.height)<350)return [];
  const host=new URL(url).hostname;
  const provider=host==="upload.wikimedia.org"?"Wikimedia Commons":host.includes("staticflickr.com")?"Flickr":host==="ids.si.edu"?"Smithsonian":null;
  if(!provider||provider==="Wikimedia Commons"&&page.hostname!=="commons.wikimedia.org"||provider==="Flickr"&&!["www.flickr.com","flickr.com"].includes(page.hostname)||provider==="Smithsonian"&&!/(^|\.)si\.edu$/.test(page.hostname))return [];
  return [{id:String(x.id),kind:"image",title,author,url,page:page.href,source:provider+" / Openverse",searchText:plain((x.description||"")+" "+(x.tags||[]).map(t=>t.name||"").join(" "),400),...lic,width:Number(x.width)||0,height:Number(x.height)||0,score:95-index*3}];
 });
}
function commonsItems(d,kind,source){
 return (d.query?.pages||[]).flatMap((x,index)=>{
  const i=(kind==="video"?x.videoinfo?.[0]:x.imageinfo?.[0]),m=i?.extmetadata||{},author=plain(m.Artist?.value,160),title=plain(x.title?.replace(/^File:/,""),160);
  if(!i||!title||unsafe.test(title)||unsafe.test(plain(m.ImageDescription?.value,300)))return [];
  const video=kind==="video";
  const derivative=video?(i.derivatives||[]).filter(f=>/^video\/(webm|mp4)/.test(f.type||"")&&Number(f.width)>=480&&Number(f.width)<=1280&&fileURL(f.src)).sort((a,b)=>Math.abs(a.width-720)-Math.abs(b.width-720))[0]:null;
  if(video?(!derivative&&(!/^video\/(webm|mp4)$/.test(i.mime)||!i.size||i.size>25*1024*1024||i.width<480)):(!imageMime.test(i.mime)||i.width<600||i.height<350))return [];
  const url=fileURL(video?(derivative?.src||i.url):i.thumburl||i.url),page=validURL(i.descriptionurl,"commons.wikimedia.org"),lic=safeLicense(m.LicenseShortName?.value,m.LicenseUrl?.value,author);
  if(!video&&!i.thumburl&&i.size>16*1024*1024)return [];
  return url&&page&&lic?[{id:String(x.pageid),kind,title,author,url,page,source,searchText:plain(m.ImageDescription?.value,400),...lic,width:derivative?.width||i.thumbwidth||i.width,height:derivative?.height||i.thumbheight||i.height,score:105-(x.index||index)*3}]:[];
 });
}
const commonsAPI="https://commons.wikimedia.org/w/api.php?";
const commonsBase={action:"query",format:"json",formatversion:"2",prop:"imageinfo",iiprop:"url|mime|size|extmetadata"};
async function commons(q,kind){
 const p=params({...commonsBase,generator:"search",gsrnamespace:"6",gsrlimit:"18",gsrsearch:q+(kind==="video"?" filetype:video":" filetype:bitmap"),...(kind==="image"?{iiurlwidth:"1280"}:{prop:"videoinfo",viprop:"url|mime|size|extmetadata|derivatives",iiprop:undefined})});
 if(kind==="video")p.delete("iiprop");return commonsItems(await request(commonsAPI+p),kind,"Wikimedia Commons");
}
async function wikipedia(q){
 const p=params({action:"query",format:"json",formatversion:"2",generator:"search",gsrnamespace:"0",gsrlimit:"5",gsrsearch:q,prop:"pageimages",piprop:"name",pilicense:"free"});
 const d=await request("https://en.wikipedia.org/w/api.php?"+p);
 const names=(d.query?.pages||[]).map(x=>x.pageimage).filter(x=>x&&!unsafe.test(x)).slice(0,5);
 if(!names.length)return [];
 return commonsItems(await request(commonsAPI+params({...commonsBase,titles:names.map(x=>"File:"+x).join("|"),iiurlwidth:"1280"})),"image","Wikipedia / Wikimedia Commons");
}
const pexelsLicense={license:"Pexels License",licenseURL:"https://www.pexels.com/license/"};
async function pexels(q,kind,key){
 const video=kind==="video";
 const d=await request("https://api.pexels.com/v1/"+(video?"videos/search":"search")+"?"+params({query:q,per_page:"12",orientation:"landscape"}),{Authorization:key});
 return (video?d.videos||[]:d.photos||[]).flatMap((x,index)=>{
  const page=validURL(x.url,"www.pexels.com"),author=plain(video?x.user?.name:x.photographer,160),title=plain(video?new URL(page||"https://www.pexels.com").pathname.replace(/[/-]/g," "):x.alt||q,160);
  if(!page||!author||!title||unsafe.test(title))return [];
  const videoFile=video?(x.video_files||[]).filter(f=>f.file_type==="video/mp4"&&f.width>=480&&f.width<=1280&&fileURL(f.link)).sort((a,b)=>a.width-b.width)[0]:null;
  const url=fileURL(video?videoFile?.link:x.src?.large);
  return url?[{id:"pexels-"+x.id,kind,title,author,url,page,source:"Pexels",...pexelsLicense,width:video?videoFile.width:x.width,height:video?videoFile.height:x.height,score:80-index*3}]:[];
 });
}
const MAX_VIDEO=25*1024*1024;
const first=v=>Array.isArray(v)?v[0]:v;
const flatText=v=>plain(Array.isArray(v)?v.join(" "):v,300);
const stockLicense=(name,url)=>({license:name,licenseURL:url});
function videoPage(x,kind){const u=httpsURL(x);return u&&kind.includes(u.hostname)?u.href:null}
async function cached(name,query,origin,loader,{required=false,ttl=86400}={}){
 let cache,key;try{cache=await globalThis.caches?.open("next-update-media-v2");if(!cache)throw Error("cache unavailable");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(name+"|"+query.toLowerCase()));
 key=new Request(new URL("/__media_cache/"+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join(""),origin));
 const hit=await cache.match(key);if(hit)return await hit.json();
 }catch(e){if(required)throw Error("24h cache unavailable");cache=null}
 const data=await loader();if(cache){try{await cache.put(key,Response.json(data,{headers:{"Cache-Control":"public, max-age="+ttl}}))}catch(e){if(required)throw Error("Cannot cache provider response")}}
 return data;
}
async function pixabay(q,kind,key,origin){
 return cached("pixabay-"+kind,q,origin,async()=>{
  const video=kind==="video",p=params({key,q,safesearch:"true",per_page:"18",...(video?{video_type:"film"}:{image_type:"photo",orientation:"horizontal"})});
  const d=await request("https://pixabay.com/api/"+(video?"videos/":"")+"?"+p);
  return (d.hits||[]).flatMap((x,index)=>{
   const page=videoPage(x.pageURL,["pixabay.com","www.pixabay.com"]),author=plain(x.user,160),title=plain(x.tags,160);
   if(!page||!author||!title||unsafe.test(title))return [];
   const f=video?[x.videos?.small,x.videos?.medium,x.videos?.tiny].find(v=>v&&v.width>=480&&v.size>0&&v.size<=MAX_VIDEO&&fileURL(v.url)):null;
   const url=fileURL(video?f?.url:x.webformatURL);
   return url?[{id:"pixabay-"+x.id,kind,title,author,page,url,source:"Pixabay",...stockLicense("Pixabay Content License","https://pixabay.com/service/license-summary/"),width:video?f.width:x.webformatWidth,height:video?f.height:x.webformatHeight,score:115-index*3}]:[];
  });
 },{required:true});
}
async function coverr(q,key){
 const d=await request("https://api.coverr.co/videos?"+params({query:q,page_size:"15",urls:"true",filter:"is_premium:false,is_ai_generated:false"}),{"x-api-key":key});
 return (d.hits||[]).flatMap((x,index)=>{
  const title=plain(x.title,160);
  if(!title||x.is_premium||x.is_ai_generated||unsafe.test(title)||unsafe.test(flatText(x.tags))||unsafe.test(plain(x.description,300)))return [];
  const url=fileURL(x.urls?.mp4_download||x.urls?.mp4_preview||x.urls?.mp4);
  const page=videoPage(x.url,["coverr.co","www.coverr.co"])||"https://coverr.co/videos/search/"+encodeURIComponent(title);
  return url?[{id:"coverr-"+x.id,kind:"video",title,author:"Coverr",url,page,source:"Coverr",searchText:plain((x.description||"")+" "+(x.tags||[]).join(" "),400),...stockLicense("Coverr License","https://coverr.co/license"),width:x.max_width||0,height:x.max_height||0,score:112-index*3}]:[];
 });
}
async function archive(q,origin){
 return cached("internet-archive",q,origin,async()=>{
 const terms=q.replace(/[^\p{L}\p{N} '-]/gu," ").trim().split(/\s+/).filter(Boolean).map(t=>'"'+t+'"').join(" AND ");
 if(!terms)return [];
 const search=params({q:"("+terms+") AND mediatype:movies AND licenseurl:*",rows:"8",output:"json"});
 search.append("fl[]","identifier");search.append("fl[]","title");search.append("fl[]","licenseurl");
 const d=await request("https://archive.org/advancedsearch.php?"+search);
 const candidates=(d.response?.docs||[]).filter(x=>/^[\w.-]+$/.test(x.identifier||"")&&!unsafe.test(flatText(x.title))).slice(0,3);
 const out=await Promise.allSettled(candidates.map(async(x,index)=>{
  const info=await request("https://archive.org/metadata/"+encodeURIComponent(x.identifier)),m=info.metadata||{},title=flatText(m.title||x.title),author=flatText(m.creator||m.uploader);
  if(m.mediatype!=="movies"||String(m["access-restricted-item"])==="true")return null;
  if(!title||unsafe.test(title)||unsafe.test(flatText(m.description))||unsafe.test(flatText(m.subject)))return null;
  const lic=safeLicense("",first(m.licenseurl),author);if(!lic)return null;
  const f=(info.files||[]).filter(f=>!f.private&&/\.(mp4|webm)$/i.test(f.name||"")&&Number(f.size)>0&&Number(f.size)<=MAX_VIDEO).sort((a,b)=>Number(b.size)-Number(a.size))[0];
  if(!f)return null;
  const url=fileURL("https://archive.org/download/"+encodeURIComponent(x.identifier)+"/"+encodeURIComponent(f.name));
  return url?{id:"archive-"+x.identifier,kind:"video",title,author,url,page:"https://archive.org/details/"+encodeURIComponent(x.identifier),source:"Internet Archive",searchText:flatText(m.subject)+" "+flatText(m.description),...lic,width:Number(f.width)||0,height:Number(f.height)||0,score:82-index*3}:null;
 }));
 return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[]);
 });
}
async function europeana(q,key,origin){
 return cached("europeana",q,origin,async()=>{
  const d=await request("https://api.europeana.eu/record/v2/search.json?"+params({wskey:key,query:q,qf:"TYPE:VIDEO",reusability:"open",rows:"20",profile:"standard"}));
  return (d.items||[]).flatMap((x,index)=>{
   const title=flatText(x.title),author=flatText(x.dcCreator||x.dataProvider),rights=first(x.rights),lic=safeLicense("",rights,author);
   const urls=Array.isArray(x.edmIsShownBy)?x.edmIsShownBy:[x.edmIsShownBy];
   const url=urls.find(v=>typeof v==="string"&&/\.(mp4|webm)(?:[?#]|$)/i.test(v)&&fileURL(v));
   if(!url||!lic||!title||unsafe.test(title)||unsafe.test(flatText(x.dcDescription)))return [];
   const page=videoPage(x.guid,["www.europeana.eu","europeana.eu"])||("https://www.europeana.eu/en/item"+String(x.id||""));
   if(!page.startsWith("https://www.europeana.eu/")&&!page.startsWith("https://europeana.eu/"))return [];
   return [{id:"europeana-"+x.id,kind:"video",title,author,url,page,source:"Europeana",searchText:flatText(x.dcDescription)+" "+flatText(x.dcSubject),...lic,width:0,height:0,score:78-index*3}];
  });
 });
}
let locRequests=[];
async function locRequest(url){
 const now=Date.now();locRequests=locRequests.filter(t=>now-t<60000);if(locRequests.length>=16)throw Error("Library rate limit");
 locRequests.push(now);return request(url);
}
async function libraryOfCongress(q,origin){
 return cached("library-of-congress",q,origin,async()=>{
 const d=await locRequest("https://www.loc.gov/film-and-videos/?"+params({q,fo:"json",c:"5",fa:"online-format:video"}));
 const candidates=(d.results||[]).filter(x=>!unsafe.test(flatText(x.title))).slice(0,1);
 const out=await Promise.allSettled(candidates.map(async(x,index)=>{
  const page=videoPage(String(x.id||x.url||"").replace(/^http:\/\//,"https://"),["www.loc.gov","loc.gov"]);
  if(!page||!/^\/item\/[\w.-]+\/?$/.test(new URL(page).pathname))return null;
  const item=await locRequest(page+(page.includes("?")?"&":"?")+"fo=json"),m=item.item||{},title=flatText(m.title||x.title),author="Library of Congress";
  const rights=flatText(m.rights_advisory||m.rights||item.rights);
  const lic=safeLicense("",rights,author)||(/^(?:this (?:item|film|work) is in the public domain|public domain)[.! ]*$/i.test(rights)?stockLicense("Public domain (catalogue)","https://www.loc.gov/legal/security-copyright-and-privacy/understanding-copyright/"):null);
  if(!lic||!title||unsafe.test(title)||unsafe.test(flatText(m.description)))return null;
  const files=(item.resources||[]).flatMap(r=>(r.files||[]).flat(Infinity)).filter(f=>f&&typeof f==="object"&&fileURL(f.url)&&/\.(mp4|webm)(?:[?#]|$)/i.test(f.url)&&(!f.size||Number(f.size)<=MAX_VIDEO));
  const f=files[0];return f?{id:"loc-"+page,kind:"video",title,author,url:f.url,page,source:"Library of Congress",searchText:flatText(m.description)+" "+flatText(m.subject),...lic,width:f.width||0,height:f.height||0,score:75-index*3}:null;
 }));
 return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[]);
 });
}
// Same-origin bounded asset downloads for providers that do not enable browser CORS.
async function asset(v){
 let url=fileURL(v);if(!url)return new Response("Invalid source",{status:400});
 try{let r;const signal=AbortSignal.timeout(25000);
 for(let i=0;i<3;i++){r=await fetch(url,{headers:{"User-Agent":agent},redirect:"manual",signal});if(![301,302,303,307,308].includes(r.status))break;const dest=fileURL(new URL(r.headers.get("location")||"",url).href);await r.body?.cancel();if(!dest||i===2)throw Error("Invalid redirect");url=dest;}
 const type=(r.headers.get("content-type")||"").split(";")[0],video=/^video\/(mp4|webm)$/.test(type),limit=(video?25:16)*1024*1024;
 if(!r.ok||!r.body||(!video&&!imageMime.test(type))||Number(r.headers.get("content-length"))>limit){await r.body?.cancel();return new Response("Invalid file",{status:502})}
 let size=0;const body=r.body.pipeThrough(new TransformStream({transform(chunk,c){size+=chunk.byteLength;if(size>limit)throw Error("File too large");c.enqueue(chunk)}}));
 const expected=Number(r.headers.get("content-length"));return new Response(body,{headers:{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...(expected>0?{"X-Media-Bytes":String(expected)}:{})}});
 }catch{return new Response("Asset unavailable",{status:502})}
}
export async function onRequestGet({request:incoming,env={}}){
 const incomingURL=new URL(incoming.url),p=incomingURL.searchParams,origin=incomingURL.origin;
 if(p.has("providers"))return Response.json({providers:[{name:"Wikimedia Commons",enabled:true},{name:"Openverse",enabled:true},{name:"Wikipedia",enabled:true},{name:"Internet Archive",enabled:true},{name:"Library of Congress",enabled:true},{name:"Pixabay",enabled:Boolean(env.PIXABAY_API_KEY)},{name:"Coverr",enabled:Boolean(env.COVERR_API_KEY)},{name:"Europeana",enabled:Boolean(env.EUROPEANA_API_KEY)},{name:"Pexels",enabled:Boolean(env.PEXELS_API_KEY)}]});
 if(p.has("asset"))return asset(p.get("asset"));
 const q=plain(p.get("q"),100),mode=p.get("mode")||"mixed";
 if(!["image","video","mixed"].includes(mode))return Response.json({items:[],message:"Невідомий режим."},{status:400});
 if(q.length<3||unsafe.test(q))return Response.json({items:[],message:"Тема потребує окремої редакційної перевірки."});
 const jobs=[];
 const add=(name,promise)=>jobs.push({name,promise});
 if(mode!=="video"){add("Wikimedia фото",commons(q,"image"));add("Openverse (Flickr / Smithsonian / Commons)",openverse(q));add("Flickr / Openverse",openverse(q,"flickr"));if(env.PEXELS_API_KEY)add("Pexels фото",pexels(q,"image",env.PEXELS_API_KEY));}
 if(mode!=="image"){add("Wikimedia відео",commons(q,"video"));add("Internet Archive",archive(q,origin));add("Library of Congress",libraryOfCongress(q,origin));if(env.PEXELS_API_KEY)add("Pexels відео",pexels(q,"video",env.PEXELS_API_KEY));if(env.COVERR_API_KEY)add("Coverr",coverr(q,env.COVERR_API_KEY));if(env.PIXABAY_API_KEY)add("Pixabay відео",pixabay(q,"video",env.PIXABAY_API_KEY,origin));if(env.EUROPEANA_API_KEY)add("Europeana",europeana(q,env.EUROPEANA_API_KEY,origin));}
 if(mode!=="video"&&env.PIXABAY_API_KEY)add("Pixabay фото",pixabay(q,"image",env.PIXABAY_API_KEY,origin));
 async function finishSearch(report=()=>{}){
 report({type:"start",sources:jobs.map(x=>x.name)});
 const results=await Promise.allSettled(jobs.map(x=>x.promise.then(items=>{report({type:"source",name:x.name,ok:true,count:items.length});return items},e=>{report({type:"source",name:x.name,ok:false,count:0});throw e})));
 const status=jobs.map((x,i)=>({name:x.name,ok:results[i].status==="fulfilled",count:results[i].status==="fulfilled"?results[i].value.length:0}));
 let items=results.flatMap(x=>x.status==="fulfilled"?x.value:[]);
 if(mode!=="video"&&!items.some(x=>x.kind==="image")){
  try{report({type:"fallback",name:"Wikipedia"});const found=await wikipedia(q);items.push(...found);status.push({name:"Wikipedia",ok:true,count:found.length});report({type:"source",...status.at(-1)})}catch{status.push({name:"Wikipedia",ok:false,count:0});report({type:"source",...status.at(-1)})}
 }
 const seen=new Set();items=items.sort((a,b)=>b.score-a.score).filter(x=>{const u=x.kind+":"+(x.source==="Coverr"?x.id:x.page);if(seen.has(u))return false;seen.add(u);return true});
 // Preserve both types for mixed selection.
 function varied(list,max){const groups=new Map();for(const x of list){if(!groups.has(x.source))groups.set(x.source,[]);groups.get(x.source).push(x)}const out=[];while(out.length<max&&[...groups.values()].some(g=>g.length)){for(const g of groups.values())if(g.length&&out.length<max)out.push(g.shift())}return out}
 if(mode==="mixed")items=[...varied(items.filter(x=>x.kind==="image"),10),...varied(items.filter(x=>x.kind==="video"),14)];
 else items=varied(items,16);
 return {items,status,partial:status.some(x=>!x.ok),message:items.length?"":status.every(x=>!x.ok)?"Усі джерела тимчасово недоступні.":"Не знайдено дозволених матеріалів."};
 }
 if(p.get("stream")!=="1")return Response.json(await finishSearch());
 const encoder=new TextEncoder();let closed=false;
 const body=new ReadableStream({start(controller){const report=value=>{if(!closed)try{controller.enqueue(encoder.encode(JSON.stringify(value)+"\n"))}catch{closed=true}};
  finishSearch(report).then(data=>report({type:"result",data}),()=>report({type:"error",message:"Пошук недоступний"})).finally(()=>{if(!closed){closed=true;controller.close()}});
 },cancel(){closed=true}});
 return new Response(body,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store"}});
}
