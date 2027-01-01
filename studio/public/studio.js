"use strict";
const $=id=>document.getElementById(id), canvas=$("canvas"),ctx=canvas.getContext("2d");
let news=[],selected=null,clips=[],segments=[],total=0,audioCtx,visual=null,visualURL=null,visualBlob=null,outputURL=null,busy=false,running=false,stopRequested=false,activeSources=[],raf=0,recorder=null,worker=null,workerPending=null,workerSeq=0,sampleSource=null,sampleStop=null,voiceBusy=false;
let renderScale=1,actualVoice="",exportSession=null;
let movaReady=false,movaChecking=false,movaController=null,movaCancelling=false;
const movaURL="http://127.0.0.1:8765";
let elevenReady=false,elevenChecking=false,elevenController=null;let ostapReady=false,ostapChecking=false,ostapController=null,cloudCancelled=false;
const voiceIsOstap=()=>$("voice").value==="ostap";
const cloudVoice=()=>voiceIsEleven()||voiceIsOstap();
const voiceIsEleven=()=>["george","maks"].includes($("voice").value);
const elevenVoiceName=()=>($("voice").value==="george"?"Георгій (George)":"Макс Цукренко");
const elevenHeaders=()=>({"X-Studio-Owner-Token":$("elevenOwnerToken").value});
const voiceIsMova=()=>$("voice").value==="mykyta";
const voiceAllowed=()=>voiceIsOstap()?ostapReady:voiceIsEleven()?(elevenReady||ostapReady):voiceIsMova()?(movaReady&&!movaCancelling):$("modelTerms").checked;
const voiceName=()=>actualVoice||(voiceIsOstap()?"Остап":voiceIsEleven()?elevenVoiceName():voiceIsMova()?"Микита":$("voice").value);
const movaHeaders=()=>({Authorization:"Bearer "+$("movaToken").value.trim()});
const clock=s=>Math.floor(s/60).toString().padStart(2,"0")+":"+Math.floor(s%60).toString().padStart(2,"0");
const say=s=>{$("message").textContent=s};
function state(s){$("state").textContent=s}
let taskStarted=0,taskTicker=0;
function task(stage,percent,detail="",kind="working"){
 const box=$("taskbar"),bar=$("taskprogress"),label=$("taskstage"),num=$("taskpercent"),info=$("taskdetail"),elapsed=$("taskelapsed");
 const wasWorking=box.dataset.kind==="working"&&!box.hidden;
 if(kind==="working"&&!wasWorking){taskStarted=Date.now();clearInterval(taskTicker);taskTicker=setInterval(()=>{if(elapsed)elapsed.textContent="Минуло "+clock((Date.now()-taskStarted)/1000)},1000)}
 box.hidden=false;box.dataset.kind=kind;
 if(label.textContent!==stage)label.textContent=stage;
 const valid=typeof percent==="number"&&Number.isFinite(percent);
 if(valid){const v=Math.round(Math.max(0,Math.min(100,percent)));bar.value=v;num.textContent=v+"%"}
 else {bar.removeAttribute("value");num.textContent="…"}
 if(info.textContent!==detail)info.textContent=detail;
 if(elapsed)elapsed.textContent=taskStarted?"Минуло "+clock((Date.now()-taskStarted)/1000):"";
 if(kind!=="working"){clearInterval(taskTicker);taskTicker=0}
}
function taskError(detail){task("Завдання не завершено",0,detail,"error")}
function mediaWorking(){return typeof hasAutoMedia==="function"&&typeof mediaBusy!=="undefined"&&mediaBusy}function buttons(){const autoBusy=mediaWorking(),ready=clips.length>0&&!busy&&!running&&!autoBusy;$("speak").disabled=busy||running||autoBusy||!$("script").value.trim()||!voiceAllowed();$("sample").disabled=busy||running||autoBusy||!voiceAllowed();$("cancelVoice").hidden=!voiceBusy;$("play").disabled=busy||running||autoBusy||!(clips.length||$("script").value.trim()||visual);$("render").disabled=!ready||!$("verified").checked||(visual&&!$("rights").checked)||(typeof autoMediaApproved==="function"&&!autoMediaApproved());$("stop").disabled=!running;for(const id of ["title","script","format","videoStyle","voice","quality","speed","modelTerms","media","audio","subs","rights","verified","manual","remove"])$(id).disabled=busy||running||autoBusy||(id==="remove"&&!visual);$("refresh").disabled=busy||running||autoBusy;$("movaPanel").hidden=!voiceIsMova();$("ostapPanel").hidden=!voiceIsOstap();$("ostapCheck").disabled=busy||running||autoBusy||ostapChecking;$("elevenPanel").hidden=!voiceIsEleven();$("supertonicTerms").hidden=voiceIsMova()||cloudVoice();$("supertonicHint").hidden=voiceIsMova()||cloudVoice();$("voiceControls").hidden=voiceIsMova()||cloudVoice();$("elevenCheck").disabled=busy||running||autoBusy||elevenChecking;$("elevenOwnerToken").disabled=busy||running||autoBusy||elevenChecking;
for(const id of ["movaToken","movaCheck"])$(id).disabled=busy||running||autoBusy||movaChecking;
$("movaCheck").disabled||=!$("movaToken").value.trim();
$("voice").disabled||=movaChecking||movaCancelling||elevenChecking||ostapChecking;
$("movaToken").disabled||=movaCancelling;
$("movaCheck").disabled||=movaCancelling;
$("movaCancel").disabled=movaChecking||movaCancelling||running||!$("movaToken").value.trim();
$("cancelVoice").disabled=movaCancelling;
if(typeof mediaControls==="function")mediaControls();if(typeof updateHistoryControls==="function")updateHistoryControls()}
function resetOutput(){if(typeof historyInvalidateOutput==="function")historyInvalidateOutput();if(outputURL){if(typeof releaseDownloadURL==="function")releaseDownloadURL(outputURL);else URL.revokeObjectURL(outputURL)}outputURL=null;$("download").hidden=true}
function resetAudio(){actualVoice="";if(typeof historyResetAudio==="function")historyResetAudio();clips=[];segments=[];total=0;$("duration").textContent="—";$("progress").value=0;$("clock").textContent="00:00";resetOutput();state("Чернетка");draw(0);buttons()}
function edit(){if(typeof historyNewProject==="function")historyNewProject(); $("count").textContent=$("script").value.length+" / 1800";$("verified").checked=false;resetAudio();if(typeof invalidateAutoMedia==="function")invalidateAutoMedia() }
function split(s){const out=[];for(const sentence of (s.trim().match(/[^.!?…\n]+[.!?…]*|[^\n]+/gu)||[])){let words=sentence.trim().split(/\s+/),line="";for(const word of words){if(line&&line.length+word.length>135){out.push(line);line=""}line+=(line?" ":"")+word}if(line)out.push(line)}return out}
function textLines(t,max,w,weight,size){ctx.font=weight+" "+size+"px system-ui, sans-serif";const lines=[];let line="";for(const word of String(t).split(/\s+/)){const n=line?line+" "+word:word;if(ctx.measureText(n).width>w&&line){lines.push(line);line=word}else line=n}if(line)lines.push(line);if(lines.length>max){lines.length=max;let l=lines[max-1];while(ctx.measureText(l+"…").width>w&&l.length)l=l.slice(0,-1);lines[max-1]=l+"…"}return lines}
function paintText(t,x,y,w,size,max,color,weight=700,step=1.16){const lines=textLines(t,max,w,weight,size);ctx.fillStyle=color;for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,y+i*size*step);return lines.length*size*step}
function easeText(t,d=.65){const x=Math.max(0,Math.min(1,t/d));return x*x*(3-2*x)}
function enterText(t,offset=22){const a=running?easeText(t):1;ctx.save();ctx.globalAlpha*=a;ctx.translate(0,offset*(1-a));return a}
function cover(img,x,y,w,h,target=ctx){const iw=img.videoWidth||img.naturalWidth||img.width,ih=img.videoHeight||img.naturalHeight||img.height;if(!iw||!ih)return;const ratio=Math.max(w/iw,h/ih),sw=w/ratio,sh=h/ratio;target.drawImage(img,(iw-sw)/2,(ih-sh)/2,sw,sh,x,y,w,h)}
let estimateKey=null,estimateCache=[];
function estimateParts(){const script=$("script").value;if(script!==estimateKey){estimateKey=script;estimateCache=split(script).map(text=>({text,duration:Math.max(1.6,text.trim().split(/\s+/).length*60/145)}))}return estimateCache}
function timelineDuration(){return total||estimateParts().reduce((n,x)=>n+x.duration,0)||((visual?.duration>0&&Number.isFinite(visual.duration))?Math.min(180,visual.duration):5)}
function timedCaption(t){const parts=clips.length?clips.map((c,i)=>({text:segments[i]||"",duration:c.duration})):estimateParts();let start=0;for(let i=0;i<parts.length;i++){const p=parts[i];if(t<start+p.duration||i===parts.length-1)return {...p,start};start+=p.duration}return {text:"",start:0,duration:5}}
function captionAt(t){if(!clips.length)return timedCaption(t).text;let p=0;for(let i=0;i<clips.length;i++){p+=clips[i].duration;if(t<p)return segments[i]||""}return segments.at(-1)||""}
function drawClassic(t=0){const w=canvas.width/renderScale,h=canvas.height/renderScale,vertical=h>w,p=vertical?42:52,scale=vertical?1:1.04;ctx.clearRect(0,0,w,h);ctx.fillStyle="#101216";ctx.fillRect(0,0,w,h);
let g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,"#262b34");g.addColorStop(1,"#121418");ctx.fillStyle=g;ctx.fillRect(0,0,w,h);const sceneInfo=!visual&&typeof drawAutoBackdrop==="function"?drawAutoBackdrop(t,w,h):null;if(sceneInfo?.scene.asset){}else if(visual){const area=vertical?h*.51:h*.7;cover(visual,0,0,w,area);const fade=ctx.createLinearGradient(0,0,0,area);fade.addColorStop(0,"#10121699");fade.addColorStop(.6,"#10121600");fade.addColorStop(1,"#101216");ctx.fillStyle=fade;ctx.fillRect(0,0,w,area)}else{ctx.save();ctx.translate(w*.76,h*.28);ctx.rotate(-.16);ctx.strokeStyle="#ff79572b";ctx.lineWidth=2;for(let i=0;i<7;i++){const a=80+i*47;ctx.strokeRect(-a/2,-a/2,a,a)}ctx.restore();ctx.strokeStyle="#ffffff0a";for(let i=0;i<w;i+=48){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,h);ctx.stroke()}ctx.font="900 "+(vertical?240:290)+"px system-ui";ctx.fillStyle="#ff79571b";ctx.fillText("↗",w*.38,h*.38)}
ctx.fillStyle="#ff7957";ctx.fillRect(p,36,33,33);ctx.fillStyle="#131518";ctx.font="900 26px system-ui";ctx.fillText("↗",p+4,62);ctx.fillStyle="#fff";ctx.font="800 25px system-ui";ctx.fillText("NEXT UPDATE",p+45,61);
let headerY=vertical?h*.49:h*.31;enterText(sceneInfo?.local??t);ctx.fillStyle="#ff7957";ctx.font="750 18px system-ui";ctx.fillText((selected?.category||"НОВИНИ").toLocaleUpperCase("uk"),p,headerY-20);const baseTitle=$("title").value.trim()||"Заголовок новини";const title=sceneInfo&&sceneInfo.ix>0?sceneInfo.scene.text.split(/\s+/).slice(0,10).join(" ")+(sceneInfo.scene.text.split(/\s+/).length>10?"…":""):baseTitle;paintText(title,p,headerY+34,w-p*2,44,vertical?5:3,"#f8f6f2",800);ctx.restore();
if($("subs").checked){const cap=captionAt(t)||(!clips.length?$("script").value.trim().split(/\s+/).slice(0,12).join(" "):"");if(cap){let size=vertical?34:29;const lines=textLines(cap,vertical?4:3,w-2*p-28,700,size);const boxH=lines.length*size*1.22+30;const y=h-100-boxH;ctx.fillStyle="#08090cdd";ctx.fillRect(p-7,y,w-2*p+14,boxH);ctx.fillStyle="#ff7957";ctx.fillRect(p-7,y,4,boxH);paintText(cap,p+10,y+size+4,w-2*p-28,size,vertical?4:3,"#fff",700,1.22)}}
ctx.fillStyle="#ff7957";ctx.fillRect(p,h-50,Math.max(3,(w-2*p)*(Math.min(1,t/timelineDuration()))),4);ctx.fillStyle="#a5a9b0";ctx.font="600 17px system-ui";ctx.fillText("nextupdate-b0q.pages.dev",p,h-20)}
// Short-form original layout: full-bleed footage, short captions, limited overlays.
function activeCaption(t){
 const part=timedCaption(t),words=part.text.trim().split(/\s+/).filter(Boolean);if(!words.length)return null;
 const weights=words.map(w=>Math.max(3,w.length)+(/[,.!?…]$/.test(w)?3:0)),sum=weights.reduce((a,b)=>a+b,0),pos=Math.max(0,Math.min(.99999,(t-part.start)/part.duration))*sum;
 let current=0,acc=0;for(let j=0;j<weights.length;j++){acc+=weights[j];if(pos<acc){current=j;break}}
 const from=Math.floor(current/5)*5;return {words:words.slice(from,from+5),current:current-from};
}
function drawShort(t=0){
 const w=canvas.width/renderScale,h=canvas.height/renderScale,vertical=h>w,p=vertical?36:48;ctx.clearRect(0,0,w,h);ctx.fillStyle="#101216";ctx.fillRect(0,0,w,h);
 const info=!visual&&typeof drawAutoBackdrop==="function"?drawAutoBackdrop(t,w,h,true):null;
 if(visual)cover(visual,0,0,w,h);
 if(!visual&&!info?.scene.asset){
  const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,"#202a35");g.addColorStop(.55,"#151a22");g.addColorStop(1,"#101217");ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="#ff79572b";ctx.lineWidth=2;const shift=(t*18)%60;for(let x=-h;x<w+h;x+=60){ctx.beginPath();ctx.moveTo(x+shift,0);ctx.lineTo(x-h*.45+shift,h);ctx.stroke()}
  const excerpt=(info?.scene.text||$("title").value||"").split(/\s+/).slice(0,10).join(" ");
  enterText(info?.local??t,28);ctx.fillStyle="#ff7957";ctx.fillRect(p,h*.28,56,6);paintText(excerpt,p,h*.28+65,w-2*p,vertical?52:45,4,"#fff",850,1.08);ctx.restore();
 }
 let fade=ctx.createLinearGradient(0,0,0,h);fade.addColorStop(0,"#0009");fade.addColorStop(.16,"#0000");fade.addColorStop(.52,"#0000");fade.addColorStop(1,"#000b");ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
 ctx.fillStyle="#ff7957";ctx.fillRect(p,36,32,32);ctx.fillStyle="#141619";ctx.font="900 25px system-ui";ctx.fillText("↗",p+4,61);ctx.fillStyle="#fff";ctx.font="800 25px system-ui";ctx.fillText("NEXT UPDATE",p+44,61);
 if(t<3&&$("title").value.trim()&&(visual||info?.scene.asset)){enterText(t,25);ctx.globalAlpha*=running?easeText(3-t,.55):1;const title=$("title").value.trim(),size=vertical?40:36;ctx.shadowColor="#000";ctx.shadowBlur=6;paintText(title,p,vertical?130:116,w-2*p,size,3,"#fff",850,1.1);ctx.restore()}
 if(info?.scene.asset&&info.ix>0&&info.local<Math.min(2.8,info.duration)&&running){
  const window=Math.min(2.8,info.duration),excerpt=info.scene.text.split(/\s+/).slice(0,8).join(" ")+(info.scene.text.split(/\s+/).length>8?"…":"");
  enterText(info.local,22);ctx.globalAlpha*=easeText(window-info.local,.45);ctx.shadowColor="#000";ctx.shadowBlur=7;ctx.fillStyle="#ff7957";ctx.fillRect(p,104,40,4);paintText(excerpt,p,vertical?160:154,w-2*p,vertical?35:32,2,"#fff",800,1.12);ctx.restore();
 }
 if($("subs").checked){const cap=activeCaption(t);if(cap){
  const size=vertical?44:37,max=w-2*p-24,space=10;ctx.font="850 "+size+"px system-ui";
  const lines=[];let line=[],lineW=0;for(let j=0;j<cap.words.length;j++){const word=cap.words[j],ww=ctx.measureText(word).width;if(line.length&&lineW+space+ww>max){lines.push(line);line=[];lineW=0}line.push({word,ww,j});lineW+=ww+(line.length>1?space:0)}if(line.length)lines.push(line);
  const base=h*(vertical?.74:.81)-(lines.length-1)*size*.62;for(let k=0;k<lines.length;k++){const l=lines[k],lw=l.reduce((n,x)=>n+x.ww,0)+space*(l.length-1),y=base+k*size*1.25;let x=(w-lw)/2;
   ctx.fillStyle="#080a0ddd";ctx.fillRect(x-14,y-size-7,lw+28,size*1.29);
   for(const word of l){ctx.fillStyle=word.j===cap.current?"#ff9b72":"#fff";ctx.fillText(word.word,x,y);x+=word.ww+space}
  }
 }}
 ctx.fillStyle="#ffffff35";ctx.fillRect(p,h-34,w-2*p,3);ctx.fillStyle="#ff7957";ctx.fillRect(p,h-34,(w-2*p)*(Math.min(1,t/timelineDuration())),3);
}
function setCanvasQuality(exporting){renderScale=exporting&&$("exportQuality")?.value!=="720"?1.5:1;const wide=$("format").value==="wide";canvas.width=(wide?1280:720)*renderScale;canvas.height=(wide?720:1280)*renderScale}
function draw(t=0){ctx.setTransform(renderScale,0,0,renderScale,0,0);if($("videoStyle")?.value==="classic")drawClassic(t);else drawShort(t)}
async function context(){if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();await audioCtx.resume();return audioCtx}
function loadFeed(){ $("feedstatus").textContent="Завантаження…";fetch("/api/news",{cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||"Стрічка недоступна");news=d.items||[];$("feedstatus").textContent=news.length?news.length+" доступних новин":"Поки немає матеріалів для відео.";showFeed()}).catch(e=>{$("feedstatus").textContent=e.message;news=[];showFeed()})}
function showFeed(){const q=$("search").value.toLocaleLowerCase("uk");$("feed").replaceChildren();for(const n of news.filter(i=>(i.title+" "+i.body).toLocaleLowerCase("uk").includes(q))){const b=document.createElement("button");b.className="news"+(selected?.id===n.id?" selected":"");const s=document.createElement("small");s.textContent=n.category+(n.sent?" · "+new Date(n.sent*1000).toLocaleTimeString("uk-UA",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Kyiv"}):"");b.append(s,document.createTextNode(n.title));b.onclick=()=>{if(busy||running||mediaWorking())return;selected=n;$("title").value=n.title;$("script").value=(n.title+". "+n.body).slice(0,1800);edit();showFeed()};$("feed").append(b)}}
$("refresh").onclick=loadFeed;$("search").oninput=showFeed;$("manual").onclick=()=>{if(busy||running||mediaWorking())return;selected=null;$("title").value="";$("script").value="";edit();showFeed();$("title").focus()};
$("title").oninput=()=>{if(typeof historyNewProject==="function")historyNewProject();$("verified").checked=false;resetOutput();draw(0);buttons()};$("script").oninput=edit;$("voice").onchange=()=>{elevenReady=false;resetAudio();if(voiceIsEleven())void checkEleven();if(voiceIsOstap())void checkOstap()};$("quality").onchange=resetAudio;$("speed").onchange=resetAudio;$("modelTerms").onchange=buttons;$("format").onchange=()=>{setCanvasQuality(false);resetOutput();draw(0)};$("subs").onchange=()=>{resetOutput();draw(0)};$("videoStyle").onchange=()=>{resetOutput();draw(0)};for(const id of ["rights","verified"])$(id).onchange=buttons;
function stopWorker(reason="Скасовано."){
 if(worker)worker.terminate();worker=null;
 const p=workerPending;workerPending=null;if(p)p.reject(new Error(reason));
}
function workerInstance(){
 if(worker)return worker;
 worker=new Worker("/tts-worker.js",{type:"module"});
 worker.onmessage=({data:d})=>{
  if(!workerPending||d.id!==workerPending.id)return;
  if(d.type==="progress"){say(d.message);task(d.stage||"Озвучення",d.percent??null,d.message);return}
  const p=workerPending;workerPending=null;
  if(d.type==="done")p.resolve(d);else p.reject(new Error(d.message||"Помилка озвучення."));
 };
 worker.onerror=()=>stopWorker("Не вдалося завантажити модель. Перевір Wi-Fi та відкрий Studio у Chrome.");
 worker.onmessageerror=()=>stopWorker("Помилка обміну з моделлю.");
 return worker;
}
$("movaToken").oninput=()=>{movaReady=false;$("movaStatus").textContent="Перевір підключення.";buttons()};
$("movaCheck").onclick=async()=>{
 if(movaChecking||busy||running||mediaWorking())return;
 movaChecking=true;movaReady=false;buttons();$("movaStatus").textContent="Перевіряю локальне підключення…";
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch(movaURL+"/health",{headers:movaHeaders(),signal:controller.signal,credentials:"omit",mode:"cors",cache:"no-store"});
  if(!r.ok)throw Error(r.status===403?"Неправильний код підключення.":"Локальна модель недоступна.");
  const d=await r.json();if(d.model!=="Mova-TTS"||d.voice!=="mykyta")throw Error("Невідома модель.");
  movaReady=true;$("movaStatus").textContent="Підключено · Микита. "+(d.state==="ready"?"Модель готова.":"Модель завантажиться під час першого озвучення.");
 }catch(e){$("movaStatus").textContent=e.name==="AbortError"||e instanceof TypeError?"Запусти міст у Termux і дозволь Chrome доступ до локальної мережі для Studio.":e.message}
 finally{clearTimeout(timeout);movaChecking=false;buttons()}
};
async function cancelMova(){
 if(movaCancelling)return;
 movaCancelling=true;movaController?.abort();buttons();
 $("movaStatus").textContent="Зупиняю локальне завдання…";
 const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 try{
  const r=await fetch(movaURL+"/cancel",{method:"POST",headers:movaHeaders(),signal:c.signal,credentials:"omit",mode:"cors"});
  const d=await r.json().catch(()=>({}));
  if(!r.ok||typeof d.cancelled!=="boolean")throw Error("Не вдалося зупинити модель. Онови сервер у Termux або натисни там Ctrl+C.");
  $("movaStatus").textContent=d.state==="cancelling"?"Зупинення ще триває. Перевір стан у Termux.":d.cancelled?"Завдання скасовано. Модель буде завантажена заново з кешу.":"Немає активного завдання.";
  say($("movaStatus").textContent);if(d.state==="idle")task("Завдання зупинено",0,$("movaStatus").textContent,"error");
 }catch(e){$("movaStatus").textContent=e.name==="AbortError"||e instanceof TypeError?"Не вдалося підтвердити зупинку. Натисни Ctrl+C у Termux.":e.message;say($("movaStatus").textContent)}
 finally{clearTimeout(t);movaCancelling=false;buttons()}
}
$("movaCancel").onclick=cancelMova;
async function synthesizeMova(parts){
 const ac=await context(),out=[],controller=new AbortController();movaController=controller;
 try{
  for(let i=0;i<parts.length;i++){
   const start=Date.now(),fragment="Микита · фрагмент "+(i+1)+" з "+parts.length;
   let waiting=true,phase="Підключення до моделі",polling=false;
   const updateProgress=()=>{if(!waiting||controller.signal.aborted)return;task("Озвучення",null,fragment+" · "+phase+" · "+clock((Date.now()-start)/1000)+" · готово "+i+"/"+parts.length)};
   const checkPhase=async()=>{
    if(!waiting||polling||controller.signal.aborted)return;
    polling=true;const c=new AbortController(),t=setTimeout(()=>c.abort(),3000);
    try{
     const r=await fetch(movaURL+"/health",{headers:movaHeaders(),signal:c.signal,credentials:"omit",mode:"cors",cache:"no-store"});
     if(!r.ok)throw Error("health");
     const d=await r.json();if(!waiting)return;
     phase=({loading:"Завантаження й підготовка моделі",generating:"Синтез голосу",ready:"Очікування аудіо",idle:"Підготовка запиту",cancelling:"Зупинення моделі"})[d.state]||"Очікування";
    }catch{if(waiting)phase="Очікування відповіді Termux"}finally{clearTimeout(t);polling=false;updateProgress()}
   };
   say(fragment);updateProgress();
   const progressTimer=setInterval(updateProgress,1000),phaseTimer=setInterval(checkPhase,3000);
   setTimeout(checkPhase,400);
   const timeout=setTimeout(()=>controller.abort(),15*60*1000);
   try{
    const r=await fetch(movaURL+"/speak",{method:"POST",headers:{...movaHeaders(),"Content-Type":"application/json"},body:JSON.stringify({text:parts[i]}),credentials:"omit",mode:"cors",signal:controller.signal});
    if(!r.ok){const d=await r.json().catch(()=>({}));if(r.status===403)movaReady=false;throw Error(d.error||"Помилка локального озвучення.")}
    const b=await ac.decodeAudioData(await r.arrayBuffer());
    if(controller.signal.aborted)throw Error("Озвучення скасовано.");
    const samples=new Float32Array(b.length+(i<parts.length-1?Math.round(b.sampleRate*.12):0));samples.set(b.getChannelData(0));out.push({samples,sampleRate:b.sampleRate});
    task("Озвучення",100*(i+1)/parts.length,"Готово "+(i+1)+" з "+parts.length+" фрагментів");
   }finally{waiting=false;clearInterval(progressTimer);clearInterval(phaseTimer);clearTimeout(timeout)}
  }
  return {clips:out,backend:"Mova-TTS · Микита"};
 }catch(e){if(controller.signal.aborted)throw Error("Очікування припинено. Termux може ще завершувати поточний фрагмент.");if(e instanceof TypeError){movaReady=false;$("movaStatus").textContent="Підключення втрачено. Перевір Termux.";throw Error("Локальний міст недоступний. Перевір Termux і дозвіл Chrome.")}throw e}
 finally{movaController=null}
}
function showElevenUsage(usage){
 const n=v=>Number(v).toLocaleString("uk-UA");
 $("elevenRemaining").textContent=usage?n(usage.remaining):"—";
 $("elevenUsed").textContent=usage?"Використано "+n(usage.used)+" / "+n(usage.limit)+" кредитів"+(usage.tier?" · "+usage.tier:""):"Використано — / —";
 $("elevenCreditProgress").value=usage&&usage.limit?Math.min(100,100*usage.used/usage.limit):0;
 $("elevenReset").textContent="Оновлення ліміту: "+(usage?.resetAt?new Date(usage.resetAt*1000).toLocaleString("uk-UA",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Kyiv"})+" (Київ)":"—");
 $("elevenChecked").textContent=usage?"Баланс перевірено: "+new Date(usage.checkedAt).toLocaleTimeString("uk-UA",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"Europe/Kyiv"})+" (Київ)":"Дані ще не отримані або недоступні.";
}
async function checkEleven(){
 if(elevenChecking||busy||running||mediaWorking())return;
 elevenChecking=true;elevenReady=false;buttons();$("elevenStatus").textContent="Оновлюю баланс…";
 const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 try{const r=await fetch("/api/speak?voice="+encodeURIComponent($("voice").value),{headers:elevenHeaders(),cache:"no-store",signal:c.signal});const d=await r.json();if(!r.ok)throw Error(d.error||"Конфігурація недоступна.");
 if(!d.enabled){showElevenUsage(null);$("elevenStatus").textContent=d.error||"ElevenLabs не активовано власником.";return}
 if(!d.usage||!Number.isSafeInteger(d.usage.remaining))throw Error("Баланс не отримано.");
 showElevenUsage(d.usage);elevenReady=d.usage.remaining>0;$("elevenStatus").textContent=elevenReady?"Налаштовано · "+elevenVoiceName()+". Доступ до голосу перевіриться при генерації.":"Кредити вичерпано. Озвучення призупинено.";
 }catch(e){showElevenUsage(null);$("elevenStatus").textContent=e.name==="AbortError"?"Не вдалося отримати баланс вчасно.":e.message}finally{clearTimeout(t);elevenChecking=false;buttons();if(!elevenReady&&!ostapChecking){await checkOstap();if(ostapReady)$("elevenStatus").textContent+=" · доступний резервний Остап."}}
}
$("elevenCheck").onclick=checkEleven;
$("elevenOwnerToken").oninput=()=>{elevenReady=false;showElevenUsage(null);$("elevenStatus").textContent="Перевір доступ власника.";buttons()};
async function synthesizeEleven(parts){
 const ac=await context(),out=[],controller=new AbortController(),voice=$("voice").value,name=elevenVoiceName();elevenController=controller;
 try{for(let i=0;i<parts.length;i++){
  const start=Date.now(),label=name+" · фрагмент "+(i+1)+" з "+parts.length;
  const update=()=>task("Озвучення",100*i/parts.length,label+" · очікування "+clock((Date.now()-start)/1000));
  say(label);update();const timer=setInterval(update,1000),timeout=setTimeout(()=>controller.abort(),55000);
  try{const r=await fetch("/api/speak",{method:"POST",headers:{"Content-Type":"application/json",...elevenHeaders()},body:JSON.stringify({text:parts[i],voice}),signal:controller.signal,cache:"no-store"});
   if(!r.ok){const d=await r.json().catch(()=>({}));if(r.status===503||r.status===403)elevenReady=false;throw Error(d.error||"Помилка ElevenLabs.")}
   const b=await ac.decodeAudioData(await r.arrayBuffer());if(controller.signal.aborted)throw Error("Скасовано.");
   const samples=new Float32Array(b.length+(i<parts.length-1?Math.round(b.sampleRate*.08):0));samples.set(b.getChannelData(0));out.push({samples,sampleRate:b.sampleRate});
   task("Озвучення",100*(i+1)/parts.length,"Готово "+(i+1)+" з "+parts.length+" фрагментів");
  }finally{clearInterval(timer);clearTimeout(timeout)}
 }return {clips:out,backend:"ElevenLabs · "+name};
 }catch(e){if(controller.signal.aborted)throw Error("Очікування припинено. Надісланий фрагмент міг витратити кредити.");throw e}finally{elevenController=null}
}
async function checkOstap(){
 if(ostapChecking)return;ostapChecking=true;ostapReady=false;buttons();$("ostapStatus").textContent="Перевіряю конфігурацію Microsoft…";
 try{const r=await fetch("/api/ostap",{cache:"no-store",signal:AbortSignal.timeout(10000)}),d=await r.json();ostapReady=r.ok&&d.enabled===true;$("ostapStatus").textContent=ostapReady?"Остап налаштований · доступ перевіриться при генерації.":"Потрібно налаштувати Azure Speech у Cloudflare."}
 catch{$("ostapStatus").textContent="Не вдалося перевірити Microsoft."}finally{ostapChecking=false;buttons()}
}
$("ostapCheck").onclick=checkOstap;
async function synthesizeOstap(parts){
 const ac=await context(),out=[],controller=new AbortController();ostapController=controller;
 try{for(let i=0;i<parts.length;i++){
  if(cloudCancelled)throw Error("Скасовано.");
  const start=Date.now(),label="Остап · фрагмент "+(i+1)+" з "+parts.length,update=()=>task("Озвучення",100*i/parts.length,label+" · очікування "+clock((Date.now()-start)/1000));
  say(label);update();const timer=setInterval(update,1000),timeout=setTimeout(()=>controller.abort(),50000);
  try{const r=await fetch("/api/ostap",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:parts[i]}),signal:controller.signal,cache:"no-store"});
   if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.error||"Помилка Microsoft Speech.")}
   const b=await ac.decodeAudioData(await r.arrayBuffer());if(controller.signal.aborted||cloudCancelled)throw Error("Скасовано.");
   const samples=new Float32Array(b.length+(i<parts.length-1?Math.round(b.sampleRate*.08):0));samples.set(b.getChannelData(0));out.push({samples,sampleRate:b.sampleRate});
   task("Озвучення",100*(i+1)/parts.length,"Остап · готово "+(i+1)+" з "+parts.length+" фрагментів");
  }finally{clearInterval(timer);clearTimeout(timeout)}
 }return {clips:out,backend:"Microsoft · Остап"}
 }catch(e){if(cloudCancelled)throw Error("Озвучення скасовано.");throw e}finally{ostapController=null}
}
async function synthesizeCloudFallback(parts){
 if(!elevenReady){task("Перехід на Остапа",0,"Первинний диктор не готовий.");return synthesizeOstap(parts)}
 try{return await synthesizeEleven(parts)}catch(e){
  if(cloudCancelled)throw e;
  const r=await fetch("/api/ostap",{cache:"no-store",signal:AbortSignal.timeout(10000)}).catch(()=>null);
  const d=await r?.json().catch(()=>null);if(!d?.enabled)throw Error(e.message+" Резервний Остап ще не налаштований.");
  if(cloudCancelled)throw Error("Озвучення скасовано.");
  task("Перехід на Остапа",0,"Первинний голос недоступний. Починаю весь сценарій заново з одним голосом.");
  say("Перехід на Microsoft Остап…");return synthesizeOstap(parts)
 }
}
window.addEventListener("pagehide",()=>{cloudCancelled=true;elevenController?.abort();ostapController?.abort()});
function synthesize(parts){
 cloudCancelled=false;if(voiceIsOstap())return synthesizeOstap(parts);
 if(voiceIsEleven())return synthesizeCloudFallback(parts);
 if(voiceIsMova())return synthesizeMova(parts);
 return new Promise((resolve,reject)=>{
  try{const engine=workerInstance(),id=++workerSeq;workerPending={id,resolve,reject};
   engine.postMessage({type:"generate",id,parts,voice:$("voice").value,quality:Number($("quality").value),speed:Number($("speed").value)});
  }catch(e){workerPending=null;reject(e)}
 });
}
function toBuffers(ac,result){
 return result.clips.map(c=>{const b=ac.createBuffer(1,c.samples.length,c.sampleRate);b.copyToChannel(c.samples,0);return b});
}
$("cancelVoice").onclick=()=>{if(cloudVoice()){cloudCancelled=true;elevenController?.abort();ostapController?.abort()}else if(voiceIsMova()&&movaController)void cancelMova();else stopWorker();if(sampleSource){try{sampleSource.stop()}catch{}sampleSource=null}if(sampleStop){sampleStop();sampleStop=null}};
$("sample").onclick=async()=>{
 if(busy||running||!voiceAllowed())return;
 busy=true;voiceBusy=true;buttons();say(cloudVoice()?"Готую хмарне озвучення…":"Завантажую модель для прослуховування…");task("Підготовка голосу",null,cloudVoice()?"Підключення хмарного диктора…":"Підключення локальної моделі…");
 try{const ac=await context();const result=await synthesize(["Вітаю! Ви дивитесь Next Update. Найважливіші новини України та світу — українською мовою."]);
  const [buffer]=toBuffers(ac,result);await ac.resume();sampleSource=ac.createBufferSource();sampleSource.buffer=buffer;sampleSource.connect(ac.destination);say("Прослуховування · "+result.backend+".");task("Голос готовий",100,"Прослуховування · "+result.backend,"done");
  await new Promise(resolve=>{sampleStop=resolve;sampleSource.onended=resolve;sampleSource.start()});
  say("Обери голос і створи озвучення сценарію.");
 }catch(e){say(e.message);taskError(e.message)}finally{sampleStop=null;sampleSource=null;busy=false;voiceBusy=false;buttons();if(voiceIsEleven())void checkEleven()}
};
$("speak").onclick=async()=>{
 if(busy||running||!voiceAllowed())return;
 const parts=split($("script").value);
 if(!parts.length||parts.length>30||parts.some(s=>s.length>350)){say("Скороти сценарій або поділи довгі речення.");return}
 resetAudio();busy=true;voiceBusy=true;buttons();state("Озвучення…");say(cloudVoice()?"Генерую хмарне озвучення. Не закривай вкладку.":"Перший запуск може потребувати кілька хвилин. Не закривай вкладку.");task("Підготовка озвучення",null,cloudVoice()?"Підключення хмарного диктора…":"Підключення локальної моделі…");
 try{const ac=await context(),result=await synthesize(parts);clips=toBuffers(ac,result);actualVoice=result.backend;segments=parts;total=clips.reduce((n,x)=>n+x.duration,0);$("duration").textContent=clock(total);state("Озвучено");say("Озвучення готове · "+result.backend.toUpperCase()+". Можна переглянути та створити відео.");task("Озвучення готове",100,"Тривалість: "+clock(total)+" · "+result.backend.toUpperCase(),"done");if(typeof historySaveCurrent==="function")void historySaveCurrent()}
 catch(e){resetAudio();say(e.message);taskError(e.message)}finally{busy=false;voiceBusy=false;buttons();draw(0);if(voiceIsEleven())void checkEleven()}
};
async function loadOwnAudio(f){
 if(!f||busy||running||mediaWorking())return false;
 if(f.size>30*1024*1024){taskError("Аудіо має бути менше 30 МБ.");return false}
 busy=true;buttons();task("Завантаження власної озвучки",null,f.name+" · декодування аудіо");
 try{
  const ac=await context(),buf=await ac.decodeAudioData(await f.arrayBuffer());
  if(!Number.isFinite(buf.duration)||buf.duration<=0||buf.duration>180)throw Error("Озвучка має бути до 3 хвилин.");
  if(typeof historyNewProject==="function")historyNewProject();resetAudio();clips=[buf];actualVoice="Власна озвучка · "+f.name;segments=[""];total=buf.duration;
  $("subs").checked=false;$("duration").textContent=clock(total);state("Озвучено");task("Озвучення готове",100,"Тривалість "+clock(total),"done");
  say("Власна озвучка завантажена; автоматичні субтитри вимкнено, бо немає часових міток.");
  if(typeof historySaveCurrent==="function")void historySaveCurrent();return true
 }catch(e){taskError(e.message);say(e.message);return false}
 finally{busy=false;buttons();draw(0)}
}
$("audio").onchange=async()=>{const f=$("audio").files?.[0];await loadOwnAudio(f);$("audio").value=""};
if($("montageAudioFile"))$("montageAudioFile").onchange=async()=>{const f=$("montageAudioFile").files?.[0];await loadOwnAudio(f);$("montageAudioFile").value=""};
function removeVisual(){if(visual?.tagName==="VIDEO")visual.pause();if(visualURL)URL.revokeObjectURL(visualURL);visual=null;visualURL=null;visualBlob=null;$("media").value="";$("rights").checked=false;resetOutput();buttons();draw(0)}
$("remove").onclick=removeVisual;$("media").onchange=async()=>{const f=$("media").files[0];if(!f)return;if(typeof clearMediaScenes==="function")clearMediaScenes();if(f.size>100*1024*1024){say("Медіа має бути менше 100 МБ.");return}if(visualURL)URL.revokeObjectURL(visualURL);visual=null;visualURL=URL.createObjectURL(f);visualBlob=f;$("rights").checked=false;resetOutput();try{if(f.type.startsWith("image/")){const im=new Image();im.src=visualURL;await im.decode();visual=im}else if(f.type.startsWith("video/")){const v=document.createElement("video");v.muted=true;v.loop=true;v.playsInline=true;v.src=visualURL;await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=no});visual=v}else throw Error("Непідтримуваний файл");say("Медіа додано. Підтверди право на його використання.");if(typeof historySaveCurrent==="function")void historySaveCurrent()}catch{removeVisual();say("Не вдалося відкрити медіа.")}buttons();draw(0)};
function codec(withAudio=true){if(!window.MediaRecorder||!canvas.captureStream)return null;return (withAudio?["video/mp4;codecs=avc1.4d4028,mp4a.40.2","video/mp4","video/mp4;codecs=avc1.640028,mp4a.40.2","video/webm;codecs=vp8,opus","video/webm;codecs=vp9,opus","video/webm"]:["video/mp4;codecs=avc1.4d4028","video/mp4","video/mp4;codecs=avc1.640028","video/webm;codecs=vp8","video/webm;codecs=vp9","video/webm"]).find(t=>MediaRecorder.isTypeSupported(t))||null}
function finish(){cancelAnimationFrame(raf);if(exportSession){exportSession.releaseWakeLock();exportSession=null}$("resumeExport").hidden=true;for(const s of activeSources){try{s.stop()}catch{}try{s.disconnect()}catch{}}activeSources=[];if(visual?.tagName==="VIDEO")visual.pause();if(typeof stopAutoPlayback==="function")stopAutoPlayback();running=false;recorder=null;if(renderScale!==1){setCanvasQuality(false);draw(0)}buttons()}
async function silentPreview(){
 if(running||busy||mediaWorking())return;
 const length=timelineDuration();running=true;stopRequested=false;buttons();state("Перегляд без озвучки");$("duration").textContent="≈ "+clock(length);say("Перегляд без голосу · тривалість орієнтовна.");
 if(typeof stopAutoPlayback==="function")stopAutoPlayback();if(visual?.tagName==="VIDEO"){visual.currentTime=0;visual.play().catch(()=>{})}
 const start=performance.now();let nextFrame=0,lastUI=-Infinity;
 function step(now){if(!running||stopRequested)return;const t=Math.min(length,(now-start)/1000);if(t+.002>=nextFrame||t>=length){draw(t);nextFrame=(Math.floor(t*30+.06)+1)/30}if(t-lastUI>=.25||t>=length){lastUI=t;$("progress").value=t/length;$("clock").textContent=clock(t);task("Перегляд без озвучки",100*t/length,clock(t)+" / ≈ "+clock(length)+" · орієнтовний таймінг")}
 if(t>=length){finish();state("Монтаж підготовлено");task("Перегляд завершено",100,"Можна експортувати без звуку або додати озвучення.","done");return}raf=requestAnimationFrame(step)}
 raf=requestAnimationFrame(step);
}
async function run(exporting,withAudio=true){
 if(running||busy||mediaWorking())return;
 if(!exporting&&!clips.length){await silentPreview();return}
 if(exporting&&withAudio&&!clips.length)return;
 if(exporting&&(!$("verified").checked||(visual&&!$("rights").checked)||(typeof autoMediaApproved==="function"&&!autoMediaApproved())))return;
 let mime=exporting?codec(withAudio):null,independent=null;if(exporting&&!mime){say("Браузер не підтримує експорт відео. Відкрий Studio у Chrome.");return}
 const quality=$("exportQuality")?.value||"1080",duration=timelineDuration(),kind=withAudio?"voiced":"silent";let stream,dest,ac,captureTrack,completed=false,renderError="";
 running=true;stopRequested=false;buttons();state(exporting?"Рендеринг…":"Перегляд…");task(exporting?"Підготовка експорту":"Перегляд відео",0,exporting?quality+"p · 30 кадрів/с · "+(withAudio?"з аудіо":"без аудіо"):"Підготовка відтворення");say(exporting?"Створення відеофайлу · після завершення запускається звичайне завантаження Chrome.":"");
 try{
  if(exporting&&withAudio&&typeof independentAudioConfig==="function"){
   independent=await independentAudioConfig(clips);if(independent)mime=independent.mime;
  }
  if(withAudio&&clips.length&&!independent)ac=await context();
  if(stopRequested||!running)return;
  if(typeof stopAutoPlayback==="function")stopAutoPlayback();
  if(visual?.tagName==="VIDEO"){visual.currentTime=0;visual.play().catch(()=>{})}
  if(exporting){
   setCanvasQuality(true);draw(0);stream=canvas.captureStream(0);captureTrack=stream.getVideoTracks()[0];
   if(typeof captureTrack?.requestFrame!=="function"){stream.getTracks().forEach(t=>t.stop());stream=canvas.captureStream(30);captureTrack=null}
   if(withAudio&&!independent){dest=ac.createMediaStreamDestination();dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t))}
   const chunks=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:quality==="1080"?10000000:5000000,...(withAudio&&!independent?{audioBitsPerSecond:192000}:{})});
   const rec=recorder;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   rec.onerror=()=>{stopRequested=true;renderError="Помилка запису відео.";say(renderError);try{if(rec.state!=="inactive")rec.stop()}catch{}};
   rec.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());
    if(stopRequested||!completed||!chunks.length){finish();state(clips.length?"Озвучено":"Монтаж підготовлено");taskError(renderError||"Запис не завершено. Незавершений файл не завантажено.");return}
    const raw=new Blob(chunks,{type:(rec.mimeType||mime).split(";")[0]});chunks.length=0;
    busy=true;finish();state("Перевірка файлу…");task("Перевірка відеофайлу",99,"Перевіряю реальну тривалість, часові мітки та кількість кадрів");
    let result,silentResult=null;
    const buildFile=(out,fileKind,version=2)=>({blob:out.blob,name:typeof historyFilename==="function"?historyFilename($("title").value,fileKind,out.blob):"next-update-"+Date.now()+(out.blob.type.includes("mp4")?".mp4":".webm"),quality:quality+"p",verifiedDuration:out.duration||null,frameCount:out.frames||null,exportVersion:version});
    try{
     if(independent){
      silentResult=await finalizeRecordedVideo(raw,duration,false);
      task("Приєднання готового аудіо",99,"Кадри записані · кодую збережену озвучку без повторного рендерингу");
      result=await muxNarrationWebM(silentResult.blob,await encodeNarration(clips,independent,p=>task("Приєднання готового аудіо",99,"Кодування оригінальної озвучки · "+Math.round(p)+"%")),duration);
     }else result=await finalizeRecordedVideo(raw,duration,withAudio)
    }catch(e){
     // Keep the entire recording even if final verification or audio muxing fails.
     const recoveryKind=silentResult?"silent":"recovery",recovered=buildFile(silentResult||{blob:raw},recoveryKind,silentResult?2:0);
     if(typeof historyOutputs!=="undefined"){historyOutputs[recoveryKind]=recovered;historyRerenderLinks()}
     try{if(typeof historySaveCurrent==="function")await historySaveCurrent(recoveryKind,recovered)}catch{}
     if(outputURL){if(typeof releaseDownloadURL==="function")releaseDownloadURL(outputURL);else URL.revokeObjectURL(outputURL)}
     outputURL=URL.createObjectURL(recovered.blob);$("download").href=outputURL;$("download").download=recovered.name;$("download").textContent=silentResult?"↓ Завантажити збережене відео без аудіо":"↓ Завантажити неперевірений запис";$("download").hidden=false;
     busy=false;buttons();state("Запис збережено");const message=e.message+(silentResult?" · Відео без звуку збережено. Спробуй знову приєднати озвучку без повторного монтажу.":" · Неперевірений запис збережено для відновлення, аудіо доступне окремо.");say(message);task("Запис збережено · потрібне відновлення",100,message,"error");return
    }
    const blob=result.blob,file=buildFile(result,kind);$("download").textContent="Завантажити відео ↓";
    if(silentResult&&typeof historyOutputs!=="undefined")historyOutputs.silent=buildFile(silentResult,"silent");
    if(outputURL){if(typeof releaseDownloadURL==="function")releaseDownloadURL(outputURL);else URL.revokeObjectURL(outputURL)}outputURL=URL.createObjectURL(blob);$("download").href=outputURL;$("download").download=file.name;$("download").hidden=false;
    state("Відео готове");task("Файл створено",100,quality+"p · "+clock(result.duration)+" · "+(result.frames/result.duration).toFixed(1)+" кадрів/с · "+(blob.size/1048576).toFixed(1)+" МБ","done");
    if(typeof historyOutputs!=="undefined"){historyOutputs[kind]=file;historyRerenderLinks()}
    if(typeof historyDownload==="function"&&!document.hidden)historyDownload(blob,file.name);
    let stored=false;try{if(typeof historySaveCurrent==="function"){stored=await historySaveCurrent(kind,file);if(silentResult&&typeof historyOutputs!=="undefined")await historySaveCurrent("silent",historyOutputs.silent)}}catch(e){say("Не вдалося записати історію: "+e.message)}
    busy=false;buttons();say("Відео готове. Якщо Chrome не почав завантаження автоматично, натисни посилання готового файлу.");task("Відеофайл готовий",100,quality+"p · "+clock(result.duration)+" · "+(result.frames/result.duration).toFixed(1)+" кадрів/с · "+(stored?"збережено в історії":"історія недоступна")+" · готовий до завантаження","done");
   };
   rec.start();captureTrack?.requestFrame();
  }
  const clockNow=()=>ac?ac.currentTime:performance.now()/1000;
  let start=clockNow()+(independent?0:.1),lastTime=0,paused=false,resuming=false,wakeLock=null,nextFrame=0,lastUI=-Infinity;
  function stopSources(){for(const source of activeSources){try{source.stop()}catch{}try{source.disconnect()}catch{}}activeSources=[]}
  function scheduleAudio(from,at){
   if(!ac)return;
   let offset=0;
   for(const clip of clips){const end=offset+clip.duration;if(end>from){const skip=Math.max(0,from-offset),source=ac.createBufferSource();source.buffer=clip;source.connect(exporting?dest:ac.destination);source.start(at+Math.max(0,offset-from),skip);activeSources.push(source)}offset=end}
  }
  async function keepScreen(){if(!exporting||document.hidden||paused||!running||wakeLock||!navigator.wakeLock)return;try{const lock=await navigator.wakeLock.request("screen");if(!running||paused||document.hidden){await lock.release();return}wakeLock=lock;lock.addEventListener("release",()=>{if(wakeLock===lock)wakeLock=null},{once:true})}catch{}}
  function releaseWakeLock(){const lock=wakeLock;wakeLock=null;if(lock&&!lock.released)lock.release().catch(()=>{})}
  function finishCapture(){completed=true;task("Завершення відеофайлу",99,"Записую останні кадри…");if(recorder&&recorder.state!=="inactive")recorder.stop()}
  function pauseExport(){
   if(!exporting||!running||paused||!recorder||recorder.state!=="recording")return;
   lastTime=Math.max(lastTime,Math.min(duration,clockNow()-start));
   if(lastTime>=duration){finishCapture();return}
   paused=true;cancelAnimationFrame(raf);recorder.pause();stopSources();releaseWakeLock();
   if(visual?.tagName==="VIDEO")visual.pause();
   if(typeof mediaScenes!=="undefined")for(const scene of mediaScenes)if(scene.asset?.tagName==="VIDEO")scene.asset.pause();
   $("resumeExport").hidden=false;state("Експорт на паузі");
   task("Експорт на паузі",100*lastTime/duration,clock(lastTime)+" / "+clock(duration)+" · повернись до вкладки, щоб продовжити");
  }
  async function resumeExport(){
   if(!exporting||!running||!paused||resuming||document.hidden||!recorder)return;
   resuming=true;
   try{
    if(ac&&ac.state!=="running")await Promise.race([ac.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error("Натисни «Продовжити експорт».")),2500))]);
    if(document.hidden||!running||stopRequested||!recorder||recorder.state!=="paused")return;
    if(ac&&ac.state!=="running")throw Error("Натисни «Продовжити експорт».");
    const at=clockNow()+.06;start=at-lastTime;nextFrame=lastTime;lastUI=-Infinity;
    scheduleAudio(lastTime,at);recorder.resume();paused=false;$("resumeExport").hidden=true;
    if(visual?.tagName==="VIDEO")visual.play().catch(()=>{});
    state("Рендеринг…");void keepScreen();raf=requestAnimationFrame(step);
   }catch(e){task("Експорт на паузі",100*lastTime/duration,e.message);$("resumeExport").hidden=false}
   finally{resuming=false}
  }
  function step(){
   if(!running||paused)return;
   if(exporting&&document.hidden){pauseExport();return}
   const t=Math.max(0,clockNow()-start);lastTime=Math.min(duration,t);
   // The preview and the recorder each need at most 30 composed frames per second.
   if(t+0.002>=nextFrame||t>=duration){draw(lastTime);captureTrack?.requestFrame();nextFrame=(Math.floor(t*30+.06)+1)/30}
   if(t-lastUI>=.25||t>=duration){lastUI=t;$("progress").value=Math.min(1,t/duration);$("clock").textContent=clock(lastTime);task(exporting?withAudio?"Створення відео з аудіо":"Створення відео без аудіо":"Відтворення відео",Math.min(99,100*t/duration),clock(lastTime)+" / "+clock(duration)+(exporting?" · "+quality+"p · рендеринг кадрів":" · показ поточного кадру"))}
   if(stopRequested||t>=duration){if(exporting&&recorder?.state!=="inactive"){if(!stopRequested)finishCapture();else recorder.stop()}else if(!exporting){finish();state("Озвучено");task("Перегляд завершено",100,"Можна створити відео.","done")}return}raf=requestAnimationFrame(step);
  }
  scheduleAudio(0,start);
  if(exporting){exportSession={pause:pauseExport,resume:resumeExport,releaseWakeLock};if(document.hidden)pauseExport();else{void keepScreen();raf=requestAnimationFrame(step)}}else raf=requestAnimationFrame(step);
 }catch(e){stopRequested=true;if(recorder&&recorder.state!=="inactive")recorder.stop();else{stream?.getTracks().forEach(t=>t.stop());finish()}state(clips.length?"Озвучено":"Монтаж підготовлено");say("Не вдалося почати: "+e.message);taskError("Не вдалося почати "+(exporting?"експорт":"перегляд")+".")}
}
$("play").onclick=()=>run(false);$("render").onclick=()=>run(true);$("stop").onclick=()=>{stopRequested=true;if(recorder&&recorder.state!=="inactive")recorder.stop();else{finish();state(clips.length?"Озвучено":"Монтаж підготовлено");task("Перегляд зупинено",0,"Відтворення зупинено.","done")}};$("resumeExport").onclick=()=>exportSession?.resume();document.addEventListener("visibilitychange",()=>{if(document.hidden)exportSession?.pause();else exportSession?.resume()});document.addEventListener("freeze",()=>exportSession?.pause());draw(0);buttons();loadFeed();if(voiceIsOstap())void checkOstap();
