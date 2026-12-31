const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; worker-src 'self' blob: https://cdn.jsdelivr.net; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' http://127.0.0.1:8765 https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co https://upload.wikimedia.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
async function equal(a,b){const hash=async s=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const [x,y]=await Promise.all([hash(a),hash(b)]);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0}
export async function onRequest({request,env,next}){
if(!env.STUDIO_PASSWORD||env.STUDIO_PASSWORD.length<16)return new Response("Studio: налаштуйте пароль (мінімум 16 символів).",{status:503,headers});
let input="";try{const a=request.headers.get("Authorization")||"";if(a.startsWith("Basic ")&&a.length<4096)input=atob(a.slice(6))}catch{}
if(!await equal(input,(env.STUDIO_USERNAME||"admin")+":"+env.STUDIO_PASSWORD))return new Response("Увійдіть до редакції",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="Next Update Studio", charset="UTF-8"'}});
const original=await next();const response=new Response(original.body,original);for(const [k,v] of Object.entries(headers))response.headers.set(k,v);return response
}
