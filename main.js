import * as THREE from 'three';
import {TRACKS,buildTrack,VOID,TUNNEL} from './track.js';
import {Car,H,authorRun,pilot,rec} from './physics.js';
import {buildWorld,loadFor} from './world.js';
import {Pipe,U} from './gfx.js';
import {makeCar,PAINTS} from './carmesh.js';
import {Sound} from './sound.js';
const $=i=>document.getElementById(i),V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,damp=(r,dt)=>1-Math.exp(-r*dt);
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,coarse=matchMedia('(pointer:coarse)').matches;
const store={get(k,d){try{const v=localStorage.getItem('trackracer:'+k);return v?JSON.parse(v):d}catch{return d}},set(k,v){try{localStorage.setItem('trackracer:'+k,JSON.stringify(v))}catch{}}};
const opt=Object.assign({help:true,ghost:true,snd:true,blur:!calm,high:!coarse,paint:0,track:0,cam:0},store.get('opt',{}));
const fmt=t=>{const m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(3)};

// ---------- renderer ----------
const R=new THREE.WebGLRenderer({canvas:$('cv'),antialias:false,alpha:false,depth:false,stencil:false,powerPreference:'high-performance'});
R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;R.toneMapping=THREE.NoToneMapping;R.outputColorSpace=THREE.LinearSRGBColorSpace;R.info.autoReset=false;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(70,1,.15,9000);cam.layers.enable(1);cam.layers.enable(2);
const pipe=new Pipe(R),F=pipe.F;
// live reflections for the car: one face of a small cube map around it is redrawn every frame
const cubeRT=new THREE.WebGLCubeRenderTarget(192,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}),cube=new THREE.CubeCamera(.6,6000,cubeRT);let face=0,cubeAll=2;scene.add(cube);U.tCube.value=cubeRT.texture;
function reflect(p,all){cube.position.copy(p);cube.updateMatrixWorld(true);if(cube.coordinateSystem!==R.coordinateSystem){cube.coordinateSystem=R.coordinateSystem;cube.updateCoordinateSystem()}const s=U.ssrK.value,sh=R.shadowMap.autoUpdate;U.ssrK.value=0;const co=U.carOn.value;U.carOn.value=0;for(let k=0;k<(all?6:1);k++){face=(face+1)%6;cubeRT.texture.generateMipmaps=k===(all?5:0);R.setRenderTarget(cubeRT,face);R.render(scene,cube.children[face]);R.shadowMap.autoUpdate=false}R.shadowMap.autoUpdate=sh;U.ssrK.value=s;U.carOn.value=co;R.setRenderTarget(null)}
// quality steps: the game drops one when frames take too long, so it stays smooth on slower machines
const TIERS=[[1.5,1,1],[1.2,1,1],[1,1,2],[1,0,3],[.82,0,6],[.66,0,0]];let tier=opt.high?0:3;const gpu=(()=>{try{const g=R.getContext(),x=g.getExtension('WEBGL_debug_renderer_info');return String(x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER))}catch{return''}})();
let ratio=Math.min(devicePixelRatio||1,TIERS[tier][0]);const setTier=n=>{tier=clamp(n,0,TIERS.length-1);const r=Math.min(devicePixelRatio||1,TIERS[tier][0]);if(Math.abs(r-ratio)>.01){ratio=r;size()}};
function size(){const w=innerWidth,h=innerHeight;R.setPixelRatio(ratio);R.setSize(w,h,false);const v=R.getDrawingBufferSize(new THREE.Vector2());pipe.size(v.x,v.y);cam.aspect=w/h;cam.updateProjectionMatrix()}
addEventListener('resize',size);

