import { createClient } from 'npm:@supabase/supabase-js@2'
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Cache-Control':'no-store'}
function reply(data:unknown,status=200){return Response.json(data,{status,headers})}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers})
 if(req.method!=='POST')return reply({},405)
 try{
 const authorization=req.headers.get('Authorization')??''
 if(!authorization.startsWith('Bearer '))return reply({},401)
 const url=Deno.env.get('SUPABASE_URL')!
 const client=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}})
 const {data:{user},error}=await client.auth.getUser(authorization.slice(7))
 if(error||!user)return reply({},401)
 const {id,password,expected}=await req.json()
 if(typeof id!=='string'||typeof password!=='string'||password.length<12||password.length>64||!password.trim())return reply({message:'Şifre 12–64 karakter olmalı.'})
 const {data:a,error:denied}=await client.rpc('manage_producer_portal',{p_id:id})
 if(denied||!a?.active||a.user_id!==expected)return reply({message:'Kartı yenileyin ve yetkinizi kontrol edin.'})
 if(!/^[a-z0-9_-][a-z0-9._-]{0,49}$/i.test(a.code)||a.code.includes('..')||a.code.endsWith('.'))return reply({message:'Cari kod girişe uygun değil.'})
 const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}}).auth.admin
 const email='m-'+a.code.toLowerCase()+'@portal.alakuzu.invalid'
 let uid=a.user_id
 if(uid){
   const {data:old,error}=await admin.getUserById(uid)
   if(error||old.user?.app_metadata?.producer_portal!==id)return reply({message:'Hesap doğrulanamadı.'})
   const {error:locked}=await client.rpc('manage_producer_portal',{p_id:id,p_action:'disable'})
   if(locked)return reply({message:'Yetki kontrolü başarısız.'})
   const {error:failed}=await admin.updateUserById(uid,{email,email_confirm:true,password})
   if(failed)return reply({message:'Şifre değiştirilemedi. Erişim kapalı. Farklı bir şifreyle tekrar deneyin.'})
 }else{
   const {data,error}=await admin.createUser({email,email_confirm:true,password,app_metadata:{producer_portal:id}})
   if(error||!data.user)return reply({message:'Hesap açılamadı. Cari kodu ve şifreyi kontrol edin.'})
   uid=data.user.id
 }
 const {error:link}=await client.rpc('manage_producer_portal',{p_id:id,p_action:'enable',p_user:uid})
 if(link){
   if(!a.user_id)await admin.deleteUser(uid)
   return reply({message:'Hesap bağlanamadı. Müstahsil kartını kontrol edin.'})
 }
 return reply({ok:true})
 }catch{return reply({message:'İşlem doğrulanamadı. Kartı yenileyin.'})}
})