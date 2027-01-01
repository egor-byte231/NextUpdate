"use strict";
// Finalize only duration metadata backed by actual recorded sample/block timestamps.
// Blob slices keep large recorded files out of the JavaScript heap.
function mp4Boxes(bytes,start=0,end=bytes.byteLength){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=[];
 for(let p=start;p+8<=end;){let size=v.getUint32(p),header=8;const type=String.fromCharCode(...bytes.subarray(p+4,p+8));if(size===1){if(p+16>end)break;size=Number(v.getBigUint64(p+8));header=16}else if(!size)size=end-p;if(!Number.isSafeInteger(size)||size<header||p+size>end)break;out.push({type,start:p,data:p+header,end:p+size});p+=size}return out
}
const videoRead=async(blob,start,end)=>new Uint8Array(await blob.slice(start,end).arrayBuffer());
const mp4Child=(bytes,b,type)=>b&&mp4Boxes(bytes,b.data,b.end).find(x=>x.type===type);
function mp4Timing(v,b){if(!b)return null;const p=b.data,version=v.getUint8(p),scale=v.getUint32(p+(version?20:12)),pos=p+(version?24:16);return scale&&pos+(version?8:4)<=b.end?{scale,pos,wide:!!version,value:version?Number(v.getBigUint64(pos)):v.getUint32(pos)}:null}
function mp4Put(v,pos,wide,value){value=Math.max(0,Math.round(value));if(wide)v.setBigUint64(pos,BigInt(value));else{if(value>0xffffffff)throw Error("Завелика тривалість MP4");v.setUint32(pos,value)}}
async function finalizeMP4(blob,expected,withAudio=false){
 let pos=0,moov=null,moovStart=0,moovEnd=0;const fragments=[];
 while(pos+8<=blob.size){
  const h=await videoRead(blob,pos,Math.min(blob.size,pos+16)),v=new DataView(h.buffer);let size=v.getUint32(0),head=8;const type=String.fromCharCode(...h.subarray(4,8));
  if(size===1){if(h.length<16)throw Error("Пошкоджений MP4");size=Number(v.getBigUint64(8));head=16}else if(!size)size=blob.size-pos;
  if(!Number.isSafeInteger(size)||size<head||pos+size>blob.size)throw Error("Пошкоджена структура MP4");
  if(type==="moov"){if(size>12*1024*1024)throw Error("Завеликий заголовок MP4");moov=await videoRead(blob,pos,pos+size);moovStart=pos;moovEnd=pos+size}
  if(type==="moof"){if(size>4*1024*1024)throw Error("Завеликий фрагмент MP4");fragments.push({start:pos,end:pos+size})}
  pos+=size
 }
 if(!moov)throw Error("Відсутній заголовок MP4");const v=new DataView(moov.buffer),root=mp4Boxes(moov)[0],mvhd=mp4Timing(v,mp4Child(moov,root,"mvhd"));if(!mvhd)throw Error("Відсутні часові мітки MP4");
 const tracks=new Map(),extendsBox=mp4Child(moov,root,"mvex");
 const defaults=new Map();
 if(extendsBox)for(const e of mp4Boxes(moov,extendsBox.data,extendsBox.end)){if(e.type==="trex"&&e.end>=e.data+24)defaults.set(v.getUint32(e.data+4),v.getUint32(e.data+12))}
 for(const tr of mp4Boxes(moov,root.data,root.end).filter(b=>b.type==="trak")){
  const tk=mp4Child(moov,tr,"tkhd"),mdia=mp4Child(moov,tr,"mdia"),mdhd=mp4Timing(v,mp4Child(moov,mdia,"mdhd")),hdlr=mp4Child(moov,mdia,"hdlr");if(!tk||!mdhd||!hdlr)continue;
  const wide=!!v.getUint8(tk.data),id=v.getUint32(tk.data+(wide?20:12)),tkpos=tk.data+(wide?28:20),type=String.fromCharCode(...moov.subarray(hdlr.data+8,hdlr.data+12)),stbl=mp4Child(moov,mp4Child(moov,mdia,"minf"),"stbl"),stts=mp4Child(moov,stbl,"stts");
  let sum=0,count=0;
  if(stts){const n=v.getUint32(stts.data+4);if(stts.data+8+n*8>stts.end)throw Error("Некоректна таблиця кадрів MP4");for(let p=stts.data+8;p<stts.data+8+n*8;p+=8){const c=v.getUint32(p);count+=c;sum+=c*v.getUint32(p+4)}}
  tracks.set(id,{type,mdhd,tkpos,wide,first:count?0:Infinity,end:sum,count,fragmented:false});
 }
 for(const ref of fragments){const bytes=await videoRead(blob,ref.start,ref.end),d=new DataView(bytes.buffer),f=mp4Boxes(bytes)[0];
  for(const tf of mp4Boxes(bytes,f.data,f.end).filter(x=>x.type==="traf")){
   const tfhd=mp4Child(bytes,tf,"tfhd"),tfdt=mp4Child(bytes,tf,"tfdt");if(!tfhd)continue;
   const flags=d.getUint32(tfhd.data)&0xffffff,id=d.getUint32(tfhd.data+4),track=tracks.get(id);if(!track)continue;
   let p=tfhd.data+8;if(flags&1)p+=8;if(flags&2)p+=4;let per=defaults.get(id)||0;if(flags&8){per=d.getUint32(p);p+=4}
   let begin=tfdt?(d.getUint8(tfdt.data)?Number(d.getBigUint64(tfdt.data+4)):d.getUint32(tfdt.data+4)):track.end;
   if(!Number.isSafeInteger(begin)||begin<0)throw Error("Некоректні часові мітки MP4");
   track.fragmented=true;track.first=Math.min(track.first,begin);let count=0;
   for(const run of mp4Boxes(bytes,tf.data,tf.end).filter(x=>x.type==="trun")){
    const rflags=d.getUint32(run.data)&0xffffff,n=d.getUint32(run.data+4);if(n>1000000)throw Error("Завелика таблиця кадрів");let at=run.data+8;if(rflags&1)at+=4;if(rflags&4)at+=4;
    if(!(rflags&0x100)){if(!per&&n)throw Error("Невідома тривалість кадру MP4");begin+=n*per;count+=n;continue}
    const step=4+((rflags&0x200)?4:0)+((rflags&0x400)?4:0)+((rflags&0x800)?4:0);if(at+n*step>run.end)throw Error("Пошкоджений фрагмент MP4");
    for(let i=0;i<n;i++,at+=step)begin+=d.getUint32(at);count+=n
   }
   track.count+=count;track.end=Math.max(track.end,begin)
  }
 }
 const video=[...tracks.values()].find(x=>x.type==="vide");if(!video||!video.count||!Number.isFinite(video.first))throw Error("У файлі немає записаних відеокадрів");
 const span=t=>(t.end-(Number.isFinite(t.first)?t.first:0))/t.mdhd.scale,actual=span(video);
 verifyVideoTiming(actual,expected,video.count);
 if(withAudio){const audio=[...tracks.values()].find(x=>x.type==="soun"&&x.count);if(!audio||Math.abs(span(audio)-expected)>Math.max(1.5,expected*.025))throw Error("Аудіодоріжка неповна або відсутня. Повтори експорт.");}
 let movieDuration=0;
 for(const t of tracks.values()){if(!t.count)continue;const duration=span(t);if(!Number.isFinite(duration)||duration<0)continue;movieDuration=Math.max(movieDuration,duration);
  // A fragmented recorder often leaves the movie and media header durations at zero.
  // Use measured sample times rather than the script duration.
  mp4Put(v,t.mdhd.pos,t.mdhd.wide,t.end);mp4Put(v,t.tkpos,t.wide,duration*mvhd.scale)
 }
 mp4Put(v,mvhd.pos,mvhd.wide,movieDuration*mvhd.scale);
 const mehd=mp4Child(moov,extendsBox,"mehd");if(mehd){const wide=!!v.getUint8(mehd.data);mp4Put(v,mehd.data+4,wide,movieDuration*mvhd.scale)}
 return {blob:new Blob([blob.slice(0,moovStart),moov,blob.slice(moovEnd)],{type:"video/mp4"}),duration:actual,frames:video.count}
}
function ebmlVint(bytes,p,keep=false){if(p>=bytes.length)throw Error("Некоректний EBML");let len=1,bit=128;while(len<=8&&!(bytes[p]&bit)){len++;bit>>=1}if(len>8||p+len>bytes.length)throw Error("Некоректний EBML");let value=keep?bytes[p]:bytes[p]&(~bit);let unknown=!keep&&value===bit-1;for(let i=1;i<len;i++){value=value*256+bytes[p+i];unknown=unknown&&bytes[p+i]===255}return {len,value,unknown}}
function ebmlElem(bytes,p,limit=bytes.length){const id=ebmlVint(bytes,p,true),size=ebmlVint(bytes,p+id.len),data=p+id.len+size.len;const end=size.unknown?limit:data+size.value;if(data>limit||end>limit||end<data)throw Error("Пошкоджений EBML");return {id:id.value,start:p,data,end,unknown:size.unknown,sizePos:p+id.len,sizeLen:size.len}}
function ebmlUint(bytes,p,end){let v=0;for(;p<end;p++)v=v*256+bytes[p];return v}
function ebmlSize(n,len){const out=new Uint8Array(len);for(let i=len-1;i>=0;i--){out[i]=n%256;n=Math.floor(n/256)}if(n||out[0]>=(1<<(8-len)))throw Error("Завеликий EBML");out[0]|=1<<(8-len);return out}
function verifyVideoTiming(actual,expected,frames){if(!Number.isFinite(actual)||actual<=0||Math.abs(actual-expected)>Math.max(1.5,expected*.025))throw Error("Запис неповний: "+(Number.isFinite(actual)?actual.toFixed(1):"невідома")+" с із "+expected.toFixed(1)+" с. Спробуй HD 720p.");if(frames<Math.max(2,actual*15))throw Error("Запис пропустив надто багато кадрів. Спробуй HD 720p.")}
async function finalizeWebM(blob,expected,withAudio=false){
 // A sliding cache: read headers and block timestamps without buffering the whole video.
 let cache=new Uint8Array(0),cacheAt=-1;
 async function read(p,n){if(p<0||p+n>blob.size)throw Error("Пошкоджений WebM");if(p<cacheAt||p+n>cacheAt+cache.length){cacheAt=p;cache=await videoRead(blob,p,Math.min(blob.size,p+256*1024))}return cache.subarray(p-cacheAt,p-cacheAt+n)}
 async function elem(p,limit){const h=await read(p,Math.min(16,limit-p)),id=ebmlVint(h,0,true),size=ebmlVint(h,id.len),data=p+id.len+size.len,end=size.unknown?limit:data+size.value;if(end>limit||end<data)throw Error("Пошкоджений WebM");return {id:id.value,start:p,data,end,unknown:size.unknown,sizePos:p+id.len,sizeLen:size.len}}
 async function uint(b){if(b.end-b.data>8)throw Error("Некоректна мітка WebM");return ebmlUint(await read(b.data,b.end-b.data),0,b.end-b.data)}
 let segment=null;for(let p=0;p<blob.size;){const b=await elem(p,blob.size);if(b.id===0x18538067){segment=b;break}if(b.unknown)break;p=b.end}
 if(!segment)throw Error("Немає сегмента WebM");
 let info=null,scale=1000000,videoTrack=0,audioTrack=0,audioFirst=Infinity,audioLast=-Infinity,clusterTime=0,first=Infinity,last=-Infinity,prev=-Infinity,frames=0,seekTables=[];
 async function block(b){const h=await read(b.data,Math.min(12,b.end-b.data)),track=ebmlVint(h,0),p=track.len;if(p+2>h.length)return;const delta=new DataView(h.buffer,h.byteOffset,h.byteLength).getInt16(p),time=clusterTime+delta;if(track.value===audioTrack){audioFirst=Math.min(audioFirst,time);audioLast=Math.max(audioLast,time);return}if(track.value!==videoTrack)return;first=Math.min(first,time);if(time>last){prev=last;last=time}frames++}
 const top=new Set([0x1f43b675,0x1549a966,0x1654ae6b,0x114d9b74,0x1c53bb6b,0x1254c367,0x1941a469,0x1043a770]);
 for(let p=segment.data;p<segment.end;){const b=await elem(p,segment.end);
  if(b.id===0x114d9b74||b.id===0x1c53bb6b)seekTables.push(b);
  if(b.id===0x1549a966){info=b;for(let q=b.data;q<b.end;){const c=await elem(q,b.end);if(c.id===0x2ad7b1)scale=await uint(c);q=c.end}}
  if(b.id===0x1654ae6b){for(let q=b.data;q<b.end;){const tr=await elem(q,b.end);if(tr.id===0xae){let num=0,type=0;for(let r=tr.data;r<tr.end;){const x=await elem(r,tr.end);if(x.id===0xd7)num=await uint(x);if(x.id===0x83)type=await uint(x);r=x.end}if(type===1)videoTrack=num;if(type===2)audioTrack=num}q=tr.end}}
  if(b.id===0x1f43b675){clusterTime=0;let q=b.data;while(q<b.end){const c=await elem(q,b.end);if(b.unknown&&top.has(c.id))break;if(c.id===0xe7)clusterTime=await uint(c);if(c.id===0xa3)await block(c);if(c.id===0xa0){for(let r=c.data;r<c.end;){const x=await elem(r,c.end);if(x.id===0xa1)await block(x);r=x.end}}if(c.unknown)throw Error("Непідтримуваний WebM блок");q=c.end}p=b.unknown?q:b.end;continue}
  if(b.unknown)throw Error("Непідтримуваний WebM сегмент");p=b.end
 }
 if(!info||!videoTrack||!frames||!Number.isFinite(first)||!Number.isFinite(last)||scale<=0)throw Error("Відсутні часові мітки WebM");
 const actual=(last-first+(Number.isFinite(prev)?Math.max(1,Math.min(last-prev,100000000/scale)):33))*scale/1e9;
 verifyVideoTiming(actual,expected,frames);if(withAudio&&(!audioTrack||Math.abs((audioLast-audioFirst)*scale/1e9-expected)>Math.max(1.5,expected*.025)))throw Error("Аудіодоріжка неповна або відсутня. Повтори експорт.");
 const bytes=await videoRead(blob,info.start,info.end),root=ebmlElem(bytes,0);let found=null;
 for(let p=root.data;p<root.end;){const b=ebmlElem(bytes,p,root.end);if(b.id===0x4489){found=b;break}p=b.end}
 const units=actual*1e9/scale;
 if(found){const v=new DataView(bytes.buffer);if(found.end-found.data===8)v.setFloat64(found.data,units);else if(found.end-found.data===4)v.setFloat32(found.data,units);else throw Error("Некоректне поле тривалості WebM");return {blob:new Blob([blob.slice(0,info.start),bytes,blob.slice(info.end)],{type:"video/webm"}),duration:actual,frames}}
 // Inserting Info bytes would invalidate absolute segment-relative seek offsets.
 // Replace old index elements with same-length Void elements instead of leaving false offsets.
 function withoutOldIndex(start,end){const parts=[];let pos=start;for(const b of seekTables.filter(x=>x.start>=start&&x.end<=end)){const payload=b.end-b.start-1-b.sizeLen;if(payload<0)throw Error("Некоректний індекс WebM");parts.push(blob.slice(pos,b.start),new Uint8Array([0xec]),ebmlSize(payload,b.sizeLen),new Uint8Array(payload));pos=b.end}parts.push(blob.slice(pos,end));return new Blob(parts)}
 const dur=new Uint8Array(11);dur.set([0x44,0x89,0x88]);new DataView(dur.buffer).setFloat64(3,units);
 const newSize=ebmlSize(root.end-root.data+dur.length,root.sizeLen),newInfo=new Blob([bytes.slice(0,root.sizePos),newSize,bytes.slice(root.data),dur]);
 const delta=newInfo.size-bytes.length;
 const prefix=segment.unknown?withoutOldIndex(0,info.start):new Blob([blob.slice(0,segment.sizePos),ebmlSize(segment.end-segment.data+delta,segment.sizeLen),withoutOldIndex(segment.data,info.start)]);
 return {blob:new Blob([prefix,newInfo,withoutOldIndex(info.end,blob.size)],{type:"video/webm"}),duration:actual,frames}
}
async function finalizeRecordedVideo(blob,expected,withAudio=false){
 if(!blob?.size)throw Error("Запис порожній");
 return blob.type.includes("mp4")?finalizeMP4(blob,expected,withAudio):blob.type.includes("webm")?finalizeWebM(blob,expected,withAudio):Promise.reject(Error("Формат запису не підтримується"))
}
