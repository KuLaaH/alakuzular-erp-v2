import DayPicker from './DayPicker';
import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {RefreshCw,Save,Plus,ChevronDown,Pencil,History} from 'lucide-react';
type Group={id:string;code:string;name:string;description:string|null;is_active:boolean};
type Producer={id:string;account_code:string;full_name:string;group_id:string|null;is_active:boolean};
type Price={id:string;effective_from:string;price_per_liter:number|null;notes:string|null;group_id?:string;producer_id?:string};
type Scope='general'|'group'|'producer';
const tables={general:'default_price_history',group:'group_price_history',producer:'producer_price_history'};
const today=()=>new Date(Date.now()-2*3600000).toISOString().slice(0,10);
const money=(v:number|null)=>v===null?'Özel fiyat kaldırıldı':Number(v).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:4})+' TL/L';
async function all<T>(db:SupabaseClient,table:string,cols:string):Promise<T[]>{const out:T[]=[];for(let i=0;;i+=500){const {data,error}=await db.from(table).select(cols).order('id').range(i,i+499);if(error)throw error;out.push(...(data??[]) as T[]);if(!data||data.length<500)return out}}
export default function Pricing({db,permissions}:{db:SupabaseClient;permissions:string[]}){
 const view=permissions.includes('prices.view')||permissions.includes('prices.manage'),manage=permissions.includes('prices.manage'),groupManage=permissions.includes('groups.manage');
 const [retroOpen,setRetroOpen]=useState(false),[retroBusy,setRetroBusy]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [editing,setEditing]=useState(false),[search,setSearch]=useState(''),[showAll,setShowAll]=useState(false);
 const [tab,T]=useState<Scope|'groups'>(view?'general':'groups'),[groups,G]=useState<Group[]>([]),[producers,P]=useState<Producer[]>([]),[history,H]=useState<Record<Scope,Price[]>>({general:[],group:[],producer:[]}),[target,A]=useState(''),[date,D]=useState(today),[price,V]=useState(''),[notes,N]=useState(''),[remove,X]=useState(false),[confirm,C]=useState(false),[busy,B]=useState(false),[loading,L]=useState(true),[error,E]=useState(''),[message,M]=useState(''),[reload,R]=useState(0),[groupForm,F]=useState<Group|null>(null);
 useEffect(()=>{let live=true;L(true);setLoaded(false);E('');async function load(){try{const [g,p,a,b,c]=await Promise.all([all<Group>(db,'producer_groups','id,code,name,description,is_active'),view?all<Producer>(db,'producers','id,account_code,full_name,group_id,is_active'):Promise.resolve([]),view?all<Price>(db,tables.general,'id,effective_from,price_per_liter,notes'):Promise.resolve([]),view?all<Price>(db,tables.group,'id,group_id,effective_from,price_per_liter,notes'):Promise.resolve([]),view?all<Price>(db,tables.producer,'id,producer_id,effective_from,price_per_liter,notes'):Promise.resolve([])]);if(live){G(g);P(p);H({general:a,group:b,producer:c});setLoaded(true)}}catch{if(live){E('Grup veya fiyat kayıtları alınamadı. Yetki ve bağlantıyı kontrol edin.');G([]);P([]);H({general:[],group:[],producer:[]})}}finally{if(live)L(false)}}void load();return()=>{live=false}},[db,view,reload]);
 function reset(){setRetroOpen(false);setEditing(false);setShowAll(false);setSearch('');D(today());A('');V('');N('');X(false);C(false);E('');M('');F(null)}
 const scoped=tab==='groups'?[]:history[tab].filter(r=>tab==='general'||!target||(tab==='group'?r.group_id:r.producer_id)===target).sort((a,b)=>b.effective_from.localeCompare(a.effective_from));
 const latest=(scope:Scope,id?:string)=>history[scope].filter(r=>r.effective_from<=today()&&(scope==='general'||(scope==='group'?r.group_id:r.producer_id)===id)).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0];
 const effective=producers.filter(p=>p.is_active).map(p=>{const personal=latest('producer',p.id),g=latest('group',p.group_id??''),general=latest('general');return {p,record:personal?.price_per_liter!=null?personal:g??general,source:personal?.price_per_liter!=null?'Müstahsil':g?'Grup':'Genel'}});
 async function save(){if(!manage||busy||loading||!confirm||tab==='groups')return;E('');M('');if(date<today()){E('Geçmiş iş günlerine yeni fiyat eklenemez. Geçmiş fiyat farkı işlemini kullanın.');return}if(tab!=='general'&&!target){E('Grup veya müstahsil seçin.');return}const n=Number(price.replace(',','.'));if(!(tab==='producer'&&remove)&&(!/^\d+(?:[.,]\d{1,4})?$/.test(price)||!Number.isFinite(n)||n<=0||n>=100000000)){E('Pozitif, en fazla dört ondalıklı litre fiyatı girin.');return}B(true);try{const {error}=await db.rpc('schedule_milk_price',{p_scope:tab,p_target_id:tab==='general'?null:target,p_effective_from:date,p_price_per_liter:tab==='producer'&&remove?null:n,p_notes:notes.trim()||null});if(error)throw error;V('');N('');C(false);X(false);setEditing(false);M('Fiyat kaydedildi. Önceki süt kayıtları değiştirilmedi.');R(x=>x+1)}catch(e){E((e as {code?:string})?.code==='23505'?'Bu tarih için zaten fiyat tanımlanmış.':'Fiyat kaydedilemedi. SQL modülü, yürürlük tarihi ve yetkileri kontrol edin.')}finally{B(false)}}
 async function saveGroup(){if(!groupManage||!groupForm||busy)return;E('');M('');B(true);try{const {id,...rest}=groupForm;const payload={...rest,code:rest.code.trim(),name:rest.name.trim()};if(!payload.code||!payload.name)throw Error('required');const result=id?await db.from('producer_groups').update(payload).eq('id',id).select('id').single():await db.from('producer_groups').insert(payload).select('id').single();if(result.error)throw result.error;F(null);M('Grup kaydedildi.');R(x=>x+1)}catch{E('Grup kaydedilemedi. Kod ve adın benzersiz olduğunu kontrol edin.')}finally{B(false)}}

 const names={general:'Genel fiyat',group:'Grup fiyatı',producer:'Özel fiyat',groups:'Grup yönetimi'};
 const selectedGroup=groups.find(g=>g.id===target),selectedProducer=producers.find(p=>p.id===target);
 const general=latest('general'),groupPrice=latest('group',tab==='group'?target:selectedProducer?.group_id??''),personal=latest('producer',target);
 const current=tab==='general'?general:tab==='group'&&target?(groupPrice??general):tab==='producer'&&target?(personal?.price_per_liter!=null?personal:groupPrice??general):undefined;
 const currentSource=tab==='general'?'Genel fiyat':tab==='group'?(groupPrice?'Grup fiyatı':'Genel fiyat uygulanıyor'):(personal?.price_per_liter!=null?'Özel fiyat':groupPrice?'Grup fiyatı uygulanıyor':'Genel fiyat uygulanıyor');
 const ready=tab==='general'||!!target;
 const dateLabel=(d:string)=>d.split('-').reverse().join('.');
 const norm=(v:string)=>v.toLocaleLowerCase('tr-TR');
 const preview=effective.filter(x=>norm(x.p.full_name+' '+x.p.account_code).includes(norm(search.trim())));
 const validPrice=/^\d+(?:[.,]\d{1,4})?$/.test(price)&&Number(price.replace(',','.'))>0&&Number(price.replace(',','.'))<100000000;
 const removing=tab==='producer'&&remove;
 function selectTarget(id:string){setRetroOpen(false);A(id);setEditing(false);setShowAll(false);V('');N('');X(false);C(false);D(today());E('');M('')}
 function openEditor(){setRetroOpen(false);V('');N('');X(false);C(false);D(today());setEditing(true);M('');E('')}
 return <div className="pricing-page"><style>{`
 .pricing-page{max-width:1120px;margin:0 auto;display:grid;gap:14px}
 .pricing-page .pagehead{margin:0;align-items:center;flex-wrap:nowrap}
 .pricing-page .pagehead h1{margin:0}
 .pricing-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
 .pricing-tabs button{min-width:0;padding:10px 7px;line-height:1.3;font-size:14px;min-height:46px}
 .pricing-page .panel{margin:0}
 .pricing-page .pricing-title{margin:0 0 12px;font-size:16px}
 .pricing-page .price-overview{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:12px;background:#edf7f4;border:1px solid #d1e8e1;padding:16px;border-radius:12px}
 .price-overview small{display:block;color:#365e58;font-weight:600;font-size:13px}
 .price-overview strong{display:block;color:#07594d;font-size:clamp(26px,4vw,36px);letter-spacing:-.7px;overflow-wrap:anywhere;line-height:1.2;margin:5px 0;font-variant-numeric:tabular-nums}
 .price-overview p{margin:4px 0 0;color:#365e58;font-size:12px}
 .price-overview button,.price-save{display:flex;align-items:center;justify-content:center;gap:7px;min-height:48px}
 .pricing-target{margin-bottom:14px}
 .pricing-target select{width:100%;min-height:46px}
 .pricing-form{margin-top:16px;border-top:1px solid #dce5ed;padding-top:14px;display:grid;gap:12px}
 .pricing-form h3{margin:0}
 .pricing-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
 .pricing-fields label{margin:0}
 .price-input{display:flex;align-items:center;gap:8px;border:1px solid #9cbdb7;border-radius:10px;padding:0 12px;background:#fff}
 .price-input input{border:0;padding:10px 0;font-size:22px!important;font-weight:700;min-height:48px;min-width:0;flex:1}
 .price-input span{white-space:nowrap;color:#526b81;font-weight:600}
 .pricing-check{display:flex;align-items:flex-start;gap:9px;line-height:1.45;margin:0!important}
 .pricing-check input{margin:2px 0 0}
 .price-confirm{background:#f1f5f9;padding:12px;border-radius:10px}
 .price-actions{display:flex;gap:8px}
 .price-actions .price-save{flex:1}
 .price-list{display:grid;gap:0}
 .price-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 10px;padding:12px 0;border-bottom:1px solid #e4eaf0;align-items:start}
 .price-row:last-child{border-bottom:0}
 .price-row strong,.price-row small{display:block;overflow-wrap:anywhere}
 .price-row small{color:#64748b;font-size:12px;margin-top:3px}
 .price-row>div:last-of-type{text-align:right}
 .price-row .price-notes{grid-column:1/-1;margin:0;color:#64748b;font-size:13px;overflow-wrap:anywhere}
 .price-status{display:inline-block;font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px;margin-top:4px;background:#edf2f7;color:#526b81}
 .price-status.current{background:#dcefe8;color:#086557}
 .price-status.future{background:#fff1d6;color:#805500}
 .price-more{width:100%;margin-top:10px;display:flex;align-items:center;justify-content:center;gap:7px}
 .pricing-page details>summary{cursor:pointer;font-weight:700;font-size:15px;padding:4px 0;list-style-position:inside}
 .pricing-page details[open]>summary{margin-bottom:12px}
 .pricing-preview-scroll{max-height:430px;overflow:auto}
 @media(max-width:760px){
 .pricing-page{gap:11px}
 .pricing-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
 .pricing-page .price-overview{grid-template-columns:1fr;align-items:start;padding:13px;gap:10px}
 .price-overview button{width:100%}
 .pricing-fields{grid-template-columns:1fr;gap:10px}
 .pricing-page .price-save{min-height:48px!important}
 }
 `}</style>
 <div className="pagehead"><h1>Süt fiyatları</h1><button className="secondary" disabled={busy||loading||retroBusy} onClick={()=>R(x=>x+1)}><RefreshCw size={16}/> Yenile</button></div>
 <div className="pricing-tabs" aria-label="Fiyatlandırma bölümleri">{(view?(['general','group','producer','groups'] as const):(['groups'] as const)).map(t=><button type="button" key={t} aria-pressed={tab===t} className={tab===t?'':'secondary'} disabled={busy||retroBusy} onClick={()=>{if(tab!==t){T(t);reset()}}}>{names[t]}</button>)}</div>
 {error&&<p className="error" role="alert" style={{margin:0}}>{error}</p>}{message&&<p role="status" style={{margin:0,background:'#e3f4ec',color:'#086557',padding:12,borderRadius:10}}>{message}</p>}
 {loading?<section className="panel">Yükleniyor…</section>:!loaded?<section className="panel">Fiyat ve grup bilgileri görüntülenemiyor. Yenile düğmesiyle tekrar deneyin.</section>:tab==='groups'?<section className="panel">
 <div className="pagehead"><h2 style={{margin:0}}>Müstahsil grupları</h2>{groupManage&&<button disabled={busy} onClick={()=>F({id:'',code:'',name:'',description:null,is_active:true})}><Plus size={16}/> Yeni grup</button>}</div>
 {groupForm&&groupManage&&<form className="pricing-form" onSubmit={e=>{e.preventDefault();void saveGroup()}}><div className="pricing-fields"><label>Kod<input required value={groupForm.code} onChange={e=>F({...groupForm,code:e.target.value})}/></label><label>Grup adı<input required value={groupForm.name} onChange={e=>F({...groupForm,name:e.target.value})}/></label><label>Açıklama (isteğe bağlı)<input value={groupForm.description??''} onChange={e=>F({...groupForm,description:e.target.value})}/></label><label>Durum<select value={groupForm.is_active?'active':'passive'} onChange={e=>F({...groupForm,is_active:e.target.value==='active'})}><option value="active">Aktif</option><option value="passive">Pasif</option></select></label></div><div className="price-actions"><button className="price-save" disabled={busy}>Kaydet</button><button type="button" className="secondary" disabled={busy} onClick={()=>F(null)}>Vazgeç</button></div></form>}
 <div className="price-list">{groups.map(g=><div className="price-row" key={g.id}><div><strong>{g.name}</strong><small>{g.code} · {g.is_active?'Aktif':'Pasif'}</small>{g.description&&<small>{g.description}</small>}</div><div>{groupManage&&<button className="secondary" disabled={busy} onClick={()=>F({...g})}>Düzenle</button>}</div></div>)}</div>
 {!groups.length&&<p>Grup bulunamadı.</p>}<p className="muted">Grubu pasife almak mevcut üyeliği veya eski fiyatları otomatik değiştirmez.</p></section>:<>
 <section className="panel">
 <h2 className="pricing-title">{names[tab]}</h2>
 {tab!=='general'&&<label className="pricing-target">{tab==='group'?'Grup seçin':'Müstahsil seçin'}<select value={target} disabled={busy||retroBusy} onChange={e=>selectTarget(e.target.value)}><option value="">{tab==='group'?'Grup seçiniz':'Müstahsil seçiniz'}</option>{tab==='group'?groups.map(g=><option key={g.id} value={g.id}>{g.name} — {g.code}{g.is_active?'':' (Pasif)'}</option>):producers.map(p=><option key={p.id} value={p.id}>{p.full_name} — {p.account_code}{p.is_active?'':' (Pasif)'}</option>)}</select></label>}
 {ready&&<div className="price-overview"><div><small>Bugünkü geçerli fiyat</small><strong>{current?money(current.price_per_liter):'Tanımlı değil'}</strong>{current&&<p>{currentSource} · {dateLabel(current.effective_from)} tarihinden itibaren</p>}</div>{manage&&!editing&&<button type="button" disabled={busy||retroBusy} onClick={openEditor}><Pencil size={17}/> Fiyat değiştir</button>}</div>}
 {manage&&editing&&ready&&<form className="pricing-form" onSubmit={e=>{e.preventDefault();void save()}}>
 <h3>Yeni fiyat belirle</h3>
 {tab==='producer'&&<label className="pricing-check"><input type="checkbox" checked={remove} disabled={busy} onChange={e=>{X(e.target.checked);C(false)}}/> Özel fiyatı kaldır, grup/genel fiyata dön</label>}
 <div className="pricing-fields"><label>Yeni litre fiyatı<span className="price-input"><input inputMode="decimal" required={!removing} disabled={busy||removing} placeholder="0,00" value={price} onChange={e=>{V(e.target.value);C(false)}}/><span>TL/L</span></span></label><DayPicker label="Başlangıç tarihi" required min={today()} today={today()} disabled={busy} value={date} onChange={v=>{D(v);C(false)}}/></div>
 <label>Açıklama (isteğe bağlı)<input disabled={busy} value={notes} onChange={e=>{N(e.target.value);C(false)}}/></label>
 <div className="price-confirm"><label className="pricing-check"><input type="checkbox" disabled={busy||(!removing&&!validPrice)} checked={confirm} onChange={e=>C(e.target.checked)}/><span>{tab==='general'?'Genel fiyat':tab==='group'?selectedGroup?.name:selectedProducer?.full_name} için {dateLabel(date)} tarihinden itibaren {removing?'özel fiyatın kaldırılmasını':validPrice?money(Number(price.replace(',','.')))+' uygulanmasını':'yeni fiyatın uygulanmasını'} onaylıyorum.</span></label></div>
 <div className="price-actions"><button className="price-save" disabled={busy||!confirm||(!removing&&!validPrice)}><Save size={17}/> {busy?'Kaydediliyor…':'Fiyatı kaydet'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setEditing(false);C(false)}}>Vazgeç</button></div></form>}
 </section>
 {ready&&manage&&permissions.includes('accounts.manage')&&<section className="panel">
 <button type="button" className="secondary price-more" style={{marginTop:0,justifyContent:'flex-start'}} disabled={busy||retroBusy} aria-expanded={retroOpen} onClick={()=>{setEditing(false);setRetroOpen(v=>!v);C(false)}}><History size={18}/> Geçmiş dönem fiyatını düzelt <ChevronDown size={16} style={{marginLeft:'auto',transform:retroOpen?'rotate(180deg)':undefined}}/></button>
 {retroOpen&&<PeriodPriceForm key={tab+':'+target} db={db} scope={tab} target={tab==='general'?null:target} targetName={tab==='general'?'Tüm müstahsiller':tab==='group'?selectedGroup?.name??'Grup':selectedProducer?.full_name??'Müstahsil'} onBusy={setRetroBusy}/>}
 </section>}
  <section className="panel"><h2 className="pricing-title">Fiyat geçmişi</h2>
 <div className="price-list">{(showAll?scoped:scoped.slice(0,5)).map(r=>{const status=r.effective_from>today()?'Planlandı':latest(tab,tab==='group'?r.group_id:r.producer_id)?.id===r.id?'Yürürlükte':'Geçmiş';return <div className="price-row" key={r.id}><div><strong>{tab==='general'?dateLabel(r.effective_from):tab==='group'?groups.find(g=>g.id===r.group_id)?.name??'—':producers.find(p=>p.id===r.producer_id)?.full_name??'—'}</strong>{tab!=='general'&&<small>{dateLabel(r.effective_from)}</small>}<span className={'price-status '+(status==='Yürürlükte'?'current':status==='Planlandı'?'future':'')}>{status}</span></div><div><strong>{money(r.price_per_liter)}</strong></div>{r.notes&&<p className="price-notes">{r.notes}</p>}</div>})}</div>{!scoped.length&&<p>Fiyat kaydı bulunamadı.</p>}
 {scoped.length>5&&<button className="secondary price-more" onClick={()=>setShowAll(v=>!v)}><ChevronDown size={16} style={{transform:showAll?'rotate(180deg)':undefined}}/>{showAll?'Daha az göster':'Tüm fiyat geçmişi ('+scoped.length+')'}</button>}</section>
 <details className="panel"><summary>Müstahsillerin bugünkü fiyatları ({effective.length})</summary><p className="muted">Mevcut grup üyeliğine göre ön izlemedir. Kesin hakediş, süt kaydının tarihsel fiyatına göre hesaplanır.</p><label>Müstahsil ara<input placeholder="Ad soyad veya hesap kodu" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="price-list pricing-preview-scroll">{preview.map(x=><div className="price-row" key={x.p.id}><div><strong>{x.p.full_name}</strong><small>{x.p.account_code} · {x.record?x.source:'Tanımsız'}</small></div><div><strong>{x.record?money(x.record.price_per_liter):'—'}</strong></div></div>)}{!preview.length&&<p>Müstahsil bulunamadı.</p>}</div></details>
 </>}
 </div>
}

