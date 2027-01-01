"use strict";
(() => {
 const abortError=()=>new DOMException("Аналіз скасовано","AbortError");
 const makeCanvas=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
 // Compare the moving part of two screen frames, excluding fixed app chrome.
 // A positive displacement means the content moved upward. Strong matches
 // must beat the stationary image, so blinking UI and pauses are ignored.
 function displacement(a,b,w,h){
  const lo=Math.floor(h*.12),hi=Math.floor(h*.93),max=Math.floor((hi-lo)*.43);
  const x0=Math.floor(w*.10),x1=Math.floor(w*.90);
  function cost(d){
   let total=0,n=0,detail=0;
   const start=Math.max(lo,lo-d),end=Math.min(hi,hi-d);
   for(let y=start;y<end-1;y+=3){
    for(let x=x0;x<x1-1;x+=3){
     const i=(y+d)*w+x,j=y*w+x;
     const av=a[i],bv=b[j],ae=av-a[i+1],be=bv-b[j+1];
     total+=Math.abs(av-bv)+.55*Math.abs(ae-be);
     detail+=Math.abs(ae)+Math.abs(be);n++;
    }
   }
   return {error:n?total/n:Infinity,detail:n?detail/n:0}
  }
  const stationary=cost(0);let best={d:0,...stationary};const all=[best];
  for(let d=-max;d<=max;d++){if(d===0)continue;const c={d,...cost(d)};all.push(c);if(c.error<best.error)best=c}
  if(Math.abs(best.d)<2||stationary.error<1.6)return {kind:"still",d:0};
  const rival=all.filter(x=>Math.abs(x.d-best.d)>2).reduce((a,b)=>a.error<b.error?a:b,{error:Infinity});
  if(best.detail<1.0||best.error>13||best.error>stationary.error*.72||best.error>rival.error*.91)return {kind:"uncertain",d:0};
  return {kind:"move",d:best.d}
 }
 function event(node,name,signal,timeout=5000,action){
  return new Promise((resolve,reject)=>{
   let timer;const clean=()=>{clearTimeout(timer);node.removeEventListener(name,ok);node.removeEventListener("error",bad);signal?.removeEventListener("abort",cancel)};
   const ok=()=>{clean();resolve()},bad=()=>{clean();reject(Error("Не вдалося прочитати кадр."))},cancel=()=>{clean();reject(abortError())};
   if(signal?.aborted){cancel();return}
   node.addEventListener(name,ok,{once:true});node.addEventListener("error",bad,{once:true});signal?.addEventListener("abort",cancel,{once:true});timer=setTimeout(bad,timeout);
   if(action)try{action()}catch(e){clean();reject(e)}
  })
 }
 async function seek(v,at,signal){
  if(signal?.aborted)throw abortError();
  if(Math.abs(v.currentTime-at)<.004&&v.readyState>=2)return;
  await event(v,"seeked",signal,4500,()=>{v.currentTime=at});
 }
 function buildImage(image){
  const w=image.naturalWidth,h=image.naturalHeight,viewport=Math.round(w*660/320);
  if(!w||h<viewport*1.14)return null;
  return {image,viewport,travel:h-viewport,kind:"image"}
 }
 async function analyze(url,signal,onProgress=()=>{}){
  const v=document.createElement("video");v.muted=true;v.playsInline=true;v.preload="auto";
  try{
   await event(v,"loadeddata",signal,10000,()=>{v.src=url});
   if(!Number.isFinite(v.duration)||v.duration<=0||!v.videoWidth||!v.videoHeight||v.videoHeight<v.videoWidth*1.3)throw Error("Потрібен вертикальний запис екрана.");
   const fw=Math.min(420,v.videoWidth),fh=Math.round(fw*v.videoHeight/v.videoWidth);
   if(fh>1100||fh<fw)throw Error("Незвичні пропорції запису.");
   const top=Math.round(fh*.115),bottom=Math.round(fh*.07),body=fh-top-bottom;
   const sw=96,sh=Math.round(sw*fh/fw),small=makeCanvas(sw,sh),sc=small.getContext("2d",{willReadFrequently:true});
   const frame=makeCanvas(fw,fh),fc=frame.getContext("2d"),chrome=makeCanvas(fw,fh),cc=chrome.getContext("2d");
   // Bounded allocation for mobile browsers; content can extend in either direction.
   const cap=Math.min(10000,body*12),strip=makeCanvas(fw,cap),out=strip.getContext("2d");
   let lo=Math.floor((cap-body)/2),hi=lo+body,last=lo,ref=null,dir=0,moves=0,uncertain=0,failures=0;
   const span=Math.min(v.duration-.025,24),count=Math.min(130,Math.max(3,Math.ceil(span/.18)+1));
   for(let i=0;i<count;i++){
    if(signal?.aborted)throw abortError();
    const at=Math.max(0,span*i/(count-1));await seek(v,at,signal);
    fc.drawImage(v,0,0,fw,fh);sc.drawImage(frame,0,0,sw,sh);
    const rgba=sc.getImageData(0,0,sw,sh).data,g=new Uint8Array(sw*sh);
    for(let k=0;k<g.length;k++)g[k]=(rgba[4*k]*77+rgba[4*k+1]*150+rgba[4*k+2]*29)>>8;
    if(!ref){cc.drawImage(frame,0,0);out.drawImage(frame,0,top,fw,body,0,lo,fw,body);ref=g}
    else{
     const match=displacement(ref,g,sw,sh);
     if(match.kind==="move"){
      const delta=Math.round(match.d*fh/sh),sign=Math.sign(delta);
      if(!dir)dir=sign;
      // Reverse swipes don't add content, and unmatchable jumps end the
      // current contiguous segment rather than joining unrelated posts.
      if(sign===dir){
       const next=last+delta;
       if(next<0||next+body>cap)break;
       if(dir>0&&next+body>hi){const add=next+body-hi;out.drawImage(frame,0,top+body-add,fw,add,0,hi,fw,add);hi+=add}
       if(dir<0&&next<lo){const add=lo-next;out.drawImage(frame,0,top,fw,add,0,next,fw,add);lo=next}
       last=next;ref=g;moves++;failures=0
      }else if(++failures>=3)break;
     }else if(match.kind==="uncertain"){uncertain++;if(++failures>=4)break}
     else failures=0;
    }
    onProgress(Math.round((i+1)/count*100));
    // Keep controls responsive on phones during correlation.
    if(i%3===0)await new Promise(r=>setTimeout(r,0))
   }
   const travel=hi-lo-body;
   if(moves<2||travel<body*.12)return null;
   const compact=makeCanvas(fw,hi-lo);compact.getContext("2d").drawImage(strip,0,lo,fw,hi-lo,0,0,fw,hi-lo);strip.width=1;strip.height=1;
   return {kind:"video",image:compact,chrome,fw,fh,top,bottom,body,travel,reverse:dir<0,moves,uncertain}
  }finally{v.pause();v.removeAttribute("src");v.load()}
 }
 // Constant speed through the middle, gentle acceleration and deceleration
 // at the edges. This is independent of the original recording's pauses.
 function progress(p){
  const q=Math.max(0,Math.min(1,(p-.015)/.76)),a=.10,normal=1-a;
  return q<a?q*q/(2*a*normal):q>1-a?1-(1-q)*(1-q)/(2*a*normal):(q-a/2)/normal
 }
 function draw(c,result,p,x,y,w,h){
  const f=progress(p);
  if(result.kind==="image"){
   const img=result.image; c.drawImage(img,0,result.travel*f,img.naturalWidth,result.viewport,x,y,w,h);return
  }
  const {image,chrome,fw,fh,top,bottom,body,travel,reverse}=result,scale=Math.max(w/fw,h/fh),dw=fw*scale,dh=fh*scale,dx=x+(w-dw)/2,dy=y+(h-dh)/2;
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
  c.drawImage(chrome,0,0,fw,top,dx,dy,dw,top*scale);
  c.drawImage(image,0,travel*(reverse?1-f:f),fw,body,dx,dy+top*scale,dw,body*scale);
  c.drawImage(chrome,0,fh-bottom,fw,bottom,dx,dy+(fh-bottom)*scale,dw,bottom*scale);
  c.restore()
 }
 window.AdScroll={analyze,buildImage,draw,displacement,progress};
})();
