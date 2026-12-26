import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {Farm,Liters} from './DairyMotion';
import {useEffect,useState,useRef,type CSSProperties} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Milk,Users,Warehouse,Factory,Truck,ChartNoAxesCombined,RefreshCw,Sun,Moon,CalendarDays,Activity,TrendingUp,Droplet,MapPin,ChevronRight,Route,UsersRound} from 'lucide-react';

type Metric={label:string;value:number|null;unit:string;icon:typeof Milk;failed?:boolean};
type Day={date:string;morning:number;evening:number};
type Tank={tank_id:string;tank_name:string;capacity_liters:number;total_stock_liters:number;approved_liters:number;pending_liters:number;rejected_liters:number;production_allowed:boolean};
type Stock={product_id:string;product_name:string;stock_quantity:number;stock_weight_kg:number;minimum_stock:number;low_stock:boolean};
type Finance={status:string;net_earnings:number;previous_balance:number;payments:number;advances:number;closing_balance:number;unpriced_records:number};
type Alert={key:string;title:string;detail:string;module:string;critical:boolean};
type Settings={company_name:string;yield_warning_ratio:number;delivery_warning_percent:number;tank_warning_percent:number};
type MilkPeriod={days:Day[];producerCount:number;recordCount:number};
type Result={milk:MilkPeriod|null;alerts:Alert[];settings:Settings|null;tanks:Tank[]|null;stock:Stock[]|null;finance:Finance|null;overdue:number|null;metrics:Metric[];days:Day[]|null;failed:boolean};
const fmt=(v:number|null)=>v===null?'—':v.toLocaleString('tr-TR',{maximumFractionDigits:3});
function dayAt(now:Date){return new Date(now.getTime()+3*3600000-5*3600000).toISOString().slice(0,10)}
function shiftDay(date:string,delta:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10)}
function boundary(date:string){return date+'T05:00:00+03:00'}
function shortDate(date:string){return date.slice(8,10)+'.'+date.slice(5,7)}

