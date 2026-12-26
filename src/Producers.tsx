import BulkMilkDocument from './BulkMilkDocument';
import MilkDocument from './MilkDocument';
import ProducerTools from './ProducerTools';
import VoiceSearch from './VoiceSearch';
import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import ProducerLabels from './ProducerLabels';
import ProducerImport from './ProducerImport';
import {Search,Plus,RefreshCw,Users,Save,X,FolderPlus,MapPin} from 'lucide-react';
import {readGPS,uploadLocation,hasLocation,LocationRoute,LocationStatus,type ProducerCoordinates} from './ProducerLocation';
type Producer={id:string;account_code:string;full_name:string;father_name?:string|null;group_id:string|null;is_active:boolean}&ProducerCoordinates;
type Group={id:string;code:string;name:string;is_active:boolean};
type Details={father_name:string;birth_date:string;national_id:string;business_number:string;phone:string;address:string;notes:string};
const emptyDetails:Details={father_name:'',birth_date:'',national_id:'',business_number:'',phone:'',address:'',notes:''};
const fields:{key:keyof Details;label:string;type?:string}[]=[{key:'father_name',label:'Baba adı'},{key:'birth_date',label:'Doğum tarihi',type:'date'},{key:'national_id',label:'T.C. kimlik numarası'},{key:'business_number',label:'İşletme numarası'},{key:'phone',label:'Telefon',type:'tel'},{key:'address',label:'Adres'},{key:'notes',label:'Açıklamalar'}];
const blank=():Producer=>({id:'',account_code:'',full_name:'',group_id:null,is_active:true});
const tr=(v:string)=>v.toLocaleLowerCase('tr-TR');
function errorMessage(e:unknown){const code=(e as {code?:string})?.code;return code==='23505'?'Hesap kodu veya kimlik numarası zaten kayıtlı.':code==='42501'?'Bu işlem için yetkiniz yok.':code==='23514'?'Girilen bilgilerden biri kayıt kurallarına uymuyor.':'İşlem tamamlanamadı. Bağlantıyı ve yetkileri kontrol edin.'}
export default function Producers({db,permissions,open}:{db:SupabaseClient;permissions:string[];open?:(name:string)=>void}){
 const canPin=permissions.includes('collection.create')&&permissions.includes('producers.view');
 const manage=permissions.includes('producers.manage'),privateAccess=permissions.includes('producers.private'),groupManage=permissions.includes('groups.manage');
 const [rows,R]=useState<Producer[]>([]),[groups,G]=useState<Group[]>([]),[loading,L]=useState(true),[reload,Q]=useState(0),[error,E]=useState(''),[message,M]=useState('');
 const [search,S]=useState(''),[group,F]=useState(''),[status,T]=useState('all'),[page,P]=useState(0);
 const [form,B]=useState<Producer|null>(null),[details,D]=useState<Details>(emptyDetails),[detailReady,DR]=useState(false),[detailError,DE]=useState(''),[busy,U]=useState(false);
 const [locationBusy,setLocationBusy]=useState(false),[locationNotice,setLocationNotice]=useState('');
 const [candidate,setCandidate]=useState<Awaited<ReturnType<typeof readGPS>>|null>(null);
 const locLock=useRef(false);
 async function captureLocation(p:Producer,confirmed=false){if((!manage&&!canPin)||!p.id||!p.is_active||locLock.current)return;
  if(!navigator.onLine){setLocationNotice('Konumu güncellemek için internet bağlantısı gerekli.');return}
  locLock.current=true;setLocationBusy(true);setLocationNotice('');
  try{
   if(!confirmed){setCandidate(await readGPS());return}
   if(!candidate)return;
   const coords=candidate;
   const saved=await uploadLocation(db,p.id,coords,hasLocation(p));const {changed,...location}=saved;
   R(old=>old.map(row=>row.id===p.id?{...row,...location}:row));B(old=>old?.id===p.id?{...old,...location}:old);
   setCandidate(null);setLocationNotice(changed?'Konum kaydedildi.':'Mevcut konum korunuyor.');
  }catch(e){setLocationNotice((e as {message?:string})?.message??'Konum kaydedilemedi.')}finally{locLock.current=false;setLocationBusy(false)}
 }
 const [importOpen,IO]=useState(false);
 const canBulk=permissions.includes('accounts.manage'),canSelect=canBulk||manage;
 const [checked,setChecked]=useState<Set<string>>(new Set()),[batch,setBatch]=useState<string[]|null>(null);
 function toggleRows(list:Producer[],on:boolean){setChecked(prev=>{const next=new Set(prev);for(const r of list){if(on)next.add(r.id);else next.delete(r.id)}return next})}
 const [documentTarget,setDocumentTarget]=useState<Producer|null>(null);
 const [tool,setTool]=useState<{producer:Producer;mode:'access'|'sample'}|null>(null);
 const [qrTargets,QT]=useState<Producer[]|null>(null);
 const [groupForm,GF]=useState(false),[groupCode,GC]=useState(''),[groupName,GN]=useState('');
 useEffect(()=>{let live=true;L(true);E('');async function load(){try{const all:Producer[]=[];for(let offset=0;;offset+=500){const {data,error}=await db.from('producers').select('id,account_code,full_name,group_id,is_active,location_latitude,location_longitude,location_accuracy,location_saved_at').order('id').range(offset,offset+499);if(error)throw error;all.push(...(data??[]) as Producer[]);if(!data||data.length<500)break}const fathers:Record<string,string|null>={};for(let offset=0;;offset+=500){const {data,error}=await db.rpc('producer_father_names').order('id').range(offset,offset+499);if(error)break;for(const f of data??[])fathers[f.id]=f.father_name;if(!data||data.length<500)break}for(const row of all)row.father_name=fathers[row.id]??null;const result=await db.from('producer_groups').select('id,code,name,is_active').order('name');if(result.error)throw result.error;if(live){R(all.sort((a,b)=>a.full_name.localeCompare(b.full_name,'tr')));G(result.data??[])}}catch(e){if(live){R([]);G([]);E(errorMessage(e))}}finally{if(live)L(false)}}void load();return()=>{live=false}},[db,reload]);
 useEffect(()=>{let live=true;D(emptyDetails);DE('');DR(!privateAccess||!form?.id);if(!privateAccess||!form?.id)return;const id=form.id;void (async()=>{try{const {data,error}=await db.from('producer_private_details').select('father_name,birth_date,national_id,business_number,phone,address,notes').eq('producer_id',id).maybeSingle();if(error)throw error;if(live){const next={...emptyDetails};for(const f of fields)next[f.key]=String(data?.[f.key]??'');D(next);DR(true)}}catch(e){if(live)DE(errorMessage(e))}})();return()=>{live=false}},[db,form?.id,privateAccess]);
 const filtered=rows.filter(r=>(!search||tr(r.full_name+' '+r.account_code+' '+(r.father_name??'')).includes(tr(search.trim())))&&(!group||r.group_id===group)&&(status==='all'||r.is_active===(status==='active')));
 const pages=Math.max(1,Math.ceil(filtered.length/25)),current=Math.min(page,pages-1);
 const visiblePage=filtered.slice(current*25,current*25+25);
 const selectedIds=rows.filter(r=>checked.has(r.id)).map(r=>r.id);
 const qrSelected=rows.filter(r=>checked.has(r.id)&&r.is_active);
 const selectedHere=visiblePage.filter(r=>checked.has(r.id)).length;
 const outside=selectedIds.length-filtered.filter(r=>checked.has(r.id)).length;
 const boxStyle={width:23,height:23,accentColor:'#176b68',cursor:'pointer',margin:4};
 const cardDialog=useRef<HTMLDialogElement>(null);
 const cardOpen=!!form;
 useEffect(()=>{
  const el=cardDialog.current;
  if(!el||!cardOpen)return;
  const previous=document.activeElement;
  const old=document.body.style.overflow;
  el.showModal();document.body.style.overflow='hidden';
  return()=>{el.close();document.body.style.overflow=old;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})}
 },[cardOpen]);
 function closeCard(){if(busy||locationBusy)return;B(null);D(emptyDetails);E('');setLocationNotice('')}
 function start(r:Producer){setCandidate(null);setLocationNotice('');IO(false);M('');E('');QT(null);B({...r});GF(false)}
 function openQR(targets:Producer[]){IO(false);QT(targets.filter(r=>r.is_active));B(null);GF(false);E('');M('');window.scrollTo({top:0,behavior:'smooth'})}
 async function save(){if(!form||!manage||busy)return;E('');M('');if(!form.account_code.trim()||!form.full_name.trim()){E('Hesap kodu ve ad soyad zorunludur.');return}if(privateAccess&&!detailReady){E('Özel bilgiler yüklenmeden kayıt yapılamaz.');return}if(privateAccess&&details.national_id&&!/^[0-9]{11}$/.test(details.national_id)){E('T.C. kimlik numarası 11 rakam olmalıdır.');return}
 U(true);try{const payload={account_code:form.account_code.trim(),full_name:form.full_name.trim(),group_id:form.group_id,is_active:form.is_active};const id=form.id||crypto.randomUUID();const result=await db.rpc('save_producer_card',{p_producer_id:id,p_is_new:!form.id,p_card:payload,p_details:privateAccess?Object.fromEntries(Object.entries(details).map(([k,v])=>[k,v.trim()||null])):null});if(result.error)throw result.error;B(null);D(emptyDetails);M('Müstahsil kartı kaydedildi.');Q(x=>x+1)}catch(e){E(errorMessage(e))}finally{U(false)}}
 async function saveGroup(){if(!groupManage||busy)return;E('');M('');if(!groupCode.trim()||!groupName.trim()){E('Grup kodu ve adı zorunludur.');return}U(true);try{const {error}=await db.from('producer_groups').insert({code:groupCode.trim(),name:groupName.trim()});if(error)throw error;GF(false);GC('');GN('');M('Grup oluşturuldu.');Q(x=>x+1)}catch(e){E(errorMessage(e))}finally{U(false)}}
 if(importOpen&&manage&&privateAccess)return <ProducerImport db={db} groups={groups} close={()=>{IO(false);Q(x=>x+1)}} done={()=>Q(x=>x+1)}/>;
 return <>{canBulk&&batch&&<BulkMilkDocument db={db} ids={batch} close={msg=>{setBatch(null);if(msg){M(msg);setChecked(new Set())}}}/>}{documentTarget&&<MilkDocument db={db} name={documentTarget.full_name} id={documentTarget.id} close={()=>setDocumentTarget(null)}/>}{tool&&<ProducerTools db={db} producer={tool.producer} mode={tool.mode} close={()=>setTool(null)}/>}<div className="pagehead"><div><h1>Müstahsil yönetimi</h1><p>Süt tedarikçileri ve müstahsil kartları</p></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{open&&<button type="button" className="secondary" disabled={busy||!!form||groupForm} onClick={()=>open("Müstahsil haritası")}><MapPin size={16}/> Harita</button>}<button className="secondary" disabled={busy} onClick={()=>Q(x=>x+1)}><RefreshCw size={16}/> Yenile</button>{manage&&privateAccess&&<button className="secondary" disabled={busy||loading} onClick={()=>{IO(true);B(null);QT(null);GF(false);E('');M('')}}>Excel ile aktar</button>}{manage&&<button className="secondary" disabled={busy||loading||!filtered.some(r=>r.is_active)} onClick={()=>openQR(filtered)}>Filtredeki QR etiketleri ({filtered.filter(r=>r.is_active).length})</button>}{groupManage&&<button className="secondary" disabled={busy} onClick={()=>{GF(true);B(null);QT(null);IO(false);E('');M('')}}><FolderPlus size={16}/> Yeni grup</button>}{manage&&<button disabled={busy||loading} onClick={()=>start(blank())}><Plus size={16}/> Yeni müstahsil</button>}</div></div>
 {!form&&error&&<p className="error" role="alert">{error}</p>}{message&&<p role="status" style={{background:'#e2f3ed',padding:12,borderRadius:8}}>{message}</p>}
 {manage&&qrTargets&&<ProducerLabels db={db} targets={qrTargets} close={()=>QT(null)}/>}
 {groupForm&&groupManage&&<form className="panel" style={{marginBottom:20}} onSubmit={e=>{e.preventDefault();void saveGroup()}}><h3>Yeni müstahsil grubu</h3><div className="cards"><label>Grup kodu<input required value={groupCode} onChange={e=>GC(e.target.value)}/></label><label>Grup adı<input required value={groupName} onChange={e=>GN(e.target.value)}/></label></div><button disabled={busy}>Grubu kaydet</button> <button type="button" className="secondary" disabled={busy} onClick={()=>GF(false)}>Vazgeç</button></form>}
 <style>{`
 .producer-pop{width:min(94vw,570px);padding:0;border:none;border-radius:20px;color:var(--erp-text);box-shadow:0 18px 80px #102e3650;max-height:88vh;max-height:88dvh;overflow:hidden}
 .producer-pop::backdrop{background:#052a35a6}
 .producer-pop form{display:flex;flex-direction:column;max-height:88vh;max-height:88dvh}
 .producer-top,.producer-bottom{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px;background:#eff8f6;flex:none}
 .producer-top strong{display:block;overflow-wrap:anywhere;font-size:18px}
 .producer-top button{flex:none}
 .producer-body{padding:0 18px 16px;overflow:auto;overscroll-behavior:contain}
 .producer-body fieldset{min-width:0;margin-top:14px!important}
 .producer-body .cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .producer-body input,.producer-body select{min-width:0;width:100%;font-size:16px}
 .producer-body section small{display:block;margin-top:10px}
 .producer-bottom{justify-content:flex-end;flex-wrap:wrap}
 .producer-bottom .error{width:100%;margin:0}
 @media(max-width:480px){.producer-body .cards{grid-template-columns:1fr}.producer-top,.producer-bottom{padding:12px}.producer-body{padding-inline:12px}.producer-bottom button{width:100%}}
 `}</style>
 <dialog ref={cardDialog} className="producer-pop" aria-labelledby="producer-info-title" onCancel={e=>{e.preventDefault();closeCard()}}>
 {form&&<form onSubmit={e=>{e.preventDefault();if(!locationBusy&&!candidate)void save()}}>
 <div className="producer-top"><div id="producer-info-title"><small>{form.id?'Müstahsil kartı · '+form.account_code:'Müstahsiller'}</small><strong>{form.id?form.full_name:'Yeni müstahsil'}</strong></div><button type="button" className="secondary" disabled={busy||locationBusy} onClick={closeCard}><X size={16}/> Kapat</button></div>
 <div className="producer-body">{form.id&&<section style={{margin:'16px 0',padding:12,border:'1px solid #dce5ec',borderRadius:10}}><h3 style={{marginTop:0}}>Müstahsil konumu</h3><LocationStatus p={form}/>{hasLocation(form)&&<p className="muted" style={{fontSize:13}}>{form.location_saved_at?new Date(form.location_saved_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):''}{form.location_accuracy!=null?' · GPS hassasiyeti '+Math.round(form.location_accuracy)+' m':''}</p>}<div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}><LocationRoute p={form}/>{(manage||canPin)&&form.is_active&&!candidate&&<button type="button" className="secondary" disabled={locationBusy||busy} onClick={()=>void captureLocation(form)}><MapPin size={16}/> {locationBusy?'Konum alınıyor…':hasLocation(form)?'Konumu düzelt':'Konum ekle'}</button>}</div>{candidate?<div style={{background:'#e6f5f1',borderRadius:12,padding:12,marginTop:10}}>
 <b>{form.full_name} · {form.account_code}</b>
 <p>Telefonun bulunduğu yer {hasLocation(form)?'mevcut konumun yerine ':''}kaydedilsin mi?</p>
 <p>GPS hassasiyeti yaklaşık {Math.round(candidate.location_accuracy)} m.</p>
 {candidate.location_accuracy>100&&<p className="error">Hassasiyet düşük. Açık alanda tekrar deneyebilirsiniz.</p>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
 <button type="button" disabled={busy||locationBusy} onClick={()=>void captureLocation(form,true)}>{locationBusy?'Kaydediliyor…':'Konumu kaydet'}</button>
 <button type="button" disabled={busy||locationBusy} className="secondary" onClick={()=>{setCandidate(null);setLocationNotice('')}}>Vazgeç</button>
 </div></div>:(manage||canPin)&&form.is_active&&<small className="muted">Önce telefonun konumu alınır. Onayınızla kaydedilir.</small>}{locationNotice&&<p role="status">{locationNotice}</p>}</section>}<fieldset disabled={busy||!manage} style={{border:0,padding:0,margin:0}}><div className="cards"><label>Hesap kodu<input required value={form.account_code} onChange={e=>B({...form,account_code:e.target.value})}/></label><label>Adı soyadı<input required value={form.full_name} onChange={e=>B({...form,full_name:e.target.value})}/></label><label>Müstahsil grubu<select value={form.group_id??''} onChange={e=>B({...form,group_id:e.target.value||null})}><option value="">Grupsuz</option>{groups.filter(g=>g.is_active||g.id===form.group_id).map(g=><option key={g.id} value={g.id}>{g.name}{g.is_active?'':' (Pasif)'}</option>)}</select></label><label>Durum<select value={form.is_active?'active':'passive'} onChange={e=>B({...form,is_active:e.target.value==='active'})}><option value="active">Aktif</option><option value="passive">Pasif</option></select></label></div>
 {privateAccess&&<><h3>Özel müstahsil bilgileri</h3>{detailError?<p className="error">{detailError}</p>:!detailReady?<p>Bilgiler yükleniyor…</p>:<div className="cards">{fields.map(f=><label key={f.key}>{f.label}<input type={f.type??'text'} inputMode={f.key==='national_id'?'numeric':undefined} maxLength={f.key==='national_id'?11:undefined} value={details[f.key]} onChange={e=>D({...details,[f.key]:e.target.value})}/></label>)}</div>}</>}
 </fieldset></div>
 {manage&&<div className="producer-bottom">{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy||locationBusy||!!candidate||(privateAccess&&!detailReady)}><Save size={16}/> {busy?'Kaydediliyor…':'Kartı kaydet'}</button></div>}
 </form>}</dialog>
 <div className="cards">{[{name:'Görülebilen müstahsil',v:rows.length},{name:'Aktif müstahsil',v:rows.filter(r=>r.is_active).length},{name:'Pasif müstahsil',v:rows.filter(r=>!r.is_active).length}].map(c=><section key={c.name} className="panel"><Users size={20}/><p className="muted">{c.name}</p><strong style={{fontSize:26}}>{loading||error&&rows.length===0?'—':c.v}</strong></section>)}</div>
 <section className="panel"><div className="cards"><VoiceSearch onText={text=>{S(text);P(0)}}><label><span><Search size={15}/> Müstahsil ara</span><input placeholder="Ad, soyad veya hesap kodu" value={search} onChange={e=>{S(e.target.value);P(0)}}/></label></VoiceSearch><label>Grup<select value={group} onChange={e=>{F(e.target.value);P(0)}}><option value="">Tüm gruplar</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>Durum<select value={status} onChange={e=>{T(e.target.value);P(0)}}><option value="all">Tümü</option><option value="active">Aktif</option><option value="passive">Pasif</option></select></label></div>{loading&&!rows.length?<p>Yükleniyor…</p>:<>{canSelect&&<div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center',padding:'14px 0'}}>
 <b>{selectedIds.length} kişi seçildi</b>
 {manage&&<button disabled={busy||!qrSelected.length} onClick={()=>openQR(qrSelected)}>Seçilenlerin QR kodları ({qrSelected.length})</button>}
 {canBulk&&<button disabled={busy||!selectedIds.length} onClick={()=>{M('');setBatch(selectedIds)}}>Toplu belge türü</button>}
 {manage&&selectedIds.length>qrSelected.length&&<small>Pasif müstahsiller QR çıktısına dahil edilmez.</small>}
 <button className="secondary" disabled={busy||!filtered.length} onClick={()=>toggleRows(filtered,true)}>Filtredekileri seç ({filtered.length})</button>
 <button className="secondary" disabled={!selectedIds.length} onClick={()=>setChecked(new Set())}>Seçimi temizle</button>
 {outside>0&&<small role="status" style={{color:'#92400e'}}>Filtre dışında seçili {outside} kişi de işleme dahil.</small>}</div>}
 <div className="tablewrap"><table><thead><tr>{canSelect&&<th><label style={{display:'flex',alignItems:'center'}}><input type="checkbox" style={boxStyle} disabled={busy||!visiblePage.length} checked={!!visiblePage.length&&selectedHere===visiblePage.length} ref={el=>{if(el)el.indeterminate=selectedHere>0&&selectedHere<visiblePage.length}} onChange={e=>toggleRows(visiblePage,e.target.checked)}/>Bu sayfa</label></th>}{['Hesap kodu','Adı soyadı / Baba adı','Grup','Durum','Konum','İşlem'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visiblePage.map(r=><tr key={r.id} style={canSelect&&checked.has(r.id)?{background:'#e3f6ef'}:undefined}>{canSelect&&<td><input type="checkbox" aria-label={r.full_name+' · '+r.account_code+' seç'} style={boxStyle} checked={checked.has(r.id)} disabled={busy} onChange={e=>toggleRows([r],e.target.checked)}/></td>}<td>{r.account_code}</td><td>{r.full_name}<div className="muted" style={{fontSize:12}}>Baba: {r.father_name||'—'}</div></td><td>{groups.find(g=>g.id===r.group_id)?.name??'—'}</td><td>{r.is_active?'Aktif':'Pasif'}</td><td><LocationStatus p={r}/><div style={{marginTop:4}}><LocationRoute p={r} small/></div></td><td><button className="secondary" disabled={busy||loading} onClick={()=>start(r)}>{manage?'Düzenle':'Görüntüle'}</button>{manage&&r.is_active&&<button className="secondary" style={{marginLeft:6}} disabled={busy} onClick={()=>openQR([r])}>QR</button>}{permissions.includes('accounts.manage')&&<button className="secondary" disabled={busy} onClick={()=>setDocumentTarget(r)}>Belge türü</button>}{manage&&permissions.includes('users.manage')&&permissions.includes('roles.manage')&&<button className="secondary" disabled={busy} onClick={()=>setTool({producer:r,mode:'access'})}>Müstahsil girişi</button>}{r.is_active&&permissions.includes('quality.manage')&&<button className="secondary" disabled={busy} onClick={()=>setTool({producer:r,mode:'sample'})}>Analiz gir</button>}</td></tr>)}</tbody></table></div>{!filtered.length&&<p>Kayıt bulunamadı.</p>}<div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:16,gap:8}}><button className="secondary" disabled={current===0} onClick={()=>P(current-1)}>Önceki</button><small>{filtered.length} kayıt · {current+1}/{pages}</small><button className="secondary" disabled={current+1>=pages} onClick={()=>P(current+1)}>Sonraki</button></div></>}</section></>
}
