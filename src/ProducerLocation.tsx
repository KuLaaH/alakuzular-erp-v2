import type {SupabaseClient} from '@supabase/supabase-js';
import {MapPin,Navigation} from 'lucide-react';

export type Coordinates={location_latitude:number;location_longitude:number;location_accuracy:number;location_saved_at?:string|null};
export type ProducerCoordinates={location_latitude?:number|null;location_longitude?:number|null;location_accuracy?:number|null;location_saved_at?:string|null};
export const locationFields='location_latitude,location_longitude,location_accuracy,location_saved_at';
export function hasLocation(p:ProducerCoordinates|null|undefined){return !!p&&typeof p.location_latitude==='number'&&Number.isFinite(p.location_latitude)&&Math.abs(p.location_latitude)<=90&&typeof p.location_longitude==='number'&&Number.isFinite(p.location_longitude)&&Math.abs(p.location_longitude)<=180}
export function readGPS():Promise<Coordinates>{
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(Error('Bu cihazda konum alma desteklenmiyor.'));return}
  navigator.geolocation.getCurrentPosition(({coords})=>{
   const p={location_latitude:coords.latitude,location_longitude:coords.longitude,location_accuracy:coords.accuracy};
   if(!hasLocation(p)||!Number.isFinite(p.location_accuracy)||p.location_accuracy<0){reject(Error('Konum bilgisi alınamadı. Tekrar deneyin.'));return}
   resolve(p);
  },e=>reject(Error(e.code===1?'Konum izni verilmedi. Cihaz ve tarayıcı konum iznini açın.':e.code===3?'Konum alınamadı. Açık bir alanda tekrar deneyin.':'GPS konumu alınamadı. Cihazın konum hizmetini kontrol edin.')),{enableHighAccuracy:true,timeout:20000,maximumAge:0});
 });
}
export async function uploadLocation(db:SupabaseClient,id:string,p:Coordinates,replace=false){
 const {data,error}=await db.rpc('save_producer_location',{p_producer_id:id,p_latitude:p.location_latitude,p_longitude:p.location_longitude,p_accuracy:p.location_accuracy,p_replace:replace});
 if(error)throw error;
 if(!hasLocation(data)||typeof data.changed!=='boolean')throw Error('Konum kaydı doğrulanamadı.');
 return data as Coordinates&{changed:boolean};
}
export function LocationRoute({p,small=false}:{p:ProducerCoordinates;small?:boolean}){
 if(!hasLocation(p))return null;
 const dest=encodeURIComponent(p.location_latitude+','+p.location_longitude);
 return <button type="button" className="secondary" style={small?{whiteSpace:'nowrap',padding:'10px 12px'}:{}} onClick={()=>window.open('https://www.google.com/maps/dir/?api=1&destination='+dest+'&travelmode=driving','_blank','noopener,noreferrer')}><Navigation size={17}/> Yol tarifi</button>
}
export function LocationStatus({p,pending=false}:{p:ProducerCoordinates;pending?:boolean}){
 if(!hasLocation(p))return <span className="muted">Konum yok</span>;
 return <span style={{display:'inline-flex',gap:4,alignItems:'center',color:'#176b68',fontSize:13}}><MapPin size={15}/>{pending?'Gönderim bekliyor':'Konum kayıtlı'}{!pending&&p.location_accuracy!=null&&p.location_accuracy>100?' · yaklaşık konum':''}</span>
}