// ---------- cars, particles, skid marks ----------
const me=makeCar(opt.paint);scene.add(me.root);me.root.traverse(o=>o.layers.set(1));
const gA=makeCar(0,'#ffd257'),gP=makeCar(0,'#5cc8ff');scene.add(gA.root,gP.root);for(const g of[gA,gP])g.root.traverse(o=>o.layers.set(1));
const head=new THREE.SpotLight('#fff3dc',0,150,.36,1,1.25);head.position.set(0,1.5,1.2);head.target.position.set(0,-.3,30);me.root.add(head,head.target);
const rearGlow=new THREE.PointLight('#ff2a18',0,9,1.6);rearGlow.position.set(0,.5,-2.6);me.root.add(rearGlow);const fill=new THREE.PointLight('#cfe0ff',0,16,1.4);fill.position.set(0,4.2,-3.2);me.root.add(fill);
class Puffs{constructor(n,add){this.n=n;this.k=0;this.v=new Float32Array(n*3);this.life=new Float32Array(n);this.max=new Float32Array(n).fill(1);this.g=new THREE.BufferGeometry();this.p=new Float32Array(n*3);this.c=new Float32Array(n*4);this.s=new Float32Array(n);this.base=new Float32Array(n*4);this.sz=new Float32Array(n*2);
    this.g.setAttribute('position',new THREE.BufferAttribute(this.p,3));this.g.setAttribute('col',new THREE.BufferAttribute(this.c,4));this.g.setAttribute('sz',new THREE.BufferAttribute(this.s,1));this.add=add;
    this.m=new THREE.Points(this.g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:add?THREE.AdditiveBlending:THREE.NormalBlending,uniforms:{h:{value:800}},vertexShader:'attribute vec4 col;attribute float sz;varying vec4 c;uniform float h;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(sz*h/max(.3,-p.z),260.);gl_Position=projectionMatrix*p;}',fragmentShader:'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,'+(add?'.0':'.1')+',d);gl_FragColor=vec4(c.rgb,c.a*a);}'}));this.m.frustumCulled=false;this.m.renderOrder=5}
  emit(p,v,life,s0,s1,r,g,b,a){const i=this.k=(this.k+1)%this.n;this.p.set(p,i*3);this.v.set(v,i*3);this.life[i]=this.max[i]=life;this.base.set([r,g,b,a],i*4);this.sz.set([s0,s1],i*2)}
  tick(dt,grav,drag){for(let i=0;i<this.n;i++){if(this.life[i]<=0){this.c[i*4+3]=0;this.s[i]=0;continue}this.life[i]-=dt;const f=Math.max(0,this.life[i]/this.max[i]),k=Math.exp(-drag*dt);for(let a=0;a<3;a++){this.v[i*3+a]*=k;this.p[i*3+a]+=this.v[i*3+a]*dt}this.v[i*3+1]-=grav*dt;this.c.set(this.base.subarray(i*4,i*4+4),i*4);this.c[i*4+3]*=this.add?f:f*Math.min(1,(1-f)*8);this.s[i]=lerp(this.sz[i*2+1],this.sz[i*2],f)}
    for(const k of['position','col','sz'])this.g.attributes[k].needsUpdate=true}
  clear(){this.life.fill(0)}}
const sparks=new Puffs(700,true),smoke=new Puffs(260,false);scene.add(sparks.m,smoke.m);sparks.m.layers.set(1);smoke.m.layers.set(1);
const SK=2400,skid={k:0,p:new Float32Array(SK*18),a:new Float32Array(SK*6),last:[null,null,null,null]};
{const g=skid.g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(skid.p,3));g.setAttribute('al',new THREE.BufferAttribute(skid.a,1));skid.m=new THREE.Mesh(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,vertexShader:'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float a;void main(){gl_FragColor=vec4(.012,.012,.014,a);}'}));skid.m.frustumCulled=false;skid.m.renderOrder=1;skid.m.layers.set(1);scene.add(skid.m)}
function mark(k,on){if(!on){skid.last[k]=null;return}const s=car.surf(...[0,1,2].map(a=>car.pos[a]+car.L[a]*(k%2?-.78:.78)+car.F[a]*(k<2?1.75:-1.65))),w=k<2?.14:.19,o=[0,1,2].map(a=>car.pos[a]+car.L[a]*(k%2?-.78:.78)+car.F[a]*(k<2?1.75:-1.65)-s.U[a]*(s.h-.025)),l=o.map((v,a)=>v+car.L[a]*w),r=o.map((v,a)=>v-car.L[a]*w),al=clamp(on,0,.62),q=skid.last[k];
  if(q&&Math.hypot(o[0]-q.o[0],o[1]-q.o[1],o[2]-q.o[2])<.55)return;if(q){const i=skid.k=(skid.k+1)%SK;skid.p.set([...q.l,...q.r,...l,...l,...q.r,...r],i*18);skid.a.set([q.al,q.al,al,al,q.al,al],i*6);skid.dirty=true}skid.last[k]={o,l,r,al}}

