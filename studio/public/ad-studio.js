"use strict";
(() => {
 const adJobKey="nextupdate-ad-vps-v1";
 let adJob=null,adVpsReady=false,adVpsMessage="Перевіряю підключення до VPS…",adPolling=false;
 try{adJob=JSON.parse(localStorage.getItem(adJobKey)||"null")}catch{}
 const el=id=>document.getElementById(id), canvas=el("adCanvas"), ctx=canvas.getContext("2d",{alpha:false});
 const channels={
  update:{name:"Next Update",accent:"#ff7857",hook:"Світ змінюється щохвилини",feature:"Будь у курсі найважливішого",notice:"Головні новини України та світу"},
  defense:{name:"Next Defense",accent:"#ff454d",hook:"Новини оборони та безпеки",feature:"Розумій, що відбувається",notice:"Оборона та міжнародна безпека"},
  sport:{name:"Next Sport",accent:"#7bfc20",hook:"Спорт. Емоції. Перемоги.",feature:"Не пропускай головне",notice:"Результати та спортивні новини"},
  economy:{name:"Next Economy",accent:"#f5c644",hook:"Економіка просто та зрозуміло",feature:"Стеж за змінами у світі грошей",notice:"Економіка, фінанси та бізнес"},
  tech:{name:"Next Tech",accent:"#168bff",hook:"Майбутнє вже тут",feature:"Відкривай світ технологій",notice:"Наука, IT та інновації"},
  alert:{name:"Next Alert",accent:"#ffe100",hook:"Офіційні сповіщення про небезпеку",feature:"Стеж за офіційними попередженнями",notice:"Повітряні тривоги та сповіщення"}
 };
 const ids=["adHook","adFeature","adCTA","adLink","adDuration","adQuality","adFPS","adStyle","adMedia","adAudio","adRights","adRemoveMedia","adRemoveAudio","adNarration","adUseText","adVoice","adVoiceToken","adVoiceConsent","adSmooth","adSeek","adPlay","adStop"];
 const logos={};let channel="update",media=null,mediaURL=null,mediaToken=0,audioFile=null,audioURL=null,audioToken=0,outputURL=null,mediaLoading=false,mediaError=false,scrollResult=null,scrollBusy=false,scrollAbort=null;
 let narration=null,narrationURL=null,voiceBusy=false,voiceAbort=null;const voicePreview=el("adVoicePreview");
 let playing=false,exporting=false,cancelExport=null,frameId=0,t=0,lastDraw=0;const audioPreview=new Audio();audioPreview.loop=true;audioPreview.preload="metadata";
 const phone=document.createElement("canvas");phone.width=340;phone.height=680;const pc=phone.getContext("2d");
 function round(c,x,y,w,h,r){const v=Math.min(r,w/2,h/2);c.beginPath();c.roundRect(x,y,w,h,v)}
 function fillRound(c,x,y,w,h,r,color){round(c,x,y,w,h,r);c.fillStyle=color;c.fill()}
 const lerp=(a,b,u)=>a+(b-a)*u,clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
 const duration=()=>Number(el("adDuration").value);
 const formatTime=x=>"0:"+String(Math.floor(x)).padStart(2,"0");
 const readyMedia=()=>!!media&&!mediaLoading&&!mediaError;
 const useSmooth=()=>!!scrollResult&&el("adSmooth").checked;
 const smoothMessage=txt=>el("adSmoothStatus").textContent=txt;
 function status(message,error=false){el("adStatus").textContent=message;el("adStatus").classList.toggle("ad-status-error",error)}
 function resetResult(){if(outputURL){URL.revokeObjectURL(outputURL);outputURL=null}el("adDownload").hidden=true;el("adDownload").removeAttribute("href");el("adState").textContent="Чернетка"}
 function updateControls(){for(const id of ids)el(id).disabled=exporting;el("adRemoveMedia").disabled=exporting||(!media&&!mediaLoading);el("adRemoveAudio").disabled=exporting||!audioFile;el("adPlay").disabled=exporting||scrollBusy;el("adGenerateVoice").disabled=exporting||voiceBusy||!el("adNarration").value.trim();el("adVoiceRemove").disabled=exporting||voiceBusy||!narration;el("adVoiceCancel").hidden=!voiceBusy;for(const id of ["adNarration","adUseText","adVoice","adVoiceToken","adVoiceConsent"])el(id).disabled=exporting||voiceBusy;updateExportGate();el("adCancel").hidden=!exporting&&!(adJob&&["uploading","rendering"].includes(adJob.status));for(const b of el("adChannels").children)b.disabled=exporting||voiceBusy;if(typeof updateHistoryControls==="function")updateHistoryControls()}
 function updateExportGate(){
  const reasons=[];
  const rights=el("adRights").checked;
  const longVoice=narration&&narration.duration>duration()+.05;
  const fit=longVoice?[10,15,20,30].find(v=>v+.05>=narration.duration):null;
  if(mediaLoading)reasons.push("Зачекай, поки відкриється файл.");
  else if(!readyMedia())reasons.push("Додай запис екрана або скриншот.");
  if(scrollBusy)reasons.push("Триває аналіз гортання.");
  if(voiceBusy)reasons.push("Триває створення озвучення.");
  if(longVoice)reasons.push("Озвучення "+narration.duration.toFixed(1)+" с, а ролик — "+duration()+" с. "+(fit?"Збільш тривалість.":"Скороти текст та згенеруй озвучення повторно."));
  if(!rights)reasons.push("Підтвердь права на завантажені матеріали.");
  if(!adVpsReady)reasons.push(adVpsMessage);
  if(adJob&&["uploading","rendering"].includes(adJob.status)&&!exporting)reasons.push("Перевір стан попереднього завдання.");
  el("adExport").disabled=exporting||!!reasons.length;
  el("adConfirmAtExport").hidden=exporting||rights||!readyMedia();
  el("adRightsExport").checked=rights;
  el("adRightsExport").disabled=exporting;
  el("adFitDuration").hidden=exporting||!fit;el("adFitDuration").disabled=exporting;
  if(fit)el("adFitDuration").textContent="Збільшити тривалість до "+fit+" с";
  el("adExportGate").textContent=exporting?"":reasons.length?reasons.join(" "):"Усе готово до створення відео.";
  el("adExportGate").classList.toggle("ad-status-error",!exporting&&!!reasons.length);
 }
 function setTime(next){t=Math.max(0,Math.min(duration(),next));el("adClock").textContent=formatTime(t);el("adSeek").value=t}
 function drawText(c,txt,x,y,max,size,color="#fff",weight=800,maxLines=3){
  c.font=weight+" "+size+"px Arial, sans-serif";c.textAlign="center";c.textBaseline="top";c.fillStyle=color;
  let lines=[],line="";
  for(const word of txt.trim().split(/\s+/)){const trial=line?line+" "+word:word;if(line&&c.measureText(trial).width>max){lines.push(line);line=word}else line=trial}
  if(line)lines.push(line);if(lines.length>maxLines){lines=lines.slice(0,maxLines);lines[maxLines-1]+="…"}
  lines.forEach((s,i)=>c.fillText(s,x,y+i*size*1.14,max));return lines.length*size*1.14
 }
 function cover(c,img,x,y,w,h){const iw=img.videoWidth||img.naturalWidth,ih=img.videoHeight||img.naturalHeight;if(!iw||!ih)return;const s=Math.max(w/iw,h/ih),sw=w/s,sh=h/s;c.drawImage(img,(iw-sw)/2,(ih-sh)/2,sw,sh,x,y,w,h)}
 function logo(c,x,y,size){const img=logos[channel];if(img?.complete&&img.naturalWidth){c.save();round(c,x,y,size,size,size*.16);c.clip();c.drawImage(img,x,y,size,size);c.restore()}else{fillRound(c,x,y,size,size,size*.16,"#050608");drawText(c,"N↗",x+size/2,y+size*.25,size*.9,size*.46,channels[channel].accent)}}
 // Real uploaded pixels are used as the phone's screen; the demo is never exported.
 function texture(p){
  const cfg=channels[channel];pc.clearRect(0,0,340,680);
  const metal=pc.createLinearGradient(0,0,340,0);metal.addColorStop(0,"#6e747f");metal.addColorStop(.045,"#252831");metal.addColorStop(.50,"#15171a");metal.addColorStop(.94,"#383d47");metal.addColorStop(1,"#a4a8ae");
  fillRound(pc,0,0,340,680,43,metal);fillRound(pc,4,4,332,672,39,"#08090c");fillRound(pc,10,10,320,660,34,"#20242c");
  pc.save();round(pc,10,10,320,660,33);pc.clip();
  if(readyMedia()&&useSmooth())window.AdScroll.draw(pc,scrollResult,p,10,10,320,660);
  else if(readyMedia()&&(!(media instanceof HTMLVideoElement)||media.readyState>=2))cover(pc,media,10,10,320,660);
  else{
   pc.fillStyle="#151a22";pc.fillRect(10,10,320,660);logo(pc,37,44,58);drawText(pc,cfg.name,204,62,185,20,"#fff",700,1);
   pc.strokeStyle="#303947";pc.strokeRect(10,116,320,1);
   for(let j=0;j<3;j++){let y=148+j*160;fillRound(pc,26,y,288,142,13,"#232b36");fillRound(pc,40,y+16,50,45,7,cfg.accent+"55");fillRound(pc,102,y+19,190,9,4,"#77818e");fillRound(pc,102,y+37,151,8,4,"#515c6b");fillRound(pc,40,y+79,245,8,4,"#495464");fillRound(pc,40,y+96,212,8,4,"#495464")}
   fillRound(pc,38,581,264,65,13,"#080b10");drawText(pc,"Додай запис екрана",170,598,240,20,"#dbe1ec",600,2);
  }
  pc.restore(); // leave the user's status bar intact; no faux notch over their capture
  pc.strokeStyle="#6e727998";pc.lineWidth=1;round(pc,1,1,338,678,42);pc.stroke();
 }
 function drawPhone(cx,cy,height,angle,roll,p){
  texture(p);ctx.save();ctx.translate(cx,cy);ctx.rotate(roll);const w=height*.5,h=height,depth=w*2.7;
  const project=x=>{let u=(x-.5)*w,z=-Math.sin(angle)*u,k=depth/(depth+z);return {x:u*Math.cos(angle)*k,top:-h*k/2,bottom:h*k/2}};
  const l=project(0),r=project(1);
  ctx.save();ctx.shadowBlur=36;ctx.shadowOffsetY=18;ctx.shadowColor="#000a";fillRound(ctx,l.x+2,Math.max(l.top,r.top)+3,Math.max(1,r.x-l.x-4),Math.min(l.bottom,r.bottom)-Math.max(l.top,r.top)-6,30,"#07090c");ctx.restore();
  // Perspective projection across thin strips, preserving screen pixels (no fake motion).
  const strips=32;
  for(let i=0;i<strips;i++){const a=project(i/strips),b=project((i+1)/strips),x=i*340/strips,sw=340/strips,dh=(a.bottom-a.top+b.bottom-b.top)/2;
   ctx.drawImage(phone,x,0,Math.min(sw+.6,340-x),680,a.x,(a.top+b.top)/2,Math.max(.5,b.x-a.x+.8),dh)}
  ctx.restore()
 }
 function fadeIn(p,start,end){return smooth((p-start)/(end-start))}
 function windowAlpha(p,start,end,edge=.035){return fadeIn(p,start,start+edge)*(1-fadeIn(p,end-edge,end))}
 function notification(x,y,alpha,text){
  if(alpha<=0)return;const cfg=channels[channel];ctx.save();ctx.globalAlpha=alpha;ctx.translate(x,y);
  fillRound(ctx,0,0,270,72,16,"#171c27f5");ctx.strokeStyle=cfg.accent+"a0";ctx.lineWidth=1;round(ctx,0,0,270,72,16);ctx.stroke();logo(ctx,10,10,52);
  ctx.textAlign="left";ctx.textBaseline="top";ctx.fillStyle="#fff";ctx.font="700 15px Arial, sans-serif";ctx.fillText(cfg.name,73,13,185);ctx.fillStyle="#cbd1da";ctx.font="500 12px Arial, sans-serif";ctx.fillText(text,73,36,185);ctx.restore()
 }
 function render(at){
  const cfg=channels[channel],p=clamp(at/duration()),style=el("adStyle").value;
  ctx.setTransform(canvas.width/540,0,0,canvas.height/960,0,0);
  ctx.fillStyle=style==="minimal"?"#08090c":"#0b0e16";ctx.fillRect(0,0,540,960);
  if(style!=="minimal"){
   const glow=ctx.createRadialGradient(270+Math.sin(p*5)*140,360,0,270,460,620);
   glow.addColorStop(0,cfg.accent+(style==="color"?"e2":"6b"));glow.addColorStop(.42,cfg.accent+(style==="color"?"72":"26"));glow.addColorStop(1,"#080a10");ctx.fillStyle=glow;ctx.fillRect(0,0,540,960);
   ctx.strokeStyle=cfg.accent+"20";ctx.lineWidth=1;
   for(let i=0;i<4;i++){ctx.beginPath();ctx.ellipse(270,475,190+75*i,230+80*i,-.37,0,Math.PI*2);ctx.stroke()}
  }
  ctx.globalAlpha=.72;drawText(ctx,cfg.name.toUpperCase(),270,48,484,20,"#fff",700,1);ctx.globalAlpha=1;
  let outro=fadeIn(p,.72,.86);const intro=fadeIn(p,0,.13),middle=fadeIn(p,.2,.50);
  let angle=lerp(-.68,.22,intro)+Math.sin(p*8)*.16;let roll=lerp(-.13,.09,middle)-outro*.1;
  let ph=lerp(455,568,intro)*(1-outro*.41),cy=lerp(500,500+Math.sin(p*5)*18,intro)-outro*93;
  const hAlpha=1-fadeIn(p,.70,.90);
  ctx.save();ctx.globalAlpha=hAlpha;drawPhone(270+Math.sin(p*5)*24,cy,ph,angle,roll,p);ctx.restore();
  // Different phases overlap gently instead of hard cuts.
  const a=windowAlpha(p,-.12,.34,.08),b=windowAlpha(p,.29,.74,.07);
  if(a){ctx.save();ctx.globalAlpha=a;drawText(ctx,el("adHook").value||cfg.hook,270,100+(1-a)*12,488,39,"#fff",800,3);ctx.restore()}
  if(b){ctx.save();ctx.globalAlpha=b;drawText(ctx,el("adFeature").value||cfg.feature,270,98+(1-b)*12,488,36,"#fff",800,3);ctx.restore()}
  let n=windowAlpha(p,.38,.77,.07);
  notification(242+(1-n)*40,591,n,cfg.notice);
  const tagline=windowAlpha(p,.14,.76,.08);
  if(tagline){ctx.save();ctx.globalAlpha=tagline;drawText(ctx,cfg.notice,270,838,488,20,"#e4e6ec",600,2);ctx.restore()}
  if(outro){ctx.save();ctx.globalAlpha=outro;logo(ctx,132,205+(1-outro)*35,276);drawText(ctx,el("adCTA").value||"Підписуйся в Telegram",270,527+(1-outro)*25,482,39,"#fff",800,2);
   const handle=el("adLink").value.trim();
   fillRound(ctx,82,690,376,68,34,cfg.accent);drawText(ctx,"Telegram",270,709,337,27,"#11141a",800,1);
   if(handle)drawText(ctx,handle,270,787,470,23,"#fff",600,2);
   ctx.restore()}
 }
 function pauseMedia(){if(media instanceof HTMLVideoElement)media.pause();audioPreview.pause();voicePreview.pause()}
 function seekScreen(at){if(!useSmooth()&&media instanceof HTMLVideoElement&&Number.isFinite(media.duration)&&media.duration>0){const target=at%media.duration;if(Math.abs(media.currentTime-target)>.1||at===0){try{media.currentTime=target}catch{}}}}
 function stopPreview(reset=false){playing=false;cancelAnimationFrame(frameId);pauseMedia();el("adPlay").textContent="▶ Переглянути";if(reset){setTime(0);seekScreen(0)}if(!exporting)render(t)}
 window.stopAdPreview=()=>stopPreview();
 function playPreview(){if(exporting||scrollBusy)return;if(playing){stopPreview();return}if(t>=duration()-.05)setTime(0);seekScreen(t);let start=performance.now()-t*1000;playing=true;el("adPlay").textContent="Ⅱ Пауза";
  if(!useSmooth()&&media instanceof HTMLVideoElement)media.play().catch(()=>{});
  if(audioFile){try{if(Number.isFinite(audioPreview.duration)&&audioPreview.duration>0)audioPreview.currentTime=t%audioPreview.duration;audioPreview.volume=narration?.blob ? .18:.8;audioPreview.play().catch(()=>{})}catch{}}
  if(narration&&t<narration.duration){try{voicePreview.currentTime=t;voicePreview.play().catch(()=>{})}catch{}}
  function step(now){if(!playing)return;const at=(now-start)/1000;if(at>=duration()){setTime(duration());stopPreview();return}if(now-lastDraw>=1000/30-2){lastDraw=now;setTime(at);render(at)}frameId=requestAnimationFrame(step)}frameId=requestAnimationFrame(step)
 }
 function cancelScroll(){if(scrollAbort)scrollAbort.abort();scrollAbort=null;scrollBusy=false;el("adSmoothProgress").hidden=true}
 async function prepareScroll(){
  if(!readyMedia()||!el("adSmooth").checked)return;
  stopPreview(true);cancelScroll();scrollResult=null;resetResult();
  if(!window.AdScroll){smoothMessage("Модуль гортання недоступний. Онови сторінку.");return}
  if(!(media instanceof HTMLVideoElement)){
   scrollResult=window.AdScroll.buildImage(media);
   smoothMessage(scrollResult?"Довгий скриншот готовий · плавний автоматичний рух.":"Звичайний скриншот. Для гортання зроби довгий скриншот або додай запис.");
   render(0);updateControls();return
  }
  const controller=new AbortController(),token=mediaToken;scrollAbort=controller;scrollBusy=true;el("adSmoothProgress").hidden=false;el("adSmoothProgress").value=0;
  smoothMessage("Аналізую кадри та прибираю зупинки…");updateControls();
  try{
   const result=await window.AdScroll.analyze(mediaURL,controller.signal,p=>{if(scrollAbort===controller){el("adSmoothProgress").value=p;smoothMessage("Аналіз гортання · "+p+"%")}});
   if(controller.signal.aborted||mediaToken!==token)return;
   scrollResult=result;
   if(result){smoothMessage("Готово! Рух відновлено без пауз із послідовних кадрів.");status("Плавне гортання готове. Переглянь ролик перед експортом.")}
   else{smoothMessage("Не вдалося надійно з'єднати кадри. Використовую оригінальний запис; спробуй довгий скриншот або повільніший запис в одному напрямку.");status("Плавне гортання недоступне для цього запису. Експорт можливий із оригінальним записом.")}
  }catch(e){if(!controller.signal.aborted&&mediaToken===token)smoothMessage("Не вдалося проаналізувати гортання. Можна використати оригінальний запис або довгий скриншот.")}
  finally{if(scrollAbort===controller){scrollAbort=null;scrollBusy=false;el("adSmoothProgress").hidden=true;setTime(0);seekScreen(0);render(0);updateControls()}}
 }
 function clearMedia(){mediaToken++;cancelScroll();scrollResult=null;smoothMessage("Запиши стрічку в одному напрямку, навіть із паузами, або додай довгий скриншот.");stopPreview(true);if(media instanceof HTMLVideoElement){media.pause();media.removeAttribute("src");media.load()}media=null;if(mediaURL)URL.revokeObjectURL(mediaURL);mediaURL=null;mediaLoading=false;mediaError=false;el("adMedia").value="";el("adRights").checked=false;el("adMediaStatus").textContent="Без файлу доступний демонстраційний макет.";resetResult();status("Додай власний запис екрана або скриншот для експорту.");render(0);updateControls()}
 async function loadMedia(file){
  // Clear the previous URL but keep the newly chosen file selected.
  clearMedia();if(!file)return;const token=++mediaToken;mediaLoading=true;el("adMediaStatus").textContent="Відкриваю "+file.name+"…";updateControls();
  mediaURL=URL.createObjectURL(file);const video=file.type.startsWith("video/")||/\.(mp4|mov|webm|m4v)$/i.test(file.name);
  const item=video?document.createElement("video"):new Image();media=item;
  if(video){item.muted=true;item.loop=true;item.playsInline=true;item.preload="auto";item.addEventListener("seeked",()=>{if(token===mediaToken&&!playing&&!exporting)render(t)})}
  const event=video?"loadeddata":"load";
  try{
   await new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);item.removeEventListener(event,onload);item.removeEventListener("error",onerror)};const onload=()=>{clean();resolve()},onerror=()=>{clean();reject(Error("Не вдалося прочитати файл."))};item.addEventListener(event,onload);item.addEventListener("error",onerror);timer=setTimeout(()=>{clean();reject(Error("Файл не відкрився. Спробуй MP4 або PNG/JPG."))},20000);item.src=mediaURL});
   if(token!==mediaToken)return;if(video&&(!Number.isFinite(item.duration)||item.duration<=0))throw Error("Некоректна тривалість відео.");
   mediaLoading=false;el("adMediaStatus").textContent=file.name+(video?" · "+item.duration.toFixed(1)+" с":" · зображення");status(video?"Запис екрана готовий. Короткі записи повторюються, а довгі обрізаються.":"Скриншот готовий. Підтвердь права на матеріал.");seekScreen(0);render(0);if(el("adSmooth").checked)void prepareScroll()
  }catch(e){if(token!==mediaToken)return;mediaLoading=false;mediaError=true;el("adMediaStatus").textContent=e.message;status(e.message,true)}
  finally{if(token===mediaToken)updateControls()}
 }
 function clearNarration(){voicePreview.pause();voicePreview.removeAttribute("src");voicePreview.load();voicePreview.hidden=true;if(narrationURL)URL.revokeObjectURL(narrationURL);narrationURL=null;narration=null;el("adVoiceStatus").textContent="Озвучення ще не створено.";resetResult();updateControls()}
 function voiceLength(){if(narration)el("adVoiceStatus").textContent=narration.label+" · "+narration.duration.toFixed(1)+" с"+(narration.duration>duration()+.05?" · Обери довший ролик або скороти текст.":" · готово")}
 function voiceOptions(){const v=el("adVoice").value,eleven=v==="george"||v==="maks",local=v.startsWith("M");el("adVoiceTokenBox").hidden=!eleven&&v!=="mykyta";el("adVoiceTokenLabel").textContent=eleven?"Код повнолітнього власника":"Код підключення Termux";el("adVoiceConsentBox").hidden=!eleven&&!local;el("adVoiceLicense").hidden=!local;el("adVoiceConsentLabel").textContent=eleven?"Я повнолітній власник з дозволеним обліковим записом і правом комерційного використання голосу.":"Приймаю умови ліцензії локальної моделі.";el("adVoiceConsent").checked=false;el("adVoiceToken").value="";updateControls()}
 function fillVoiceText(){el("adNarration").value=[el("adHook").value,el("adFeature").value,el("adCTA").value].filter(Boolean).join(". ").slice(0,300);clearNarration()}
 async function generateVoice(){
  if(voiceBusy||exporting)return;const text=el("adNarration").value.trim();if(!text)return;
  stopPreview();clearNarration();const controller=new AbortController();voiceAbort=controller;voiceBusy=true;window.studioAdBusy=true;updateControls();el("adVoiceStatus").textContent="Підготовка голосу…";
  const v=el("adVoice").value,timer=setTimeout(()=>controller.abort(),v==="mykyta"||v.startsWith("M")?900000:65000);
  try{
   const result=await window.AdVoice.generate({text,voice:v,token:el("adVoiceToken").value.trim(),accept:el("adVoiceConsent").checked,signal:controller.signal,onStatus:s=>el("adVoiceStatus").textContent=s});
   if(controller.signal.aborted)return;narration=result;narrationURL=URL.createObjectURL(result.blob);voicePreview.src=narrationURL;voicePreview.hidden=false;voiceLength();
  }catch(e){el("adVoiceStatus").textContent=controller.signal.aborted?"Озвучення скасовано або час очікування вичерпано. Надісланий хмарний запит міг витратити кредити.":e.message}
  finally{clearTimeout(timer);voiceAbort=null;voiceBusy=false;window.studioAdBusy=false;updateControls()}
 }
 function clearAudio(){audioToken++;audioPreview.pause();audioPreview.removeAttribute("src");audioPreview.load();if(audioURL)URL.revokeObjectURL(audioURL);audioURL=null;audioFile=null;el("adAudio").value="";el("adAudioStatus").textContent="Без звуку";resetResult();updateControls()}
 function setAudio(file){clearAudio();if(!file)return;stopPreview();const token=++audioToken;audioFile=file;audioURL=URL.createObjectURL(file);audioPreview.src=audioURL;el("adAudioStatus").textContent=file.name;el("adRights").checked=false;audioPreview.onerror=()=>{if(token===audioToken&&audioFile){el("adAudioStatus").textContent="Не вдалося відкрити аудіо.";status("Спробуй MP3, WAV або M4A.",true)}};updateControls()}
 function choose(key){if(exporting||voiceBusy)return;stopPreview(true);channel=key;const cfg=channels[key];el("adHook").value=cfg.hook;el("adFeature").value=cfg.feature;el("adLink").value="";if(!voiceBusy)fillVoiceText();for(const b of el("adChannels").children)b.setAttribute("aria-pressed",String(b.dataset.channel===key));resetResult();render(0)}
 for(const [key,cfg] of Object.entries(channels)){
  const img=new Image();img.src="/ad-assets/"+key+".webp";logos[key]=img;img.onload=()=>{if(channel===key&&!playing&&!exporting)render(t)};
  const b=document.createElement("button");b.type="button";b.className="ad-channel";b.style.setProperty("--channel",cfg.accent);b.dataset.channel=key;b.setAttribute("aria-pressed",String(channel===key));const pic=document.createElement("img");pic.src=img.src;pic.alt="";b.append(pic,document.createTextNode(cfg.name));b.onclick=()=>choose(key);el("adChannels").append(b)
 }
 el("adTab").onclick=()=>{showStudioTab(false);el("historyView").hidden=true;el("historyTab").setAttribute("aria-selected","false");el("editorView").hidden=true;el("adView").hidden=false;el("editorTab").setAttribute("aria-selected","false");el("adTab").setAttribute("aria-selected","true");render(t);void checkAdVps()};
 el("adPlay").onclick=playPreview;el("adStop").onclick=()=>stopPreview(true);
 el("adSeek").oninput=()=>{stopPreview();setTime(Number(el("adSeek").value));seekScreen(t);render(t)};
 el("adMedia").onchange=()=>{void loadMedia(el("adMedia").files[0])};el("adRemoveMedia").onclick=clearMedia;
 el("adAudio").onchange=()=>setAudio(el("adAudio").files[0]);el("adRemoveAudio").onclick=clearAudio;
 el("adRights").onchange=updateControls;
 el("adRightsExport").onchange=()=>{el("adRights").checked=el("adRightsExport").checked;updateControls()};
 el("adFitDuration").onclick=()=>{if(!narration)return;const fit=[10,15,20,30].find(v=>v+.05>=narration.duration);if(!fit)return;el("adDuration").value=String(fit);el("adDuration").dispatchEvent(new Event("input",{bubbles:true}))};
 el("adVoice").onchange=()=>{clearNarration();voiceOptions()};el("adNarration").oninput=clearNarration;el("adUseText").onclick=fillVoiceText;el("adGenerateVoice").onclick=()=>void generateVoice();el("adVoiceRemove").onclick=clearNarration;el("adVoiceCancel").onclick=()=>voiceAbort?.abort();
 el("adSmooth").onchange=()=>{stopPreview(true);resetResult();if(el("adSmooth").checked){if(scrollResult){smoothMessage("Плавне гортання готове.");render(0);updateControls()}else void prepareScroll()}else{cancelScroll();smoothMessage("Звичайний запис без виправлення руху.");seekScreen(0);render(0);updateControls()}};
 for(const id of ["adCTA","adHook","adLink","adFeature","adDuration","adQuality","adFPS","adStyle"]){el(id).oninput=()=>{if(exporting)return;stopPreview();resetResult();el("adSeek").max=duration();el("adTotal").textContent=formatTime(duration());voiceLength();updateControls();setTime(t);seekScreen(t);render(t)}}
 // The complete soundtrack is mixed offline at a fixed duration. Silence
 // after narration is explicit PCM, not a disconnected/ended audio source.
 async function mixAdSound(length){
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!Offline)throw Error("Браузер не підтримує підготовку звуку.");
  const rate=48000,offline=new Offline(2,Math.round(length*rate),rate);
  if(audioFile){
   const b=await offline.decodeAudioData(await audioFile.arrayBuffer());
   if(!b.duration)throw Error("Порожня аудіодоріжка.");
   const music=offline.createBufferSource(),gain=offline.createGain(),volume=narration?.blob ? .18:.85;
   music.buffer=b;music.loop=true;music.connect(gain);gain.connect(offline.destination);
   gain.gain.setValueAtTime(0,0);gain.gain.linearRampToValueAtTime(volume,.20);gain.gain.setValueAtTime(volume,length-.50);gain.gain.linearRampToValueAtTime(0,length);music.start(0);music.stop(length)
  }
  if(narration){
   const b=await offline.decodeAudioData(await narration.blob.arrayBuffer());
   if(b.duration>length+.05)throw Error("Озвучення довше за ролик.");
   const voice=offline.createBufferSource(),gain=offline.createGain();voice.buffer=b;gain.gain.value=.93;voice.connect(gain);gain.connect(offline.destination);voice.start(0)
  }
  return offline.startRendering()
 }
 function persistAdJob(j){adJob=j;try{localStorage.setItem(adJobKey,JSON.stringify(j))}catch{}}
 async function checkAdVps(){
  try{
   const r=await renderRequest("health");
   adVpsReady=!!r.ready&&!!r.ads;
   adVpsMessage=adVpsReady?(r.active?"VPS підключено · є активне завдання":"VPS підключено · MP4 · 30/60 FPS"):"VPS підключено, але потрібно оновити серверний рендерер.";
  }catch(e){adVpsReady=false;adVpsMessage="VPS недоступний · "+(e.message||"перевір підключення")}
  el("adVpsStatus").textContent=adVpsMessage;updateExportGate();return adVpsReady
 }
 function lockAd(value){exporting=window.studioAdBusy=value;updateControls()}
 function showAdDownload(j,d){
  const a=el("adDownload");a.href=serverRenderURL("download",j.id);a.download=j.channel+"-ad.mp4";a.hidden=false;
  el("adProgress").hidden=false;el("adProgress").value=100;el("adState").textContent="Відео готове";
  status("Готово на VPS · "+Number(d.duration||j.duration).toFixed(1)+" с · "+j.fps+" FPS · "+j.quality+"p · MP4.")
 }
 async function cancelAd(){
  if(!adJob)return;
  try{await renderRequest("cancel",{id:adJob.id,method:"POST"});status("Зупиняю завдання на VPS…")}
  catch(e){status(e.message,true)}
 }
 async function pollAd(j){
  if(adPolling)return;adPolling=true;lockAd(true);cancelExport=cancelAd;el("adProgress").hidden=false;
  try{
   let failures=0;
   for(;;){
    let d;
    try{d=await renderRequest("status",{id:j.id});failures=0}
    catch(e){if(e.status===404){persistAdJob(null);throw Error("Завдання відсутнє на VPS. Створи нове.")}
     status("Зв’язок з VPS перервано. Завдання може продовжуватися; натисни «Оновити стан VPS».",true);
     if(++failures>=3)break;await new Promise(r=>setTimeout(r,3500));continue}
    if(d.status==="done"){persistAdJob({...j,status:"done",duration:d.duration});showAdDownload(j,d);break}
    if(d.status==="error"){persistAdJob({...j,status:"error"});el("adState").textContent="Помилка";throw Error(d.error||"Рендеринг зупинено.")}
    if(d.status==="uploading"){status("Передача файлів була перервана. Скасуй попереднє завдання, щоб запустити нове.",true);break}
    el("adState").textContent="Рендеринг на VPS";el("adProgress").value=d.percent||0;status(d.stage+" · "+Math.round(d.percent||0)+"%");await new Promise(r=>setTimeout(r,1800))
   }
  }catch(e){status(e.message,true)}
  finally{adPolling=false;cancelExport=null;lockAd(false);el("adCancel").hidden=!(adJob&&["uploading","rendering"].includes(adJob.status));void checkAdVps()}
 }
 async function imageBlob(source){
  const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
  const scale=Math.min(1,1080/w,10000/h),c=document.createElement("canvas");c.width=Math.max(2,Math.round(w*scale));c.height=Math.max(2,Math.round(h*scale));c.getContext("2d").drawImage(source,0,0,c.width,c.height);
  return new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error("Не вдалося підготувати скриншот.")),"image/jpeg",.94))
 }
 async function exportVideo(){
  if(exporting||scrollBusy||voiceBusy||!adVpsReady||(narration&&narration.duration>duration()+.05)||!readyMedia()||!el("adRights").checked)return;
  if(adJob&&["rendering","uploading"].includes(adJob.status)){status("Спочатку перевір стан попереднього завдання на VPS.",true);return}
  stopPreview(true);resetResult();lockAd(true);el("adState").textContent="Підготовка";el("adProgress").hidden=false;el("adProgress").value=0;
  let canceled=false,j=null,started=false;
  cancelExport=()=>{canceled=true;if(j)void cancelAd()};
  try{
   if(!await checkAdVps())throw Error(adVpsMessage);
   const length=duration(),withAudio=!!audioFile||!!narration,quality=Number(el("adQuality").value),fps=Number(el("adFPS").value);
   status("Підготовка матеріалів для VPS…");
   let screen,kind,scroll=false,reverse=false;
   if(useSmooth()){
    const s=scrollResult;scroll=true;kind="image";reverse=!!s.reverse;
    if(s.kind==="image")screen=await imageBlob(s.image);
    else{const c=document.createElement("canvas");c.width=s.fw;c.height=s.top+s.image.height+s.bottom;const g=c.getContext("2d");g.drawImage(s.chrome,0,0,s.fw,s.top,0,0,s.fw,s.top);g.drawImage(s.image,0,s.top);g.drawImage(s.chrome,0,s.fh-s.bottom,s.fw,s.bottom,0,s.top+s.image.height,s.fw,s.bottom);screen=await imageBlob(c)}
   }else if(media instanceof HTMLVideoElement){kind="video";screen=await (await fetch(mediaURL)).blob()}
   else{kind="image";screen=await imageBlob(media)}
   const lr=await fetch("/ad-assets/"+channel+".webp");if(!lr.ok)throw Error("Не вдалося завантажити логотип.");
   const files=[{slot:"0",blob:screen},{slot:"1",blob:await lr.blob()}];
   if(withAudio)files.push({slot:"audio",blob:audioWav([await mixAdSound(length)])});
   for(const f of files)if(!f.blob.size||f.blob.size>100*1024*1024)throw Error("Один файл перевищує ліміт 100 МБ.");
   if(canceled)throw Error("Скасовано");
   const manifest={quality,fps,format:"vertical",style:"ad",duration:length,scenes:[{kind},{kind:"image"}],audio:withAudio,ad:{channel,theme:el("adStyle").value,hook:el("adHook").value,feature:el("adFeature").value,cta:el("adCTA").value,link:el("adLink").value,notice:channels[channel].notice,scroll,reverse}};
   const {id}=await renderRequest("create",{method:"POST",body:JSON.stringify(manifest),headers:{"Content-Type":"application/json"}});
   j={id,channel,duration:length,quality,fps,status:"uploading"};persistAdJob(j);
   for(let i=0;i<files.length;i++){
    if(canceled)throw Error("Скасовано");const f=files[i];
    status("Завантажую на VPS · "+(i+1)+"/"+files.length+" · "+(f.blob.size/1048576).toFixed(1)+" МБ");
    await renderRequest("upload",{id,slot:f.slot,method:"PUT",body:f.blob,headers:{"Content-Type":"application/octet-stream","X-Render-Bytes":String(f.blob.size)}})
   }
   if(canceled)throw Error("Скасовано");
   // Mark as rendering before the request: the VPS can start even if the response is lost.
   started=true;persistAdJob({...j,status:"rendering"});await renderRequest("start",{id,method:"POST"});await pollAd(adJob)
  }catch(e){
   if(j&&!started){try{await renderRequest("cancel",{id:j.id,method:"POST"});persistAdJob({...j,status:"error"})}catch{}}
   el("adState").textContent=canceled?"Скасовано":"Помилка";status(started?"Не вдалося отримати відповідь VPS. Натисни «Оновити стан VPS».":e.message||"Не вдалося створити ролик.",!canceled)
  }finally{cancelExport=null;lockAd(false);el("adCancel").hidden=!(adJob&&["uploading","rendering"].includes(adJob.status));void checkAdVps()}
 }
 el("adExport").onclick=()=>void exportVideo();
 el("adCancel").onclick=async()=>{if(cancelExport)cancelExport();else{await cancelAd();if(adJob)void pollAd(adJob)}};
 el("adVpsRefresh").onclick=async()=>{if(await checkAdVps()&&adJob&&adJob.status!=="error")void pollAd(adJob)};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&!exporting)stopPreview()});
 fillVoiceText();voiceOptions();render(0);updateControls();
 void checkAdVps().then(ok=>{if(ok&&adJob&&adJob.status!=="error"&&adJob.status!=="done")void pollAd(adJob)});
})();
