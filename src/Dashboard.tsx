import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Milk,Users,Warehouse,Factory,Truck,ChartNoAxesCombined,RefreshCw,Clock,Sun,Moon} from 'lucide-react';

type Metric={label:string;value:number|null;unit:string;icon:typeof Milk;failed?:boolean};
type Day={date:string;morning:number;evening:number};
type Result={metrics:Metric[];days:Day[]|null;pending:{label:string;count:number|null}[];failed:boolean};
const fmt=(v:number|null)=>v===null?'—':v.toLocaleString('tr-TR',{maximumFractionDigits:3});
function dayAt(now:Date){return new Date(now.getTime()+3*3600000-5*3600000).toISOString().slice(0,10)}
function shiftDay(date:string,delta:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10)}
function boundary(date:string){return date+'T05:00:00+03:00'}
function shortDate(date:string){return date.slice(8,10)+'.'+date.slice(5,7)}
export default function Dashboard({db,permissions,open}:{db:SupabaseClient;permissions:string[];open:(name:string)=>void}){
 const [date,D]=useState(()=>dayAt(new Date())),[reload,R]=useState(0),[data,S]=useState<Result|null>(null),[loading,L]=useState(true);
 const can=(...p:string[])=>p.some(x=>permissions.includes(x));
 useEffect(()=>{let live=true;S(null);L(true);
 async function rows(table:string,cols:string,filter:(q:any)=>any){const result:any[]=[];for(let offset=0;;offset+=500){const {data,error}=await filter(db.from(table).select(cols)).order('id').range(offset,offset+499);if(error)throw error;result.push(...(data??[]));if(!data||data.length<500)return result}}
 async function count(table:string,filter:(q:any)=>any){const {count,error}=await filter(db.from(table).select('id',{count:'exact',head:true}));if(error||count===null)throw error??new Error('count');return count}
 async function load(){let failed=false;const safe=async<T,>(fn:()=>Promise<T>):Promise<T|null>=>{try{return await fn()}catch{failed=true;return null}};
 const start=shiftDay(date,-6),end=shiftDay(date,1);
 const [milk,producers,tanks,production,runs,corrections,deliveries,pendingPackaging]=await Promise.all([
 can('collection.view_all')?safe(()=>rows('milk_collection_items','id,business_date,shift,quantity_liters',q=>q.eq('status','ACTIVE').gte('business_date',start).lte('business_date',date))):null,
 can('producers.view','producers.manage')?safe(()=>count('producers',q=>q.eq('is_active',true))):null,
 can('warehouse.view','quality.view')?safe(async()=>{const {data,error}=await db.rpc('get_tank_quality_balances');if(error)throw error;return (data??[]) as any[]}):null,
 can('production.view','reports.view')?safe(()=>rows('production_batches','id,total_milk_liters,packaged_yogurt_kg',q=>q.eq('status','COMPLETED').gte('completed_at',boundary(date)).lt('completed_at',boundary(end)))):null,
 can('runs.view_all','runs.manage')?safe(()=>count('collection_runs',q=>q.eq('status','ACTIVE'))):null,
 can('collection.review_correction')?safe(()=>count('collection_correction_requests',q=>q.eq('status','PENDING'))):null,
 can('delivery.create','delivery.approve','warehouse.view')?safe(()=>count('milk_deliveries',q=>q.eq('review_status','PENDING'))):null,
 can('production.view','production.create')?safe(async()=>{const {data,error}=await db.rpc('get_pending_packaging_batches');if(error)throw error;return (data??[]).length}):null
 ]);
 const days=milk?Array.from({length:7},(_,i)=>({date:shiftDay(start,i),morning:0,evening:0})):null;
 if(days&&milk)for(const row of milk){const day=days.find(d=>d.date===row.business_date);if(day){if(row.shift==='MORNING')day.morning+=Number(row.quantity_liters);else if(row.shift==='EVENING')day.evening+=Number(row.quantity_liters)}}
 const current=days?.[6];const kg=production?.reduce((s,r)=>s+Number(r.packaged_yogurt_kg??0),0)??null;
 const input=production?.reduce((s,r)=>s+Number(r.total_milk_liters??0),0)??null;
 const metrics:Metric[]=[];
 if(can('collection.view_all'))metrics.push({label:'Toplanan süt',value:current?current.morning+current.evening:null,unit:'L',icon:Milk});
 if(can('producers.view','producers.manage'))metrics.push({label:'Aktif müstahsil',value:producers,unit:'kişi',icon:Users});
 if(can('warehouse.view','quality.view'))metrics.push({label:'Merkez süt stoğu · anlık',value:tanks?.reduce((s,r)=>s+Number(r.total_stock_liters),0)??null,unit:'L',icon:Warehouse});
 if(can('production.view','reports.view'))metrics.push({label:'Tamamlanan yoğurt dolumu',value:kg,unit:'kg',icon:Factory},{label:'Dolum randımanı',value:kg&&input!==null?input/kg:null,unit:'L/kg',icon:ChartNoAxesCombined});
 if(can('runs.view_all','runs.manage'))metrics.push({label:'Aktif sefer · anlık',value:runs,unit:'sefer',icon:Truck});
 const pending=[];if(can('collection.review_correction'))pending.push({label:'Süt düzeltme talepleri',count:corrections});if(can('delivery.create','delivery.approve','warehouse.view'))pending.push({label:'Kantar farkı onayları',count:deliveries});if(can('production.view','production.create'))pending.push({label:'Dolum bekleyen partiler',count:pendingPackaging});
 if(live){S({metrics,days,pending,failed});L(false)}}
 void load();return()=>{live=false}
 },[db,permissions,date,reload]);
 const max=Math.max(1,...(data?.days??[]).map(d=>Math.max(d.morning,d.evening)));
 const current=data?.days?.[6];
 return <><div className="pagehead"><div><h1>Genel kontrol paneli</h1><p>Alakuzular Gıda · İşletme özeti</p></div><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><label>İş günü<input aria-label="İş günü" type="date" value={date} max={dayAt(new Date())} onChange={e=>{if(e.target.value&&e.target.value<=dayAt(new Date()))D(e.target.value)}}/></label><button className="secondary" onClick={()=>R(x=>x+1)}><RefreshCw size={16}/> Yenile</button></div></div>
 {loading?<section className="panel">Veriler yükleniyor…</section>:data&&<>{data.failed&&<p className="error" role="alert">Bazı veriler alınamadı. — işareti eksik veriyi veya hesaplanamayan değeri gösterir; sıfır değildir.</p>}<div className="cards">{data.metrics.map(m=><section className="panel" key={m.label}><m.icon size={24} color="#176b68"/><p className="muted">{m.label}</p><strong style={{fontSize:28}}>{fmt(m.value)}</strong> <small>{m.unit}</small></section>)}</div>
 {data.days&&<section className="panel" style={{marginBottom:20}}><h3>Son 7 iş günü · Süt toplama</h3><div style={{display:'flex',gap:20,flexWrap:'wrap'}}><span><Sun size={16}/> Sabah: <b>{fmt(current?.morning??null)} L</b></span><span><Moon size={16}/> Akşam: <b>{fmt(current?.evening??null)} L</b></span></div><div style={{display:'flex',gap:8,height:220,alignItems:'stretch',marginTop:20}}>{data.days.map(d=><div key={d.date} style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',justifyContent:'flex-end',textAlign:'center'}}><div style={{display:'flex',alignItems:'flex-end',justifyContent:'center',gap:3,height:175}}>{[d.morning,d.evening].map((v,i)=><div key={i} title={(i?'Akşam: ':'Sabah: ')+fmt(v)+' L'} style={{height:(v/max*100)+'%',width:'35%',background:i?'#647b9b':'#17847e',borderRadius:'4px 4px 0 0'}}/>)}</div><small style={{marginTop:8}}>{shortDate(d.date)}</small></div>)}</div><p className="muted">Sabah: yeşil · Akşam: mavi · Türkiye iş günü 05:00–ertesi gün 04:59</p></section>}
 {data.pending.length>0&&<section className="panel" style={{marginBottom:20}}><h3>İşlem bekleyen kayıtlar · anlık</h3>{data.pending.map(p=><div key={p.label} style={{display:'flex',alignItems:'center',gap:10,padding:'12px 0',borderBottom:'1px solid #e4eaf0'}}><Clock size={18} color="#a77919"/><span style={{flex:1}}>{p.label}</span><b>{fmt(p.count)}</b></div>)}</section>}
 <p className="muted">Randıman yalnızca seçili iş gününde tamamlanan partilerin kaynak sütü / nominal dolum kg toplamından hesaplanır. Stoklar ve bekleyen işlemler anlıktır. İşlem formları geliştirme aşamasındadır.</p></>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:20}}>{can('producers.view','producers.manage')&&<button onClick={()=>open('Müstahsiller')}>Müstahsiller</button>}{can('production.view','reports.view')&&<button className="secondary" onClick={()=>open('Yoğurt üretimi')}>Üretim kayıtları</button>}</div></>
}