// ---------- game state ----------
const snd=new Sound();snd.on=opt.snd;
let T=null,W=null,car=null,author=null,pb=null,state='load',acc=0,clock=0,cdT=0,frames=[],stepN=0,prev=null,cur=null,demoT=0,shot=0,shotT=0,deadT=0,camP=V(),camL=V(),camU=V(0,1,0),camD=V(0,0,1),shake=0,splitT=0,noAuth=0;
const I={steer:0,gas:0,brake:0,hand:0,k:0},raw={steer:0,gas:0,brake:0,hand:0,digital:true};
const key=d=>'2:'+d.id+':'+d.blocks.length+':'+buildLen[d.id];const buildLen={};
const medals=()=>{const a=author.time;return[['Author',a,'#46e08a'],['Gold',Math.ceil(a*1.07*10)/10,'#ffc83d'],['Silver',Math.ceil(a*1.18*10)/10,'#c9d3df'],['Bronze',Math.ceil(a*1.42*10)/10,'#d0854a']]};
const say=(t,p)=>{$('loadT').textContent=t;$('loadB').style.setProperty('--p',p+'%')},frame=()=>new Promise(r=>setTimeout(r,30));
async function loadTrack(i){state='load';$('load').hidden=false;$('menu').hidden=true;$('hud').hidden=true;$('end').hidden=true;document.body.classList.remove('play');opt.track=i;save();const d=TRACKS[i];say('Loading '+d.name,12);await frame();const A=await loadFor(d,R,f=>say('Loading '+d.name,12+f*38));
  if(W){scene.remove(W.G);W.dispose()}
  T=buildTrack(d);buildLen[d.id]=T.n;say('Sending the test driver round',55);await frame();author=authorRun(T);pb=store.get('pb:'+key(d),null);
  say('Setting up the lights',70);await frame();W=buildWorld(T,R,{high:opt.high},A,author.ln.off);scene.add(W.G);scene.environment=W.envRT.texture;scene.fog=W.fog;const M=W.mood;U.ssrK.value=0;
  F.ex.value=M.ex;F.bl.value=M.bl;F.con.value=M.con;F.lift.value.setRGB(...M.lift);F.rayC.value.setRGB(...M.sunCol);
  for(const c of[me,gA,gP])c.root.traverse(o=>{if(o.isMesh)o.material.needsUpdate=true});
  head.intensity=M.night?620:0;rearGlow.intensity=M.night?1.2:0;cubeAll=2;lightE=null;
  car=new Car(T);skid.a.fill(0);skid.dirty=true;sparks.clear();smoke.clear();say('Preparing shaders (longest the first time)',88);await frame();R.setRenderTarget(pipe.main);try{await R.compileAsync(scene,cam)}catch{}R.setRenderTarget(null);toMenu();if(/intel|uhd|iris|basic render|swiftshader|llvmpipe/i.test(gpu)&&!/arc/i.test(gpu)){$('gpu').hidden=false;$('gpu').textContent='Running on '+gpu.replace(/^ANGLE \((.*)\)$/,'$1').split(',')[1]?.trim()+'. If you have a faster graphics card, set this browser to High performance in Windows graphics settings.'}fcount=0;shot=0;shotT=0;render(1/60);window.__up=true;$('load').hidden=true}
function save(){store.set('opt',opt)}
function toMenu(){state='menu';$('menu').hidden=false;$('hud').hidden=true;$('end').hidden=true;document.body.classList.remove('play');snd.mute(true);drawMenu()}
function drawMenu(){$('trk').innerHTML=TRACKS.map((d,i)=>{const p=buildLen[d.id]?store.get('pb:'+key(d),null):store.get('last:'+d.id,null);return`<button data-i="${i}" aria-pressed="${i===opt.track}"><b>${d.name}</b><span class="t">${p?fmt(p.t):'No time yet'}</span><small>${{bay:'Sunset coast, loop, wall ride',harbor:'Night city, tunnels, wall rides',mesa:'Midday canyon, the longest jump'}[d.id]}</small></button>`}).join('');
  $('paint').innerHTML=PAINTS.map((p,i)=>`<button data-i="${i}" aria-label="${p[0]}" title="${p[0]}" aria-pressed="${i===opt.paint}" style="--a:${p[1]};--b:${p[2]}"></button>`).join('');
  for(const[k,id]of[['help','oHelp'],['ghost','oGhost'],['snd','oSnd'],['blur','oBlur'],['high','oHigh']])$(id).checked=opt[k]}
function snap(){return{p:V(...car.pos),q:new THREE.Quaternion(...car.q),v:V(...car.vel)}}
function start(first){snd.start();snd.mute(false);$('menu').hidden=true;$('end').hidden=true;$('hud').hidden=false;document.body.classList.add('play');car.reset();for(let i=0;i<60;i++){car.step({steer:0,gas:0,brake:0,hand:0})}car.time=0;car.vel.fill(0);car.w.fill(0);I.k=0;state='count';cdT=first?2.1:.9;stepN=0;frames=[];acc=0;deadT=0;shake=0;skid.last.fill(null);prev=cur=snap();camSnap();split(null);
  $('goal').innerHTML=medals().reverse().map(([n,t],i)=>`<span data-t="${t}">${n}</span><span>${fmt(t)}</span>`).join('')+(pb?`<span>Your best</span><span>${fmt(pb.t)}</span>`:'');cpText();$('time').textContent=fmt(0);tip(null)}
