import DayPicker from './DayPicker';
import './production.css';
import ProductionStart,{Sheet} from './ProductionStart';
import {useEffect,useState,useRef} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {RefreshCw,Save,Milk,PackagePlus} from 'lucide-react';
type OpenBatch={id:string;batch_number:number;business_date:string;shift:string;status:string;total_milk_liters:number;expected_output_date:string;expected_output_shift:string};
const shortDate=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('tr-TR',{day:'numeric',month:'short',year:'numeric'});
const label=(name:string)=>name.replace(/ Süzme Yoğurt$/i,'');
type Product={id:string;product_name:string;net_weight_kg:number};
type Batch={batch_id:string;batch_number:number;expected_date:string;expected_shift:string;milk_liters:number;status:string;is_overdue:boolean};
type Output={id:string;product_id:string;quantity:number;output_date:string;output_shift:string;total_weight_kg:number};
const fmt=(n:number)=>Number(n).toLocaleString('tr-TR',{maximumFractionDigits:3});
const day=()=>new Date(Date.now()-2*3600000).toISOString().slice(0,10);
const shift=(s:string)=>s==='MORNING'?'Sabah':'Akşam';
export default function DailyProduction({db,permissions,onQuality}:{onQuality?:()=>void;db:SupabaseClient;permissions:string[]}){
 const can=permissions.includes('production.create');
 const [products,P]=useState<Product[]>([]),[batches,B]=useState<Batch[]>([]),[outputs,O]=useState<Output[]>([]),[date,D]=useState(day),[selected,S]=useState(''),[values,V]=useState<Record<string,string>>({}),[request,R]=useState(''),[loading,L]=useState(true),[busy,U]=useState(false),[error,E]=useState(''),[message,M]=useState(''),[reload,Q]=useState(0),[attempted,A]=useState(false);
 const [mode,setMode]=useState<'start'|'pack'|null>(null),[open,setOpen]=useState<OpenBatch[]>([]),[openError,setOpenError]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let live=true;L(true);void(async()=>{try{const [p,b,o,active]=await Promise.all([db.from('products').select('id,product_name,net_weight_kg').eq('is_active',true).order('display_order'),db.rpc('get_pending_packaging_batches'),db.from('production_batch_outputs').select('id,product_id,quantity,output_date,output_shift,total_weight_kg').eq('output_date',date).order('id').limit(1000),can?db.from('production_batches').select('id,batch_number,business_date,shift,status,total_milk_liters,expected_output_date,expected_output_shift').in('status',['FERMENTING','STRAINING']).order('business_date').order('id').limit(1000):Promise.resolve({data:[],error:null})]);
 if(live){setOpenError(active.error?.message??((active.data??[]).length>=1000?'İlk 1.000 parti gösteriliyor.':''));setOpen(active.data??[])}
 for(const r of [p,b,o])if(r.error)throw Error(r.error.message);if((o.data??[]).length>=1000)throw Error('Günlük kayıt sınırı aşıldı. Eksik toplam gösterilmiyor.');if(live){P(p.data??[]);B(b.data??[]);O(o.data??[])}}catch(e){if(live){setOpen([]);P([]);B([]);O([]);E(e instanceof Error?e.message:'Veriler alınamadı.')}}finally{if(live)L(false)}})();return()=>{live=false}},[db,date,reload,can]);
 const batch=batches.find(b=>b.batch_id===selected);
 const items=products.map(p=>({product_id:p.id,quantity:Number(values[p.id]||0)})).filter(p=>p.quantity>0);
 const valid=!!batch&&products.every(p=>/^\d*$/.test(values[p.id]??'')&&Number(values[p.id]||0)<=1000000)&&items.length>0;
 const kg=products.reduce((n,p)=>n+Number(values[p.id]||0)*Number(p.net_weight_kg),0);
 function choose(id:string){if(busy||attempted)return;S(id);V({});R(crypto.randomUUID());E('');M('')}
 async function save(){if(!can||!valid||!request||lock.current)return;lock.current=true;U(true);E('');A(true);try{const {data,error}=await db.rpc('complete_yogurt_packaging',{p_batch_id:selected,p_request_id:request,p_items:items,p_notes:'Günlük adet girişi'});if(error||typeof data!=='string')throw Error(error?.message??'Kayıt sonucu doğrulanamadı.');setMode(null);M('Üretim kaydedildi. Mamul stokları güncellendi.');S('');V({});R('');A(false);D(day());Q(x=>x+1)}catch(e){E((e instanceof Error?e.message:'Kayıt başarısız.')+' Aynı kayıtla tekrar deneyin; yeni giriş açmadan önce sonucu kontrol edin.')}finally{U(false);lock.current=false}}
 async function finish(b:OpenBatch){if(lock.current||mode||!window.confirm('#'+b.batch_number+' mayalama tamamlandı, süzme başlasın mı?'))return;lock.current=true;U(true);E('');M('');try{const r=await db.rpc('complete_fermentation',{p_batch_id:b.id,p_temperature:null,p_ph:null,p_notes:null});if(r.error||typeof r.data!=='string')throw Error(r.error?.message??'Sonuç doğrulanamadı.');M('Süzme aşamasına geçildi.')}catch(e){E((e instanceof Error?e.message:'İşlem başarısız.')+' Parti durumu yeniden okunuyor.')}finally{Q(x=>x+1);U(false);lock.current=false}}
 const count=outputs.reduce((n,o)=>n+Number(o.quantity),0);
 const weight=outputs.reduce((n,o)=>n+Number(o.total_weight_kg),0);
 const dirty=Object.values(values).some(v=>!!v);
 function closePack(){
 if(lock.current)return;
 if(attempted&&!window.confirm('Kayıt sonucu belirsiz. Yeni girişten önce günlük üretimi kontrol edin. Kapatılsın mı?'))return;
 if(!attempted&&dirty&&!window.confirm('Adetler kaydedilmeden kapatılsın mı?'))return;
 setMode(null);S('');A(false);R('');V({});E('');if(attempted)Q(x=>x+1)
 }
 function pack(id:string){choose(id);setMode('pack')}
 const ready=new Set(batches.map(b=>b.batch_id));
 const cards=[...open].sort((a,b)=>Number(ready.has(b.id))-Number(ready.has(a.id)));
 return <div className="yp">
 <div className="pagehead milk-pagehead"><h1>Yoğurt üretimi</h1><button className="secondary" disabled={busy||loading} onClick={()=>{E('');M('');Q(x=>x+1)}}><RefreshCw size={16}/> Yenile</button></div>
 {error&&!mode&&<p className="error" role="alert">{error}</p>}{message&&<p className="yp-ok" role="status">{message}</p>}
 {can&&<div className="yp-actions">
 <button disabled={busy||loading} onClick={()=>{E('');M('');setMode('start')}}><Milk size={24}/>Mayalama başlat<small>Tank ve litre</small></button>
 <button disabled={busy||loading||!batches.length} onClick={()=>pack(batches.length===1?batches[0].batch_id:'')}><PackagePlus size={24}/>Adet gir<small>{loading?'Kontrol ediliyor…':batches.length?batches.length+' parti hazır':'Hazır parti yok'}</small></button></div>}
 {loading?<p>Yükleniyor…</p>:<>
 {can&&<section className="panel yp-open"><h2>Açık partiler · {cards.length}</h2>
 {openError&&<p role="alert" className="error">{openError}</p>}
 {!cards.length&&!openError&&!error&&<p className="muted">Açık üretim partisi yok.</p>}
 {cards.map(b=><div className="yp-batch" key={b.id}>
 <div><strong>#{b.batch_number} · {fmt(b.total_milk_liters)} L</strong>
 <small>{b.status==='FERMENTING'?'Mayalama':'Süzme'} · {shortDate(b.business_date)} {shift(b.shift)}</small>
 <small>Planlanan dolum · {shortDate(b.expected_output_date)} {shift(b.expected_output_shift)}</small></div>
 <div className="yp-tools">
 {b.status==='FERMENTING'&&<button className="secondary" disabled={busy} onClick={()=>void finish(b)}>Süzmeye geç</button>}
 {ready.has(b.id)&&<button disabled={busy} onClick={()=>pack(b.id)}>Adet gir</button>}</div></div>)}
 </section>}
 <section className="panel yp-summary"><h2>Günlük üretim</h2>
 <DayPicker value={date} onChange={v=>{E('');M('');D(v)}} today={day()} max={day()} disabled={busy}/>
 {products.length>0&&<><div className="yp-sum"><strong>{fmt(count)} adet</strong><strong>{fmt(weight)} kg</strong></div>
 <table><thead><tr><th>Ürün</th><th>Sabah</th><th>Akşam</th><th>Adet</th></tr></thead>
 <tbody>{products.map(p=>{const rows=outputs.filter(o=>o.product_id===p.id),a=rows.filter(o=>o.output_shift==='MORNING').reduce((n,o)=>n+Number(o.quantity),0),b=rows.filter(o=>o.output_shift==='EVENING').reduce((n,o)=>n+Number(o.quantity),0);return <tr key={p.id}><td title={p.product_name}>{label(p.product_name)}</td><td>{fmt(a)}</td><td>{fmt(b)}</td><td><strong>{fmt(a+b)}</strong></td></tr>})}</tbody></table></>}
 </section></>}
 {can&&mode==='start'&&<ProductionStart db={db} onQuality={onQuality} onClose={()=>{setMode(null);Q(x=>x+1)}} onChanged={()=>{setMode(null);M('Mayalama başladı. Kullanılan süt stoktan düşüldü.');Q(x=>x+1)}}/>}
 {can&&mode==='pack'&&<Sheet title="Adet gir" busy={busy} close={closePack}>
 <div className="yp-body">
 {batches.length>1?<label>Dolum partisi<select disabled={busy||attempted} value={selected} onChange={e=>{if(!dirty||window.confirm('Parti değişirse girdiğiniz adetler temizlenecek. Devam edilsin mi?'))choose(e.target.value)}}>
 <option value="">Parti seçin</option>{batches.map(b=><option key={b.batch_id} value={b.batch_id}>#{b.batch_number} · {fmt(b.milk_liters)} L · {shortDate(b.expected_date)} {shift(b.expected_shift)}</option>)}</select></label>:batch&&<strong>Parti #{batch.batch_number} · {fmt(batch.milk_liters)} L</strong>}
 {batch&&<><p className="muted">Dolum şu anki iş günü ve vardiyaya kaydedilir.</p>
 <fieldset disabled={busy||attempted}>
 {products.map(p=>{const value=values[p.id]??'',bad=!/^\d*$/.test(value)||Number(value)>1000000;return <div key={p.id}>
 <label className="yp-line"><span>{label(p.product_name)}</span>
 <input aria-label={p.product_name+' adet'} inputMode="numeric" placeholder="0" value={value} aria-invalid={bad} onChange={e=>V({...values,[p.id]:e.target.value})}/></label>
 {bad&&<small role="alert">0 ile 1.000.000 arasında tam sayı girin.</small>}</div>})}
 </fieldset>
 {!products.length&&<p>Aktif ürün yok.</p>}</>}
 </div>
 {batch&&<footer>{error&&<p role="alert" className="error">{error}</p>}
 <strong>{valid?fmt(items.reduce((n,i)=>n+i.quantity,0))+' adet · '+fmt(kg)+' kg':'Adetleri girin'}</strong>
 {valid&&kg>0&&<small>Randıman · {fmt(Number(batch.milk_liters)/kg)} L/kg</small>}
 <button disabled={busy||!valid} onClick={()=>void save()}><Save size={18}/> {busy?'Kaydediliyor…':attempted?'Aynı kaydı tekrar dene':'Üretimi kaydet'}</button></footer>}
 </Sheet>}
 </div>
}
