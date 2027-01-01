"use strict";
// Local-only project history. Media blobs and output files are stored, not just temporary blob URLs.
let historyRenderVersion=0,historyId=null,historyDB=null,historyQueue=Promise.resolve(),historyOutputs=Object.create(null),historyLinks=[],historyViewLinks=[],historyRestoring=false,historyAudio=null;
const historyNames={audio:"Аудіо (WAV)",silent:"Відео без аудіо",voiced:"Відео з аудіо",credits:"Джерела та авторство",recovery:"Неперевірений запис"};
const historyUid=()=>globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
function historyMessage(text){$("exportNotice").textContent=text;$("historyStatus").textContent=text}
function historyOpen(){
 if(!historyDB)historyDB=new Promise((resolve,reject)=>{
  const req=indexedDB.open("next-update-studio-history",1);
  req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore("projects",{keyPath:"id"});const files=db.createObjectStore("files",{keyPath:"key"});files.createIndex("project","project")};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Сховище заблоковано іншою вкладкою"));
 }).catch(e=>{historyDB=null;throw e});
 return historyDB;
}
const reqValue=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const txDone=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error("Операцію скасовано"))});
async function historyGet(store,key){const db=await historyOpen();return reqValue(db.transaction(store).objectStore(store).get(key))}
async function historyAll(){const db=await historyOpen();return reqValue(db.transaction("projects").objectStore("projects").getAll())}
function audioWav(buffers){
 if(!buffers.length)return null;
 const rate=Math.max(...buffers.map(b=>b.sampleRate)),channels=Math.min(2,Math.max(...buffers.map(b=>b.numberOfChannels))),lengths=buffers.map(b=>Math.round(b.duration*rate)),frames=lengths.reduce((a,b)=>a+b,0),bytes=frames*channels*2;
 if(bytes>120*1024*1024)throw Error("Аудіо завелике для локального WAV");
 const out=new ArrayBuffer(44+bytes),v=new DataView(out);const str=(offset,t)=>{for(let i=0;i<t.length;i++)v.setUint8(offset+i,t.charCodeAt(i))};
 str(0,"RIFF");v.setUint32(4,36+bytes,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,bytes,true);
 let offset=44;
 buffers.forEach((b,j)=>{const src=Array.from({length:channels},(_,ch)=>b.getChannelData(Math.min(ch,b.numberOfChannels-1)));for(let i=0;i<lengths[j];i++){const at=Math.min(b.length-1,i*b.sampleRate/rate),lo=Math.floor(at),hi=Math.min(b.length-1,lo+1),f=at-lo;for(let ch=0;ch<channels;ch++){const x=Math.max(-1,Math.min(1,src[ch][lo]*(1-f)+src[ch][hi]*f));v.setInt16(offset,x<0?Math.round(x*32768):Math.round(x*32767),true);offset+=2}}});
 return new Blob([out],{type:"audio/wav"});
}
function historyFilename(title,kind,blob){const base=(title||"next-update").replace(/[^\p{L}\p{N}._ -]/gu,"").trim().slice(0,75)||"next-update";const suffix={audio:"аудіо",silent:"без-озвучки",voiced:"з-озвучкою",credits:"джерела",recovery:"неперевірений-запис"}[kind];const ext=kind==="audio"?"wav":kind==="credits"?"txt":blob.type.includes("mp4")?"mp4":"webm";return base+"-"+suffix+"."+ext}
// Real browser download anchors, not a simulated in-app transfer.
const downloadLeases=new Set();
function markDownload(url){downloadLeases.add(url);setTimeout(()=>downloadLeases.delete(url),30*60*1000)}
function releaseDownloadURL(url){if(!url)return;if(downloadLeases.has(url))setTimeout(()=>URL.revokeObjectURL(url),30*60*1000);else URL.revokeObjectURL(url)}
function nativeDownloadLink(file,text,cls="",links=null){
 const a=document.createElement("a"),url=URL.createObjectURL(file.blob);a.href=url;a.download=file.name;a.textContent=text;a.className=cls;
 if(links)links.push(url);else setTimeout(()=>URL.revokeObjectURL(url),30*60*1000);
 a.onclick=()=>{markDownload(url);const message="Запит на завантаження передано Chrome. Перевір розділ «Завантаження» браузера.";$("downloadStatus").textContent=message;if(!$("historyView").hidden)$("historyStatus").textContent=message};
 return a
}
function historyDownload(blob,name){
 if(!blob?.size)throw Error("Файл порожній. Створи його заново.");
 const a=nativeDownloadLink({blob,name},"Завантажити");a.style.display="none";document.body.append(a);a.click();a.remove();
}
function historyRerenderLinks(){for(const url of historyLinks)releaseDownloadURL(url);historyLinks=[];const target=$("currentDownloads");target.replaceChildren();for(const kind of ["audio","silent","voiced","recovery"]){const f=historyOutputs[kind];if(!f?.blob?.size)continue;target.append(nativeDownloadLink(f,"↓ "+historyNames[kind]+" · "+(f.blob.size/1048576).toFixed(1)+" МБ"+((kind==="silent"||kind==="voiced")&&f.exportVersion!==2?" · старий запис":kind==="recovery"?" · неперевірено":" · готовий файл"),"",historyLinks))}}
function historyNewProject(){if(historyRestoring)return;historyId=null;historyOutputs=Object.create(null);historyAudio=null;historyRerenderLinks()}
function historyInvalidateOutput(){if(historyRestoring)return;if(historyOutputs.silent||historyOutputs.voiced||historyOutputs.recovery){historyId=null;delete historyOutputs.silent;delete historyOutputs.voiced;delete historyOutputs.recovery;historyRerenderLinks()}}
function historyResetAudio(){if(historyRestoring)return;historyAudio=null;delete historyOutputs.audio;historyRerenderLinks()}
function historyStartMontage(){if(historyRestoring)return;if(historyId){historyId=null;delete historyOutputs.silent;delete historyOutputs.voiced;delete historyOutputs.recovery;historyRerenderLinks()}}
function currentAudioFile(){if(!clips.length)return null;if(!historyAudio){const blob=audioWav(clips);historyAudio={blob,name:historyFilename($("title").value,"audio",blob),durations:clips.map(c=>c.duration)}}return historyAudio}
function currentCreditFile(){
 const list=typeof mediaScenes!=="undefined"?mediaScenes.flatMap((s,i)=>{const x=s.choices[s.selected];return s.asset&&x?["Кадр "+(i+1)+": "+x.title+"\nАвтор: "+(x.author||"не зазначено")+"\nДжерело: "+(x.page||"власний файл")+"\nЛіцензія: "+x.license+" "+(x.licenseURL||"")+"\nЗміни: монтаж, обрізання кадру, звук вимкнено. Ілюстрація, може не показувати описану подію."]:[]}):[];
 if(visual)list.push("Власний файл: права підтверджує редактор.");
 if(!list.length)return null;const blob=new Blob(["Вказуйте авторство у супровідному описі публікації відповідно до умов ліцензії.\n\n"+list.join("\n\n")],{type:"text/plain;charset=utf-8"});return {blob,name:historyFilename($("title").value,"credits",blob)}
}
function historySaveCurrent(extraKind=null,extraFile=null){try{return historySaveCurrentImpl(extraKind,extraFile)}catch(e){historyMessage("Не вдалося підготувати історію: "+e.message);return Promise.resolve(false)}}
function historySaveCurrentImpl(extraKind=null,extraFile=null){
 if(historyRestoring)return Promise.resolve(false);
 if(!$("script").value.trim()&&!clips.length&&!visual&&!(typeof hasAutoMedia==="function"&&hasAutoMedia()))return Promise.resolve(false);
 const id=historyId||(historyId=historyUid()),title=$("title").value.trim()||"Монтаж без назви",audio=currentAudioFile(),credits=currentCreditFile();
 if(audio){historyOutputs.audio=audio}if(extraKind&&extraFile)historyOutputs[extraKind]=extraFile;historyRerenderLinks();
 // Capture references synchronously, before editing releases the source URLs.
 const sceneData=typeof mediaScenes!=="undefined"?mediaScenes.map(s=>{const {asset,assetBlob,objectURL,...data}=s;return {data:JSON.parse(JSON.stringify(data)),kind:asset?.tagName==="VIDEO"?"video":"image",url:objectURL,blob:assetBlob}}):[];
 const mediaSnapshot=Promise.all(sceneData.map(async s=>{try{return {data:s.data,kind:s.kind,blob:s.blob||(s.url?await (await fetch(s.url)).blob():null)}}catch{return {data:{...s.data,selected:-1},kind:s.kind,blob:null,missing:true}}}));
 const visualKind=visual?.tagName==="VIDEO"?"video":"image";const visualSnapshot=visual&&visualURL?(visualBlob?Promise.resolve(visualBlob):fetch(visualURL).then(r=>r.blob())).then(blob=>({blob,kind:visualKind})).catch(()=>({missing:true})):Promise.resolve(null);
 const project={id,title,script:$("script").value,updatedAt:Date.now(),format:$("format").value,style:$("videoStyle").value,quality:$("exportQuality").value,fps:Number($("exportFPS")?.value||30),mode:$("mediaMode").value,subs:$("subs").checked,verified:$("verified").checked,rights:$("rights").checked,review:$("mediaReview").checked,segments:[...segments],durations:audio?.durations||[],duration:timelineDuration(),voice:voiceName(),voiceId:$("voice").value,sceneCount:sceneData.length};
 const fileList=[...(audio?[["audio",audio]]:[]),...(credits?[["credits",credits]]:[]),...(extraKind&&extraFile?[[extraKind,extraFile]]:[])];
 const snapshot=Promise.all([mediaSnapshot,visualSnapshot]);snapshot.catch(()=>{});
 const work=async()=>{try{const [scenes,ownVisual]=await snapshot;const db=await historyOpen(),existing=await historyGet("projects",id),available={...(existing?.available||{})};for(const [kind,f] of fileList)available[kind]={name:f.name,size:f.blob.size,quality:f.quality||null,verifiedDuration:f.verifiedDuration||null,exportVersion:f.exportVersion||null};const tx=db.transaction(["projects","files"],"readwrite"),done=txDone(tx);tx.objectStore("projects").put({...project,createdAt:existing?.createdAt||project.updatedAt,scenes,ownVisual:ownVisual?.blob?ownVisual:null,available});for(const [kind,f] of fileList)tx.objectStore("files").put({key:id+":"+kind,project:id,kind,...f});await done;if(typeof refreshMontageAudio==="function")void refreshMontageAudio();const missing=scenes.filter(s=>s.missing).length+(ownVisual?.missing?1:0);historyMessage(missing?"Готові файли збережено. Не вдалося зберегти "+missing+" вихідних кадрів.":"Збережено в історії на цьому пристрої.");return true}catch(e){historyMessage("Не вдалося зберегти історію: "+(e?.name==="QuotaExceededError"?"бракує місця в браузері":e.message||"сховище недоступне")+". Завантаж готові файли.");return false}};
 const result=historyQueue.then(work,work);historyQueue=result;return result;
}
async function historyRestore(id){
 if(busy||running||mediaWorking())return;
 busy=true;historyRestoring=true;buttons();historyMessage("Відкриваю збережений монтаж…");
 try{
  const p=await historyGet("projects",id);if(!p)throw Error("Проєкт відсутній");const audio=await historyGet("files",id+":audio");
  const restored=[];for(const s of p.scenes||[]){const a=s.blob?await decodeAsset(s.blob,s.kind):null;restored.push({...s.data,asset:a?.element||null,assetBlob:a?.blob||null,objectURL:a?.url||null})}
  const own=p.ownVisual?await decodeAsset(p.ownVisual.blob,p.ownVisual.kind):null;
  let restoredClips=[];if(audio){const ac=audioCtx||(audioCtx=new (window.AudioContext||window.webkitAudioContext)()),buf=await ac.decodeAudioData(await audio.blob.arrayBuffer());let cursor=0;const lengths=p.durations||[];if(lengths.length){for(let i=0;i<lengths.length;i++){const end=i===lengths.length-1?buf.length:Math.min(buf.length,cursor+Math.round(lengths[i]*buf.sampleRate));if(end<=cursor)continue;const b=ac.createBuffer(buf.numberOfChannels,end-cursor,buf.sampleRate);for(let c=0;c<buf.numberOfChannels;c++)b.copyToChannel(buf.getChannelData(c).subarray(cursor,end),c);restoredClips.push(b);cursor=end}}else restoredClips=[buf]}
  clearMediaScenes();removeVisual();resetAudio();selected=null;$("title").value=p.title;$("script").value=p.script;$("count").textContent=p.script.length+" / 1800";$("format").value=p.format;$("videoStyle").value=p.style;$("mediaMode").value=p.mode;$("exportQuality").value=p.quality||"1080";if($("exportFPS"))$("exportFPS").value=String(p.fps||30);if(p.voiceId&&Array.from($("voice").options).some(o=>o.value===p.voiceId))$("voice").value=p.voiceId;$("subs").checked=p.subs;$("verified").checked=p.verified;$("rights").checked=p.rights;$("mediaReview").checked=p.review;
  mediaScenes=restored;lastScene=-1;visual=own?.element||null;visualURL=own?.url||null;visualBlob=own?.blob||null;clips=restoredClips;actualVoice=restoredClips.length?(p.voice||""):"";segments=p.segments||[];total=clips.reduce((n,x)=>n+x.duration,0);setCanvasQuality(false);$("duration").textContent=(total?"":"≈ ")+clock(timelineDuration());historyId=id;historyAudio=audio||null;historyOutputs=Object.create(null);for(const kind of ["audio","silent","voiced","recovery"]){if(p.available?.[kind]){const f=kind==="audio"?audio:await historyGet("files",id+":"+kind);if(f)historyOutputs[kind]=f}}historyRerenderLinks();sceneCardList();draw(0);state("Монтаж відновлено");showStudioTab(false);say("Монтаж відкрито з історії.");historyMessage("Монтаж відновлено. Можна створити відсутні файли.");
 }catch(e){historyMessage("Не вдалося відкрити монтаж: "+e.message)}finally{historyRestoring=false;busy=false;buttons()}
}
function historyButton(text,action,cls=""){const b=document.createElement("button");b.type="button";b.textContent=text;b.className=cls;b.onclick=action;return b}
async function historyRender(){
 const version=++historyRenderVersion,list=$("historyList");for(const url of historyViewLinks)releaseDownloadURL(url);historyViewLinks=[];list.replaceChildren();$("historyStatus").textContent="Завантажую історію…";
 try{const rows=(await historyAll()).sort((a,b)=>b.updatedAt-a.updatedAt);if(version!==historyRenderVersion)return;$("historyStatus").textContent=rows.length+" монтажів";if(!rows.length){const p=document.createElement("p");p.className="history-empty";p.textContent="Ще немає збережених монтажів.";list.append(p)}
 for(const p of rows){const card=document.createElement("article");card.className="history-item";const h=document.createElement("h3");h.textContent=p.title;const info=document.createElement("p");info.className="history-info";info.textContent=new Date(p.updatedAt).toLocaleString("uk-UA")+" · "+clock(p.duration||0)+" · "+(p.format==="wide"?"16:9":"9:16")+" · "+(p.sceneCount||0)+" кадрів";const actions=document.createElement("div");actions.className="history-actions";
 for(const kind of ["voiced","silent","audio","credits","recovery"]){
  const label="↓ "+historyNames[kind]+(kind==="voiced"||kind==="silent"?" · "+(p.available?.[kind]?.quality||""):"");
  if(p.available?.[kind]){const f=await historyGet("files",p.id+":"+kind).catch(()=>null);if(version!==historyRenderVersion)return;
   if(f?.blob?.size){const old=(kind==="silent"||kind==="voiced")&&f.exportVersion!==2;actions.append(nativeDownloadLink(f,label+(old?" · старий запис":""),"history-download",historyViewLinks));if(old)actions.append(historyButton("Перезаписати "+historyNames[kind],()=>historyRestore(p.id)))}
   else if(kind!=="credits"&&kind!=="recovery")actions.append(historyButton("Створити заново · "+historyNames[kind],()=>historyRestore(p.id)));
  }else if(kind!=="credits"&&kind!=="recovery")actions.append(historyButton("Відкрити для створення · "+historyNames[kind],()=>historyRestore(p.id)))
 }
 actions.append(historyButton("Відкрити монтаж",()=>historyRestore(p.id)),historyButton("Видалити",async()=>{if(!confirm("Видалити цей монтаж і його файли з історії?"))return;try{const db=await historyOpen(),tx=db.transaction(["projects","files"],"readwrite"),done=txDone(tx);tx.objectStore("projects").delete(p.id);const files=tx.objectStore("files");for(const kind of Object.keys(historyNames))files.delete(p.id+":"+kind);await done;if(historyId===p.id)historyNewProject();void refreshMontageAudio();await historyRender()}catch(e){historyMessage(e.message)}},"delete-history"));card.append(h,info,actions);list.append(card)}
 }catch(e){$("historyStatus").textContent="Історія недоступна: "+e.message}
}
function showStudioTab(showHistory){if(window.studioAdBusy)return;if(typeof window.stopAdPreview==="function")window.stopAdPreview();if($("adView"))$("adView").hidden=true;if($("adTab"))$("adTab").setAttribute("aria-selected","false");$("editorView").hidden=showHistory;$("historyView").hidden=!showHistory;$("editorTab").setAttribute("aria-selected",String(!showHistory));$("historyTab").setAttribute("aria-selected",String(showHistory));if(showHistory)void historyRender();else{historyRenderVersion++;for(const url of historyViewLinks)releaseDownloadURL(url);historyViewLinks=[];$("historyList").replaceChildren()}}
// Audio can be imported independently of the original project and its visual montage.
let montageAudioListVersion=0,montageAudioCount=0,montageAudioLoading=false;
async function refreshMontageAudio(){
 const select=$("montageAudioHistory");if(!select)return;
 const version=++montageAudioListVersion;montageAudioLoading=true;updateHistoryControls();
 try{
  const rows=(await historyAll()).filter(p=>p.available?.audio?.size>0).sort((a,b)=>b.updatedAt-a.updatedAt);
  if(version!==montageAudioListVersion)return;
  select.replaceChildren();
  const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent=rows.length?"Вибрати з історії · "+rows.length+" записів":"В історії поки немає аудіо";select.append(placeholder);
  for(const p of rows){const o=document.createElement("option");o.value=p.id;o.textContent=(p.title||"Без назви")+" · "+clock(p.duration||0)+" · "+new Date(p.updatedAt).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});select.append(o)}
  montageAudioCount=rows.length;
 }catch(e){if(version!==montageAudioListVersion)return;select.replaceChildren();const o=document.createElement("option");o.value="";o.textContent="Не вдалося прочитати історію";select.append(o);montageAudioCount=0}
 finally{if(version===montageAudioListVersion){montageAudioLoading=false;updateHistoryControls()}}
}
function splitStoredAudio(ac,buf,durations){
 if(!Array.isArray(durations)||!durations.length||durations.some(n=>!Number.isFinite(n)||n<=0)||Math.abs(durations.reduce((a,b)=>a+b,0)-buf.duration)>.15)return null;
 const result=[];let cursor=0;
 for(let i=0;i<durations.length;i++){
  const end=i===durations.length-1?buf.length:Math.min(buf.length,cursor+Math.round(durations[i]*buf.sampleRate));
  if(end<=cursor)return null;
  const b=ac.createBuffer(buf.numberOfChannels,end-cursor,buf.sampleRate);
  for(let c=0;c<buf.numberOfChannels;c++)b.copyToChannel(buf.getChannelData(c).subarray(cursor,end),c);
  result.push(b);cursor=end
 }return result
}
async function useMontageHistoryAudio(id){
 if(!id||busy||running||mediaWorking())return false;
 busy=true;buttons();task("Підключення озвучення",null,"Відкриваю збережений аудіозапис…");
 try{
  const ac=await context(),p=await historyGet("projects",id),f=await historyGet("files",id+":audio");
  if(!p||!f?.blob?.size)throw Error("Збережений аудіофайл відсутній.");
  const script=$("script").value.trim(),saved=String(p.script||"").trim(),useSavedScript=!script&&Boolean(saved),same=useSavedScript||Boolean(script&&script===saved);
  if(!same&&!confirm("Цей запис належить іншому сценарію. Використати його з поточним текстом? Субтитри буде вимкнено, а час кадрів розраховано приблизно.")){task("Підключення скасовано",0,"Поточне озвучення не змінено.","done");return false}
  const buf=await ac.decodeAudioData(await f.blob.arrayBuffer());if(!Number.isFinite(buf.duration)||buf.duration<=0)throw Error("Некоректна тривалість аудіо.");
  const expected=split(useSavedScript?saved:script),align=same&&Array.isArray(p.segments)&&p.segments.length===expected.length&&p.segments.every((v,i)=>v===expected[i]);
  const restored=align?splitStoredAudio(ac,buf,f.durations||p.durations):null,subtitles=$("subs").checked;
  historyNewProject();if(useSavedScript){$("script").value=p.script;if(!$("title").value.trim())$("title").value=p.title||"";edit()}
  resetAudio();clips=restored||[buf];segments=restored?[...p.segments]:[""];total=clips.reduce((n,x)=>n+x.duration,0);actualVoice="З історії · "+(p.voice||p.title||"Озвучення");
  $("subs").checked=Boolean(restored&&subtitles);$("duration").textContent=clock(total);
  historyAudio={blob:f.blob,name:historyFilename($("title").value,"audio",f.blob),durations:clips.map(c=>c.duration)};
  state("Озвучено");task("Озвучення підключено",100,clock(total)+" · "+p.title,"done");say(restored?"Аудіо з історії готове. Таймінг фраз збережено.":"Аудіо з історії готове. Субтитри вимкнено; таймінг сцен приблизний.");
  void historySaveCurrent();return true
 }catch(e){taskError(e.message);say(e.message);return false}
 finally{busy=false;buttons();draw(0);if($("montageAudioHistory"))$("montageAudioHistory").value=""}
}
function updateHistoryControls(){
 const locked=busy||running||mediaWorking();
 if($("montageAudioHistory")){$("montageAudioHistory").disabled=locked||montageAudioLoading||!montageAudioCount;$("montageAudioRefresh").disabled=locked||montageAudioLoading;$("montageAudioFile").disabled=locked;$("montageAudioStatus").textContent=clips.length?"Вибрано: "+voiceName()+" · "+clock(total):"Озвучення ще не вибрано. Монтаж можна зробити без звуку."}
 const hasContent=Boolean(clips.length||$("script").value.trim()||visual||hasAutoMedia());
 for(const key of ["exportAudio","renderAudio"])$(key).disabled=locked||!clips.length;
 for(const key of ["exportSilent","renderSilent"])$(key).disabled=locked||!hasContent;
 $("exportVoiced").disabled=locked||!clips.length;$("render").disabled=locked||!clips.length;$("exportRequirements").textContent=locked?(exportSession?"Створення відеофайлу · завантаження Chrome почнеться після готовності.":"Зачекай завершення поточної операції."):!hasContent?"Додай сценарій або медіа.":!clips.length?"Озвучки ще немає. Відео без аудіо можна створити зараз.":"Усі три формати доступні. Перед експортом потрібно підтвердити факти та права на матеріали.";$("exportQuality").disabled=locked;if($("exportFPS"))$("exportFPS").disabled=locked;$("historyTab").disabled=locked||!!window.studioAdBusy;$("editorTab").disabled=locked||!!window.studioAdBusy;if($("adTab"))$("adTab").disabled=locked||!!window.studioAdBusy;
}
async function requestExport(kind){
 if(busy||running||mediaWorking())return;
 if(kind==="audio"){if(!clips.length)return;try{const f=currentAudioFile();historyDownload(f.blob,f.name);void historySaveCurrent("audio",f)}catch(e){historyMessage(e.message)}return}
 const cached=historyOutputs[kind];if(cached?.blob?.size&&cached.exportVersion===2&&cached.quality===$("exportQuality").value+"p"&&cached.fps===Number($("exportFPS")?.value||30)){historyDownload(cached.blob,cached.name);return}
 if(typeof tryRemoteExport==="function"&&await tryRemoteExport(kind))return;
 const existing=historyOutputs[kind];if(existing?.blob?.size&&existing.exportVersion===2&&existing.quality===$("exportQuality").value+"p"){historyDownload(existing.blob,existing.name);return}
 if(kind==="voiced"&&historyOutputs.silent?.blob?.type?.includes("webm")&&historyOutputs.silent.exportVersion===2&&historyOutputs.silent.quality===$("exportQuality").value+"p"&&typeof independentAudioConfig==="function"){
  busy=true;buttons();task("Підключення озвучки",0,"Використовую збережені кадри без повторного рендерингу");
  try{
   const option=await independentAudioConfig(clips);if(option){
    const duration=timelineDuration(),raw=historyOutputs.silent;
    const encoded=await encodeNarration(clips,option,p=>task("Кодування озвучки",p,"Кадри вже готові"));
    const output=await muxNarrationWebM(raw.blob,encoded,duration),file={blob:output.blob,name:historyFilename($("title").value,"voiced",output.blob),quality:raw.quality,verifiedDuration:output.duration,frameCount:output.frames,exportVersion:2};
    historyOutputs.voiced=file;historyRerenderLinks();if(!document.hidden)historyDownload(file.blob,file.name);await historySaveCurrent("voiced",file);task("Відео з аудіо готове",100,clock(output.duration)+" · повторний рендеринг не потрібен","done");return
   }
  }catch(e){task("Кадри збережено",100,"Не вдалося приєднати озвучку: "+e.message,"error");return}
  finally{busy=false;buttons()}
 }
 const checks=[];
 if(!$("verified").checked)checks.push("• Факти сценарію перевірено.");
 if(visual&&!$("rights").checked)checks.push("• Є право використовувати завантажене медіа.");
 if(hasAutoMedia()&&!$("mediaReview").checked)checks.push("• Автоматично підібрані кадри перевірено, їхні ліцензії та авторство враховано.");
 if(checks.length){if(!confirm("Підтверди перед експортом:\n"+checks.join("\n"))){historyMessage("Експорт скасовано. Перевір матеріали й повтори.");return}$("verified").checked=true;if(visual)$("rights").checked=true;if(hasAutoMedia())$("mediaReview").checked=true;buttons()}
 busy=true;buttons();task("Підготовка запису",0,"Зберігаю монтаж перед записом…");try{await historySaveCurrent()}finally{busy=false;buttons()}
 await run(true,kind==="voiced");
}
$("editorTab").onclick=()=>showStudioTab(false);$("historyTab").onclick=()=>showStudioTab(true);$("historyRefresh").onclick=historyRender;
for(const id of ["exportAudio","renderAudio"])$(id).onclick=()=>requestExport("audio");for(const id of ["exportSilent","renderSilent"])$(id).onclick=()=>requestExport("silent");for(const id of ["exportVoiced","render"])$(id).onclick=()=>requestExport("voiced");
$("exportQuality").onchange=()=>{historyInvalidateOutput();buttons()};
updateHistoryControls();
if($("montageAudioHistory")){$("montageAudioHistory").onchange=()=>{const id=$("montageAudioHistory").value;if(id)void useMontageHistoryAudio(id)};$("montageAudioRefresh").onclick=()=>refreshMontageAudio();void refreshMontageAudio()}

for(const id of ["download","mediaCredits"]){const a=$(id);a.addEventListener("click",()=>{if(a.href.startsWith("blob:"))markDownload(a.href);$("downloadStatus").textContent="Запит на завантаження передано Chrome. Перевір розділ «Завантаження» браузера."})}

