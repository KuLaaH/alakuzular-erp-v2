import VoiceSearch from './VoiceSearch';
import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import jsQR from 'jsqr';
import DayPicker from './DayPicker';
import {put,get,remove,enqueue,enqueueNew,listQueue,queueKey,type QueuedMilk,type MilkRequest} from './fieldStorage';
import {ScanQrCode,RefreshCw,Save,X,Search,MapPin} from 'lucide-react';
type Run={id:string;run_number:number;vehicle_id:string;business_date:string;shift:string;status:string};
type Tank={id:string;tank_name:string;capacity_liters:number;is_active:boolean;tank_number?:number};
import {readGPS,uploadLocation,hasLocation,LocationRoute,LocationStatus,type ProducerCoordinates} from './ProducerLocation';
import {enqueueLocation,listLocations,finishLocation,discardLocation,type PendingLocation} from './fieldStorage';
type Producer={id:string;account_code:string;full_name:string;qr_token:string;father_name?:string|null}&ProducerCoordinates;
type Item={id:string;client_record_id:string;run_id:string;vehicle_tank_id:string;producer_id:string;quantity_liters:number;business_date:string;shift:string;status:string;collected_at:string};
type RouteContext={id:string;assigned:string|null;routes:{id:string;name:string;code:string;ids:string[]}[];done:string[]};
function collectionList(run:Run|null,context:RouteContext|null,choice:string,records:Item[],queue:QueuedMilk[]){
 const routes=context?.id===run?.id?context?.routes??[]:[];
 const chosen=routes.find(r=>r.id===choice)??(choice==='all'?undefined:routes.find(r=>r.id===context?.assigned)??(routes.length===1?routes[0]:undefined));
 const order=new Map((chosen?.ids??[]).map((id,i)=>[id,i+1]));
 const taken=new Set(context?.id===run?.id?context?.done:[]);
 const waiting=new Set<string>();
 if(run){
  for(const i of records)if(i.status==='ACTIVE'&&i.business_date===run.business_date&&i.shift===run.shift)taken.add(i.producer_id);
  for(const q of queue){
   const t=Date.parse(q.request.p_collected_at);
   if(!Number.isFinite(t))continue;
   const hour=new Date(t+10800000).getUTCHours();
   if(!q.issue&&new Date(t-7200000).toISOString().slice(0,10)===run.business_date&&(hour>=5&&hour<16?'MORNING':'EVENING')===run.shift)waiting.add(q.producerId);
  }
 }
 return {routes,chosen,order,taken,waiting,locked:(id:string)=>taken.has(id)||waiting.has(id)};
}
type Snapshot={run:Run;tanks:Tank[];plate:string;items:Item[];directory:Producer[];recent?:Item[];savedAt:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const number=(v:number)=>v.toLocaleString('tr-TR',{maximumFractionDigits:3});
const collectionTime=(v:string)=>{const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleTimeString('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',second:'2-digit'})};
const businessDay=()=>new Date(Date.now()-2*3600000).toISOString().slice(0,10);
const shift=(v:string)=>v==='MORNING'?'Sabah':'Akşam';
function Camera({onRead,onClose}:{onRead:(s:string)=>void;onClose:()=>void}){
 const video=useRef<HTMLVideoElement>(null),callback=useRef(onRead);callback.current=onRead;
 const [error,E]=useState('');
 useEffect(()=>{let live=true,stream:MediaStream|null=null,frame=0,last=0;const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});async function start(){try{if(!navigator.mediaDevices?.getUserMedia||!ctx)throw Error('Kamera bu tarayıcıda kullanılamıyor.');const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(!live){s.getTracks().forEach(t=>t.stop());return}stream=s;const v=video.current;if(!v)throw Error('Kamera görüntüsü açılamadı.');v.srcObject=s;await v.play();function tick(t:number){if(!live)return;const v=video.current;if(v&&ctx&&v.readyState>=2&&v.videoWidth&&t-last>140){last=t;const scale=Math.min(1,960/v.videoWidth);canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);ctx.drawImage(v,0,0,canvas.width,canvas.height);const im=ctx.getImageData(0,0,canvas.width,canvas.height);const found=jsQR(im.data,im.width,im.height,{inversionAttempts:'attemptBoth'});if(found){live=false;stream?.getTracks().forEach(t=>t.stop());callback.current(found.data.trim());return}}frame=requestAnimationFrame(tick)}frame=requestAnimationFrame(tick)}catch(e){stream?.getTracks().forEach(t=>t.stop());if(live)E(e instanceof Error&&e.name==='NotAllowedError'?'Kamera izni verilmedi. Tarayıcı izinlerini kontrol edin.':'Kamera açılamadı. Kamera iznini kontrol edin veya ad soyad ile müstahsili arayın.')}}void start();return()=>{live=false;cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());if(video.current)video.current.srcObject=null}},[]);
 return <div style={{margin:'16px 0'}}><video ref={video} muted playsInline style={{width:'100%',maxHeight:320,background:'#111',borderRadius:12,objectFit:'contain'}}/>{error&&<p className="error">{error}</p>}<button className="secondary" onClick={onClose}><X size={16}/> Kamerayı kapat</button></div>
}
async function all<T>(make:(offset:number)=>PromiseLike<{data:any;error:any}>):Promise<T[]>{const out:T[]=[];for(let i=0;;i+=500){const {data,error}=await make(i);if(error)throw Error(error.code+' — '+error.message);out.push(...(data??[]) as T[]);if(!data||data.length<500)return out}}
export default function MilkCollection({db,permissions,ownId,open}:{db:SupabaseClient;permissions:string[];ownId:string;open:(s:string)=>void}){
 const canCreate=permissions.includes('collection.create'),viewAll=permissions.includes('collection.view_all'),viewOwn=permissions.includes('collection.view_own');
 const [run,R]=useState<Run|null>(null),[tanks,T]=useState<Tank[]>([]),[plate,PL]=useState(''),[items,I]=useState<Item[]>([]),[recent,RC]=useState<Item[]>([]),[tankId,TI]=useState(''),[producer,P]=useState<Producer|null>(null),[search,SS]=useState(''),[directory,DD]=useState<Producer[]>([]),[searchLoading,SL]=useState(false),[searchError,SE]=useState(''),[searchOpen,SO]=useState(false),[liters,L]=useState(''),[camera,C]=useState(false),[busy,B]=useState(false),[loading,LD]=useState(true),[error,E]=useState(''),[message,M]=useState(''),[reload,Q]=useState(0),[queue,QQ]=useState<QueuedMilk[]>([]),[online,ON]=useState(navigator.onLine),[readyLocal,RL]=useState(false),[syncing,SY]=useState(false),[prepared,PR]=useState(false),[finishConfirm,FC]=useState(false),[method,ME]=useState('QR');
 const [pendingLocations,setPendingLocations]=useState<PendingLocation[]>([]),[locationBusy,setLocationBusy]=useState(false),[locationNotice,setLocationNotice]=useState('');
 const locationCaptureLock=useRef(false),locationSyncLock=useRef(false);
 const locationOf=(p:Producer)=>pendingLocations.find(x=>x.producerId===p.id)?.coordinates??p;
 const locationPending=(id:string)=>pendingLocations.some(x=>x.producerId===id);
 async function syncLocations(){
  if(!canCreate||!readyLocal||!navigator.onLine||locationSyncLock.current)return;
  locationSyncLock.current=true;
  try{
   for(const row of await listLocations(ownId)){
    if(row.issue)continue;
    try{
     const saved=await uploadLocation(db,row.producerId,row.coordinates);
     const {changed,...coords}=saved;
     await finishLocation(row,coords);
     DD(old=>old.map(p=>p.id===row.producerId?{...p,...coords}:p));
     P(old=>old?.id===row.producerId?{...old,...coords}:old);
     setLocationNotice(changed?'Konum kaydedildi.':'Müstahsilin sunucuda kayıtlı konumu kullanılıyor.');
    }catch(e){
     const err=e as {code?:string;message?:string};
     if(/^(22|23|P0001|42501)/.test(err.code??'')){await enqueueLocation({...row,issue:err.message??'Konum kaydedilemedi.'});continue}
     break;
    }
   }
   setPendingLocations(await listLocations(ownId));
  }catch{setLocationNotice('Konum kayıtları eşitlenemedi. Bağlantıyı kontrol edin.')}finally{locationSyncLock.current=false}
 }
 const locationSyncRef=useRef(syncLocations);locationSyncRef.current=syncLocations;
 useEffect(()=>{let live=true;listLocations(ownId).then(rows=>{if(live)setPendingLocations(rows)}).catch(()=>{});return()=>{live=false}},[ownId]);
 useEffect(()=>{if(!canCreate||!readyLocal||!online)return;void locationSyncRef.current();const timer=window.setInterval(()=>void locationSyncRef.current(),15000);return()=>window.clearInterval(timer)},[canCreate,readyLocal,online,ownId]);
 async function captureLocation(p:Producer){
  if(!canCreate||!readyLocal||locationCaptureLock.current||locationPending(p.id))return;
  locationCaptureLock.current=true;setLocationBusy(true);setLocationNotice('');
  try{
   if(hasLocation(p)){
    if(!navigator.onLine){setLocationNotice('Konumu düzeltmek için internet bağlantısı gerekli.');return}
    const coords=await readGPS();
    if(hasLocation(p)&&!window.confirm(p.full_name+' · '+p.account_code+' için kayıtlı konum şu an bulunduğunuz yerle değiştirilsin mi?\nGPS hassasiyeti yaklaşık '+Math.round(coords.location_accuracy)+' metre.'))return;
    const saved=await uploadLocation(db,p.id,coords,true);
    DD(old=>old.map(row=>row.id===p.id?{...row,...saved}:row));
    P(old=>old?.id===p.id?{...old,...saved}:old);
    setLocationNotice(p.full_name+' için konum düzeltildi.');
    try{const cached=await get<Snapshot>(snapshotKey);if(cached)await put(snapshotKey,{...cached,directory:cached.directory.map(row=>row.id===p.id?{...row,...saved}:row)})}catch{setLocationNotice('Konum kaydedildi. Çevrimdışı liste için yenileyin.')}
    return;
   }
   const coordinates=await readGPS();
   if(!window.confirm(p.full_name+' · '+p.account_code+' için bulunduğunuz konum kaydedilsin mi?\nGPS hassasiyeti yaklaşık '+Math.round(coordinates.location_accuracy)+' metre.'))return;
   await enqueueLocation({id:crypto.randomUUID(),owner:ownId,producerId:p.id,producerName:p.full_name,coordinates});
   setPendingLocations(await listLocations(ownId));
   setLocationNotice(coordinates.location_accuracy>100?'Konum yaklaşık olarak alındı. Gerekirse konumu düzeltebilirsiniz.':'Konum alındı.');
   void locationSyncRef.current();
  }catch(e){setLocationNotice(e instanceof Error?e.message:'Konum kaydedilemedi. Tekrar deneyin.')}finally{locationCaptureLock.current=false;setLocationBusy(false)}
 }
 async function removeFailedLocation(row:PendingLocation){try{await discardLocation(row);setPendingLocations(await listLocations(ownId));setLocationNotice('Gönderilemeyen konum kaydı kaldırıldı. Yeniden alabilirsiniz.')}catch{setLocationNotice('Konum kaydı kaldırılamadı.')}}
 const [recordNames,RN]=useState<Record<string,string>>({});
 const [fatherNames,FN]=useState<Record<string,string|null>>({});
 const fatherOf=(id:string)=>fatherNames[id]??directory.find(p=>p.id===id)?.father_name??null;
 const fatherLabel=(id:string)=>fatherOf(id)?' · Baba: '+fatherOf(id):'';
 const recordLabel=(id:string)=>{const p=directory.find(p=>p.id===id);return (p?p.full_name+' · '+p.account_code:recordNames[id]??'Ad bilgisi erişilemiyor')+fatherLabel(id)};
 const [listDay,LDAY]=useState(businessDay),[listShift,LSH]=useState('ALL');
 useEffect(()=>{const timer=window.setInterval(()=>{if(!permissions.includes('collection.correct'))LDAY(businessDay())},30000);return()=>window.clearInterval(timer)},[permissions]);
 const [correction,CT]=useState<Item|null>(null),[newQty,NQ]=useState(''),[reason,RS]=useState(''),[requests,CR]=useState<any[]>([]),[reviewNote,RV]=useState(''),[reviewError,RE]=useState('');
 const requestLock=useRef(false),requestId=useRef('');
 const [cancelMode,CC]=useState(false);
 const canRequest=permissions.includes('collection.request_correction'),canReview=['collection.review_correction','collection.correct','accounts.manage'].every(p=>permissions.includes(p));
 const [available,AV]=useState<{vehicle_id:string;plate_number:string;total_capacity_liters:number;occupied:boolean}[]>([]),[vehicleId,VI]=useState(''),[startError,STE]=useState(''),[vehicleLoading,VL]=useState(false),[nextAction,NA]=useState<'QR'|'SEARCH'|null>(null);
 const startLock=useRef(false),startAnchor=useRef<HTMLDivElement>(null),vehicleSelect=useRef<HTMLSelectElement>(null);
 useEffect(()=>{
  if(!canCreate||!online)return;let live=true;VL(true);
  void (async()=>{try{const {data,error}=await db.rpc('get_my_collection_vehicles');if(error)throw Error(error.message);if(live){const list=(data??[]) as typeof available;AV(list);VI(old=>list.some(v=>v.vehicle_id===old)?old:list.length===1?list[0].vehicle_id:'')}}catch{if(live){AV([]);VI('');STE('Tanımlı araçlar okunamadı. Yenileyin.')}}finally{if(live)VL(false)}})();
  return()=>{live=false}
 },[db,canCreate,online,reload]);
 useEffect(()=>{if(run)VI(run.vehicle_id)},[run?.vehicle_id]);
 const canStart=canCreate&&!vehicleLoading&&(available.length===1||!!vehicleId);
 const vehiclePicker=()=> <label>Kullanacağınız plaka<select ref={vehicleSelect} value={vehicleId} disabled={busy||vehicleLoading} onChange={e=>{VI(e.target.value);STE('')}}><option value="">Plaka seçin</option>{available.map(v=><option key={v.vehicle_id} value={v.vehicle_id}>{v.plate_number}{v.occupied?' · Kullanımda / kantar bekliyor':''}</option>)}</select></label>;
 async function startCollection(action:'QR'|'SEARCH'|null,silent=false,switchVehicle=false){if(startLock.current||busy||loading||!canCreate||!navigator.onLine||!readyLocal)return;if(available.length>1&&!vehicleId){STE('Kullanacağınız plakayı seçin.');vehicleSelect.current?.focus();return}startLock.current=true;if(!silent){B(true);STE('')}try{if((await listQueue(ownId)).length)throw Error('Önce bekleyen süt kayıtlarını gönderin.');const {data,error}=await db.rpc('prepare_selected_collection',{p_vehicle_id:vehicleId||(available.length===1?available[0].vehicle_id:null),p_switch:switchVehicle});if(error||typeof data!=='string')throw Error(error?.message??'Araç hazırlanamadı.');STE('');NA(action);Q(x=>x+1)}catch(e){STE(e instanceof Error?e.message:'Araç hazırlanamadı.')}finally{if(!silent)B(false);startLock.current=false}}
 useEffect(()=>{if(!canCreate||!online||loading||run||!readyLocal||busy||startError||queue.length||vehicleLoading||available.length!==1)return;void startCollection(null)},[canCreate,online,loading,run,readyLocal,busy,startError,queue.length,vehicleLoading,available,vehicleId]);
 useEffect(()=>{if(!run||!prepared||loading||!nextAction)return;NA(null);if(nextAction==='QR'){SO(false);C(true)}else{C(false);SS('');SO(true)}},[run,prepared,loading,nextAction]);
 const saving=useRef(false),syncLock=useRef(false),cameraAnchor=useRef<HTMLDivElement>(null),searchAnchor=useRef<HTMLDivElement>(null),litersRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(camera)cameraAnchor.current?.scrollIntoView({block:'center',behavior:'smooth'})},[camera]);
 useEffect(()=>{if(searchOpen)searchAnchor.current?.scrollIntoView({block:'start',behavior:'smooth'})},[searchOpen]);
 useEffect(()=>{if(producer){litersRef.current?.scrollIntoView({block:'center',behavior:'smooth'});litersRef.current?.focus({preventScroll:true})}},[producer]);
 async function loadCorrections(){if(!navigator.onLine||!canReview)return;try{const {data,error}=await db.rpc('get_pending_collection_corrections');if(error||!Array.isArray(data))throw Error(error?.message??'Talep listesi biçimi geçersiz');CR(data);RE('')}catch(e){RE(e instanceof Error?e.message:'Talepler alınamadı')}}
 useEffect(()=>{if(online&&canReview)void loadCorrections()},[db,online,canReview,reload]);
 const correctionRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(correction)correctionRef.current?.scrollIntoView({block:'center',behavior:'smooth'})},[correction]);
 function editQuantity(i:Item,cancel=false){CC(cancel);CT(i);NQ(String(i.quantity_liters));RS('');requestId.current=crypto.randomUUID();E('');M('')}
 async function submitCorrection(){if(!correction||(!canRequest&&!canReview)||!online||requestLock.current)return;const n=Number(newQty.replace(',','.'));if((!cancelMode&&(!/^\d+(?:[.,]\d{1,3})?$/.test(newQty)||!Number.isFinite(n)||n<=0||n===Number(correction.quantity_liters)))||!reason.trim()||reason.trim().length>1000){E('Geçerli miktar ve düzeltme gerekçesi girin.');return}if(cancelMode&&!canReview)return;if(cancelMode&&!window.confirm(recordLabel(correction.producer_id)+' · '+number(Number(correction.quantity_liters))+' L kaydı iptal edilecek ve hakedişten çıkarılacak. Teslim edilmiş fiziki kantar ve depo kayıtları değişmeyecek. Onaylıyor musunuz?'))return;requestLock.current=true;B(true);E('');try{const direct=correction.run_id===run?.id&&run.status==='ACTIVE';if(!canReview&&!direct)throw Error('Yalnızca kendi teslim edilmemiş süt kaydınızı düzeltebilirsiniz.');const args={p_request_id:requestId.current,p_collection_id:correction.id,p_new_quantity:cancelMode?null:n,p_reason:reason.trim()};const {error}=canReview?await db.rpc('admin_correct_collection',{...args,p_expected_quantity:Number(correction.quantity_liters),p_correction_type:cancelMode?'CANCEL':'QUANTITY'}):await db.rpc('correct_own_active_collection',args);if(error)throw Error(error.message);const update=(old:Item[])=>old.map(i=>i.id===correction.id?cancelMode?{...i,status:'CANCELLED'}:{...i,quantity_liters:n}:i);I(update);RC(update);const cached=await get<Snapshot>(snapshotKey).catch(()=>undefined);if(cached)await put(snapshotKey,{...cached,items:update(cached.items),recent:update(cached.recent??[])}).catch(()=>{});CT(null);M(cancelMode?'Süt kaydı iptal edildi.':'Süt miktarı güncellendi.');Q(x=>x+1);void loadCorrections()}catch(e){E(e instanceof Error?e.message:'İşlem tamamlanamadı.')}finally{B(false);requestLock.current=false}}

 async function review(id:string,approve:boolean){if(!canReview||!online||requestLock.current||!uuid.test(id)||!reviewNote.trim()){RE('Talep kimliği ve inceleme notu gerekli.');return}requestLock.current=true;B(true);RE('');try{const {error}=await db.rpc(approve?'approve_collection_correction':'reject_collection_correction',{p_request_id:id,p_review_notes:reviewNote.trim()});if(error)throw Error(error.message);RV('');M(approve?'Düzeltme onaylandı.':'Düzeltme reddedildi.');Q(x=>x+1)}catch(e){RE(e instanceof Error?e.message:'İşlem başarısız.')}finally{B(false);requestLock.current=false}}

 const pending=false;
 const snapshotKey='snapshot:'+ownId;
 useEffect(()=>{const update=()=>{ON(navigator.onLine);if(navigator.onLine)Q(x=>x+1)};window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[]);
 useEffect(()=>{let live=true;listQueue(ownId).then(q=>{if(live){QQ(q);RL(true)}}).catch(()=>{if(live)E('Cihaz kayıt deposu açılamadı. Süt kaydı engellendi.')});return()=>{live=false}},[ownId]);
 const syncRef=useRef<()=>Promise<void>>(async()=>{});
 const statusCheck=useRef(false);
 useEffect(()=>{if(!online||!canCreate||!readyLocal)return;let live=true;
 async function check(){if(statusCheck.current||!navigator.onLine||saving.current||syncLock.current||startLock.current||busy||loading||camera||producer||correction)return;statusCheck.current=true;try{const q=await listQueue(ownId);if(q.length)return;
 const hour=new Date(Date.now()+3*3600000).getUTCHours();const shift=hour>=5&&hour<16?'MORNING':'EVENING';
 if(run){const {data,error}=await db.from('collection_runs').select('status,business_date,shift').eq('id',run.id).maybeSingle();if(!live||error)return;if(!data||data.status!=='ACTIVE'||data.business_date!==businessDay()||data.shift!==shift){STE('');Q(x=>x+1)}}else if(startError&&available.length===1){await startCollection(null,true)}
 }catch{/* transient failure: preserve local records */}finally{statusCheck.current=false}}
 const timer=window.setInterval(()=>void check(),20000);return()=>{live=false;window.clearInterval(timer)}},[db,online,canCreate,readyLocal,ownId,run,busy,loading,camera,producer,correction,startError,available,vehicleId]);
 async function sync(){if(syncLock.current||!navigator.onLine||!canCreate||!readyLocal)return;syncLock.current=true;let started=false,sent=0;try{const rows=await listQueue(ownId);if(!rows.length){QQ([]);M(old=>old.startsWith('Cihaza kaydedildi:')?'':old);return}started=true;SY(true);for(const row of rows){if(!navigator.onLine)break;const {data,error}=await db.rpc('record_milk_collection',row.request);if(error){if(/^(22|23|P0001|42501)/.test(error.code??'')){await enqueue({...row,issue:error.message});continue}E('Sunucuya ulaşılamadı. Kayıtlar cihazda korunuyor; bağlantı sağlandığında tekrar gönderilecek.');break}if(typeof data!=='string'||!uuid.test(data)){E('Sunucu kayıt sonucu doğrulanamadı. Bekleyen kayıt cihazda korunuyor.');break}
 const result=await db.from('milk_collection_items').select('id,client_record_id,run_id,vehicle_tank_id,producer_id,quantity_liters,business_date,shift,status,collected_at').eq('id',data).single();if(result.error||!result.data){E('Sunucu kaydı henüz doğrulanamadı. Kayıt cihazda korunuyor.');break}const item=result.data as Item;
 const cached=await get<Snapshot>(snapshotKey);if(cached&&cached.run.id===item.run_id){await put(snapshotKey,{...cached,items:[...cached.items.filter(i=>i.id!==item.id&&i.client_record_id!==item.client_record_id),item],recent:[...(cached.recent??[]).filter(i=>i.id!==item.id&&i.client_record_id!==item.client_record_id),item]})}
 I(old=>run?.id===item.run_id?[...old.filter(i=>i.id!==item.id&&i.client_record_id!==item.client_record_id),item]:old);RC(old=>[...(item.business_date===listDay?[item]:[]),...old.filter(i=>i.id!==item.id&&i.client_record_id!==item.client_record_id)]);await remove(queueKey(ownId,row.id));sent++;}const remaining=await listQueue(ownId);QQ(remaining);if(!remaining.length&&sent){E('');M(sent===1?'Süt kaydı sunucuya başarıyla gönderildi.':sent+' süt kaydı sunucuya başarıyla gönderildi.')}else if(remaining.length){M(old=>old.startsWith('Cihaza kaydedildi:')?'':old)}}catch{E('Senkronizasyon kesildi. Bekleyen kayıtlar cihazda duruyor.')}finally{syncLock.current=false;if(started)SY(false)}}
 syncRef.current=sync;
 useEffect(()=>{if(!message||message.startsWith('Cihaza kaydedildi:'))return;const timer=window.setTimeout(()=>M(old=>old===message?'':old),4000);return()=>window.clearTimeout(timer)},[message]);
 useEffect(()=>{if(!online||!readyLocal||!canCreate)return;void syncRef.current();const timer=window.setInterval(()=>void syncRef.current(),20000);return()=>window.clearInterval(timer)},[online,readyLocal,ownId,canCreate]);
 const missingIds=[...new Set(recent.map(i=>i.producer_id))].filter(id=>!directory.some(p=>p.id===id)&&!recordNames[id]).sort().join(',');
 useEffect(()=>{if(!online||!missingIds)return;let live=true;void (async()=>{try{const ids=missingIds.split(',');for(let i=0;i<ids.length;i+=100){const {data,error}=await db.from('producers').select('id,full_name,account_code').in('id',ids.slice(i,i+100));if(!live)return;if(!error&&data?.length)RN(old=>({...old,...Object.fromEntries(data.map(p=>[p.id,p.full_name+' · '+p.account_code]))}))}}catch{}})();return()=>{live=false}},[db,online,missingIds]);
 const normalize=(v:string)=>v.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').trim();
 const terms=normalize(search).split(/\s+/).filter(Boolean);
 const [scope,setScope]=useState('Aktif');
 type Inactive=Pick<Producer,'id'|'full_name'|'account_code'>;
 const [inactive,setInactive]=useState<Inactive[]>([]);
 const wantInactive=searchOpen&&scope!=='Aktif';
 useEffect(()=>{
   if(!searchOpen)setScope('Aktif');
   setInactive([]);SE('');SL(false);
   if(!wantInactive||!run)return;
   if(!online){SE('Pasif kayıtları görmek için internete bağlanın.');return}
   let live=true;SL(true);
   void all<Inactive>(i=>db.rpc('collection_inactive_directory').order('id').range(i,i+499))
    .then(rows=>{if(live)setInactive(rows)})
    .catch(()=>{if(live)SE('Pasif müstahsiller yüklenemedi. Tekrar deneyin.')})
    .finally(()=>{if(live)SL(false)});
   return()=>{live=false};
 },[searchOpen,wantInactive,run?.id,online,db,ownId]);
 const [context,setContext]=useState<RouteContext|null>(null),[routeChoice,chooseRoute]=useState({id:'',value:''}),[routeError,routeMessage]=useState(''),[checkedRun,checkRun]=useState('');
 const runKey=run?.id;
 useEffect(()=>{
  if(!runKey||!canCreate)return;
  let live=true;
  const key='collection-route:'+ownId;
  async function loadRoute(){
   routeMessage('');
   try{
    if(!navigator.onLine)throw Error();
    const response=await db.rpc('collection_search_context',{p_run:runKey});
    if(response.error||response.data?.id!==runKey)throw Error();
    if(!live)return;
    setContext(response.data);void put(key,response.data).catch(()=>{});
   }catch{
    const saved=await get<RouteContext>(key).catch(()=>undefined);
    if(!live)return;
    if(saved&&saved.id===runKey)setContext(saved);
    routeMessage(saved?.id===runKey?'Son kayıtlı rota ve bu cihazdaki süt kayıtları gösteriliyor.':'Rota alınamadı. Bu cihazdaki kayıtlar kontrol ediliyor.');
   }finally{if(live)checkRun(runKey??'')}
  }
  void loadRoute();
  return()=>{live=false}
 },[db,runKey,canCreate,ownId,online,searchOpen,reload]);
 const {routes,chosen,order,taken,locked}=collectionList(run,context,routeChoice.id===runKey?routeChoice.value:'',[...recent,...items],queue);
 const inactiveIds=new Set(inactive.map(p=>p.id));
 const candidates:(Producer|Inactive)[]=[
   ...(scope==='Pasif'?[]:directory.filter(p=>!inactiveIds.has(p.id))),
   ...(scope==='Aktif'?[]:inactive)
 ];
 const matches=candidates.filter(p=>(!chosen||scope==='Pasif'||order.has(p.id))&&terms.every(t=>normalize(p.full_name+' '+p.account_code+' '+(fatherOf(p.id)??'')).includes(t)))
   .sort((a,b)=>(order.get(a.id)??0)-(order.get(b.id)??0)||a.full_name.localeCompare(b.full_name,'tr'));
 useEffect(()=>{let live=true;LD(true);E('');async function load(){try{if(!navigator.onLine)throw Error('Çevrimdışı');const cols='id,client_record_id,run_id,vehicle_tank_id,producer_id,quantity_liters,business_date,shift,status,collected_at';const own=canCreate?await db.from('collection_runs').select('id,run_number,vehicle_id,business_date,shift,status').eq('driver_id',ownId).eq('status','ACTIVE').maybeSingle():{data:null,error:null};if(own.error)throw Error('Araç bilgisi: '+own.error.message);const candidate=own.data as Run|null;const now=new Date(Date.now()+3*3600000).getUTCHours();const currentShift=now>=5&&now<16?'MORNING':'EVENING';const r=candidate&&candidate.business_date===businessDay()&&candidate.shift===currentShift?candidate:null;const [k,v,a,b]=await Promise.all([r?db.from('vehicle_tanks').select('id,tank_name,capacity_liters,is_active,tank_number').eq('vehicle_id',r.vehicle_id).eq('is_active',true).order('tank_number').order('id'):Promise.resolve({data:[],error:null}),r?db.from('vehicles').select('plate_number').eq('id',r.vehicle_id).maybeSingle():Promise.resolve({data:null,error:null}),r?all<Item>(i=>db.from('milk_collection_items').select(cols).eq('run_id',r.id).order('id').range(i,i+499)):Promise.resolve([]),(viewAll||viewOwn)?all<Item>(i=>db.from('milk_collection_items').select(cols).eq('business_date',listDay).order('id').range(i,i+499)):Promise.resolve([])]);if(k.error||v.error)throw Error('Araç veya tank bilgileri okunamadı: '+(k.error??v.error)?.message);const fathers=await all<{id:string;father_name:string|null}>(i=>db.rpc('producer_father_names').order('id').range(i,i+499)).catch(()=>[]);const fatherMap=Object.fromEntries(fathers.map(p=>[p.id,p.father_name]));if(live)FN(fatherMap);const dir=r?(await all<Producer>(i=>db.from('producers').select('id,account_code,full_name,qr_token,location_latitude,location_longitude,location_accuracy,location_saved_at').eq('is_active',true).order('id').range(i,i+499))).map(p=>({...p,father_name:fatherMap[p.id]??null})):[];if(r&&canCreate){await put(snapshotKey,{run:r,tanks:k.data??[],plate:v.data?.plate_number??'',items:a,recent:b,directory:dir,savedAt:Date.now()} satisfies Snapshot)}else if(canCreate)await remove(snapshotKey);if(live){DD(dir);PR(!!r);R(r);T((k.data??[]) as Tank[]);PL(v.data?.plate_number??'');I(a);RC(b);TI(old=>k.data?.some(t=>t.id===old)?old:k.data?.[0]?.id??'')}}catch(e){try{const cached=canCreate&&(!navigator.onLine||permissions.length===2&&permissions.includes('collection.create')&&permissions.includes('collection.view_own'))?await get<Snapshot>(snapshotKey):undefined;if(live&&cached&&Date.now()-cached.savedAt<24*3600000){R(cached.run);T(cached.tanks);PL(cached.plate);I(cached.items);DD(cached.directory);PR(true);TI(old=>cached.tanks.some(t=>t.id===old)?old:[...cached.tanks].sort((a,b)=>(a.tank_number??0)-(b.tank_number??0)||a.tank_name.localeCompare(b.tank_name,'tr'))[0]?.id??'');RC((cached.recent??cached.items).filter(i=>i.business_date===listDay));return}}catch{}if(live){PR(false);R(null);T([]);I([]);RC([]);E(e instanceof Error?e.message:'Veriler alınamadı.')}}finally{if(live)LD(false)}}void load();return()=>{live=false}},[db,ownId,canCreate,viewAll,viewOwn,reload,listDay]);
 async function identify(value:string,entryMethod:string){C(false);if(saving.current||pending||!run)return;const code=value.trim();P(null);E('');M('');if(!uuid.test(code)){const local=directory.find(p=>p.account_code.toLocaleUpperCase('tr-TR')===code.toLocaleUpperCase('tr-TR')||('ALK-'+p.account_code).toLocaleUpperCase('tr-TR')===code.toLocaleUpperCase('tr-TR'));if(local){P(local);ME(entryMethod);SS('');SO(false);L('');return}E('QR kodu veya cari kod cihazdaki müstahsil listesinde bulunamadı.');return}const cachedProducer=directory.find(p=>p.qr_token.toLowerCase()===code.toLowerCase());if(cachedProducer){P(cachedProducer);ME(entryMethod);SS('');SO(false);L('');return}if(!navigator.onLine){E('Müstahsil cihazdaki listede yok. İnternet bağlantısı gerekli.');return}B(true);try{const {data,error}=await db.from('producers').select('id,account_code,full_name,qr_token,location_latitude,location_longitude,location_accuracy,location_saved_at').eq('qr_token',code).eq('is_active',true).maybeSingle();if(error||!data){E('Aktif müstahsil bulunamadı veya kayıt okunamadı.');return}P({...data,father_name:fatherOf(data.id)} as Producer);ME(entryMethod);SS('');SO(false);L('')}catch{E('Müstahsil sorgulanamadı. İnternet bağlantısını kontrol edin.')}finally{B(false)}}
 const activeItems=[...items.filter(i=>i.status==='ACTIVE'),...queue.filter(q=>!q.issue&&q.request.p_run_id===run?.id&&!items.some(i=>i.client_record_id===q.id)).map(q=>({producer_id:q.producerId,vehicle_tank_id:q.request.p_vehicle_tank_id,quantity_liters:q.request.p_quantity_liters}))],sum=activeItems.reduce((s,i)=>s+Number(i.quantity_liters),0),capacity=tanks.reduce((s,t)=>s+Number(t.capacity_liters),0);
 const tank=tanks.find(t=>t.id===tankId),used=activeItems.filter(i=>i.vehicle_tank_id===tankId).reduce((s,i)=>s+Number(i.quantity_liters),0);
 const dailyRows=[...new Map([...recent,...items].filter(i=>i.business_date===listDay).map(i=>[i.client_record_id,i])).values()].sort((a,b)=>b.collected_at.localeCompare(a.collected_at));
 const [conflictMatches,CM]=useState<Record<string,Item|null>>({});
 const conflictKey=queue.filter(q=>q.issue).map(q=>q.id+':'+q.issue).join('|');
 useEffect(()=>{if(!online||!conflictKey)return;let live=true;async function lookup(){for(const q of queue.filter(q=>q.issue)){const at=Date.parse(q.request.p_collected_at);if(!Number.isFinite(at))continue;const day=new Date(at-2*3600000).toISOString().slice(0,10),hour=new Date(at+3*3600000).getUTCHours();const shift=hour>=5&&hour<16?'MORNING':'EVENING';const {data,error}=await db.from('milk_collection_items').select('id,client_record_id,run_id,vehicle_tank_id,producer_id,quantity_liters,business_date,shift,status,collected_at').eq('producer_id',q.producerId).eq('business_date',day).eq('shift',shift).eq('status','ACTIVE').limit(2);if(!live)return;if(!error)CM(old=>({...old,[q.id]:data?.length===1?data[0] as Item:null}))}}void lookup().catch(()=>{});return()=>{live=false}},[db,online,conflictKey,reload]);
 function duplicateMatch(q:QueuedMilk){return conflictMatches[q.id]??dailyRows.find(i=>i.status==='ACTIVE'&&i.producer_id===q.producerId&&i.business_date===new Date(Date.parse(q.request.p_collected_at)-2*3600000).toISOString().slice(0,10)&&i.shift===(new Date(Date.parse(q.request.p_collected_at)+3*3600000).getUTCHours()>=5&&new Date(Date.parse(q.request.p_collected_at)+3*3600000).getUTCHours()<16?'MORNING':'EVENING'))}
 async function archiveDuplicate(q:QueuedMilk){if(!online||busy||syncLock.current||!q.issue)return;const match=duplicateMatch(q);if(!match)return;const alreadySaved=match.client_record_id===q.id;if(alreadySaved&&Number(match.quantity_liters)!==q.request.p_quantity_liters){E('Sunucudaki miktar farklı. Yönetici kontrolü gerekli.');return}if(!window.confirm(q.producerName+' · Sunucu: '+number(Number(match.quantity_liters))+' L · Cihaz: '+number(q.request.p_quantity_liters)+' L. '+(alreadySaved?'Sunucuda kayıtlı işlem cihaz kuyruğundan kaldırılacak.':'YALNIZ hatalı/tekrar girilmiş cihaz kaydıysa devam edin. Gerçek süt alımı ise vazgeçip yöneticinize bildirin.')+' Sunucu kaydı değişmeyecek.'))return;syncLock.current=true;B(true);try{const {data,error}=await db.from('milk_collection_items').select('id,client_record_id,quantity_liters,status,producer_id,business_date,shift').eq('id',match.id).single();if(error||!data||data.status!=='ACTIVE'||data.producer_id!==q.producerId||data.business_date!==match.business_date||data.shift!==match.shift||data.client_record_id!==match.client_record_id||Number(data.quantity_liters)!==Number(match.quantity_liters))throw Error('Sunucu kaydı değişti veya doğrulanamadı. Yenileyin.');const same=(await listQueue(ownId)).find(x=>x.id===q.id&&x.issue);if(!same)throw Error('Bekleyen kayıt değişti. Yenileyin.');await put('resolved:'+ownId+':'+q.id,{...same,resolvedAt:new Date().toISOString(),serverRecordId:match.id,serverQuantity:Number(data.quantity_liters),reason:alreadySaved?'Sunucu kaydı doğrulandı':'Kullanıcı hatalı tekrarı arşivledi'});await remove(queueKey(ownId,q.id));QQ(await listQueue(ownId));STE('');M('Cihaz kaydı arşivlendi. Sunucu kaydı korunuyor.');Q(x=>x+1)}catch(e){E(e instanceof Error?e.message:'Kayıt arşivlenemedi.')}finally{syncLock.current=false;B(false)}}
 const dailyPending=queue.filter(q=>new Date(Date.parse(q.request.p_collected_at)-2*3600000).toISOString().slice(0,10)===listDay&&!dailyRows.some(i=>i.client_record_id===q.id));
 const filteredRows=dailyRows.filter(i=>listShift==='ALL'||i.shift===listShift);
 const filteredPending=dailyPending.filter(q=>listShift==='ALL'||(new Date(Date.parse(q.request.p_collected_at)+3*3600000).getUTCHours()>=5&&new Date(Date.parse(q.request.p_collected_at)+3*3600000).getUTCHours()<16?'MORNING':'EVENING')===listShift);
 const dailyTotal=filteredRows.filter(i=>i.status==='ACTIVE').reduce((n,i)=>n+Number(i.quantity_liters),0)+filteredPending.filter(q=>!q.issue).reduce((n,q)=>n+Number(q.request.p_quantity_liters),0);
 const entered=/^\d+(?:[.,]\d{1,3})?$/.test(liters)?Number(liters.replace(',','.')):NaN;
 const exceeds=!!tank&&Number.isFinite(entered)&&used+entered>Number(tank.capacity_liters);
 function selectTank(id:string){TI(id);E('');}
 function tankButtons(){return <div className="field-tanks" role="group" aria-label="Sütün boşaltıldığı tank">{tanks.map(t=>{const qty=activeItems.filter(i=>i.vehicle_tank_id===t.id).reduce((s,i)=>s+Number(i.quantity_liters),0);const free=Math.max(0,Number(t.capacity_liters)-qty);const chosen=t.id===tankId;return <button type="button" key={t.id} className={'field-tank'+(chosen?' chosen':'')} aria-pressed={chosen} disabled={busy||!!pending} onClick={()=>selectTank(t.id)}><strong>{t.tank_name}</strong><span>{chosen?'✓ SEÇİLİ':free===0?'DOLU':'Seç'}</span><span className="field-tank-free">{number(free)} L boş</span><span className="field-tank-meter"><span style={{width:Math.min(100,qty/Number(t.capacity_liters)*100)+'%'}}/></span><small>{number(qty)} / {number(t.capacity_liters)} L</small></button>})}</div>}

 async function save(){if(saving.current||!canCreate||!readyLocal||!prepared||!run||!producer||!tank||syncing||loading)return;E('');M('');const n=Number(liters.replace(',','.'));if(!/^\d+(?:[.,]\d{1,3})?$/.test(liters)||!Number.isFinite(n)||n<=0){E('Pozitif litre miktarı girin.');return}if(used+n>Number(tank.capacity_liters)){E('Tank kapasitesi aşılır.');return}if(activeItems.some(i=>i.producer_id===producer.id)||recent.some(i=>i.status==='ACTIVE'&&i.producer_id===producer.id&&i.business_date===run.business_date&&i.shift===run.shift)){E('Bu müstahsil için kayıt zaten mevcut veya bekliyor.');return}const now=new Date();const local=new Date(now.getTime()+3*3600000);const hour=local.getUTCHours();const day=new Date(now.getTime()-2*3600000).toISOString().slice(0,10);const currentShift=hour>=5&&hour<16?'MORNING':'EVENING';if(day!==run.business_date||currentShift!==run.shift){E('Vardiya değişti. Önce önceki vardiyanın sütünü merkeze teslim edin.');return}
 saving.current=true;B(true);try{const id=crypto.randomUUID();const request:MilkRequest={p_client_record_id:id,p_run_id:run.id,p_vehicle_tank_id:tank.id,p_qr_token:producer.qr_token,p_quantity_liters:n,p_is_offline:true,p_collected_at:now.toISOString(),p_entry_method:method};await enqueueNew({id,owner:ownId,producerId:producer.id,producerName:producer.full_name,request},items,Number(tank.capacity_liters));QQ(await listQueue(ownId));P(null);L('');M('Cihaza kaydedildi: '+number(n)+' L. Sunucu onayı bekleniyor.');if(navigator.onLine)void sync()}catch(e){E(e instanceof Error?e.message:'Cihaza kayıt doğrulanamadı. Listeyi kontrol etmeden tekrar kayıt oluşturmayın.');try{QQ(await listQueue(ownId))}catch{/* preserve queue */}}finally{B(false);saving.current=false}}
 async function finish(){if(!run||!finishConfirm||busy||syncing||!navigator.onLine||!readyLocal)return;B(true);E('');try{if((await listQueue(ownId)).length){E('Bekleyen kayıtlar çözülmeden sefer tamamlanamaz.');return}const {error}=await db.rpc('complete_collection_run',{p_run_id:run.id});if(error)throw Error(error.message);await remove(snapshotKey);PR(false);FC(false);M('Araç merkez kantarda teslim alınmaya hazır.');Q(x=>x+1)}catch(e){E(e instanceof Error?e.message:'Sefer tamamlanamadı.')}finally{B(false)}}

 return <><div className="pagehead milk-pagehead"><h1>Süt toplama</h1><div style={{display:'flex',gap:6,flexWrap:'wrap',justifyContent:'flex-end'}}>{online&&permissions.includes('producers.view')&&<button type="button" className="secondary" disabled={busy||!!producer||camera} onClick={()=>open('Müstahsil haritası')}><MapPin size={16}/> Harita</button>}<button className="secondary milk-refresh" disabled={busy||!!pending} onClick={()=>{M('');Q(x=>x+1);if(navigator.onLine)void sync()}}><RefreshCw size={16}/> Yenile</button></div></div>{error&&<p className="error" role="alert">{error}</p>}{message&&(!message.startsWith('Cihaza kaydedildi:')||queue.length>0)&&<p role="status" style={{background:'#e1f3e9',padding:12,borderRadius:8}}>{message}</p>}
 {canCreate&&<section className="milk-status" aria-label="Bağlantı ve kayıt durumu"><div className="milk-status-row"><span className={'milk-status-dot '+(online?'connected':'disconnected')} aria-hidden="true"/><strong>{online?'İnternet var':'İnternet yok'}</strong><span className="milk-status-count">{queue.length?queue.length+' bekleyen':'0 bekleyen'}</span>{queue.length>0&&<button className="secondary" disabled={!online||syncing||!readyLocal} onClick={()=>void sync()}>{syncing?'Gönderiliyor…':'Gönder'}</button>}</div>{!prepared&&run&&<p className="milk-status-warning" role="alert">Çevrimdışı kayıt için internetle listeyi hazırlayın.</p>}{(queue.length>0||!prepared||!readyLocal||queue.some(q=>q.issue))?<details className="milk-status-details" open={queue.some(q=>q.issue)||undefined}><summary>Kayıt ayrıntıları</summary><p>{prepared?'Araç ve müstahsil listesi cihazda hazır.':'Çevrimdışı kullanım için internet varken tanımlı aracınızı hazırlayın.'}</p>{queue.map(q=><div key={q.id}><p>{q.producerName} · {new Date(q.request.p_collected_at).toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul'})} · {collectionTime(q.request.p_collected_at)} · {number(q.request.p_quantity_liters)} L · {q.issue?'İnceleme gerekli: '+q.issue:'Bekliyor'}</p>{q.issue&&duplicateMatch(q)&&<><p>Sunucuda aynı vardiya: {number(Number(duplicateMatch(q)!.quantity_liters))} L</p><button type="button" className="secondary" disabled={!online||busy||syncing} onClick={()=>void archiveDuplicate(q)}>{duplicateMatch(q)!.client_record_id===q.id?'Sunucuda kayıtlı — kuyruğu temizle':'Hatalı tekrar kaydını arşivle'}</button></>}</div>)}{queue.length>0&&<p>Bekleyen kayıtlar varsa cihaz verilerini silmeyin. Çakışmalar otomatik silinmez.</p>}</details>:<details className="milk-status-details"><summary>Bağlantı ayrıntıları</summary><p>Araç ve müstahsil listesi cihazda hazır.</p><button className="secondary" disabled={!online||syncing||!readyLocal} onClick={()=>void sync()}>Senkronize et</button></details>}</section>}{loading?<p>Yükleniyor…</p>:<>{canCreate&&<section className="panel milk-run-panel" style={{maxWidth:760}}>{run?<><div className="field-summary"><div className="field-summary-head"><div><small>TOPLAMA ÖZETİ · {shift(run.shift).toLocaleUpperCase('tr-TR')}</small><p>{run.business_date.split('-').reverse().join('.')}</p></div><div className="field-plate"><span>TR</span><b>{plate||'Araç'}</b></div></div><div className="field-summary-metrics"><div><small>TOPLANAN MÜSTAHSİL</small><strong>{new Set(activeItems.map(i=>i.producer_id)).size}</strong></div><div><small>TOPLAM SÜT</small><strong>{number(sum)} L</strong></div></div>{tankButtons()}</div>
 {!pending&&<><button className="milk-desktop-action" style={{width:'100%',padding:18,fontSize:18}} disabled={busy||camera||!tanks.length} onClick={()=>{SO(false);C(true)}}><ScanQrCode size={24}/> QR KOD OKUT</button>{camera&&<div ref={cameraAnchor}><Camera onRead={s=>void identify(s,'QR')} onClose={()=>C(false)}/></div>}<div className={searchOpen?'milk-search-open':'milk-search-wrap'}><button className="secondary" style={{width:'100%',padding:16}} disabled={busy||!tanks.length} onClick={()=>{C(false);P(null);L('');SS('');SO(v=>!v)}}><Search size={20}/> AD SOYAD / HESAP KODU İLE ARA</button>{searchOpen&&<div ref={searchAnchor} style={{marginTop:12,scrollMarginTop:80}}>{routes.length>0&&scope!=='Pasif'&&<label style={{marginBottom:10}}>Rota<select value={chosen?.id??'all'} onChange={e=>chooseRoute({id:runKey??'',value:e.target.value})}><option value="all">Tüm müstahsiller</option>{routes.map(r=><option key={r.id} value={r.id}>{r.name} · {r.code}</option>)}</select>{chosen&&<small>{chosen.ids.filter(locked).length} / {chosen.ids.length} durakta süt alındı veya gönderim bekliyor</small>}</label>}{routeError&&<small role="status">{routeError}</small>}<VoiceSearch disabled={busy} onText={text=>SS(text)}><label>Müstahsil ara<input type="search" value={search} onChange={e=>SS(e.target.value)} placeholder="Adı, soyadı veya hesap kodu" disabled={busy}/></label></VoiceSearch><div role="group" aria-label="Müstahsil durumu" style={{display:'flex',gap:6,marginTop:8}}>
 {['Aktif','Pasif','Tümü'].map(option=><button key={option} type="button" style={{flex:1,minWidth:0,padding:'10px 4px'}} className={scope===option?'':'secondary'} aria-pressed={scope===option} onClick={()=>setScope(option)}>{option}</button>)}
 </div>{searchError&&<p role="status" className="muted">{searchError}</p>}{searchLoading||runKey!==checkedRun?<p>Liste yükleniyor…</p>:matches.length===0?(!searchError&&<p>Bu filtreye uygun müstahsil bulunamadı.</p>):<div style={{display:'grid',gap:8,maxHeight:360,overflowY:'auto',marginTop:12}}>{matches.map(p=>!('qr_token' in p)?<div key={p.id} style={{padding:12,borderRadius:10,background:'#f2f4f7',color:'#475467'}}><strong>{p.full_name}</strong><br/><small>{p.account_code}{fatherLabel(p.id)} · Pasif · Süt alımı kapalı</small></div>:locked(p.id)?<button key={p.id} type="button" disabled style={{textAlign:'left',padding:12,background:'#eef1f3',color:'#566370',opacity:1,cursor:'not-allowed'}}><strong>{order.has(p.id)?order.get(p.id)+'. ':''}{p.full_name}</strong><br/><small>{p.account_code}{fatherLabel(p.id)} · {shift(run?.shift??'')} · {taken.has(p.id)?'✓ Süt alındı':'Gönderim bekliyor'}</small></button>:<div key={p.id} style={{display:'flex',gap:6,alignItems:'center'}}><button type="button" className="secondary" style={{textAlign:'left',padding:12,flex:1,minWidth:0}} disabled={busy} onClick={()=>void identify(p.qr_token,'MANUAL')}><strong>{order.has(p.id)?order.get(p.id)+'. ':''}{p.full_name}</strong><br/><small>{p.account_code}{fatherLabel(p.id)} · Aktif · </small><LocationStatus p={locationOf(p)} pending={locationPending(p.id)}/></button><LocationRoute p={locationOf(p)} small/></div>)}</div>}</div>}</div></>}
 {locationNotice&&<p role="status" className="muted">{locationNotice}</p>}{pendingLocations.length>0&&<div style={{padding:8,margin:'8px 0',background:'#eef7f5',borderRadius:8}}><small>{pendingLocations.length} konum gönderim bekliyor{!online?' · İnternet gelince gönderilecek':''}.</small>{pendingLocations.filter(row=>row.issue).map(row=><div key={row.id}><small>{row.producerName} · {row.issue}</small> <button type="button" className="secondary" onClick={()=>void removeFailedLocation(row)}>Bekleyen konumu kaldır</button></div>)}</div>}
 {producer&&<form style={{marginTop:20,borderTop:'1px solid #dce5ec',paddingTop:16}} onSubmit={e=>{e.preventDefault();void save()}}><h2>{producer.full_name}</h2><p>{producer.account_code}{fatherLabel(producer.id)}</p><div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:12}}><LocationStatus p={locationOf(producer)} pending={locationPending(producer.id)}/><LocationRoute p={locationOf(producer)}/>{!locationPending(producer.id)&&canCreate&&<button type="button" className="secondary" disabled={busy||locationBusy||!readyLocal} onClick={()=>void captureLocation(producer)}><MapPin size={18}/> {locationBusy?'Konum alınıyor…':hasLocation(producer)?'Konumu düzelt':'Konum ekle'}</button>}</div><fieldset disabled={busy||!!pending} style={{border:0,padding:0,margin:0}}><p className="field-step-label">Seçili tank: <strong>{tank?.tank_name??'Tank seçin'}</strong></p><p className="muted">Değiştirmek için aşağıdaki tanka dokunun.</p>{tankButtons()}<label style={{marginTop:16,fontSize:19}}>Kaç litre süt aldınız?<input ref={litersRef} className="field-liters" inputMode="decimal" required value={liters} onChange={e=>L(e.target.value)} style={{fontSize:32,textAlign:'center',fontWeight:700}} placeholder="0"/></label>{exceeds&&<p className="error" role="alert">Bu tankta yeterli yer yok. Başka tank seçin veya miktarı kontrol edin.</p>}<div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>{[25,50,100,200].map(n=><button type="button" className="secondary" key={n} onClick={()=>L(String(n))}>{n} L</button>)}</div></fieldset><button style={{width:'100%',padding:18}} disabled={busy||syncing||!readyLocal||!prepared||!tank||!liters||exceeds}><Save size={20}/> {busy?'Kaydediliyor…':pending?'AYNI KAYDI TEKRAR DENE':'SÜT KAYDET'}</button></form>}
 {online&&available.length>1&&!items.length&&!queue.length&&!producer&&!camera&&!searchOpen&&<details style={{marginTop:12}}><summary>Boş aracı değiştir</summary>{vehiclePicker()}{startError&&<p role="alert" className="error">{startError}</p>}<button type="button" className="secondary" disabled={busy||vehicleLoading||!vehicleId||vehicleId===run.vehicle_id||syncing} onClick={()=>{if(window.confirm('Süt kaydı olmayan mevcut araç kapatılıp seçilen araç açılsın mı?'))void startCollection(null,false,true)}}>Aracı değiştir</button></details>}
 <p className="muted">Tarih ve vardiya otomatik belirlenir. Teslimi merkez kantar yapar.</p></>:<div><h3>Tanımlı araçlar</h3>{!online?<p>Aracınızı hazırlamak için internet bağlantısı gerekli.</p>:<>{vehicleLoading||loading?<p>Araç bilgileri hazırlanıyor…</p>:available.length?vehiclePicker():<p>Personelinize aktif araç tanımlanmamış.</p>}{startError&&<p role="alert" className="error">{startError}</p>}{available.length>0&&<button type="button" disabled={busy||!readyLocal||!canStart} onClick={()=>void startCollection(null)}>Seçilen araçla başla</button>}<button type="button" className="secondary" disabled={busy||vehicleLoading} onClick={()=>{STE('');Q(x=>x+1)}}>Araç bilgilerini yenile</button></>}</div>}</section>}

 {(viewAll||viewOwn)&&<section className="panel"><h3>Günlük süt kayıtları</h3>{canReview&&<p className="muted">Yanlış girilen sütü ilgili kaydın yanındaki “Kaydı sil” ile iptal edebilirsiniz.</p>}{online&&viewAll&&permissions.includes('producers.private')&&<WaPanel key={listDay} db={db} day={listDay}/>}{canReview&&<DayPicker label="Kayıt tarihi" value={listDay} today={businessDay()} max={businessDay()} disabled={busy||!!correction||!online} onChange={LDAY}/>}<p className="muted">{listDay.split('-').reverse().join('.')} · {viewAll?'Tüm yetkili kayıtlar':'Kendi kayıtlarım'}{!online?' · Cihazdaki kayıtlar':''}</p><div style={{display:'flex',gap:6,margin:'10px 0',flexWrap:'wrap'}}>{[['ALL','Tümü'],['MORNING','Sabah'],['EVENING','Akşam']].map(([v,l])=><button type="button" key={v} className={listShift===v?'':'secondary'} aria-pressed={listShift===v} disabled={busy||!!correction} onClick={()=>LSH(v)}>{l}</button>)}</div><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',padding:'10px 0',borderBottom:'1px solid #dce5ec'}}><span>{filteredRows.filter(i=>i.status==='ACTIVE').length+filteredPending.filter(q=>!q.issue).length} kayıt</span><strong>{number(dailyTotal)} L</strong></div>{filteredPending.length>0&&<p className="muted">Çakışmalı kayıtlar toplam miktara dahil değildir. Diğer bekleyen kayıtlar toplamda gösterilir.</p>}{filteredRows.map(i=><div key={i.id} style={{padding:'12px 0',borderBottom:'1px solid #e4eaf0'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10}}><div style={{minWidth:0}}><strong>{recordLabel(i.producer_id)}</strong><div className="muted" style={{fontSize:12}}>{collectionTime(i.collected_at)} · {shift(i.shift)}{i.status!=='ACTIVE'?' · '+(i.status==='CANCELLED'?'İptal':i.status):''}</div></div><div style={{textAlign:'right',flexShrink:0}}><strong style={{fontSize:19}}>{number(Number(i.quantity_liters))} L</strong>{i.status==='ACTIVE'&&(canReview||(canRequest&&i.run_id===run?.id))&&<div><button className="secondary" disabled={!online||busy||syncing||!!correction} onClick={()=>editQuantity(i)}>Düzelt</button>{canReview&&<button className="secondary" style={{color:'#b42318',marginLeft:4,borderColor:'#e5a29d'}} disabled={!online||busy||syncing||!!correction} onClick={()=>editQuantity(i,true)}>Kaydı sil</button>}</div>}</div></div>{correction?.id===i.id&&<div ref={correctionRef} style={{padding:12,marginTop:10,border:"1px solid #a6d3c9",borderRadius:10,background:"#f0faf7"}}><h3>{cancelMode?'Süt kaydını iptal et':'Süt miktarını düzelt'}</h3><p>{recordLabel(correction.producer_id)} · {collectionTime(correction.collected_at)}</p><p>Mevcut miktar: {number(Number(correction.quantity_liters))} L</p><form onSubmit={e=>{e.preventDefault();void submitCorrection()}}>{!cancelMode&&<label>Doğru miktar (L)<input required inputMode="decimal" disabled={busy} value={newQty} onChange={e=>NQ(e.target.value)}/></label>}{canReview&&<p className="muted">Teslim edilmiş sütlerde fiziki kantar ve depo stoğu değişmez. Kapalı muhasebe döneminde işlem yapılamaz.</p>}<label>Gerekçe<input required disabled={busy} value={reason} onChange={e=>RS(e.target.value)}/></label><button disabled={busy||!online}>{cancelMode?'Kaydı iptal et':'Miktarı güncelle'}</button> <button type="button" className="secondary" disabled={busy} onClick={()=>CT(null)}>Vazgeç</button></form></div>}</div>)}{filteredPending.map(q=><div key={q.id} style={{padding:'12px 0',borderBottom:'1px solid #e4eaf0',display:'flex',justifyContent:'space-between',gap:8}}><div><strong>{q.producerName}</strong><div className="muted">{collectionTime(q.request.p_collected_at)} · {q.issue?'İnceleme gerekli':'Gönderim bekliyor'}</div></div><strong>{number(q.request.p_quantity_liters)} L</strong></div>)}{!filteredRows.length&&!filteredPending.length&&<p>Bugün seçili vardiyada süt kaydı yok.</p>}</section>}</>}
 {canCreate&&!loading&&<><div className="mobile-action-spacer"/><div className="mobile-action-bar"><button type="button" disabled={busy||!!pending||(!run&&(!online||!canStart))||!!run&&!tanks.length} onClick={()=>{if(!run){void startCollection('QR');return}if(camera){cameraAnchor.current?.scrollIntoView({block:'center',behavior:'smooth'});return}SO(false);C(true)}}><ScanQrCode size={20}/> QR OKUT</button><button type="button" className="secondary" disabled={busy||!!pending||(!run&&(!online||!canStart))||!!run&&!tanks.length} onClick={()=>{if(!run){void startCollection('SEARCH');return}C(false);SS('');SO(true);if(searchOpen){searchAnchor.current?.scrollIntoView({block:'center',behavior:'smooth'});searchAnchor.current?.querySelector('input')?.focus({preventScroll:true})}}}><Search size={20}/> İSİMLE ARA</button>{producer&&!camera&&!searchOpen&&<button type="button" disabled={busy||syncing||!readyLocal||!prepared||exceeds} onClick={()=>{if(!tank||!liters){litersRef.current?.scrollIntoView({block:'center',behavior:'smooth'});litersRef.current?.focus();return}void save()}}><Save size={20}/> SÜT KAYDET</button>}</div></>}
 </>
}

function waPhone(raw:string|null){
 const n=(raw||'').replace(/[\s().+-]/g,'').replace(/^0090|^90|^0/,'');
 return /^5\d{9}$/.test(n)?'90'+n:'';
}
type WaRow={id:string;name:string;phone:string;am:number;pm:number;active:boolean;milk:boolean};
function WaPanel({db,day}:{db:SupabaseClient;day:string}){
 const [morning,setMorning]=useState(()=>{const h=new Date(Date.now()+10800000).getUTCHours();return h>=5&&h<16});
 const [show,toggle]=useState(false),[custom,mode]=useState(false),[draft,write]=useState(''),[search,query]=useState('');
 const [rows,setRows]=useState<WaRow[]>([]),[status,note]=useState(''),[selected,pick]=useState<string[]>([]),[opened,mark]=useState<string[]>([]);
 const [batch,start]=useState<WaRow[]>([]),[revision,reload]=useState(0);
 useEffect(()=>{
  if(!show)return;
  let live=true;
  setRows([]);note('Liste hazırlanıyor…');
  Promise.all([
   all<{id:string;full_name:string;is_active:boolean}>(i=>db.from('producers').select('id,full_name,is_active').order('full_name').order('id').range(i,i+499)),
   all<{producer_id:string;phone:string|null}>(i=>db.from('producer_private_details').select('producer_id,phone').order('producer_id').range(i,i+499)),
   all<Pick<Item,'producer_id'|'quantity_liters'|'shift'>>(i=>db.from('milk_collection_items').select('producer_id,quantity_liters,shift').eq('business_date',day).eq('status','ACTIVE').order('id').range(i,i+499))
  ]).then(([people,contacts,items])=>{
   if(!live)return;
   const phones=new Map(contacts.map(c=>[c.producer_id,waPhone(c.phone)]));
   const list:WaRow[]=people.map(p=>({id:p.id,name:p.full_name,phone:phones.get(p.id)||'',active:p.is_active,am:0,pm:0,milk:false}));
   const byId=new Map(list.map(p=>[p.id,p]));
   for(const item of items){
    const p=byId.get(item.producer_id);if(!p)continue;
    p.milk=true;p[item.shift==='MORNING'?'am':'pm']+=Number(item.quantity_liters);
   }
   setRows(list);note('');
  }).catch(()=>{if(live)note('Liste alınamadı. Bağlantıyı ve yetkileri kontrol edin.')});
  return()=>{live=false};
 },[db,day,show,revision]);
 const visible=rows.filter(p=>(custom?p.active:morning?p.am>0:p.pm>0)&&p.name.toLocaleLowerCase('tr').includes(search.trim().toLocaleLowerCase('tr')));
 const fmt=(v:number)=>v.toLocaleString('tr-TR')+' L';
 const summary=(p:WaRow)=>morning?'Sabah süt alımı: '+fmt(p.am):'Akşam süt alımı: '+fmt(p.pm)+'\nGünün toplamı: '+fmt(p.am+p.pm);
 const message=(p:WaRow)=>custom?draft.trim().replaceAll('{ad}',()=>p.name):'ALAKUZULAR GIDA\nSayın '+p.name+',\n'+day.split('-').reverse().join('.')+' tarihli süt alımınız\n'+summary(p)+'\nBereketli kazançlar dileriz.';
 const current=batch[0];
 function reset(){pick([]);start([]);query('')}
 return <div style={{marginBottom:12}}>
 <button className="secondary" onClick={()=>{reset();toggle(!show)}}>{show?'Mesajları kapat':'WhatsApp mesajları'}</button>
 {show&&<section className="panel" style={{overflowWrap:'anywhere'}}>
 <h3>{custom?'Özel mesaj':morning?'Sabah süt mesajı':'Akşam süt mesajı'} · {day.split('-').reverse().join('.')}</h3>
 {current?<><strong>{current.name} · {current.phone}</strong>
 <p style={{whiteSpace:'pre-wrap'}}>{message(current)}</p>
 <p>Listede {batch.length} kişi kaldı. Gönderimi WhatsApp’ta onaylayın.</p>
 <a style={{display:'block',padding:14,borderRadius:12,textAlign:'center',background:'#086b59',color:'white'}} href={'https://wa.me/'+current.phone+'?text='+encodeURIComponent(message(current))} target="_blank" rel="noopener noreferrer" onClick={()=>mark(old=>[...new Set([...old,current.id])])}>WhatsApp’ta aç</a>
 <button className="secondary" onClick={()=>{pick(old=>old.filter(id=>id!==current.id));start(batch.slice(1))}}>{batch.length>1?'Sıradaki':'Listeye dön'}</button>
 {batch.length>1&&<button className="secondary" onClick={()=>start([])}>Sırayı kapat</button>}</>:<>
 {!custom&&<div style={{display:'flex',gap:8,marginBottom:10}}>{[true,false].map(am=><button type="button" key={String(am)} style={{flex:1}} aria-pressed={morning===am} className={morning===am?'':'secondary'} onClick={()=>{if(am!==morning){reset();setMorning(am);mark([]);reload(revision+1)}}}>{am?'Sabah':'Akşam'}</button>)}</div>}
 <button className="secondary" onClick={()=>{reset();mark([]);mode(!custom)}}>{custom?'Süt mesajına geç':'Özel mesaj yaz'}</button>
 <button className="secondary" onClick={()=>{reset();reload(revision+1)}}>Listeyi yenile</button>
 {custom&&<textarea style={{width:'100%',minHeight:110}} maxLength={800} placeholder="Mesajınızı yazın. İsim için {ad} kullanabilirsiniz." value={draft} onChange={e=>{write(e.target.value);mark([])}}/>}
 <p>{custom?'Aktif müstahsiller':morning?'Sabah sütü alınanlar · Yalnızca sabah litresi':'Akşam sütü alınanlar · Akşam litresi ve günlük toplam'}. Yalnızca izin veren kişileri seçin. Her mesaj ayrı açılır.</p>
 <input placeholder="İsim ara" value={search} onChange={e=>query(e.target.value)}/>
 <p>{status||visible.length+' kişi · '+visible.filter(p=>!p.phone).length+' eksik veya geçersiz telefon'}</p>
 <button className="secondary" onClick={()=>pick(visible.filter(p=>p.phone).map(p=>p.id))}>Görünenleri seç</button>
 <button className="secondary" onClick={()=>pick([])}>Seçimi temizle</button>
 <button disabled={!selected.length||(custom&&!draft.trim())} onClick={()=>start(rows.filter(p=>selected.includes(p.id)&&p.phone))}>Toplu gönder ({selected.length})</button>
 <div style={{maxHeight:'45vh',overflowY:'auto'}}>
 {visible.map(p=><div key={p.id} style={{borderBottom:'1px solid #dde6e5',padding:'12px 4px',background:opened.includes(p.id)?'#dcf5ea':undefined}}>
 <label><input style={{width:20,height:20}} type="checkbox" disabled={!p.phone} checked={selected.includes(p.id)} onChange={e=>pick(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/> {p.name}</label>
 {!custom&&<div style={{whiteSpace:'pre-line'}}>{summary(p)}</div>}
 {p.phone?<button className="secondary" disabled={custom&&!draft.trim()} onClick={()=>start([p])}>{opened.includes(p.id)?'Açıldı · Tekrar aç':'Tek gönder'}</button>:'Cep telefonu eksik veya geçersiz'}
 </div>)}</div></>}</section>}</div>
}
