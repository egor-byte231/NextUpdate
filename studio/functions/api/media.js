const unsafe=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror|gun|rifle|ammunition/i;
const agent="NextUpdateStudio/1.0 (https://nextupdate-studio.pages.dev)";
const plain=(v,n=250)=>String(v||"").replace(/<[^>]*>/g," ").replace(/&(?:amp|nbsp|quot|lt|gt|#\d+);/g," ").replace(/\s+/g," ").trim().slice(0,n);
function validURL(v,host){try{const u=new URL(v);return u.protocol==="https:"&&u.hostname===host&&!u.username&&!u.password?u.href:null}catch{return null}}
const fileURL=v=>{const s=validURL(v,"upload.wikimedia.org");return s&&new URL(s).pathname.startsWith("/wikipedia/commons/")?s:null};
function safeLicense(name,url,author){
 const u=validURL(url,"creativecommons.org");if(!u)return null;const p=new URL(u).pathname;
 if(/^\/publicdomain\/(zero|mark)\/1\.0\/?$/.test(p))return {...(/zero/.test(p)?{license:"CC0 1.0"}:{license:"Public Domain"}),licenseURL:u};
 if(/^\/licenses\/by\/(1\.0|2\.0|2\.5|3\.0|4\.0)\/?$/.test(p)&&author)return {license:plain(name,30)||"CC BY",licenseURL:u};
 return null;
}
async function request(url){const r=await fetch(url,{headers:{"User-Agent":agent,"Accept":"application/json"},signal:AbortSignal.timeout(10000),redirect:"error"});if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();if(d.error)throw Error("Пошук тимчасово недоступний");return d}
async function photos(q){
 const p=new URLSearchParams({q,license:"cc0,pdm,by",page_size:"20",source:"wikimedia"});
 const d=await request("https://api.openverse.org/v1/images/?"+p);
 return (d.results||[]).flatMap((x,index)=>{
  const url=fileURL(x.url),page=validURL(x.foreign_landing_url,"commons.wikimedia.org"),author=plain(x.creator,160),title=plain(x.title,160);
  const lic=safeLicense(x.license==="by"?"CC BY "+x.license_version:x.license,x.license_url,author);
  if(!url||!page||!lic||x.mature||!title||unsafe.test(title)||!/^\.(jpg|jpeg|png|webp)$/i.test(new URL(url).pathname.match(/\.[^.]+$/)?.[0]||"")||Number(x.filesize)>16*1024*1024||Number(x.width)<600||Number(x.height)<350)return [];
  return [{id:String(x.id),kind:"image",title,author,url,page,...lic,width:Number(x.width)||0,height:Number(x.height)||0,score:100-index*4+(x.width>=1200?5:0)}];
 });
}
async function videos(q){
 const p=new URLSearchParams({action:"query",format:"json",formatversion:"2",generator:"search",gsrnamespace:"6",gsrlimit:"10",gsrsearch:q+" filetype:video",prop:"imageinfo",iiprop:"url|mime|size|extmetadata"});
 const d=await request("https://commons.wikimedia.org/w/api.php?"+p);
 return (d.query?.pages||[]).flatMap((x,index)=>{
  const i=x.imageinfo?.[0],m=i?.extmetadata||{},author=plain(m.Artist?.value,160),title=plain(x.title?.replace(/^File:/,""),160);
  if(!i||!/^video\/(webm|mp4)$/.test(i.mime)||!i.size||i.size>25*1024*1024||i.width<480||unsafe.test(title)||!title||unsafe.test(plain(m.ImageDescription?.value,200)))return [];
  const url=fileURL(i.url),page=validURL(i.descriptionurl,"commons.wikimedia.org"),lic=safeLicense(m.LicenseShortName?.value,m.LicenseUrl?.value,author);
  return url&&page&&lic?[{id:String(x.pageid),kind:"video",title,author,url,page,...lic,width:i.width,height:i.height,score:100-index*4}]:[];
 });
}
export async function onRequestGet({request:incoming}){const q=plain(new URL(incoming.url).searchParams.get("q"),100);if(q.length<3||unsafe.test(q))return Response.json({items:[],message:"Тема потребує окремої редакційної перевірки."});
 const out=await Promise.allSettled([photos(q),videos(q)]);const items=out.flatMap(x=>x.status==="fulfilled"?x.value:[]).sort((a,b)=>b.score-a.score).slice(0,12);
 return Response.json({items,partial:out.some(x=>x.status==="rejected"),message:items.length?"":out.every(x=>x.status==="rejected")?"Пошук медіа тимчасово недоступний.":"Не знайдено дозволених матеріалів."});
}
