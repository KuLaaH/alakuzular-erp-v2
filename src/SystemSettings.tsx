import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type Settings={company_name:string;timezone:string;morning_shift_start:string;evening_shift_start:string;production_delay_days:number;yield_warning_ratio:number;delivery_warning_percent:number;tank_warning_percent:number;updated_at:string};
type Draft={name:string;yield:string;delivery:string;tank:string};
const parse=(s:string)=>/^\d+(?:[.,]\d{1,2})?$/.test(s.trim())?Number(s.trim().replace(',','.')):NaN;
export default function SystemSettings({db,permissions}:{db:SupabaseClient;permissions:string[]}){
 const [original,O]=useState<Settings|null>(null),[draft,D]=useState<Draft|null>(null),[reload,R]=useState(0),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('');
 const lock=useRef(false),allowed=permissions.includes('settings.manage');
 useEffect(()=>{let live=true;O(null);D(null);E('');void(async()=>{try{const r=await db.from('system_settings').select('company_name,timezone,morning_shift_start,evening_shift_start,production_delay_days,yield_warning_ratio,delivery_warning_percent,tank_warning_percent,updated_at').eq('id',1).single();if(r.error||!r.data)throw Error(r.error?.message??'Ayarlar bulunamadı.');if(live){const v=r.data as Settings;O(v);D({name:v.company_name,yield:String(v.yield_warning_ratio),delivery:String(v.delivery_warning_percent),tank:String(v.tank_warning_percent)})}}catch(e){if(live)E(e instanceof Error?e.message:'Ayarlar okunamadı.')}})();return()=>{live=false}},[db,reload]);
 function edit(v:Partial<Draft>){if(draft&&!busy){D({...draft,...v});N('')}}
 const y=parse(draft?.yield??''),d=parse(draft?.delivery??''),t=parse(draft?.tank??'');
 const valid=!!draft&&!!draft.name.trim()&&draft.name.trim().length<=150&&y>0&&y<=100&&d>=0&&d<=100&&Number.isInteger(t)&&t>=50&&t<=100;
 const changed=!!original&&!!draft&&(draft.name.trim()!==original.company_name||y!==Number(original.yield_warning_ratio)||d!==Number(original.delivery_warning_percent)||t!==Number(original.tank_warning_percent));
 async function save(){if(!allowed||!original||!draft||!valid||!changed||lock.current)return;lock.current=true;B(true);E('');N('');try{const r=await db.rpc('update_operational_settings',{p_expected_updated_at:original.updated_at,p_company_name:draft.name.trim(),p_yield_warning_ratio:y,p_delivery_warning_percent:d,p_tank_warning_percent:t});if(r.error||!r.data)throw Error(r.error?.message??'Kayıt doğrulanamadı.');N('Ayarlar kaydedildi.');R(x=>x+1)}catch(e){E((e instanceof Error?e.message:'Kayıt başarısız.')+' Yenileyip mevcut değerleri kontrol edin.')}finally{B(false);lock.current=false}}
 return <><div className="pagehead"><h1>Sistem ayarları</h1><button className="secondary" disabled={busy} onClick={()=>{N('');R(x=>x+1)}}>Yenile</button></div>{error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!original||!draft?<p>{error?'Ayarlar alınamadı.':'Ayarlar yükleniyor…'}</p>:<><section className="panel"><h2>İşletme bilgileri ve uyarılar</h2><fieldset disabled={!allowed||busy} style={{border:0,padding:0,margin:0}}><label>Şirket adı<input value={draft.name} maxLength={150} onChange={e=>edit({name:e.target.value})}/></label><label>Randıman uyarı sınırı (L/kg)<input inputMode="decimal" value={draft.yield} onChange={e=>edit({yield:e.target.value})}/></label><p className="muted">Sınırın üzerinde süt tüketimi yönetici panelinde uyarı oluşturur.</p><label>Tank doluluk uyarısı (%)<input inputMode="numeric" value={draft.tank} onChange={e=>edit({tank:e.target.value})}/></label><p className="muted">50–100 arasında tam sayı. Kapasiteyi değiştirmez.</p><label>Kantar farkı uyarı sınırı (%)<input inputMode="decimal" value={draft.delivery} onChange={e=>edit({delivery:e.target.value})}/></label><p className="muted">0–100 arası. Bu değer uyarı içindir; teslimat onay kurallarını değiştirmez.</p></fieldset><button disabled={!allowed||!valid||!changed||busy} onClick={()=>void save()}>AYARLARI KAYDET</button><p className="muted">Son güncelleme: {new Date(original.updated_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})}</p></section>{allowed&&<MilkWhatsApp db={db}/>}<section className="panel"><h2>Sabit iş kuralları</h2><p>Sabah başlangıcı: <b>{original.morning_shift_start.slice(0,5)}</b></p><p>Akşam başlangıcı: <b>{original.evening_shift_start.slice(0,5)}</b></p><p>Planlanan dolum: <b>{original.production_delay_days} gün sonra, aynı vardiya</b></p><p>Saat dilimi: <b>{original.timezone}</b></p><p className="muted">Bu kurallar geçmiş iş günlerini korumak için düzenlenemez.</p></section></>}</>
}

