import {loadTextToSpeech,loadVoiceStyle} from './supertonic-helper.js';

const root='https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/aafc6e32416a594460b32413efc49d7fe4ce6d46';
const voices=new Set(['M1','M2','M3','M4','M5']);
const styles=new Map();
let model=null,backend='',busy=false;
const send=(type,id,data={})=>self.postMessage({type,id,...data});
async function release(){
 if(model)await Promise.allSettled([model.dpOrt,model.textEncOrt,model.vectorEstOrt,model.vocoderOrt].map(s=>s.release()));
 model=null;
}
async function initialize(id,forceWasm=false){
 if(model)return model;
 const order=!forceWasm&&self.navigator.gpu?['webgpu','wasm']:['wasm'];
 let lastError;
 for(const provider of order){
  try{
   send('progress',id,{stage:'Завантаження моделі',percent:null,message:'Supertonic 3 · '+provider.toUpperCase()+'…'});
   const result=await loadTextToSpeech(root+'/onnx',{executionProviders:[provider],graphOptimizationLevel:'all'},(name,current,total,detail)=>{
    const prefix='Файл '+current+'/'+total+' · '+name;
    if(detail?.phase==='download'){
      const mb=n=>(n/1048576).toFixed(1)+' МБ';
      send('progress',id,{stage:'Завантаження моделі',percent:detail.total?Math.min(100,100*detail.received/detail.total):null,message:prefix+' · '+mb(detail.received)+(detail.total?' / '+mb(detail.total):'')});
    }else if(detail?.phase==='prepare'){
      send('progress',id,{stage:'Підготовка моделі',percent:null,message:prefix+' · запуск ONNX…'});
    }else send('progress',id,{stage:'Завантаження моделі',percent:null,message:prefix+'…'});
   });
   model=result.textToSpeech;backend=provider;return model;
  }catch(e){lastError=e;await release();}
 }
 throw lastError||new Error('Модель недоступна');
}
async function speak(id,parts,voice,quality,speed,forceWasm=false){
 const tts=await initialize(id,forceWasm);
 if(!styles.has(voice)){send('progress',id,{stage:'Завантаження голосу',percent:null,message:'Чоловічий голос '+voice+'…'});styles.set(voice,await loadVoiceStyle([root+'/voice_styles/'+voice+'.json']));}
 const style=styles.get(voice);const result=[];
 for(let i=0;i<parts.length;i++){
  send('progress',id,{stage:'Озвучення',percent:100*i/parts.length,message:'Фрагмент '+(i+1)+'/'+parts.length+' · '+backend.toUpperCase()});
  const data=await tts.call(parts[i],'uk',style,quality,speed,0.2,(step,total)=>send('progress',id,{stage:'Озвучення',percent:100*(i+.85*(step-1)/total)/parts.length,message:'Фрагмент '+(i+1)+'/'+parts.length+' · крок '+step+'/'+total+' · '+backend.toUpperCase()}));
  const len=Math.min(data.wav.length,Math.floor(tts.sampleRate*data.duration[0]));
  if(!Number.isFinite(len)||len<1||len>tts.sampleRate*60)throw new Error('Модель повернула некоректну тривалість');
  const pause=i<parts.length-1?Math.round(tts.sampleRate*.15):0;
  const samples=new Float32Array(len+pause);
  for(let j=0;j<len;j++){const v=data.wav[j];samples[j]=Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0}
  result.push({samples,sampleRate:tts.sampleRate});
  send('progress',id,{stage:'Озвучення',percent:100*(i+1)/parts.length,message:'Готово фрагментів: '+(i+1)+'/'+parts.length});
 }
 return result;
}
self.onmessage=async({data:d})=>{
 if(d?.type!=='generate'||busy)return;
 const {id,parts,voice}=d;
 if(!voices.has(voice)||!Array.isArray(parts)||parts.length<1||parts.length>30||parts.some(s=>typeof s!=='string'||!s.trim()||s.length>350)||parts.join(' ').length>1850){send('error',id,{message:'Некоректний сценарій або голос.'});return}
 const quality=d.quality===12?12:d.quality===6?6:8;
 const speed=Math.max(.85,Math.min(1.2,Number(d.speed)||1.05));
 busy=true;
 try{
  let result;
  try{result=await speak(id,parts,voice,quality,speed)}catch(e){
   if(backend!=='webgpu')throw e;
   send('progress',id,{stage:'Повторне завантаження',percent:null,message:'WebGPU недоступний. Повторюю через процесор…'});
   await release();result=await speak(id,parts,voice,quality,speed,true);
  }
  self.postMessage({type:'done',id,clips:result,backend},result.map(c=>c.samples.buffer));
 }catch(e){await release();send('error',id,{message:'Не вдалося створити озвучення. '+String(e?.message||'Помилка моделі').slice(0,200)});}
 finally{busy=false;}
};
