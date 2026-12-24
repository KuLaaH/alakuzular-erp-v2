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
 const {id,password,expected,login,previous}=await req.json()
 if(typeof id!=='string'||typeof password!=='string'||Array.from(password).length<6||password.length>64||!password.trim())return reply({message:'Şifre 6–64 karakter olmalı.'})
 const {data:a,error:denied}=await client.rpc('manage_producer_portal',{p_id:id})
 if(denied||!a?.active||a.user_id!==expected)return reply({message:'Kartı yenileyin ve yetkinizi kontrol edin.'})
 const code=typeof login==='string'?login.trim().toLowerCase():''
 if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(code))return reply({message:'Kullanıcı kodu 3–32 karakter olmalı. İngilizce harf veya rakamla başlayın. Alt çizgi ve tire kullanabilirsiniz.'})
 if(previous!==a.login_code)return reply({message:'Hesap değişti. Kartı yeniden açın.'})
 const failure=(e:{code?:string})=>reply({message:['email_exists','user_already_exists'].includes(e.code??'')?'Bu kullanıcı kodu kullanımda. Başka bir kod yazın.':e.code==='weak_password'||e.code==='same_password'?'Farklı ve daha güçlü bir şifre belirleyin.':'Hesap kaydedilemedi. Kullanıcı kodunu ve şifreyi kontrol edin.'})
 const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}}).auth.admin
 const email='m-'+code+'@portal.alakuzu.invalid'
 let uid=a.user_id
 if(uid){
   const {data:old,error}=await admin.getUserById(uid)
   if(error||old.user?.app_metadata?.producer_portal!==id)return reply({message:'Hesap doğrulanamadı.'})
   const {error:failed}=await admin.updateUserById(uid,code===a.login_code?{password}:{email,email_confirm:true,password})
   if(failed)return failure(failed)
 }else{
   const {data,error}=await admin.createUser({email,email_confirm:true,password,app_metadata:{producer_portal:id}})
   if(error||!data.user)return failure(error??{})
   uid=data.user.id
 }
 const {error:link}=await client.rpc('manage_producer_portal',{p_id:id,p_action:'enable',p_user:uid})
 if(link){
   if(!a.user_id)await admin.deleteUser(uid)
   else await client.rpc('manage_producer_portal',{p_id:id,p_action:'disable'})
   return reply({message:'Hesap bağlanamadı. Müstahsil kartını kontrol edin.'})
 }
 return reply({ok:true})
 }catch{return reply({message:'İşlem doğrulanamadı. Kartı yenileyin.'})}
})