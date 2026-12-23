import {useEffect,useState,useRef} from 'react';
import {Pause,Play} from 'lucide-react';
const farm=`<svg class="ak-land" viewBox="0 0 600 405" aria-hidden="true">
<defs><linearGradient id="ak-metal" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#f0faf9"/><stop offset="1" stop-color="#85b4b7"/></linearGradient><g id="ak-tree"><path stroke="#456452" stroke-width="5" d="M0 0v-34"/><ellipse cy="-44" rx="13" ry="37" fill="#13796a"/><ellipse cx="-4" cy="-49" rx="8" ry="29" fill="#419b76"/></g><path id="ak-blade" d="M454 171L450 118L459 106L462 121L459 171Z" fill="white"/></defs>
<circle cx="480" cy="93" r="63" fill="#fff4bc"/><circle cx="480" cy="93" r="76" fill="#fff7ce55"/>
<g class="ak-cloud" fill="#ffffffbc"><path id="ak-c" d="M25 120q2-22 31-20q24-48 58-5q27-5 33 25Z"/><use href="#ak-c" transform="translate(266 6) scale(.62)"/></g>
<path fill="#78b9ab" d="M0 170Q80 118 190 186T412 170T610 152V400H0"/>
<path fill="#b8d886" d="M0 217Q160 130 366 216T610 196V400H0"/>
<path fill="#77b57d" d="M0 250Q170 290 365 218T610 202V400H0"/>
<path d="M449 246L454 171H460L468 246" fill="#e7f1e5"/><g class="ak-mill"><use href="#ak-blade"/><use href="#ak-blade" transform="rotate(120 457 171)"/><use href="#ak-blade" transform="rotate(240 457 171)"/><circle cx="457" cy="171" r="6" fill="#176459"/></g>
<use href="#ak-tree" x="67" y="258"/><use href="#ak-tree" x="103" y="244"/><use href="#ak-tree" x="520" y="260"/>
<path fill="#fff5d7" d="M125 260v-57l46-39 49 42v54"/><path fill="#edc491" d="M220 203h99v57h-99"/><path fill="#bd5438" d="M170 161h105l54 48H220"/><path stroke="#853f31" stroke-width="8" fill="none" d="M116 211l54-50 52 50"/><path fill="#337065" d="M148 262v-44h46v44M240 220h22v19h-22M280 220h22v19h-22"/><circle cx="170" cy="193" r="10" fill="#275c54"/><path d="M148 218l46 44m0-44-46 44" stroke="#fff" stroke-width="3"/>
<path fill="#39996b" d="M0 249Q150 229 340 266T610 243V410H0"/><path d="M0 307H600" stroke="#dce6c3" stroke-width="44"/><path d="M0 308H600" stroke="#fff" stroke-width="3" stroke-dasharray="23 18"/>
<g class="ak-truck"><ellipse cx="78" cy="314" rx="76" ry="6" fill="#13394438"/><rect x="6" y="249" width="99" height="48" rx="21" fill="url(#ak-metal)"/><path d="M106 259h28l17 24v20h-45" fill="#07554e"/><path fill="#c1eeee" d="M115 265h16l11 17h-27"/><path d="M6 298H152" stroke="#224443" stroke-width="7"/><text x="55" y="276" text-anchor="middle" fill="#006858" font-size="10" font-weight="800">ALAKUZULAR</text><g id="ak-wheel"><circle cx="30" cy="305" r="12" fill="#153b39"/><circle cx="30" cy="305" r="5" fill="#d8ece9"/></g><use href="#ak-wheel" x="96"/></g>
<path fill="#116d58" d="M0 350Q180 308 362 357T600 332V405H0"/>
<path fill="#e1f8ef" d="M0 363Q173 428 355 365T610 376V405H0"/><path class="ak-cloud" fill="white" d="M-80 379Q75 342 245 383T630 354V420H-80"/>
</svg>`;
export const farmCSS=`
.ak-farm{position:absolute;bottom:0;right:0;pointer-events:none;overflow:hidden;width:100%}
.ak-land{width:100%;display:block}
.ak-truck{animation:akDrive 16s linear -7s infinite}
.ak-cloud{animation:akFloat 12s ease-in-out infinite alternate}
.ak-mill{transform-origin:457px 171px;animation:akSpin 10s linear infinite}
.ak-stop .ak-farm *{animation-play-state:paused!important}
.ak-switch{display:inline-grid!important;place-items:center;width:36px;height:36px;min-width:36px;padding:0!important;border-radius:50%;background:white;color:#095849;border:1px solid #d3e8df;cursor:pointer;z-index:2}
@keyframes akDrive{from{transform:translateX(-165px)}to{transform:translateX(610px)}}
@keyframes akFloat{to{transform:translateX(60px)}}
@keyframes akSpin{to{transform:rotate(360deg)}}`;
function paused(){try{const v=localStorage.getItem('ak.motion');if(v)return v==='off'}catch{}return matchMedia('(prefers-reduced-motion: reduce)').matches}
export function Motion(){
 const [off,set]=useState(paused);
 useEffect(()=>{document.documentElement.classList.toggle('ak-stop',off)},[off]);
 const label=off?'Hareketleri aç':'Hareketleri durdur';
 return <button type="button" title={label} aria-label={label} className="ak-switch" onClick={()=>{try{localStorage.setItem('ak.motion',off?'on':'off')}catch{}set(!off)}}>{off?<Play size={16}/>:<Pause size={16}/>}</button>
}
export function Farm(){return <div className="ak-farm" aria-hidden="true" dangerouslySetInnerHTML={{__html:farm}}/>}
export function Tank({percent}:{percent:number}){
 if(!Number.isFinite(percent))return null;
 return <div className="ak-tank" aria-hidden="true"><div style={{visibility:percent<=0?'hidden':'visible',height:Math.min(100,Math.max(0,percent))+'%'}}><svg width="160" height="10" viewBox="0 0 160 10"><path fill="white" d="M0 5q10-6 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0v5H0Z"/></svg></div></div>
}
export function Liters({value,text}:{value:number|null;text:string}){
 const node=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
 const el=node.current;
 if(!el||!value||value<1||paused())return;
 const amount=value;const start=performance.now();let id=0;
 function tick(now:number){if(!el||!value)return;
 const k=Math.min(1,Math.max(0,(now-start)/650));
 if(k===1||document.documentElement.classList.contains('ak-stop')){el.textContent=text;return}
 el.textContent=Math.floor(amount*(1-(1-k)**3)).toLocaleString('tr-TR');id=requestAnimationFrame(tick)}
 id=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(id);el.textContent=text}
 },[value,text]);
 return <span aria-label={text}><span ref={node} aria-hidden="true">{text}</span></span>
}