const unsafe=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror|gun|rifle|ammunition/i;
const notEditorial=/\b(?:memes?|parody|parodies|satire|satirical|spoof|prank|comedy|funny|humou?r|reaction video|fan edit|fanmade|cartoons?|anime|animated meme|deepfake|ai.generated|video game|gameplay|machinima|mashup|troll|shitpost|road sign|traffic sign|signpost|flag animation|map animation|title sequence|opening titles|intro animation|title card)\b|мем[иі]?|пароді|пароди|сатира|прикол|мультфільм|дипфейк|шарж|карикатур/i;
const editorialItem=x=>!notEditorial.test([x.title,x.searchText].filter(Boolean).join(" ").replace(/[_-]/g," "));
const agent="NextUpdateStudio/1.1 (https://nextupdate-studio.pages.dev)";
const plain=(v,n=250)=>String(v||"").replace(/<[^>]*>/g," ").replace(/&(?:amp|nbsp|quot|lt|gt|#\d+);/g," ").replace(/\s+/g," ").trim().slice(0,n);
function httpsURL(v){try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port?u:null}catch{return null}}
function validURL(v,host){const u=httpsURL(v);return u?.hostname===host?u.href:null}
function fileURL(v){const u=httpsURL(v);if(!u)return null;const h=u.hostname,p=u.pathname;
 if(h==="iiif.wellcomecollection.org"&&/^\/image\/[\w.-]+\/full\/1200,\/0\/default\.jpg$/.test(p))return u.href;
 if(h==="iip-thumb.smk.dk"&&p.startsWith("/iiif/")&&/\/default\.jpg$/i.test(p))return u.href;
 if(h==="images.nypl.org"&&p==="/index.php"&&/^[\w-]+$/.test(u.searchParams.get("id")||"")&&/^[a-z]$/i.test(u.searchParams.get("t")||"w"))return u.href;
 if(h==="media.europeana.eu"&&/\.(jpe?g|png|webp)$/i.test(p))return u.href;
 if(h==="images-assets.nasa.gov"&&/^\/(image|video)\/[\w.-]+\/.+\.(mp4|jpe?g|png)$/i.test(p))return u.href;
 if(h==="www.artic.edu"&&/^\/iiif\/2\/[-\da-f]+\/full\/843,\/0\/default\.jpg$/i.test(p))return u.href;
 if(h==="openaccess-cdn.clevelandart.org"&&/\.(jpe?g|png)$/i.test(p))return u.href;
 if(h==="images.metmuseum.org"&&p.startsWith("/CRDImages/")&&/\.jpe?g$/i.test(p))return u.href;
 if(h==="inaturalist-open-data.s3.amazonaws.com"&&/^\/photos\/\d+\/(large|original)\.(jpe?g|png)$/i.test(p))return u.href;
 if(peerHosts.includes(h)&&/^\/(?:static\/(?:webseed|videos)|download\/videos)\/.+\.mp4$/i.test(p))return u.href;
 if(h==="upload.wikimedia.org"&&p.startsWith("/wikipedia/commons/"))return u.href;
 if((h==="live.staticflickr.com"||/^farm\d+\.staticflickr\.com$/.test(h))&&/\.(jpe?g|png)$/i.test(p))return u.href;
 if(h==="ids.si.edu"&&p==="/ids/deliveryService")return u.href;
 if(h==="images.pexels.com"&&p.startsWith("/photos/"))return u.href;
 if(h==="videos.pexels.com"&&p.endsWith(".mp4"))return u.href;
 if(h==="cdn.pixabay.com"&&(/^\/video\/.*\.mp4$/i.test(p)||/^\/photo\/.*\.(jpe?g|png|webp)$/i.test(p)))return u.href;
 if(h==="storage.coverr.co"&&/^\/videos\/[\w-]+(?:\/(?:preview|download))?$/.test(p))return u.href;
 if(h==="archive.org"&&/^\/download\/[\w.-]+\/.+\.(mp4|webm|jpe?g|png)$/i.test(p))return u.href;
 if(/^ia\d+\.(?:us\.)?archive\.org$/.test(h)&&/^\/\d+\/items\/[\w.-]+\/.+\.(mp4|webm|jpe?g|png)$/i.test(p))return u.href;
 if(h==="tile.loc.gov"&&p.startsWith("/storage-services/")&&/\.(jpe?g|png)$/i.test(p))return u.href;
 if(h==="cdn.loc.gov"&&p.startsWith("/service/")&&/\.(jpe?g|png)$/i.test(p))return u.href;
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
async function openverse(q,source,page=1){
 const d=await request("https://api.openverse.org/v1/images/?"+params({q,license:"cc0,pdm,by",page_size:"20",page:String(page),...(source?{source}:{})}));
 return (d.results||[]).flatMap((x,index)=>{
  const url=fileURL(x.url),page=httpsURL(x.foreign_landing_url),author=plain(x.creator,160),title=plain(x.title,160);
  const lic=safeLicense(x.license==="by"?"CC BY "+x.license_version:x.license,x.license_url,author);
  if(!url||!page||!lic||x.mature||x.sensitive_image||!title||unsafe.test(title)||unsafe.test(plain(x.description,300))||Number(x.filesize)>16*1024*1024||Number(x.width)<600||Number(x.height)<350)return [];
  const host=new URL(url).hostname;
  const provider=host==="upload.wikimedia.org"?"Wikimedia Commons":host.includes("staticflickr.com")?"Flickr":host==="ids.si.edu"?"Smithsonian":host==="images.nypl.org"?"New York Public Library":null;
  if(!provider||provider==="Wikimedia Commons"&&page.hostname!=="commons.wikimedia.org"||provider==="Flickr"&&!["www.flickr.com","flickr.com"].includes(page.hostname)||provider==="Smithsonian"&&!/(^|\.)si\.edu$/.test(page.hostname)||provider==="New York Public Library"&&page.hostname!=="digitalcollections.nypl.org")return [];
  return [{id:String(x.id),kind:"image",title,author,url,page:page.href,source:provider+" / Openverse",searchText:plain((x.description||"")+" "+(x.tags||[]).map(t=>t.name||"").join(" "),400),...lic,width:Number(x.width)||0,height:Number(x.height)||0,score:95-index*3}];
 });
}
function videoQuality(f){
 const w=Number(f.width)||0,h=Number(f.height)||0,edge=h?Math.min(w,h):w*9/16;
 return Math.min(1080,edge)+(f.size&&Number(f.size)<=MAX_VIDEO?100:0)-Math.max(0,edge-1080)*2;
}
function acceptableVideo(f){return Number(f.width)>=360&&Number(f.width)<=1920&&(!f.height||Number(f.height)<=1920)&&(!f.size||Number(f.size)<=MAX_VIDEO)}
function commonsItems(d,kind,source){
 return (d.query?.pages||[]).flatMap((x,index)=>{
  const i=(kind==="video"?x.videoinfo?.[0]:x.imageinfo?.[0]),m=i?.extmetadata||{},author=plain(m.Artist?.value,160),title=plain(x.title?.replace(/^File:/,""),160);
  if(!i||!title||unsafe.test(title)||unsafe.test(plain(m.ImageDescription?.value,300)))return [];
  const video=kind==="video";
  const derivatives=video?(i.derivatives||[]).filter(f=>/^video\/(webm|mp4)/.test(f.type||"")&&acceptableVideo(f)&&fileURL(f.src)).sort((a,b)=>videoQuality(b)-videoQuality(a)):[];
  const derivative=derivatives[0]||null;
  if(video?(!derivative&&(!/^video\/(webm|mp4)$/.test(i.mime)||!i.size||i.size>25*1024*1024||i.width<480)):(!imageMime.test(i.mime)||i.width<600||i.height<350))return [];
  const url=fileURL(video?(derivative?.src||i.url):i.thumburl||i.url),page=validURL(i.descriptionurl,"commons.wikimedia.org"),lic=safeLicense(m.LicenseShortName?.value,m.LicenseUrl?.value,author);
  if(!video&&!i.thumburl&&i.size>16*1024*1024)return [];
  return url&&page&&lic?[{id:String(x.pageid),kind,title,author,url,page,source,searchText:plain(m.ImageDescription?.value,400),...lic,width:derivative?.width||i.thumbwidth||i.width,height:derivative?.height||i.thumbheight||i.height,alternatives:video?derivatives.slice(1).sort((a,b)=>Number(a.width)-Number(b.width)).slice(0,3).map(f=>({url:fileURL(f.src),width:f.width,height:f.height})):[],score:105-(x.index||index)*3}]:[];
 });
}
const commonsAPI="https://commons.wikimedia.org/w/api.php?";
const commonsBase={action:"query",format:"json",formatversion:"2",prop:"imageinfo",iiprop:"url|mime|size|extmetadata"};
async function commons(q,kind,page=1){
 const p=params({...commonsBase,generator:"search",gsrnamespace:"6",gsrlimit:"18",gsroffset:String((page-1)*18),gsrsearch:q+(kind==="video"?" filetype:video":" filetype:bitmap"),...(kind==="image"?{iiurlwidth:"1280"}:{prop:"videoinfo",viprop:"url|mime|size|extmetadata|derivatives",iiprop:undefined})});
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
async function pexels(q,kind,key,page=1){
 const video=kind==="video";
 const d=await request("https://api.pexels.com/v1/"+(video?"videos/search":"search")+"?"+params({query:q,per_page:"12",page:String(page),...(video?{}:{orientation:"landscape"})}),{Authorization:key});
 return (video?d.videos||[]:d.photos||[]).flatMap((x,index)=>{
  const page=validURL(x.url,"www.pexels.com"),author=plain(video?x.user?.name:x.photographer,160),title=plain(video?new URL(page||"https://www.pexels.com").pathname.replace(/[/-]/g," "):x.alt||q,160);
  if(!page||!author||!title||unsafe.test(title))return [];
  const videoFiles=video?(x.video_files||[]).filter(f=>f.file_type==="video/mp4"&&acceptableVideo(f)&&fileURL(f.link)).sort((a,b)=>videoQuality(b)-videoQuality(a)):[];
  const videoFile=videoFiles[0]||null;
  const url=fileURL(video?videoFile?.link:x.src?.large);
  return url?[{id:"pexels-"+x.id,kind,title,author,url,page,source:"Pexels",...pexelsLicense,width:video?videoFile.width:x.width,height:video?videoFile.height:x.height,duration:video?Number(x.duration)||0:0,alternatives:videoFiles.slice(1).sort((a,b)=>Number(a.width)-Number(b.width)).slice(0,3).map(f=>({url:fileURL(f.link),width:f.width,height:f.height})),score:80-index*3}]:[];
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
async function pixabay(q,kind,key,origin,page=1){
 return cached("pixabay-"+kind+(page>1?"-page-"+page:""),q,origin,async()=>{
  const video=kind==="video",p=params({key,q,safesearch:"true",per_page:"18",page:String(page),...(video?{video_type:"film"}:{image_type:"photo",orientation:"horizontal"})});
  const d=await request("https://pixabay.com/api/"+(video?"videos/":"")+"?"+p);
  return (d.hits||[]).flatMap((x,index)=>{
   const page=videoPage(x.pageURL,["pixabay.com","www.pixabay.com"]),author=plain(x.user,160),title=plain(x.tags,160);
   if(!page||!author||!title||unsafe.test(title))return [];
   const files=video?[x.videos?.large,x.videos?.medium,x.videos?.small,x.videos?.tiny].filter(v=>v&&v.size>0&&acceptableVideo(v)&&fileURL(v.url)).sort((a,b)=>videoQuality(b)-videoQuality(a)):[];
   const f=files[0]||null;
   const url=fileURL(video?f?.url:x.webformatURL);
   return url?[{id:"pixabay-"+x.id,kind,title,author,page,url,source:"Pixabay",...stockLicense("Pixabay Content License","https://pixabay.com/service/license-summary/"),width:video?f.width:x.webformatWidth,height:video?f.height:x.webformatHeight,duration:video?Number(x.duration)||0:0,alternatives:files.slice(1).sort((a,b)=>a.size-b.size).map(v=>({url:fileURL(v.url),width:v.width,height:v.height})),score:115-index*3}]:[];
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
async function archive(q,origin,kind="video",page=1){
 return cached("internet-archive-"+kind+(page>1?"-page-"+page:""),q,origin,async()=>{
 const terms=q.replace(/[^\p{L}\p{N} '-]/gu," ").trim().split(/\s+/).filter(Boolean).map(t=>'"'+t+'"').join(" AND ");
 if(!terms)return [];
 const search=params({q:"("+terms+") AND mediatype:"+(kind==="video"?"movies":"image")+" AND licenseurl:*",rows:"8",page:String(page),output:"json"});
 search.append("fl[]","identifier");search.append("fl[]","title");search.append("fl[]","licenseurl");
 const d=await request("https://archive.org/advancedsearch.php?"+search);
 const candidates=(d.response?.docs||[]).filter(x=>/^[\w.-]+$/.test(x.identifier||"")&&!unsafe.test(flatText(x.title))).slice(0,3);
 const out=await Promise.allSettled(candidates.map(async(x,index)=>{
  const info=await request("https://archive.org/metadata/"+encodeURIComponent(x.identifier)),m=info.metadata||{},title=flatText(m.title||x.title),author=flatText(m.creator||m.uploader);
  if(m.mediatype!==(kind==="video"?"movies":"image")||String(m["access-restricted-item"])==="true")return null;
  if(!title||unsafe.test(title)||unsafe.test(flatText(m.description))||unsafe.test(flatText(m.subject)))return null;
  const lic=safeLicense("",first(m.licenseurl),author);if(!lic)return null;
  const f=(info.files||[]).filter(f=>!f.private&&(kind==="video"?/\.(mp4|webm)$/i:/\.(jpe?g|png)$/i).test(f.name||"")&&Number(f.size)>0&&Number(f.size)<=(kind==="video"?MAX_VIDEO:16*1024*1024)).sort((a,b)=>Number(b.size)-Number(a.size))[0];
  if(!f)return null;
  const url=fileURL("https://archive.org/download/"+encodeURIComponent(x.identifier)+"/"+encodeURIComponent(f.name));
  return url?{id:"archive-"+x.identifier,kind,title,author,url,page:"https://archive.org/details/"+encodeURIComponent(x.identifier),source:"Internet Archive",searchText:flatText(m.subject)+" "+flatText(m.description),...lic,width:Number(f.width)||0,height:Number(f.height)||0,score:82-index*3}:null;
 }));
 return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[]);
 });
}
async function europeana(q,key,origin,kind="video"){
 return cached("europeana-"+kind,q,origin,async()=>{
  const d=await request("https://api.europeana.eu/record/v2/search.json?"+params({wskey:key,query:q,qf:"TYPE:"+(kind==="video"?"VIDEO":"IMAGE"),reusability:"open",rows:"20",profile:"standard"}));
  return (d.items||[]).flatMap((x,index)=>{
   const title=flatText(x.title),author=flatText(x.dcCreator||x.dataProvider),rights=first(x.rights),lic=safeLicense("",rights,author);
   const urls=Array.isArray(x.edmIsShownBy)?x.edmIsShownBy:[x.edmIsShownBy];
   const url=urls.find(v=>typeof v==="string"&&(kind==="video"?/\.(mp4|webm)(?:[?#]|$)/i:/\.(jpe?g|png|webp)(?:[?#]|$)/i).test(v)&&fileURL(v));
   if(!url||!lic||!title||unsafe.test(title)||unsafe.test(flatText(x.dcDescription)))return [];
   const page=videoPage(x.guid,["www.europeana.eu","europeana.eu"])||("https://www.europeana.eu/en/item"+String(x.id||""));
   if(!page.startsWith("https://www.europeana.eu/")&&!page.startsWith("https://europeana.eu/"))return [];
   return [{id:"europeana-"+x.id,kind,title,author,url,page,source:"Europeana",searchText:flatText(x.dcDescription)+" "+flatText(x.dcSubject),...lic,width:0,height:0,score:78-index*3}];
  });
 });
}
let locRequests=[];
async function locRequest(url){
 const now=Date.now();locRequests=locRequests.filter(t=>now-t<60000);if(locRequests.length>=16)throw Error("Library rate limit");
 locRequests.push(now);return request(url);
}
async function libraryOfCongress(q,origin,kind="video"){
 return cached("library-of-congress-"+kind,q,origin,async()=>{
 const d=await locRequest("https://www.loc.gov/"+(kind==="video"?"film-and-videos":"photos")+"/?"+params({q,fo:"json",c:"5",...(kind==="video"?{fa:"online-format:video"}:{})}));
 const candidates=(d.results||[]).filter(x=>!unsafe.test(flatText(x.title))).slice(0,1);
 const out=await Promise.allSettled(candidates.map(async(x,index)=>{
  const page=videoPage(String(x.id||x.url||"").replace(/^http:\/\//,"https://"),["www.loc.gov","loc.gov"]);
  if(!page||!/^\/item\/[\w.-]+\/?$/.test(new URL(page).pathname))return null;
  const item=await locRequest(page+(page.includes("?")?"&":"?")+"fo=json"),m=item.item||{},title=flatText(m.title||x.title),author="Library of Congress";
  const rights=flatText(m.rights_advisory||m.rights||item.rights);
  const lic=safeLicense("",rights,author)||(/^(?:this (?:item|film|work) is in the public domain|public domain)[.! ]*$/i.test(rights)?stockLicense("Public domain (catalogue)","https://www.loc.gov/legal/security-copyright-and-privacy/understanding-copyright/"):null);
  if(!lic||!title||unsafe.test(title)||unsafe.test(flatText(m.description)))return null;
  const files=(item.resources||[]).flatMap(r=>(r.files||[]).flat(Infinity)).filter(f=>f&&typeof f==="object"&&fileURL(f.url)&&(kind==="video"?/\.(mp4|webm)(?:[?#]|$)/i:/\.(jpe?g|png)(?:[?#]|$)/i).test(f.url)&&(!f.size||Number(f.size)<=(kind==="video"?MAX_VIDEO:16*1024*1024)));
  const f=files[0];return f?{id:"loc-"+page,kind,title,author,url:f.url,page,source:"Library of Congress",searchText:flatText(m.description)+" "+flatText(m.subject),...lic,width:f.width||0,height:f.height||0,score:75-index*3}:null;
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
const cc0=stockLicense("CC0 1.0","https://creativecommons.org/publicdomain/zero/1.0/");
const peerHosts=["framatube.org","video.blender.org","tilvids.com","peertube.tv","peertube.org","tube.tchncs.de","videos.enisa.europa.eu","peertube.openstreetmap.fr"];
async function wikidata(q,kind){
 const simplified=q.replace(/\b(speech|interview|press conference|address|celebration|footage|video|photo)\b/gi,"").trim()||q;
 const d=await request("https://www.wikidata.org/w/api.php?"+params({action:"wbsearchentities",format:"json",language:/[а-яіїє]/i.test(q)?"uk":"en",search:simplified,limit:"3"}));
 const ids=(d.search||[]).map(x=>x.id).filter(x=>/^Q\d+$/.test(x)).slice(0,2);if(!ids.length)return [];
 const e=await request("https://www.wikidata.org/w/api.php?"+params({action:"wbgetentities",format:"json",ids:ids.join("|"),props:"claims|labels",languages:"en|uk"}));
 const entities=Object.values(e.entities||{}),claim=(x,p)=>(x.claims?.[p]||[]).map(c=>c.mainsnak?.datavalue?.value).filter(v=>typeof v==="string");
 const names=entities.flatMap(x=>claim(x,kind==="video"?"P10":"P18")).slice(0,8);
 const base=kind==="video"?{action:"query",format:"json",formatversion:"2",prop:"videoinfo",viprop:"url|mime|size|extmetadata|derivatives"}:{...commonsBase,iiurlwidth:"1280"};
 let items=names.length?commonsItems(await request(commonsAPI+params({...base,titles:names.map(n=>"File:"+n).join("|")})),kind,"Wikidata / Commons"):[];
 const category=entities[0]&&claim(entities[0],"P373")[0];
 if(category&&!unsafe.test(category)){const more=await request(commonsAPI+params({...base,generator:"categorymembers",gcmtitle:"Category:"+category,gcmnamespace:"6",gcmtype:"file",gcmlimit:"25"}));items.push(...commonsItems(more,kind,"Wikidata / Commons category"))}
 return items;
}
async function nasa(q,kind){
 const d=await request("https://images-api.nasa.gov/search?"+params({q,media_type:kind,page_size:"12"}));
 const rows=(d.collection?.items||[]).filter(x=>{const m=x.data?.[0]||{},credit=[m.photographer,m.secondary_creator].filter(Boolean).join(" ");return /^[\w.-]+$/.test(m.nasa_id||"")&&/NASA/i.test(credit)&&!/(?:copyright|third.party|Getty|Reuters|AFP|ESA|SpaceX|AP Photo|courtesy of)/i.test([m.description,credit].join(" "))&&!unsafe.test([m.title,m.description].join(" "))}).slice(0,4);
 const out=await Promise.allSettled(rows.map(async(x,i)=>{const m=x.data[0],d=await request("https://images-api.nasa.gov/asset/"+encodeURIComponent(m.nasa_id));const files=(d.collection?.items||[]).map(f=>String(f.href||"").replace(/^http:/,"https:")).filter(fileURL).filter(u=>kind==="video"?/\.(mp4)$/i.test(u):/\.(jpe?g|png)$/i.test(u));const url=files.find(u=>/~medium\./i.test(u))||files.find(u=>/~small\./i.test(u))||files[0];return url?{id:"nasa-"+m.nasa_id,kind,title:plain(m.title,160),author:plain(m.photographer||m.secondary_creator,160),url,page:"https://images.nasa.gov/details/"+encodeURIComponent(m.nasa_id),source:"NASA",searchText:plain(m.description,400),...stockLicense("NASA editorial guidelines","https://www.nasa.gov/nasa-brand-center/images-and-media/"),score:90-i}:null}));
 return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[]);
}
async function peerTube(q,host){
 const root="https://"+host, d=await request(root+"/api/v1/search/videos?"+params({search:q,count:"12",nsfw:"false",searchTarget:"local"}));
 const candidates=(d.data||[]).filter(x=>x.isLocal===true&&x.licence?.id===1&&!x.nsfw&&x.privacy?.id===1&&/^[-\da-f]{36}$/i.test(x.uuid)&&!unsafe.test([x.name,x.description].join(" "))).slice(0,2);
 const out=await Promise.allSettled(candidates.map(async(x,i)=>{const v=await request(root+"/api/v1/videos/"+x.uuid);if(v.licence?.id!==1||v.nsfw||v.downloadEnabled!==true||v.privacy?.id!==1||unsafe.test([v.name,v.description].join(" ")))return null;const f=[...(v.files||[]),...(v.streamingPlaylists||[]).flatMap(p=>p.files||[])].filter(f=>f.size>0&&f.size<=MAX_VIDEO&&f.resolution?.id>=360&&f.resolution?.id<=1080&&fileURL(f.fileDownloadUrl||f.fileUrl)&&new URL(f.fileDownloadUrl||f.fileUrl).hostname===host).sort((a,b)=>b.resolution.id-a.resolution.id||a.size-b.size)[0];const author=plain(v.account?.displayName||v.channel?.displayName,160);return f&&author?{id:"peer-"+x.uuid,kind:"video",title:plain(v.name,160),author,url:f.fileDownloadUrl||f.fileUrl,page:root+"/w/"+x.uuid,source:"PeerTube · "+host,searchText:plain(v.description,400),...stockLicense("CC BY (PeerTube)","https://creativecommons.org/licenses/by/4.0/"),duration:Number(v.duration)||0,height:f.resolution.id,score:67-i}:null}));
 return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[]);
}
async function wellcome(q,page=1){
 const d=await request("https://api.wellcomecollection.org/catalogue/v2/images?"+params({query:q,page:String(page),pageSize:"15",include:"source.contributors","locations.license":"pdm,cc-0,cc-by"}));
 return (d.results||[]).flatMap(x=>{
  const source=x.source||{},title=plain(source.title,160);
  if(!title||!/^\w+$/.test(x.id||"")||unsafe.test(title))return [];
  for(const loc of x.locations||[]){
   const u=httpsURL(loc.url),id=loc.license?.id,author=plain(loc.creditLine||(source.contributors||[]).map(c=>c.agent?.label).filter(Boolean).join(", "),160)||"Wellcome Collection";
   if(!u||u.hostname!=="iiif.wellcomecollection.org"||!/^\/image\/[\w.-]+(?:\/info\.json)?$/.test(u.pathname))continue;
   const lic=id==="cc-0"?cc0:id==="pdm"?stockLicense("Public Domain","https://creativecommons.org/publicdomain/mark/1.0/"):id==="cc-by"&&loc.creditLine?safeLicense("CC BY",loc.license?.url||"https://creativecommons.org/licenses/by/4.0/",author):null;
   const url=fileURL(u.origin+u.pathname.replace(/\/info\.json$/,"")+"/full/1200,/0/default.jpg");
   if(url&&lic)return [{id:"wellcome-"+x.id,kind:"image",title,author,url,page:"https://wellcomecollection.org/images/"+x.id,source:"Wellcome Collection",searchText:plain((source.subjects||[]).map(t=>t.label).join(" "),400),...lic,score:62}];
  }
  return [];
 });
}
async function smk(q,page=1){
 const d=await request("https://api.smk.dk/api/v1/art/search/?"+params({keys:q,filters:"[has_image:true],[public_domain:true]",lang:"en",offset:String((page-1)*15),rows:"15"}));
 return (d.items||[]).flatMap(x=>{
  if(x.public_domain!==true)return [];
  const title=plain((x.titles||[]).map(t=>t.title).filter(Boolean).join(" · "),160),id=String(x.object_number||"");
  const u=httpsURL(x.image_thumbnail),url=u&&fileURL(u.href.replace(/\/full\/[^/]+\/0\/default\.jpg$/i,"/full/1200,/0/default.jpg"));
  if(!url||!title||!id||unsafe.test(title))return [];
  return [{id:"smk-"+id,kind:"image",title,author:plain((x.production||[]).map(t=>t.creator).filter(Boolean).join(", "),160)||"Statens Museum for Kunst",url,page:"https://open.smk.dk/en/artwork/image/"+encodeURIComponent(id),source:"National Gallery of Denmark (SMK)",searchText:plain((x.object_names||[]).map(t=>t.name).join(" "),400),...stockLicense("Public Domain","https://creativecommons.org/publicdomain/mark/1.0/"),score:61}];
 });
}
async function chicago(q){const d=await request("https://api.artic.edu/api/v1/artworks/search?"+params({q,limit:"10","query[term][is_public_domain]":"true",fields:"id,title,artist_title,image_id,is_public_domain,description"}));return (d.data||[]).flatMap(x=>{if(x.is_public_domain!==true||!/^[-\da-f]+$/i.test(x.image_id||"")||unsafe.test([x.title,x.description].join(" ")))return [];return [{id:"artic-"+x.id,kind:"image",title:plain(x.title,160),author:plain(x.artist_title,160)||"Art Institute of Chicago",url:"https://www.artic.edu/iiif/2/"+x.image_id+"/full/843,/0/default.jpg",page:"https://www.artic.edu/artworks/"+x.id,source:"Art Institute of Chicago",searchText:plain(x.description,400),...cc0,score:61}]})}
async function cleveland(q){const d=await request("https://openaccess-api.clevelandart.org/api/artworks/?"+params({q,cc0:"1",has_image:"1",limit:"10"}));return (d.data||[]).flatMap(x=>{const url=fileURL(x.images?.web?.url);if(!url||x.share_license_status!=="CC0"||unsafe.test([x.title,x.description].join(" ")))return [];return [{id:"cma-"+x.id,kind:"image",title:plain(x.title,160),author:plain((x.creators||[]).map(c=>c.description).join(", "),160)||"Cleveland Museum of Art",url,page:"https://www.clevelandart.org/art/"+encodeURIComponent(x.accession_number),source:"Cleveland Museum of Art",searchText:plain(x.description,400),...cc0,score:60}]})}
async function met(q){const d=await request("https://collectionapi.metmuseum.org/public/collection/v1.1/search?"+params({q,hasImages:"true",isPublicDomain:"true",limit:"8"}));const ids=(d.objectIDs||[]).filter(Number.isInteger).slice(0,3);const out=await Promise.allSettled(ids.map(async id=>{const x=await request("https://collectionapi.metmuseum.org/public/collection/v1/objects/"+id),url=fileURL(x.primaryImageSmall);return x.isPublicDomain===true&&url&&!unsafe.test([x.title,x.artistDisplayName].join(" "))?{id:"met-"+id,kind:"image",title:plain(x.title,160),author:plain(x.artistDisplayName,160)||"The Met",url,page:"https://www.metmuseum.org/art/collection/search/"+id,source:"The Met",searchText:plain([x.culture,x.objectName,x.artistDisplayName].join(" "),400),...cc0,score:59}:null}));return out.flatMap(x=>x.status==="fulfilled"&&x.value?[x.value]:[])}
async function inaturalist(q){const d=await request("https://api.inaturalist.org/v1/observations?"+params({q,quality_grade:"research",photo_license:"cc0,cc-by",per_page:"10"}));return (d.results||[]).flatMap(x=>{const title=plain([x.taxon?.preferred_common_name,x.taxon?.name].filter(Boolean).join(" · "),160);return (x.photos||[]).slice(0,1).flatMap(p=>{const author=plain(p.attribution,160),url=fileURL(String(p.url||"").replace(/\/square\./,"/large.")),lic=p.license_code==="cc0"?cc0:p.license_code==="cc-by"&&author?stockLicense("CC BY","https://creativecommons.org/licenses/by/4.0/"):null;return url&&lic&&title&&!unsafe.test(title)?[{id:"inat-"+p.id,kind:"image",title,author,url,page:"https://www.inaturalist.org/observations/"+x.id,source:"iNaturalist",searchText:plain(x.taxon?.name,200),...lic,score:58}]:[]})})}

export async function onRequestGet({request:incoming,env={}}){
 const incomingURL=new URL(incoming.url),p=incomingURL.searchParams,origin=incomingURL.origin;
 if(p.has("providers"))return Response.json({providers:[{name:"Wikimedia Commons",enabled:true},{name:"Openverse",enabled:true},{name:"Wikipedia",enabled:true},{name:"Wikidata / Commons",enabled:true},{name:"NASA",enabled:true},{name:"Art Institute of Chicago",enabled:true},{name:"Cleveland Museum of Art",enabled:true},{name:"The Met",enabled:true},{name:"iNaturalist",enabled:true},{name:"Wellcome Collection",enabled:true},{name:"National Gallery of Denmark (SMK)",enabled:true},{name:"New York Public Library / Openverse",enabled:true},...peerHosts.map(h=>({name:"PeerTube · "+h,enabled:true})),{name:"Internet Archive",enabled:true},{name:"Library of Congress",enabled:true},{name:"Pixabay",enabled:Boolean(env.PIXABAY_API_KEY)},{name:"Coverr",enabled:Boolean(env.COVERR_API_KEY)},{name:"Europeana",enabled:Boolean(env.EUROPEANA_API_KEY)},{name:"Pexels",enabled:Boolean(env.PEXELS_API_KEY)}]});
 if(p.has("asset"))return asset(p.get("asset"));
 const q=plain(p.get("q"),100),mode=p.get("mode")||"mixed",page=Math.max(1,Math.min(4,Math.trunc(Number(p.get("page"))||1)));
 if(!["image","video","mixed"].includes(mode))return Response.json({items:[],message:"Невідомий режим."},{status:400});
 if(q.length<3||unsafe.test(q))return Response.json({items:[],message:"Тема потребує окремої редакційної перевірки."});
 const jobs=[];
 const science=/space|nasa|satellite|earth|moon|mars|astronom|planet|climate|weather|hurricane|storm|science|космос|супутник|планет|місяц|погод|клімат/i.test(q);
 const culture=/museum|artwork|art |painting|history|historical|architecture|ancient|sculpture|музе|мистец|істор|архітектур|картин/i.test(q);
 const nature=/animal|bird|plant|wildlife|nature|forest|species|biodiversity|тварин|птах|рослин|природ|ліс/i.test(q);

 const add=(name,promise)=>jobs.push({name,promise});
 if(mode!=="video"){add("Wikimedia фото",commons(q,"image",page));add("Openverse (Flickr / Smithsonian / Commons)",openverse(q,undefined,page));add("Flickr / Openverse",openverse(q,"flickr",page));add("NYPL / Openverse",openverse(q,"nypl",page));if(env.PEXELS_API_KEY)add("Pexels фото",pexels(q,"image",env.PEXELS_API_KEY,page));}
 if(mode!=="image"){add("Wikimedia відео",commons(q,"video",page));add("Internet Archive",archive(q,origin,"video",page));if(page===1)add("Library of Congress",libraryOfCongress(q,origin));if(env.PEXELS_API_KEY)add("Pexels відео",pexels(q,"video",env.PEXELS_API_KEY,page));if(page===1&&env.COVERR_API_KEY)add("Coverr",coverr(q,env.COVERR_API_KEY));if(env.PIXABAY_API_KEY)add("Pixabay відео",pixabay(q,"video",env.PIXABAY_API_KEY,origin,page));if(page===1&&env.EUROPEANA_API_KEY)add("Europeana",europeana(q,env.EUROPEANA_API_KEY,origin));}
 if(page===1&&mode!=="video"){add("Wikidata фото",wikidata(q,"image"));add("Library of Congress фото",libraryOfCongress(q,origin,"image"));if(science)add("NASA фото",nasa(q,"image"));if(culture){add("Art Institute of Chicago",chicago(q));add("Cleveland Museum of Art",cleveland(q));add("The Met",met(q))}if(nature)add("iNaturalist",inaturalist(q))}
 if(page===1&&mode!=="image"){add("Wikidata відео",wikidata(q,"video"));if(science)add("NASA відео",nasa(q,"video"));for(const h of peerHosts.filter(h=>h==="videos.enisa.europa.eu"?/digital|cyber|technology|internet|security|science/i.test(q):h==="peertube.openstreetmap.fr"?/map|city|cityscape|street|architecture|transport|urban/i.test(q):true))add("PeerTube · "+h,cached("peertube-"+h,q,origin,()=>peerTube(q,h),{ttl:3600}))}
 if(mode!=="video"&&page===1){add("Wellcome Collection",cached("wellcome",q,origin,()=>wellcome(q,page)));if(culture)add("National Gallery of Denmark (SMK)",cached("smk",q,origin,()=>smk(q,page)));if(env.EUROPEANA_API_KEY)add("Europeana фото",europeana(q,env.EUROPEANA_API_KEY,origin,"image"))}
 if(mode!=="video")add("Internet Archive фото",archive(q,origin,"image",page));
 if(mode!=="video"&&env.PIXABAY_API_KEY)add("Pixabay фото",pixabay(q,"image",env.PIXABAY_API_KEY,origin,page));
 async function finishSearch(report=()=>{}){
 report({type:"start",sources:jobs.map(x=>x.name)});
 const results=await Promise.allSettled(jobs.map(x=>x.promise.then(items=>{items=items.filter(editorialItem);report({type:"source",name:x.name,ok:true,count:items.length});return items},e=>{report({type:"source",name:x.name,ok:false,count:0});throw e})));
 const status=jobs.map((x,i)=>({name:x.name,ok:results[i].status==="fulfilled",count:results[i].status==="fulfilled"?results[i].value.length:0}));
 let items=results.flatMap(x=>x.status==="fulfilled"?x.value:[]);
 if(page===1&&mode!=="video"&&!items.some(x=>x.kind==="image")){
  try{report({type:"fallback",name:"Wikipedia"});const found=(await wikipedia(q)).filter(editorialItem);items.push(...found);status.push({name:"Wikipedia",ok:true,count:found.length});report({type:"source",...status.at(-1)})}catch{status.push({name:"Wikipedia",ok:false,count:0});report({type:"source",...status.at(-1)})}
 }
 const seen=new Set();items=items.sort((a,b)=>b.score-a.score).filter(x=>{const u=x.kind+":"+(x.source==="Coverr"?x.id:x.page||x.url);if(seen.has(u))return false;seen.add(u);return true});
 // Preserve both types for mixed selection.
 function varied(list,max){const groups=new Map();for(const x of list){if(!groups.has(x.source))groups.set(x.source,[]);groups.get(x.source).push(x)}const out=[];while(out.length<max&&[...groups.values()].some(g=>g.length)){for(const g of groups.values())if(g.length&&out.length<max)out.push(g.shift())}return out}
 if(mode==="mixed")items=[...varied(items.filter(x=>x.kind==="image"),24),...varied(items.filter(x=>x.kind==="video"),32)];
 else items=varied(items,48);
 return {items,status,page,partial:status.some(x=>!x.ok),message:items.length?"":status.every(x=>!x.ok)?"Усі джерела тимчасово недоступні.":"Не знайдено дозволених матеріалів."};
 }
 if(p.get("stream")!=="1")return Response.json(await finishSearch());
 const encoder=new TextEncoder();let closed=false;
 const body=new ReadableStream({start(controller){const report=value=>{if(!closed)try{controller.enqueue(encoder.encode(JSON.stringify(value)+"\n"))}catch{closed=true}};
  finishSearch(report).then(data=>report({type:"result",data}),()=>report({type:"error",message:"Пошук недоступний"})).finally(()=>{if(!closed){closed=true;controller.close()}});
 },cancel(){closed=true}});
 return new Response(body,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store"}});
}
