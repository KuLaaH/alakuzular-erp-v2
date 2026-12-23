import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type Tank={tank_id:string;tank_name:string;total_stock_liters:number;pending_liters:number;rejected_liters:number;approved_liters:number;production_allowed:boolean};
type Request={id:string;items:{storage_tank_id:string;quantity_liters:number}[];notes:string|null};
const fmt=(n:number)=>Number(n).toLocaleString('tr-TR',{maximumFractionDigits:3});
const parse=(s:string)=>/^\d+(?:[.,]\d{1,3})?$/.test(s.trim())?Number(s.trim().replace(',','.')):NaN;
export default function ProductionStart({db,onChanged,onClose,onQuality}:{onQuality?:()=>void;db:SupabaseClient;onChanged:()=>void;onClose:()=>void}){
 const [stock,T]=useState<Tank[]>([]),[values,V]=useState<Record<string,string>>({}),[notes,N]=useState(''),[request,R]=useState<Request|null>(null),[busy,U]=useState(false),[loading,L]=useState(true),[error,E]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let live=true;void(async()=>{try{
 const {data,error}=await db.rpc('get_tank_quality_balances');
 if(error)throw Error(error.message);
 if(live)T(data??[]);
 }catch(e){if(live)E(e instanceof Error?e.message:'Tanklar okunamadı.')}finally{if(live)L(false)}})();return()=>{live=false}},[db]);
 const stocked=stock.filter(t=>Number(t.total_stock_liters)>0);
 const tanks=stocked.filter(t=>t.production_allowed&&Number(t.approved_liters)>0);
 const held=stocked.filter(t=>!tanks.includes(t));
 const items=tanks.filter(t=>values[t.tank_id]?.trim()&&parse(values[t.tank_id])!==0).map(t=>({storage_tank_id:t.tank_id,quantity_liters:parse(values[t.tank_id])}));
 const valid=items.length>0&&items.every(i=>{const t=tanks.find(t=>t.tank_id===i.storage_tank_id);return !!t&&t.production_allowed&&i.quantity_liters>0&&i.quantity_liters<=Number(t.approved_liters)})&&notes.trim().length<=1000;
 async function start(){if(lock.current||(!request&&(!valid)))return;const req=request??{id:crypto.randomUUID(),items,notes:notes.trim()||null};R(req);lock.current=true;U(true);E('');try{const r=await db.rpc('start_production_batch_v2',{p_request_id:req.id,p_inputs:req.items,p_notes:req.notes});if(r.error||typeof r.data!=='string')throw Error(r.error?.message??'Sonuç doğrulanamadı.');onChanged()}catch(e){E((e instanceof Error?e.message:'Kayıt başarısız.')+' Aynı işlem numarasıyla yeniden deneyin veya parti listesini kontrol edin.')}finally{U(false);lock.current=false}}

 const sum=items.reduce((n,i)=>n+i.quantity_liters,0);
 function close(){
 if(lock.current)return;
 if(request){if(window.confirm('İşlem sonucu belirsiz. Yeni kayıt açmadan önce açık partileri kontrol edin. Pencere kapatılsın mı?'))onClose();return}
 if((items.length||notes.trim())&&!window.confirm('Girişler kaydedilmeden kapatılsın mı?'))return;
 onClose()
 }
 return <Sheet title="Mayalama başlat" close={close} busy={busy}>
 <div className="yp-body">
 {loading?<p>Tanklar yükleniyor…</p>:!stocked.length?!error&&<p>{stock.length?'Aktif depo tanklarında süt bulunmuyor.':'Aktif depo tankı bulunamadı.'}</p>:<>
 {held.length>0&&<section style={{padding:14,borderRadius:12,background:'#fff6e4',color:'#704516'}}>
 {held.map(t=><div key={t.tank_id}><strong>{t.tank_name} · {fmt(t.total_stock_liters)} L</strong>
 <p>{Number(t.rejected_liters)>0?'Kalite kontrolünde reddedildi. Üretime kapalı.':Number(t.pending_liters)>0?'Kalite onayı bekliyor. Onay verilene kadar mayalamaya kapalı.':'Üretime kapalı. Tank durumunu kontrol edin.'}</p></div>)}
 {held.some(t=>Number(t.pending_liters)>0)&&<p>Önceki günlerin fişleri için “Geçmişten bekleyenler”i açın.</p>}
 {onQuality&&<button className="secondary" disabled={busy||!!request} onClick={()=>{if((items.length||notes.trim())&&!window.confirm('Kaydedilmemiş girişleri bırakıp kalite kontrolüne geçilsin mi?'))return;onQuality()}}>Kalite kontrolüne git</button>}
 </section>}
 {tanks.length>0&&<>
 <p className="muted">Kullanacağınız tanklara litre girin. Diğerlerini boş bırakın.</p>
 <fieldset disabled={busy||!!request}>
 {tanks.map(t=>{
 const id=t.tank_id,raw=values[id]??'',amount=parse(raw),bad=!!raw.trim()&&!(amount>=0&&amount<=Number(t.approved_liters));
 return <div className="yp-tank" key={id}><div className="yp-line"><label htmlFor={id}>{t.tank_name}<small>{fmt(t.approved_liters)} L kullanılabilir</small></label>
 <input id={id} inputMode="decimal" placeholder="Litre" aria-invalid={bad} value={raw} onChange={e=>V({...values,[id]:e.target.value})}/></div>
 <button className="secondary" onClick={()=>V({...values,[id]:amount===Number(t.approved_liters)?'':String(t.approved_liters).replace('.',',')})}>{amount===Number(t.approved_liters)?'Temizle':'Tümünü kullan'}</button>
 {bad&&<p role="alert" className="error">En fazla {fmt(t.approved_liters)} L girin. En çok üç ondalık basamak kullanın.</p>}</div>
 })}
 <details><summary>Not ekle (isteğe bağlı)</summary><textarea aria-label="Mayalama notu" maxLength={1000} value={notes} onChange={e=>N(e.target.value)}/></details>
 </fieldset></>}</>}
 </div>
 <footer>{error&&<p className="error" role="alert">{error}</p>}
 {tanks.length>0&&<><strong>Seçilen süt · {valid?fmt(sum):items.length?'—':'0'} L</strong>
 <button disabled={busy||(!request&&!valid)} onClick={()=>void start()}>{busy?'Kaydediliyor…':request?'Aynı işlemi tekrar dene':'Mayalamayı başlat'}</button></>}</footer>
 </Sheet>
}
export function Sheet({title,close,busy,children}:{title:string;close:()=>void;busy:boolean;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close()},[]);
 return <dialog ref={ref} className="yp-sheet" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <div className="yp-inner"><div className="yp-head"><h2>{title}</h2><button className="secondary" disabled={busy} onClick={close}>Kapat</button></div>{children}</div>
 </dialog>
}
