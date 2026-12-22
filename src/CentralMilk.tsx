import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Scale,Warehouse,History} from 'lucide-react';
import Weighbridge from './Weighbridge';
import Reports from './Reports';
import MilkWarehouse from './MilkWarehouse';
type Tab='receive'|'tanks'|'history';
export default function CentralMilk({db,permissions}:{db:SupabaseClient;permissions:string[]}){
 const receive=permissions.includes('delivery.create'),deliveryHistory=permissions.includes('delivery.create')||permissions.includes('delivery.approve')||permissions.includes('warehouse.view'),tanks=permissions.includes('warehouse.view')||permissions.includes('quality.view'),stockHistory=permissions.includes('warehouse.view');
 const tabs:{id:Tab;label:string;icon:typeof Scale}[]=[...(receive?[{id:'receive' as const,label:'Süt teslim',icon:Scale}]:[]),...(tanks?[{id:'tanks' as const,label:'Tanklar',icon:Warehouse}]:[]),...(deliveryHistory||stockHistory?[{id:'history' as const,label:'Geçmiş',icon:History}]:[])];
 const [tab,T]=useState<Tab>(tabs[0]?.id??'history');
 const [showDispatch,setShowDispatch]=useState(false);
 const active=tabs.find(t=>t.id===tab)?.id??tabs[0]?.id;
 return <><div className="pagehead milk-pagehead"><h1>Merkez kantar ve depo</h1></div><div role="group" aria-label="Merkez işlemleri" style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap'}}>{tabs.map(t=><button key={t.id} type="button" aria-pressed={active===t.id} className={active===t.id?'':'secondary'} style={{flex:1,minHeight:52,display:'flex',alignItems:'center',justifyContent:'center',gap:6,padding:'10px 8px'}} onClick={()=>{if(t.id!==tab)setShowDispatch(false);T(t.id)}}><t.icon size={20}/> {t.label}</button>)}</div>{active==='receive'&&receive&&<Weighbridge db={db} permissions={permissions} section="receive"/>}{active==='tanks'&&tanks&&<>
 {stockHistory&&<>
 <button type="button" className="secondary" style={{width:'100%',marginBottom:12}} aria-expanded={showDispatch} aria-controls="dispatch-history" onClick={()=>setShowDispatch(open=>!open)}>
 <History size={18}/> {showDispatch?'Çıkış Geçmişini Kapat':'Dışarı Süt Çıkış Geçmişi'}
 </button>
 <div id="dispatch-history" hidden={!showDispatch}>
 {showDispatch&&<Reports db={db} permissions={permissions} dispatchOnly/>}
 </div>
 </>}
 <MilkWarehouse db={db} permissions={permissions} section="tanks"/></>}{active==='history'&&<>{deliveryHistory&&<Weighbridge db={db} permissions={permissions} section="history"/>}{stockHistory&&<div style={{marginTop:16}}><MilkWarehouse db={db} permissions={permissions} section="history"/></div>}</>}{!active&&<p>Bu bölüm için görüntüleme yetkiniz yok.</p>}</>
}