const cpText=()=>$('cps').textContent=`Checkpoint ${car.next} / ${T.cps.length}`;
const tip=t=>{$('tip').hidden=!t;if(t)$('tip').textContent=t};
function split(t,d){const e=$('split');if(t==null){e.hidden=true;return}e.hidden=false;e.textContent=fmt(t);if(d!=null){const s=document.createElement('small');s.textContent=(d<0?'−':'+')+Math.abs(d).toFixed(3);s.style.setProperty('--c',d<=0?'#1d6fe0':'#d8302a');e.append(document.createElement('br'),s)}splitT=2.2}
function finish(){const t=car.final,old=pb;state='end';document.body.classList.remove('play');snd.beep(880,.5,.3);const best=!old||t<old.t;
  if(best){pb={t,splits:car.splits.slice(),fr:frames};store.set('pb:'+key(T.def),pb);store.set('last:'+T.def.id,{t})}
  const M=medals(),got=M.findIndex(m=>t<=m[1]);$('eH').textContent=got===0?'Author medal. Unreal.':got>0?M[got][0]+' medal':'Finished, no medal yet';$('eT').textContent=fmt(t);
  $('med').innerHTML=M.map(([n,v,c],i)=>`<li class="${got>=0&&i>=got?'got':''}"><i style="--m:${c}"></i><span>${n}</span><span>${fmt(v)}</span><span>${t<=v?'−':'+'}${Math.abs(t-v).toFixed(2)}</span></li>`).join('')+(old?`<li class="got"><i style="--m:#5cc8ff"></i><span>${best?'Old best':'Your best'}</span><span>${fmt(old.t)}</span><span>${t<=old.t?'−':'+'}${Math.abs(t-old.t).toFixed(2)}</span></li>`:'');
  setTimeout(()=>{if(state==='end'){$('hud').hidden=true;$('end').hidden=false;$('eAgain').focus()}},900)}
function back(){if(state!=='race')return;car.dead=0;car.respawn();I.k=0;prev=cur=snap();skid.last.fill(null);camSnap();deadT=0;tip(null)}

// ---------- input ----------
const K={};const MAP={ArrowUp:'g',KeyW:'g',ArrowDown:'b',KeyS:'b',ArrowLeft:'l',KeyA:'l',ArrowRight:'r',KeyD:'r',Space:'h'};
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const m=MAP[e.code],play=state==='race'||state==='count';if(m&&play){K[m]=1;e.preventDefault()}if(e.repeat)return;
  if(e.code==='KeyR'||e.code==='Backspace'||e.code==='Delete'){if(state!=='menu'&&state!=='load'){e.preventDefault();start()}}
  else if(e.code==='Enter'&&play){e.preventDefault();back()}
  else if(e.code==='KeyC'&&play){opt.cam=(opt.cam+1)%4;save();camSnap()}
  else if(e.code==='KeyF'){showF=!showF;$('fps').hidden=!showF}
  else if(e.code==='KeyM'){opt.snd=!opt.snd;snd.set(opt.snd);save()}
  else if(e.code==='Escape'&&state!=='load'){if(state==='menu'){if(car.time>0&&!car.done&&W)resume()}else pause()}});
addEventListener('keyup',e=>{const m=MAP[e.code];if(m)K[m]=0});addEventListener('blur',()=>{for(const k in K)K[k]=0});
let paused=null;function pause(){paused=state;toMenu();if(paused==='end')paused=null;$('go').textContent=paused?'Restart':'Drive'}
function resume(){if(!paused)return;state=paused;paused=null;$('menu').hidden=true;$('hud').hidden=false;document.body.classList.add('play');snd.mute(false);acc=0;camSnap()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(state==='race'||state==='count'))pause()});
for(const[id,k]of[['tL','l'],['tR','r'],['tB','b'],['tG','g']]){const e=$(id);const s=v=>x=>{K[k]=v;x.preventDefault()};e.addEventListener('pointerdown',s(1));for(const n of['pointerup','pointercancel','pointerleave'])e.addEventListener(n,s(0))}
$('tRe').onclick=()=>start();$('tCp').onclick=back;$('tMe').onclick=pause;
$('go').onclick=()=>{paused=null;$('go').textContent='Drive';start(true)};$('eAgain').onclick=()=>start();$('eMenu').onclick=toMenu;$('eNext').onclick=()=>loadTrack((opt.track+1)%TRACKS.length);
$('trk').onclick=e=>{const b=e.target.closest('button');if(b&&+b.dataset.i!==opt.track){paused=null;$('go').textContent='Drive';loadTrack(+b.dataset.i)}};
$('paint').onclick=e=>{const b=e.target.closest('button');if(b){opt.paint=+b.dataset.i;me.repaint(opt.paint);save();drawMenu()}};
for(const[k,id]of[['help','oHelp'],['ghost','oGhost'],['snd','oSnd'],['blur','oBlur'],['high','oHigh']])$(id).onchange=e=>{opt[k]=e.target.checked;save();if(k==='snd')snd.set(opt.snd),snd.mute(true);if(k==='high'){tier=opt.high?0:3;setTier(tier);loadTrack(opt.track)}};
let pad0={};function readInput(){raw.digital=true;raw.steer=(K.l?1:0)-(K.r?1:0);raw.gas=K.g?1:0;raw.brake=K.b?1:0;raw.hand=K.h?1:0;
  let g=null;try{g=[...navigator.getGamepads()].find(p=>p&&p.connected&&p.buttons.length>9)}catch{}
  if(g){const x=g.axes[0]||0,d=Math.abs(x)<.08?0:Math.sign(x)*((Math.abs(x)-.08)/.92)**1.35,b=i=>g.buttons[i]?.value||0;if(d||(!raw.steer&&!raw.gas&&!raw.brake)){raw.steer=-d||raw.steer;raw.digital=!d}
    const dl=b(14),dr=b(15);if(dl||dr){raw.steer=dl-dr;raw.digital=true}raw.gas=Math.max(raw.gas,b(7),b(0));raw.brake=Math.max(raw.brake,b(6),b(2));raw.hand=Math.max(raw.hand,b(5));
    const hit=(i,f)=>{const v=b(i)>.5;if(v&&!pad0[i])f();pad0[i]=v};hit(3,()=>state!=='load'&&start());hit(1,()=>state==='end'?toMenu():back());hit(4,()=>{opt.cam=(opt.cam+1)%4;save();camSnap()});hit(9,()=>state==='menu'?(paused?resume():start(true)):state!=='load'&&pause())}}

