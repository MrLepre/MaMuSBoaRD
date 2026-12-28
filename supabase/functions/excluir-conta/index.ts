// Exclusão da própria conta: JWT válido + confirmação textual.
// Service role só no servidor; nunca exposta ao navegador.
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")??"";
const ANON=Deno.env.get("SUPABASE_ANON_KEY")??"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
function origem(o:string|null){return o==="https://mrlepre.github.io"||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o??"")?o:null}
function cors(req:Request){const o=origem(req.headers.get("Origin"));return{...(o?{"Access-Control-Allow-Origin":o}:{}),"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}}
function resp(req:Request,status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{...cors(req),"Content-Type":"application/json"}})}
async function chamar(path:string,init:RequestInit,key:string,auth?:string){return fetch(`${SUPABASE_URL}${path}`,{...init,headers:{apikey:key,Authorization:auth??`Bearer ${key}`,"Content-Type":"application/json",...(init.headers??{})}})}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS") return new Response(null,{status:origem(req.headers.get("Origin"))?204:403,headers:cors(req)});
 if(req.method!=="POST"||!origem(req.headers.get("Origin"))) return resp(req,403,{error:"Não foi possível excluir agora."});
 if(!SUPABASE_URL||!ANON||!SERVICE) return resp(req,500,{error:"Não foi possível excluir agora."});
 const auth=req.headers.get("Authorization")??""; if(!/^Bearer\s+.+/i.test(auth)) return resp(req,401,{error:"Não foi possível excluir agora."});
 let confirmacao=""; try{confirmacao=(await req.json())?.confirmacao??""}catch{}
 if(confirmacao!=="EXCLUIR") return resp(req,400,{error:"Confirmação inválida."});
 const userResp=await chamar("/auth/v1/user",{method:"GET"},ANON,auth); if(!userResp.ok) return resp(req,401,{error:"Não foi possível excluir agora."});
 const user=await userResp.json(); if(!user?.id) return resp(req,401,{error:"Não foi possível excluir agora."});
 // Remove perfil explicitamente; FKs com cascade removem dados pessoais ligados.
 await chamar(`/rest/v1/perfis?id=eq.${encodeURIComponent(user.id)}`,{method:"DELETE"},SERVICE);
 const del=await chamar(`/auth/v1/admin/users/${encodeURIComponent(user.id)}`,{method:"DELETE"},SERVICE);
 if(!del.ok) return resp(req,500,{error:"Não foi possível excluir agora."});
 return resp(req,200,{ok:true});
});
