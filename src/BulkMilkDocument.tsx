import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {docNames,type Amounts} from './MilkDocument';
type Kind=keyof typeof docNames;
type Row={id:string;name:string;code:string;active:boolean;kind:Kind;next:string|null;old:Amounts;new:Amounts};
type Preview={rows:Row[];changed:number;saved:boolean};
const money=(n:number)=>n.toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
const net=(a:Amounts)=>Math.round((Number(a.gross)+Number(a.delta))*100)/100;
export default function BulkMilkDocument({db,ids,close}:{db:SupabaseClient;ids:string[];close:(message?:string)=>void}){
 const current=new Date(Date.now()-7200000).toISOString().slice(0,7);
 const [month,M]=useState(current),[kind,K]=useState<Kind|''>(''),[preview,P]=useState<Preview|null>(null),[busy,B]=useState(false),[error,E]=useState('');
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false);
 useEffect(()=>{ref.current?.showModal()},[]);
 async function run(){
   if(lock.current||!kind||!month)return;
   lock.current=true;B(true);E('');
   try{
     const {data,error}=await db.rpc('bulk_milk_document_rules',{p_ids:ids,p_start:month+'-01',p_kind:kind,p_expected:preview?.rows??null});
     if(error)throw Error(error.message);
     const result=data as Preview;
     if(!result||result.rows.length!==ids.length||result.saved!==!!preview)throw Error('Sonuç doğrulanamadı. Yeniden önizleyin.');
     if(result.saved){close(result.changed+' müstahsilin belge türü güncellendi.');return}
     P(result);
   }catch(e){P(null);E(e instanceof Error?e.message:'Bağlantıyı kontrol edin ve yeniden önizleyin.')}
   finally{B(false);lock.current=false}
 }
 const rows=preview?.rows??[];
 const total=(key:'old'|'new')=>money(rows.reduce((s,r)=>s+net(r[key]),0));
 return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close()}} style={{width:'min(96vw,620px)',padding:18,border:0,borderRadius:16,color:'#142d46',maxHeight:'92dvh'}}>
 <h2>Toplu belge türü · {ids.length} kişi</h2>
 <label>Başlangıç ayı<input type="month" min="2000-01" max={current} disabled={busy} value={month} onChange={e=>{M(e.target.value);P(null);E('')}}/></label>
 <label style={{marginTop:12}}>Yeni belge türü<select disabled={busy} value={kind} onChange={e=>{K(e.target.value as Kind);P(null);E('')}}>
 <option value="">Seçin</option><option value="RECEIPT">Müstahsil makbuzu · %1 stopaj ve ‰2 borsa</option><option value="INVOICE">Fatura · +%1 KDV</option><option value="NONE">Belge türünü kaldır · Brüt tutar</option></select></label>
 <p className="muted">Seçilen ayın tamamı ve sonraki aylar etkilenir. Daha ileri bir ayda tanımlanan yöntem korunur.</p>
 {preview&&<><strong>{preview.changed} kişi değişecek · {rows.length-preview.changed} kişi aynı kalacak</strong>
 <p>{month} net hakediş toplamı <b>{total('old')} → {total('new')}</b></p>
 <div style={{maxHeight:'34dvh',overflowY:'auto',background:'#eef6f5',borderRadius:10,padding:'0 12px'}}>
 {rows.map(r=><div key={r.id} style={{borderBottom:'1px solid #ccdcda',padding:'10px 0'}}>
 <b>{r.name} · {r.code}{!r.active?' (Pasif)':''}</b>
 <div>{docNames[r.kind]} {r.kind===kind?' · Aynı kalacak':' → '+docNames[r.new.doc]}</div>
 <div>{money(net(r.old))} → {money(net(r.new))}</div>
 {r.next&&<small>{r.next.slice(0,7)} ve sonrası korunacak.</small>}
 </div>)}</div><p className="muted">Ödeme, avans ve devir bu toplama dahil değildir.</p></>}
 {error&&<p role="alert" className="error">{error}</p>}
 <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
 <button disabled={busy||!kind||!month||month>current||month<'2000-01'||preview?.changed===0} onClick={()=>void run()}>{busy?'İşleniyor…':preview?preview.changed+' kişi için kaydet':'Önizle'}</button>
 <button className="secondary" disabled={busy} onClick={()=>close()}>Vazgeç</button></div></dialog>
}