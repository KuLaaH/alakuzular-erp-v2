import VoiceSearch from './VoiceSearch';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {MapPin,LocateFixed,RefreshCw,Search,Map as MapIcon,Navigation,Users} from 'lucide-react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {uploadLocation,hasLocation,locationFields,LocationRoute,LocationStatus,readGPS,type Coordinates,type ProducerCoordinates} from './ProducerLocation';

type Producer={id:string;account_code:string;full_name:string;is_active:boolean}&ProducerCoordinates;
type MapPoint={id:string;name:string;position:L.LatLngTuple};
const normalize=(value:string)=>value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const pointFor=(p:Producer):MapPoint=>({id:p.id,name:p.full_name,position:[p.location_latitude!,p.location_longitude!]});
const markerIcon=L.divIcon({className:'producer-map-marker',html:'<span></span>',iconSize:[26,34],iconAnchor:[13,32],tooltipAnchor:[0,-28]});
function LocationMap({satellite,onFailure,onLoaded,onView,points,selected,onSelect,current,fitSignal,onTileError}:{satellite:boolean;onFailure:()=>void;onLoaded:()=>void;onView:(center:L.LatLng,zoom:number)=>void;points:MapPoint[];selected:string;onSelect:(id:string)=>void;current:Coordinates|null;fitSignal:number;onTileError:(failed:boolean)=>void}){
 const element=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),pins=useRef<L.LayerGroup|null>(null),userLayer=useRef<L.LayerGroup|null>(null),markers=useRef(new Map<string,L.Marker>());
 const callbacks=useRef({onFailure,onView,onLoaded});callbacks.current={onFailure,onView,onLoaded};
 const selectRef=useRef(onSelect),tileRef=useRef(onTileError);selectRef.current=onSelect;tileRef.current=onTileError;
 useEffect(()=>{
  if(!element.current)return;
  const instance=L.map(element.current,{scrollWheelZoom:false,zoomControl:true,attributionControl:true}).setView([39,35],5);
  map.current=instance;
  const moved=()=>callbacks.current.onView(instance.getCenter(),instance.getZoom());
  instance.on('moveend',moved);moved();
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'});
  let failures=0;tiles.on('tileerror',()=>{if(++failures>=3)tileRef.current(true)});tiles.on('tileload',()=>{failures=0;tileRef.current(false)});tiles.addTo(instance);
  pins.current=L.layerGroup().addTo(instance);userLayer.current=L.layerGroup().addTo(instance);
  const observer=new ResizeObserver(()=>instance.invalidateSize({pan:false}));observer.observe(element.current);
  return()=>{observer.disconnect();instance.remove();map.current=null;pins.current=null;userLayer.current=null;markers.current.clear()};
 },[]);
 useEffect(()=>{
  const m=map.current;if(!m||!satellite)return;
  const layer=L.tileLayer.wms('https://titiler.terrascope.be/wms?TIME=2021-01-01',{
    layers:'esa-worldcover-s2rgbnir-10m-2021-v2_tcc',format:'image/png',transparent:true,version:'1.3.0',uppercase:true,
    maxNativeZoom:14,maxZoom:19,zIndex:2,updateWhenIdle:true,
    attribution:'<a href="https://esa-worldcover.org/en/data-access" target="_blank" rel="noopener noreferrer">ESA WorldCover 2021</a>'
  });
  let live=true,loaded=false,errors=0;
  function fail(){if(live){live=false;callbacks.current.onFailure()}}
  const timer=window.setTimeout(()=>{if(!loaded)fail()},60000);
  function success(){if(!live)return;if(!loaded)callbacks.current.onLoaded();loaded=true;errors=0;window.clearTimeout(timer)}
  function failure(){if(++errors>=3)fail()}
  layer.on('tileload',success).on('tileerror',failure).addTo(m);
  return()=>{live=false;window.clearTimeout(timer);layer.off('tileload',success).off('tileerror',failure);m.removeLayer(layer)};
 },[satellite]);
 function fitAll(){const m=map.current;if(!m)return;const coords=points.map(p=>p.position);if(current)coords.push([current.location_latitude,current.location_longitude]);if(coords.length)m.fitBounds(L.latLngBounds(coords),{padding:[32,32],maxZoom:17,animate:false});}
 useEffect(()=>{
  if(!map.current||!pins.current)return;
  pins.current.clearLayers();markers.current.clear();
  points.forEach(point=>{
   const marker=L.marker(point.position,{icon:markerIcon,title:point.name,alt:point.name,keyboard:true}).addTo(pins.current!);
   const name=document.createElement('span');name.textContent=point.name;marker.bindTooltip(name,{direction:'top',offset:[0,-2]});
   marker.on('click',()=>selectRef.current(point.id));markers.current.set(point.id,marker);
  });
  fitAll();
 },[points]);
 useEffect(()=>{
  const m=map.current;if(!m||!userLayer.current)return;
  userLayer.current.clearLayers();
  if(current){
   const position:L.LatLngTuple=[current.location_latitude,current.location_longitude];
   if(current.location_accuracy>0)L.circle(position,{radius:current.location_accuracy,color:'#2563eb',weight:1,fillOpacity:.09,interactive:false}).addTo(userLayer.current);
   L.circleMarker(position,{radius:8,color:'#fff',weight:3,fillColor:'#2563eb',fillOpacity:1}).bindTooltip('Bulunduğunuz konum').addTo(userLayer.current);
   fitAll();
  }
 },[current]);
 useEffect(()=>{fitAll()},[fitSignal]);
 useEffect(()=>{
  const marker=markers.current.get(selected);if(!marker||!map.current)return;
  map.current.setView(marker.getLatLng(),Math.max(map.current.getZoom(),16),{animate:false});marker.openTooltip();
 },[selected,points]);
 return <div ref={element} className="producer-map-canvas" role="region" aria-label="Müstahsil konum haritası"/>;
}

