// Optional ElevenLabs provider. The key stays in the Pages server environment.
const VOICE_ID="S80713fa2M70CssGEBj5";
const MODEL="eleven_flash_v2_5";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function onRequest({request,env}) {
 const enabled=env.ELEVENLABS_ENABLED==="true"&&Boolean(env.ELEVENLABS_API_KEY);
 if(request.method==="GET"){
  const base={enabled,voice:"Maks Tsukrenko",model:MODEL};
  if(!enabled)return json(base);
  const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);
  try{
   const r=await fetch("https://api.elevenlabs.io/v1/user/subscription",{headers:{"xi-api-key":env.ELEVENLABS_API_KEY,"Accept":"application/json"},signal:c.signal,redirect:"error"});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return json({...base,error:r.status===401||r.status===403?"Немає доступу до статистики підписки ElevenLabs.":"Не вдалося отримати баланс ElevenLabs."},502)}
   const d=await r.json();const used=d.character_count,limit=d.character_limit;
   if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(limit)||limit<0)return json({...base,error:"ElevenLabs повернув некоректний баланс."},502);
   const reset=d.next_character_count_reset_unix;
   return json({...base,usage:{used,limit,remaining:Math.max(0,limit-used),tier:typeof d.tier==="string"?d.tier.slice(0,40):null,resetAt:Number.isSafeInteger(reset)&&reset>0&&reset<8640000000000?reset:null,checkedAt:Date.now()}});
  }catch{return json({...base,error:"Не вдалося отримати баланс ElevenLabs."},502)}finally{clearTimeout(t)}
 }
 if(request.method!=="POST")return json({error:"Метод не підтримується."},405);
 if(!enabled)return json({error:"ElevenLabs ще не активовано редакцією."},503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Запит має надходити зі Studio."},403);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({error:"Потрібен JSON."},415);
 let data;try{const raw=await request.text();if(raw.length>4096)return json({error:"Запит завеликий."},413);data=JSON.parse(raw)}catch{return json({error:"Некоректний запит."},400)}
 const text=typeof data?.text==="string"?data.text.trim():"";
 if(!text||text.length>350)return json({error:"Фрагмент має містити від 1 до 350 символів."},400);
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),45000);
 const abort=()=>controller.abort();request.signal.addEventListener("abort",abort,{once:true});
 if(request.signal.aborted)controller.abort();
 try {
  const response=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`,{method:"POST",headers:{"xi-api-key":env.ELEVENLABS_API_KEY,"Content-Type":"application/json","Accept":"audio/mpeg"},body:JSON.stringify({text,model_id:MODEL,language_code:"uk"}),signal:controller.signal,redirect:"error"});
  if(!response.ok){
   const msg=({401:"ElevenLabs: перевірте ключ і доступ до голосу.",402:"ElevenLabs: недостатньо кредитів або потрібен інший тариф.",403:"ElevenLabs: цей голос або модель недоступні для акаунта.",404:"ElevenLabs: голос недоступний для акаунта.",429:"ElevenLabs: перевищено ліміт запитів або кредитів."})[response.status]||"ElevenLabs не зміг озвучити фрагмент.";
   await response.body?.cancel().catch(()=>{});return json({error:msg},response.status>=500?502:response.status);
  }
  if(!/^audio\//i.test(response.headers.get("Content-Type")||"")){await response.body?.cancel().catch(()=>{});return json({error:"ElevenLabs повернув не аудіо."},502)}
  const audio=await response.arrayBuffer();if(!audio.byteLength||audio.byteLength>8*1024*1024)return json({error:"Некоректний розмір аудіо."},502);
  return new Response(audio,{headers:{"Content-Type":"audio/mpeg","Cache-Control":"no-store"}});
 }catch{return json({error:controller.signal.aborted?"Очікування ElevenLabs припинено. Кредити могли бути витрачені.":"Не вдалося з’єднатися з ElevenLabs."},controller.signal.aborted?504:502)}
 finally{clearTimeout(timeout);request.signal.removeEventListener("abort",abort)}
}
