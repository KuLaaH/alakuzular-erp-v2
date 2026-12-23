import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Mic,Square} from 'lucide-react';

type Recognition={
 lang:string; continuous:boolean; interimResults:boolean;
 start():void; abort():void;
 onresult:(e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
 onerror:(e:{error:string})=>void; onend:()=>void;
};
type Engine=new()=>Recognition;
export default function VoiceSearch({children,onText,disabled=false}:{children:ReactNode;onText:(text:string)=>void;disabled?:boolean}){
 const ref=useRef<Recognition|null>(null);
 const [listening,setListening]=useState(false);
 const [message,setMessage]=useState('');
 function cancel(){
   const current=ref.current;
   ref.current=null;
   current?.abort();
 }
 useEffect(()=>{setListening(false);return cancel},[disabled]);
 function toggle(){
   setMessage('');
   if(ref.current){cancel();setListening(false);return}
   const browser=window as Window & {SpeechRecognition?:Engine;webkitSpeechRecognition?:Engine};
   const Speech=browser.SpeechRecognition??browser.webkitSpeechRecognition;
   if(!Speech){setMessage('Bu tarayıcı sesli aramayı desteklemiyor. Yazarak arayabilirsiniz.');return}
   try{
     const rec=new Speech();
     ref.current=rec;
     rec.lang='tr-TR';rec.continuous=false;rec.interimResults=false;
     function finish(message=''){
       if(ref.current!==rec)return;
       ref.current=null;setListening(false);setMessage(message);
     }
     rec.onresult=e=>{
       if(ref.current!==rec)return;
       const value=e.results[0]?.[0]?.transcript.trim().replace(/[.,!?]+$/,'').trim();
       if(!value){finish('Ses anlaşılamadı. Tekrar deneyin.');return}
       finish();onText(value);
     };
     rec.onerror=e=>finish(e.error==='not-allowed'||e.error==='service-not-allowed'?'Sesli arama için mikrofon izni verin.':e.error==='network'?'Sesli arama için internet bağlantısını kontrol edin.':e.error==='audio-capture'?'Mikrofona erişilemedi.':'Ses anlaşılamadı. Tekrar deneyin.');
     rec.onend=()=>finish('Ses algılanamadı. Tekrar deneyin.');
     setListening(true);rec.start();
   }catch{ref.current=null;setListening(false);setMessage('Mikrofon açılamadı. Tarayıcı izinlerini kontrol edin.')}
 }
 const title=listening?'Dinlemeyi iptal et':'Sesli ara';
 return <div style={{minWidth:0}}>
   <div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 48px',gap:6,alignItems:'end'}} onInput={()=>{if(ref.current){cancel();setListening(false)}setMessage('')}}>
     {children}
     <button type="button" title={title} aria-label={title} aria-pressed={listening} disabled={disabled} onClick={toggle} style={{width:48,height:48,padding:0,display:'grid',placeItems:'center',background:listening?'#b42318':'#086f64',color:'white'}}>
       {listening?<Square size={20}/>:<Mic size={22}/>}
     </button>
   </div>
   {(listening||message)&&<small role="status">{listening?'Dinleniyor…':message}</small>}
 </div>
}
