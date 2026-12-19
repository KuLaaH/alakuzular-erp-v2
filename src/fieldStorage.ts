// IndexedDB queue: isolated by authenticated user, never stores prices or private producer details.
export type MilkRequest={p_client_record_id:string;p_run_id:string;p_vehicle_tank_id:string;p_qr_token:string;p_quantity_liters:number;p_is_offline:boolean;p_collected_at:string;p_entry_method:string};
export type QueuedMilk={id:string;owner:string;producerId:string;producerName:string;request:MilkRequest;issue?:string};
type Stored={key:string;value:unknown};
function openDB():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open('alakuzular-field-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('records',{keyPath:'key'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Yerel veri deposu engellendi.'))})}
async function transaction<T>(mode:IDBTransactionMode,fn:(store:IDBObjectStore)=>IDBRequest):Promise<T>{const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction('records',mode);const req=fn(tx.objectStore('records'));tx.oncomplete=()=>{db.close();resolve(req.result as T)};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??req.error??Error('Yerel kayıt hatası'))}})}
export async function put(key:string,value:unknown){await transaction('readwrite',s=>s.put({key,value}))}
export async function get<T>(key:string):Promise<T|undefined>{const row=await transaction<Stored|undefined>('readonly',s=>s.get(key));return row?.value as T|undefined}
export async function remove(key:string){await transaction('readwrite',s=>s.delete(key))}
export const queueKey=(owner:string,id:string)=>'queue:'+owner+':'+id;
export async function enqueue(row:QueuedMilk){await put(queueKey(row.owner,row.id),row)}
export async function listQueue(owner:string){const prefix='queue:'+owner+':';const all=await transaction<Stored[]>('readonly',s=>s.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff')));return all.map(r=>r.value as QueuedMilk).sort((a,b)=>a.request.p_collected_at.localeCompare(b.request.p_collected_at))}
export async function hasPending(owner:string){return (await listQueue(owner)).length>0}
export async function clearSnapshot(owner:string){await remove('snapshot:'+owner)}

/** Atomically validate pending records and insert a new field entry. Existing queue
 * entries are never replaced here; sync uses enqueue only to update issue metadata. */
export async function enqueueNew(row:QueuedMilk,serverItems:{client_record_id:string;producer_id:string;vehicle_tank_id:string;quantity_liters:number;status:string}[],capacity:number){
 const db=await openDB();
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');
  let failure:Error|null=null;
  const fail=(message:string)=>{failure=Error(message);tx.abort()};
  const prefix='queue:'+row.owner+':',request=store.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
  request.onsuccess=()=>{
   const pending=(request.result as Stored[]).map(r=>r.value as QueuedMilk).filter(r=>r.request.p_run_id===row.request.p_run_id&&!serverItems.some(i=>i.client_record_id===r.id));
   const active=serverItems.filter(i=>i.status==='ACTIVE');
   if(active.some(i=>i.producer_id===row.producerId)||pending.some(r=>r.producerId===row.producerId)){fail('Bu müstahsil için kayıt zaten mevcut veya bekliyor.');return}
   const used=active.filter(i=>i.vehicle_tank_id===row.request.p_vehicle_tank_id).reduce((n,i)=>n+Number(i.quantity_liters),0)+pending.filter(r=>r.request.p_vehicle_tank_id===row.request.p_vehicle_tank_id).reduce((n,r)=>n+Number(r.request.p_quantity_liters),0);
   if(!Number.isFinite(capacity)||!Number.isFinite(used)||used+row.request.p_quantity_liters>capacity+1e-8){fail('Tank kapasitesi aşılır.');return}
   store.add({key:queueKey(row.owner,row.id),value:row});
  };
  tx.oncomplete=()=>{db.close();resolve()};
  tx.onabort=tx.onerror=()=>{db.close();reject(failure??tx.error??Error('Yerel kayıt doğrulanamadı.'))};
 });
}

export type PendingLocation={id:string;owner:string;producerId:string;producerName:string;coordinates:import('./ProducerLocation').Coordinates;issue?:string};
const locKey=(owner:string,id:string)=>'location-queue:'+owner+':'+id;
export async function enqueueLocation(row:PendingLocation){await put(locKey(row.owner,row.producerId),row)}
export async function listLocations(owner:string){const prefix='location-queue:'+owner+':';const all=await transaction<Stored[]>('readonly',s=>s.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff')));return all.map(r=>r.value as PendingLocation)}
export async function finishLocation(row:PendingLocation,coordinates:import('./ProducerLocation').Coordinates){
 const db=await openDB();
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('records','readwrite'),s=tx.objectStore('records'),key=locKey(row.owner,row.producerId),req=s.get(key);
  req.onsuccess=()=>{if(req.result?.value?.id!==row.id)return;const snap=s.get('snapshot:'+row.owner);snap.onsuccess=()=>{const old=snap.result?.value;if(old&&Array.isArray(old.directory)){s.put({key:'snapshot:'+row.owner,value:{...old,directory:old.directory.map((p:{id:string})=>p.id===row.producerId?{...p,...coordinates}:p)}})}s.delete(key)}};
  tx.oncomplete=()=>{db.close();resolve()};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??Error('Konum eşitleme hatası'))};
 });
}
export async function discardLocation(row:PendingLocation){await remove(locKey(row.owner,row.producerId))}
