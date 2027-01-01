"use strict";
let mediaScenes=[],mediaBusy=false,mediaVersion=0,sceneCreditURL=null,lastScene=-1;
const risky=/вибух|обстріл|бомб|терор|теракт|збро|ракет|дрон|бойов|фронт|боєприп|вбив|загину|загиб|розстріл|штурм|напад|атака|weapon|attack|missile|drone|shooting|bomb|military|killed|terror/i;
const mappings=[[/зеленськ|зеленськ/i,"Volodymyr Zelenskyy"],[/нов[аої] зеланд/i,"New Zealand"],[/австралі/i,"Australia Sydney"],[/нов(ий|ого|оріч)|салют|феєрверк/i,"New Year celebration"],[/україн/i,"Ukraine"],[/польщ|польськ/i,"Poland"],[/німеччин|німецьк/i,"Germany"],[/франці|француз/i,"France"],[/сша|американ|трамп/i,"United States"],[/кита[йю]|китайськ/i,"China"],[/євросоюз|європейськ/i,"European Union"],[/економ|ринк|бірж|акці|нафт/i,"stock exchange economy"],[/зимов|сніг/i,"winter"],[/виплат|пенсі|соціальн/i,"public services"],[/кіно|фільм/i,"cinema"],[/медицин|лікарн/i,"hospital"],[/виставк|музе/i,"museum"],[/освіт|університет/i,"university"]];
const stopWords=new Set("про для було була були буде свою свого після перед також цього сьогодні повідомив повідомила повідомляє заявив заявила який яка яких через щодо разом такий таке вони його вона ними яких нового новини Україна України Next Update вітаємо рік року день".toLowerCase().split(" "));
const topics=[
 [/полон|невол|повернул.{0,30}захисник/i,["Ukraine homecoming","Ukraine family reunion","Ukraine humanitarian aid"]],
 [/тимчасов.{0,30}захист|біженц|міграц/i,["United States immigration","US government building","United States"]],
 [/бюро розслідувань|сухачов|ДБР/i,["State Bureau of Investigation Ukraine","Kyiv government building","Kyiv"]],
 [/перемир|припинення вогню/i,["Ukraine peace diplomacy","Kyiv city"]],
 [/зеленськ/i,["Volodymyr Zelenskyy","Office of the President of Ukraine","Kyiv"]],
 [/нов(ий|ого|оріч)|салют|феєрверк/i,["New Year celebration Ukraine","New Year celebration","Kyiv winter"]]
];
function keywords(text){
 if(risky.test(text))return [];
 const ranked=topics.find(([rx])=>rx.test(text));if(ranked)return ranked[1];
 const matched=mappings.filter(([rx])=>rx.test(text)).slice(0,2).map(([,s])=>s);
 if(matched.length)return [...new Set([matched.join(" "),...matched])];
 const words=(text.match(/[\p{L}][\p{L}'’\-]{3,}/gu)||[]).filter(w=>!stopWords.has(w.toLowerCase()));
 return [...new Set([words.slice(0,4).join(" "),words.slice(0,2).join(" ")])].filter(q=>q.length>=3);
}
function keyword(text){return keywords(text)[0]||""}
function planScenes(){
 const script=$("script").value,parts=split(script);if(!parts.length)return [];
 // Paragraphs are editorial stories; keep those boundaries when possible.
 const groups=script.split(/\n+/).flatMap(p=>{const x=split(p);return x.length?[x]:[]});
 let ranges=[],offset=0;
 for(const group of groups){ranges.push([offset,offset+group.length]);offset+=group.length}
 if(groups.length<2||offset!==parts.length){ranges=[];const count=Math.min(5,Math.max(1,Math.ceil(parts.length/2)));for(let i=0;i<count;i++)ranges.push([Math.floor(i*parts.length/count),Math.floor((i+1)*parts.length/count)])}
 // Intro/outro or small adjacent paragraphs are kept together only when there are more than seven scenes.
 while(ranges.length>7){let k=0;for(let i=1;i<ranges.length-1;i++)if(ranges[i+1][1]-ranges[i][0]<ranges[k+1][1]-ranges[k][0])k=i;ranges.splice(k,2,[ranges[k][0],ranges[k+1][1]])}
 return ranges.map(([from,to])=>{const text=parts.slice(from,to).join(" "),queries=keywords(text);return {from,to,parts:parts.length,text,query:queries[0]||"",queries,reviewOnly:risky.test(text),choices:[],selected:-1,asset:null,objectURL:null,note:""}});
}
function releaseScene(s){if(s.asset?.tagName==="VIDEO")s.asset.pause();if(s.objectURL)URL.revokeObjectURL(s.objectURL);s.asset=null;s.objectURL=null}
function hasAutoMedia(){return mediaScenes.some(s=>s.asset)}
function autoMediaApproved(){return !hasAutoMedia()||$("mediaReview").checked}
function invalidateAutoMedia(){if(mediaBusy)return;clearMediaScenes()}
function clearMediaScenes(){mediaVersion++;for(const s of mediaScenes)releaseScene(s);mediaScenes=[];lastScene=-1;$("mediaReview").checked=false;$("autoScenes").hidden=true;$("autoOptions").hidden=true;if(sceneCreditURL)URL.revokeObjectURL(sceneCreditURL);sceneCreditURL=null;$("mediaCredits").hidden=true;resetOutput();buttons();draw(0)}
function mediaControls(){if(!$("autoMedia"))return;$("autoMedia").disabled=busy||running||mediaBusy||!$("script").value.trim();for(const id of ["clearScenes","mediaReview","mediaMode"])$(id).disabled=busy||running||mediaBusy;for(const b of $("autoScenes").querySelectorAll("button,input"))b.disabled=busy||running||mediaBusy||b.dataset.unavailable==="true"}
function sceneCardList(){
 const list=$("autoScenes");list.replaceChildren();list.hidden=!mediaScenes.length;$("autoOptions").hidden=!mediaScenes.length;
 mediaScenes.forEach((s,i)=>{const card=document.createElement("div");card.className="scene-card";const item=s.choices[s.selected];
 let thumb;
 if(s.asset?.tagName==="IMG"){thumb=document.createElement("img");thumb.src=s.objectURL;thumb.alt="Ілюстративний кадр"}
 else if(s.asset?.tagName==="VIDEO"){thumb=document.createElement("video");thumb.src=s.objectURL;thumb.muted=true;thumb.playsInline=true;thumb.preload="metadata"}
 else{thumb=document.createElement("div");thumb.className="scene-thumb";thumb.textContent="Графіка"}
 const body=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small");title.textContent="Сцена "+(i+1)+" · "+(item?.title||s.query||"Текстова графіка");meta.textContent=item?(item.kind==="video"?"Відео":"Фото")+" · "+item.license+" · "+(item.source||""):s.note||"Без знайденого кадру";body.append(title,meta);
 if(item){const a=document.createElement("a");a.href=item.page;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Джерело · "+(item.author||"Public domain");body.append(a)}
 const controls=document.createElement("div");controls.className="scene-buttons";
 const next=document.createElement("button");next.textContent="Інший кадр";next.disabled=!s.choices.length;next.dataset.unavailable=String(!s.choices.length);next.onclick=async()=>{if(mediaBusy||running||busy)return;mediaBusy=true;buttons();try{await pickScene(s,(s.selected+1+s.choices.length)%s.choices.length);$("mediaReview").checked=false;resetOutput();sceneCardList();draw(0)}finally{mediaBusy=false;buttons()}};
 const remove=document.createElement("button");remove.textContent="Без кадру";remove.onclick=()=>{if(mediaBusy||running||busy)return;releaseScene(s);s.selected=-1;$("mediaReview").checked=false;resetOutput();sceneCardList();draw(0);buttons()};const query=document.createElement("input");query.type="text";query.maxLength=100;query.value=s.query;query.placeholder="Пошуковий запит";query.setAttribute("aria-label","Пошуковий запит для сцени "+(i+1));query.dataset.unavailable=String(s.reviewOnly);
 const retry=document.createElement("button");retry.textContent="Шукати знову";retry.dataset.unavailable=String(s.reviewOnly);retry.onclick=async()=>{if(mediaBusy||running||busy||s.reviewOnly)return;const q=query.value.trim();if(q.length<3||risky.test(q)){say("Введи безпечний пошуковий запит від 3 символів.");return}mediaBusy=true;buttons();try{releaseScene(s);s.query=q;s.queries=[q];s.choices=[];s.selected=-1;await searchScene(s,new Set(mediaScenes.filter(x=>x!==s).map(x=>x.choices[x.selected]?.page).filter(Boolean)),$("mediaMode").value);$("mediaReview").checked=false;resetOutput();mountStatus();sceneCardList();draw(0)}finally{mediaBusy=false;buttons()}};
 controls.append(next,remove,retry);body.append(query,controls);card.append(thumb,body);list.append(card)});
 if(sceneCreditURL)URL.revokeObjectURL(sceneCreditURL);const credits=mediaScenes.flatMap((s,i)=>{const x=s.choices[s.selected];return s.asset&&x?["Сцена "+(i+1)+": "+x.title+"\nАвтор: "+(x.author||"Не зазначено")+"\nЛіцензія: "+x.license+" "+x.licenseURL+"\nПровайдер: "+(x.source||"")+"\nДжерело: "+x.page+"\nЗміни: обрізання кадру, анімація, монтаж; вихідний звук вимкнено. Кадр ілюстративний."]:[]});if(credits.length){sceneCreditURL=URL.createObjectURL(new Blob([credits.join("\n\n")],{type:"text/plain;charset=utf-8"}));$("mediaCredits").href=sceneCreditURL;$("mediaCredits").hidden=false}else{$("mediaCredits").hidden=true;sceneCreditURL=null}
 mediaControls();
}
async function downloadAsset(item){
 const u=new URL(item.url);if(u.protocol!=="https:"||u.username||u.password)throw Error("Некоректне джерело");
 const cap=item.kind==="video"?25*1024*1024:16*1024*1024;
 const r=await fetch("/api/media?asset="+encodeURIComponent(u.href),{redirect:"error",signal:AbortSignal.timeout(30000)});if(!r.ok||Number(r.headers.get("content-length"))>cap)throw Error("Файл недоступний або завеликий");
 const type=(r.headers.get("content-type")||"").split(";")[0];if(item.kind==="video"?!/^video\/(mp4|webm)$/.test(type):!/^image\/(jpeg|png|webp)$/.test(type))throw Error("Непідтримуваний формат");
 const reader=r.body?.getReader();let blob;if(reader){const chunks=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>cap){await reader.cancel();throw Error("Файл завеликий")}chunks.push(value)}blob=new Blob(chunks,{type})}else{blob=await r.blob();if(blob.size>cap)throw Error("Файл завеликий")}
 const url=URL.createObjectURL(blob);try{const element=item.kind==="video"?document.createElement("video"):new Image();if(item.kind==="video"){element.muted=true;element.loop=true;element.playsInline=true;element.preload="auto";await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error("Не вдалося відкрити відео")),12000);element.onloadeddata=()=>{clearTimeout(timer);ok()};element.onerror=()=>{clearTimeout(timer);no(Error("Відео не підтримується"))};element.src=url})}else{element.src=url;await element.decode()}return {element,url}}catch(e){URL.revokeObjectURL(url);throw e}
}
async function pickScene(s,start=0){releaseScene(s);s.selected=-1;for(let j=0;j<Math.min(3,s.choices.length);j++){const ix=(start+j)%s.choices.length;try{const a=await downloadAsset(s.choices[ix]);s.asset=a.element;s.objectURL=a.url;s.selected=ix;return}catch{}}s.note="Файл недоступний · використано графіку"}
async function searchScene(s,used,mode,progress=()=>{}){
 if(s.reviewOnly||!s.query){s.note="Графіка · тема потребує перевірки";return}
 for(const q of [...new Set(s.queries||[s.query])].slice(0,3)){
  progress(q);try{
   const r=await fetch("/api/media?mode="+encodeURIComponent(mode)+"&q="+encodeURIComponent(q),{signal:AbortSignal.timeout(36000)}),d=await r.json();if(!r.ok)throw Error("Пошук недоступний");
   const eligible=(d.items||[]).filter(x=>!used.has(x.page)&&(mode==="mixed"||x.kind===mode));
   if(mode==="mixed"){const picked=mediaScenes.filter(x=>x.asset).map(x=>x.choices[x.selected]?.kind);const preferVideo=picked.filter(k=>k==="video").length<=picked.filter(k=>k==="image").length;eligible.sort((a,b)=>preferVideo?(b.kind==="video")-(a.kind==="video"):(b.kind==="image")-(a.kind==="image"))}
   if(eligible.length){s.query=q;s.choices=eligible;await pickScene(s);if(s.asset){s.note="";return}}
   else s.note=d.message||"Не знайдено дозволених матеріалів";
  }catch{s.note="Пошук недоступний · використано графіку"}
 }
}
function mountStatus(){
 const count=mediaScenes.filter(s=>s.asset).length,n=mediaScenes.length;
 task(count===0?"Медіа не знайдено":count<n?"Монтаж частково підготовлено":"Монтаж підготовлено",count?100*count/n:0,count+" / "+n+" сцен з медіа · "+(count<n?"решта — графіка; можна повторити пошук":"перевір кадри перед експортом"),count?"done":"error");
}
$("autoMedia").onclick=async()=>{
 if(mediaBusy||busy||running)return;const plan=planScenes();if(!plan.length){say("Додай сценарій.");return}clearMediaScenes();if(visual)removeVisual();mediaBusy=true;const version=++mediaVersion;mediaScenes=plan;$("mediaReview").checked=false;buttons();sceneCardList();const used=new Set(),mode=$("mediaMode").value;
 try{for(let i=0;i<plan.length;i++){
  const s=plan[i];task("Автоматичний монтаж",100*i/plan.length,"Пошук кадру "+(i+1)+"/"+plan.length+" · "+(s.query||"Графіка"));
  await searchScene(s,used,mode,q=>task("Автоматичний монтаж",100*i/plan.length,"Сцена "+(i+1)+"/"+plan.length+" · "+q));
  if(version!==mediaVersion)return;const picked=s.choices[s.selected];if(picked)used.add(picked.page);sceneCardList();draw(0);
 }mountStatus();say("Перевір відповідність ілюстрацій та збережи файл авторства. Для сцен без медіа використано графіку.");resetOutput();
 }finally{mediaBusy=false;buttons();sceneCardList();draw(0)}
};
$("mediaMode").onchange=()=>{if(mediaScenes.length)clearMediaScenes()};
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

async function loadMediaProviders(){const el=$("mediaProviders");if(!el)return;try{const r=await fetch("/api/media?providers=1",{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();if(!Array.isArray(d.providers))throw Error();const active=d.providers.filter(x=>x.enabled).map(x=>x.name),off=d.providers.filter(x=>!x.enabled).map(x=>x.name);el.textContent="Джерела підключено: "+active.join(", ")+(off.length?". Потрібен ключ: "+off.join(", "):"")+". Наявність кадрів перевіряється під час пошуку."}catch{el.textContent="Не вдалося перевірити налаштування джерел."}}
loadMediaProviders();
