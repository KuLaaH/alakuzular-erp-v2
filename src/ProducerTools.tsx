import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type Target={id:string;full_name:string;account_code:string};
const fields=[['fat','Yağ (%)',100],['protein','Protein (%)',100],['ph','pH',14],['conductivity','İletkenlik (mS/cm)',1000]] as const;
const today=()=>new Date(Date.now()-7200000).toISOString().slice(0,10);
export default function ProducerTools({db,producer,mode,close}:{db:SupabaseClient;producer:Target;mode:'sample'|'access';close:()=>void}){
 const [info,I]=useState<{user_id:string|null;enabled:boolean;code:string;active:boolean}|null>(null);
 const [message,M]=useState(''),[busy,B]=useState(false),[password,P]=useState(''),[show,S]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),lock=useRef(false);
 const sample=mode==='sample';
 useEffect(()=>{dialog.current?.showModal();if(sample)return;let live=true;
 void db.rpc('manage_producer_portal',{p_id:producer.id}).then(({data,error})=>{if(!live)return;if(error)M(error.message);else I(data)});
 return()=>{live=false}},[db,producer.id,sample]);
 async function access(disable:boolean){
 if(!info||lock.current)return;
 if((disable||info.user_id)&&!window.confirm(producer.full_name+(disable?' için erişim kapatılsın mı?':' için yeni şifre tanımlansın mı? Eski oturumlar kapanacak.')))return;
 lock.current=true;B(true);M('');
 try{
 if(disable){const r=await db.rpc('manage_producer_portal',{p_id:producer.id,p_action:'disable'});if(r.error)throw Error(r.error.message);I(r.data);M('Erişim kapatıldı.')}
 else{
 const r=await db.functions.invoke('producer-access',{body:{id:producer.id,password,expected:info.user_id}});
 if(r.error||!r.data?.ok)throw Error(r.data?.message||'Hesap işlemi doğrulanamadı. Kartı yenileyin.');
 const check=await db.rpc('manage_producer_portal',{p_id:producer.id});
 if(check.error||!check.data?.enabled)throw Error('Erişim doğrulanamadı. Kartı yenileyin.');
 I(check.data);M('Hesap açıldı. Müstahsil girişinde '+check.data.code+' ve belirlediğiniz şifre kullanılabilir.');
 }
 }catch(e){I(null);M(e instanceof Error?e.message:'İşlem doğrulanamadı.')}finally{P('');S(false);B(false);lock.current=false}
 }
 async function save(f:HTMLFormElement){
 if(lock.current)return;
 const data=new FormData(f),values:Record<string,number|string|null>={antibiotic:String(data.get('antibiotic')||'')||null};
 for(const [key,label,max] of fields){
 const raw=String(data.get(key)||'').trim().replace(',','.');
 if(!raw)continue;
 if(!/^\d+(\.\d{1,3})?$/.test(raw)||Number(raw)>max){M(label+' değerini kontrol edin.');return}
 values[key]=Number(raw);
 }
 if(!Object.values(values).some(x=>x!=null)){M('En az bir analiz sonucu girin.');return}
 if(!confirm(producer.full_name+' · '+data.get('date')+' · '+(data.get('shift')==='MORNING'?'Sabah':'Akşam')+' sonucu müstahsile gösterilsin mi?'))return;
 lock.current=true;B(true);M('');
 try{
 const {error}=await db.from('producer_samples').insert({...values,id:crypto.randomUUID(),producer_id:producer.id,sample_date:data.get('date'),shift:data.get('shift')});
 if(error){M(error.code==='23505'?'Bu vardiyada analiz zaten kayıtlı.':'Analiz kaydedilemedi. Tarihi ve yetkinizi kontrol edin.');return}
 f.reset();M('Bireysel analiz kaydedildi.');
 }catch{M('Sonucu rapordan kontrol edin.')}finally{B(false);lock.current=false}
 }
 return <dialog ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close()}} style={{border:0,borderRadius:18,width:'min(94vw,460px)',maxHeight:'90dvh',padding:20,color:'#142d46'}}>
 <div className="pagehead"><h2>{sample?'Bireysel süt analizi':'Müstahsil girişi'}</h2><button disabled={busy} className="secondary" onClick={close}>Kapat</button></div>
 <p><b>{producer.full_name}</b> · {producer.account_code}</p>
 {sample?<form style={{display:'grid',gap:12}} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
 <small>Yalnızca bu kişiden alınan numuneyi girin. Ölçülmeyen alanları boş bırakın.</small>
 <label>İş günü<input name="date" type="date" required max={today()} defaultValue={today()}/></label>
 <label>Vardiya<select required name="shift" defaultValue=""><option value="">Seçin</option><option value="MORNING">Sabah</option><option value="EVENING">Akşam</option></select></label>
 {fields.map(([key,label])=><label key={key}>{label}<input name={key} inputMode="decimal"/></label>)}
 <label>Antibiyotik<select name="antibiotic"><option value="">Ölçülmedi</option><option>Negatif</option><option>Pozitif</option></select></label>
 <button disabled={busy}>Analizi kaydet</button></form>:info&&<>
 <p>Giriş {info.enabled&&info.active?'açık':'kapalı'} · Cari kod {info.code}</p>
 {info.active&&<form onSubmit={e=>{e.preventDefault();void access(false)}} style={{display:'grid',gap:12}}>
 <small>Kimliği doğruladıktan sonra kişiye özel bir şifre belirleyin. Kendi sütü, fiyatı, ödemeleri ve analizleri görünecek.</small>
 <label>Yeni şifre (en az 12 karakter)<input type={show?'text':'password'} autoComplete="new-password" value={password} required minLength={12} maxLength={64} onChange={e=>P(e.target.value)}/></label>
 <button className="secondary" type="button" onClick={()=>S(!show)}>{show?'Şifreyi gizle':'Şifreyi göster'}</button>
 <button disabled={busy}>{info.user_id?'Şifreyi yenile ve erişimi aç':'Hesap aç'}</button></form>}
 {info.enabled&&<button className="secondary" style={{marginTop:12}} disabled={busy} onClick={()=>void access(true)}>Erişimi kapat</button>}</>}
 {message&&<p role="status">{message}</p>}</dialog>
}