import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import * as QRCode from 'qrcode';
import {Printer,Download,X} from 'lucide-react';
type Target={id:string;account_code:string;full_name:string};
type Label=Target&{image:string;vector:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function ProducerLabels({db,targets,close}:{db:SupabaseClient;targets:Target[];close:()=>void}){
 const [labels,S]=useState<Label[]>([]),[loading,L]=useState(true),[error,E]=useState(''),[showName,N]=useState(false),[packing,P]=useState(false),[zipError,ZE]=useState('');
 useEffect(()=>{let live=true;L(true);E('');S([]);async function load(){try{
 const codes=new Map<string,string>();for(let i=0;i<targets.length;i+=100){const {data,error}=await db.from('producers').select('id,qr_token').eq('is_active',true).in('id',targets.slice(i,i+100).map(t=>t.id));if(error)throw error;for(const r of data??[]){if(typeof r.qr_token==='string'&&uuid.test(r.qr_token))codes.set(r.id,r.qr_token)}}
 if(codes.size!==targets.length)throw Error('Eksik QR');
 const output=await Promise.all(targets.map(async t=>({...t,image:await QRCode.toDataURL(codes.get(t.id)!,{width:1200,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}}),vector:await QRCode.toString(codes.get(t.id)!,{type:'svg',margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}})})));
 if(live)S(output);
 }catch{if(live)E('QR etiketleri hazırlanamadı. Kayıtların aktif olduğunu ve yetkinizi kontrol edin.')}finally{if(live)L(false)}}void load();return()=>{live=false}},[db,targets]);
 function download(t:Label){const a=document.createElement('a');a.href=t.image;a.download='QR-'+t.account_code.replace(/[^a-zA-Z0-9_-]/g,'_')+'.png';a.click()}
 async function downloadBatch(){
  if(packing||loading||!labels.length)return;P(true);ZE('');
  try{
   await new Promise<void>(resolve=>setTimeout(resolve,30));
   const enc=new TextEncoder(), files:{name:string;bytes:Uint8Array}[]=[], listing:string[]=[showName?'Dosya;Hesap kodu;Ad soyad':'Dosya;Hesap kodu'];
   const cell=(v:string)=>'"'+(/^[\s]*[=+\-@]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
   labels.forEach((t,i)=>{
    const base=String(i+1).padStart(3,'0')+'-QR-'+t.account_code.replace(/[^a-zA-Z0-9_-]/g,'_');
    files.push({name:'PNG/'+base+'.png',bytes:Uint8Array.from(atob(t.image.split(',')[1]),c=>c.charCodeAt(0))},{name:'SVG/'+base+'.svg',bytes:enc.encode(t.vector)});
    listing.push([base,t.account_code,...(showName?[t.full_name]:[])].map(cell).join(';'))
   });
   files.push({name:'liste.csv',bytes:enc.encode('\ufeff'+listing.join('\r\n'))});
   const url=URL.createObjectURL(zipFiles(files)),a=document.createElement('a');a.href=url;a.download='Alakuzular-QR-'+labels.length+'-mustahsil.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch{ZE('ZIP dosyası hazırlanamadı. Tekrar deneyin.')}finally{P(false)}
 }
 function print(){if(!labels.length||loading||error)return;const w=window.open('','_blank','width=850,height=700');if(!w){E('Yazdırma penceresi açılamadı. Açılır pencere iznini kontrol edin.');return}
 w.opener=null;const d=w.document;d.title='Alakuzular QR Etiketleri';const css=d.createElement('style');css.textContent='@page{size:A5 portrait;margin:7mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#000;font-family:Arial,sans-serif}.sheet{display:block}.label{width:100%;height:194mm;padding:7mm 5mm;border:1.2mm solid #000;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4mm;overflow-wrap:anywhere;break-inside:avoid;page-break-inside:avoid;break-after:page;page-break-after:always}.label:last-child{break-after:auto;page-break-after:auto}.label img{display:block;width:118mm;max-width:100%;height:auto;flex-shrink:0}.brandtext{font-size:23pt;font-weight:900;line-height:1.1}.code{font-size:24pt;font-weight:900;line-height:1.1;max-width:100%;max-height:23mm;overflow:hidden}.name{font-size:16pt;font-weight:bold;line-height:1.1;max-height:18mm;overflow:hidden}.hint{font-size:12pt;font-weight:bold;line-height:1.2;margin-top:1mm}@media screen{body{background:#eee}.label{width:134mm;margin:10mm auto;background:white}}';d.head.append(css);const sheet=d.createElement('div');sheet.className='sheet';d.body.append(sheet);
 const imgs:HTMLImageElement[]=[];for(const t of labels){const box=d.createElement('div');box.className='label';const add=(text:string,c:string)=>{const el=d.createElement('div');el.className=c;el.textContent=text;box.append(el)};add('ALAKUZULAR GIDA','brandtext');const img=d.createElement('img');img.src=t.image;img.alt='QR';box.append(img);imgs.push(img);add(t.account_code,'code');if(showName)add(t.full_name,'name');add('SÜT ALIMINDA BU KODU OKUTUNUZ','hint');sheet.append(box)}
 void Promise.all(imgs.map(img=>img.decode())).then(()=>{w.focus();w.print()}).catch(()=>{w.close();E('Yazdırma görselleri hazırlanamadı.')});
 }
 return <section className="panel" style={{marginBottom:20}}><div className="pagehead"><div><h2>QR etiketleri</h2><p className="muted">{targets.length} aktif müstahsil seçildi.</p></div><button className="secondary" onClick={close}><X size={16}/> Kapat</button></div><div className="cards"><div><strong>A5 Tekli Büyük</strong><p className="muted">148 × 210 mm · Dikey · Her sayfada 1 müstahsil</p></div><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" style={{width:'auto'}} checked={showName} onChange={e=>N(e.target.checked)}/> Etikette ad soyad göster</label></div><p className="muted">QR içeriği yalnızca sistemin benzersiz müstahsil kimliğidir. Ad soyad varsayılan olarak etikete basılmaz.</p>{loading?<p>QR kodları hazırlanıyor…</p>:error?<p className="error" role="alert">{error}</p>:<><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button onClick={()=>void downloadBatch()} disabled={packing||!labels.length}><Download size={16}/> {packing?'ZIP hazırlanıyor…':'Matbaa için toplu ZIP indir ('+labels.length+')'}</button><button className="secondary" onClick={print} disabled={!labels.length||packing}><Printer size={16}/> A5 etiketleri yazdır / PDF kaydet</button></div><p className="muted">ZIP içinde her müstahsil için 1200 px PNG, ölçeklenebilir SVG ve cari kod eşleştirme listesi bulunur. İsim seçeneği açıksa eşleştirme listesine ad soyad da eklenir. PDF için yazdırma penceresinde PDF olarak kaydet seçin.</p>{zipError&&<p className="error" role="alert">{zipError}</p>}<div className="cards" style={{marginTop:20}}>{labels.map(t=><div key={t.id} style={{border:'1px solid #ccd5dc',borderRadius:8,padding:16,background:'#fff',textAlign:'center',overflowWrap:'anywhere',color:'#000',maxWidth:420,width:'100%'}}><strong>ALAKUZULAR GIDA</strong><img src={t.image} alt={'QR etiketi '+t.account_code} style={{display:'block',width:'min(100%,300px)',margin:'auto'}}/><strong>{t.account_code}</strong>{showName&&<p>{t.full_name}</p>}<div style={{marginTop:10}}><button className="secondary" onClick={()=>download(t)}><Download size={15}/> QR PNG</button></div></div>)}</div></>}</section>
}

// Standard ZIP archive with uncompressed entries. PNG files are already compressed.
function zipFiles(files:{name:string;bytes:Uint8Array}[]):Blob{
 const enc=new TextEncoder(), chunks:Uint8Array<ArrayBuffer>[]=[], central:Uint8Array<ArrayBuffer>[]=[];
 const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0});
 let offset=0, centralSize=0;
 for(const f of files){
  const name=enc.encode(f.name), bytes=new Uint8Array(f.bytes), size=bytes.length;
  let crc=0xffffffff;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
  const local=new Uint8Array(30+name.length), lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,0x21,true);lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);lv.setUint16(26,name.length,true);local.set(name,30);
  const entry=new Uint8Array(46+name.length), ev=new DataView(entry.buffer);
  ev.setUint32(0,0x02014b50,true);ev.setUint16(4,20,true);ev.setUint16(6,20,true);ev.setUint16(8,0x800,true);ev.setUint16(14,0x21,true);ev.setUint32(16,crc,true);ev.setUint32(20,size,true);ev.setUint32(24,size,true);ev.setUint16(28,name.length,true);ev.setUint32(42,offset,true);entry.set(name,46);
  chunks.push(local,bytes);central.push(entry);offset+=local.length+size;centralSize+=entry.length
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...chunks,...central,end],{type:'application/zip'})
}