// ---------- cameras ----------
const basis=q=>({L:V(1,0,0).applyQuaternion(q),U:V(0,1,0).applyQuaternion(q),F:V(0,0,1).applyQuaternion(q)});
function camSnap(){const s=cur||snap(),b=basis(s.q);camD.copy(b.F);camU.copy(b.U);kick=0;lastV=null;cam.fov=62+clamp(s.v.length()/95,0,1.2)*20;roll=0}
let kick=0,lastV=null,roll=0;
// Chase camera: fixed boom, direction eased between where the nose points and where the car is going. Only uses
// interpolated state, so it moves smoothly at any refresh rate.
function chase(s,dt,still){const b=basis(s.q),sp=s.v.length(),m=opt.cam,fw=s.v.dot(b.F);
  const want=b.F.clone();if(sp>10)want.lerp(s.v.clone().multiplyScalar(1/sp),clamp((sp-10)/20,0,1)*.45).normalize();
  camD.lerp(want,damp(car.air>.08?4:9.5,dt)).normalize();camU.lerp(car.air>.25?V(0,1,0).lerp(b.U,.5).normalize():b.U,damp(car.air>.08?4:9,dt)).normalize();
  if(!still){const ac=lastV==null?0:clamp((fw-lastV)/Math.max(dt,.004),-60,40);lastV=fw;kick+=(ac*.011-kick)*damp(3.2,dt)}
  const up=camU.clone().addScaledVector(camD,-camU.dot(camD)).normalize();shake=Math.max(0,shake-dt*3.4);const q=calm?0:shake*shake*.16,jx=Math.sin(clock*61)*q,jy=Math.sin(clock*47+1)*q;
  if(m===2){cam.position.copy(s.p).addScaledVector(b.U,.78).addScaledVector(b.F,-.35);camL.copy(s.p).addScaledVector(b.F,20).addScaledVector(b.U,-.6);cam.up.copy(b.U)}
  else if(m===3){cam.position.copy(s.p).addScaledVector(b.U,.16).addScaledVector(b.F,2.45);camL.copy(s.p).addScaledVector(b.F,30).addScaledVector(b.U,.2);cam.up.copy(b.U)}
  else{const back=m?5:6.9,h=m?1.35:2.05;cam.position.copy(s.p).addScaledVector(camD,-(back+clamp(kick,-.6,.5))).addScaledVector(up,h);camL.copy(s.p).addScaledVector(camD,7).addScaledVector(up,.62);cam.up.copy(up)}
  cam.position.addScaledVector(b.L,jx).addScaledVector(up,jy);cam.lookAt(camL);const f=(m===2?74:m===3?80:62)+clamp(sp/95,0,1.2)*20+(car.boost||0)*5;cam.fov+=(f-cam.fov)*damp(4,dt)}
