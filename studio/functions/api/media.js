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
 return null;
}
function safeLicense(name,url,author){
 const u=validURL(url,"creativecommons.org");if(!u)return null;const p=new URL(u).pathname;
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
  return [{id:String(x.id),kind:"image",title,author,url,page:page.href,source:provider+" / Openverse",...lic,width:Number(x.width)||0,height:Number(x.height)||0,score:95-index*3}];
 });
}
function commonsItems(d,kind,source){
 return (d.query?.pages||[]).flatMap((x,index)=>{
  const i=x.imageinfo?.[0],m=i?.extmetadata||{},author=plain(m.Artist?.value,160),title=plain(x.title?.replace(/^File:/,""),160);
  if(!i||!title||unsafe.test(title)||unsafe.test(plain(m.ImageDescription?.value,300)))return [];
  const video=kind==="video";
  if(video?(!/^video\/(webm|mp4)$/.test(i.mime)||!i.size||i.size>25*1024*1024||i.width<480):(!imageMime.test(i.mime)||i.width<600||i.height<350))return [];
  const url=fileURL(video?i.url:i.thumburl||i.url),page=validURL(i.descriptionurl,"commons.wikimedia.org"),lic=safeLicense(m.LicenseShortName?.value,m.LicenseUrl?.value,author);
  if(!video&&!i.thumburl&&i.size>16*1024*1024)return [];
  return url&&page&&lic?[{id:String(x.pageid),kind,title,author,url,page,source,...lic,width:i.thumbwidth||i.width,height:i.thumbheight||i.height,score:105-(x.index||index)*3}]:[];
 });
}
const commonsAPI="https://commons.wikimedia.org/w/api.php?";
const commonsBase={action:"query",format:"json",formatversion:"2",prop:"imageinfo",iiprop:"url|mime|size|extmetadata"};
async function commons(q,kind){
 const p=params({...commonsBase,generator:"search",gsrnamespace:"6",gsrlimit:"18",gsrsearch:q+(kind==="video"?" filetype:video":" filetype:bitmap"),...(kind==="image"?{iiurlwidth:"1280"}:{})});
 return commonsItems(await request(commonsAPI+p),kind,"Wikimedia Commons");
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
// Same-origin bounded asset downloads for providers that do not enable browser CORS.
async function asset(v){
 const url=fileURL(v);if(!url)return new Response("Invalid source",{status:400});
 try{const r=await fetch(url,{headers:{"User-Agent":agent},redirect:"error",signal:AbortSignal.timeout(25000)});
 const type=(r.headers.get("content-type")||"").split(";")[0],video=/^video\/(mp4|webm)$/.test(type),limit=(video?25:16)*1024*1024;
 if(!r.ok||!r.body||(!video&&!imageMime.test(type))||Number(r.headers.get("content-length"))>limit){await r.body?.cancel();return new Response("Invalid file",{status:502})}
 let size=0;const body=r.body.pipeThrough(new TransformStream({transform(chunk,c){size+=chunk.byteLength;if(size>limit)throw Error("File too large");c.enqueue(chunk)}}));
 return new Response(body,{headers:{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return new Response("Asset unavailable",{status:502})}
}
export async function onRequestGet({request:incoming,env={}}){
 const p=new URL(incoming.url).searchParams;
 if(p.has("asset"))return asset(p.get("asset"));
 const q=plain(p.get("q"),100),mode=p.get("mode")||"mixed";
 if(!["image","video","mixed"].includes(mode))return Response.json({items:[],message:"Невідомий режим."},{status:400});
 if(q.length<3||unsafe.test(q))return Response.json({items:[],message:"Тема потребує окремої редакційної перевірки."});
 const jobs=[];
 const add=(name,promise)=>jobs.push({name,promise});
 if(mode!=="video"){add("Wikimedia фото",commons(q,"image"));add("Openverse (Flickr / Smithsonian / Commons)",openverse(q));add("Flickr / Openverse",openverse(q,"flickr"));if(env.PEXELS_API_KEY)add("Pexels фото",pexels(q,"image",env.PEXELS_API_KEY));}
 if(mode!=="image"){add("Wikimedia відео",commons(q,"video"));if(env.PEXELS_API_KEY)add("Pexels відео",pexels(q,"video",env.PEXELS_API_KEY));}
 const results=await Promise.allSettled(jobs.map(x=>x.promise));
 const status=jobs.map((x,i)=>({name:x.name,ok:results[i].status==="fulfilled",count:results[i].status==="fulfilled"?results[i].value.length:0}));
 let items=results.flatMap(x=>x.status==="fulfilled"?x.value:[]);
 if(mode!=="video"&&!items.some(x=>x.kind==="image")){
  try{const found=await wikipedia(q);items.push(...found);status.push({name:"Wikipedia",ok:true,count:found.length})}catch{status.push({name:"Wikipedia",ok:false,count:0})}
 }
 const seen=new Set();items=items.sort((a,b)=>b.score-a.score).filter(x=>{if(seen.has(x.page))return false;seen.add(x.page);return true});
 // Preserve both types for mixed selection.
 if(mode==="mixed")items=[...items.filter(x=>x.kind==="image").slice(0,10),...items.filter(x=>x.kind==="video").slice(0,6)];
 else items=items.slice(0,16);
 return Response.json({items,status,partial:status.some(x=>!x.ok),message:items.length?"":status.every(x=>!x.ok)?"Усі джерела тимчасово недоступні.":"Не знайдено дозволених матеріалів."});
}