const dashboardCSS=`
.dash-new{--ink:#153b45;--teal:#087f72;--blue:#526da9;--line:#d7e7e4;display:flex;flex-direction:column;gap:16px;min-width:0;color:var(--ink)}
.dash-new h1,.dash-new h2,.dash-new h3{letter-spacing:-.025em}
.dash-new h2{font-size:19px;margin:0;line-height:1.25}.dash-new h3{font-size:16px;margin:0}
.dash-new .dash-hero{min-height:144px;margin:0;display:flex;align-items:center;background:linear-gradient(112deg,#072f3e 0%,#075b58 58%,#44a99b);box-shadow:0 11px 22px #174e5120;border:1px solid #1b756a}
.dash-new .dash-hero>div:first-child{position:relative;z-index:1;width:65%;text-shadow:0 1px 4px #063d42}.dash-new .dash-hero .ak-farm{width:min(45%,310px);z-index:0;mask-image:linear-gradient(to right,transparent,#000 20%)}
.dash-new .dash-hero h1{margin:8px 0 5px;font-size:clamp(23px,3vw,34px)}.dash-new .dash-hero p{color:#d7f2e9;font-size:14px}.dash-status{display:inline-flex;align-items:center;gap:6px;color:#d6f5e8;font-size:12px;font-weight:600}.dash-status i{width:7px;height:7px;border-radius:50%;background:#79e8ad;box-shadow:0 0 8px #79e8ad80}
.dash-card{background:linear-gradient(145deg,#fff 60%,#f5faf9);border:1px solid var(--line);border-radius:20px;padding:18px;box-shadow:0 6px 16px #173f4210,inset 0 1px 0 #fff;min-width:0}
.dash-heading,.dash-section-title,.dash-new .pagehead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 12px}.dash-heading h2{display:flex;align-items:center;gap:8px}.dash-heading p{font-size:13px;color:#597077;margin:5px 0 0}.dash-section-title{margin:3px 0 -5px}.dash-section-title span{font-size:12px;color:#526e75}
.dash-presets{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}.dash-presets button{font-size:13px;padding:9px 12px;border-radius:10px}.dash-presets button.selected{background:linear-gradient(150deg,#16968b,#076658);box-shadow:inset 0 1px 1px #ffffff45,0 3px 7px #0b766325;color:#fff}
.dash-dates{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;align-items:end;gap:10px}.dash-dates label{margin:0;min-width:0;font-size:12px;font-weight:700;color:#49666d}.dash-dates input{margin:5px 0 0!important;width:100%;min-width:0;padding:10px;border:1px solid #bed5d2;border-radius:10px;background:#f9fcfc;color:#183c45}.dash-dates>button{min-height:42px}
.dash-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.dash-metric{position:relative;isolation:isolate;overflow:hidden;min-width:0;min-height:122px;padding:15px;border-radius:18px;background:linear-gradient(145deg,#fff 45%,#eef7f5);border:1px solid #cfe2df;box-shadow:0 5px 0 #cadfdb,0 10px 17px #24544c12,inset 0 1px 0 #fff;display:flex;flex-direction:column;gap:5px;justify-content:space-between}
.dash-metric:before{content:"";position:absolute;width:100px;height:100px;right:-45px;bottom:-58px;border-radius:50%;background:#80cbbb17;box-shadow:0 0 0 12px #80cbbb0d;z-index:-1}
.dash-metric p{margin:0;color:#41636d;font-size:13px;font-weight:650;line-height:1.3;padding-right:31px}.dash-metric strong{font-size:clamp(22px,2.4vw,32px);font-variant-numeric:tabular-nums;line-height:1.12;overflow-wrap:anywhere}.dash-metric strong small{font-size:12px;font-weight:500}.dash-icon{position:absolute;top:12px;right:12px;background:linear-gradient(150deg,#e3fff7,#bde7dd);color:#076f62;border-radius:11px;padding:6px;display:grid;place-items:center;box-shadow:0 3px 5px #0a6c5e15,inset 0 1px 0 white}
.period-metrics .dash-metric:first-child{background:linear-gradient(137deg,#14495b,#086f64 90%);color:white;border-color:#166e6c;box-shadow:0 5px 0 #064e4e,0 12px 20px #15554528,inset 0 1px 0 #ffffff35}.period-metrics .dash-metric:first-child p{color:#dbf5f2}.period-metrics .dash-metric:first-child .dash-icon{background:#ffffff27;color:#e9fff6;box-shadow:inset 0 1px 0 #ffffff40}
.dash-chart{margin-top:3px}.dash-legend{display:flex;gap:11px;align-items:center;font-size:12px;color:#4c6875}.dash-legend span{display:flex;align-items:center;gap:5px}.dash-dot{display:inline-block;width:10px;height:10px;border-radius:3px}.dash-dot.am{background:#159b8d}.dash-dot.pm{background:#637cb7}
.dash-split{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:16px 0 15px}.dash-split>div{display:grid;grid-template-columns:auto 1fr;gap:5px;align-items:center;background:#f0f7f5;padding:10px;border-radius:12px;border:1px solid #dfebe7;min-width:0;color:#52716f}.dash-split>div:nth-child(2){background:#f1f4fa;color:#5a6f99}.dash-split span{font-size:12px}.dash-split strong{grid-column:1/-1;color:#224852;font-size:19px;overflow-wrap:anywhere}.dash-split strong small{font-size:12px;font-weight:500}
.dash-chart-layout{display:flex;gap:7px;min-width:0}.dash-axis{display:flex;flex-direction:column;justify-content:space-between;height:200px;padding:0 0 2px;flex:0 0 38px;font-size:10px;text-align:right;color:#607b82;line-height:1}
.dash-chart-scroll{overflow-x:auto;padding:8px 4px 8px 2px;margin-top:-8px;flex:1;min-width:0;scrollbar-width:thin;scrollbar-color:#bdd5d2 transparent}.dash-plot{position:relative;width:100%}.dash-bars{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);height:238px;background:repeating-linear-gradient(to top,transparent 0,transparent calc(25% - 1px),#deebe8 calc(25% - 1px),#deebe8 25%);background-size:100% 200px;background-repeat:no-repeat}
.dash-bar{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:6px;min-width:0;color:#607680;background:none!important;border:0!important;box-shadow:none!important;padding:0 2px!important;border-radius:6px;font-weight:500!important}.dash-bar-track{position:relative;height:200px;width:100%;display:flex;align-items:flex-end;justify-content:center;border-bottom:1px solid #cddedb}.dash-bar.chosen .dash-bar-track{background:linear-gradient(0deg,#d6f1eb70,#f1f8f640);border-radius:8px 8px 0 0}.dash-stack{position:relative;display:flex;flex-direction:column;width:clamp(12px,54%,36px);border-radius:6px 6px 2px 2px;box-shadow:5px 3px 7px #193f5925;transform-origin:bottom;animation:dash-rise .65s cubic-bezier(.2,.8,.25,1) both}
.dash-fill{position:relative;min-height:0;box-shadow:inset -5px 0 0 #123c5924,inset 2px 0 0 #ffffff3b}.dash-fill:first-child{border-radius:6px 6px 0 0}.dash-fill:first-child:before{content:"";position:absolute;inset:-3px 0 auto;height:6px;transform:skewX(-20deg);background:#ffffff35;border-radius:4px;box-shadow:0 -1px 0 #ffffff66}.dash-fill.am{background:linear-gradient(90deg,#53cbb7,#0c9281 48%,#087064)}.dash-fill.pm{background:linear-gradient(90deg,#9fb3e3,#657fb8 55%,#405a95)}
.dash-bar small{font-size:10px;line-height:1.2;white-space:normal;overflow-wrap:anywhere;min-height:30px}.dash-bar.chosen small{font-weight:800;color:#08776a}.dash-bar-value{position:absolute;z-index:2;font-size:10px;font-weight:800;color:#0a665b;padding:3px 4px;border-radius:6px;background:#fff;box-shadow:0 1px 6px #134d4820;max-width:95%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dash-selection{display:flex;align-items:center;gap:12px;justify-content:space-between;flex-wrap:wrap;border:1px solid #dcece8;background:#edf8f5;border-radius:13px;padding:12px;margin-top:8px}.dash-selection>div{display:flex;flex-direction:column;gap:4px}.dash-selection strong{font-size:19px;color:#096e61}.dash-selection small,.dash-selection span{font-size:12px;color:#476b70}.dash-selection span b{display:block;color:#203d49}
.dash-sections{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}.dash-sections .pagehead{gap:8px}.dash-sections .pagehead button{padding:8px 12px;font-size:13px}.dash-sections .dash-card p{margin:7px 0}.dash-sections small{color:#567075}.dash-tank-row{display:flex;align-items:center;gap:21px;padding:16px 0;border-top:1px solid #e2ebe8}.dash-tank-info{flex:1;min-width:0}.dash-tank-info>strong{display:block;font-size:23px;margin-top:7px;overflow-wrap:anywhere}.dash-tank-info>strong small{font-size:13px;font-weight:500}
.dash-progress{height:9px;background:#dfe9e7;border-radius:9px;box-shadow:inset 0 2px 3px #183b4d18;overflow:hidden;margin:11px 0}.dash-progress i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#4dc9b0,#078776);transition:width .65s}
.dash-vessel{position:relative;flex:0 0 80px;width:80px;height:122px;margin:0 4px;filter:drop-shadow(4px 8px 5px #204f5428)}.dash-vessel-body{position:absolute;inset:12px 1px 14px;overflow:hidden;border-radius:18px 18px 20px 20px;border:1px solid #8ca9ac;background:linear-gradient(90deg,#96b4b7,#f2f9f9 25%,#dce9e9 46%,#a2bebd 85%,#7e9c9d);box-shadow:inset 0 0 9px #456a7030}
.dash-vessel-top{position:absolute;top:6px;left:1px;right:1px;height:22px;border:1px solid #9fb8bb;border-radius:50%;background:linear-gradient(#ecf6f6,#adcbca);box-shadow:inset 0 2px 3px white}.dash-vessel-base{position:absolute;bottom:5px;left:9px;right:9px;height:11px;border:3px solid #779697;border-top:0;border-radius:0 0 10px 10px}.dash-liquid{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(90deg,#147e78,#78d7c2 35%,#0e8f80 86%);animation:dash-rise .8s ease both;transform-origin:bottom}.dash-liquid:before{content:"";position:absolute;left:0;right:0;height:10px;top:-5px;border-radius:50%;background:#a6eee0}.dash-vessel-ticks{position:absolute;top:22px;bottom:9px;left:7px;display:flex;flex-direction:column;justify-content:space-between}.dash-vessel-ticks i{width:9px;height:2px;background:#416c7380}.dash-vessel>span{position:absolute;top:52%;left:50%;transform:translate(-50%,-50%);font-size:13px;color:#164242;font-weight:800;background:#ffffffb5;border-radius:7px;padding:4px 6px}
.dash-finance>div{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 0;border-top:1px solid #e2ebe8}.erp-finance>div{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;border-top:1px solid #e4ebef;padding:9px 0}.erp-finance>div:last-child{color:#086557;background:#edf8f4;padding:12px;border-radius:9px}
.dash-info{font-size:12px;color:#526c73}.dash-info summary{cursor:pointer}.dash-links{display:flex;gap:8px;flex-wrap:wrap}.dash-loading{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.dash-loading>div{height:120px;border-radius:16px;background:linear-gradient(110deg,#dfece8 25%,#f4faf8 50%,#dfece8 75%);background-size:220% 100%;animation:dash-shimmer 1.3s infinite}.dash-loading p{grid-column:1/-1;color:#52716e;margin:0;text-align:center}
@keyframes dash-rise{from{transform:scaleY(0)}to{transform:scaleY(1)}}@keyframes dash-shimmer{to{background-position:-220% 0}}
@media(max-width:1100px){.dash-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.dash-sections{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.dash-new{gap:14px}.dash-card{padding:14px;border-radius:16px}.dash-new .dash-hero{min-height:122px;padding:18px 14px}.dash-new .dash-hero .ak-farm{width:44%}.dash-dates{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px}.dash-dates>button{grid-column:1/-1}.dash-dates input{font-size:14px;padding:9px 5px}.dash-presets{gap:5px}.dash-presets button{font-size:12px;padding:8px 9px}.dash-metrics{gap:10px}.dash-metric{min-height:112px;padding:12px}.dash-metric p{font-size:12px;padding-right:25px}.dash-icon{top:9px;right:8px;padding:5px}.dash-icon svg{width:16px;height:16px}.dash-split{gap:5px}.dash-split>div{padding:8px 6px;gap:3px}.dash-split>div svg{width:15px}.dash-split span{font-size:10px}.dash-split strong{font-size:15px}.dash-axis{flex-basis:29px}.dash-tank-row{gap:12px}.dash-vessel{flex-basis:64px;width:64px}.dash-loading{grid-template-columns:repeat(2,minmax(0,1fr))}.dash-legend{gap:8px}}
@media(prefers-reduced-motion:reduce){.dash-stack,.dash-liquid,.dash-loading>div{animation:none!important}.dash-progress i{transition:none!important}}
`;
function dayCount(start:string,end:string){return Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1}
function dateLabel(d:string){return d.split('-').reverse().join('.')}
type Bucket={start:string;end:string;morning:number;evening:number};
function buckets(days:Day[]):Bucket[]{
 const size=days.length>31?Math.ceil(days.length/18):1;
 const out:Bucket[]=[];
 for(let i=0;i<days.length;i+=size){const rows=days.slice(i,i+size);out.push({start:rows[0].date,end:rows[rows.length-1].date,morning:rows.reduce((n,d)=>n+d.morning,0),evening:rows.reduce((n,d)=>n+d.evening,0)})}
 return out
}
function MilkTrend({days}:{days:Day[]}){
 const groups=buckets(days),total=groups.reduce((n,d)=>n+d.morning+d.evening,0),morning=groups.reduce((n,d)=>n+d.morning,0),evening=total-morning;
 const high=Math.max(0,...groups.map(d=>d.morning+d.evening)),power=10**Math.floor(Math.log10(Math.max(high,1))),scale=Math.max(1,Math.ceil(high*1.17/power*2)*power/2);
 const [choice,choose]=useState(-1);
 const peak=groups.reduce((best,d,i)=>d.morning+d.evening>groups[best].morning+groups[best].evening?i:best,0);
 const index=choice>=0&&choice<groups.length?choice:peak,selected=groups[index];
 const period=(d:Bucket)=>d.start===d.end?dateLabel(d.start):dateLabel(d.start)+' – '+dateLabel(d.end);
 return <section className="dash-card dash-chart">
  <div className="dash-heading"><div><h2>Süt toplama grafiği</h2><p>{days.length} iş günü · {groups.length===days.length?'Günlük':'Gruplandırılmış dönem toplamları'}</p></div><div className="dash-legend"><span><i className="dash-dot am"/> Sabah</span><span><i className="dash-dot pm"/> Akşam</span></div></div>
  <div className="dash-split"><div><Sun size={19}/><span>Sabah</span><strong>{fmt(morning)} <small>L</small></strong></div><div><Moon size={19}/><span>Akşam</span><strong>{fmt(evening)} <small>L</small></strong></div><div><Activity size={19}/><span>Günlük ortalama</span><strong>{fmt(total/days.length)} <small>L</small></strong></div></div>
  <div className="dash-chart-layout"><div className="dash-axis" aria-hidden="true">{[1,.75,.5,.25,0].map(f=><span key={f}>{Number((scale*f).toFixed(2)).toLocaleString('tr-TR',{notation:'compact',maximumFractionDigits:1})}</span>)}</div>
  <div className="dash-chart-scroll" tabIndex={0} aria-label="Süt grafiği; diğer tarihleri görmek için yatay kaydırabilirsiniz"><div className="dash-plot" style={{minWidth:Math.max(0,groups.length*42)}}>
  <div className="dash-bars">{groups.map((d,i)=>{const all=d.morning+d.evening;return <button key={d.start} type="button" className={'dash-bar '+(i===index?'chosen':'')} onClick={()=>choose(i)} aria-pressed={i===index} aria-label={period(d)+', sabah '+fmt(d.morning)+' L, akşam '+fmt(d.evening)+' L'}><div className="dash-bar-track"><div className="dash-stack" style={{height:(all/scale*100)+'%',animationDelay:Math.min(i*25,350)+'ms'}}>{d.evening>0&&<div className="dash-fill pm" style={{flex:d.evening}}/>}{d.morning>0&&<div className="dash-fill am" style={{flex:d.morning}}/>}</div>{i===index&&<span className="dash-bar-value" style={{bottom:(all/scale*100)+'%'}}>{fmt(all)}</span>}</div><small>{shortDate(d.start)}{d.start!==d.end?'–'+shortDate(d.end):''}</small></button>})}</div></div></div></div>
  {selected&&<div className="dash-selection"><div><small>{period(selected)}</small><strong>{fmt(selected.morning+selected.evening)} L</strong></div><span>Sabah <b>{fmt(selected.morning)} L</b></span><span>Akşam <b>{fmt(selected.evening)} L</b></span></div>}
  {!total&&<p className="muted">Bu tarih aralığında aktif süt alım kaydı bulunmuyor.</p>}
 </section>
}
function TankGauge({percent}:{percent:number}){const level=Math.min(100,Math.max(0,percent));return <div className="dash-vessel" aria-hidden="true"><div className="dash-vessel-body"><div className="dash-liquid" style={{height:level+'%',visibility:level?'visible':'hidden'}}/><div className="dash-vessel-ticks">{[1,2,3,4].map(i=><i key={i}/>)}</div></div><div className="dash-vessel-top"/><div className="dash-vessel-base"/><span>{Math.round(level)}%</span></div>}
export default function Dashboard({db,permissions,open}:{db:SupabaseClient;permissions:string[];open:(name:string)=>void}){
 const today=dayAt(new Date());
 const [range,setRange]=useState(()=>({start:shiftDay(today,-6),end:today}));
 const [draft,setDraft]=useState(range),[rangeError,setRangeError]=useState('');
 const {start,date}= {start:range.start,date:range.end};
 const [reload,R]=useState(0),[data,S]=useState<Result|null>(null),[loading,L]=useState(true);
 function applyRange(from:string,to:string){
  if(!from||!to||from>to||to>today||dayCount(from,to)>366){setRangeError('Geçerli bir başlangıç ve bitiş seçin (en fazla 366 iş günü).');return}
  setRangeError('');setDraft({start:from,end:to});setRange({start:from,end:to});
 }
 const shortcuts=[{label:'Bugün',start:today},{label:'Son 7 gün',start:shiftDay(today,-6)},{label:'Son 30 gün',start:shiftDay(today,-29)},{label:'Bu ay',start:today.slice(0,7)+'-01'}];
 const can=(...p:string[])=>p.some(x=>permissions.includes(x));
 useEffect(()=>{let live=true;S(null);L(true);
 async function rows(table:string,cols:string,filter:(q:any)=>any){const result:any[]=[];for(let offset=0;;offset+=500){const {data,error}=await filter(db.from(table).select(cols)).order('id').range(offset,offset+499);if(error)throw error;result.push(...(data??[]));if(!data||data.length<500)return result}}
 async function count(table:string,filter:(q:any)=>any){const {count,error}=await filter(db.from(table).select('id',{count:'exact',head:true}));if(error||count===null)throw error??new Error('count');return count}
 async function load(){let failed=false;const safe=async<T,>(fn:()=>Promise<T>):Promise<T|null>=>{try{return await fn()}catch{failed=true;return null}};
 const end=shiftDay(date,1);
 const [milk,producers,tanks,production,runs,pendingPackaging,stock,finance,outputs,settings,weighings]=await Promise.all([
 can('collection.view_all')?safe(async()=>{const {data,error}=await db.rpc('get_dashboard_milk_period',{p_start:start,p_end:date});if(error||!data)throw error??Error('Süt özeti');return data as MilkPeriod}):null,
 can('producers.view','producers.manage')?safe(()=>count('producers',q=>q.eq('is_active',true))):null,
 can('warehouse.view','quality.view')?safe(async()=>{const {data,error}=await db.rpc('get_tank_quality_balances');if(error)throw error;return (data??[]) as Tank[]}):null,
 can('production.view','reports.view')?safe(()=>rows('production_batches','id,batch_number,total_milk_liters,packaged_yogurt_kg',q=>q.eq('status','COMPLETED').gte('completed_at',boundary(start)).lt('completed_at',boundary(end)))):null,
 can('runs.view_all','runs.manage')?safe(()=>count('collection_runs',q=>q.eq('status','ACTIVE'))):null,
 can('production.view','production.create')?safe(async()=>{const {data,error}=await db.rpc('get_pending_packaging_batches');if(error)throw error;return (data??[]) as {is_overdue:boolean}[]}):null,
 can('stock.view','stock.manage')?safe(async()=>{const {data,error}=await db.rpc('get_product_stock_balances');if(error)throw error;return (data??[]) as Stock[]}):null,
 can('accounts.view','accounts.manage')?safe(async()=>{const {data,error}=await db.rpc('get_accounting_period_check',{p_period_start:date.slice(0,7)+'-01'});if(error||!data)throw error??Error('Muhasebe özeti');return data as Finance}):null,
 can('production.view','reports.view','stock.view','stock.manage')?safe(()=>rows('production_batch_outputs','id,quantity,total_weight_kg',q=>q.gte('output_date',start).lte('output_date',date))):null,
 safe(async()=>{const {data,error}=await db.from('system_settings').select('company_name,yield_warning_ratio,delivery_warning_percent,tank_warning_percent').eq('id',1).single();if(error||!data)throw error??Error('Ayarlar okunamadı');return data as Settings}),
 can('delivery.create','delivery.approve','warehouse.view')?safe(()=>rows('milk_deliveries','id,delivery_number,difference_percent,difference_liters,total_collected_liters,review_status',q=>q.gte('received_at',boundary(start)).lt('received_at',boundary(end)))):null
 ]);
 const daily=new Map((milk?.days??[]).map(d=>[d.date,d]));
 const days=milk?Array.from({length:dayCount(start,date)},(_,i)=>{const d=shiftDay(start,i),row=daily.get(d);return {date:d,morning:Number(row?.morning??0),evening:Number(row?.evening??0)}}):null;
 const total=days?.reduce((n,d)=>n+d.morning+d.evening,0)??null;
 const kg=production?.reduce((s,r)=>s+Number(r.packaged_yogurt_kg??0),0)??null;
 const eligible=production?.filter(r=>Number(r.packaged_yogurt_kg)>0);const input=eligible?.reduce((s,r)=>s+Number(r.total_milk_liters??0),0)??null;
 const metrics:Metric[]=[];
 if(can('collection.view_all'))metrics.push({label:'Toplanan süt',value:total,unit:'L',icon:Milk},{label:'Süt veren müstahsil',value:milk?Number(milk.producerCount):null,unit:'kişi',icon:Users},{label:'Süt alım kaydı',value:milk?Number(milk.recordCount):null,unit:'kayıt',icon:Droplet},{label:'Günlük ortalama',value:total==null?null:total/dayCount(start,date),unit:'L',icon:TrendingUp});
 if(can('producers.view','producers.manage'))metrics.push({label:'Aktif müstahsil · anlık',value:producers,unit:'kişi',icon:Users});
 if(can('warehouse.view','quality.view'))metrics.push({label:'Merkez süt stoğu · anlık',value:tanks?.reduce((s,r)=>s+Number(r.total_stock_liters),0)??null,unit:'L',icon:Warehouse});
 if(can('production.view','reports.view'))metrics.push({label:'Tamamlanan yoğurt dolumu',value:kg,unit:'kg',icon:Factory},{label:'Dolum randımanı',value:kg&&input!==null?input/kg:null,unit:'L/kg',icon:ChartNoAxesCombined});
 if(can('production.view','reports.view','stock.view','stock.manage'))metrics.push({label:'Dolum adedi',value:outputs?.reduce((s,r)=>s+Number(r.quantity),0)??null,unit:'adet',icon:Factory});
 if(can('stock.view','stock.manage'))metrics.push({label:'Mamul stoğu · anlık',value:stock?.reduce((s,r)=>s+Number(r.stock_quantity),0)??null,unit:'adet',icon:Warehouse});
 if(can('runs.view_all','runs.manage'))metrics.push({label:'Aktif sefer · anlık',value:runs,unit:'sefer',icon:Truck});
 const alerts:Alert[]=[];
 if(settings&&tanks)for(const t of tanks){const cap=Number(t.capacity_liters),total=Number(t.total_stock_liters);if(cap>0&&total/cap*100>=Number(settings.tank_warning_percent))alerts.push({key:'tank:'+t.tank_id,title:t.tank_name+' doluluk uyarısı',detail:'%'+fmt(total/cap*100)+' dolu · sınır %'+fmt(Number(settings.tank_warning_percent))+' · anlık',module:'Merkez kantar ve depo',critical:total>=cap});}
 if(settings&&production)for(const r of production){const k=Number(r.packaged_yogurt_kg),l=Number(r.total_milk_liters);if(k>0&&l/k>Number(settings.yield_warning_ratio))alerts.push({key:'yield:'+r.id,title:'Parti '+r.batch_number+' · yüksek süt tüketimi',detail:fmt(l/k)+' L/kg · sınır '+fmt(Number(settings.yield_warning_ratio))+' L/kg · seçili dönem',module:'Yoğurt üretimi',critical:false});}
 if(settings&&weighings)for(const r of weighings){const raw=r.difference_percent;if(raw!=null&&Math.abs(Number(raw))>Number(settings.delivery_warning_percent))alerts.push({key:'scale:'+r.id,title:'Teslim '+r.delivery_number+' · kantar farkı',detail:fmt(Number(r.difference_liters))+' L · %'+fmt(Math.abs(Number(raw)))+' · sınır %'+fmt(Number(settings.delivery_warning_percent))+' · seçili dönem',module:'Merkez kantar ve depo',critical:false});else if(Number(r.total_collected_liters)===0&&Number(r.difference_liters)!==0)alerts.push({key:'scale:'+r.id,title:'Teslim '+r.delivery_number+' · kantar farkı',detail:'Toplanan süt sıfır, fark '+fmt(Number(r.difference_liters))+' L; oran hesaplanamaz.',module:'Merkez kantar ve depo',critical:false});}
 const overdue=pendingPackaging?.filter(r=>r.is_overdue).length??null;
 if(overdue!==null&&overdue>0)alerts.push({key:'overdue',title:'Geciken dolum',detail:fmt(overdue)+' parti · anlık',module:'Yoğurt üretimi',critical:true});
 if(stock)for(const p of stock)if(p.low_stock)alerts.push({key:'stock:'+p.product_id,title:p.product_name+' · düşük stok',detail:fmt(Number(p.stock_quantity))+' adet · minimum '+fmt(Number(p.minimum_stock))+' · anlık',module:'Mamul stokları',critical:false});
 if(finance&&Number(finance.unpriced_records)>0)alerts.push({key:'unpriced',title:'Fiyatlandırılmamış süt',detail:fmt(Number(finance.unpriced_records))+' kayıt · '+date.slice(0,7),module:'Muhasebe',critical:true});
 if(live){S({metrics,days,milk,failed,tanks,stock,finance,overdue,alerts:alerts.sort((a,b)=>Number(b.critical)-Number(a.critical)),settings});L(false)}}
 void load();return()=>{live=false}
 },[db,permissions,start,date,reload]);

 const periodLabel=start===date?dateLabel(start):dateLabel(start)+' – '+dateLabel(date);
 const periodMetrics=(data?.metrics??[]).filter(m=>['Toplanan süt','Süt veren müstahsil','Süt alım kaydı','Günlük ortalama'].includes(m.label));
 const productionMetrics=(data?.metrics??[]).filter(m=>!m.label.endsWith('· anlık')&&!periodMetrics.includes(m));
 const liveMetrics=(data?.metrics??[]).filter(m=>m.label.endsWith('· anlık'));
 const cards=(list:Metric[])=>list.map(m=><article className="dash-metric" key={m.label}><div className="dash-icon"><m.icon size={21}/></div><p>{m.label.replace(' · anlık','')}</p><strong><Liters value={m.value} text={fmt(m.value)}/> <small>{m.unit}</small></strong></article>);
 return <div className="erp-overview dash-new"><style>{dashboardCSS}</style>
 <div className="ak-banner dash-hero"><div><span className="dash-status"><i/> İşletme kontrol paneli</span><h1>İşletme özeti</h1><p>{data?.settings?.company_name??'Alakuzular Gıda'}</p></div><Farm/></div>
 <section className="dash-card dash-period"><div className="dash-heading"><div><h2><CalendarDays size={19}/> Tarih aralığı</h2><p>{periodLabel} · {dayCount(start,date)} iş günü</p></div><button className="secondary" onClick={()=>R(x=>x+1)} disabled={loading}><RefreshCw size={17}/> Yenile</button></div>
 <div className="dash-presets">{shortcuts.map(p=><button type="button" key={p.label} className={start===p.start&&date===today?'selected':'secondary'} aria-pressed={start===p.start&&date===today} onClick={()=>applyRange(p.start,today)}>{p.label}</button>)}</div>
 <form className="dash-dates" onSubmit={e=>{e.preventDefault();applyRange(draft.start,draft.end)}}><label>Başlangıç<input type="date" required max={today} value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/></label><label>Bitiş<input type="date" required max={today} min={draft.start||undefined} value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/></label><button type="submit">Uygula</button></form>{rangeError&&<p className="error" role="alert">{rangeError}</p>}</section>
 {loading?<div className="dash-loading" role="status"><div/><div/><div/><div/><p>Veriler hazırlanıyor…</p></div>:data&&<>
 {data.failed&&<p className="error" role="alert">Bazı veriler alınamadı. — işareti eksik veya hesaplanamayan değeri gösterir; sıfır değildir.</p>}
 {!!periodMetrics.length&&<><div className="dash-section-title"><h2>Seçilen dönem</h2><span>{dayCount(start,date)} gün</span></div><div className="dash-metrics period-metrics">{cards(periodMetrics)}</div></>}
 {data.days&&<MilkTrend key={start+date} days={data.days}/>}
 {(data.alerts.length>0||!data.settings||data.failed)&&<section className="dash-card dash-alerts"><h3>İşletme uyarıları · {data.alerts.length}</h3><p className="muted">Yetkinize açık veriler · seçilen dönem ve anlık stoklar. Güncel ayar eşikleri kullanılır.</p>{!data.settings&&<p className="error">Uyarı eşikleri okunamadı; eşik bazlı kontroller tamamlanamadı.</p>}{!data.alerts.length&&<p>{data.failed?'Kontroller eksik; uyarı yok sonucu doğrulanamadı.':'Kontrol edilen verilerde uyarı bulunmadı.'}</p>}{data.alerts.map(a=><div key={a.key} style={{borderBottom:'1px solid #e4eaf0',padding:'12px 0'}}><strong className={a.critical?'error':''}>{a.title}</strong><p>{a.detail}</p><button className="secondary" onClick={()=>open(a.module)}>İlgili ekranı aç</button></div>)}</section>}
 {!!liveMetrics.length&&<><div className="dash-section-title"><h2>Anlık işletme durumu</h2><span>Son okunan değerler</span></div><div className="dash-metrics live-metrics">{cards(liveMetrics)}</div></>}
 {!!productionMetrics.length&&<><div className="dash-section-title"><h2>Üretim · seçilen dönem</h2></div><div className="dash-metrics">{cards(productionMetrics)}</div></>}
 <div className="dash-sections">
 {data.tanks&&<section className="dash-card"><div className="pagehead"><h3>Merkez süt tankları · anlık</h3><button className="secondary" onClick={()=>open('Merkez kantar ve depo')}>Depoyu aç</button></div>{!data.tanks.length&&<p>Tank kaydı yok.</p>}{data.tanks.map(t=>{const cap=Number(t.capacity_liters),total=Number(t.total_stock_liters),pct=cap>0?total/cap*100:null;return <div className="dash-tank-row" key={t.tank_id}>{pct!=null&&<TankGauge percent={pct}/>}<div className="dash-tank-info"><h3>{t.tank_name}</h3><strong>{fmt(total)} <small>/ {fmt(cap)} L</small></strong><div className="dash-progress" role="progressbar" aria-label={t.tank_name+' doluluk'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,pct??0))}><i style={{width:Math.max(0,Math.min(100,pct??0))+'%'}}/></div><p>{pct===null?'Kapasite tanımsız':'Doluluk %'+fmt(pct)} · {t.production_allowed?'Üretime uygun':'Üretime kapalı'}</p><small>Onaylı {fmt(Number(t.approved_liters))} L · Bekleyen {fmt(Number(t.pending_liters))} L · Red {fmt(Number(t.rejected_liters))} L</small>{pct!==null&&pct>100&&<p className="error">Kapasite aşılmış.</p>}</div></div>})}</section>}
  {data.stock&&<section className="dash-card"><div className="pagehead"><h3>Mamul stokları · anlık</h3><button className="secondary" onClick={()=>open('Mamul stokları')}>Stokları aç</button></div>{!data.stock.length&&<p>Ürün kaydı yok.</p>}{data.stock.map(p=><div key={p.product_id} style={{display:'flex',justifyContent:'space-between',gap:12,padding:'12px 0',borderBottom:'1px solid #e4eaf0'}}><div><b>{p.product_name}</b>{p.low_stock&&<p className="error">Minimum stok altında</p>}</div><div style={{textAlign:'right'}}><b>{fmt(Number(p.stock_quantity))} adet</b><br/><small>{fmt(Number(p.stock_weight_kg))} kg</small></div></div>)}</section>}

  {data.finance&&<section className="dash-card"><div className="pagehead"><h3>Muhasebe · {new Date(date+'T12:00:00Z').toLocaleDateString('tr-TR',{month:'long',year:'numeric',timeZone:'UTC'})}</h3><button className="secondary" onClick={()=>open('Muhasebe')}>Muhasebeyi aç</button></div><p className="muted">Bitiş tarihinin ait olduğu ayın tamamı (tarih aralığından bağımsız) · {data.finance.status==='CLOSED'?'Kapalı dönem':'Açık dönem'}</p><div className="erp-finance">{[['Önceki dönem devri',data.finance.previous_balance],['Süt hakedişi',data.finance.net_earnings],['Ödemeler',data.finance.payments],['Avanslar',data.finance.advances],['Net kapanış bakiyesi',data.finance.closing_balance]].map(([label,v])=><div key={String(label)}><small>{label}</small><h3>{Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY'})}</h3></div>)}</div>{Number(data.finance.unpriced_records)>0&&<p className="error">{data.finance.unpriced_records} fiyatlandırılmamış süt kaydı var; finansal toplam eksik olabilir.</p>}</section>}

 </div><details className="dash-info"><summary>Hesaplama bilgileri</summary><p>İş günü 05:00–ertesi gün 04:59. Tarih aralığının iki ucu da dahildir. Günlük ortalama, süt alınmayan günler dahil seçili gün sayısına bölünür. Randıman, seçili dönemde tamamlanan partilerin sütü / nominal dolum kg toplamıdır. Stoklar ve aktif seferler anlıktır. Muhasebe özeti bitiş tarihinin ait olduğu ayı gösterir.</p></details></>}
 <div className="dash-links">{can('producers.view','producers.manage')&&<button onClick={()=>open('Müstahsiller')}>Müstahsiller</button>}{can('production.view','reports.view')&&<button className="secondary" onClick={()=>open('Yoğurt üretimi')}>Üretim kayıtları</button>}{can('reports.view')&&<button className="secondary" onClick={()=>open('Raporlama merkezi')}>Raporlama merkezi</button>}</div></div>
}

type Stop={name:string;by:string;pid:string;at:string;litres:number;lat:number|null;lng:number|null}
type Trip={id:string;day:string;shift:string;driver:string;state:string;route:string|null;remaining:string[];items:Stop[]}
type Car={plate:string;assigned:string;capacity:number|null;runs:Trip[]}
type Snapshot={day:string;at:string;cars:Car[]}
const palette=['#087f72','#3561b8','#a45b0b','#8250aa','#b23e64','#287c9e','#536a31','#9d493b']
const clock=(s:string)=>new Date(s).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'})
const sumMilk=(items:Stop[])=>items.reduce((s,i)=>s+Number(i.litres),0)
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
function FleetTanker({pct,over}:{pct:number|null;over:boolean}){
 const fill=Math.max(0,Math.min(100,pct??0))
 return <span className={'ft-tanker'+(over?' ft-over':'')} aria-hidden="true">
 <span className="ft-truck-shadow"/>
 <span className="ft-truck-tank"><span className="ft-tank-liquid" style={{height:fill+'%',visibility:fill>0?'visible':'hidden'}}/><span className="ft-tank-band"/><span className="ft-tank-band second"/><span className="ft-tank-shine"/></span>
 <span className="ft-truck-cab"><span className="ft-truck-glass"/><span className="ft-truck-light"/></span>
 <span className="ft-truck-chassis"/><span className="ft-truck-wheel first"/><span className="ft-truck-wheel second"/><span className="ft-truck-wheel third"/>
 </span>
}
export function FleetWatch({db}:{db:SupabaseClient}){
 const [raw,save]=useState<Snapshot|null>(null),[failed,fail]=useState(false),[selected,choose]=useState(''),[tick,refresh]=useState(0),[map,showMap]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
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
 },[tick,db])
 const source=raw
 const cars=source?.cars.map((c,i)=>carData(c,source.day,i))??[]
 const current=cars.find(c=>c.plate===selected)
 useEffect(()=>{if(current&&!dialog.current?.open)dialog.current?.showModal()},[current?.plate])
 const total=cars.reduce((s,c)=>s+c.onboard,0),daily=cars.flatMap(c=>c.daily)
 return <section className="ft"><style>{fleetCSS}</style>
 <div className="ft-top"><div><span className="ft-eyebrow"><Truck size={16}/> Saha operasyonu</span><h2>Canlı süt takibi</h2><p>Araçlar ve süt toplama durumu</p></div><div className="ft-hero-truck"><FleetTanker pct={null} over={false}/></div></div>
 <div className="ft-body">
 <div className="ft-sync"><div><span className={'ft-indicator '+(failed?'ft-warning':'')}><i/>{failed?'Bağlantı hatası':raw?'Canlı veri · 30 sn':'Veriler yükleniyor…'}</span><small>{raw?(failed?'Son kayıt ':'Son güncelleme ')+clock(raw.at):''}</small></div><button onClick={()=>refresh(x=>x+1)}><RefreshCw size={15}/> Yenile</button></div>
 {failed&&<p role="alert" className="ft-fault">{raw?'Veriler güncel olmayabilir. Son başarılı kayıt gösteriliyor.':'Veriler alınamadı. Yenile düğmesiyle tekrar deneyin.'}</p>}
 {source&&<>
 <div className="ft-summary"><div><span className="ft-summary-icon"><Truck size={20}/></span><small>Araçlarda · tahmini</small><strong><Liters value={total} text={fmt(total)}/> <em>L</em></strong><small>{fmt(total/1000)} m³ · {cars.filter(c=>c.onboard>0).length} yüklü araç</small></div>
 <div><span className="ft-summary-icon"><Droplet size={20}/></span><small>Toplanan · {shortDate(source.day)}</small><strong><Liters value={sumMilk(daily)} text={fmt(sumMilk(daily))}/> <em>L</em></strong><small>{new Set(daily.map(d=>d.pid)).size} müstahsil</small></div></div>
 <p className="ft-explain">Araç yükü kantara teslim edilmemiş sütü gösterir. Çevrimdışı kayıtlar eşitlenince görünür.</p>
 <div className="ft-line ft-list-title"><h3>Araçlar ({cars.length})</h3><button onClick={()=>showMap(!map)} aria-expanded={map}><MapPin size={16}/>{map?'Haritayı kapat':'Haritayı göster'}</button></div>
 {map&&<FleetMap cars={cars} choose={choose}/>}
 {!cars.length&&<p>Tanımlı aktif araç bulunmuyor.</p>}
 <div className="ft-grid">{cars.map(c=>{
 const pct=c.capacity&&c.capacity>0?c.onboard*100/c.capacity:null
 const over=pct!==null&&pct>100
 const collected=sumMilk(c.daily)
 const people=new Set(c.daily.map(m=>m.pid)).size
 return <button key={c.plate} className="ft-card" style={{'--car':c.color} as CSSProperties} onClick={()=>choose(c.plate)}>
 <span className="ft-card-head"><span className="ft-plate"><span className="ft-plate-nr">{c.num}</span><b>{c.plate}</b></span><small className={'ft-tag '+(c.status==='Kantar bekliyor'?'waiting':c.status==='Teslim edildi'?'delivered':c.onboard?'collecting':'')}><i/>{c.status}</small></span>
 <strong className="ft-driver">{c.latest?.driver||c.assigned||'Atama yok'}</strong>
 <span className="ft-route"><Route size={15}/><small>{c.latest?.route||'Atanmış rota yok'}</small></span>
 <span className="ft-load"><span className="ft-load-text"><small>Araçtaki süt · tahmini</small><b><Liters value={c.onboard} text={fmt(c.onboard)}/> <em>L</em></b><small>{pct===null?'Kapasite tanımsız':fmt(c.capacity)+' L kapasite'}</small></span><FleetTanker pct={pct} over={over}/></span>
 <span className="ft-load-percent"><small>{over?'Kapasite aşıldı':pct===null?'Doluluk hesaplanamıyor':'Tank doluluğu'}</small><b className={over?'ft-danger':''}>{pct===null?'—':'%'+fmt(Math.round(pct))}</b></span>
 <span className="ft-track"><span style={{width:Math.min(100,Math.max(0,pct??0))+'%',background:over?'#bb3232':c.color}}/></span>
 <span className="ft-stats"><span><Droplet size={15}/><small>Bugün toplanan</small><b>{fmt(collected)} L</b></span><span><UsersRound size={15}/><small>Müstahsil</small><b>{people} kişi</b></span></span>
 <span className="ft-last"><span><small>Son alım</small><b>{c.last?clock(c.last.at)+' · '+c.last.name:'Henüz alım yok'}</b></span><ChevronRight size={20}/></span>
 </button>})}</div>
 {current&&<dialog ref={dialog} onClose={()=>choose('')} aria-label="Araç detayları" style={{'--car':current.color} as CSSProperties}>
 <div className="ft-line"><h3 className="ft-plate"><span className="ft-plate-nr">{current.num}</span><b>{current.plate}</b></h3><button onClick={()=>dialog.current?.close()}>Kapat</button></div>
 <div className="ft-detail-load"><div><small>Araçta · tahmini</small><strong>{fmt(current.onboard)} L</strong><small>Kapasite {fmt(current.capacity)} L</small></div><FleetTanker pct={current.capacity&&current.capacity>0?current.onboard/current.capacity*100:null} over={!!current.capacity&&current.onboard>current.capacity}/></div>
 {!current.runs.length&&<p>{current.assigned} · Henüz kayıt yok.</p>}
 {current.runs.map(r=><section key={r.id}><strong>{r.driver} · {shortDate(r.day)} {r.shift==='MORNING'?'Sabah':'Akşam'}</strong>
 <p>{r.route||'Atanmış rota yok'} · {r.state==='DELIVERED'?'Teslim edildi':r.state==='COMPLETED'?'Kantar bekliyor':'Açık'} · {fmt(sumMilk(r.items))} L</p>
 {r.items.map(m=><div className="ft-row" key={m.pid+m.at}><small>{clock(m.at)}</small><span>{m.name}{m.by&&m.by!==r.driver&&<small>Kaydeden {m.by}</small>}</span><b>{fmt(Number(m.litres))} L</b></div>)}
 {r.route&&<details><summary>Vardiyada alım yapılmayanlar ({r.remaining.length})</summary>{r.remaining.map((n,i)=><p key={i}>{n}</p>)}</details>}</section>)}</dialog>}
 </>}
 </div></section>
}
const fleetCSS=`
.ft{--car:#087f72;display:flex;flex-direction:column;gap:13px;margin:10px 0 20px;color:#173c49;font-variant-numeric:tabular-nums;min-width:0}
.ft button{min-height:40px;padding:8px 12px;background:#edf8f5;color:#086b60;border:1px solid #cfe5df;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;width:auto;font-weight:650}
.ft .ft-top{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(118deg,#092e43,#075c57 64%,#2c9c90);border:1px solid #176e69;border-radius:21px;color:#fff;min-height:135px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:18px 20px;box-shadow:0 8px 21px #13494d24,inset 0 1px 0 #ffffff35}
.ft-top:after{content:"";position:absolute;z-index:-1;right:-40px;top:-70px;width:230px;height:230px;border-radius:50%;border:1px solid #ffffff19;box-shadow:0 0 0 28px #ffffff07,0 0 0 55px #ffffff07}
.ft-top h2{margin:7px 0 5px;font-size:clamp(22px,3vw,30px);letter-spacing:-.5px;color:#fff}
.ft-top p{margin:0!important;font-size:13px!important;color:#d6f2ec!important;line-height:1.35}
.ft-eyebrow{display:flex;align-items:center;gap:5px;color:#c8f1e4;font-size:12px;font-weight:700}
.ft-hero-truck{--car:#27a18e;flex:0 0 160px;transform:scale(1.15);transform-origin:right center;margin:0 4px 0 0}
.ft small,.ft p{display:block;color:#54717c;font-size:12px;font-weight:400;line-height:1.4}.ft p{margin:8px 0 12px}
.ft-body{min-width:0}.ft-line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:4px 0;width:100%}.ft-line h3{margin:0;font-size:18px}
.ft-sync{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:12px 14px;border:1px solid #d6e7e2;border-radius:15px;background:#fff;box-shadow:0 3px 8px #183f4010}.ft-sync>div{min-width:0}.ft-sync small{margin-top:3px}
.ft-indicator{display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px;color:#097867}.ft-indicator i,.ft-tag i{width:8px;height:8px;border-radius:50%;background:currentColor;flex-shrink:0}.ft-indicator i{box-shadow:0 0 0 3px #1bad8d25;animation:ft-blink 2.4s ease-in-out infinite}.ft-indicator.ft-warning{color:#a35c16}.ft-warning i{animation:none}.ft-fault{padding:10px 12px;border:1px solid #f4d1a9;background:#fff6e7;border-radius:10px;color:#9a5b19!important}
.ft-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
.ft-summary>div{position:relative;overflow:hidden;min-width:0;min-height:114px;border:1px solid #2d7a78;background:linear-gradient(135deg,#123c55,#086d62);color:white;padding:14px 15px;border-radius:17px;box-shadow:0 5px 0 #074e4c,0 10px 18px #1b595929}
.ft-summary>div+div{background:linear-gradient(145deg,#fff 45%,#e9f4f7);color:#1c4c60;border-color:#cfdee6;box-shadow:0 5px 0 #ccdde3,0 10px 16px #234e6115}
.ft-summary>div:after{content:"";position:absolute;right:-30px;bottom:-45px;width:100px;height:100px;border-radius:50%;background:#8acfcd13;pointer-events:none}
.ft-summary small{color:#d7f2ee!important;padding-right:25px}.ft-summary small:last-child{padding-right:0}.ft-summary>div+div small{color:#4e7180!important}
.ft-summary strong{position:relative;z-index:1;display:block;font-size:clamp(22px,3vw,32px);line-height:1.2;margin:8px 0 4px;overflow-wrap:anywhere}.ft-summary em,.ft-load-text em{font-size:14px;font-weight:600;font-style:normal}
.ft-summary-icon{position:absolute;top:10px;right:10px;display:grid;place-items:center;padding:6px;background:#ffffff24;border-radius:10px;color:#d7f8ed}.ft-summary>div+div .ft-summary-icon{background:#daebef;color:#307b92}
.ft-explain{margin:17px 1px 16px!important;color:#55747b!important;font-size:12px!important}
.ft-list-title{margin-top:17px}.ft-list-title h3{font-size:19px}
.ft-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:15px;margin-top:12px}
.ft button.ft-card{position:relative;isolation:isolate;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;text-align:left;padding:15px;border-radius:18px;background:linear-gradient(155deg,#fff 58%,#f0f8f6);color:#173e4b;gap:7px;min-width:0;width:100%;white-space:normal;overflow-wrap:anywhere;box-shadow:0 4px 0 #d2e3df,0 10px 16px #183e4014,inset 0 1px 0 #fff;border:1px solid #d6e5e2;transition:box-shadow .2s,transform .2s}
.ft-card:before{content:"";position:absolute;top:0;left:15px;right:15px;height:3px;border-radius:0 0 4px 4px;background:var(--car);opacity:.9}
.ft button.ft-card:hover{border-color:var(--car);box-shadow:0 5px 0 #c9ded9,0 13px 19px #183e401e}.ft button.ft-card:active{transform:translateY(2px)}
.ft-card-head{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.ft-plate{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(145deg,#ffffff18,#112c4718),var(--car);color:#fff!important;border:1px solid #112d4027;padding:7px 10px 7px 6px;border-radius:9px;box-shadow:0 3px 0 #173e4930,inset 0 1px 1px #ffffff4a;white-space:nowrap;font-weight:800;letter-spacing:.35px;min-width:0;font-size:15px}
.ft-plate-nr{display:grid;place-items:center;background:#ffffff27;border-radius:5px;padding:3px 5px;min-width:21px;text-align:center;font-size:11px;letter-spacing:0}.ft-plate b{line-height:1.1}
.ft-card .ft-tag{display:inline-flex;align-items:center;gap:5px;color:#5c717a;background:#eef3f4;padding:5px 8px;border:1px solid #e1eaeb;border-radius:30px;font-size:11px;font-weight:700;white-space:nowrap}.ft-tag i{width:6px;height:6px}
.ft-card .ft-tag.waiting{background:#fff1db;color:#8d4b0a;border-color:#f7dfb8}.ft-card .ft-tag.collecting{background:#dff6eb;color:#087b5b;border-color:#c6ead8}.ft-card .ft-tag.delivered{background:#e6efff;color:#335c9c;border-color:#d4e1fa}
.ft-driver{font-size:18px;line-height:1.25;margin:5px 0 0;letter-spacing:-.25px}.ft-route{display:flex;align-items:center;gap:5px;color:var(--car)}.ft-route svg{flex-shrink:0}
.ft-load{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-top:6px;min-width:0;isolation:isolate}.ft-load-text{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}.ft-load-text>b{font-size:clamp(24px,3.5vw,34px);line-height:1.1;overflow-wrap:anywhere;color:#163e50}.ft-load-text>small{font-size:11px}
.ft-tanker{display:block;flex:0 0 140px;width:140px;height:77px;position:relative;margin:0;isolation:isolate}
.ft-truck-shadow{position:absolute;bottom:4px;left:8px;right:1px;height:11px;border-radius:50%;background:#21414e20;filter:blur(2px)}
.ft-truck-tank{position:absolute;top:9px;left:3px;width:95px;height:43px;border:1px solid #8aa7ad;border-radius:22px 17px 15px 22px;overflow:hidden;background:linear-gradient(0deg,#87a9b1,#d3e1e4 28%,#fbffff 60%,#b5cdd2);box-shadow:0 3px 4px #24465130,inset 0 2px 3px #fff}
.ft-tank-liquid{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(0deg,#123f4880,transparent 60%),var(--car);opacity:.83;transition:height .7s cubic-bezier(.2,.75,.25,1)}.ft-over .ft-tank-liquid{background:#ba3030}.ft-tank-liquid:before{content:"";position:absolute;top:-4px;left:0;right:0;height:8px;border-radius:50%;background:#ffffff65}.ft-tank-shine{position:absolute;top:7px;left:12px;right:12px;height:7px;border-radius:50%;background:#ffffff68;filter:blur(1px)}.ft-tank-band{position:absolute;left:24px;top:0;bottom:0;width:4px;background:linear-gradient(90deg,#567e8660,#f5feffb0,#567e8680);box-shadow:1px 0 1px #284f5520}.ft-tank-band.second{left:auto;right:22px}
.ft-truck-cab{position:absolute;right:1px;top:23px;width:38px;height:33px;border-radius:6px 17px 3px 3px;background:linear-gradient(145deg,#ffffff45,transparent 50%,#102f4a30),var(--car);border:1px solid #254b5480;box-shadow:inset 1px 1px 1px #ffffff66}
.ft-truck-glass{position:absolute;top:4px;left:5px;right:3px;height:15px;border-radius:3px 10px 2px 2px;background:linear-gradient(145deg,#eafafa,#a9d7e3 45%,#47768d);border:1px solid #254e66}
.ft-truck-light{position:absolute;bottom:4px;right:0;width:7px;height:5px;border-radius:2px;background:#fcf0bd;box-shadow:0 0 5px #fff0a860}
.ft-truck-chassis{position:absolute;left:7px;right:0;top:52px;height:7px;border-radius:2px;background:linear-gradient(#496677,#192e3e);box-shadow:0 1px 3px #162a3a55}
.ft-truck-wheel{position:absolute;top:51px;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle,#dfebef 0 18%,#91a6b1 20% 34%,#233a46 36% 67%,#112c36 69%);border:1px solid #1e3540;box-shadow:0 1px 1px #0003}.ft-truck-wheel.first{left:18px}.ft-truck-wheel.second{left:48px}.ft-truck-wheel.third{right:13px}
.ft-load-percent{display:flex;align-items:center;justify-content:space-between;gap:6px}.ft-load-percent small{font-size:11px}.ft-load-percent>b{font-size:14px;color:var(--car)}.ft-danger{color:#b42318!important}
.ft-track,.ft-track span{display:block;height:9px;border-radius:9px;width:100%;background:#dfe9e7}.ft-track{overflow:hidden;box-shadow:inset 0 2px 3px #173a4b12}.ft-track span{transition:width .7s cubic-bezier(.2,.75,.25,1);box-shadow:inset 0 1px 0 #ffffff65}
.ft-stats{display:grid;grid-template-columns:1fr 1fr;gap:7px;width:100%;margin-top:6px}.ft-stats>span{min-width:0;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:3px 5px;padding:9px 8px;background:#ffffffbd;border:1px solid #dce9e5;border-radius:10px}.ft-stats svg{color:var(--car)}.ft-stats small{font-size:10px;line-height:1.3}.ft-stats b{grid-column:1/-1;font-size:16px;line-height:1.1}
.ft-last{border-top:1px solid #deebe7;padding-top:10px;margin-top:4px;display:flex;justify-content:space-between;gap:8px;align-items:center;width:100%}.ft-last>span{display:flex;flex-direction:column;gap:3px;min-width:0}.ft-last b{font-size:13px;line-height:1.3}.ft-last svg{color:var(--car);flex-shrink:0}
.ft dialog{margin:auto;width:min(520px,94vw);max-height:86dvh;border:1px solid #d1e5e1;border-radius:20px;padding:17px;color:#15354a;box-shadow:0 14px 44px #112c4d40}.ft dialog::backdrop{background:#05243d80}
.ft-detail-load{display:flex;justify-content:space-between;align-items:center;padding:13px 11px;margin-top:14px;border-radius:12px;background:#eaf6f3;gap:6px}.ft-detail-load strong{display:block;font-size:23px;margin:4px 0}
.ft dialog section,.ft-map{margin-top:14px;padding:13px;background:#f3f8f8;border:1px solid #daebe8;border-radius:14px}.ft-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;padding:10px 0;border-top:1px solid #dae5e5;font-size:13px}.ft summary{padding:10px 0;color:#096d61;cursor:pointer}
.ft-pin b{display:grid;place-items:center;width:30px;height:30px;border:2px solid white;border-radius:50%;color:white;box-shadow:0 2px 6px #112c4870}
@keyframes ft-blink{50%{box-shadow:0 0 0 5px #1bad8d10}}
@media(max-width:550px){.ft .ft-top{padding:15px 14px;min-height:112px}.ft-top h2{font-size:21px}.ft-hero-truck{flex-basis:120px;transform:scale(.9);margin-right:0}.ft-summary{gap:9px}.ft-summary>div{padding:12px;min-height:111px}.ft-summary strong{font-size:24px}.ft-summary-icon{top:8px;right:8px;padding:5px}.ft-summary-icon svg{width:16px;height:16px}.ft-summary small{font-size:11px}.ft button.ft-card{padding:13px}.ft-grid{gap:13px}.ft .ft-plate{font-size:14px}.ft-tanker{transform:scale(.87);transform-origin:right center;flex-basis:124px;margin-left:-9px}.ft-hero-truck .ft-tanker{transform:none;margin:0}.ft-stats b{font-size:15px}}
@media(max-width:350px){.ft-hero-truck{flex-basis:95px;transform:scale(.68)}.ft-card .ft-tag{font-size:10px;padding:4px 6px}.ft-plate{padding:6px 7px 6px 4px}.ft-summary strong{font-size:21px}}
@media(prefers-reduced-motion:reduce){.ft-indicator i{animation:none!important}.ft-track span,.ft-tank-liquid,.ft-card{transition:none!important}}
`;