export default function ProducerMap({db,permissions,open}:{db:SupabaseClient;permissions:string[];open:(name:string)=>void}){
 const canManage=permissions.includes('producers.manage'),canRead=canManage||permissions.includes('producers.view');
 const [rows,setRows]=useState<Producer[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[search,setSearch]=useState(''),[filter,setFilter]=useState<'all'|'located'|'missing'>('all'),[includeInactive,setIncludeInactive]=useState(false),[selected,setSelected]=useState(''),[fitSignal,setFitSignal]=useState(0),[current,setCurrent]=useState<Coordinates|null>(null),[locating,setLocating]=useState(false),[gpsError,setGpsError]=useState(''),[tileError,setTileError]=useState(false);
 const [waiting,setWaiting]=useState(false),[satellite,setSatellite]=useState(false),[failed,setFailed]=useState(false),[view,setView]=useState({lat:39,lng:35,zoom:5});
 const mapPanel=useRef<HTMLElement>(null),locationLock=useRef(false);
 useEffect(()=>{let live=true;if(!canRead){setLoading(false);return}setLoading(true);setError('');void(async()=>{
 try{
  const all:Producer[]=[];
  for(let page=0;;page+=500){const {data,error}=await db.from('producers').select('id,account_code,full_name,is_active,'+locationFields).order('id').range(page,page+499);if(error)throw error;all.push(...(data??[]) as unknown as Producer[]);if(!data||data.length<500)break}
  if(live)setRows(all.sort((a,b)=>a.full_name.localeCompare(b.full_name,'tr')));
 }catch(e){if(live)setError((e as {message?:string})?.message??'Müstahsil konumları alınamadı.')}finally{if(live)setLoading(false)}
 })();return()=>{live=false}},[db,canRead,reload]);
 const base=useMemo(()=>rows.filter(r=>r.is_active||(canManage&&includeInactive)),[rows,canManage,includeInactive]);
 const located=base.filter(hasLocation).length,missing=base.length-located;
 const matching=useMemo(()=>{const terms=normalize(search.trim()).split(/\s+/).filter(Boolean);return base.filter(r=>(filter==='all'||hasLocation(r)===(filter==='located'))&&terms.every(t=>normalize(r.full_name+' '+r.account_code).includes(t)))},[base,search,filter]);
 const points=useMemo(()=>matching.filter(hasLocation).map(pointFor),[matching]);
 const chosen=matching.find(p=>p.id===selected);
 const target=chosen&&hasLocation(chosen)?pointFor(chosen).position:null;
 const center=target?target.join(','):[view.lat,view.lng].join(',');
 const google='https://www.google.com/maps/@?api=1&map_action=map&center='+encodeURIComponent(center)+'&zoom='+(target?18:Math.min(19,Math.max(2,Math.round(view.zoom))))+'&basemap=satellite';
 useEffect(()=>{if(selected&&!matching.some(p=>p.id===selected))setSelected('')},[matching,selected]);
 function choose(id:string,fromList=false){setSelected(id);if(fromList&&window.matchMedia('(max-width: 760px)').matches)mapPanel.current?.scrollIntoView({block:'start',behavior:'smooth'})}
 const canPin=canManage||(canRead&&permissions.includes('collection.create'));
 const [pinNotice,setPinNotice]=useState('');
 async function pin(p:Producer){
 if(!canPin||!p.is_active||locationLock.current)return;
 if(!navigator.onLine){setGpsError(hasLocation(p)?'Konum düzeltmek için internet bağlantısı gerekli.':'Çevrimdışı konum eklemek için Süt toplama ekranını kullanın.');return}
 locationLock.current=true;setLocating(true);setGpsError('');setPinNotice('');
 try{
 const coords=await readGPS();
 if(!window.confirm(p.full_name+' · '+p.account_code+(hasLocation(p)?' için kayıtlı konum şu an bulunduğunuz yerle değiştirilsin mi?':' için bulunduğunuz konum kaydedilsin mi?')+'\nGPS hassasiyeti yaklaşık '+Math.round(coords.location_accuracy)+' metre.'))return;
 const {changed,...saved}=await uploadLocation(db,p.id,coords,hasLocation(p));
 setRows(old=>old.map(row=>row.id===p.id?{...row,...saved}:row));
 setFilter(f=>f==='missing'?'all':f);
 setPinNotice(p.full_name+(changed?' için konum kaydedildi.':' için daha önce kaydedilen konum korundu.'));
 }catch(e){setGpsError((e as {message?:string})?.message||'Konum kaydedilemedi.')}
 finally{locationLock.current=false;setLocating(false)}
 }
 async function locate(){if(locationLock.current)return;locationLock.current=true;setLocating(true);setGpsError('');try{const value=await readGPS();setSelected('');setCurrent(value)}catch(e){setGpsError(e instanceof Error?e.message:'Konum alınamadı.')}finally{locationLock.current=false;setLocating(false)}}
 function resetView(){setSelected('');setFitSignal(n=>n+1)}
 if(!canRead)return <section className="panel"><p>Bu ekranı görüntüleme yetkiniz bulunmuyor.</p></section>;
 return <>
 <div className="pagehead"><div><h1>Müstahsil haritası</h1><p>Kayıtlı süt alma noktaları</p></div><button className="secondary" disabled={loading} onClick={()=>setReload(n=>n+1)}><RefreshCw size={16}/> Yenile</button></div>
 {error&&<p className="error" role="alert">{error}</p>}
 <div className="producer-map-summary" aria-label="Konum durumu">
 <button type="button" className={filter==='all'?'map-total active':'map-total'} onClick={()=>setFilter('all')}><Users size={19}/><span>Toplam</span><strong>{loading?'—':base.length}</strong></button>
 <button type="button" className={filter==='located'?'map-total active':'map-total'} onClick={()=>setFilter('located')}><MapPin size={19}/><span>Konumu kayıtlı</span><strong>{loading?'—':located}</strong></button>
 <button type="button" className={filter==='missing'?'map-total active':'map-total'} onClick={()=>setFilter('missing')}><MapPin size={19}/><span>Konum eksik</span><strong>{loading?'—':missing}</strong></button>
 </div>
 <div className="producer-map-layout">
 <section className="panel producer-map-directory"><h2>Müstahsiller</h2>
 <VoiceSearch onText={text=>setSearch(text)}><label><span><Search size={16}/> İsim veya hesap kodu</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Müstahsil ara"/></label></VoiceSearch>
 {canManage&&<label className="producer-map-inactive"><input type="checkbox" checked={includeInactive} onChange={e=>setIncludeInactive(e.target.checked)}/> Pasif müstahsilleri de göster</label>}
 <div className="producer-map-list" aria-label="Müstahsil listesi">{loading?<p>Konumlar yükleniyor…</p>:matching.length===0?<p className="muted">Müstahsil bulunamadı.</p>:matching.map(p=><button key={p.id} type="button" className={'producer-map-row'+(selected===p.id?' selected':'')} onClick={()=>choose(p.id,true)}><span><strong>{p.full_name}</strong><small>{p.account_code}{!p.is_active?' · Pasif':''}</small></span><span className={'producer-map-row-pin '+(hasLocation(p)?'has-pin':'no-pin')} title={hasLocation(p)?'Konum kayıtlı':'Konum eksik'}><MapPin size={19}/></span></button>)}</div>
 <small className="muted">{matching.length} müstahsil · {points.length} konum</small>
 </section>
 <section className="panel producer-map-panel" ref={mapPanel}>
 <div className="producer-map-toolbar"><button type="button" className="secondary" disabled={!points.length&&!current} onClick={resetView}><MapIcon size={17}/> Tüm noktalar</button><button type="button" className="secondary" disabled={locating} onClick={()=>void locate()}><LocateFixed size={17}/> {locating?'Konum alınıyor…':'Konumumu göster'}</button></div>
 <div className="producer-map-toolbar" role="group" aria-label="Harita görünümü">
 {[false,true].map(mode=><button key={String(mode)} type="button" aria-pressed={satellite===mode} style={{flex:1}} className={satellite===mode?'':'secondary'} onClick={()=>{setFailed(false);if(satellite!==mode)setWaiting(mode);setSatellite(mode)}}>{mode?'Uydu':'Yol haritası'}</button>)}
 </div>
 {failed&&<p className="muted" role="status">Uydu görüntüsü yüklenemedi. Yol haritasına dönüldü. Google Haritalar bağlantısını deneyebilirsiniz.</p>}
 {satellite&&<small style={{display:'block',marginBottom:8}} role="status">{waiting?'Uydu görüntüsü yükleniyor…':'2021 uydu görüntüsü · 10 m çözünürlük'}</small>}
 <a style={{display:'inline-block',color:'#12665e',fontWeight:600,padding:'6px 0 14px'}} href={google} target="_blank" rel="noopener noreferrer">{target?'Seçili noktayı':'Harita merkezini'} Google Haritalar’da uydu görünümünde aç ↗</a>
 {pinNotice&&<p role="status">{pinNotice}</p>}{gpsError&&<p className="error" role="alert">{gpsError}</p>}
 {tileError&&<p className="muted">Harita görüntüsü yüklenemiyor. Bağlantıyı kontrol edin; kayıtlı konumlara listeden yol tarifi açabilirsiniz.</p>}
 <LocationMap satellite={satellite} onLoaded={()=>setWaiting(false)} onFailure={()=>{setWaiting(false);setSatellite(false);setFailed(true)}} onView={(p,zoom)=>setView({lat:p.lat,lng:p.lng,zoom})} points={points} selected={selected} onSelect={choose} current={current} fitSignal={fitSignal} onTileError={setTileError}/>
 {!loading&&!points.length&&<p className="muted" style={{marginTop:8}}>{filter==='missing'?'Bu listede konumu eksik olan müstahsiller var.':search?'Aramaya uygun kayıtlı konum yok.':'Henüz görüntülenecek konum yok.'}</p>}
 {chosen?<div className="producer-map-selected"><div><strong>{chosen.full_name}</strong><small>{chosen.account_code}</small><LocationStatus p={chosen}/>{hasLocation(chosen)&&chosen.location_saved_at&&<small>{new Date(chosen.location_saved_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})}</small>}</div>{hasLocation(chosen)&&<LocationRoute p={chosen}/>}{canPin&&chosen.is_active?<button type="button" disabled={locating||loading} onClick={()=>void pin(chosen)}><MapPin size={17}/>{locating?'Konum alınıyor…':hasLocation(chosen)?'Konumu düzelt':'Konum ekle'}</button>:!hasLocation(chosen)&&<span className="muted">Konum kayıtlı değil.</span>}</div>:<div className="producer-map-hint"><Navigation size={16}/> Yol tarifi için haritadan veya listeden bir müstahsil seçin.</div>}
 <div className="producer-map-footer">{satellite?<span>© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></span>:<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Harita hatası bildir</a>}<span>Yol tarifi Google Haritalar'da açılır.</span></div>
 </section></div>
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:16}}>{permissions.includes('collection.create')&&<button className="secondary" onClick={()=>open('Süt toplama')}>Süt toplamaya dön</button>}{canManage&&<button className="secondary" onClick={()=>open('Müstahsiller')}>Müstahsil kartları</button>}</div>
 </>
}
