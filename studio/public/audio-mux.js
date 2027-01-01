"use strict";
// Attach the already-generated narration without recording it in real time.
// The captured VP8/VP9 video is copied, never re-encoded by this muxer.
function webmID(n){const a=[];do{a.unshift(n&255);n=Math.floor(n/256)}while(n);return new Uint8Array(a)}
function webmUInt(n){return webmID(Math.round(n))}
function webmFloat(n){const a=new Uint8Array(8);new DataView(a.buffer).setFloat64(0,n);return a}
function webmText(s){return new TextEncoder().encode(s)}
function webmElement(id,...parts){const size=parts.reduce((n,p)=>n+(p.size??p.byteLength),0);let width=1;while(size>=Math.pow(2,7*width)-1)width++;return new Blob([webmID(id),ebmlSize(size,width),...parts])}
function webmNumber(id,n){return webmElement(id,webmUInt(n))}
function opusIdentification(channels){const a=new Uint8Array(19);a.set(webmText("OpusHead"));a[8]=1;a[9]=channels;const d=new DataView(a.buffer);d.setUint16(10,312,true);d.setUint32(12,48000,true);return a}
async function independentAudioConfig(buffers){
 if(!globalThis.AudioEncoder||!globalThis.AudioData||!buffers.length||!globalThis.MediaRecorder)return null;
 const mime=["video/webm;codecs=vp8","video/webm;codecs=vp9","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime)return null;
 const channels=Math.min(2,Math.max(...buffers.map(b=>b.numberOfChannels))),config={codec:"opus",sampleRate:48000,numberOfChannels:channels,bitrate:channels===1?96000:160000};
 try{const support=await AudioEncoder.isConfigSupported(config);return support.supported?{config,mime,channels}:null}catch{return null}
}
async function encodeNarration(buffers,option,progress=()=>{}){
 const {config,channels}=option,rate=48000,packets=[];let description=null,failure=null,cursor=0;
 const lengths=buffers.map(b=>Math.round(b.duration*rate)),totalFrames=lengths.reduce((a,b)=>a+b,0);
 const enc=new AudioEncoder({output(chunk,meta){const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);packets.push({timestamp:chunk.timestamp,bytes});const d=meta?.decoderConfig?.description;if(d)description=new Uint8Array(d.buffer||d,d.byteOffset||0,d.byteLength).slice()},error(e){failure=e}});
 try{
  enc.configure(config);
  for(let j=0;j<buffers.length;j++){
   const b=buffers[j],src=Array.from({length:channels},(_,ch)=>b.getChannelData(Math.min(ch,b.numberOfChannels-1)));
   for(let p=0;p<lengths[j];p+=960){
    if(failure)throw failure;const frames=Math.min(960,lengths[j]-p),data=new Float32Array(frames*channels);
    for(let i=0;i<frames;i++){const at=Math.min(b.length-1,(p+i)*b.sampleRate/rate),l=Math.floor(at),h=Math.min(b.length-1,l+1),f=at-l;for(let ch=0;ch<channels;ch++)data[ch*frames+i]=src[ch][l]*(1-f)+src[ch][h]*f}
    const audio=new AudioData({format:"f32-planar",sampleRate:rate,numberOfFrames:frames,numberOfChannels:channels,timestamp:Math.round((cursor+p)*1e6/rate),data});
    enc.encode(audio);audio.close();
    if(enc.encodeQueueSize>48){while(enc.encodeQueueSize>24&&!failure)await new Promise(r=>setTimeout(r,10));progress(100*(cursor+p)/totalFrames)}
   }
   cursor+=lengths[j];
  }
  await enc.flush();if(failure)throw failure;if(!packets.length)throw Error("Не вдалося закодувати аудіо");
  return {packets,channels,description:description?.length>=19&&String.fromCharCode(...description.slice(0,8))==="OpusHead"?description:opusIdentification(channels),duration:totalFrames/rate};
 }finally{if(enc.state!=="closed")enc.close()}
}
// Read the original track entry and timestamps without loading the complete video into memory.
async function webmReadTrack(blob,want=1){
 let cache=new Uint8Array(0),cacheAt=-1;
 async function read(p,n){if(p<0||p+n>blob.size)throw Error("Пошкоджений WebM");if(p<cacheAt||p+n>cacheAt+cache.length){cacheAt=p;cache=await videoRead(blob,p,Math.min(blob.size,p+256*1024))}return cache.subarray(p-cacheAt,p-cacheAt+n)}
 async function elem(p,limit){const h=await read(p,Math.min(16,limit-p)),id=ebmlVint(h,0,true),size=ebmlVint(h,id.len),data=p+id.len+size.len,end=size.unknown?limit:data+size.value;if(end>limit||end<data)throw Error("Пошкоджений WebM");return {id:id.value,start:p,data,end,unknown:size.unknown}}
 async function uint(b){const a=await read(b.data,b.end-b.data);return ebmlUint(a,0,a.length)}
 let segment=null;for(let p=0;p<blob.size;){const b=await elem(p,blob.size);if(b.id===0x18538067){segment=b;break}if(b.unknown)break;p=b.end}
 if(!segment)throw Error("Не знайдено сегмент WebM");
 let scale=1000000,track=0,entry=null,codec="",clusterTime=0;const blocks=[],numbers=new Set(),top=new Set([0x1f43b675,0x1549a966,0x1654ae6b,0x114d9b74,0x1c53bb6b,0x1254c367,0x1941a469,0x1043a770]);
 async function block(b,group=false,key=false){
  const h=await read(b.data,Math.min(16,b.end-b.data)),id=ebmlVint(h,0),p=id.len;if(id.value!==track||p+3>h.length)return;
  const delta=new DataView(h.buffer,h.byteOffset,h.byteLength).getInt16(p),flags=group?(h[p+2]|(key?0x80:0)):h[p+2];
  blocks.push({time:(clusterTime+delta)*scale/1e6,flags,payload:blob.slice(b.data+p+3,b.end)})
 }
 for(let p=segment.data;p<segment.end;){const b=await elem(p,segment.end);
  if(b.id===0x1549a966){for(let q=b.data;q<b.end;){const c=await elem(q,b.end);if(c.id===0x2ad7b1)scale=await uint(c);q=c.end}}
  if(b.id===0x1654ae6b){for(let q=b.data;q<b.end;){const tr=await elem(q,b.end);if(tr.id===0xae){let num=0,type=0,format="";for(let r=tr.data;r<tr.end;){const x=await elem(r,tr.end);if(x.id===0xd7)num=await uint(x);if(x.id===0x83)type=await uint(x);if(x.id===0x86)format=new TextDecoder().decode(await read(x.data,x.end-x.data));r=x.end}numbers.add(num);if(type===want){track=num;entry=blob.slice(tr.start,tr.end);codec=format}}q=tr.end}}
  if(b.id===0x1f43b675){clusterTime=0;let q=b.data;while(q<b.end){const c=await elem(q,b.end);if(b.unknown&&top.has(c.id))break;if(c.id===0xe7)clusterTime=await uint(c);if(c.id===0xa3)await block(c);if(c.id===0xa0){let a=null,ref=false;for(let r=c.data;r<c.end;){const x=await elem(r,c.end);if(x.id===0xa1)a=x;if(x.id===0xfb)ref=true;r=x.end}if(a)await block(a,true,!ref)}if(c.unknown)throw Error("Непідтримуваний WebM блок");q=c.end}p=b.unknown?q:b.end;continue}
  if(b.unknown)throw Error("Непідтримуваний WebM сегмент");p=b.end
 }
 if(!track||!entry||!blocks.length)throw Error("Немає записаних кадрів");
 return {header:blob.slice(0,segment.start),entry,track,codec,blocks,numbers};
}
async function muxNarrationWebM(video,audio,expected){
 const v=await webmReadTrack(video,1);if(!["V_VP8","V_VP9"].includes(v.codec))throw Error("Непідтримуваний відеокодек");
 const audioTrack=Array.from({length:126},(_,i)=>i+1).find(n=>!v.numbers.has(n));if(!audioTrack||v.track>126)throw Error("Непідтримувані номери доріжок");
 const first=Math.min(...v.blocks.map(b=>b.time)),audioFirst=Math.min(...audio.packets.map(p=>p.timestamp)),delay=new DataView(audio.description.buffer,audio.description.byteOffset,audio.description.byteLength).getUint16(10,true)*1e9/48000;
 const audioEntry=webmElement(0xae,webmNumber(0xd7,audioTrack),webmNumber(0x73c5,audioTrack),webmNumber(0x83,2),webmElement(0x86,webmText("A_OPUS")),webmElement(0x63a2,audio.description),webmNumber(0x56aa,delay),webmNumber(0x56bb,80000000),webmElement(0xe1,webmElement(0xb5,webmFloat(48000)),webmNumber(0x9f,audio.channels)));
 const info=webmElement(0x1549a966,webmNumber(0x2ad7b1,1000000),webmElement(0x4489,webmFloat(expected*1000)),webmElement(0x4d80,webmText("Next Update Studio")),webmElement(0x5741,webmText("Next Update Studio")));
 const tracks=webmElement(0x1654ae6b,v.entry,audioEntry),samples=[
 ...v.blocks.map(b=>({time:Math.max(0,Math.round(b.time-first)),track:v.track,flags:b.flags,payload:b.payload})),
 ...audio.packets.map(p=>({time:Math.max(0,Math.round((p.timestamp-audioFirst)/1000)),track:audioTrack,flags:0x80,payload:p.bytes}))
 ].sort((a,b)=>a.time-b.time||a.track-b.track);
 let clusterAt=-1,parts=[],clusters=[];
 function emit(){if(parts.length)clusters.push(webmElement(0x1f43b675,webmNumber(0xe7,clusterAt),...parts));parts=[]}
 for(const s of samples){if(clusterAt<0||s.time-clusterAt>=1000){emit();clusterAt=s.time}const h=new Uint8Array(4);h[0]=0x80|s.track;new DataView(h.buffer).setInt16(1,s.time-clusterAt);h[3]=s.flags;parts.push(webmElement(0xa3,h,s.payload))}emit();
 const combined=new Blob([v.header,new Uint8Array([0x18,0x53,0x80,0x67,0x01,0xff,0xff,0xff,0xff,0xff,0xff,0xff]),info,tracks,...clusters],{type:"video/webm"});
 return finalizeRecordedVideo(combined,expected,true)
}
