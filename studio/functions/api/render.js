// Keeps the VPS secret out of the browser. The existing Studio Basic Auth middleware protects this route.
export async function onRequest({request,env}){
 const p=new URL(request.url).searchParams,action=p.get("action")||"health",methods={health:"GET",create:"POST",upload:"PUT",start:"POST",status:"GET",cancel:"POST",download:"GET"};
 if(methods[action]!==request.method)return Response.json({error:"Невідома операція"},{status:405});
 if(!env.RENDER_SERVER_URL||!env.RENDER_TOKEN||env.RENDER_TOKEN.length<24)return Response.json({ready:false,error:"VPS ще не підключено"},{status:503});
 let root;try{root=new URL(env.RENDER_SERVER_URL);if(root.protocol!=="https:"||root.username||root.password||root.search||root.hash)throw Error()}catch{return Response.json({ready:false,error:"Некоректна адреса VPS"},{status:503})}
 const target=new URL(root.href.replace(/\/$/,"")+"/"+action);
 if(!["health","create"].includes(action)){const id=p.get("id")||"";if(!/^[a-f0-9]{32}$/.test(id))return Response.json({error:"Некоректний ID"},{status:400});target.searchParams.set("id",id)}
 const headers=new Headers({Authorization:"Bearer "+env.RENDER_TOKEN});let body,uploadPipe;
 if(action==="upload"){
  const slot=p.get("slot")||"",size=Number(request.headers.get("X-Render-Bytes"));
  if(!/^(?:[0-9]|1[0-5]|audio)$/.test(slot)||!Number.isSafeInteger(size)||size<=0||size>100*1024*1024||!request.body)return Response.json({error:"Некоректний розмір файлу"},{status:413});
  target.searchParams.set("slot",slot);const stream=new FixedLengthStream(size);body=stream.readable;uploadPipe=request.body.pipeTo(stream.writable).catch(()=>{});headers.set("Content-Type","application/octet-stream");
 }else if(action==="create"){
  if(Number(request.headers.get("Content-Length"))>65536)return Response.json({error:"Проєкт завеликий"},{status:413});const value=await request.arrayBuffer();if(value.byteLength>65536)return Response.json({error:"Проєкт завеликий"},{status:413});body=value;headers.set("Content-Type","application/json");
 }
 try{const r=await fetch(target,{method:request.method,headers,body,redirect:"error",signal:AbortSignal.timeout(action==="upload"?600000:30000)});if(uploadPipe)await uploadPipe;
 const out=new Headers();for(const k of ["Content-Type","Content-Length","Content-Disposition"])if(r.headers.has(k))out.set(k,r.headers.get(k));out.set("Cache-Control","no-store");return new Response(r.body,{status:r.status,headers:out})}
 catch{return Response.json({error:"VPS недоступний. Перевір підключення."},{status:502})}
}

