"use strict";
let mediaScenes=[],mediaBusy=false,mediaVersion=0,sceneCreditURL=null,lastScene=-1;
const risky=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror/i;
const mappings=[[/зеленськ|зеленськ/i,"Volodymyr Zelenskyy"],[/нов[аої] зеланд/i,"New Zealand"],[/австралі/i,"Australia Sydney"],[/нов(ий|ого|оріч)|салют|феєрверк/i,"New Year celebration"],[/україн/i,"Ukraine"],[/польщ|польськ/i,"Poland"],[/німеччин|німецьк/i,"Germany"],[/франці|француз/i,"France"],[/сша|американ|трамп/i,"United States"],[/кита[йю]|китайськ/i,"China"],[/євросоюз|європейськ/i,"European Union"],[/економ|ринк|бірж|акці|нафт/i,"stock exchange economy"],[/зимов|сніг/i,"winter"],[/виплат|пенсі|соціальн/i,"public services"],[/кіно|фільм/i,"cinema"],[/медицин|лікарн/i,"hospital"],[/виставк|музе/i,"museum"],[/освіт|університет/i,"university"]];
const stopWords=new Set("про для було була були буде свою свого після перед також цього сьогодні повідомив повідомила повідомляє заявив заявила який яка яких через щодо разом такий таке вони його вона ними яких нового новини Україна України Next Update вітаємо рік року день".toLowerCase().split(" "));
function keyword(text){if(risky.test(text))return "";const matched=mappings.filter(([rx])=>rx.test(text)).slice(0,2).map(([,s])=>s);if(matched.length)return [...new Set(matched)].join(" ");return (text.match(/[\p{L}][\p{L}'’\-]{3,}/gu)||[]).filter(w=>!stopWords.has(w.toLowerCase())).slice(0,4).join(" ")}
function planScenes(){
 const parts=split($("script").value);if(!parts.length)return [];
 const count=Math.min(5,Math.max(1,Math.ceil(parts.length/2)));
 const out=[];for(let i=0;i<count;i++){const from=Math.floor(i*parts.length/count),to=Math.floor((i+1)*parts.length/count),text=parts.slice(from,to).join(" ");out.push({from,to,parts:parts.length,text,query:keyword(text),choices:[],selected:-1,asset:null,objectURL:null,note:""})}return out
}
function releaseScene(s){if(s.asset?.tagName==="VIDEO")s.asset.pause();if(s.objectURL)URL.revokeObjectURL(s.objectURL);s.asset=null;s.objectURL=null}
function hasAutoMedia(){return mediaScenes.some(s=>s.asset)}
function autoMediaApproved(){return !hasAutoMedia()||$("mediaReview").checked}
function invalidateAutoMedia(){if(mediaBusy)return;clearMediaScenes()}
function clearMediaScenes(){mediaVersion++;for(const s of mediaScenes)releaseScene(s);mediaScenes=[];lastScene=-1;$("mediaReview").checked=false;$("autoScenes").hidden=true;$("autoOptions").hidden=true;if(sceneCreditURL)URL.revokeObjectURL(sceneCreditURL);sceneCreditURL=null;$("mediaCredits").hidden=true;resetOutput();buttons();draw(0)}
function mediaControls(){if(!$("autoMedia"))return;$("autoMedia").disabled=busy||running||mediaBusy||!$("script").value.trim();for(const id of ["clearScenes","mediaReview"])$(id).disabled=busy||running||mediaBusy;for(const b of $("autoScenes").querySelectorAll("button"))b.disabled=busy||running||mediaBusy||b.dataset.unavailable==="true"}
function sceneCardList(){
 const list=$("autoScenes");list.replaceChildren();list.hidden=!mediaScenes.length;$("autoOptions").hidden=!mediaScenes.length;
 mediaScenes.forEach((s,i)=>{const card=document.createElement("div");card.className="scene-card";const item=s.choices[s.selected];
 let thumb;
 if(s.asset?.tagName==="IMG"){thumb=document.createElement("img");thumb.src=s.objectURL;thumb.alt="Ілюстративний кадр"}
 else if(s.asset?.tagName==="VIDEO"){thumb=document.createElement("video");thumb.src=s.objectURL;thumb.muted=true;thumb.playsInline=true;thumb.preload="metadata"}
 else{thumb=document.createElement("div");thumb.className="scene-thumb";thumb.textContent="Графіка"}
 const body=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small");title.textContent="Сцена "+(i+1)+" · "+(item?.title||s.query||"Текстова графіка");meta.textContent=item?(item.kind==="video"?"Відео":"Фото")+" · "+item.license:s.note||"Без знайденого кадру";body.append(title,meta);
 if(item){const a=document.createElement("a");a.href=item.page;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Джерело · "+(item.author||"Public domain");body.append(a)}
 const controls=document.createElement("div");controls.className="scene-buttons";
 const next=document.createElement("button");next.textContent="Інший кадр";next.disabled=!s.choices.length;next.dataset.unavailable=String(!s.choices.length);next.onclick=async()=>{if(mediaBusy||running||busy)return;mediaBusy=true;buttons();try{await pickScene(s,(s.selected+1+s.choices.length)%s.choices.length);$("mediaReview").checked=false;resetOutput();sceneCardList();draw(0)}finally{mediaBusy=false;buttons()}};
 const remove=document.createElement("button");remove.textContent="Без кадру";remove.onclick=()=>{if(mediaBusy||running||busy)return;releaseScene(s);s.selected=-1;$("mediaReview").checked=false;resetOutput();sceneCardList();draw(0);buttons()};controls.append(next,remove);body.append(controls);card.append(thumb,body);list.append(card)});
 if(sceneCreditURL)URL.revokeObjectURL(sceneCreditURL);const credits=mediaScenes.flatMap((s,i)=>{const x=s.choices[s.selected];return s.asset&&x?["Сцена "+(i+1)+": "+x.title+"\nАвтор: "+(x.author||"Не зазначено")+"\nЛіцензія: "+x.license+" "+x.licenseURL+"\nДжерело: "+x.page+"\nЗміни: обрізання кадру, анімація, монтаж; вихідний звук вимкнено. Кадр ілюстративний."]:[]});if(credits.length){sceneCreditURL=URL.createObjectURL(new Blob([credits.join("\n\n")],{type:"text/plain;charset=utf-8"}));$("mediaCredits").href=sceneCreditURL;$("mediaCredits").hidden=false}else{$("mediaCredits").hidden=true;sceneCreditURL=null}
 mediaControls();
}
async function downloadAsset(item){
 const u=new URL(item.url);if(u.protocol!=="https:"||u.hostname!=="upload.wikimedia.org"||!u.pathname.startsWith("/wikipedia/commons/"))throw Error("Некоректне джерело");
 const cap=item.kind==="video"?25*1024*1024:16*1024*1024;
 const r=await fetch(u,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(25000)});if(!r.ok||Number(r.headers.get("content-length"))>cap)throw Error("Файл недоступний або завеликий");
 const type=(r.headers.get("content-type")||"").split(";")[0];if(item.kind==="video"?!/^video\/(mp4|webm)$/.test(type):!/^image\/(jpeg|png|webp)$/.test(type))throw Error("Непідтримуваний формат");
 const reader=r.body?.getReader();let blob;if(reader){const chunks=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>cap){await reader.cancel();throw Error("Файл завеликий")}chunks.push(value)}blob=new Blob(chunks,{type})}else{blob=await r.blob();if(blob.size>cap)throw Error("Файл завеликий")}
 const url=URL.createObjectURL(blob);try{const element=item.kind==="video"?document.createElement("video"):new Image();if(item.kind==="video"){element.muted=true;element.loop=true;element.playsInline=true;element.preload="auto";await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error("Не вдалося відкрити відео")),12000);element.onloadeddata=()=>{clearTimeout(timer);ok()};element.onerror=()=>{clearTimeout(timer);no(Error("Відео не підтримується"))};element.src=url})}else{element.src=url;await element.decode()}return {element,url}}catch(e){URL.revokeObjectURL(url);throw e}
}
async function pickScene(s,start=0){releaseScene(s);s.selected=-1;for(let j=0;j<Math.min(3,s.choices.length);j++){const ix=(start+j)%s.choices.length;try{const a=await downloadAsset(s.choices[ix]);s.asset=a.element;s.objectURL=a.url;s.selected=ix;return}catch{}}s.note="Файл недоступний · використано графіку"}
$("autoMedia").onclick=async()=>{
 if(mediaBusy||busy||running)return;const plan=planScenes();if(!plan.length){say("Додай сценарій.");return}clearMediaScenes();if(visual)removeVisual();mediaBusy=true;const version=++mediaVersion;mediaScenes=plan;$("mediaReview").checked=false;buttons();sceneCardList();let usedVideo=false;const used=new Set();
 try{for(let i=0;i<plan.length;i++){
  const s=plan[i];task("Автоматичний монтаж",100*i/plan.length,"Пошук кадру "+(i+1)+"/"+plan.length+" · "+(s.query||"Графіка"));
  if(!s.query){s.note="Графіка · тема потребує перевірки";continue}
  try{const r=await fetch("/api/media?q="+encodeURIComponent(s.query),{signal:AbortSignal.timeout(20000)}),d=await r.json();if(version!==mediaVersion)return;if(!r.ok)throw Error("Пошук недоступний");s.choices=(d.items||[]).filter(x=>!used.has(x.url));if(!usedVideo){s.choices.sort((a,b)=>(b.kind==="video")-(a.kind==="video"))}
   if(s.choices.length){task("Автоматичний монтаж",100*(i+.45)/plan.length,"Завантаження кадру "+(i+1)+"/"+plan.length);await pickScene(s);const picked=s.choices[s.selected];if(picked){used.add(picked.url);usedVideo ||= picked.kind==="video"}}else s.note=d.message||"Не знайдено дозволених матеріалів";
  }catch{s.note="Пошук недоступний · використано графіку"}sceneCardList();draw(0);
 }const count=plan.filter(s=>s.asset).length;task("Монтаж підготовлено",100,count+" / "+plan.length+" сцен з медіа · перевір кадри перед експортом","done");say("Потрібно перевірити відповідність ілюстрацій та зберегти файл авторства. Для інших сцен використано графіку.");resetOutput();
 }finally{mediaBusy=false;buttons();sceneCardList();draw(0)}
};
$("clearScenes").onclick=clearMediaScenes;$("mediaReview").onchange=buttons;
function sceneAt(t){if(!mediaScenes.length)return null;let index=0,prev=0;
 if(clips.length===mediaScenes[0].parts&&clips.length>1){let acc=0;for(let j=0;j<clips.length;j++){const next=acc+clips[j].duration;if(t<next||j===clips.length-1){index=j;prev=acc;break}acc=next}}
 else{index=Math.floor((total?Math.min(.99999,t/total):0)*mediaScenes[0].parts)}
 const ix=Math.max(0,mediaScenes.findIndex(s=>index>=s.from&&index<s.to));const s=mediaScenes[ix];let start=0,end=0;if(clips.length===s.parts&&clips.length>1){start=clips.slice(0,s.from).reduce((a,c)=>a+c.duration,0);end=start+clips.slice(s.from,s.to).reduce((a,c)=>a+c.duration,0)}else{start=total*s.from/s.parts;end=total*s.to/s.parts}return {scene:s,ix,local:Math.max(0,t-start),duration:Math.max(1,end-start)}
}
function drawAutoBackdrop(t,w,h){const info=sceneAt(t);if(!info)return null;const {scene:s,ix,local,duration}=info;const area=h>w?h*.51:h*.7;
 if(lastScene!==ix){for(const x of mediaScenes)if(x.asset?.tagName==="VIDEO")x.asset.pause();lastScene=ix;if(running&&s.asset?.tagName==="VIDEO"){s.asset.currentTime=0;s.asset.play().catch(()=>{})}}
 if(running&&s.asset?.tagName==="VIDEO"&&s.asset.paused)s.asset.play().catch(()=>{});
 if(s.asset){const alpha=ix===0?.85+Math.min(.15,local*.4):Math.min(1,local/.45);const old=mediaScenes[ix-1];if(old?.asset&&alpha<1)cover(old.asset,0,0,w,area);ctx.save();ctx.globalAlpha=alpha;ctx.translate(w/2,area/2);const zoom=1+Math.min(.14,.08*local/duration);ctx.scale(zoom,zoom);cover(s.asset,-w/2,-area/2,w,area);ctx.restore();const fade=ctx.createLinearGradient(0,0,0,area);fade.addColorStop(0,"#101216aa");fade.addColorStop(.6,"#10121600");fade.addColorStop(1,"#101216");ctx.fillStyle=fade;ctx.fillRect(0,0,w,area);const item=s.choices[s.selected];ctx.fillStyle="#101216c9";ctx.fillRect(38,88,w-76,48);ctx.fillStyle="#fff";ctx.font="600 15px system-ui";ctx.fillText("ІЛЮСТРАТИВНІ КАДРИ",48,107);ctx.font="500 13px system-ui";const credit=(item?.author||"Wikimedia Commons")+" · "+(item?.license||"");ctx.fillText(credit.slice(0,85),48,126,w-96);}
 return info
}
function stopAutoPlayback(){for(const s of mediaScenes)if(s.asset?.tagName==="VIDEO")s.asset.pause();lastScene=-1}
mediaControls();
