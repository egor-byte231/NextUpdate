"use strict";
(() => {
 function local(text,voice,signal,onStatus){
  return new Promise((resolve,reject)=>{
   let worker;const cleanup=()=>{worker?.terminate();signal.removeEventListener("abort",cancel)};
   const cancel=()=>{cleanup();reject(new DOMException("Скасовано","AbortError"))};
   if(signal.aborted){cancel();return}
   try{worker=new Worker("/tts-worker.js",{type:"module"});signal.addEventListener("abort",cancel,{once:true});
    worker.onmessage=({data:d})=>{if(d.id!==1)return;if(d.type==="progress"){onStatus(d.message||"Синтезую голос…");return}cleanup();if(d.type==="done")resolve(d.clips);else reject(Error(d.message||"Помилка моделі."))};
    worker.onerror=()=>{cleanup();reject(Error("Не вдалося завантажити локальну модель."))};
    worker.postMessage({type:"generate",id:1,parts:[text],voice,quality:8,speed:1.05})
   }catch(e){cleanup();reject(e)}
  })
 }
 async function request(url,body,headers,signal,local=false){
  const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body),cache:"no-store",signal,...(local?{mode:"cors",credentials:"omit"}:{})});
  if(!res.ok){const d=await res.json().catch(()=>({}));throw Error(d.error||"Сервіс озвучення недоступний.")}
  return res.blob()
 }
 async function generate({text,voice,token,accept,signal,onStatus}){
  let blob,label;
  if(voice==="george"||voice==="maks"){
   if(!token||!accept)throw Error("Потрібне підтвердження та код повнолітнього власника ElevenLabs.");
   const names={george:"Георгій",maks:"Макс Цукренко"};
   try{onStatus("Озвучення · "+names[voice]+"…");blob=await request("/api/speak",{text,voice},{"X-Studio-Owner-Token":token},signal);label=names[voice]}
   catch(e){if(signal.aborted)throw e;onStatus("ElevenLabs недоступний · резервний Остап…");blob=await request("/api/ostap",{text},{},signal);label="Остап (резервний)"}
  }else if(voice==="ostap"){onStatus("Озвучення · Остап…");blob=await request("/api/ostap",{text},{},signal);label="Остап"}
  else if(voice==="mykyta"){if(!token)throw Error("Введи код локальної моделі з Termux.");onStatus("Озвучення · Микита…");blob=await request("http://127.0.0.1:8765/speak",{text},{Authorization:"Bearer "+token},signal,true);label="Микита"}
  else{
   if(!accept)throw Error("Потрібно прийняти умови ліцензії локальної моделі.");
   const clips=await local(text,voice,signal,onStatus);const ac=new OfflineAudioContext(1,1,24000);const buffers=clips.map(c=>{const b=ac.createBuffer(1,c.samples.length,c.sampleRate);b.copyToChannel(c.samples,0);return b});blob=audioWav(buffers);label=voice+" · Supertonic"
  }
  if(signal.aborted)throw new DOMException("Скасовано","AbortError");
  const ac=new OfflineAudioContext(1,1,44100),buf=await ac.decodeAudioData(await blob.arrayBuffer());
  return {blob,label,duration:buf.duration}
 }
 window.AdVoice={generate}
})();
