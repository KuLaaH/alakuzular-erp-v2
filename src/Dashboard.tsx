import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {Farm,Tank,Liters} from './DairyMotion';
import DayPicker from './DayPicker';
import {useEffect,useState,useRef} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Milk,Users,Warehouse,Factory,Truck,ChartNoAxesCombined,RefreshCw,Clock,Sun,Moon} from 'lucide-react';

type Metric={label:string;value:number|null;unit:string;icon:typeof Milk;failed?:boolean};
type Day={date:string;morning:number;evening:number};
type Tank={tank_id:string;tank_name:string;capacity_liters:number;total_stock_liters:number;approved_liters:number;pending_liters:number;rejected_liters:number;production_allowed:boolean};
type Stock={product_id:string;product_name:string;stock_quantity:number;stock_weight_kg:number;minimum_stock:number;low_stock:boolean};
type Finance={status:string;net_earnings:number;previous_balance:number;payments:number;advances:number;closing_balance:number;unpriced_records:number};
type Alert={key:string;title:string;detail:string;module:string;critical:boolean};
type Settings={company_name:string;yield_warning_ratio:number;delivery_warning_percent:number;tank_warning_percent:number};
type Result={alerts:Alert[];settings:Settings|null;tanks:Tank[]|null;stock:Stock[]|null;finance:Finance|null;overdue:number|null;metrics:Metric[];days:Day[]|null;pending:{label:string;count:number|null}[];failed:boolean};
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
 const [milk,producers,tanks,production,runs,corrections,deliveries,pendingPackaging,stock,finance,outputs,settings,weighings]=await Promise.all([
 can('collection.view_all')?safe(()=>rows('milk_collection_items','id,business_date,shift,quantity_liters',q=>q.eq('status','ACTIVE').gte('business_date',start).lte('business_date',date))):null,
 can('producers.view','producers.manage')?safe(()=>count('producers',q=>q.eq('is_active',true))):null,
 can('warehouse.view','quality.view')?safe(async()=>{const {data,error}=await db.rpc('get_tank_quality_balances');if(error)throw error;return (data??[]) as Tank[]}):null,
 can('production.view','reports.view')?safe(()=>rows('production_batches','id,batch_number,total_milk_liters,packaged_yogurt_kg',q=>q.eq('status','COMPLETED').gte('completed_at',boundary(date)).lt('completed_at',boundary(end)))):null,
 can('runs.view_all','runs.manage')?safe(()=>count('collection_runs',q=>q.eq('status','ACTIVE'))):null,
 can('collection.review_correction')?safe(()=>count('collection_correction_requests',q=>q.eq('status','PENDING'))):null,
 can('delivery.create','delivery.approve','warehouse.view')?safe(()=>count('milk_deliveries',q=>q.eq('review_status','PENDING'))):null,
 can('production.view','production.create')?safe(async()=>{const {data,error}=await db.rpc('get_pending_packaging_batches');if(error)throw error;return (data??[]) as {is_overdue:boolean}[]}):null,
 can('stock.view','stock.manage')?safe(async()=>{const {data,error}=await db.rpc('get_product_stock_balances');if(error)throw error;return (data??[]) as Stock[]}):null,
 can('accounts.view','accounts.manage')?safe(async()=>{const {data,error}=await db.rpc('get_accounting_period_check',{p_period_start:date.slice(0,7)+'-01'});if(error||!data)throw error??Error('Muhasebe özeti');return data as Finance}):null,
 can('production.view','reports.view','stock.view','stock.manage')?safe(()=>rows('production_batch_outputs','id,quantity,total_weight_kg',q=>q.eq('output_date',date))):null,
 safe(async()=>{const {data,error}=await db.from('system_settings').select('company_name,yield_warning_ratio,delivery_warning_percent,tank_warning_percent').eq('id',1).single();if(error||!data)throw error??Error('Ayarlar okunamadı');return data as Settings}),
 can('delivery.create','delivery.approve','warehouse.view')?safe(()=>rows('milk_deliveries','id,delivery_number,difference_percent,difference_liters,total_collected_liters,review_status',q=>q.gte('received_at',boundary(date)).lt('received_at',boundary(end)))):null
 ]);
 const days=milk?Array.from({length:7},(_,i)=>({date:shiftDay(start,i),morning:0,evening:0})):null;
 if(days&&milk)for(const row of milk){const day=days.find(d=>d.date===row.business_date);if(day){if(row.shift==='MORNING')day.morning+=Number(row.quantity_liters);else if(row.shift==='EVENING')day.evening+=Number(row.quantity_liters)}}
 const current=days?.[6];const kg=production?.reduce((s,r)=>s+Number(r.packaged_yogurt_kg??0),0)??null;
 const eligible=production?.filter(r=>Number(r.packaged_yogurt_kg)>0);const input=eligible?.reduce((s,r)=>s+Number(r.total_milk_liters??0),0)??null;
 const metrics:Metric[]=[];
 if(can('collection.view_all'))metrics.push({label:'Toplanan süt',value:current?current.morning+current.evening:null,unit:'L',icon:Milk});
 if(can('producers.view','producers.manage'))metrics.push({label:'Aktif müstahsil',value:producers,unit:'kişi',icon:Users});
 if(can('warehouse.view','quality.view'))metrics.push({label:'Merkez süt stoğu · anlık',value:tanks?.reduce((s,r)=>s+Number(r.total_stock_liters),0)??null,unit:'L',icon:Warehouse});
 if(can('production.view','reports.view'))metrics.push({label:'Tamamlanan yoğurt dolumu',value:kg,unit:'kg',icon:Factory},{label:'Dolum randımanı',value:kg&&input!==null?input/kg:null,unit:'L/kg',icon:ChartNoAxesCombined});
 if(can('production.view','reports.view','stock.view','stock.manage'))metrics.push({label:'Günlük dolum adedi',value:outputs?.reduce((s,r)=>s+Number(r.quantity),0)??null,unit:'adet',icon:Factory});
 if(can('stock.view','stock.manage'))metrics.push({label:'Mamul stoğu · anlık',value:stock?.reduce((s,r)=>s+Number(r.stock_quantity),0)??null,unit:'adet',icon:Warehouse});
 if(can('runs.view_all','runs.manage'))metrics.push({label:'Aktif sefer · anlık',value:runs,unit:'sefer',icon:Truck});
 const pending=[];if(can('collection.review_correction'))pending.push({label:'Süt düzeltme talepleri',count:corrections});if(can('delivery.create','delivery.approve','warehouse.view'))pending.push({label:'Kantar farkı onayları',count:deliveries});if(can('production.view','production.create'))pending.push({label:'Dolum bekleyen partiler',count:pendingPackaging?.length??null});
 const alerts:Alert[]=[];
 if(settings&&tanks)for(const t of tanks){const cap=Number(t.capacity_liters),total=Number(t.total_stock_liters);if(cap>0&&total/cap*100>=Number(settings.tank_warning_percent))alerts.push({key:'tank:'+t.tank_id,title:t.tank_name+' doluluk uyarısı',detail:'%'+fmt(total/cap*100)+' dolu · sınır %'+fmt(Number(settings.tank_warning_percent))+' · anlık',module:'Merkez kantar ve depo',critical:total>=cap});}
 if(settings&&production)for(const r of production){const k=Number(r.packaged_yogurt_kg),l=Number(r.total_milk_liters);if(k>0&&l/k>Number(settings.yield_warning_ratio))alerts.push({key:'yield:'+r.id,title:'Parti '+r.batch_number+' · yüksek süt tüketimi',detail:fmt(l/k)+' L/kg · sınır '+fmt(Number(settings.yield_warning_ratio))+' L/kg · seçili gün',module:'Yoğurt üretimi',critical:false});}
 if(settings&&weighings)for(const r of weighings){const raw=r.difference_percent;if(raw!=null&&Math.abs(Number(raw))>Number(settings.delivery_warning_percent))alerts.push({key:'scale:'+r.id,title:'Teslim '+r.delivery_number+' · kantar farkı',detail:fmt(Number(r.difference_liters))+' L · %'+fmt(Math.abs(Number(raw)))+' · sınır %'+fmt(Number(settings.delivery_warning_percent))+' · seçili gün',module:'Merkez kantar ve depo',critical:false});else if(Number(r.total_collected_liters)===0&&Number(r.difference_liters)!==0)alerts.push({key:'scale:'+r.id,title:'Teslim '+r.delivery_number+' · kantar farkı',detail:'Toplanan süt sıfır, fark '+fmt(Number(r.difference_liters))+' L; oran hesaplanamaz.',module:'Merkez kantar ve depo',critical:false});}
 const overdue=pendingPackaging?.filter(r=>r.is_overdue).length??null;
 if(overdue!==null&&overdue>0)alerts.push({key:'overdue',title:'Geciken dolum',detail:fmt(overdue)+' parti · anlık',module:'Yoğurt üretimi',critical:true});
 if(stock)for(const p of stock)if(p.low_stock)alerts.push({key:'stock:'+p.product_id,title:p.product_name+' · düşük stok',detail:fmt(Number(p.stock_quantity))+' adet · minimum '+fmt(Number(p.minimum_stock))+' · anlık',module:'Mamul stokları',critical:false});
 if(finance&&Number(finance.unpriced_records)>0)alerts.push({key:'unpriced',title:'Fiyatlandırılmamış süt',detail:fmt(Number(finance.unpriced_records))+' kayıt · '+date.slice(0,7),module:'Muhasebe',critical:true});
 if(live){S({metrics,days,pending,failed,tanks,stock,finance,overdue,alerts:alerts.sort((a,b)=>Number(b.critical)-Number(a.critical)),settings});L(false)}}
 void load();return()=>{live=false}
 },[db,permissions,date,reload]);
 const max=Math.max(1,...(data?.days??[]).map(d=>Math.max(d.morning,d.evening)));
 const current=data?.days?.[6];
 return <div className="erp-overview"><style>{`
.erp-overview .pagehead{margin-bottom:12px;flex-wrap:wrap}
.erp-overview .panel h3{margin:0;font-size:16px}
.erp-overview .panel .pagehead button{padding:7px 12px}
.erp-metrics,.erp-sections{display:grid;gap:14px;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:14px}
.erp-sections{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
.erp-sections>.panel{margin-bottom:0!important;min-width:0}
.erp-sections>.panel:last-child:nth-child(odd){grid-column:1/-1}
.erp-metrics .panel{display:grid;grid-template-columns:1fr auto;gap:4px 8px;align-items:center;padding:15px 17px}
.erp-metrics .panel svg{grid-area:1/2;padding:7px;width:34px;height:34px;border-radius:10px;background:#e6f5f0}
.erp-metrics .panel p{grid-area:1/1;margin:0;font-weight:600;font-size:13px}
.erp-metrics .panel>div{grid-column:1/-1;overflow-wrap:anywhere}
.erp-metrics .panel:first-child{background:#123550;color:white;border-color:#123550}
.erp-metrics .panel:first-child p{color:#e0effa}
.erp-metrics small{font-size:13px}
.erp-finance>div{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;border-top:1px solid #e4ebef;padding:9px 0}
.erp-finance small{font-size:14px}
.erp-finance>div:last-child{color:#086557;background:#edf8f4;padding:12px;border-radius:9px}
.erp-overview .erp-finance h3{overflow-wrap:anywhere;color:inherit}
.erp-overview progress{display:block;height:10px!important;margin:10px 0}
.erp-overview .erp-sections p{margin:7px 0}
@media(max-width:1200px){.erp-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.erp-sections{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.erp-metrics,.erp-sections{gap:9px}.erp-metrics .panel{padding:11px;display:flex;flex-direction:column;align-items:start;justify-content:space-between}.erp-metrics .panel svg{display:none}.erp-metrics strong{font-size:22px!important}.erp-overview .pagehead h1{margin:0}.erp-overview .erp-sections small{font-size:11px}}
`}</style><div className="ak-banner"><div><h1>İşletme özeti</h1><p>{data?.settings?.company_name??'Alakuzular Gıda'}</p></div><Farm/></div>{can('collection.view_all')&&can('users.manage')&&can('producers.view')&&<FleetWatch db={db}/>}<div className="pagehead"><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',width:'100%',maxWidth:480,minWidth:0}}><DayPicker label="İş günü" value={date} onChange={D} today={dayAt(new Date())} max={dayAt(new Date())}/><button className="secondary" onClick={()=>R(x=>x+1)}><RefreshCw size={16}/> Yenile</button></div></div>
 {loading?<section className="panel">Veriler yükleniyor…</section>:data&&<>{data.failed&&<p className="error" role="alert">Bazı veriler alınamadı. — işareti eksik veriyi veya hesaplanamayan değeri gösterir; sıfır değildir.</p>}{(data.alerts.length>0||!data.settings||data.failed)&&<section className="panel" style={{marginBottom:16}}><h3>İşletme uyarıları · {data.alerts.length}</h3><p className="muted">Yetkinize açık veriler · seçili iş günü ve anlık stoklar. Güncel ayar eşikleri kullanılır.</p>{!data.settings&&<p className="error">Uyarı eşikleri okunamadı; eşik bazlı kontroller tamamlanamadı.</p>}{!data.alerts.length&&<p>{data.failed?'Kontroller eksik; uyarı yok sonucu doğrulanamadı.':'Kontrol edilen verilerde uyarı bulunmadı.'}</p>}{data.alerts.map(a=><div key={a.key} style={{borderBottom:'1px solid #e4eaf0',padding:'12px 0'}}><strong className={a.critical?'error':''}>{a.title}</strong><p>{a.detail}</p><button className="secondary" onClick={()=>open(a.module)}>İlgili ekranı aç</button></div>)}</section>}<div className="erp-metrics">{data.metrics.map(m=><section className="panel" key={m.label}><m.icon size={24} color="#176b68"/><p className="muted">{m.label}</p><div><strong style={{fontSize:28}}>{m.unit==='L'?<Liters value={m.value} text={fmt(m.value)}/>:fmt(m.value)}</strong> <small>{m.unit}</small></div></section>)}</div>
 <div className="erp-sections">{data.days&&<section className="panel" style={{marginBottom:20}}><h3>Süt toplama · Son 7 iş günü</h3><div style={{display:'flex',gap:12,flexWrap:'wrap'}}><b>Seçili gün</b><span><Sun size={16}/> Sabah: <b>{fmt(current?.morning??null)} L</b></span><span><Moon size={16}/> Akşam: <b>{fmt(current?.evening??null)} L</b></span></div><div style={{display:'flex',gap:3,height:155,alignItems:'stretch',marginTop:20}}>{data.days.map(d=><div key={d.date} style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',justifyContent:'flex-end',textAlign:'center'}}><div style={{display:'flex',alignItems:'flex-end',justifyContent:'center',gap:3,height:120}}>{[d.morning,d.evening].map((v,i)=><div key={i} title={(i?'Akşam: ':'Sabah: ')+fmt(v)+' L'} style={{height:(v/max*100)+'%',width:'35%',background:i?'#647b9b':'#17847e',borderRadius:'4px 4px 0 0'}}/>)}</div><small style={{marginTop:8}}>{shortDate(d.date)}</small></div>)}</div><p className="muted">Sabah: yeşil · Akşam: mavi · Türkiye iş günü 05:00–ertesi gün 04:59</p></section>}
 {data.pending.length>0&&<section className="panel" style={{marginBottom:20}}><h3>İşlem bekleyen kayıtlar · anlık</h3>{data.overdue!==null&&data.overdue>0&&<p className="error">{fmt(data.overdue)} parti dolumda gecikmiş.</p>}{data.pending.map(p=><div key={p.label} style={{display:'flex',alignItems:'center',gap:10,padding:'12px 0',borderBottom:'1px solid #e4eaf0'}}><Clock size={18} color="#a77919"/><span style={{flex:1}}>{p.label}</span><b>{fmt(p.count)}</b></div>)}</section>}
 {data.tanks&&<section className="panel" style={{marginBottom:20}}><div className="pagehead"><h3>Merkez süt tankları · anlık</h3><button className="secondary" onClick={()=>open('Merkez kantar ve depo')}>Depoyu aç</button></div>{!data.tanks.length&&<p>Tank kaydı yok.</p>}{data.tanks.map(t=>{const cap=Number(t.capacity_liters),total=Number(t.total_stock_liters),pct=cap>0?total/cap*100:null;return <div key={t.tank_id} style={{padding:'14px 0',borderBottom:'1px solid #e4eaf0'}}>{pct!==null&&<Tank percent={pct}/>}<div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><strong>{t.tank_name}</strong><b>{fmt(total)} / {fmt(cap)} L</b></div><progress aria-label={t.tank_name+' doluluk'} value={Math.max(0,Math.min(total,cap))} max={cap>0?cap:1} style={{width:'100%',height:16,accentColor:'#176b68'}}/><p>{pct===null?'Kapasite tanımsız':'Doluluk %'+fmt(pct)} · {t.production_allowed?'Üretime uygun':'Üretime kapalı'}</p><small>Onaylı {fmt(Number(t.approved_liters))} L · Bekleyen {fmt(Number(t.pending_liters))} L · Red {fmt(Number(t.rejected_liters))} L</small>{pct!==null&&pct>100&&<p className="error">Kapasite aşılmış.</p>}</div>})}</section>}
 {data.stock&&<section className="panel" style={{marginBottom:20}}><div className="pagehead"><h3>Mamul stokları · anlık</h3><button className="secondary" onClick={()=>open('Mamul stokları')}>Stokları aç</button></div>{!data.stock.length&&<p>Ürün kaydı yok.</p>}{data.stock.map(p=><div key={p.product_id} style={{display:'flex',justifyContent:'space-between',gap:12,padding:'12px 0',borderBottom:'1px solid #e4eaf0'}}><div><b>{p.product_name}</b>{p.low_stock&&<p className="error">Minimum stok altında</p>}</div><div style={{textAlign:'right'}}><b>{fmt(Number(p.stock_quantity))} adet</b><br/><small>{fmt(Number(p.stock_weight_kg))} kg</small></div></div>)}</section>}
 {data.finance&&<section className="panel" style={{marginBottom:20}}><div className="pagehead"><h3>Muhasebe · {new Date(date+'T12:00:00Z').toLocaleDateString('tr-TR',{month:'long',year:'numeric',timeZone:'UTC'})}</h3><button className="secondary" onClick={()=>open('Muhasebe')}>Muhasebeyi aç</button></div><p className="muted">Seçilen tarihin ait olduğu ayın tamamı · {data.finance.status==='CLOSED'?'Kapalı dönem':'Açık dönem'}</p><div className="erp-finance">{[['Önceki dönem devri',data.finance.previous_balance],['Süt hakedişi',data.finance.net_earnings],['Ödemeler',data.finance.payments],['Avanslar',data.finance.advances],['Net kapanış bakiyesi',data.finance.closing_balance]].map(([label,v])=><div key={String(label)}><small>{label}</small><h3>{Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY'})}</h3></div>)}</div>{Number(data.finance.unpriced_records)>0&&<p className="error">{data.finance.unpriced_records} fiyatlandırılmamış süt kaydı var; finansal toplam eksik olabilir.</p>}</section>}
 </div><details><summary style={{cursor:"pointer"}}>Hesaplama bilgileri</summary><p className="muted">Randıman yalnızca seçili iş gününde tamamlanan partilerin kaynak sütü / nominal dolum kg toplamından hesaplanır. Stoklar ve bekleyen işlemler anlıktır. Finansal özet seçilen iş gününün ayına aittir; anlık stoklar geçmiş tarihe dönmez.</p></details></>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:20}}>{can('producers.view','producers.manage')&&<button onClick={()=>open('Müstahsiller')}>Müstahsiller</button>}{can('production.view','reports.view')&&<button className="secondary" onClick={()=>open('Yoğurt üretimi')}>Üretim kayıtları</button>}{can('reports.view')&&<button className="secondary" onClick={()=>open('Raporlama merkezi')}>Raporlama merkezi</button>}</div></div>
}

type Stop={name:string;by:string;pid:string;at:string;litres:number;lat:number|null;lng:number|null}
type Trip={id:string;day:string;shift:string;driver:string;state:string;route:string|null;remaining:string[];items:Stop[]}
type Car={plate:string;assigned:string;capacity:number|null;runs:Trip[]}
type Snapshot={day:string;at:string;cars:Car[]}
const palette=['#007b69','#4264bf','#ad5b10','#874baf','#ba4166']
const clock=(s:string)=>new Date(s).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'})
const sumMilk=(items:Stop[])=>items.reduce((s,i)=>s+Number(i.litres),0)
function sample():Snapshot{
 const day='2026-12-24'
 const cars=['Ahmet Yılmaz','Mehmet Kaya','Ali Demir','Hasan Çelik','Mustafa Aydın'].map((assigned,i)=>{
 const route=['Ladik','Kadınhanı','Sarayönü','Altınekin','Çeşmelisebil'][i]
 const items=Array.from({length:[6,5,4,7,0][i]},(_,j)=>({name:['Selim','Ömer','Fatma','Emine','Osman','Ayşe','İsmail'][j]+' '+['Koç','Acar','Öz','Ak','Yıldız'][i],by:assigned,pid:i+'-'+j,at:day+'T'+(11-i%2)+':'+String(54-j*8-i).padStart(2,'0')+':00+03:00',litres:160+((i*71+j*57)%295),lat:[38.19,38.24,38.26,38.31,38.45][i],lng:[32.37,32.21,32.4,32.87,32.53][i]}))
 return {assigned,plate:'42 AK '+(101+i),capacity:2500,runs:i===4?[]:[{id:String(i),day,shift:'MORNING',driver:assigned,route,state:['ACTIVE','ACTIVE','COMPLETED','DELIVERED'][i],remaining:i<2?['Zeynep Arı','Yusuf Can']:[],items}]}
 })
 return {day,at:day+'T11:56:00+03:00',cars}
}
function carData(car:Car,day:string,i:number){
 const latest=car.runs[0],open=car.runs.filter(r=>r.state!=='DELIVERED')
 const onboard=sumMilk(open.flatMap(r=>r.items))
 const items=car.runs.flatMap(r=>r.items).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
 const daily=car.runs.filter(r=>r.day===day).flatMap(r=>r.items)
 const last=items[0],color=palette[i%palette.length]
 const status=!latest?'Başlamadı':latest.state==='DELIVERED'?'Teslim edildi':latest.state==='COMPLETED'?'Kantar bekliyor':onboard?'Topluyor':'Hazır'
 return {...car,latest,onboard,daily,last,color,status,num:i+1}
}
type FleetCar=ReturnType<typeof carData>
function FleetMap({cars,choose}:{cars:FleetCar[];choose:(s:string)=>void}){
 const ref=useRef<HTMLDivElement>(null)
 const points=cars.filter(c=>c.last?.lat!=null&&c.last?.lng!=null).map(c=>({num:c.num,color:c.color,plate:c.plate,lat:Number(c.last.lat),lng:Number(c.last.lng),name:c.last.name}))
 const data=JSON.stringify(points)
 useEffect(()=>{
  if(!ref.current||data==='[]')return
  const map=L.map(ref.current,{scrollWheelZoom:false})
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
  const bounds=L.latLngBounds([])
  for(const p of JSON.parse(data) as typeof points){
   const pos=L.latLng(p.lat,p.lng);bounds.extend(pos)
   const tip=document.createElement('span');tip.textContent=p.plate+' · '+p.name
   L.marker(pos,{title:tip.textContent,icon:L.divIcon({className:'ft-pin',iconSize:[30,30],html:'<b style="background:'+p.color+'">'+p.num+'</b>'})}).addTo(map).bindTooltip(tip).on('click',()=>choose(p.plate))
  }
  map.fitBounds(bounds,{padding:[32,32],maxZoom:13})
  return()=>{map.remove()}
 },[data,choose])
 return <div className="ft-map"><strong>Son alım noktaları · {points.length}/{cars.length}</strong><p>Müstahsilin kayıtlı konumu gösterilir. Araç GPS takibi yok.</p>{points.length?<div ref={ref} style={{height:260,borderRadius:16,zIndex:0}}/>:<p>Konumu kayıtlı son alım yok.</p>}</div>
}
function FleetWatch({db}:{db:SupabaseClient}){
 const [shown,toggle]=useState(false),[demo,preview]=useState(false),[raw,save]=useState<Snapshot|null>(null),[failed,fail]=useState(false),[selected,choose]=useState(''),[tick,refresh]=useState(0),[map,showMap]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  if(!shown||demo)return
  let live=true,busy=false
  async function read(){
   if(busy||document.hidden)return
   busy=true
   try{
    const res=await db.rpc('fleet_milk_snapshot')
    if(res.error||!res.data)throw Error()
    if(live){save(res.data);fail(false)}
   }catch{if(live)fail(true)}finally{busy=false}
  }
  void read()
  const timer=setInterval(read,30000)
  document.addEventListener('visibilitychange',read)
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',read)}
 },[shown,demo,tick,db])
 const source=demo?sample():raw
 const cars=source?.cars.map((c,i)=>carData(c,source.day,i))??[]
 const current=cars.find(c=>c.plate===selected)
 useEffect(()=>{if(current&&!dialog.current?.open)dialog.current?.showModal()},[current?.plate])
 const total=cars.reduce((s,c)=>s+c.onboard,0),daily=cars.flatMap(c=>c.daily)
 return <section className="ft"><style>{fleetCSS}</style>
 <button type="button" className="ft-top" aria-expanded={shown} onClick={()=>toggle(!shown)}><Truck size={23}/><span>Canlı süt toplama takibi<small>Araçlar · Toplayıcılar · Son alım noktaları</small></span><b>{shown?'Kapat':'Takibi aç'}</b></button>
 {shown&&<div className="ft-body">
 <div className="ft-line"><strong>{demo?'ÖRNEK VERİ · 5 araç':failed?'Bağlantı hatası · Veriler güncel olmayabilir':raw?'● 30 sn arayla yenilenir':'Veriler yükleniyor…'}</strong>
 <button onClick={()=>{choose('');preview(!demo)}}>{demo?'Gerçek verilere dön':'5 araçlı demo'}</button></div>
 {!demo&&<div className="ft-line"><small>{raw?'Son güncelleme '+clock(raw.at):''}</small><button onClick={()=>refresh(tick+1)}><RefreshCw size={14}/> Yenile</button></div>}
 {source&&<>
 <div className="ft-summary"><div><small>Araçlarda · tahmini</small><strong>{fmt(total)} L</strong><small>{fmt(total/1000)} m³ · {cars.filter(c=>c.onboard>0).length} yüklü araç</small></div>
 <div><small>Toplanan · {shortDate(source.day)}</small><strong>{fmt(sumMilk(daily))} L</strong><small>{new Set(daily.map(d=>d.pid)).size} müstahsil</small></div></div>
 <p>Araç yükü, kantara teslim edilmemiş kayıtların toplamıdır. Çevrimdışı kayıtlar eşitlenince görünür.</p>
 <div className="ft-line"><h3>Araçlar ({cars.length})</h3><button onClick={()=>showMap(!map)}>{map?'Haritayı kapat':'Haritayı göster'}</button></div>
 {map&&<FleetMap cars={cars} choose={choose}/>}
 <div className="ft-grid">{cars.map(c=>{
 const pct=c.capacity?Math.round(c.onboard*100/c.capacity):null
 return <button key={c.plate} className="ft-card" onClick={()=>choose(c.plate)}>
 <span className="ft-line"><b style={{color:c.color}}>{c.num} · {c.plate}</b><small className="ft-tag" style={{color:c.status==='Kantar bekliyor'?'#914900':c.status==='Teslim edildi'?'#315bac':c.onboard?'#006855':'#536575'}}>{c.status}</small></span>
 <strong>{c.latest?.driver||c.assigned||'Atama yok'}</strong>
 <small>{c.latest?.route||'Atanmış rota yok'} · Bugün {new Set(c.daily.map(m=>m.pid)).size} müstahsil</small>
 <span className="ft-line"><b style={{fontSize:22}}>{fmt(c.onboard)} L</b><small>{pct===null?'Kapasite yok':'%'+pct+' dolu'}</small></span>
 <span className="ft-track"><span style={{width:Math.min(100,pct||0)+'%',background:(pct||0)>100?'#ba3030':c.color}}/></span>
 <small>Bugün toplanan {fmt(sumMilk(c.daily))} L</small>
 <span className="ft-last">{c.last?clock(c.last.at)+' · '+c.last.name:'Henüz alım yok'} <b>›</b></span>
 </button>})}</div>
 {current&&<dialog ref={dialog} onClose={()=>choose('')} aria-label="Araç detayları">
 <div className="ft-line"><h3>{demo?'Demo · ':''}{current.plate}</h3><button onClick={()=>dialog.current?.close()}>Kapat</button></div>
 <p>Araçta {fmt(current.onboard)} L · Kapasite {fmt(current.capacity)} L</p>
 {!current.runs.length&&<p>{current.assigned} · Henüz kayıt yok.</p>}
 {current.runs.map(r=><section key={r.id}><strong>{r.driver} · {shortDate(r.day)} {r.shift==='MORNING'?'Sabah':'Akşam'}</strong>
 <p>{r.route||'Atanmış rota yok'} · {r.state==='DELIVERED'?'Teslim edildi':r.state==='COMPLETED'?'Kantar bekliyor':'Açık'} · {fmt(sumMilk(r.items))} L</p>
 {r.items.map(m=><div className="ft-row" key={m.pid+m.at}><small>{clock(m.at)}</small><span>{m.name}{m.by&&m.by!==r.driver&&<small>Kaydeden {m.by}</small>}</span><b>{fmt(Number(m.litres))} L</b></div>)}
 {r.route&&<details><summary>Vardiyada alım yapılmayanlar ({r.remaining.length})</summary>{r.remaining.map((n,i)=><p key={i}>{n}</p>)}</details>}</section>)}</dialog>}
 </>}
 </div>}</section>
}
const fleetCSS=`
.ft{margin:14px 0 20px;border-radius:20px;box-shadow:0 5px 18px #143a3810;background:white;border:1px solid #d8e7e4;overflow:hidden;color:#15354a;font-variant-numeric:tabular-nums}
.ft button{min-height:36px;padding:7px 11px;background:#eff7f6;color:#10665e;border:1px solid #d3e6e2;border-radius:11px;display:inline-flex;align-items:center;gap:6px;font-size:13px;width:auto}
.ft button.ft-top{background:linear-gradient(106deg,#102f49,#085e57);color:white;display:flex;width:100%;text-align:left;gap:14px;padding:18px;border:none;border-radius:0;font-size:18px}
.ft-top span{flex:1}.ft .ft-top small{color:#c8ebe6;margin-top:4px}.ft-top b{background:#ffffff20;padding:8px;border-radius:10px;font-size:13px}
.ft small,.ft p{display:block;color:#526c77;font-size:13px;font-weight:400;line-height:1.45}.ft p{margin:8px 0 14px}
.ft-body{padding:16px}.ft-line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:4px 0;width:100%}.ft-line h3{margin:0}.ft-line>strong{color:#096d61;font-size:14px}
.ft-summary{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.ft-summary div{background:#edf7f5;padding:14px;border-radius:14px}.ft-summary div+div{background:#eff4fa}.ft-summary strong{display:block;font-size:clamp(20px,3vw,31px);margin:5px 0}
.ft-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,275px),1fr));gap:12px;margin-top:12px}
.ft button.ft-card{display:flex;flex-direction:column;align-items:start;text-align:left;padding:15px;border-radius:16px;background:white;color:#15354a;gap:5px;min-width:0;white-space:normal;overflow-wrap:anywhere;box-shadow:0 3px 9px #143a3809}
.ft button.ft-card:hover{border-color:#158375;background:#f9fefd}.ft-card strong{font-size:19px}.ft-card .ft-tag{background:#f1f6f6;padding:4px 9px;border-radius:20px;font-weight:600}
.ft-track,.ft-track span{display:block;height:8px;border-radius:9px;width:100%;background:#e9eff2}.ft-last{border-top:1px solid #e3ebec;padding-top:10px;margin-top:6px;width:100%;display:flex;justify-content:space-between;align-items:center}.ft-last b{font-size:20px}
.ft dialog{margin:auto;width:min(480px,94vw);max-height:80dvh;border:none;border-radius:20px;padding:18px;color:#15354a}.ft dialog::backdrop{background:#05243d80}.ft dialog section,.ft-map{margin-top:14px;padding:12px;background:#f3f8f8;border-radius:14px}.ft-row{display:grid;grid-template-columns:auto 1fr auto;gap:10px;padding:10px 0;border-top:1px solid #dae5e5}.ft summary{padding:10px 0;color:#096d61;cursor:pointer}
.ft-pin b{display:grid;place-items:center;width:30px;height:30px;border:2px solid white;border-radius:50%;color:white;box-shadow:0 2px 6px #112c4870}
@media(max-width:550px){.ft-body{padding:10px}.ft button.ft-top{padding:13px;gap:8px;font-size:16px}.ft-summary div{padding:9px}.ft small{font-size:12px}.ft-top svg{display:none}.ft-summary{grid-template-columns:repeat(2,minmax(0,1fr));overflow-wrap:anywhere}}
`;