const ghostAt=(fr,t,o)=>{const f=t*30,n=fr.length/7,i=clamp(Math.floor(f),0,n-2),a=clamp(f-i,0,1),j=i*7,k=j+7;o.p.set(lerp(fr[j],fr[k],a),lerp(fr[j+1],fr[k+1],a),lerp(fr[j+2],fr[k+2],a));o.q.set(fr[j+3],fr[j+4],fr[j+5],fr[j+6]);GQ.set(fr[k+3],fr[k+4],fr[k+5],fr[k+6]);o.q.slerp(GQ,a);return f<n-1},GQ=new THREE.Quaternion(),GA={p:V(),q:new THREE.Quaternion()},GB={p:V(),q:new THREE.Quaternion()},DM={p:V(),q:new THREE.Quaternion()},DV=V();
function cine(s,dt){shotT-=dt;const b=basis(s.q),spd=DV.length();if(shotT<=0){shot++;shotT=shot%4===2?5.5:4.6;cine.kind=shot%4;const i=clamp(nearI(s.p)+Math.round(spd*2.1)+8,0,T.n-1),o=i*3,sd=shot%2?1:-1;cine.p=V(T.p[o],T.p[o+1],T.p[o+2]).addScaledVector(V(T.L[o],T.L[o+1],T.L[o+2]),sd*(T.hw[i]+(cine.kind===1?-.75:1.5))).addScaledVector(V(T.U[o],T.U[o+1],T.U[o+2]),cine.kind===1?.75:6.6);const g=T.ground(cine.p.x,cine.p.z);if(cine.p.y<g+2)cine.p.y=g+2;cine.a=sd}
  const k=cine.kind,c=s.p.clone().addScaledVector(b.F,.4);
  if(k===1||k===3){cam.position.copy(cine.p);cam.up.set(0,1,0);cam.lookAt(c);cam.fov=clamp(2*Math.atan(5/Math.max(6,cam.position.distanceTo(c)))*57.3,14,62)}
  else if(k===2){cam.position.copy(s.p).addScaledVector(b.F,5.4-(5.5-shotT)*.5).addScaledVector(b.L,cine.a*(2.6+.3*(5.5-shotT))).addScaledVector(b.U,.55);cam.up.copy(b.U);cam.lookAt(c);cam.fov=52}
  else{cam.position.copy(s.p).addScaledVector(b.F,-9.5).addScaledVector(b.L,cine.a*3).add(V(0,3.6,0));cam.up.set(0,1,0).lerp(b.U,.6).normalize();cam.lookAt(c.addScaledVector(b.F,5));cam.fov=60}}
function nearI(p){let b=1e9,k=0;for(let i=0;i<T.n;i+=3){const d=(T.p[i*3]-p.x)**2+(T.p[i*3+1]-p.y)**2+(T.p[i*3+2]-p.z)**2;if(d<b){b=d;k=i}}return k}
function dress(c,s,spin,steer,comp,dt){c.root.position.copy(s.p).addScaledVector(V(0,1,0).applyQuaternion(s.q),-.425);c.root.quaternion.copy(s.q);
  for(const[i,w]of c.wheels.entries()){w.spin.rotation.x+=spin/w.r*dt;if(w.f)w.hub.rotation.y=steer;w.hub.position.y=w.r+clamp((comp?comp[i]:.033)-.033,-.09,.08)}}

// ---------- main loop ----------
let frameN=0,last=performance.now(),slow=0,fcount=0,lightE=null,E0=null;const AT=Array.from({length:6},()=>V()),LW=V(.2126,.7152,.0722),DC={pos:[0,0,0],s0:{U:[0,1,0],L:[1,0,0],T:[0,0,1]},locate(){this.t=T},surf:Car.prototype.surf,i:0};
const revs=Array.from({length:12},()=>{const i=document.createElement('i');$('rev').append(i);return i});
function physics(dt){acc=Math.min(acc+dt,.12);while(acc>=H){acc-=H;prev=cur;
    if(stepN%8===0)rec(frames,car);pilot(car,raw,I,opt.help);const h0=car.hitF||0,a0=car.air,vn=car.vel[0]*car.U[0]+car.vel[1]*car.U[1]+car.vel[2]*car.U[2];car.step(I);stepN++;
    if((car.hitF||0)>h0+.03){shake=Math.max(shake,car.hitF);snd.thud(car.hitF*.8);const p=car.hitP;for(let i=0;i<26*car.hitF+6;i++)spark(p,.9)}
    if(a0>.35&&car.n){const f=clamp(-vn/12,.15,1);shake=Math.max(shake,f);snd.thud(f*.7)}
    if(car.scrape>.004&&car.speed>25&&Math.random()<.5)for(let i=0;i<3;i++)spark([0,1,2].map(a=>car.pos[a]-car.U[a]*.36-car.F[a]*(1+Math.random())+car.L[a]*(Math.random()-.5)*.6),.7);
    if(car.event==='cp'){car.event=null;const n=car.splits.length-1,r=(pb||author).splits[n];split(car.splits[n],r!=null?car.splits[n]-r:null);snd.beep(660,.18);cpText();const g=W.gates.filter(g=>g.kind==='cp')[n];if(g)g.fl=1}
    if(car.event==='finish'){car.event=null;rec(frames,car);const r=(pb||author);split(car.final,car.final-(pb?pb.t:author.time));cur=snap();finish();return}
    if(car.dead){if(!deadT)deadT=.001;break}
    cur=snap()}}
