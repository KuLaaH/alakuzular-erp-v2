// Deploy only after template approval. Schedule once a minute with private worker secret.
// Templates in tr: date, shift litres, and (evening only) daily litres.
import {createClient} from 'npm:@supabase/supabase-js@2'
const env=(name:string)=>Deno.env.get(name)||''
const reply=(status:number)=>new Response(null,{status})
Deno.serve(async req=>{
 const secret=env('MILK_WORKER_SECRET')
 if(req.method!=='POST'||secret.length<32||req.headers.get('x-worker-secret')!==secret)return reply(403)
 const version=env('MILK_GRAPH_VERSION'),id=env('MILK_PHONE_ID'),access=env('MILK_ACCESS_TOKEN')
 const names=[env('MILK_MORNING_TEMPLATE'),env('MILK_EVENING_TEMPLATE')]
 if(!/^v\d+\.\d+$/.test(version)||!/^\d+$/.test(id)||!access||names.some(n=>!n)||names[0]===names[1])return reply(503)
 const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}})
 const litres=(v:number)=>Number(v).toLocaleString('tr-TR',{useGrouping:false,maximumFractionDigits:3})
 const until=Date.now()+35000
 while(Date.now()<until){
  const {data:r,error}=await db.rpc('wa_claim')
  if(error)return reply(500)
  if(!r)break
  const evening=r.shift==='EVENING'
  const values=[r.business_date.split('-').reverse().join('.'),litres(r.quantity_liters)]
  if(evening)values.push(litres(r.total))
  let result='review'
  try{
   const res=await fetch('https://graph.facebook.com/'+version+'/'+id+'/messages',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
    body:JSON.stringify({messaging_product:'whatsapp',to:r.phone,type:'template',
     template:{name:names[evening?1:0],language:{code:'tr'},components:[{type:'body',parameters:values.map(text=>({type:'text',text}))}]}})
   })
   if(res.ok&&(await res.json()).messages?.[0]?.id)result='accepted'
   else if(res.status===429)result='retry'
   else if(res.status>=400&&res.status<500&&res.status!==408)result='failed'
  }catch{/* A timeout may mean accepted. Never resend blindly. */}
  const done=await db.rpc('wa_finish',{k:r.token,result})
  if(done.error||result!=='accepted')return reply(503)
 }
 return reply(204)
})