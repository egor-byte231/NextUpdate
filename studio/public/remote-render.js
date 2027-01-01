"use strict";
// Stable FPS renders on the configured VPS; local preview remains unchanged.
const remoteStateKey="nextupdate-vps-job-v1";
let remoteJob=null,remotePolling=false,remoteConfigured=false;
const serverRenderURL=(action,id="",slot="")=>"/api/render?"+new URLSearchParams({action,...(id?{id}:{}),...(slot!==""?{slot}: {})});
async function renderRequest(action,{id="",slot="",method="GET",body,headers}={}){
 const r=await fetch(serverRenderURL(action,id,slot),{method,body,headers,cache:"no-store"});
 let d=await r.json().catch(()=>({error:"Некоректна відповідь VPS"}));
 if(!r.ok){const e=Error(d.error||"Помилка VPS");e.status=r.status;throw e}return d;
}
function persistRemote(j){remoteJob=j;try{localStorage.setItem(remoteStateKey,JSON.stringify(j))}catch{}}
function remoteStatus(message){$("remoteRenderStatus").textContent=message}
function showRemoteDownload(j){
 const a=$("remoteDownload");a.href=serverRenderURL("download",j.id);a.download=(j.title||"next-update")+".mp4";a.hidden=false;
}
async function checkRemote(){
 try{const r=await renderRequest("health");remoteConfigured=!!r.ready;remoteStatus(r.active?"VPS підключено · є активне завдання":"VPS підключено · 30/60 FPS");return true}
 catch(e){remoteConfigured=e.status!==503;remoteStatus(remoteConfigured?e.message:"VPS ще не підключено · локальний експорт 30 FPS");return false}
}
function buildRemoteManifest(kind){
 const duration=timelineDuration(), parts=clips.length?clips.map((c,i)=>({text:segments[i]||"",duration:c.duration})):estimateParts();
 const sceneList=visual?[{asset:visual,assetBlob:visualBlob,text:$("title").value,duration}]:mediaScenes.length?mediaScenes:[{text:$("title").value||$("script").value,duration}];
 const count=mediaScenes[0]?.parts||parts.length,weights=clips.length===count&&clips.length>1&&segments.length===count?clips.map(c=>c.duration):estimateParts().length===count?estimateParts().map(p=>p.duration):Array(count).fill(1);
 const sum=weights.reduce((a,b)=>a+b,0)||1, files=[];let elapsed=0;
 const scenes=sceneList.map((s,i)=>{
  const d=i===sceneList.length-1?duration-elapsed:s.duration||weights.slice(s.from,s.to).reduce((a,b)=>a+b,0)*duration/sum;
  elapsed+=d;const kind=s.asset?(s.asset.tagName==="VIDEO"?"video":"image"):"none";
  if(kind!=="none"){if(!s.assetBlob)throw Error("Відсутній файл кадру "+(i+1));files.push({slot:String(i),blob:s.assetBlob})}
  return {kind,duration:d,start:s.startOffset||0,end:s.endOffset??null,text:s.text||""};
 });
 let at=0;const captions=$("subs").checked?parts.map(p=>{const c={start:Math.min(duration,at),end:Math.min(duration,at+p.duration),text:p.text};at+=p.duration;return c}):[];
 if(kind==="voiced"){const a=currentAudioFile();if(!a?.blob)throw Error("Спочатку додай озвучення");files.push({slot:"audio",blob:a.blob})}
 return {manifest:{quality:Number($("exportQuality").value),fps:Number($("exportFPS").value),format:$("format").value,style:$("videoStyle").value==="classic"?"classic":"dynamic",duration,scenes,captions,audio:kind==="voiced",title:$("title").value},files};
}
async function remotePoll(j,autoDownload=false){
 if(remotePolling)return;remotePolling=true;busy=true;buttons();$("remoteCancel").hidden=false;
 try{
  let failures=0;
  for(;;){
   let d;
   try{d=await renderRequest("status",{id:j.id})}catch(e){if(e.status===404){remoteStatus("Завдання відсутнє на VPS");break}remoteStatus("Зв'язок перервано · завдання на VPS може продовжуватися");if(++failures>=3)break;await new Promise(r=>setTimeout(r,5000));continue}
   failures=0;
   if(d.status==="done"){
    persistRemote({...j,status:"done"});showRemoteDownload(j);remoteStatus("Готово · "+j.quality+"p · "+j.fps+" FPS");task("Відео готове",100,clock(d.duration)+" · "+d.frames+" кадрів · MP4","done");
    if(autoDownload&&!document.hidden)$("remoteDownload").click();
    // Only attach a local history copy when this is still the exact open project.
    if(autoDownload&&historyId===j.project&&d.size<=80*1024*1024){
     try{const r=await fetch(serverRenderURL("download",j.id));if(r.ok){const blob=await r.blob();const file={blob,name:historyFilename(j.title,j.kind,blob),quality:j.quality+"p",fps:j.fps,verifiedDuration:d.duration,frameCount:d.frames,exportVersion:2};historyOutputs[j.kind]=file;historyRerenderLinks();await historySaveCurrent(j.kind,file)}}catch{}
    }
    break;
   }
   if(d.status==="error"){persistRemote({...j,status:"error"});taskError(d.error||"Рендеринг зупинено");remoteStatus(d.error||"Рендеринг зупинено");break}
   if(d.status==="uploading"&&!autoDownload){remoteStatus("Завантаження було перервано. Скасуй завдання й запусти його знову.");break}
   task(d.stage,d.percent,"VPS · "+j.quality+"p · "+j.fps+" FPS · "+(d.status==="rendering"?"рендеринг на сервері":"підготовка"));await new Promise(r=>setTimeout(r,1300));
  }
 }finally{remotePolling=false;$("remoteCancel").hidden=remoteJob?.status==="done"||remoteJob?.status==="error";busy=false;buttons()}
}
async function tryRemoteExport(kind){
 busy=true;buttons();
 try{
  const ready=await checkRemote();
  if(!ready){if(remoteConfigured||Number($("exportFPS").value)===60){taskError("VPS недоступний. 60 FPS потребує серверного рендерингу.");return true}return false}
  const checks=[];if(!$("verified").checked)checks.push("Факти сценарію перевірено.");if(visual&&!$("rights").checked)checks.push("Права на власні медіа підтверджено.");if(hasAutoMedia()&&!$("mediaReview").checked)checks.push("Кадри та їхні ліцензії перевірено.");
  if(checks.length){if(!confirm("Підтверди перед експортом:\n"+checks.join("\n")))return true;$("verified").checked=true;if(visual)$("rights").checked=true;if(hasAutoMedia())$("mediaReview").checked=true}
  if(!confirm("Передати сценарій, вибрані медіа та озвучення на твій VPS для рендерингу?"))return true;
  const {manifest,files}=buildRemoteManifest(kind);
  if(manifest.duration>180)throw Error("VPS підтримує відео до 3 хвилин");
  await historySaveCurrent();
  task("Підготовка серверного монтажу",0,"Створюю завдання на VPS");
  const {id}=await renderRequest("create",{method:"POST",body:JSON.stringify(manifest),headers:{"Content-Type":"application/json"}});
  const j={id,kind,title:manifest.title,quality:manifest.quality,fps:manifest.fps,project:historyId,status:"uploading"};persistRemote(j);$("remoteDownload").hidden=true;$("remoteCancel").hidden=false;
  try{
   for(let i=0;i<files.length;i++){if(remoteJob?.status==="error")throw Error("Скасовано");const f=files[i];task("Передача матеріалів на VPS",Math.round(i/files.length*100),"Файл "+(i+1)+"/"+files.length+" · "+(f.blob.size/1048576).toFixed(1)+" МБ");
    await renderRequest("upload",{id,slot:f.slot,method:"PUT",body:f.blob,headers:{"X-Render-Bytes":String(f.blob.size),"Content-Type":"application/octet-stream"}})}
   if(remoteJob?.status==="error")throw Error("Скасовано");await renderRequest("start",{id,method:"POST"});persistRemote({...j,status:"rendering"});await remotePoll(remoteJob,true)
  }catch(e){await renderRequest("cancel",{id,method:"POST"}).catch(()=>{});persistRemote({...j,status:"error"});throw e}
  return true;
 }catch(e){taskError(e.message);return true}
 finally{busy=false;buttons()}
}
$("remoteCancel").onclick=async()=>{if(!remoteJob)return;try{await renderRequest("cancel",{id:remoteJob.id,method:"POST"});persistRemote({...remoteJob,status:"error"});$("remoteCancel").hidden=true;remoteStatus("Зупинення…")}catch(e){remoteStatus(e.message)}};
$("remoteRefresh").onclick=async()=>{await checkRemote();if(remoteJob){if(remoteJob.status==="done")showRemoteDownload(remoteJob);else if(remoteJob.status!=="error")void remotePoll(remoteJob)}};
$("exportFPS").onchange=()=>{historyInvalidateOutput();buttons()};
try{remoteJob=JSON.parse(localStorage.getItem(remoteStateKey)||"null")}catch{}
void checkRemote().then(ready=>{if(ready&&remoteJob){if(remoteJob.status==="done")showRemoteDownload(remoteJob);else if(remoteJob.status!=="error")void remotePoll(remoteJob)}});
