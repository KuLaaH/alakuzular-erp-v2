import {memo,useEffect,useRef} from 'react';

const farm=`<svg class="ak-land" viewBox="0 0 600 405" aria-hidden="true">
<defs><linearGradient id="ak-metal" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#f0faf9"/><stop offset="1" stop-color="#85b4b7"/></linearGradient><g id="ak-tree"><path stroke="#456452" stroke-width="5" d="M0 0v-34"/><ellipse cy="-44" rx="13" ry="37" fill="#13796a"/><ellipse cx="-4" cy="-49" rx="8" ry="29" fill="#419b76"/></g><path id="ak-blade" d="M454 171L450 118L459 106L462 121L459 171Z" fill="white"/><linearGradient id="ak-sky" x2="0" y2="1"><stop stop-color="#081430"/><stop offset=".6" stop-color="#283f75"/><stop offset="1" stop-color="#b26980"/></linearGradient>
<linearGradient id="ak-beam"><stop stop-color="#fff7af" stop-opacity=".9"/><stop offset="1" stop-color="#ffe689" stop-opacity="0"/></linearGradient>
<radialGradient id="ak-glow"><stop stop-color="#ffbd4b" stop-opacity=".75"/><stop offset="1" stop-color="#ffab44" stop-opacity="0"/></radialGradient></defs>
<g class="ak-night ak-sky"><path fill="url(#ak-sky)" d="M0 0H600V240H0Z"/></g>
<g class="ak-night" fill="#fff9cf">
<path d="M411 38a30 30 0 1 0 35 42 32 32 0 0 1-35-42"/>
<circle cx="25" cy="18" r="1"/><circle cx="48" cy="68" r="2"/><circle cx="71" cy="21" r="3"/><circle cx="94" cy="83" r="1"/><circle cx="117" cy="48" r="2"/><circle cx="140" cy="19" r="3"/><circle cx="163" cy="99" r="1"/><circle cx="186" cy="82" r="2"/><circle cx="209" cy="71" r="3"/><circle cx="232" cy="66" r="1"/><circle cx="255" cy="67" r="2"/><circle cx="278" cy="74" r="3"/><circle cx="301" cy="87" r="1"/><circle cx="324" cy="106" r="2"/><circle cx="347" cy="28" r="3"/><circle cx="370" cy="59" r="1"/><circle cx="393" cy="96" r="2"/><circle cx="416" cy="36" r="3"/><circle cx="439" cy="85" r="1"/><circle cx="462" cy="37" r="2"/><circle cx="485" cy="98" r="3"/><circle cx="508" cy="62" r="1"/><circle cx="531" cy="32" r="2"/><circle cx="554" cy="111" r="3"/>
</g>
<g class="ak-sun"><circle cx="480" cy="93" r="76" fill="currentColor" opacity=".24"/><circle cx="480" cy="93" r="58" fill="currentColor"/></g>
<g class="ak-cloud" fill="#ffffffbc"><path id="ak-c" d="M25 120q2-22 31-20q24-48 58-5q27-5 33 25Z"/><use href="#ak-c" transform="translate(266 6) scale(.62)"/></g>
<path fill="#78b9ab" d="M0 170Q80 118 190 186T412 170T610 152V400H0"/>
<path fill="#b8d886" d="M0 217Q160 130 366 216T610 196V400H0"/>
<path fill="#77b57d" d="M0 250Q170 290 365 218T610 202V400H0"/>
<path d="M449 246L454 171H460L468 246" fill="#e7f1e5"/><g class="ak-mill"><use href="#ak-blade"/><use href="#ak-blade" transform="rotate(120 457 171)"/><use href="#ak-blade" transform="rotate(240 457 171)"/><circle cx="457" cy="171" r="6" fill="#176459"/></g>
<use href="#ak-tree" x="67" y="258"/><use href="#ak-tree" x="103" y="244"/><use href="#ak-tree" x="520" y="260"/>
<path fill="#fff5d7" d="M125 260v-57l46-39 49 42v54"/><path fill="#edc491" d="M220 203h99v57h-99"/><path fill="#bd5438" d="M170 161h105l54 48H220"/><path stroke="#853f31" stroke-width="8" fill="none" d="M116 211l54-50 52 50"/><path fill="#337065" d="M148 262v-44h46v44M240 220h22v19h-22M280 220h22v19h-22"/><circle cx="170" cy="193" r="10" fill="#275c54"/><path d="M148 218l46 44m0-44-46 44" stroke="#fff" stroke-width="3"/>
<path fill="#39996b" d="M0 249Q150 229 340 266T610 243V410H0"/><path d="M0 307H600" stroke="#dce6c3" stroke-width="44"/><path d="M0 308H600" stroke="#fff" stroke-width="3" stroke-dasharray="23 18"/>
<g class="ak-night" fill="#ffe789"><circle cx="170" cy="193" r="8"/><path d="M240 220h22v19h-22Z M280 220h22v19h-22Z"/><circle cx="251" cy="229" r="32" fill="url(#ak-glow)"/><circle cx="291" cy="229" r="32" fill="url(#ak-glow)"/><path stroke="#956439" stroke-width="2" d="M251 220v19m40-19v19"/></g>
<g class="ak-truck"><g class="ak-night"><path fill="url(#ak-beam)" d="M149 286L262 282V325L149 295Z"/><circle cx="151" cy="291" r="15" fill="url(#ak-glow)"/></g><ellipse cx="78" cy="314" rx="76" ry="6" fill="#13394438"/><rect x="6" y="249" width="99" height="48" rx="21" fill="url(#ak-metal)"/><path d="M106 259h28l17 24v20h-45" fill="#07554e"/><path fill="#c1eeee" d="M115 265h16l11 17h-27"/><path d="M6 298H152" stroke="#224443" stroke-width="7"/><text x="55" y="276" text-anchor="middle" fill="#006858" font-size="10" font-weight="800">ALAKUZULAR</text><g id="ak-wheel"><circle cx="30" cy="305" r="12" fill="#153b39"/><circle cx="30" cy="305" r="5" fill="#d8ece9"/></g><use href="#ak-wheel" x="96"/><g class="ak-night"><circle cx="149" cy="291" r="5" fill="#fffbd1"/><circle cx="7" cy="296" r="4" fill="#ff6549"/></g></g>
<path class="ak-near" fill="#116d58" d="M0 350Q180 308 362 357T600 332V405H0"/>
<path fill="#e1f8ef" d="M0 363Q173 428 355 365T610 376V405H0"/><path class="ak-cloud" fill="white" d="M-80 379Q75 342 245 383T630 354V420H-80"/>
</svg>`;
export const farmCSS=`
.ak-farm{position:absolute;bottom:0;right:0;pointer-events:none;overflow:hidden;width:100%}
.ak-land{width:100%;display:block}
.ak-banner .ak-farm{-webkit-mask-image:linear-gradient(to right,transparent,#000 19%);mask-image:linear-gradient(to right,transparent,#000 19%)}
.ak-night{opacity:0}
@media(prefers-reduced-motion:no-preference){
.ak-night,.login .intro:before,.ak-banner:before{animation:akNight 16s linear -7s infinite}
.login .intro:before,.ak-banner:before{content:"";position:absolute;inset:0;background:linear-gradient(#081430,#283f75 65%,#b26980);pointer-events:none}
.ak-banner:before{z-index:-2;background:linear-gradient(120deg,#07172a,#142953 85%)}
.login .intro .ak-sky,.ak-banner .ak-sky{display:none}
.login .intro .brand,.login .intro h1{position:relative;z-index:1;animation:akInk 16s linear -7s infinite}
.ak-land [fill="#78b9ab"]{animation:akShade0 16s linear -7s infinite}
@keyframes akShade0{0%,7%,93%,100%{fill:#233c5d}27%,73%{fill:#78b9ab}}
.ak-land [fill="#b8d886"]{animation:akShade1 16s linear -7s infinite}
@keyframes akShade1{0%,7%,93%,100%{fill:#254763}27%,73%{fill:#b8d886}}
.ak-land [fill="#77b57d"]{animation:akShade2 16s linear -7s infinite}
@keyframes akShade2{0%,7%,93%,100%{fill:#193954}27%,73%{fill:#77b57d}}
.ak-land [fill="#39996b"]{animation:akShade3 16s linear -7s infinite}
@keyframes akShade3{0%,7%,93%,100%{fill:#102f45}27%,73%{fill:#39996b}}
.ak-land [fill="#fff5d7"]{animation:akShade4 16s linear -7s infinite}
@keyframes akShade4{0%,7%,93%,100%{fill:#47526c}27%,73%{fill:#fff5d7}}
.ak-land [fill="#edc491"]{animation:akShade5 16s linear -7s infinite}
@keyframes akShade5{0%,7%,93%,100%{fill:#394361}27%,73%{fill:#edc491}}
.ak-land [fill="#bd5438"]{animation:akShade6 16s linear -7s infinite}
@keyframes akShade6{0%,7%,93%,100%{fill:#592f42}27%,73%{fill:#bd5438}}
.ak-land [fill="#e7f1e5"]{animation:akShade7 16s linear -7s infinite}
@keyframes akShade7{0%,7%,93%,100%{fill:#8292aa}27%,73%{fill:#e7f1e5}}
.ak-land [fill="#13796a"]{animation:akShade8 16s linear -7s infinite}
@keyframes akShade8{0%,7%,93%,100%{fill:#092535}27%,73%{fill:#13796a}}
.ak-land [fill="#419b76"]{animation:akShade9 16s linear -7s infinite}
@keyframes akShade9{0%,7%,93%,100%{fill:#154052}27%,73%{fill:#419b76}}
.ak-land [stroke="#dce6c3"]{animation:akShade10 16s linear -7s infinite}
@keyframes akShade10{0%,7%,93%,100%{stroke:#424e63}27%,73%{stroke:#dce6c3}}
.ak-near{animation:akNear 16s linear -7s infinite}
.ak-land>g.ak-cloud{animation:akFloat 12s ease-in-out infinite alternate,akCloudLight 16s linear -7s infinite}
}
@keyframes akNight{0%,7%,93%,100%{opacity:1}15%,85%{opacity:.62}27%,73%{opacity:0}}
@keyframes akInk{0%,13%,87%,100%{color:white;text-shadow:0 1px 4px #07172a}16%,84%{color:#103d38;text-shadow:0 1px 4px #fff9}27%,73%{color:#103d38;text-shadow:none}}
@keyframes akNear{0%,9%,91%,100%{fill:#09263a}27%,73%{fill:#116d58}}
@keyframes akCloudLight{0%,9%,91%,100%{opacity:.19}27%,73%{opacity:1}}
.ak-truck,.ak-sun{animation:akDrive 16s linear -7s infinite}
.ak-sun{animation-name:akDay;color:#fff4bc}
@keyframes akDay{
0%{transform:translate(-390px,185px);color:#ffad67}
12%{transform:translate(-345px,104px);color:#ffbb69}
25%{transform:translate(-280px,10px);color:#ffe194}
38%{transform:translate(-218px,-8px);color:#fff2b4}
50%{transform:translate(-160px,-12px);color:#fff9cf}
62%{transform:translate(-102px,-8px);color:#fff2b4}
75%{transform:translate(-40px,10px);color:#ffde91}
88%{transform:translate(25px,104px);color:#ffae67}
100%{transform:translate(60px,185px);color:#ff9961}
}
.ak-cloud{animation:akFloat 12s ease-in-out infinite alternate}
.ak-mill{transform-box:view-box;transform-origin:457px 171px;animation:akSpin 7s linear infinite}
@media(prefers-reduced-motion:reduce){.ak-farm *{animation:none!important}.ak-truck{transform:translateX(340px)}}
@keyframes akDrive{from{transform:translateX(-155px)}to{transform:translateX(602px)}}
@keyframes akFloat{to{transform:translateX(60px)}}
@keyframes akSpin{to{transform:rotate(360deg)}}`;
export const Farm=memo(function Farm(){return <div className="ak-farm" aria-hidden="true" dangerouslySetInnerHTML={{__html:farm}}/>});
export function Tank({percent}:{percent:number}){
 if(!Number.isFinite(percent))return null;
 return <div className="ak-tank" aria-hidden="true"><div style={{visibility:percent<=0?'hidden':'visible',height:Math.min(100,Math.max(0,percent))+'%'}}><svg width="160" height="10" viewBox="0 0 160 10"><path fill="white" d="M0 5q10-6 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0v5H0Z"/></svg></div></div>
}
export function Liters({value,text}:{value:number|null;text:string}){
 const node=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
 const el=node.current;
 if(!el||!value||value<1||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const amount=value;const start=performance.now();let id=0;
 function tick(now:number){if(!el||!value)return;
 const k=Math.min(1,Math.max(0,(now-start)/650));
 if(k===1){el.textContent=text;return}
 el.textContent=Math.floor(amount*(1-(1-k)**3)).toLocaleString('tr-TR');id=requestAnimationFrame(tick)}
 id=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(id);el.textContent=text}
 },[value,text]);
 return <span aria-label={text}><span ref={node} aria-hidden="true">{text}</span></span>
}