type PeriodPreview={producer_count:number;record_count:number;total_liters:number;old_earnings:number;new_earnings:number;total_difference:number;preview_token:string};
type PeriodBatch={id:string;start_date:string;end_date:string;new_price_per_liter:number;affected_records:number;total_difference:number;notes:string;cancelled_at:string|null;cancellation_reason:string|null;revision_number:number};
const monthEnd=(month:string)=>{const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return d.toISOString().slice(0,10)};
const monthLimit=(month:string)=>monthEnd(month)<today()?monthEnd(month):today();
const lira=(v:number)=>Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
const qty=(v:number)=>Number(v).toLocaleString('tr-TR',{maximumFractionDigits:3});
const trDate=(v:string)=>v.split('-').reverse().join('.');
function PeriodPriceForm({db,scope,target,targetName,onBusy}:{db:SupabaseClient;scope:Scope;target:string|null;targetName:string;onBusy:(v:boolean)=>void}){
 const [month,setMonth]=useState(()=>today().slice(0,7)),[start,setStart]=useState(()=>today().slice(0,7)+'-01'),[end,setEnd]=useState(today),[price,setPrice]=useState(''),[note,setNote]=useState(''),[preview,setPreview]=useState<PeriodPreview|null>(null),[request,setRequest]=useState(''),[checked,setChecked]=useState(false),[synced,setSynced]=useState(false),[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[batches,setBatches]=useState<PeriodBatch[]>([]),[historyError,setHistoryError]=useState(false),[refresh,setRefresh]=useState(0);
 const [revision,setRevision]=useState<{batch:PeriodBatch;action:'edit'|'cancel'}|null>(null);
 const lock=useRef(false);
 useEffect(()=>{let live=true;setHistoryError(false);let q=db.from('milk_price_adjustment_batches').select('id,start_date,end_date,new_price_per_liter,affected_records,total_difference,notes,cancelled_at,cancellation_reason,revision_number').eq('scope',scope);if(scope!=='general')q=q.eq(scope==='group'?'group_id':'producer_id',target);void(async()=>{try{const r=await q.order('created_at',{ascending:false}).limit(20);if(r.error)throw r.error;if(live)setBatches((r.data??[]) as PeriodBatch[])}catch{if(live)setHistoryError(true)}})();return()=>{live=false}},[db,scope,target,refresh]);
 const amount=Number(price.trim().replace(',','.')),valid=(scope==='general'||!!target)&&/^\d+(?:[.,]\d{1,4})?$/.test(price.trim())&&amount>0&&amount<100000&&!!start&&!!end&&start<=end&&end<=today()&&start.slice(0,7)===month&&end.slice(0,7)===month;
 const params={p_scope:scope,p_target_id:target,p_start_date:start,p_end_date:end,p_new_price:amount};
 function invalidate(){setPreview(null);setRequest('');setChecked(false);setSynced(false);setError('');setNotice('')}
 function change(fn:()=>void){if(busy||attempted||revision)return;fn();invalidate()}
 async function calculate(){if(!valid||lock.current||attempted||revision)return;lock.current=true;setBusy(true);onBusy(true);invalidate();try{const r=await db.rpc('preview_period_price_adjustment',params);const v=r.data?.[0];if(r.error||!v||typeof v.preview_token!=='string')throw Error(r.error?.message??'Ön izleme alınamadı.');setPreview(v);setRequest(crypto.randomUUID())}catch(e){setError(e instanceof Error?e.message:'Fark hesaplanamadı.')}finally{lock.current=false;setBusy(false);onBusy(false)}}
 async function apply(){if(!valid||!preview||!request||!checked||!synced||!note.trim()||Number(preview.record_count)<=0||lock.current||revision)return;lock.current=true;setBusy(true);setAttempted(true);onBusy(true);setError('');try{const r=await db.rpc('apply_period_price_adjustment',{...params,p_request_id:request,p_preview_token:preview.preview_token,p_notes:note.trim()});if(r.error||typeof r.data!=='string')throw Error(r.error?.message??'Kayıt doğrulanamadı.');setPreview(null);setRequest('');setChecked(false);setSynced(false);setAttempted(false);setNote('');setNotice('Geçmiş dönem fiyatı güncellendi. Hakedişler yeniden hesaplandı.');setRefresh(x=>x+1);onBusy(false)}catch(e){setError((e instanceof Error?e.message:'İşlem başarısız.')+' Aynı işlemi tekrar deneyin veya hesapları yenileyip sonucu kontrol edin.')}finally{setBusy(false);lock.current=false}}
 return <div className="pricing-form">
 <h3>{targetName}</h3>
 <p className="muted" style={{margin:0}}>{scope==='general'?'Seçilen dönemdeki tüm aktif süt kayıtlarına aynı yeni fiyat uygulanır. Grup ve özel fiyatlar da dâhildir.':scope==='group'?'Sütün alındığı tarihteki grup esas alınır. Özel müstahsil fiyatları ve tekil düzeltmeler korunur.':'Seçilen müstahsilin bu dönemdeki sütlerine yeni fiyat uygulanır.'} Gelecekteki fiyat tarifesi ve yapılmış ödemeler değişmez.</p>
 {error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status" style={{background:'#e3f4ec',padding:12,borderRadius:8,color:'#086557'}}>{notice}</p>}
 <fieldset disabled={busy||attempted||!!revision} style={{border:0,padding:0,margin:0,display:'grid',gap:12}}>
 <label>Dönem (ay)<input type="month" min="2000-01" max={today().slice(0,7)} value={month} onChange={e=>{const m=e.target.value;if(/^\d{4}-\d{2}$/.test(m)&&m<=today().slice(0,7)&&m>='2000-01')change(()=>{setMonth(m);setStart(m+'-01');setEnd(monthLimit(m))})}}/></label>
 <div className="pricing-fields"><label>Başlangıç tarihi<input type="date" min={month+'-01'} max={end} value={start} onChange={e=>change(()=>setStart(e.target.value))}/></label><label>Bitiş tarihi<input type="date" min={start} max={monthLimit(month)} value={end} onChange={e=>change(()=>setEnd(e.target.value))}/></label></div>
 <label>Yeni litre fiyatı<span className="price-input"><input inputMode="decimal" placeholder="0,00" value={price} onChange={e=>change(()=>setPrice(e.target.value))}/><span>TL/L</span></span></label>
 <button type="button" disabled={!valid||busy} onClick={()=>void calculate()}>{busy?'Hesaplanıyor…':'Fiyat farkını hesapla'}</button></fieldset>
 {preview&&<div className="price-confirm" style={{display:'grid',gap:10}}><h3>Fiyat farkı ön izlemesi</h3><small>{trDate(start)} – {trDate(end)} · {money(amount)}</small><div>{qty(preview.producer_count)} müstahsil · {qty(preview.record_count)} değişecek süt kaydı · {qty(preview.total_liters)} L</div><div className="price-row"><div>Eski hakediş</div><div><strong>{lira(preview.old_earnings)}</strong></div></div><div className="price-row"><div>Yeni hakediş</div><div><strong>{lira(preview.new_earnings)}</strong></div></div><div className="price-row"><strong>Toplam fark</strong><strong style={{color:Number(preview.total_difference)<0?'#9f2925':'#086557',textAlign:'right'}}>{lira(preview.total_difference)}</strong></div>
 {Number(preview.record_count)<=0?<p>Değişecek kayıt bulunamadı.</p>:<>
 <label>Değişiklik nedeni<input disabled={busy||attempted} value={note} onChange={e=>{setNote(e.target.value);setChecked(false)}} placeholder="Örn. Ay sonu kesin fiyatı"/></label>
 <label className="pricing-check"><input type="checkbox" disabled={busy||attempted} checked={synced} onChange={e=>{setSynced(e.target.checked);setChecked(false)}}/> Bu döneme ait çevrimdışı süt kayıtlarının gönderildiğini kontrol ettim.</label>
 <label className="pricing-check"><input type="checkbox" disabled={busy||attempted||!synced||!note.trim()} checked={checked} onChange={e=>setChecked(e.target.checked)}/> Tarih aralığını, müstahsilleri ve toplam fiyat farkını onaylıyorum.</label>
 <button type="button" className="price-save" disabled={busy||!checked||!synced||!note.trim()} onClick={()=>void apply()}><Save size={17}/>{busy?'Kaydediliyor…':attempted?'Aynı işlemi tekrar dene':'Fiyat farkını uygula'}</button>
 {attempted&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setAttempted(false);invalidate();setRefresh(x=>x+1);onBusy(false)}}>İşlemi bırak ve geçmişi yenile</button>}</>}</div>}
 <details open><summary>Geçmiş dönem düzeltmeleri ({batches.length})</summary>{historyError?<p>İşlem geçmişi alınamadı.</p>:!batches.length?<p>Henüz geçmiş dönem düzeltmesi yok.</p>:batches.map(b=><div key={b.id} style={{borderBottom:'1px solid #e4eaf0',padding:'9px 0'}}><div className="price-row" style={{border:0,padding:'4px 0'}}><div><strong>{trDate(b.start_date)} – {trDate(b.end_date)}</strong><small>{qty(b.affected_records)} süt kaydı · {b.notes}</small><span className={'price-status '+(b.cancelled_at?'':'current')}>{b.cancelled_at?'İptal edildi':b.revision_number>0?'Düzenlendi':'Uygulandı'}</span></div><div><strong style={{textDecoration:b.cancelled_at?'line-through':undefined}}>{money(b.new_price_per_liter)}</strong><small>{b.cancelled_at?'İptal öncesi fark: ':'Fark: '}{lira(b.total_difference)}</small></div></div>
 {b.cancelled_at?<p className="muted" style={{margin:'4px 0'}}>İptal nedeni: {b.cancellation_reason}</p>:<div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" className="secondary" disabled={busy||attempted||!!revision} onClick={()=>{invalidate();setRevision({batch:b,action:'edit'});onBusy(true)}}><Pencil size={15}/> Düzenle</button><button type="button" className="secondary" style={{color:'#a12d26',borderColor:'#f2c5c0',background:'#fff1f0'}} disabled={busy||attempted||!!revision} onClick={()=>{invalidate();setRevision({batch:b,action:'cancel'});onBusy(true)}}>Sil / İptal et</button></div>}
 {revision?.batch.id===b.id&&<BatchRevisionForm key={b.id+revision.action} db={db} batch={revision.batch} action={revision.action} onClose={()=>{setRevision(null);setRefresh(x=>x+1);onBusy(false)}} onSaved={()=>{setRevision(null);setRefresh(x=>x+1);setNotice(revision.action==='edit'?'Fiyat düzeltmesi güncellendi. Hakedişler yeniden hesaplandı.':'Fiyat düzeltmesi iptal edildi. Önceki fiyatlar geri yüklenerek hakedişler güncellendi.');onBusy(false)}}/>}</div>)}</details>
 </div>
}

function BatchRevisionForm({db,batch,action,onClose,onSaved}:{db:SupabaseClient;batch:PeriodBatch;action:'edit'|'cancel';onClose:()=>void;onSaved:()=>void}){
 const [price,setPrice]=useState(()=>String(batch.new_price_per_liter).replace('.',',')),[reason,setReason]=useState(''),[preview,setPreview]=useState<PeriodPreview|null>(null),[request,setRequest]=useState(''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false),[error,setError]=useState('');
 const [start,setStart]=useState(batch.start_date),[end,setEnd]=useState(batch.end_date);
 const lock=useRef(false);
 const value=Number(price.trim().replace(',','.')),dateValid=!!start&&!!end&&start>='2000-01-01'&&start<=end&&end<=today()&&start.slice(0,7)===end.slice(0,7),changed=value!==Number(batch.new_price_per_liter)||start!==batch.start_date||end!==batch.end_date,valid=action==='cancel'||(/^\d+(?:[.,]\d{1,4})?$/.test(price.trim())&&value>0&&value<100000&&dateValid&&changed);
 const params={p_batch_id:batch.id,p_action:action,p_new_price:action==='edit'?value:null,p_start_date:action==='edit'?start:null,p_end_date:action==='edit'?end:null};
 function invalidate(){setPreview(null);setRequest('');setChecked(false);setError('')}
 async function calculate(){if(!valid||lock.current||attempted)return;lock.current=true;setBusy(true);invalidate();try{const r=await db.rpc('preview_price_batch_revision_dated',params);const v=r.data?.[0];if(r.error||!v||typeof v.preview_token!=='string')throw Error(r.error?.message??'Ön izleme alınamadı.');setPreview(v);setRequest(crypto.randomUUID())}catch(e){setError(e instanceof Error?e.message:'Hesaplama başarısız.')}finally{lock.current=false;setBusy(false)}}
 async function apply(){if(!valid||!preview||!request||!checked||!reason.trim()||lock.current)return;lock.current=true;setBusy(true);setAttempted(true);setError('');try{const r=await db.rpc('apply_price_batch_revision_dated',{...params,p_request_id:request,p_preview_token:preview.preview_token,p_reason:reason.trim()});if(r.error||r.data!==batch.id)throw Error(r.error?.message??'İşlem doğrulanamadı.');onSaved()}catch(e){setError((e instanceof Error?e.message:'İşlem başarısız.')+' Aynı işlemi tekrar deneyebilir veya geçmişi yenileyebilirsiniz.')}finally{lock.current=false;setBusy(false)}}
 return <div className="price-confirm" style={{marginTop:12,display:'grid',gap:10}}>
 <h3 style={{margin:0}}>{action==='edit'?'Fiyat düzeltmesini düzenle':'Fiyat düzeltmesini iptal et'}</h3>
 <p style={{margin:0}}>{trDate(batch.start_date)} – {trDate(batch.end_date)} · Mevcut fiyat: <b>{money(batch.new_price_per_liter)}</b></p>
 <p className="muted" style={{margin:0}}>{action==='edit'?'Yeni tarih aralığı ve fiyatı belirleyin. Aralıktan çıkarılan sütlerin önceki fiyatı geri yüklenir; yeni aralıktaki süte belirtilen fiyat uygulanır.':'Bu düzeltmenin etkisi kaldırılacak, önceki fiyatlar geri yüklenecek. Süt kayıtları ve ödemeler silinmez.'} Önceki işlem geçmişte saklanır.</p>
 {error&&<p className="error" role="alert" style={{margin:0}}>{error}</p>}
 {action==='edit'&&<><div className="pricing-fields"><label>Başlangıç tarihi<input type="date" min="2000-01-01" max={today()} disabled={busy||attempted} value={start} onChange={e=>{setStart(e.target.value);invalidate()}}/></label><label>Bitiş tarihi<input type="date" min="2000-01-01" max={today()} disabled={busy||attempted} value={end} onChange={e=>{setEnd(e.target.value);invalidate()}}/></label></div>
 {!dateValid&&<p className="error" style={{margin:0}}>Başlangıç ve bitiş tarihini aynı ay içinde ve bugüne kadar seçin.</p>}
 <label>Yeni litre fiyatı<span className="price-input"><input inputMode="decimal" disabled={busy||attempted} value={price} onChange={e=>{setPrice(e.target.value);invalidate()}}/><span>TL/L</span></span></label></>}
 <button type="button" className="secondary" disabled={!valid||busy||attempted} onClick={()=>void calculate()}>{busy?'Hesaplanıyor…':'Hakediş farkını hesapla'}</button>
 {preview&&<>{action==='edit'&&<strong>Yeni dönem: {trDate(start)} – {trDate(end)} · {money(value)}</strong>}<div>{qty(preview.producer_count)} müstahsil · {qty(preview.record_count)} süt kaydı · {qty(preview.total_liters)} L</div><div className="price-row"><div>Mevcut hakediş</div><strong>{lira(preview.old_earnings)}</strong></div><div className="price-row"><div>İşlem sonrası hakediş</div><strong>{lira(preview.new_earnings)}</strong></div><div className="price-row"><strong>Hakediş değişimi</strong><strong style={{textAlign:'right',color:Number(preview.total_difference)<0?'#9f2925':'#086557'}}>{lira(preview.total_difference)}</strong></div>
 <label>{action==='edit'?'Düzenleme nedeni':'İptal nedeni'}<input disabled={busy||attempted} value={reason} onChange={e=>{setReason(e.target.value);setChecked(false)}}/></label>
 <label className="pricing-check"><input type="checkbox" checked={checked} disabled={busy||attempted||!reason.trim()} onChange={e=>setChecked(e.target.checked)}/> Hakediş farkını kontrol ettim, {action==='edit'?'yeni tarih aralığını ve fiyatı':'iptal işlemini'} onaylıyorum.</label>
 <button type="button" disabled={busy||!checked||!reason.trim()} style={action==='cancel'?{background:'#a12d26'}:undefined} onClick={()=>void apply()}>{busy?'Kaydediliyor…':attempted?'Aynı işlemi tekrar dene':action==='edit'?'Düzenlemeyi kaydet':'Düzeltmeyi iptal et'}</button></>}
 <button type="button" className="secondary" disabled={busy} onClick={onClose}>{attempted?'İşlemi bırak ve geçmişi yenile':'Vazgeç'}</button>
 </div>
}
