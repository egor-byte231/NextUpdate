/* Lightweight visual QA, independent of file names and metadata. */
(function(root){
 "use strict";
 function assess(data,w,h){
  const n=w*h, gray=new Uint8Array(n);let sum=0,sq=0,dark=0;
  for(let i=0;i<n;i++){const j=i*4,l=(data[j]*77+data[j+1]*150+data[j+2]*29)>>8;gray[i]=l;sum+=l;sq+=l*l;if(l<24)dark++}
  const mean=sum/n,sd=Math.sqrt(Math.max(0,sq/n-mean*mean));
  if(sd<12||dark/n>.91)return "темна або порожня заставка";
  // Large repeated horizontal bands of bright, sharply outlined letters (also Cyrillic).
  const rows=[];let totalEdges=0;
  for(let y=2;y<h-2;y++){
   let edges=0,light=0,min=w,max=0;
   for(let x=2;x<w-2;x++){
    const i=y*w+x,l=gray[i],a=gray[i-2],b=gray[i+2];
    if(l>145)light++;
    if(Math.max(l,a,b)>150&&Math.max(l,a,b)-Math.min(l,a,b)>67){edges++;min=Math.min(min,x);max=Math.max(max,x)}
   }
   totalEdges+=edges;
   rows.push({y,active:edges>w*.085&&max-min>w*.48&&light>w*.075});
  }
  const bands=[];let start=-1,last=-1,active=0;
  for(const row of rows){if(row.active){active++;if(start<0||row.y-last>4){if(start>=0)bands.push([start,last]);start=row.y}last=row.y}}
  if(start>=0)bands.push([start,last]);
  const substantial=bands.filter(b=>b[1]-b[0]>=Math.max(3,h*.013));
  const span=substantial.length?substantial.at(-1)[1]-substantial[0][0]:0;
  if((substantial.length>=3&&span>h*.27&&active>h*.17&&totalEdges/n>.025)||(substantial.length>=2&&span>h*.48&&active>h*.36))return "великі вбудовані написи / титри";
  return "";
 }
 async function seek(v,t){
  if(v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-t)<.04)return;
  await new Promise((ok,no)=>{
   let timer;const clean=()=>{clearTimeout(timer);v.removeEventListener("seeked",done);v.removeEventListener("error",error)};
   const done=()=>{clean();ok()},error=()=>{clean();no(Error("Не вдалося перевірити кадр відео"))};
   v.addEventListener("seeked",done,{once:true});v.addEventListener("error",error,{once:true});timer=setTimeout(error,3500);
   try{v.currentTime=t;if(!v.seeking&&v.readyState>=2)done()}catch{error()}
  });
 }
 let detector;try{if(typeof root.TextDetector==="function")detector=new root.TextDetector()}catch{}
 async function inspect(el){
  const sw=el.videoWidth||el.naturalWidth,sh=el.videoHeight||el.naturalHeight;
  const canvas=document.createElement("canvas"),ratio=sw/sh;canvas.width=ratio>=1?240:Math.round(240*ratio);canvas.height=ratio>=1?Math.round(240/ratio):240;
  const c=canvas.getContext("2d",{willReadFrequently:true});c.drawImage(el,0,0,canvas.width,canvas.height);
  const reason=assess(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  if(reason)return reason;
  if(detector){try{const blocks=await detector.detect(canvas),area=canvas.width*canvas.height;let coverage=0;for(const b of blocks){const r=b.boundingBox;if(r)coverage+=r.width*r.height}if(coverage/area>.15||(blocks.length>=4&&coverage/area>.075))return "великі вбудовані написи / титри"}catch{detector=null}}
  return "";
 }
 async function check(el,seconds=4,report=()=>{},cancel=()=>false){
  if(el.tagName!=="VIDEO"){const reason=await inspect(el);return reason?{reason}:{start:0,end:null}}
  el.pause();el.loop=false;
  const duration=el.duration;if(!Number.isFinite(duration)||duration<1.6)return {reason:"занадто коротке або неперемотуване відео"};
  const length=Math.min(Math.max(1.6,seconds),Math.max(1.4,duration-.3));
  const starts=[.12,1.8,4,7,12,Math.max(0,duration*.25),Math.max(0,duration*.5),Math.max(0,duration*.75)].map(t=>Math.max(0,Math.min(t,duration-length-.12)));
  const seen=new Set(),memo=new Map();let rejection="немає чистого фрагмента";
  for(const start of starts){
   if(cancel())throw Error("Скасовано");
   const key=Math.round(start*10);if(seen.has(key))continue;seen.add(key);
   const end=Math.min(duration-.08,start+length);
   let clean=true;
   // Inspect the start, middle and end of the actual planned interval, not just its thumbnail.
   for(const t of [start,start+(end-start)*.25,start+(end-start)*.5,start+(end-start)*.75,end]){
    if(cancel())throw Error("Скасовано");
    report("Візуальна перевірка", "Кадр на "+t.toFixed(1)+" с · перевірка заставок і написів");
    const k=Math.round(t*10);let reason=memo.get(k);
    if(reason===undefined){await seek(el,t);reason=await inspect(el);memo.set(k,reason)}
    if(reason){rejection=reason;clean=false;break}
   }
   if(clean){await seek(el,start);return {start,end}}
  }
  return {reason:rejection+" · чистий фрагмент не знайдено"};
 }
 root.MediaVisualCheck={assess,check};
 if(typeof module!=="undefined")module.exports=root.MediaVisualCheck;
})(globalThis);
