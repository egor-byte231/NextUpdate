// Microsoft Azure Speech, using the official regional REST endpoint.
const voice="uk-UA-OstapNeural";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const xml=s=>s.replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[x]);
export async function onRequest({request,env}){
 const region=String(env.AZURE_SPEECH_REGION||"").trim().toLowerCase(),key=String(env.AZURE_SPEECH_KEY||"").trim();
 const enabled=Boolean(key&&/^[a-z][a-z0-9]{2,30}$/.test(region));
 if(request.method==="GET")return json({enabled,voice});
 if(request.method!=="POST")return json({error:"Метод не підтримується."},405);
 if(!enabled)return json({error:"Остап ще не підключений. Потрібні AZURE_SPEECH_KEY і AZURE_SPEECH_REGION."},503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Запит має надходити зі Studio."},403);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({error:"Потрібен JSON."},415);
 let body;try{const raw=await request.text();if(raw.length>4096)return json({error:"Запит завеликий."},413);body=JSON.parse(raw)}catch{return json({error:"Некоректний запит."},400)}
 const text=typeof body?.text==="string"?body.text.trim():"";
 if(!text||text.length>350)return json({error:"Фрагмент має містити 1–350 символів."},400);
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),40000),abort=()=>ctrl.abort();
 request.signal.addEventListener("abort",abort,{once:true});if(request.signal.aborted)ctrl.abort();
 try{
  const r=await fetch("https://"+region+".tts.speech.microsoft.com/cognitiveservices/v1",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"application/ssml+xml","X-Microsoft-OutputFormat":"audio-24khz-96kbitrate-mono-mp3","User-Agent":"NextUpdateStudio"},body:'<speak version="1.0" xml:lang="uk-UA"><voice name="'+voice+'"><prosody rate="+5%" pitch="-8Hz">'+xml(text)+'</prosody></voice></speak>',redirect:"error",signal:ctrl.signal});
  if(!r.ok){await r.body?.cancel().catch(()=>{});return json({error:({401:"Azure Speech: ключ або регіон не збігаються.",403:"Azure Speech: доступ заборонено.",429:"Azure Speech: перевищено ліміт тарифу."})[r.status]||"Azure Speech не зміг озвучити текст."},r.status>=500?502:r.status)}
  if(!/^audio\//i.test(r.headers.get("Content-Type")||"")){await r.body?.cancel().catch(()=>{});return json({error:"Azure повернув не аудіо."},502)}
  const data=await r.arrayBuffer();if(!data.byteLength||data.byteLength>8*1024*1024)return json({error:"Некоректне аудіо."},502);
  return new Response(data,{headers:{"Content-Type":"audio/mpeg","Cache-Control":"no-store"}});
 }catch{return json({error:ctrl.signal.aborted?"Очікування Остапа припинено.":"Не вдалося з’єднатися з Azure Speech."},ctrl.signal.aborted?504:502)}
 finally{clearTimeout(timer);request.signal.removeEventListener("abort",abort)}
}
