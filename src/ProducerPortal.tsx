import type {Amounts} from './MilkDocument';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import * as QRCode from 'qrcode';
import {Droplet,FlaskConical,Wallet,QrCode,Home,ChartNoAxesCombined,Bell,User,ChevronLeft,ChevronRight,RefreshCw} from 'lucide-react';

const styles=`
*{box-sizing:border-box}:host{display:block;margin:0;background:#e6f1ef;color:#173e40;font:15px Arial,sans-serif;font-variant-numeric:tabular-nums}#app{max-width:580px;margin:auto;background:#f4f8f7;min-height:100dvh;padding-bottom:calc(90px + env(safe-area-inset-bottom))}header{background:linear-gradient(115deg,#075953,#108378);color:white;position:relative;overflow:hidden;border-radius:0 0 26px 26px;padding:18px 20px 0}button{cursor:pointer;border:0;font:inherit;background:none;color:inherit;padding:0;touch-action:manipulation}button:active{transform:scale(.97)}.row,nav,.brand,.tabs{display:flex;align-items:center;justify-content:space-between;gap:6px}.brand{font-size:19px;letter-spacing:-.7px;font-weight:bold}i{display:inline-grid;place-items:center;vertical-align:middle}svg{display:block}small,.note{font-size:13px;color:#567170;line-height:1.5}.badge{border-radius:20px;background:#ffffff21;font-size:12px;padding:6px 11px;letter-spacing:0;font-weight:500}header button{height:38px;width:38px;border:1px solid #ffffff50;border-radius:50%;background:#ffffff13}.hero{height:167px;position:relative;padding-top:19px;z-index:1}.hero small{color:#d2efea}.total{font-weight:bold;font-size:41px;letter-spacing:-1.8px;margin:6px 0}.total span{font-size:24px}.land{position:absolute;right:0;bottom:0;width:60%;height:166px}.wrap{padding:0 15px}.actions{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:15px 0 22px}.actions button,.card{background:white;border:1px solid #e4edea;border-radius:17px;box-shadow:0 3px 8px #143f3805}.actions button{font-size:12px;font-weight:bold;padding:13px 0;white-space:nowrap}.actions i{display:grid;width:42px;height:42px;background:#dbf5ec;color:#087665;border-radius:14px;margin:0 auto 9px}.actions button:nth-child(2) i{background:#e7f0ff;color:#3164a6}.actions button:nth-child(3) i{background:#fff0db;color:#a55c11}.actions button:last-child i{background:#f0eafd;color:#7654ae}h2{font-size:18px;letter-spacing:-.45px;margin:0}h3{font-size:16px;margin:0 0 10px}.link{font-size:13px;font-weight:bold;color:#007469;min-height:36px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:12px 8px;text-align:right}td:first-child,th:first-child{text-align:left;padding-left:14px}td:last-child,th:last-child{padding-right:14px;font-weight:bold;color:#006c62}th{background:#e0f2ee;font-size:12px;color:#446761}td{border-top:1px solid #edf2f0}tbody tr:first-child td{border:0}tfoot{background:#f1f8f6;font-weight:bold}.card{overflow:hidden;margin:9px 0 15px}.pad{padding:17px}.pad .row{padding:12px 0;border-bottom:1px solid #edf2f0}.pad .row:last-child{border:0}.pad strong{font-size:22px;display:block;margin:6px 0;color:#007064}nav{position:fixed;bottom:0;background:white;border-top:1px solid #e3ebe8;width:min(100%,580px);padding:10px 5px calc(10px + env(safe-area-inset-bottom));z-index:5}nav button{font-size:12px;color:#647b7b;flex:1;min-height:46px}nav i{display:grid;margin:0 auto 5px}nav .on{color:#007369;font-weight:bold}.top{padding:15px 0;display:flex;align-items:center;gap:12px}.top button{width:40px;height:40px;background:white;border-radius:14px}.tabs{background:#deeae7;padding:4px;border-radius:14px;margin-bottom:14px}.tabs button{flex:1;padding:11px 0;border-radius:11px;font-size:14px}.tabs .on{background:white;color:#006f65;font-weight:bold}.bars{display:flex;align-items:end;height:170px;gap:5px;margin:16px 0}.bars div{flex:1;text-align:center;font-size:12px}.bars b{display:block;background:#28a594;border-radius:5px;margin:6px auto;width:76%}.actions button,.link,nav button{min-width:0}p{line-height:1.5}.note{text-align:center;margin:12px 0}details{padding:16px}summary{cursor:pointer;font-weight:bold}summary small{display:block;margin:6px 0 0 16px}@media(max-width:360px){.actions button{font-size:11px}.wrap{padding:0 9px}td,th{padding:12px 5px}.land{width:54%}header{padding-inline:13px}}
 
button:disabled{opacity:.35;cursor:default}.top{gap:6px}.row b{text-align:right}nav{left:50%;transform:translateX(-50%)}.hero h2{max-width:70%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hero .total{font-size:34px}.pad{overflow-wrap:anywhere} .bars div{font-size:10px;min-width:0}.tabs{margin-top:10px}.pad summary{font-size:14px}.link{padding:6px}td,th{white-space:nowrap}table{font-size:clamp(11px,3.4vw,15px)}.card{overflow-x:auto}
`;
const land=`<svg class="land" viewBox="0 0 230 166" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"><circle cx="170" cy="72" r="39" fill="#ffd78b"/><path fill="#72c9b8" d="M0 132Q58 109 101 81T230 70V166H0"/><path fill="#42ac93" d="M0 166Q72 76 230 86V166"/><path fill="#a6d995" d="M0 166Q105 99 230 105V166"/><g fill="#155d53"><path id="t" d="M66 118Q55 113 67 76Q79 113 66 118v9h-2z"/><use href="#t" x="15" y="-7"/><use href="#t" x="135" y="-18"/><use href="#t" x="149" y="-10"/></g><path fill="#f5e6c8" d="M106 125V93l21-18 21 18v32z"/><path fill="#efd3ab" d="M148 93h43v32h-43z"/><path fill="#d67848" d="M99 96l28-26h44l26 26h-51l-19-18-20 18z"/><path fill="#1b625b" d="M118 125v-23h18v23M156 101h9v10h-9zM174 101h9v10h-9z"/><path fill="#fff" d="M124 88h6v7h-6z"/><path fill="#65b57b" d="M0 166Q69 96 230 133V166"/><path fill="#298668" d="M60 166Q146 111 230 111V166"/><path fill="#bfdb89" d="M230 137Q174 135 116 166H98Q139 131 230 134"/><path fill="#155f57" d="M138 166Q171 144 230 145V166"/><path d="M65 47q6-4 10 2 3-7 10-6M91 31q4-3 8 1 3-5 8-4" stroke="#ccf1e9" fill="none" stroke-width="2"/></svg>`
type Milk={day:string;morning:number|null;evening:number|null};
type Sample={sample_date:string;shift:string;fat:number|null;protein:number|null;ph:number|null;conductivity:number|null;antibiotic:string|null};
type Account={document?:Amounts;balance:number;average:number|null;pending:number;opening:number;earnings:number;movements:{date:string;type:string;method:string;amount:number}[]};
type Notice={id:string;day:string;shift:string;before:number;after:number;at:string;unread:boolean};
type Data={corrections?:Notice[];prices:{day:string;shift:string;price:number|null}[];name:string;code:string;today:string;month:string;qr:string;milk:Milk[];samples:Sample[];account:Account};
const keys=['Ana sayfa','İstatistik','Bildirimler','Profil','Sütlerim','Analizler','Cari hesap','QR kartım'];
const labels:Record<string,string>={PAYMENT:'Ödeme',ADVANCE:'Avans',OPENING_CREDIT:'Açılış alacağı',OPENING_DEBIT:'Açılış borcu',OTHER_CREDIT:'Diğer alacak',OTHER_DEBIT:'Diğer borç',TAKEP:'Bağ-Kur kesintisi',CASH:'Nakit',BANK_TRANSFER:'Havale / EFT',CHEQUE:'Çek',OTHER:'Diğer'};
const icons=[Home,ChartNoAxesCombined,Bell,User,Droplet,FlaskConical,Wallet,QrCode];
const fmt=(v:number)=>v.toLocaleString('tr-TR',{maximumFractionDigits:3});
const money=(v:number)=>v.toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
const liter=(v:number|null)=>v==null?'—':fmt(v)+' L';
const date=(s:string)=>new Date(s+'T12:00:00Z');
const short=(s:string)=>date(s).toLocaleDateString('tr-TR',{day:'numeric',month:'short',timeZone:'UTC'});
const sum=(a:Milk[],key:'morning'|'evening')=>a.reduce((v,x)=>v+(x[key]??0),0);
const total=(a:Milk[])=>sum(a,'morning')+sum(a,'evening');
function line(k:string,v:string){return <div className="row"><span>{k}</span><b>{v}</b></div>}
function table(rows:Milk[]){return <div className="card"><table><thead><tr><th>Tarih</th><th>Sabah</th><th>Akşam</th><th>Toplam</th></tr></thead><tbody>{rows.map(x=><tr key={x.day}><td>{short(x.day)}</td><td>{liter(x.morning)}</td><td>{liter(x.evening)}</td><td>{liter(total([x]))}</td></tr>)}</tbody><tfoot><tr><td>Toplam</td><td>{liter(sum(rows,'morning'))}</td><td>{liter(sum(rows,'evening'))}</td><td>{liter(total(rows))}</td></tr></tfoot></table></div>}
export default function ProducerPortal({db}:{db:SupabaseClient}){
 const [host,H]=useState<ShadowRoot|null>(null);
 const [reading,setReading]=useState(''),[readError,setReadError]=useState('');
 async function markRead(id:string){
   if(reading)return;
   setReading(id);setReadError('');
   try{
     const result=await db.rpc('read_milk_notice',{p_id:id});
     if(result.error||result.data!==true)throw Error();
     S(old=>old?{...old,corrections:old.corrections?.map(n=>n.id===id?{...n,unread:false}:n)}:old);
     R(x=>x+1);
   }catch{setReadError('Okundu bilgisi kaydedilemedi. Tekrar deneyin.')}
   finally{setReading('')}
 }
 const [page,P]=useState(0),[days,D]=useState(0),[month,M]=useState(''),[reload,R]=useState(0);
 const [data,S]=useState<Data|null>(null),[error,E]=useState(''),[busy,B]=useState(false),[qr,Q]=useState('');
 const unread=data?.corrections?.filter(x=>x.unread).length??0;
 useEffect(()=>{
  let live=true,running=false;
  async function load(){
    if(running)return;running=true;B(true);
    try{
     const r=await db.rpc('my_milk_portal',{p_month:month||null});
     if(!live)return;
     if(r.error||!r.data){S(null);E(r.error?.code==='P0001'?r.error.message:'Bilgiler alınamadı. Bağlantınızı kontrol edin.');return}
     S(r.data as Data);E('');
    }catch{if(live){S(null);E('Bağlantınızı kontrol edin.')}}
    finally{running=false;if(live)B(false)}
  }
  const refresh=()=>{if(!document.hidden)void load()};
  void load();const timer=setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[db,month,reload]);
 useEffect(()=>{let live=true;Q('');if(page===7&&data?.qr)void QRCode.toDataURL(data.qr,{width:720,margin:4}).then(v=>{if(live)Q(v)}).catch(()=>{if(live)Q('error')});return()=>{live=false}},[page,data?.qr]);
 function go(n:number){if(n===0&&month){M('');S(null)}P(n);D(0);window.scrollTo(0,0)}
 function button(n:number){const Icon=icons[n];return <button key={n} className={page===n?'on':''} onClick={()=>go(n)}><i style={{position:'relative'}}><Icon size={22}/>{n===2&&unread>0&&<b aria-label={unread+' okunmamış düzeltme'} style={{position:'absolute',top:-6,right:-14,background:'#b93229',color:'white',borderRadius:16,fontSize:11,padding:'2px 5px'}}>{unread}</b>}</i>{keys[n]}</button>}
 const exit=<button className="link" onClick={()=>void db.auth.signOut({scope:'local'})}>Çıkış yap</button>;
 function render(a:Data){
 const active=a.month.slice(0,7)===a.today.slice(0,7);
 const end=active?date(a.today):new Date(Date.UTC(+a.month.slice(0,4),+a.month.slice(5,7),0,12));
 const build=(n:number)=>Array.from({length:n},(_,i)=>{const day=new Date(end.getTime()-i*86400000).toISOString().slice(0,10);return a.milk.find(x=>x.day===day)??{day,morning:null,evening:null}});
 const all=build(end.getUTCDate()),week=build(7),rows=days?build(days):all;
 const title=end.toLocaleDateString('tr-TR',{month:'long',year:'numeric',timeZone:'UTC'});
 const account=a.account;
 function step(n:number){const v=date(a.month);v.setUTCMonth(v.getUTCMonth()+n);M(v.toISOString().slice(0,7)===a.today.slice(0,7)?'':v.toISOString().slice(0,10));S(null);D(0)}
 const period=<div className="row"><button className="link" disabled={busy||a.month==='2000-01-01'} aria-label="Önceki ay" onClick={()=>step(-1)}><ChevronLeft/></button><b>{title}</b><button className="link" disabled={busy||active} aria-label="Sonraki ay" onClick={()=>step(1)}><ChevronRight/></button></div>;
 const filter=<><div className="tabs">{[7,14,0].map(n=><button key={n} className={days===n?'on':''} onClick={()=>D(n)}>{n?'Son '+n+' gün':'Ay toplamı'}</button>)}</div><small>{short(rows[rows.length-1].day)} – {short(rows[0].day)}</small></>;
 const refresh=<button aria-label="Yenile" disabled={busy} onClick={()=>R(v=>v+1)}><RefreshCw size={18}/></button>;
 return <>{page===0?<><header><div className="row"><div className="brand"><Droplet/> Alakuzu</div><span className="badge">Müstahsil</span>{refresh}</div><div className="hero"><small>Hoş geldiniz</small><h2>{a.name}</h2><div className="total">{fmt(total(all))} <span>L</span></div><small>{title} · Ay toplamı</small></div><div dangerouslySetInnerHTML={{__html:land}}/></header>
 <div className="wrap">{unread>0&&<button style={{display:'block',width:'100%',marginTop:12,background:'#fff0d9',color:'#7d400a',fontWeight:700,padding:14,borderRadius:12}} onClick={()=>go(2)}>{unread} yeni süt miktarı düzeltmesi · Gör ›</button>}<div className="actions">{[4,5,6,7].map(button)}</div><div className="row"><h2>Son 7 günün sütü</h2><button className="link" onClick={()=>go(4)}>Tümünü gör ›</button></div>{table(week)}<p className="note">— Bu vardiyada kayıt yok. İş günü 05.00’te başlar.</p></div></>:<div className="wrap">
 <div className="top"><button aria-label="Geri" onClick={()=>go(0)}><ChevronLeft/></button><h2 style={{flex:1}}>{keys[page]}</h2>{refresh}</div>
 {![3,7].includes(page)&&period}
 {page===4&&<>{filter}{table(rows)}</>}
 {page===1&&<>{filter}<div className="card pad">Toplam süt<strong>{liter(total(rows))}</strong>{line('Sabah',liter(sum(rows,'morning')))}{line('Akşam',liter(sum(rows,'evening')))}{line('Günlük ortalama',liter(total(rows)/rows.length))}</div><div className="card pad"><h3>Son 7 gün · Litre</h3><div className="bars">{week.slice().reverse().map(x=><div key={x.day}>{fmt(Math.round(total([x])))}<b style={{height:110*total([x])/Math.max(1,...week.map(y=>total([y])))}}/>{x.day.slice(-2)}</div>)}</div><small>{short(week[6].day)} – {short(week[0].day)}</small></div></>}
 {page===5&&<>{!a.samples.length&&<p className="card pad">Bu ay adınıza kayıtlı numune sonucu yok.</p>}{a.samples.map((s,i)=><details className="card pad" key={s.sample_date+s.shift} open={!i}><summary>{short(s.sample_date)} · {s.shift==='MORNING'?'Sabah':'Akşam'}</summary>{s.fat!=null&&line('Yağ','%'+fmt(s.fat))}{s.protein!=null&&line('Protein','%'+fmt(s.protein))}{s.ph!=null&&line('pH',fmt(s.ph))}{s.conductivity!=null&&line('İletkenlik',fmt(s.conductivity)+' mS/cm')}{s.antibiotic&&line('Antibiyotik',s.antibiotic)}</details>)}</>}
 {page===6&&<><div className="card pad">{account.balance<0?'Borcunuz':'Alacağınız'}<strong>{money(Math.abs(account.balance))}</strong>{account.pending>0&&<p role="alert">{account.pending} kayıtta fiyat bekleniyor. Bakiye değişebilir.</p>}{line('Devir',money(account.opening))}{line('Teslim edilen',liter(total(all)))}{line('Ortalama litre fiyatı',account.average==null?'—':account.average.toLocaleString('tr-TR',{maximumFractionDigits:4})+' TL')}{account.document&&<>{line('Brüt süt bedeli',money(account.document.gross))}{account.document.doc==='RECEIPT'&&<><p>Müstahsil makbuzu</p>{line('Stopaj (%1)','−'+money(account.document.withholding))}{line('Borsa (‰2)','−'+money(account.document.exchange_fee))}</>}{account.document.doc==='INVOICE'&&<><p>Fatura</p>{line('KDV (%1)','+'+money(account.document.vat))}</>}{account.document.doc==='NONE'&&<p className="note">Belge türü seçilmedi. Brüt tutar gösteriliyor.</p>}</>}{line('Süt hakedişi',money(account.earnings))}</div><details className="card pad"><summary>Teslimlere göre litre fiyatı</summary>{!a.prices.length&&<p>Teslim yok.</p>}{a.prices.map((x,i)=><div key={i}>{line(short(x.day)+' · '+(x.shift==='MORNING'?'Sabah':'Akşam'),x.price==null?'Fiyat bekliyor':x.price.toLocaleString('tr-TR',{maximumFractionDigits:4})+' TL/L')}</div>)}</details><h3>Ödemeler ve diğer hareketler</h3><div className="card pad">{!account.movements.length&&'Bu ay hareket yok.'}{account.movements.map((m,i)=><div key={i}>{line(short(m.date)+' · '+(labels[m.type]||m.type)+(m.method?' · '+(labels[m.method]||m.method):''),money(m.amount))}</div>)}</div></>}
 {page===2&&<div className="card pad">{readError&&<p role="alert">{readError}</p>}
 {(a.corrections??[]).map(c=><article key={c.id} style={{padding:14,borderRadius:14,marginBottom:12,background:c.unread?'#fff4df':'#eef6f5'}}>
 <h3>Süt miktarı düzeltildi</h3>
 <div>{c.day.split('-').reverse().join('.')} · {c.shift==='MORNING'?'Sabah':'Akşam'}</div>
 <strong>{liter(c.before)} → {liter(c.after)}</strong>
 <small>Düzeltme zamanı · {new Date(c.at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'})}</small>
 {c.unread&&<div><button className="link" disabled={!!reading} onClick={()=>void markRead(c.id)}>{reading===c.id?'Kaydediliyor…':'Okudum'}</button></div>}
 </article>)}
 {!a.corrections?.length&&!a.samples.length&&!account.movements.length&&'Bu ay bildirim yok.'}{a.samples.map((s,i)=><p key={i}><button className="link" onClick={()=>go(5)}>{short(s.sample_date)} · Analiz sonucu hazır ›</button></p>)}{account.movements.map((m,i)=><p key={'m'+i}><button className="link" onClick={()=>go(6)}>{short(m.date)} · {labels[m.type]||'Hesap hareketi'} ›</button></p>)}</div>}
 {page===3&&<div className="card pad"><h2>{a.name}</h2>{line('Cari kod',a.code)}<div className="row"><button className="link" onClick={()=>go(7)}>QR kartımı göster</button>{exit}</div></div>}
 {page===7&&<div className="card pad" style={{textAlign:'center'}}><h2>{a.name}</h2>{qr&&qr!=='error'?<img alt="Süt toplama QR kodu" src={qr} style={{width:'100%',maxWidth:310,display:'block',margin:'auto'}}/>:<p>{qr?'QR oluşturulamadı':'Hazırlanıyor…'}</p>}<b>{a.code}</b><p>Yalnızca süt toplama görevlisine gösterin.</p></div>}</div>}
 <nav>{[0,1,2,3].map(button)}</nav></>
 }
 return <div ref={node=>{if(node&&!node.shadowRoot)H(node.attachShadow({mode:'open'}))}}>{host&&createPortal(<><style>{styles}</style><div id="app">{data?render(data):<div className="pad">{error||'Kayıtlar yükleniyor…'}<div className="row"><button className="link" disabled={busy} onClick={()=>R(x=>x+1)}>Yenile</button>{exit}</div></div>}</div></>,host)}</div>
}