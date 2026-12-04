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