type Preview={code:string;day:string;shift:string;liters:number;due:string};
function MilkWhatsApp({db}:{db:SupabaseClient}){
 const [saved,S]=useState(0),[minutes,M]=useState(''),[items,I]=useState<Preview[]>([]),[busy,B]=useState(false),[info,N]=useState(''),[hidden,H]=useState(false);
 async function load(value:number|null){
 B(true);N('');
 try{
 const {data,error}=await db.rpc('milk_wa_settings',{p_minutes:value});
 if(error?.message==='Yetki gerekli'){H(true);return}
 if(error||!data)throw Error();
 S(data.minutes);M(String(data.minutes));I(data.items);
 if(value!==null)N('Bekleme süresi kaydedildi.');
 }catch{N('Ayar doğrulanamadı. Yenileyip tekrar deneyin.')}finally{B(false)}
 }
 useEffect(()=>{void load(null)},[db]);
 if(hidden)return null;
 const n=Number(minutes);
 return <section className="panel"><h2>WhatsApp süt bildirimleri</h2>
 <WaControls db={db}/>
 <label>Bekleme süresi (dakika)<input type="number" min="1" max="180" step="1" inputMode="numeric" value={minutes} disabled={busy||!saved} onChange={e=>M(e.target.value)}/></label>
 <p className="muted">1–180 dakika. Her süt kaydı sisteme ulaştığında süre başlar. Litre düzeltilirse yeniden başlar. İptal edilen kayıtlar kaldırılır. Süre değişikliği mevcut önizlemelere de uygulanır.</p>
 <button type="button" disabled={busy||!saved||n===saved||!Number.isInteger(n)||n<1||n>180} onClick={()=>void load(n)}>Süreyi kaydet</button>
 {' '}<button type="button" className="secondary" disabled={busy} onClick={()=>void load(null)}>Yenile</button>
 <p role="status">{busy?'Güncelleniyor…':info}</p>
 <h3>Mesaj örnekleri</h3><p>Alakuzular Gıda · 24.12.2026 sabah süt alımınız 85 L.</p><p>Alakuzular Gıda · 24.12.2026 akşam süt alımınız 65 L. Günün toplamı 150 L.</p>
 <details><summary>Son 24 saat · En son 20 önizleme</summary>
 {!items.length&&<p>Henüz yeni kayıt yok.</p>}
 {items.map((x,i)=><p key={i}><b>{x.code}</b> · {x.day.split('-').reverse().join('.')} · {x.shift==='MORNING'?'Sabah':'Akşam'} · {x.liters} L<br/>Planlanan saat · {new Date(x.due).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})}</p>)}</details>
 </section>
}

type WaPerson={id:string;name:string;code:string;last:string|null;ok:boolean}
function WaControls({db}:{db:SupabaseClient}){
 const [data,set]=useState<{ready:boolean;enabled:boolean;people:WaPerson[];issues:number}|null>(null)
 const [busy,wait]=useState(false),[error,report]=useState(''),[search,find]=useState('')
 async function sync(person?:WaPerson,turn:boolean|null=null){
  if(person&&!person.ok&&!window.confirm(person.name+' WhatsApp üzerinden süt bildirimi almayı kabul etti mi?'))return
  if(turn&&!window.confirm('İzinli müstahsiller için yeni süt kayıtlarının otomatik gönderimi açılsın mı?'))return
  wait(true);report('')
  try{
   const res=await db.rpc('wa_controls',{pid:person?.id??null,allowed:person?!person.ok:null,turn_on:turn})
   if(res.error||!res.data)throw Error()
   set(res.data)
  }catch{report('Gönderim ayarları doğrulanamadı. Yönetici yetkisini ve bağlantıyı kontrol edin.')}
  finally{wait(false)}
 }
 useEffect(()=>{void sync()},[db])
 return <div>
 {error&&<p role="alert">{error}</p>}
 {data&&<>
 <p><strong>{data.enabled?'Otomatik gönderim açık':data.ready?'Bağlantı hazır · Gönderim kapalı':'Meta bağlantısı bekleniyor · Gönderim kapalı'}</strong></p>
 <p>Yalnızca etkinleştirmeden ve izin kaydından sonra alınan sütler için mesaj hazırlanır. Önizlemeler sonradan gönderilmez.</p>
 <button type="button" disabled={busy||!data.ready} onClick={()=>void sync(undefined,!data.enabled)}>{data.enabled?'Otomatik gönderimi kapat':'Otomatik gönderimi aç'}</button>
 {data.issues>0&&<p role="alert">Kontrol gereken gönderim sayısı · {data.issues}</p>}
 <details><summary>Müstahsil izinleri · {data.people.filter(p=>p.ok).length} / {data.people.length}</summary>
 <p>Yalnızca izin veren kişileri açın. Telefon numarası değişirse yeniden izin kaydedin.</p>
 <input placeholder="Ad veya cari kod ara" value={search} onChange={e=>find(e.target.value)}/>
 <div style={{maxHeight:'45vh',overflowY:'auto'}}>
 {data.people.filter(p=>(p.name+' '+p.code).toLocaleLowerCase('tr').includes(search.trim().toLocaleLowerCase('tr'))).map(p=><div key={p.id} style={{padding:'12px 0',borderBottom:'1px solid #dde6e5'}}>
 <strong>{p.name}</strong> · {p.code} · {p.last?'•••• '+p.last:'Cep telefonu eksik veya geçersiz'}
 {p.last&&<div><button className="secondary" type="button" disabled={busy} onClick={()=>void sync(p)}>{p.ok?'İzni kaldır':'İzin kaydet'}</button></div>}
 </div>)}</div></details></>}
 <button type="button" className="secondary" disabled={busy} onClick={()=>void sync()}>{busy?'Kontrol ediliyor…':'Bağlantıyı ve izinleri yenile'}</button>
 </div>
}