const spark=(p,s)=>{const v=car.vel;sparks.emit(p,[v[0]*.55+(Math.random()-.5)*11*s,v[1]*.55+Math.random()*7*s,v[2]*.55+(Math.random()-.5)*11*s],.25+Math.random()*.5,.09,.02,9,4.6+Math.random()*2,1.2,1)};
function render(dt){clock+=dt;let s,demo=state==='menu'&&!paused;
  if(state==='count'){cdT-=dt;const n=Math.ceil(cdT/.7);$('cd').hidden=false;const tx=cdT>0?String(Math.min(3,n)):'';if($('cd').textContent!==tx){$('cd').textContent=tx;if(tx)snd.beep(440,.1)}if(cdT<=0){state='race';snd.beep(880,.3);$('cd').hidden=true}}
  if(state==='race'){physics(dt);if(deadT){deadT+=dt;tip('Back to the checkpoint');if(deadT>.45)back()}else tip(car.time<4&&!pb&&!coarse?'R restarts, Enter returns to the checkpoint':null)}
  if(state==='end'){const c=I;c.gas=0;c.brake=.35;c.steer*=.9;const a=Math.min(12,Math.round(dt/H));for(let i=0;i<a&&car.i<T.n-14;i++)car.step(c);if(car.i>=T.n-14)car.vel.fill(0);prev=cur=snap()}
  if(demo){demoT+=dt;const D=author.time+1.2;if(demoT>D){demoT=0;shotT=0}ghostAt(author.fr,Math.min(demoT,author.time),DM);ghostAt(author.fr,Math.min(demoT+.05,author.time),GB);DV.copy(GB.p).sub(DM.p).multiplyScalar(20);s=DM;dress(me,s,DV.length(),0,null,dt)}
  else{const a=state==='race'&&prev?acc/H:1;s={p:prev.p.clone().lerp(cur.p,a),q:prev.q.clone().slerp(cur.q,a),v:prev.v.clone().lerp(cur.v,a)};dress(me,s,car.vF||0,car.steer,car.comp,paused?0:dt)}
  // ghosts
  const gt=state==='count'?0:car.time,show=opt.ghost&&!demo;for(const[g,fr,o]of[[gA,author.fr,GA],[gP,pb&&state!=='end'?pb.fr:null,GB]]){let v=show&&!!fr;if(v){ghostAt(fr,gt,o);dress(g,o,60,0,null,dt);const d=o.p.distanceTo(s.p);g.gm.opacity=.42*clamp((d-2.5)/8,0,1);v=g.gm.opacity>.02}g.root.visible=v}
  if(demo)cine(s,dt);else if(!deadT)chase(s,dt,paused);else cam.lookAt(s.p);
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  // car effects
  const sp=demo?DV.length():car.speed||0,br=demo?0:car.brk;me.mat.disc.emissiveIntensity+=((br>.1&&sp>20?5*br:0)-me.mat.disc.emissiveIntensity)*damp(br>.1?5:1.6,dt);
  const night=W.mood.night,fl=br>.1||Math.sin(clock*24)>0;me.mat.rain.color.setRGB(fl?(night?9:5):.5,fl?.25:.02,fl?.12:.02);rearGlow.intensity=night?(br>.1?4.5:1.1):0;
  if(!demo&&!paused&&state!=='count'){for(let k=0;k<4;k++){const on=car.load[k]>0&&car.slip[k]>.13&&sp>9;mark(k,on?(car.slip[k]-.1)*3.4:0);if(on&&k>1&&Math.random()<dt*70*clamp(car.slip[k]*3,0,1)){const p=[0,1,2].map(a=>car.pos[a]+car.L[a]*(k%2?-.78:.78)+car.F[a]*-1.75-car.U[a]*.3),c=night?.2:.72;smoke.emit(p,[car.vel[0]*.25+(Math.random()-.5)*2,1+Math.random()*1.5,car.vel[2]*.25+(Math.random()-.5)*2],.7+Math.random()*.6,.5,2.6,c,c,c*1.02,.22)}}
    if(car.boost>.2)for(let i=0;i<2;i++){const c=W.lampCol;sparks.emit([0,1,2].map(a=>car.pos[a]+car.L[a]*(Math.random()-.5)*1.3-car.F[a]*2.2-car.U[a]*(.1+Math.random()*.2)),[0,1,2].map(a=>car.vel[a]*.7),.35,.22,.05,1.5+c.r*3,1.5+c.g*3,1.5+c.b*3,.9)}}
  if(skid.dirty){skid.g.attributes.position.needsUpdate=skid.g.attributes.al.needsUpdate=true;skid.dirty=false}
  sparks.tick(dt,14,1.2);smoke.tick(dt,-.6,1.6);sparks.m.material.uniforms.h.value=smoke.m.material.uniforms.h.value=innerHeight*ratio/(2*Math.tan(cam.fov*Math.PI/360));
  for(const g of W.gates){if(g.fl>0){g.fl=Math.max(0,g.fl-dt*1.2)}if(g.fl!=null)g.mt.color.copy(g.base).lerp(new THREE.Color(1,4,1.6),Math.max(g.fl,.45))}
  const b=basis(s.q),fo=s.p.clone().addScaledVector(b.F,demo?6:26);W.tick(clock,cam,fo);
  // light on the car comes from probes that were path traced along the track
  if(demo){DC.i=nearI(s.p);DC.locate.call(DC);DC.pos[0]=s.p.x;DC.pos[1]=s.p.y;DC.pos[2]=s.p.z;DC.surf(s.p.x,s.p.y,s.p.z,DC.s0)}
  const sv=W.light(demo?DC:car,AT);if(sv!=null){const k=lightE==null?1:damp(18,dt);for(let i=0;i<6;i++)U.AC.value[i].lerp(AT[i],k);U.carSun.value+=(sv-U.carSun.value)*k}else{for(let i=0;i<6;i++)U.AC.value[i].setScalar(W.mood.skyE*(i===3?.4:.8));U.carSun.value=1}
  const E=(U.AC.value[2].dot(LW)+U.AC.value[0].dot(LW)+U.AC.value[1].dot(LW)+U.AC.value[4].dot(LW))/4+W.mood.sunI*.12*U.carSun.value;if(E0==null||lightE==null)E0=W.mood.night?E*0+.55:W.mood.skyE*.8+W.mood.sunI*.12;
  const want=clamp(Math.pow(E0/Math.max(E,.01),.42),.7,W.mood.night?1.25:2.3);lightE=lightE==null?want:lightE+(want-lightE)*damp(want>lightE?1.6:3.2,dt); // the eye adapts in tunnels
  me.root.updateMatrixWorld();U.carM.value.copy(me.root.matrixWorld).invert();U.carOn.value=1;U.carC.value.copy(me.mat.one.color).multiplyScalar(W.mood.sunI*.25*U.carSun.value+E*.5);U.cubeK.value=1;
  const cr=TIERS[tier][2];if(cubeAll>0||(cr&&(frameN++%cr)===0)){me.root.visible=false;reflect(s.p.clone().addScaledVector(b.U,.35),cubeAll>0);me.root.visible=true;if(cubeAll>0)cubeAll--}
  // post
  const S=V().copy(cam.position).addScaledVector(W.sunV,1000).project(cam),fw=V(0,0,-1).applyQuaternion(cam.quaternion).dot(W.sunV);F.sun.value.set(S.x*.5+.5,S.y*.5+.5);F.ray.value=tier<4?W.mood.rays*clamp((fw-.25)*2.2,0,1):0;F.blur.value=opt.blur&&!demo?clamp((sp-34)/70,0,1)*.075+(car.boost||0)*.045:0;F.t.value=clock%10;F.ex.value=W.mood.ex*lightE;
  R.info.reset();pipe.render(scene,cam,{ssr:!!TIERS[tier][1],th:W.mood.th});U.ssrK.value=TIERS[tier][1];
  // hud
  if(state==='race'||state==='count'||state==='end'){const k=sp*3.6;$('kmh').textContent=Math.round(k);const G=[0,70,115,165,215,265,310,355,460];let g=1;while(g<8&&k>G[g])g++;const rpm=clamp((k-G[g-1]*.72)/(G[g]-G[g-1]*.72),0,1);$('gear').textContent=(car.vF<-1?'Reverse':'Gear '+g)+' · km/h';const on=Math.round(rpm*12);if(on!==render.on){render.on=on;revs.forEach((e,i)=>e.style.background=i<on?(i<5?'#46e08a':i<9?'#ff3b30':'#4f7bff'):'')}
    $('time').textContent=fmt(state==='end'?car.final:car.time);if(splitT>0&&(splitT-=dt)<=0)split(null);snd.tick(state==='count'?.25+raw.gas*.5:rpm,state==='end'?0:I.gas,sp,Math.max(...car.slip),car.boost,!car.n)}}
