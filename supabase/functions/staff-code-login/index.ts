import {createClient} from 'npm:@supabase/supabase-js@2';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const failed=()=>reply({success:false},401);
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({success:false},405);
 try{
  const body=await req.json();
  const code=typeof body?.code==='string'?body.code.trim():'';
  const password=typeof body?.password==='string'?body.password:'';
  if(!code||code.length>128||!password||new TextEncoder().encode(password).length>512)return failed();
  const url=Deno.env.get('SUPABASE_URL');
  const publishable=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default||Deno.env.get('SUPABASE_ANON_KEY');
  const secret=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!publishable||!secret)return reply({success:false},503);
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  const admin=createClient(url,secret,options);
  const {data:target,error:lookupError}=await admin.rpc('staff_login_target',{p_code:code});
  if(lookupError)return reply({success:false},503);
  if(!target)return failed();
  const client=createClient(url,publishable,options);
  const {data,error}=await client.auth.signInWithPassword({email:target.email||'no-such-staff@portal.alakuzu.invalid',password});
  if(error||!target.id||data.user?.id!==target.id||!data.session)return failed();
  return reply({success:true,access_token:data.session.access_token,refresh_token:data.session.refresh_token});
 }catch{return failed();}
});