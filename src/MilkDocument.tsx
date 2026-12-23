import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
export const docNames={NONE:'Belge türü seçilmedi',RECEIPT:'Müstahsil makbuzu',INVOICE:'Fatura'};
type Kind=keyof typeof docNames;
export type Amounts={doc:Kind;gross:number;withholding:number;exchange_fee:number;vat:number;delta:number};
type Rule={kind:Kind;amount:number;next:string|null;options:Record<Kind,Amounts>};
const money=(v:number)=>Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
export default function MilkDocument({db,id,name,month,close}:{db:SupabaseClient;id:string;name:string;month?:string;close:(changed:boolean)=>void}){
 const current=new Date(Date.now()-7200000).toISOString().slice(0,7);
 const [period,setPeriod]=useState(month||current),[rule,setRule]=useState<Rule|null>(null),[kind,K]=useState<Kind>('NONE'),[busy,B]=useState(false),[err,E]=useState('');
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal()},[]);
 useEffect(()=>{let live=true;setRule(null);E('');
 if(period.length!==7||period>current||period<'2000-01'){E('Geçerli bir ay seçin.');return}
 void db.rpc('milk_document_rule',{p_id:id,p_start:period+'-01'}).then(({data,error})=>{if(!live)return;if(error||!data){E(error?.message||'Ayar okunamadı.');return}setRule(data);K(data.kind)});
 return()=>{live=false}},[id,period,db]);
 async function save(){
 if(!rule||busy||rule.kind===kind)return;
 B(true);E('');
 try{const {error}=await db.rpc('milk_document_rule',{p_id:id,p_start:period+'-01',p_expected:rule.kind,p_kind:kind});
 if(error)E(error.message);else close(true)}catch{E('Bağlantıyı kontrol edin.')}finally{B(false)}
 }
 const a=rule?.options[kind];
 return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close(false)}} style={{padding:20,border:0,borderRadius:16,width:'min(94vw,450px)',maxHeight:'92dvh',color:'#142d46'}}>
 <h2>Süt bedeli hesabı</h2><p>{name}</p>
 <label>Başlangıç ayı<input type="month" disabled={busy} min="2000-01" max={current} value={period} onChange={e=>{setRule(null);setPeriod(e.target.value)}}/></label>
 {rule&&a&&<><p className="muted">Seçilen ayın tamamına {rule.next?'ve '+rule.next.slice(0,7)+' öncesine kadar':'ve sonraki aylara'} uygulanır. Devir ve bakiye yeniden hesaplanır.</p>
 <label>Belge türü<select value={kind} disabled={busy} onChange={e=>K(e.target.value as Kind)}>
 <option value="NONE">Seçim yok · Brüt tutar</option><option value="RECEIPT">Müstahsil makbuzu</option><option value="INVOICE">Fatura</option></select></label>
 <div style={{background:'#eff7f6',padding:14,borderRadius:12,margin:'16px 0'}}>
 <strong>{period} · Aylık önizleme</strong>
 <p>Brüt süt bedeli {money(a.gross)}</p>
 {kind==='RECEIPT'?<><p>Stopaj (%1) −{money(a.withholding)}</p><p>Borsa (‰2) −{money(a.exchange_fee)}</p></>:kind==='INVOICE'?<p>KDV (%1) +{money(a.vat)}</p>:<p>Kesinti veya KDV uygulanmaz.</p>}
 <strong>Hakediş {money(Number(a.gross)+Number(a.delta))}</strong></div>
 <p className="muted">Fiyatı belirlenen sütler esas alınır. Devir, ödeme ve avanslar bu önizlemeye dahil değildir.</p>
 <button disabled={busy||rule.kind===kind} onClick={()=>void save()}>{busy?'Kaydediliyor…':'Hesaplama yöntemini kaydet'}</button></>}
 {err&&<p role="alert" className="error">{err}</p>} <button style={{marginTop:12}} className="secondary" disabled={busy} onClick={()=>close(false)}>Kapat</button></dialog>
}