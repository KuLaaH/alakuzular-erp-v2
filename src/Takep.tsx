import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type Item={id:string;name:string;code:string;liters:number;gross:number;pending:number;limit:number;amount:number|null;date:string|null;stale:boolean};
const tl=(v:number)=>Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
function parseTL(value:string){
 const s=value.trim().replace(/\s*TL$/i,'').trim();
 if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(s)&&!/^\d+\.\d{1,2}$/.test(s))return NaN;
 const n=Number(/^\d+\.\d{1,2}$/.test(s)?s:s.replace(/\./g,'').replace(',','.'));
 return Number.isSafeInteger(Math.round(n*100))&&n>0?n:NaN
}
export default function Takep({db,month,close}:{db:SupabaseClient;month:string;close:()=>void}){
 const [rows,R]=useState<Item[]>([]),[version,V]=useState(0),[q,Q]=useState(''),[err,E]=useState(''),[busy,B]=useState(true),[target,T]=useState<Item|null>(null),[value,A]=useState(''),[day,D]=useState(''),[status,S]=useState(''),[notice,N]=useState('');
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false);
 const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
 useEffect(()=>{ref.current?.showModal()},[]);
 useEffect(()=>{let live=true;B(true);R([]);E('');
 void (async()=>{try{const {data,error}=await db.rpc('takep_review',{p_month:month+'-01'});if(error)throw Error(error.message);if(live)R(data??[])}catch(e){if(live)E(e instanceof Error?e.message:'Liste alınamadı.')}finally{if(live)B(false)}})();
 return()=>{live=false}},[db,month,version]);
 const input=parseTL(value);
 const amount=status==='none'?0:status==='debt'&&target?Math.min(input,Number(target.limit)):status==='yes'?input:NaN;
 const valid=!!target&&day.slice(0,7)===month&&day<=today&&(status==='none'||amount>0)&&amount<=target.limit;
 async function save(){
 if(!target||!valid||lock.current)return;
 if(!window.confirm(target.name+' · '+day+'\n'+(amount>0?tl(amount)+' Bağ-Kur kesintisi cari hesaptan düşülsün mü?':'Kesinti gerekmediği kaydedilsin mi?')+'\nTAKEP sonucunu ve önceki kayıtları kontrol edin.'))return;
 lock.current=true;B(true);E('');
 try{
 const {data,error}=await db.rpc('record_takep_check',{p_id:target.id,p_month:month+'-01',p_date:day,p_gross:target.gross,p_liters:target.liters,p_amount:amount});
 if(error||data!==true)throw Error(error?.message||'İşlem doğrulanamadı.');
 N(target.name+' · '+(amount>0?tl(amount)+' kesinti kaydedildi.':'Kesinti yok olarak kaydedildi.'));T(null);V(v=>v+1)
 }catch(e){E(e instanceof Error?e.message:'Kaydı listeden kontrol edin.')}finally{B(false);lock.current=false}
 }
 return <dialog ref={ref} style={{border:0,borderRadius:16,color:'#142d46',width:'min(96vw,680px)',maxHeight:'92dvh',padding:18}} onCancel={e=>{e.preventDefault();if(!lock.current)close()}}>
 <div className="pagehead"><h2>Bağ-Kur kontrolü · {month}</h2><button className="secondary" disabled={busy} onClick={close}>Kapat</button></div>
 <p>SGK sorgusu manueldir. Bu ekran TAKEP’e bildirim veya ödeme göndermez.</p>
 <a href="https://uyg.sgk.gov.tr/TAKEP/Welcome.do" target="_blank" rel="noopener noreferrer">SGK TAKEP’i aç ↗</a>
 {notice&&<p role="status">{notice}</p>}{err&&<p className="error" role="alert">{err}</p>}
 {busy?<p>İşleniyor…</p>:target?<div style={{display:'grid',gap:12,marginTop:15}}>
 <b>{target.name} · {target.code}</b><span>{target.liters} L · Brüt {tl(target.gross)} · %2 üst sınır {tl(target.limit)}</span>
 <small>Ayın tamamı için tek kesinti girin. Avans üzerinden ayrıca kesinti yapmayın. TAKEP’te ürün alım bedelinin aylık brüt tutarla aynı olduğunu kontrol edin.</small>
 <label>İşlem tarihi<input type="date" value={day} min={month+'-01'} max={today} onChange={e=>D(e.target.value)}/></label>
 <label>TAKEP sonucu<select value={status} onChange={e=>{S(e.target.value);A('')}}><option value="">Seçin</option><option value="none">Kesinti gerekmiyor</option><option value="yes">Net kesinti tutarını gir</option><option value="debt">Borç tutarından hesapla</option></select></label>
 {status==='debt'&&<><label>TAKEP borç tutarı (TL)<input inputMode="decimal" value={value} onChange={e=>A(e.target.value)}/></label>
 <small>Borç tutarı ile aylık brüt bedelin %2’sinden düşük olanı kullanılır. Borç tutarı kaydedilmez.</small>
 {amount>0&&<b>Net kesinti {tl(amount)} · TAKEP’teki net tutarla karşılaştırın.</b>}</>}
 {value.trim()&&!Number.isFinite(input)&&<span role="alert">Geçerli bir tutar girin. Örnek 1.250,50</span>}
 {status==='yes'&&<><label>TAKEP net kesinti tutarı (TL)<input inputMode="decimal" value={value} onChange={e=>A(e.target.value)}/></label>{amount>target.limit&&<p className="error">Aylık üst sınır aşılıyor.</p>}</>}
 <button disabled={!valid} onClick={()=>void save()}>{amount===0?'Sonucu kaydet':'Kesintiyi cari hesaba işle'}</button><button className="secondary" onClick={()=>{T(null);E('')}}>Listeye dön</button></div>:<>
 <p>Tüm gruplar · {rows.length} kişi · Kontrol bekleyen {rows.filter(r=>r.amount==null||r.stale).length} · İşlenen {tl(rows.reduce((sum,r)=>sum+Number(r.amount??0),0))}</p>
 <input type="search" placeholder="Ad veya cari kod" value={q} onChange={e=>Q(e.target.value)}/>
 {rows.filter(r=>(r.name+' '+r.code).toLocaleLowerCase('tr').includes(q.trim().toLocaleLowerCase('tr'))).map(r=><div key={r.id} style={{padding:'14px 0',borderBottom:'1px solid #d4dddd'}}>
 <b>{r.name} · {r.code}</b><p>{r.liters} L · Brüt {tl(r.gross)} · %2 üst sınır {tl(r.limit)}</p>
 <p>{r.amount==null?'Sorgu bekliyor':r.date+' · '+(r.amount>0?tl(r.amount)+' kesildi':'Kesinti gerekmiyor')}</p>
 {r.stale&&<p className="error">Süt veya fiyat değişti. Önceki işlemi kontrol edin.</p>}
 {r.pending>0?<small>Fiyatı eksik kayıt var.</small>:!r.amount&&<button className="secondary" onClick={()=>{T(r);A('');S('');N('');D(today.startsWith(month)?today:'')}}>TAKEP sonucu gir</button>}
 </div>)}</>}</dialog>
}