function loop(n){requestAnimationFrame(loop);const dt=Math.min(.1,(n-last)/1000);last=n;if(state==='load')return;readInput();render(Math.max(.001,dt));
  fcount++;slow+=(dt*1000-slow)*.05;if(fcount<40)slow=14;if(fcount>130&&slow>20.5&&tier<TIERS.length-1&&!document.hidden&&dt<.09){setTier(tier+1);fcount=0}
  if(showF&&fcount%15===0)$('fps').textContent=`${Math.round(1000/Math.max(1,slow))} fps, quality step ${tier+1} of ${TIERS.length}, ${gpu}`}
let showF=false;
window.__dbg={camSnap,cine,setTier,get s(){return{T,W,car,author,state,cam,I,raw,K}},render,start,loadTrack,set(f){f()},R,pipe,U,scene,setDemo(t,k){demoT=t;shot=k-1;shotT=0},stop(){state='load'},hold(st){state=st},physics,run(n){for(let i=0;i<n;i++){readInput();render(1/60)}},opt};
size();if(document.fonts?.load)await Promise.race([document.fonts.load('italic 800 40px "Barlow Condensed"'),new Promise(r=>setTimeout(r,1500))]).catch(()=>{});
await loadTrack(clamp(opt.track|0,0,TRACKS.length-1));requestAnimationFrame(n=>{last=n;loop(n)});
