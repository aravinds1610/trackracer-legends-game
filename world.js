// The scene around the car: sky, terrain, road, structures, scenery. Static light is path traced ahead of time (see bake data in a/).
import * as THREE from 'three';
import {VOID,BOOST,TUNNEL,WALL_L,WALL_R,LOOP,hash,noise} from './track.js';
import {U,lit,setFog,mood,lin,vec,TBN,rgb9e5,u5} from './gfx.js';
const {Color,Vector3,Matrix4,BufferGeometry,Float32BufferAttribute:FA}=THREE;
const V=(x,y,z)=>new Vector3(x,y,z),hex=h=>new Color(h),TAU=Math.PI*2,clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const LM_ROWS=68,LM_STEP=.5; // lightmap: one column per half metre of track; rows for road, walls, tunnel

export const MOODS={
 sunset:{sky:'sky_sunset',sun:[-.62588,.13914,.76741],sunCol:[1,.56,.27],sunI:15,hor:[.62,.55,.56],sunFog:[2.6,1.45,.62],fog:.00042,hk:.006,ex:.5,skyE:2.6,water:'#0a2f3a',led:'#ff6a1e',led2:'#ffd9a0',ledI:2.4,lamp:'#ffd2a0',lampI:14,th:3.2,bl:.07,rays:1,wet:.25,sat:1.05,con:1.03,lift:[.006,.004,.012]},
 night:{sun:[.45,.55,-.6],sunCol:[.62,.74,1],sunI:.35,zen:'#03060f',mid:'#0c1633',hor:'#1d2a52',sunFog:[.05,.075,.16],fog:.0007,hk:.006,ex:2.1,skyE:.16,water:'#030b14',led:'#14d2ff',led2:'#ff2a88',ledI:5,lamp:'#ffe2bd',lampI:42,th:1.5,bl:.1,rays:0,wet:.85,sat:1.08,con:1.05,lift:[.006,.007,.016],night:1},
 day:{sky:'sky_day',sun:[.51357,.74198,.43094],sunCol:[1,.95,.86],sunI:15,hor:[.66,.72,.88],sunFog:[1.05,1.02,1.0],fog:.00022,hk:.003,ex:.33,skyE:3,water:'#0b4a55',led:'#ffffff',led2:'#e8332a',ledI:.9,lamp:'#ffffff',lampI:2,th:5,bl:.045,rays:.25,wet:.05,sat:1.04,con:1.08,lift:[.002,.003,.006]}};
const ALB={road:[.075,.075,.078],grass:[.09,.13,.03],canyon:[.36,.17,.09],city:[.12,.12,.12],conc:[.4,.39,.37]};

// ---------- loading ----------
const cache={};let maxA=8;
const TL=new THREE.TextureLoader();
export const map=(n,srgb=true,rep=true)=>cache[n]||(cache[n]=new Promise((ok,no)=>TL.load('a/'+n,t=>{if(srgb)t.colorSpace=THREE.SRGBColorSpace;if(rep)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxA;ok(t)},undefined,()=>no(new Error('could not load '+n)))));
const buf=(n,opt)=>cache[n]||(cache[n]=fetch('a/'+n).then(r=>{if(!r.ok)throw new Error(n+' '+r.status);return r.arrayBuffer()}).catch(e=>{delete cache[n];if(opt)return null;throw e}));
const parse=b=>{const h=new DataView(b).getUint32(0,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(b,4,h)));return[j,4+h]};
async function props(){const b=await buf('props.bin'),[j,o]=parse(b),out={};for(const k in j){const e=j[k],g=new BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(b,o+e.p,e.v*3),3));g.setAttribute('normal',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(b,o+e.n,e.v*4),4),3,0,true));g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(b,o+e.u,e.v*2),2));g.setIndex(new THREE.BufferAttribute(e.w===2?new Uint16Array(b,o+e.i,e.t*3):new Uint32Array(b,o+e.i,e.t*3),1));out[k]=g}return out}
const LISTS={coast:['grass_d.jpg','grass2_d.jpg','cliff_g_d.jpg','beach_d.jpg'],canyon:['sand_r_d.jpg','stones_r_d.jpg','cliff_r_d.jpg','stones_r_d.jpg'],city:['floor_d.jpg','floor_d.jpg','rock_d_d.jpg','rock_d_d.jpg']};
export async function loadFor(def,R,prog){maxA=Math.min(12,R.capabilities.getMaxAnisotropy());const L=LISTS[def.theme],n=x=>x.replace('_d.','_n.'),A={},jobs=[];const j=(k,p)=>jobs.push(p.then(v=>{A[k]=v}));
  L.forEach((x,i)=>{j('g'+i,map(x));j('n'+i,map(n(x),false))});j('road',map('road_d.jpg'));j('roadN',map('road_n.jpg',false));j('macro',map('macro.jpg',false));j('conc',map('conc_d.jpg'));j('concN',map('conc_n.jpg',false));j('props',cache.__p||(cache.__p=props()));
  if(MOODS[def.mood].sky)j('sky',map(MOODS[def.mood].sky+'.jpg',false));
  if(def.theme==='coast'){for(const k of['leaf_pine','leaf_oak','leaf_ash'])j(k,map(k+'.webp'));j('bark',map('bark.jpg'))}
  if(def.theme==='canyon')for(const k of['namaqualand_boulder_02','namaqualand_boulder_03','namaqualand_boulder_05','quiver_tree_02']){j(k,map(k+'_d.jpg'));j(k+'N',map(k+'_n.jpg',false))}
  if(def.theme==='coast'){j('boulder',map('boulder_01_d.jpg'));j('boulderN',map('boulder_01_n.jpg',false))}
  if(def.theme==='city'){j('facC',map('fac_c.jpg'));j('facE',map('fac_e.jpg'))}
  j('bake',buf('bake_'+def.id+'.bin',true));let d=0;for(const p of jobs)p.then(()=>prog&&prog(++d/jobs.length));await Promise.all(jobs);return A}

// ---------- canvas textures ----------
function tex(w,h,draw,{srgb=true,rep=true}={}){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d',{willReadFrequently:true}),w,h);const t=new THREE.CanvasTexture(c);if(srgb)t.colorSpace=THREE.SRGBColorSpace;if(rep)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxA;return t}
let shared;const FONT='italic 800 ',FF='"Barlow Condensed","Arial Narrow",sans-serif';
function canv(){if(shared)return shared;
  const words=['FULL SEND','BOX BOX','LATE BRAKER','LEGENDS','NO LIFT','SEND IT','FLAT OUT','ONE MORE TRY'],cols=['#e9e7e1','#b3201b','#e9e7e1','#101d33','#e9e7e1','#d98a10','#101d33','#b3201b'];
  const wall=tex(4096,512,(g,w,h)=>words.forEach((s,i)=>{const x=i%4*w/4,y=(i>>2)*h/2;g.fillStyle=cols[i];g.fillRect(x,y,w/4,h/2);const dk=cols[i]==='#e9e7e1'||cols[i]==='#d98a10';g.fillStyle=dk?'#101d33':'#e9e7e1';g.font=FONT+'178px '+FF;g.textAlign='center';g.textBaseline='middle';g.fillText(s,x+w/8,y+h/4+10,w/4-110);g.fillRect(x+26,y+h/2-26,w/4-52,7);g.fillStyle='#0006';g.fillRect(x,y,5,h/2);g.fillRect(x+w/4-5,y,5,h/2);g.fillStyle='#0008';for(const q of[24,w/4-24])for(const r of[24,h/2-24]){g.beginPath();g.arc(x+q,y+r,6,0,7);g.fill()}}));
  const chev=tex(512,256,(g,w,h)=>{g.fillStyle='#0b0d10';g.fillRect(0,0,w,h);g.fillStyle='#fff';for(const x of[34,190,346]){g.beginPath();g.moveTo(x,30);g.lineTo(x+66,30);g.lineTo(x+132,128);g.lineTo(x+66,226);g.lineTo(x,226);g.lineTo(x+66,128);g.fill()}},{rep:false});
  const check=tex(512,128,(g,w,h)=>{for(let x=0;x<16;x++)for(let y=0;y<4;y++){g.fillStyle=(x+y)%2?'#dcdcd8':'#101216';g.fillRect(x*32,y*32,32,32)}});
  const fence=tex(256,256,(g,w,h)=>{g.clearRect(0,0,w,h);g.strokeStyle='#c4cace';g.lineWidth=4;for(let k=-4;k<8;k++){g.beginPath();g.moveTo(k*64,0);g.lineTo(k*64+256,256);g.stroke();g.beginPath();g.moveTo(k*64+256,0);g.lineTo(k*64,256);g.stroke()}});
  const wave=normalMap(256,(x,y)=>{const u=x/256*TAU,v=y/256*TAU;return 5*(Math.sin(u*2+Math.sin(v*3))*.5+Math.sin(v*3+u*1+1.3*Math.sin(u*2))*.5+Math.sin(u*5-v*4+Math.sin(v*2))*.32+Math.sin(u*7+v*9)*.16+Math.sin(-u*11+v*6)*.13+Math.sin(u*17+v*13)*.07)});
  return shared={wall,chev,check,fence,wave}}
function normalMap(n,fn){const h=new Float32Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++)h[y*n+x]=fn(x,y);const d=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=h[y*n+(x+1)%n]-h[y*n+(x+n-1)%n],dy=h[((y+1)%n)*n+x]-h[((y+n-1)%n)*n+x],l=1/Math.hypot(dx,dy,2),i=(y*n+x)*4;d[i]=(-dx*l*.5+.5)*255;d[i+1]=(-dy*l*.5+.5)*255;d[i+2]=(2*l*.5+.5)*255;d[i+3]=255}
  const t=new THREE.DataTexture(d,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t}

// ---------- sky ----------
const skyVS='varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',skyVE='varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
function skyMat(m,A,env){const S=vec(m.sun),fogc=`mix(${lin(m.hor)},${lin(m.sunFog)},pow(sd,6.)*.8)`;
 const photo=`vec2 q=vec2(atan(v.x,v.z)/6.2831853+.5,1.-(acos(clamp(v.y,-1.,1.))/3.14159265)/.54);vec3 c=pow(texture2D(sky,vec2(q.x,max(q.y,.002))).rgb,vec3(2.2))*3.;c+=${lin(m.sunCol)}*(pow(sd,60.)*.6+pow(sd,900.)*4.);c=mix(${fogc},c,smoothstep(-.004,${m.fog>.0003?'.07':'.05'},y));if(y<0.)c=mix(c,${fogc}*.6,smoothstep(0.,-.2,y));`;
 const night=`vec3 c=mix(${fogc},mix(${lin(m.mid||'#000')},${lin(m.zen||'#000')},smoothstep(.06,.55,y)),smoothstep(0.,.26,y));c+=vec3(.10,.055,.03)*exp(-max(y,0.)*9.);
   if(y>.01){vec2 q=v.xz/(y+.12);float a=fb(q*1.3+t*.004),b=fb(q*3.1-t*.006+a);float k=smoothstep(.48,.82,a*.7+b*.38)*smoothstep(.01,.2,y);float L=clamp(.4+(a-fb(q*1.3+S.xz*.2+t*.004))*3.4,0.,1.);
   vec3 g3=normalize(v)*260.;vec3 id=floor(g3),o=fract(g3)-.5;float s=h(id.xy+id.z*17.);float br=step(.988,s)*smoothstep(.34,.0,length(o));vec3 st=br*mix(vec3(1.,.82,.62),vec3(.7,.82,1.2),h(id.yz+3.))*(.25+2.6*pow(h(id.xz+9.),7.))*smoothstep(.02,.25,y);
   float mw=fb(vec2(v.x*2.+v.z*3.,v.y*4.))*smoothstep(.5,.0,abs(v.x*.6+v.y*.5-v.z*.35-.1));c+=vec3(.05,.045,.075)*mw*smoothstep(.1,.5,y);c+=(1.-k)*st*.7;
   float au=fb(vec2(v.x*3.+t*.018,v.z*1.2));float w=v.z*.7+.5*sin(v.x*3.+t*.045)+au*.6-.35;float cur=exp(-pow(w*3.4,2.));float ray=.35+.9*fb(vec2(v.x*26.+au*6.,t*.1));c+=(1.-k)*cur*ray*smoothstep(.1,.32,y)*(1.-smoothstep(.45,.9,y))*mix(vec3(.02,.34,.17),vec3(.17,.05,.36),smoothstep(.22,.62,y))*.62;
   c=mix(c,mix(vec3(.004,.006,.014),vec3(.05,.065,.12)+vec3(.05,.03,.015)*exp(-y*6.),L),k*.85);}
   c+=smoothstep(.99972,.9999,sd)*vec3(3.4,3.5,3.9)+vec3(.25,.3,.42)*pow(sd,180.)*.5;if(y<0.)c=mix(c,${fogc}*.4,smoothstep(0.,-.2,y));`;
 return new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{t:{value:0},sky:{value:A.sky||null},disc:{value:env?0:1}},vertexShader:env?skyVE:skyVS,fragmentShader:`varying vec3 d;uniform float t,disc;uniform sampler2D sky;
 float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
 float fb(vec2 p){float a=.5,r=0.;for(int i=0;i<6;i++){r+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return r;}
 void main(){vec3 v=normalize(d),S=${S};float y=v.y,sd=max(dot(v,S),0.);${m.sky?photo:night}
 ${m.sky?`c+=disc*smoothstep(.99978,.99992,sd)*${lin(m.sunCol)}*60.;`:''}gl_FragColor=vec4(c,1.);}`})}

// ---------- sweep a profile along the track ----------
// cols(i) gives [sideways, height] pairs; the road's cubic curve is sampled every half metre so it matches the physics
function sweep(t,cols,{skip=()=>false,uv=null,flat=false,step=1,lm=null,rows=null}={}){
  const pos=[],uvs=[],ul=[],idx=[],src=[],C0=cols(0),nc=C0.length,W=t.n*2,sub=step;let k=0;const at=(i,a,o)=>{const e=Math.min(t.n-1,i+1),l=t.sl[i],a2=a*a,a3=a2*a,h0=2*a3-3*a2+1,h1=(a3-2*a2+a)*l,h2=3*a2-2*a3,h3=(a3-a2)*l;for(let q=0;q<3;q++){o.p[q]=t.p[i*3+q]*h0+t.T[i*3+q]*h1+t.p[e*3+q]*h2+t.T[e*3+q]*h3;o.L[q]=t.L[i*3+q]*(1-a)+t.L[e*3+q]*a;o.U[q]=t.U[i*3+q]*(1-a)+t.U[e*3+q]*a}},o={p:[0,0,0],L:[0,0,0],U:[0,0,0]};
  const rowsA=[];for(let i=0;i<t.n-1;i++){const sm=sub>1&&(t.f[i]&LOOP);for(let s=0;s<(sm?2:1);s++)rowsA.push([i,sm?s/2:0])}rowsA.push([t.n-1,0]);
  for(const[i,a]of rowsA){at(i,a,o);const c=cols(i),c2=a?cols(Math.min(t.n-1,i+1)):null;for(let q=0;q<nc;q++){let[w,h]=c[q];if(c2){w=w*(1-a)+c2[q][0]*a;h=h*(1-a)+c2[q][1]*a}for(let r=0;r<3;r++)pos.push(o.p[r]+o.L[r]*w+o.U[r]*h);src.push(i+a);const z=uv?uv(i+a,q,c):[q/(nc-1),(i+a)/16];uvs.push(z[0],z[1]);if(lm)ul.push(((i+a)*2+.5)/W,(lm[0]+.5+(lm[1]-1)*(rows?rows[q]:q/(nc-1)))/LM_ROWS)}}
  for(let r=0;r<rowsA.length-1;r++){if(skip(rowsA[r][0]))continue;for(let q=0;q<nc-1;q+=flat?2:1){const a=r*nc+q,b=a+1,c=a+nc,d=c+1;idx.push(a,c,b,b,c,d)}}
  const g=new BufferGeometry();g.setAttribute('position',new FA(pos,3));g.setAttribute('uv',new FA(uvs,2));if(lm)g.setAttribute('uvL',new FA(ul,2));g.setIndex(idx);g.computeVertexNormals();g.userData={src,nc,cols,skip,lm,rows};return g}
const flatCols=a=>{const o=[];for(let i=0;i<a.length-1;i++)o.push(a[i],a[i+1]);return o};
const frame=(t,i,w=0,h=0,m=new Matrix4())=>{const o=i*3,L=V(t.L[o],t.L[o+1],t.L[o+2]),U=V(t.U[o],t.U[o+1],t.U[o+2]),T=V(t.T[o],t.T[o+1],t.T[o+2]);m.makeBasis(L,U,T);m.setPosition(t.p[o]+L.x*w+U.x*h,t.p[o+1]+L.y*w+U.y*h,t.p[o+2]+L.z*w+U.z*h);return m};
const M=(x,y,z,sx=1,sy=sx,sz=sx,ry=0,rx=0,rz=0)=>new Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),V(sx,sy,sz));
function merge(list){const pos=[],nor=[],col=[];for(const[g0,m,c]of list){const g=(g0.index?g0.toNonIndexed():g0.clone()).applyMatrix4(m),k=hex(c);pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);for(let i=0;i<g.attributes.position.count;i++)col.push(k.r,k.g,k.b)}
  const g=new BufferGeometry();g.setAttribute('position',new FA(pos,3));g.setAttribute('normal',new FA(nor,3));g.setAttribute('color',new FA(col,3));return g}

export function buildWorld(t,R,q,A,lineOff){
  const m=MOODS[t.def.mood],T=canv(),G=new THREE.Group(),th=t.def.theme;setFog(m);mood(t.def.mood);const sunV=V(...m.sun).normalize(),anim=[];
  const bakeOf=(o,a,e,op)=>{o.userData.bake={a,e:e||null,op:op??1};return o};
  const add=(g,mat,o={})=>{const x=new THREE.Mesh(g,mat);x.castShadow=o.cast??false;x.receiveShadow=o.recv??true;if(o.order!=null)x.renderOrder=o.order;if(o.bake!==0)bakeOf(x,o.bake,o.emit,o.op);G.add(x);return x};
  // instances are split into tiles so whatever is off screen is skipped
  const inst=(g,mat,list,o={})=>{if(!list.length)return;const B=new Map(),S=o.tile||160;for(const e of list){const k=o.tile===0?0:Math.floor(e.m.elements[12]/S)*4096+Math.floor(e.m.elements[14]/S);(B.get(k)||B.set(k,[]).get(k)).push(e)}
    for(const l of B.values()){const x=new THREE.InstancedMesh(g,mat,l.length);l.forEach((e,i)=>{x.setMatrixAt(i,e.m);if(e.c)x.setColorAt(i,e.c)});x.castShadow=o.cast??true;x.receiveShadow=o.recv??true;if(o.bake!==0)bakeOf(x,o.bake,o.emit,o.op);if(o.small)x.layers.set(2);G.add(x)}};
  const std=o=>new THREE.MeshStandardMaterial(o),L=(o,k={})=>lit(std(o),k),rnd=(()=>{let s=t.def.seed*997;return()=>hash(s++,s*7,3)})();
  const glow=(c,k,o={})=>new THREE.MeshBasicMaterial({color:hex(c).multiplyScalar(k),...o});

  // --- sky and its reflections
  const sm=skyMat(m,A),sky=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),sm);sky.frustumCulled=false;sky.renderOrder=-10;G.add(sky);
  const es=new THREE.Scene(),em=skyMat(m,A,true);es.add(new THREE.Mesh(new THREE.SphereGeometry(50,64,32),em));const pm=new THREE.PMREMGenerator(R),envRT=pm.fromScene(es,0,.1,100);pm.dispose();
  const sun=new THREE.DirectionalLight(new Color(...m.sunCol),m.sunI);sun.castShadow=true;const SM=globalThis.__sm||(q.high?4096:2048),SR=q.high?95:62;sun.shadow.mapSize.set(SM,SM);Object.assign(sun.shadow.camera,{left:-SR,right:SR,top:SR,bottom:-SR,near:10,far:700});sun.shadow.bias=-.00035;sun.shadow.normalBias=.05;sun.shadow.radius=1.7;G.add(sun,sun.target);

  // --- baked light
  let BK=null;U.wet.value=m.wet;U.skyE.value=m.skyE;
  if(A.bake){const[j,o]=parse(A.bake),s=(k,n)=>A.bake.slice(o+j[k].o,o+j[k].o+j[k].b);BK={j,o,road:rgb9e5(s('lm'),j.lm.w,j.lm.h),roadS:u8(s('sv'),j.sv.w,j.sv.h),ter:rgb9e5(s('tl'),j.tl.w,j.tl.h),terS:u8(s('ts'),j.ts.w,j.ts.h),vol:rgb9e5(s('vol'),j.vol.w,j.vol.h,j.vol.d),hgt:new Int16Array(s('hg')),car:new Uint32Array(s('car'))};
    U.tVol.value=BK.vol;U.vMin.value.set(j.vol.min[0],j.vol.min[2],j.vol.min[1]);U.vInv.value.set(1/j.vol.size[0],1/j.vol.size[2],1/j.vol.size[1]);U.vDim.value.set(j.vol.w,j.vol.h,j.vol.d/7);U.gi.value=1}
  else{const f=(v,w,h,d)=>rgb9e5(new Uint32Array(w*h*(d||1)).fill(v).buffer,w,h,d);const e=(()=>{const x=m.skyE,E=Math.max(0,Math.ceil(Math.log2(x))),s=2**(E-9),z=Math.min(511,Math.round(x/s));return(z|z<<9|z<<18|(E+15)<<27)>>>0})();BK={road:f(e,2,2),roadS:u8(new Uint8Array(4).fill(255),2,2),ter:f(e,2,2),terS:u8(new Uint8Array(4).fill(255),2,2),vol:f(e,2,2,14)};U.tVol.value=BK.vol;U.vDim.value.set(2,2,2);U.vMin.value.set(0,0,0);U.vInv.value.set(.001,.001,.001)}
  const lmU={tLM:{value:BK.road},tSV:{value:BK.roadS}},isV=i=>!!(t.f[i]&VOID)||!!(t.f[Math.min(t.n-1,i+1)]&VOID),hw=i=>t.hw[i];

  // --- road
  const roadG=sweep(t,i=>{const h=hw(i);return[-1,-.88,-.66,-.4,-.13,.13,.4,.66,.88,1].map(k=>[k*h,0])},{skip:isV,step:2,uv:(i,k,c)=>[c[k][0],i],lm:[0,36],rows:[-1,-.88,-.66,-.4,-.13,.13,.4,.66,.88,1].map(k=>k*.5+.5)});
  {const s=roadG.userData.src,a=new Float32Array(s.length*2);for(let i=0;i<s.length;i++){const j=Math.floor(s[i]);a[i*2]=lineOff?lineOff[j]:0;a[i*2+1]=hw(j)}roadG.setAttribute('aR',new THREE.BufferAttribute(a,2))}
  const roadM=lit(std({map:A.road,roughness:1,envMapIntensity:1}),{k:'road',lm:1,ssr:q.high,ssrN:'.35',uniforms:{...lmU,tN:{value:A.roadN},tM:{value:A.macro}},vpars:'attribute vec2 aR;varying vec2 vR,vP;',vert:'vR=aR;vP=uv;',
    pars:'varying vec2 vR,vP;uniform sampler2D tN,tM;float gPud=0.,gRough=1.;vec3 gTn=vec3(0.,0.,1.);',
    frag:[['#include <map_fragment>',`{vec2 p=vP/vec2(2.6,2.6);float w=vP.x,s=vP.y,hwf=vR.y,aw=fwidth(w)+.002,as=fwidth(s)+.002;
     vec3 a=texture2D(map,p).rgb,b=texture2D(map,p.yx*.37+.31).rgb;vec3 c=mix(a,b,.35);vec3 n1=texture2D(tN,p).rgb;gRough=n1.b;gTn=nrm(n1,.9);
     float m1=texture2D(tM,vP/vec2(11.,17.)).r,m2=texture2D(tM,vP/vec2(43.,61.)+.4).r;c*=(.62+.5*m1+.28*m2)*1.95;
     float seam=smoothstep(.035,.0,abs(fract(s/23.)-.5)*23.)*.5+smoothstep(.03,.0,abs(w-1.9))*.35;c*=1.-seam*.55;
     float g=exp(-pow((w-vR.x)/1.25,2.))*.75+exp(-pow((w-vR.x-.75)/.3,2.))*.3+exp(-pow((w-vR.x+.75)/.3,2.))*.3;g*=.55+.6*m2;c*=1.-.5*sat(g);gRough=mix(gRough,.62,sat(g)*.6);
     float wr=smoothstep(.18,.62,m1*.6+n1.b*.5+a.r*1.4);
     float e=hwf-abs(w);float kerb=1.-smoothstep(1.05-aw,1.05+aw,e),kz=fract(s/3.);float ks=smoothstep(-as/3.,as/3.,kz-.5)*(1.-smoothstep(1.-as/1.5,1.,kz));
     vec3 kc=mix(vec3(.62,.6,.56),vec3(.5,.035,.025),ks)*(.62+.45*m1);kc=mix(c*1.2,kc,.72+.28*wr);c=mix(c,kc,kerb);gRough=mix(gRough,.55,kerb);
     float rib=sin(s*6.2831853*3.2);gTn=mix(gTn,normalize(vec3(0.,cos(s*6.2831853*3.2)*.28*smoothstep(1.2,.2,as*3.2),1.)),kerb*.85);
     float ln=smoothstep(1.2-aw,1.2+aw,e)*(1.-smoothstep(1.42-aw,1.42+aw,e));float ds=(1.-smoothstep(.075,.075+aw,abs(w)))*step(fract(s/12.),.3);float pt=max(ln,ds*.75)*(.45+.55*wr);c=mix(c,vec3(.6,.59,.55),pt*.92);gRough=mix(gRough,.5,pt*.6);
     float pn=textureLod(tM,vP/vec2(31.,47.)+.17,5.).r*.62+textureLod(tM,vP/vec2(11.,17.),4.5).r*.38;gPud=smoothstep(.6-wet*.1,.63-wet*.1,pn)*step(.3,wet)*(1.-kerb*.8);float damp=wet*(.35+.65*smoothstep(.46,.56,pn));
     c*=1.-.45*max(damp,gPud);gRough=mix(gRough,mix(.38,.24,m1),damp*.85);gRough=mix(gRough,.035,gPud);gTn=normalize(mix(gTn,vec3(0.,0.,1.),max(gPud,damp*.55)));
     diffuseColor.rgb=c;}`],['#include <roughnessmap_fragment>','float roughnessFactor=clamp(gRough,.03,1.);'],['#include <normal_fragment_maps>','normal=normalize(tbnOf(-vViewPosition,normal,vP)*gTn);']]});
  add(roadG,roadM,{bake:ALB.road});

  // --- structure under the road
  const concrete=(tint,scale=.25,extra={})=>lit(std({color:tint,map:A.conc,roughness:.9,...extra}),{k:'conc'+scale,uniforms:{tN:{value:A.concN},tM:{value:A.macro}},pars:'uniform sampler2D tN,tM;vec3 gN2=vec3(0.,0.,1.);float gR2=.9;vec3 gW;',
    frag:[['#include <map_fragment>',`{vec3 gn=normalize(cross(dFdx(vWP),dFdy(vWP))),b=pow(abs(gn),vec3(6.));b/=b.x+b.y+b.z;vec3 p=vWP*${scale.toFixed(3)};vec2 u=b.y>max(b.x,b.z)?p.xz:b.x>b.z?p.zy:p.xy;vec3 c=texture2D(map,u).rgb;float k=texture2D(tM,vWP.xz*.021+vWP.y*.03).r,st=texture2D(tM,vec2((p.x+p.z)*.8,vWP.y*.018)).r;c*=.7+.6*k;c*=mix(1.,.62+.6*st,1.-b.y);diffuseColor.rgb*=c*1.7;gR2=texture2D(tN,u).b;}`],['#include <roughnessmap_fragment>','float roughnessFactor=roughness*(.75+.3*gR2);']]});
  const struct={coast:'#e4ddd0',city:'#8f97a3',canyon:'#ddd2c2'}[th],conc=concrete(struct,.22,{side:THREE.DoubleSide});
  const under=i=>{const h=hw(i)+.42;return flatCols([[h,.0],[h,-.5],[h*.62,-1.5],[-h*.62,-1.5],[-h,-.5],[-h,0]].reverse())};
  add(sweep(t,under,{skip:isV,flat:true,step:2}),conc,{cast:true,bake:ALB.conc});
  {const caps=[];for(let i=1;i<t.n;i++)if(isV(i)!==isV(i-1)||i===1||i===t.n-1){const h=hw(i)+.42,p=[[h,0],[h,-.5],[h*.62,-1.5],[-h*.62,-1.5],[-h,-.5],[-h,0]],o=i*3;for(const k of[0,1,2,0,2,3,0,3,4,0,4,5])for(let a=0;a<3;a++)caps.push(t.p[o+a]+t.L[o+a]*p[k][0]+t.U[o+a]*p[k][1])}
   const g=new BufferGeometry();g.setAttribute('position',new FA(caps,3));g.computeVertexNormals();add(g,L({color:'#e09a14',roughness:.55,side:THREE.DoubleSide}),{bake:[.7,.35,.02]})}

  // --- barriers
  const dirt=`{float k=texture2D(tM,vec2(vP.y*.035,vP.x*.4)).r;float up=vP.x;diffuseColor.rgb*=(.62+.62*k)*(.72+.28*smoothstep(0.,.35,up));float sc=smoothstep(.62,.7,texture2D(tM,vec2(vP.y*.012,up*.12+.3)).r)*smoothstep(.75,.35,up);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),sc*.75);}`;
  const wallM=lit(std({map:T.wall,roughness:.5}),{k:'wall',lm:1,uniforms:{...lmU,tM:{value:A.macro}},vpars:'varying vec2 vP;attribute vec2 aW;',vert:'vP=aW;',pars:'varying vec2 vP;uniform sampler2D tM;',frag:[['#include <map_fragment>','#include <map_fragment>\n'+dirt]]});
  const steel=L({color:'#aeb5bb',roughness:.38,metalness:.85}),dark=L({color:'#1a1e24',roughness:.5,metalness:.6}),ledM=[glow(m.led,m.ledI,{side:THREE.DoubleSide}),glow(m.led2,m.ledI,{side:THREE.DoubleSide})],ledE=[hex(m.led),hex(m.led2)].map(c=>c.toArray().map(v=>v*m.ledI*(m.night?2.4:1)));
  for(const s of[1,-1]){const fl=s>0?WALL_L:WALL_R,noW=i=>isV(i)||!(t.f[i]&fl),cols=a=>i=>{const h=hw(i),c=a.map(([w,y])=>[s*(h+w),y]);return s>0?c:c.reverse()},k=s>0?0:1;
    const g=sweep(t,cols([[0,0],[.035,.3],[.05,1.0]]),{skip:noW,step:2,lm:[s>0?36:40,4],rows:s>0?[0,.3,1]:[1,.3,0],uv:(i,q)=>[(s>0?1:-1)*i/24,((s>0?q:2-q)===0?0:(s>0?q:2-q)===1?.15:.5)+(Math.floor(i/24)%2)*.5]});
    {const n=g.attributes.position.count,a=new Float32Array(n*2),src=g.userData.src;for(let i=0;i<n;i++){const c=s>0?i%3:2-i%3;a[i*2]=[0,.3,1][c];a[i*2+1]=src[i]}g.setAttribute('aW',new THREE.BufferAttribute(a,2))}
    add(g,wallM,{bake:[.45,.36,.32]});
    add(sweep(t,cols(flatCols([[.05,1.0],[.4,1.0],[.4,-.45]])),{skip:noW,flat:true,step:2}),conc,{cast:true,bake:ALB.conc});
    add(sweep(t,cols([[.09,1.045],[.16,1.075],[.23,1.045]]),{skip:noW,step:2}),ledM[k],{recv:false,emit:ledE[k]});
    add(sweep(t,cols([[.08,.03],[.2,.055],[.32,.03]]),{skip:i=>isV(i)||!!(t.f[i]&fl)||!!(t.f[i]&LOOP),step:2}),ledM[k],{recv:false,emit:ledE[k]});
    // catch fence with posts
    const noF=i=>noW(i)||!!(t.f[i]&(LOOP|TUNNEL))||t.U[i*3+1]<.93,fc=[[.26,1.05],[.28,2.9],[.02,3.7],[-.45,4.15]];
    const fm=lit(std({map:T.fence,color:m.night?'#5c646c':'#8b9197',transparent:true,depthWrite:false,side:THREE.DoubleSide,roughness:.5,metalness:.5,opacity:.6}),{k:'fence'});
    add(sweep(t,cols(fc),{skip:noF,uv:(i,q)=>[i/.55,[0,1.85,2.7,3.35][s>0?q:3-q]/.55]}),fm,{recv:false,bake:0,order:3});
    const ps=[],pg=(()=>{const c=new THREE.CatmullRomCurve3([V(.3,-.3,0),V(.3,1.6,0),V(.3,2.9,0),V(.05,3.7,0),V(-.42,4.2,0)]);return new THREE.TubeGeometry(c,10,.045,6)})();for(let i=4;i<t.n;i+=5)if(!noF(i)&&!noF(i-1))ps.push({m:frame(t,i,s*hw(i)).multiply(M(0,0,0,1,1,1,s>0?0:Math.PI))});inst(pg,L({color:'#7d858c',roughness:.45,metalness:.8,side:THREE.DoubleSide}),ps,{bake:0,small:1});
    for(const y of[1.9,2.9]){const w=y>2?.28:.27;add(sweep(t,cols([[w-.02,y],[w,y+.03],[w+.02,y]]),{skip:noF}),dark,{bake:0})}}

  // --- boost pads
  const boostM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,uniforms:{t:{value:0},c:{value:hex(m.night?'#ffd23a':'#19d3ff')},k:{value:m.night?1.1:t.def.mood==='day'?5:2.6}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;uniform float t,k;uniform vec3 c;void main(){float x=abs(u.x-.5)*2.,f=fwidth(u.y)*.35;float a=fract(u.y*.28+x*.55-t*1.7);float b=smoothstep(0.,.05+f,a)*smoothstep(.46+f,.42,a);float e=smoothstep(1.,.96,x);float g=.75+.25*step(.12,fract(u.x*24.))*step(.12,fract(u.y*2.));gl_FragColor=vec4(c*k*(b*g*.9+.05+.8*smoothstep(.93,.97,x)),1.)*e;}'});
  add(sweep(t,i=>{const h=hw(i)-1.7;return[[-h,.025],[-h/2,.025],[0,.025],[h/2,.025],[h,.025]]},{skip:i=>!(t.f[i]&BOOST),uv:(i,k)=>[k/4,i]}),boostM,{recv:false,order:2,emit:boostM.uniforms.c.value.toArray().map(v=>v*(m.night?.5:.3))});

  // --- tunnel: ribbed lining, light rings, side strips
  const noT=i=>!(t.f[i]&TUNNEL);if([...t.f].some(f=>f&TUNNEL)){
    const arch=(k=0)=>i=>{const h=hw(i)+1.1+k,a=[];for(let q=0;q<=20;q++){const b=Math.PI*q/20;a.push([Math.cos(b)*h,Math.sin(b)**.72*(7.2+k)-.3])}return a};
    const g=sweep(t,arch(),{skip:noT,lm:[44,24],uv:(i,q)=>[q/20,i]});const tm=lit(std({color:'#b9bec6',map:A.conc,roughness:.6,side:THREE.DoubleSide}),{k:'tun',lm:1,ssr:0,uniforms:{...lmU,tM:{value:A.macro}},vpars:'varying vec2 vP;',vert:'vP=uv;',pars:'varying vec2 vP;uniform sampler2D tM;',frag:[['#include <map_fragment>','{vec2 p=vec2(vP.x*7.,vP.y/3.);vec3 c=texture2D(map,p).rgb;float r=abs(fract(vP.y/3.)-.5)*2.,pn=abs(fract(vP.x*8.)-.5)*2.;c*=.7+.6*texture2D(tM,vP*vec2(3.,.06)).r;c*=1.-.6*smoothstep(.96,.985,r)-.5*smoothstep(.96,.985,pn);diffuseColor.rgb*=c*1.35;}']]});
    add(g,tm,{cast:true,bake:[.42,.43,.45]});add(sweep(t,arch(.5),{skip:noT}),concrete(struct,.2,{side:THREE.DoubleSide}),{cast:true,bake:ALB.conc});
    const rp=[],ri=[];for(let i=0;i<t.n-1;i+=12)if(!noT(i)&&!noT(i+1)){const a=arch()(i),b=rp.length/3,o=i*3;for(const[w,h]of a)for(const d of[-.09,.09])for(let k=0;k<3;k++)rp.push(t.p[o+k]+t.L[o+k]*w*.985+t.U[o+k]*(h*.985)+t.T[o+k]*d);for(let k=0;k<a.length-1;k++){const e=b+k*2;ri.push(e,e+1,e+2,e+1,e+3,e+2)}}
    const rg=new BufferGeometry();rg.setAttribute('position',new FA(rp,3));rg.setIndex(ri);const c=m.night?m.led:'#fff1d8',I=m.night?m.ledI*1.3:16;add(rg,glow(c,I,{side:THREE.DoubleSide}),{recv:false,emit:hex(c).toArray().map(v=>v*I*(m.night?1.6:1.8))})}

  // --- gates
  const box=new THREE.BoxGeometry(1,1,1),gates=[],B=(x,y,z,sx,sy,sz)=>new Matrix4().makeTranslation(x,y,z).multiply(new Matrix4().makeScale(sx,sy,sz)),truss=[],panel=[];
  const gate=(i,kind)=>{const F=frame(t,i),h=hw(i)+1.5,col=kind==='cp'?'#1f86ff':kind==='finish'?'#ff3426':'#2fe070',I=m.night?5:t.def.mood==='day'?7:4,mt=glow(col,I);const P=(...a)=>F.clone().multiply(B(...a));
    for(const s of[1,-1]){for(const dx of[-.42,.42])for(const dz of[-.42,.42])truss.push({m:P(s*h+dx,3.6,dz,.11,8.6,.11)});for(let y=0;y<9;y++)for(const dz of[-.42,.42]){truss.push({m:P(s*h,-.4+y,dz,.84,.07,.07)});truss.push({m:P(s*h,.1+y,dz,.05,1.25,.05).multiply(new Matrix4().makeRotationZ(0))})}}
    for(const dy of[6.55,8.25])for(const dz of[-.42,.42])truss.push({m:P(0,dy,dz,h*2+.9,.11,.11)});for(let x=-Math.floor(h);x<=h;x+=1.1)truss.push({m:P(x,7.4,.42,.06,1.7,.06)});
    const g=new THREE.Group();g.applyMatrix4(F);const e1=(x,y,z,sx,sy,sz)=>{const e=new THREE.Mesh(box,mt);e.position.set(x,y,z);e.scale.set(sx,sy,sz);bakeOf(e,null,hex(col).toArray().map(v=>v*I));g.add(e)};for(const s of[1,-1])e1(s*(h-.5),3.2,-.3,.07,6.2,.12);e1(0,6.42,-.3,h*2-1,.07,.12);
    const tx=tex(2048,256,(c,w,k)=>{c.fillStyle='#05070a';c.fillRect(0,0,w,k);if(kind!=='cp')for(let x=0;x<8;x++)for(let y=0;y<4;y++){c.fillStyle=(x+y)%2?'#e8e8e4':'#05070a';c.fillRect(x*64,y*64,64,64);c.fillRect(w-512+x*64,y*64,64,64)}c.fillStyle=kind==='cp'?'#7db9ff':'#fff';c.font=FONT+'208px '+FF;c.textAlign='center';c.textBaseline='middle';c.fillText(kind==='cp'?'CHECKPOINT':kind==='finish'?'FINISH':'TRACKRACER',w/2,k/2+14)},{rep:false});
    const face=new THREE.Mesh(new THREE.PlaneGeometry(h*2-.4,1.55),new THREE.MeshBasicMaterial({map:tx,color:new Color(1,1,1).multiplyScalar(m.night?2:t.def.mood==='day'?5:2.6)}));face.position.set(0,7.4,-.5);face.rotation.y=Math.PI;g.add(face);const bk=new THREE.Mesh(new THREE.BoxGeometry(h*2-.3,1.6,.1),dark);bk.position.set(0,7.4,-.42);bk.castShadow=true;bakeOf(bk,[.03,.03,.03]);g.add(bk);
    G.add(g);gates.push({i,kind,mt,base:mt.color.clone()});
    if(kind!=='cp'){const f=new THREE.Mesh(new THREE.PlaneGeometry(hw(i)*2-2.6,2.2),L({map:T.check,roughness:.6,polygonOffset:true,polygonOffsetFactor:-3},{off:'1.'}));f.rotation.x=-Math.PI/2;f.position.y=.015;f.receiveShadow=true;g.add(f)}};
  gate(t.start+8,'start');for(const c of t.cps)gate(c,'cp');gate(t.finish,'finish');inst(box,steel,truss,{tile:0,bake:0});

  // --- corner arrows
  const sg=new THREE.PlaneGeometry(2.8,1.4),sr=sg.clone();{const u=sr.attributes.uv;for(let i=0;i<u.count;i++)u.setX(i,1-u.getX(i))}
  const Al=[],Ar=[],posts=[],back=[];for(let i=10;i<t.n-10;i+=11){const o=i*3,k=((t.T[o+15]-t.T[o-15])*t.L[o]+(t.T[o+16]-t.T[o-14])*t.L[o+1]+(t.T[o+17]-t.T[o-13])*t.L[o+2])/10;if(Math.abs(k)<.009||t.f[i]&(LOOP|VOID|TUNNEL))continue;const s=k>0?-1:1,x=frame(t,i,s*(hw(i)+.75),2.3).multiply(new Matrix4().makeRotationY(Math.PI+s*.75));(k>0?Al:Ar).push({m:x});back.push({m:x.clone().multiply(B(0,0,-.05,2.95,1.55,.06))});for(const d of[-1,1])posts.push({m:x.clone().multiply(B(d,-1.5,-.08,.08,2.4,.08))})}
  const cm=new THREE.MeshBasicMaterial({map:T.chev,color:hex(m.night?m.led2:'#ffc21a').multiplyScalar(m.night?2.6:t.def.mood==='day'?4:1.9)}),ce=(m.night?hex(m.led2):hex('#ffc21a')).toArray();inst(sr,cm,Al,{recv:false,cast:false,emit:ce});inst(sg,cm,Ar,{recv:false,cast:false,emit:ce});inst(box,dark,back,{bake:[.03,.03,.03]});inst(box,dark,posts,{bake:0});

  // --- floodlights
  const pole=[],head=[],lampF=[];for(let i=34,s=1;i<t.n-20;i+=42){if(t.f[i]&(VOID|LOOP|TUNNEL)||t.U[i*3+1]<.9)continue;s=-s;pole.push({m:frame(t,i,s*(hw(i)+1.05),4.4).multiply(M(0,0,0,1,1,1))});head.push({m:frame(t,i,s*(hw(i)-.3),9.05).multiply(new Matrix4().makeRotationZ(-s*.12)).multiply(B(0,0,0,2.9,.12,.5))},{m:frame(t,i,s*(hw(i)+.4),8.9).multiply(new Matrix4().makeRotationZ(-s*.35)).multiply(B(0,0,0,1.5,.09,.12))});lampF.push({m:frame(t,i,s*(hw(i)-.7),8.96).multiply(new Matrix4().makeRotationZ(-s*.12)).multiply(B(0,0,0,1.9,.03,.4))})}
  inst(new THREE.CylinderGeometry(.075,.15,9.4,10),steel,pole,{bake:0});inst(box,dark,head,{bake:0});inst(box,glow(m.lamp,m.night?26:t.def.mood==='day'?1:7),lampF,{cast:false,recv:false,emit:hex(m.lamp).toArray().map(v=>v*m.lampI*7)});

  // --- columns
  const py=[],ft=[],cyl=new THREE.CylinderGeometry(.5,.56,1,20),clear=(x,z,y,i,r=12)=>{for(let j=0;j<t.n;j+=4)if(Math.abs(j-i)>30&&Math.hypot(t.p[j*3]-x,t.p[j*3+2]-z)<r&&t.p[j*3+1]<y+3)return false;return true};
  for(let i=8;i<t.n-4;i+=30){if(t.f[i]&(VOID|LOOP)||t.U[i*3+1]<.78)continue;const o=i*3,x=t.p[o],y=t.p[o+1]-1.4,z=t.p[o+2],g=Math.max(-9,t.ground(x,z));if(y-g<1||!clear(x,z,y,i))continue;const ang=Math.atan2(t.T[o],t.T[o+2]);for(const s of[-1,1]){const w=s*3*Math.max(.3,t.U[o+1]),yy=y+t.L[o+1]*w;py.push({m:new Matrix4().makeTranslation(x+Math.cos(ang)*w,(yy+g)/2-.5,z-Math.sin(ang)*w).multiply(new Matrix4().makeScale(1.6,yy-g+1,1.6))})}
    if(t.U[o+1]>.9)ft.push({m:frame(t,i,0,-1.85).multiply(new Matrix4().makeScale(9.4,.9,1.9))})}
  for(let i=1;i<t.n;i++)if(t.f[i]&LOOP&&!(t.f[i-1]&LOOP)){let j=i;while(t.f[j]&LOOP)j++;for(const f of[.3,.5,.7]){const k=Math.round(i+(j-i)*f),o=k*3;for(const s of[-1,1]){const w=s*(hw(k)+1.6),x=t.p[o]+t.L[o]*w,y=t.p[o+1]+(f===.5?3:0),z=t.p[o+2]+t.L[o+2]*w,g=t.ground(x,z);let free=true;for(let c=0;c<t.n;c+=2)if(Math.hypot(t.p[c*3]-x,t.p[c*3+2]-z)<9.6&&t.p[c*3+1]<y-3){free=false;break}if(free)py.push({m:new Matrix4().makeTranslation(x,(y+g)/2,z).multiply(new Matrix4().makeScale(1.7,y-g,1.7))})}if(f===.5)ft.push({m:frame(t,k,0,-2.6).multiply(new Matrix4().makeScale(hw(k)*2+5,1.4,1.4))})}i=j}
  inst(cyl,conc,py,{bake:ALB.conc});inst(box,conc,ft,{bake:ALB.conc});

  // --- terrain
  const[cx,cz,rad]=t.center,N=BK.hgt?BK.j.hg.n:200,size=(rad+520)*2,hgt=BK.hgt?i=>BK.hgt[i]/100:null,tp=new Float32Array((N+1)**2*3),tl=new Float32Array((N+1)**2*2),ti=new Uint32Array(N*N*6);
  for(let j=0,k=0,e=0;j<=N;j++)for(let i=0;i<=N;i++,k++){const x=cx+(i/N-.5)*size,z=cz+(j/N-.5)*size;tp[k*3]=x;tp[k*3+1]=hgt?hgt(k):t.ground(x,z);tp[k*3+2]=z;tl[k*2]=i/N;tl[k*2+1]=j/N;if(i<N&&j<N){const b=k+N+1;ti[e++]=k;ti[e++]=b;ti[e++]=k+1;ti[e++]=k+1;ti[e++]=b;ti[e++]=b+1}}
  const H=(x,z)=>{const a=clamp(((x-cx)/size+.5)*N,0,N-.001),b=clamp(((z-cz)/size+.5)*N,0,N-.001),i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,h=(p,q)=>tp[(q*(N+1)+p)*3+1];return(h(i,j)*(1-u)+h(i+1,j)*u)*(1-v)+(h(i,j+1)*(1-u)+h(i+1,j+1)*u)*v};
  const tg=new BufferGeometry();tg.setAttribute('position',new THREE.BufferAttribute(tp,3));tg.setAttribute('uv',new THREE.BufferAttribute(tl,2));tg.setAttribute('uvL',new THREE.BufferAttribute(tl,2));tg.setIndex(new THREE.BufferAttribute(ti,1));tg.computeVertexNormals();
  const sv={coast:[5.5,3.2,11,4],canyon:[4,5,17,5],city:[5,5,8,8]}[th],sc=sv.map(x=>x.toFixed(2));
  const wgt={coast:'w.w=smoothstep(3.4+nz*2.2,1.6+nz*1.5,vWP.y);w.z=smoothstep(.86,.72,wn.y+(nz-.5)*.12);w.y=smoothstep(.45,.62,nz2);',canyon:'w.w=0.;w.z=smoothstep(.87,.74,wn.y+(nz-.5)*.1);w.y=smoothstep(.42,.66,nz2);',city:'w.w=smoothstep(1.4,.4,vWP.y);w.z=smoothstep(.9,.8,wn.y);w.y=0.;'}[th],tint={coast:['1.','1.05','1.15','1.35'],canyon:['1.5','1.25','1.15','1.'],city:['.9','.9','.9','.8']}[th];
  const terM=lit(std({roughness:1,envMapIntensity:.6}),{k:'ter'+th,lm:1,uniforms:{tLM:{value:BK.ter},tSV:{value:BK.terS},...Object.fromEntries([0,1,2,3].flatMap(i=>[['g'+i,{value:A['g'+i]}],['n'+i,{value:A['n'+i]}]])),tM:{value:A.macro}},pars:`uniform sampler2D g0,g1,g2,g3,n0,n1,n2,n3,tM;float gRo=1.;vec3 gNW;
    vec3 wNrm(vec3 t,vec3 n){return normalize(vec3(n.x+t.x,n.y,n.z+t.y));}`,
    frag:[['#include <map_fragment>',`{vec3 wn=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));vec2 p=vWP.xz;float nz=texture2D(tM,p/71.).r,nz2=texture2D(tM,p/173.+.3).r,far=smoothstep(60.,420.,length(vViewPosition));vec4 w=vec4(1.,0.,0.,0.);${wgt}
     vec3 c0=mix(texture2D(g0,p/${sc[0]}).rgb,texture2D(g0,p/${(sv[0]*6.3).toFixed(1)}+.2).rgb,.35+.5*far),c1=mix(texture2D(g1,p/${sc[1]}).rgb,texture2D(g1,p/${(sv[1]*7.1).toFixed(1)}).rgb,.35+.5*far);vec3 t0=nrm(texture2D(n0,p/${sc[0]}).rgb,1.),t1=nrm(texture2D(n1,p/${sc[1]}).rgb,1.);
     vec3 c=mix(c0*${tint[0]},c1*${tint[1]},w.y);vec3 n=wNrm(mix(t0,t1,w.y),wn);float r=mix(texture2D(n0,p/${sc[0]}).b,texture2D(n1,p/${sc[1]}).b,w.y);c*=.62+.5*nz+.32*nz2;
     if(w.w>.01){vec3 b=texture2D(g3,p/${sc[3]}).rgb*${tint[3]};b*=mix(.45,1.,smoothstep(.15,1.1,vWP.y));c=mix(c,b,w.w);n=normalize(mix(n,wNrm(nrm(texture2D(n3,p/${sc[3]}).rgb,.8),wn),w.w));r=mix(r,mix(.35,.9,smoothstep(.1,.8,vWP.y)),w.w);}
     if(w.z>.01){vec3 b=pow(abs(wn),vec3(4.));b.y*=.25;b/=b.x+b.y+b.z;float S=${sc[2]};vec2 ux=vec2(vWP.z,vWP.y)/S,uz=vec2(vWP.x,vWP.y)/S,uy=p/S;vec3 cl=texture2D(g2,ux).rgb*b.x+texture2D(g2,uz).rgb*b.z+texture2D(g2,uy).rgb*b.y;cl=mix(cl,texture2D(g2,ux*.23).rgb*b.x+texture2D(g2,uz*.23).rgb*b.z+texture2D(g2,uy*.23).rgb*b.y,.3+.4*far);
      vec3 nx=nrm(texture2D(n2,ux).rgb,1.1),ny=nrm(texture2D(n2,uz).rgb,1.1);vec3 nn=normalize(wn+vec3(0.,nx.y,nx.x)*b.x*1.2+vec3(ny.x,ny.y,0.)*b.z*1.2);cl*=(.68+.5*nz+.25*nz2)*${tint[2]};c=mix(c,cl,w.z);n=normalize(mix(n,nn,w.z));r=mix(r,texture2D(n2,ux).b*b.x+texture2D(n2,uz).b*(1.-b.x),w.z);}
     diffuseColor.rgb=c;gRo=r;gNW=n;}`],['#include <roughnessmap_fragment>','float roughnessFactor=clamp(gRo,.25,1.);'],['#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(gNW,0.)).xyz);']]});
  add(tg,terM,{bake:ALB[{coast:'grass',canyon:'canyon',city:'city'}[th]]});

  // --- water
  const wg=new THREE.PlaneGeometry(14000,14000);wg.rotateX(-Math.PI/2);const wm=lit(std({color:m.water,roughness:.06,metalness:0,envMapIntensity:1}),{k:'water',ssr:q.high,ssrN:'1.',ssrD:'160.',uniforms:{wn:{value:T.wave}},pars:'uniform sampler2D wn;float gFo=0.;',
    frag:[['#include <normal_fragment_maps>','{vec2 p=vWP.xz;vec3 a=texture2D(wn,p/43.+time*vec2(.012,.008)).xyz*2.-1.,b=texture2D(wn,p/13.-time*vec2(.022,-.017)).xyz*2.-1.,c=texture2D(wn,p/151.+time*vec2(-.004,.005)).xyz*2.-1.,e=texture2D(wn,p/4.1+time*vec2(.05,.03)).xyz*2.-1.;float wd=length(vWP-cameraPosition);vec2 w=(a.xy*.35+b.xy*.28*exp(-wd*.004)+c.xy*.3+e.xy*.22*exp(-wd*.02))*(.5*exp(-wd*.0012)+.07);normal=normalize((viewMatrix*vec4(normalize(vec3(w.x,1.,w.y)),0.)).xyz);}'],['#include <roughnessmap_fragment>','float roughnessFactor=mix(.05,.22,smoothstep(100.,2500.,length(vWP-cameraPosition)));']]});
  add(wg,wm,{bake:0}).position.set(cx,0,cz);

  const ctx={G,m,T,A,add,inst,std,L,lit,rnd,box,dark,steel,conc,concrete,struct,H,cx,cz,rad,clear,hw,glow,anim,q,size,B,bakeOf};
  scenery(t,ctx);stands(t,ctx);
  G.traverse(o=>{if(o.isMesh){o.matrixAutoUpdate=o.userData.dyn||false;o.updateMatrix()}});G.updateMatrixWorld(true);
  const AC=BK.car,cj=BK.j&&BK.j.car;
  return{G,mood:m,sun,sunV,envRT,fog:new THREE.FogExp2(new Color(...m.hor).getHex(),m.fog),gates,lampCol:hex(m.led),anim,baked:!!A.bake,SR,BK,H,
    // ambient light at the car, read from probes traced along the track
    light(car,out){if(!AC)return null;const j=clamp(car.i/cj.ds,0,cj.n-1.001),i=Math.floor(j),a=j-i,w=clamp(car.s0.w/cj.w+1,0,1.999),wi=Math.floor(w),b=w-wi,h=clamp((car.s0.h-.6)/2.4,0,1);for(let k=0;k<7;k++){let r=0,g=0,l=0;for(const[di,fi]of[[0,1-a],[1,a]])for(const[dw,fw]of[[0,1-b],[1,b]])for(const[dh,fh]of[[0,1-h],[1,h]]){const f=fi*fw*fh;if(f<1e-4)continue;const c=u5(AC[(((i+di)*3+wi+dw)*2+dh)*7+k]);r+=c[0]*f;g+=c[1]*f;l+=c[2]*f}if(k<6)out[k].set(r,g,l);else return r}},
    tick(time,cam,focus,near){sm.uniforms.t.value=time;boostM.uniforms.t.value=time;U.time.value=time;for(const f of anim)f(time);
      const tx=2*SR/SM,r=V(0,1,0).cross(sunV).normalize(),u=sunV.clone().cross(r),a=Math.round(focus.dot(r)/tx)*tx,b=Math.round(focus.dot(u)/tx)*tx,c=focus.dot(sunV);
      sun.target.position.copy(r.multiplyScalar(a)).addScaledVector(u,b).addScaledVector(sunV,c);sun.position.copy(sun.target.position).addScaledVector(sunV,320);sun.target.updateMatrix();sun.updateMatrix();sun.target.updateMatrixWorld();sun.updateMatrixWorld();U.shC.value.set(sun.target.position.x,sun.target.position.y,sun.target.position.z,SR)},
    dispose(){envRT.dispose();sun.shadow.map?.dispose();for(const k of['road','roadS','ter','terS','vol'])BK[k].dispose();G.traverse(o=>{if(o.geometry&&!o.geometry.userData.keep)o.geometry.dispose();if(o.material)for(const x of[].concat(o.material))x.dispose();if(o.isInstancedMesh)o.dispose()})}}}
function u8(b,w,h){const t=new THREE.DataTexture(new Uint8Array(b),w,h,THREE.RedFormat);t.minFilter=t.magFilter=THREE.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;return t}

// ---------- scenery ----------
function scenery(t,X){const{G,m,T,A,add,inst,std,L,lit,rnd,box,dark,steel,concrete,struct,H,cx,cz,rad,glow,anim,q,B,bakeOf}=X,th=t.def.theme,ext=rad+420,P=A.props;for(const k in P)P[k].userData.keep=1;
  const spots=(n,ok)=>{const o=[];for(let k=0;k<n;k++){const x=cx+(rnd()-.5)*2*ext,z=cz+(rnd()-.5)*2*ext,y=H(x,z);const[d]=t.near(x,z);if(ok(y,d,x,z))o.push([x,y,z,d])}return o},slope=(x,z,y)=>Math.max(Math.abs(H(x+3,z)-y),Math.abs(H(x,z+3)-y))/3;
  const wind=(k,r)=>`{vec4 q0=instanceMatrix*vec4(transformed,1.);float ph=q0.x*.13+q0.z*.17;float am=${k}*${r};transformed.x+=am*(sin(time*1.7+ph)+.5*sin(time*4.3+ph*3.));transformed.z+=am*.7*cos(time*1.4+ph*1.3);}`;
  const leaf=(map,tint,k)=>{const x=lit(std({map,color:tint,roughness:.62,side:THREE.DoubleSide,alphaTest:.42}),{k:'leaf'+k,off:'2.5',trans:'.35',vpars:'uniform float time;varying float vAO;',vert:wind('.035','max(0.,position.y-1.)*.35')+'vAO=1.;',pars:'varying float vAO;',frag:[['#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,.35));'],['#include <lights_fragment_end>','#include <lights_fragment_end>\n']]});x.alphaToCoverage=true;x.shadowSide=THREE.DoubleSide;return x};
  const plant=(n,lm,bm,list,near,crown)=>{const a=list.filter(e=>e.d<near),b=list.filter(e=>e.d>=near);for(const[l,s]of[[a,''],[b,'_lo']]){inst(P[n+'_b'+s],bm,l,{bake:0,cast:s===''||q.high,small:s===''});inst(P[n+'_l'+s],lm,l,{bake:0,cast:s===''||q.high,small:s===''})}
    if(crown){const g=new THREE.IcosahedronGeometry(1,1);const pm=new THREE.MeshBasicMaterial();const px=list.map(e=>({m:e.m.clone().multiply(new Matrix4().makeTranslation(0,crown[1],0)).multiply(new Matrix4().makeScale(crown[0],crown[2],crown[0]))}));const im=new THREE.InstancedMesh(g,pm,px.length);px.forEach((e,i)=>im.setMatrixAt(i,e.m));im.visible=false;bakeOf(im,[.05,.09,.025],null,.55);G.add(im)}};
  if(th==='coast'){
    const bark=lit(std({map:A.bark,roughness:.95,color:'#b8a48c'}),{k:'bark',off:'1.'}),S={pine:[],pine2:[],oak:[],ash:[]};
    for(const[x,y,z,d]of spots(15000,(y,d)=>y>3.6&&d>24)){if(slope(x,z,y)>.8)continue;const f=noise(x/70,z/70,4),g=noise(x/110,z/110,12);if(f<.46&&rnd()>.06)continue;const s=.75+rnd()*.6,e={m:M(x,y-.25,z,s,s*(.92+rnd()*.25),s,rnd()*6),d};S[g>.5?(rnd()>.45?'pine':'pine2'):(rnd()>.5?'oak':'ash')].push(e)}
    const lim=q.high?620:320;plant('pine',leaf(A.leaf_pine,'#8fa777','p'),bark,S.pine.slice(0,lim),75,[2.6,8.5,6]);plant('pine2',leaf(A.leaf_pine,'#7f9c70','p2'),bark,S.pine2.slice(0,lim),75,[3,11,7.5]);plant('oak',leaf(A.leaf_oak,'#a6b96a','o'),bark,S.oak.slice(0,lim),75,[4,7.5,3.6]);plant('ash',leaf(A.leaf_ash,'#9db35c','a'),bark,S.ash.slice(0,lim),75,[4,8,4]);
    const bs=[];for(const[x,y,z,d]of spots(9000,(y,d)=>y>3&&d>15&&d<130)){if(noise(x/40,z/40,31)<.5)continue;const s=.6+rnd()*.9;bs.push({m:M(x,y-.15,z,s,s,s,rnd()*6),d})}plant('bush',leaf(A.leaf_oak,'#8ea65c','b'),bark,bs.slice(0,q.high?700:300),45);
    rocks(t,X,spots,'boulder_01',A.boulder,A.boulderN,'#c9c2b4',(y,d)=>y>-2&&y<9&&d>13,260,[.35,1.5]);
    grass(t,X);
    const boat=merge([[new THREE.CylinderGeometry(1,.45,6,16,1),M(0,.6,0,1,1,.55,0,0,Math.PI/2),'#efeae0'],[box,M(.4,1.25,0,2.4,.6,.8),'#d8d2c6'],[box,M(.4,1.62,0,2,.12,.7),'#3a2a1e'],[new THREE.CylinderGeometry(.05,.07,8.6,8),M(.4,5,0),'#c9c4b8']]),sail=new THREE.PlaneGeometry(3.4,6.4,6,8);{const p=sail.attributes.position;for(let i=0;i<p.count;i++){const u=p.getX(i)/3.4+.5,v=p.getY(i)/6.4+.5;p.setXYZ(i,-3.1*u*(1-v),v*6.6+2,Math.sin(u*Math.PI)*(1-v)*.55)}sail.computeVertexNormals()}
    const Bt=spots(900,(y,d)=>y<-3&&d>50).slice(0,30).map(([x,,z])=>({m:M(x,.05,z,1.5,1.5,1.5,rnd()*6)}));inst(boat,L({vertexColors:true,roughness:.5}),Bt,{bake:0});inst(sail,L({color:'#f4efe4',roughness:.8,side:THREE.DoubleSide},{trans:'.5'}),Bt.map(e=>({m:e.m.clone().multiply(M(.4,0,0))})),{bake:0});
    let best=null;for(const s of spots(900,(y,d)=>d>60))if(!best||s[1]>best[1])best=s;if(best){const c=(a,b,h,y,k)=>[new THREE.CylinderGeometry(a,b,h,40),M(0,y,0),k];const g=merge([c(2.2,3.4,9,4.5,'#efece4'),c(1.8,2.2,6,12,'#b8281d'),c(1.5,1.8,6,18,'#efece4'),c(2.3,2.3,.4,21.2,'#24282e'),[new THREE.ConeGeometry(1.9,2,40),M(0,25,0),'#b8281d'],[new THREE.TorusGeometry(2.25,.05,8,40),M(0,22.3,0,1,1,1,0,Math.PI/2),'#24282e']]);inst(g,L({vertexColors:true,roughness:.6}),[{m:M(best[0],best[1]-1,best[2],1.6)}],{bake:[.6,.5,.45]});const l=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,2.4,24),glow('#ffdf9a',16));l.position.set(best[0],best[1]+35,best[2]);l.scale.setScalar(1.6);G.add(l)}
  }
  if(th==='canyon'){
    for(const[n,c,k,r]of[['namaqualand_boulder_02','#ffffff',240,[.5,2.6]],['namaqualand_boulder_03','#ffe3cf',240,[.4,2.2]],['namaqualand_boulder_05','#ffd9c4',220,[.4,2.4]]])rocks(t,X,spots,n,A[n],A[n+'N'],c,(y,d)=>y>.5&&d>13,k,r);
    const Q=[];for(const[x,y,z,d]of spots(4000,(y,d)=>y>1.5&&d>16)){if(slope(x,z,y)>.35)continue;const s=.75+rnd()*.7;Q.push({m:M(x,y-.15,z,s,s,s,rnd()*6),d})}const qm=lit(std({map:A.quiver_tree_02,roughness:.85,side:THREE.DoubleSide}),{k:'quiv',off:'1.5',uniforms:{tN:{value:A.quiver_tree_02N}},pars:'uniform sampler2D tN;',frag:[['#include <normal_fragment_maps>','normal=normalize(tbnOf(-vViewPosition,normal,vMapUv)*nrm(texture2D(tN,vMapUv).rgb,1.));']]});
    inst(P.quiver_tree_02,qm,Q.filter(e=>e.d<70).slice(0,160),{bake:0});inst(P.quiver_tree_02_lo,qm,Q.filter(e=>e.d>=70).slice(0,420),{bake:0});
    scrub(t,X);
    const pr=[];for(let k=0;k<=28;k++){const a=k/28*Math.PI;pr.push(new THREE.Vector2(Math.max(.02,Math.sin(a)*7*(1-.35*Math.max(0,k-15)/13)),-Math.cos(a)*8.4+8))}pr.reverse();
    [['#c92a20','#f2e2c4'],['#e08d10','#b92c1e'],['#1a5c9c','#f2e2c4'],['#1f8573','#f0c040']].forEach(cc=>{const g=new THREE.LatheGeometry(pr,48),c=[],p=g.attributes.position;for(let i=0;i<p.count;i++){const k=hex(cc[Math.floor((Math.atan2(p.getZ(i),p.getX(i))+Math.PI)/TAU*16+.001)%2]);c.push(k.r,k.g,k.b)}g.setAttribute('color',new FA(c,3));const l=[],bk=[],rp=[];for(let k=0;k<4;k++){const a=rnd()*TAU,r=120+rnd()*(rad+250),x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r,y=105+rnd()*110,s=1+rnd()*.7;l.push({m:M(x,y,z,s)});bk.push({m:M(x,y-3.4*s,z,1.5*s,1.2*s,1.5*s)});for(const[u,v]of[[1,1],[1,-1],[-1,1],[-1,-1]])rp.push({m:M(x+u*.85*s,y-1.3*s,z+v*.85*s,.04*s,3.4*s,.04*s)})}inst(g,L({vertexColors:true,roughness:.65,side:THREE.DoubleSide},{trans:'.4'}),l,{bake:0});inst(box,L({color:'#5a3820',roughness:.9}),bk,{bake:0});inst(box,dark,rp,{bake:0})});
  }
  if(th==='city')city(t,X,spots);
  if(th!=='city')ridges(t,X);
}
function rocks(t,{inst,std,A,rnd,H,q},spots,n,map,nm,tint,ok,num,[a,b]){const mt=lit(std({map,color:tint,roughness:.9}),{k:'rock',off:'1.2',uniforms:{tN:{value:nm}},pars:'uniform sampler2D tN;',frag:[['#include <normal_fragment_maps>','normal=normalize(tbnOf(-vViewPosition,normal,vMapUv)*nrm(texture2D(tN,vMapUv).rgb,1.1));'],['#include <roughnessmap_fragment>','float roughnessFactor=roughness*(.6+.45*texture2D(tN,vMapUv).b);']]});
  const P=A.props,hi=[],lo=[];P[n].computeBoundingBox();const bb=P[n].boundingBox,ht=bb.max.y-bb.min.y,un=2/Math.max(.1,ht);for(const[x,y,z,d]of spots(num*14,ok).slice(0,num*3)){const s=(a+(b-a)*rnd()**2.6)*un*(d>60?1.6:1);if(d<13+s*ht*.8)continue;(d<60?hi:lo).push({m:M(x,y-bb.min.y*s-ht*s*.28,z,s,s,s,rnd()*6,rnd()*.4-.2,rnd()*.4-.2)})}inst(P[n],mt,hi.slice(0,num),{bake:0});inst(P[n+'_lo'],mt,lo.slice(0,num*(q.high?2:1)),{bake:0})}
// grass tufts beside the track: real blades, bent by the wind
function grass(t,X){const{inst,std,rnd,H,q}=X;const g=new BufferGeometry(),p=[],n=[],c=[],ix=[];for(let b=0;b<11;b++){const a=rnd()*TAU,r=rnd()*.34,x=Math.cos(a)*r,z=Math.sin(a)*r,h=.28+rnd()*.42,w=.016+rnd()*.014,f=rnd()*TAU,l=.1+rnd()*.3,fx=Math.cos(f),fz=Math.sin(f),o=p.length/3;for(let k=0;k<4;k++){const v=k/3,ww=w*(1-v*v*.9),bx=x+fx*l*v*v,bz=z+fz*l*v*v,y=h*(v-.12*v*v);for(const s of k<3?[-1,1]:[0]){p.push(bx-fz*ww*s,y,bz+fx*ww*s);n.push(fx*.35,.9,fz*.35);c.push(v,rnd(),0)}}ix.push(o,o+1,o+2,o+1,o+3,o+2,o+2,o+3,o+4,o+3,o+5,o+4,o+4,o+5,o+6)}g.setAttribute('position',new FA(p,3));g.setAttribute('normal',new FA(n,3));g.setAttribute('aV',new FA(c,3));g.setIndex(ix);
  const mt=lit(std({color:'#ffffff',roughness:.7,side:THREE.DoubleSide}),{k:'grass',off:'.8',trans:'.3',vpars:'uniform float time;attribute vec3 aV;varying vec3 vG;',vert:'vG=aV;{vec4 q0=instanceMatrix*vec4(0.,0.,0.,1.);float ph=q0.x*.31+q0.z*.27;float w=sin(time*2.1+ph)+.6*sin(time*5.3+ph*2.7);transformed.x+=aV.x*aV.x*.07*w;transformed.z+=aV.x*aV.x*.05*cos(time*1.7+ph);}',pars:'varying vec3 vG;',frag:[['#include <color_fragment>','#include <color_fragment>\n{vec3 a=vec3(.035,.055,.012),b=mix(vec3(.17,.24,.05),vec3(.36,.31,.12),vG.y*.75);diffuseColor.rgb*=mix(a,b,vG.x);}']]});
  const L=[],lim=q.high?26000:7000;for(let k=0;k<lim*3&&L.length<lim;k++){const i=Math.floor(rnd()*(t.n-1)),s=rnd()>.5?1:-1,w=s*(t.hw[i]+1.5+rnd()**1.7*46),x=t.p[i*3]+t.L[i*3]*w,z=t.p[i*3+2]+t.L[i*3+2]*w,y=H(x,z);if(y<3.6||t.p[i*3+1]-y>26||noise(x/9,z/9,77)<.36)continue;if(Math.abs(H(x+1.5,z)-y)>1.5)continue;const e=.7+rnd()*.9;L.push({m:M(x,y-.04,z,e*1.3,e,e*1.3,rnd()*6)})}inst(g,mt,L,{bake:0,cast:false,tile:70,small:1})}
function scrub(t,X){const{inst,std,rnd,H,q}=X,g=new BufferGeometry(),p=[],n=[],c=[],ix=[];for(let b=0;b<34;b++){const a=rnd()*TAU,e=.25+rnd()*1.1,h=.35+rnd()*.35,w=.007+rnd()*.006,o=p.length/3,dx=Math.cos(a)*Math.cos(e),dz=Math.sin(a)*Math.cos(e),dy=Math.sin(e);for(let k=0;k<3;k++){const v=k/2,j=(rnd()-.5)*.05;for(const s of k<2?[-1,1]:[0]){p.push(dx*h*v-Math.sin(a)*w*s+j,dy*h*v,dz*h*v+Math.cos(a)*w*s+j);n.push(dx*.5,.8,dz*.5);c.push(v,rnd(),0)}}ix.push(o,o+1,o+2,o+1,o+3,o+2,o+2,o+3,o+4)}g.setAttribute('position',new FA(p,3));g.setAttribute('normal',new FA(n,3));g.setAttribute('aV',new FA(c,3));g.setIndex(ix);
  const mt=lit(std({roughness:.85,side:THREE.DoubleSide}),{k:'scrub',off:'.8',trans:'.2',vpars:'attribute vec3 aV;varying vec3 vG;',vert:'vG=aV;',pars:'varying vec3 vG;',frag:[['#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=mix(vec3(.10,.065,.035),mix(vec3(.30,.27,.13),vec3(.42,.31,.16),vG.y),vG.x);']]});
  const L=[],lim=q.high?9000:3000;for(let k=0;k<lim*3&&L.length<lim;k++){const i=Math.floor(rnd()*(t.n-1)),s=rnd()>.5?1:-1,w=s*(t.hw[i]+1.8+rnd()**1.5*60),x=t.p[i*3]+t.L[i*3]*w,z=t.p[i*3+2]+t.L[i*3+2]*w,y=H(x,z);if(y<.8||noise(x/11,z/11,77)<.42||Math.abs(H(x+1.5,z)-y)>1)continue;const e=.8+rnd()*1.5;L.push({m:M(x,y-.03,z,e,e*.9,e,rnd()*6)})}inst(g,mt,L,{bake:0,cast:false,tile:90,small:1})}
function ridges(t,{G,m,add,std,A,cx,cz,q}){const th=t.def.theme,can=th==='canyon',na=q.high?420:240,nr=26,p=[],ix=[],u=[];const r0=can?1500:1900,r1=can?3600:4600;for(let i=0;i<=na;i++)for(let j=0;j<=nr;j++){const a=i/na*TAU,f=j/nr,r=r0+(r1-r0)*f,x=Math.cos(a)*r,z=Math.sin(a)*r;let h=0,am=1,fr=can?1/900:1/800;for(let o=0;o<6;o++){const v=noise(x*fr+50,z*fr+50,t.def.seed+o);h+=am*(can?v:1-Math.abs(v*2-1));am*=.48;fr*=2.05}h/=1.9;const env=Math.sin(Math.min(1,f*1.6)*Math.PI/2)**1.5;if(can){const k=h*6.5,st=Math.floor(k),q0=k-st;h=(st+Math.min(1,Math.max(0,(q0-.55)/.35)))/6.5;h=Math.max(0,h-.32)*620}else h=Math.max(0,h-.38)*980;p.push(cx+x,h*env-30,cz+z);u.push(0,0)}
  for(let i=0;i<na;i++)for(let j=0;j<nr;j++){const a=i*(nr+1)+j,b=a+1,c=a+nr+1,d=c+1;ix.push(a,b,c,b,d,c)}const g=new BufferGeometry();g.setAttribute('position',new FA(p,3));g.setAttribute('uv',new FA(u,2));g.setIndex(ix);g.computeVertexNormals();
  const mt=lit(std({roughness:1,side:THREE.DoubleSide}),{k:'ridge'+th,uniforms:{g2:{value:A.g2},g0:{value:A.g0},tM:{value:A.macro}},pars:'uniform sampler2D g2,g0,tM;',frag:[['#include <map_fragment>',`{vec3 wn=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));wn*=sign(wn.y+.0001);vec3 b=pow(abs(wn),vec3(3.));b/=b.x+b.y+b.z;float S=${can?'140.':'210.'};vec3 c=texture2D(g2,vec2(vWP.z,vWP.y)/S).rgb*b.x+texture2D(g2,vec2(vWP.x,vWP.y)/S).rgb*(b.z+b.y);vec3 f=texture2D(g0,vWP.xz/97.).rgb;c=mix(c,f*${can?'1.5':'.7'},smoothstep(.62,.86,wn.y));diffuseColor.rgb=c*(.6+.7*texture2D(tM,vWP.xz/900.).r);}`]]});add(g,mt,{recv:false,bake:0})}
function city(t,X,spots){const{G,m,A,add,inst,std,L,lit,rnd,box,dark,steel,H,cx,cz,rad,glow,anim,q,bakeOf,conc}=X;
  const wm=lit(std({color:'#ffffff',roughness:.45,metalness:.25}),{k:'fac',off:'3.',uniforms:{fC:{value:A.facC},fE:{value:A.facE}},vpars:'varying vec3 vF;varying vec2 vS;',vert:`{vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vec3 an=abs(normal);vS=vec2(an.x>.5?position.z*sc.z:position.x*sc.x,(position.y+.5)*sc.y);float r=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*43758.5);vF=vec3(floor(r*3.99),an.y>.5?1.:0.,fract(r*57.));}`,pars:'varying vec3 vF;varying vec2 vS;uniform sampler2D fC,fE;vec3 gEm=vec3(0.);float gRf=.5;',
    frag:[['#include <map_fragment>',`{vec2 p=vS/vec2(15.,15.)+vF.z*7.;vec2 g=fract(p),o=vec2(mod(vF.x,2.),1.-floor(vF.x*.5))*.5,dx=dFdx(p)*.5,dy=dFdy(p)*.5;g=clamp(g,.002,.998);vec3 c=textureGrad(fC,o+g*.5,dx,dy).rgb,e=textureGrad(fE,o+g*.5,dx,dy).rgb;vec2 cell=floor(p);float k=fract(sin(dot(cell,vec2(41.3,289.1))+vF.z*91.)*4375.5);if(vF.y>.5){c=vec3(.05);e=vec3(0.);gRf=.9;}else gRf=mix(.12,.6,smoothstep(.05,.3,c.g));diffuseColor.rgb=c*.55;gEm=pow(e,vec3(1.2))*(.25+1.1*k)*1.5;}`],['#include <roughnessmap_fragment>','float roughnessFactor=gRf;'],['#include <emissivemap_fragment>','totalEmissiveRadiance+=gEm;']]});
  const Bd=[],top=[],col=[m.led,m.led2,'#ffb03a','#7a4cff'],tower=(x,z,h,w,d)=>{const r=Math.round(rnd()*4)*Math.PI/8;Bd.push({m:M(x,h/2-4,z,w,h+8,d,r)});if(rnd()>.4)Bd.push({m:M(x,h+h*.09,z,w*.66,h*.2,d*.66,r)});if(rnd()>.35){const c=hex(col[rnd()*4|0]).multiplyScalar(4);for(const s of[-1,1]){top.push({m:M(x,h,z,1,1,1,r).multiply(M(0,.3,s*d/2,w+.3,.35,.35)),c});top.push({m:M(x,h,z,1,1,1,r).multiply(M(s*w/2,.3,0,.35,.35,d+.3)),c})}}};
  for(const[x,y,z,d]of spots(620,(y,d)=>d>38&&y>-7)){const far=Math.min(1,(d-38)/260);if(Bd.length>420)break;tower(x,z,16+rnd()*30+far*rnd()*150,14+rnd()*15,14+rnd()*15)}for(let k=0;k<150;k++){const a=rnd()*TAU,r=rad+650+rnd()*700;tower(cx+Math.cos(a)*r,cz+Math.sin(a)*r,50+rnd()**2*330,28+rnd()*34,28+rnd()*34)}
  inst(box,wm,Bd,{bake:[.1,.1,.11],emit:[.07,.062,.05],tile:400});inst(box,new THREE.MeshBasicMaterial(),top,{cast:false,recv:false,bake:0,tile:400});
  // container stacks on the docks
  const ct=[],cc=['#8c2a1e','#1c4f7a','#2c6b4a','#a8721a','#6c7076','#7a2f55'].map(hex),cg=new THREE.BoxGeometry(1,1,1,24,1,8);{const p=cg.attributes.position,nm=cg.attributes.normal;for(let i=0;i<p.count;i++){if(Math.abs(nm.getZ(i))>.5)p.setZ(i,p.getZ(i)-Math.sign(p.getZ(i))*(Math.round((p.getX(i)+.5)*24)%2)*.018);if(Math.abs(nm.getX(i))>.5)p.setX(i,p.getX(i)-Math.sign(p.getX(i))*(Math.round((p.getZ(i)+.5)*8)%2)*.005)}cg.computeVertexNormals()}
  for(const[x,y,z,d]of spots(2600,(y,d)=>d>17&&d<60&&y>.4).slice(0,120)){const r=Math.round(rnd()*2)*Math.PI/2+.3,n=1+(rnd()*3.4|0);for(let k=0;k<n;k++)ct.push({m:M(x+(rnd()-.5)*.3,y+1.25+k*2.55,z,6.1,2.55,2.44,r),c:cc[rnd()*6|0]})}inst(cg,L({roughness:.55,metalness:.35}),ct,{bake:[.12,.09,.08]});
  let s0=null;for(const s of spots(900,(y,d)=>d>58&&d<120))if(!s0||s[3]<s0[3])s0=s;
  if(s0){const w=new THREE.Group();w.userData.dyn=true;const Rr=34,c=[m.led,m.led2].map(k=>glow(k,5)),sp=[];for(const z of[-2,2]){const r=new THREE.Mesh(new THREE.TorusGeometry(Rr,.16,8,120),c[z>0?0:1]);r.position.z=z;w.add(r);const r2=new THREE.Mesh(new THREE.TorusGeometry(Rr-1.6,.12,8,120),steel);r2.position.z=z;w.add(r2)}
    for(let k=0;k<18;k++)for(const z of[-2,2]){const e=new THREE.Mesh(box,k%3?steel:c[(k/3)%2|0]);e.scale.set(.1,Rr*2,.1);e.rotation.z=k*Math.PI/18;e.position.z=z;w.add(e)}for(let k=0;k<24;k++){const e=new THREE.Mesh(new THREE.CapsuleGeometry(1.1,1.2,6,16),L({color:'#c8d0d8',roughness:.25,metalness:.5,emissive:'#ffcf90',emissiveIntensity:.8}));e.position.set(Math.cos(k/24*TAU)*Rr,Math.sin(k/24*TAU)*Rr,0);w.add(e)}
    const y0=Math.max(0,s0[1]);w.position.set(s0[0],y0+Rr+7,s0[2]);w.rotation.y=.7;G.add(w);w.traverse(o=>o.userData.dyn=true);anim.push(t=>{w.rotation.z=t*.05});const legs=[];for(const sx of[-1,1])for(const sz of[-4,4])legs.push({m:M(s0[0],y0+Rr+7,s0[2],1,1,1,.7).multiply(M(sx*9,-(Rr+7)/2,sz,1.1,Rr+10,1.1,0,0,sx*.25))});inst(box,steel,legs,{bake:0})}
  const pl=[];for(const[x,y,z]of spots(500,(y,d)=>d>16&&d<90&&y<-2).slice(0,60))pl.push({m:M(x,.3,z,.35,1.2,.35),c:hex(rnd()>.5?'#ff4a2a':'#3aff90').multiplyScalar(6)});inst(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial(),pl,{cast:false,recv:false,bake:0})}

// ---------- grandstands ----------
function stands(t,{G,m,inst,std,L,box,rnd,H,struct,hw,q,concrete,steel,dark,conc,glow}){
  const st=[],cr=[],rf=[],leg=[],br=[],lt=[],cols=['#b8322a','#d8d4ca','#2458a8','#d99a1c','#161b26','#2b8560','#c46a28','#7d8691','#e6e2d8','#3a3f4a'].map(hex);
  // one spectator: shoulders, arms, head
  const cap=(r,l)=>new THREE.CapsuleGeometry(r,l,3,8),per=(()=>{const parts=[[cap(.17,.3),M(0,.32,0,1,1,1.25),0],[cap(.055,.36),M(-.04,.36,.27,1,1,1,0,.35,.25),0],[cap(.055,.36),M(-.04,.36,-.27,1,1,1,0,-.35,.25),0],[new THREE.SphereGeometry(.115,10,8),M(0,.76,0,1,1.15,1),1],[new THREE.SphereGeometry(.122,10,6,0,TAU,0,1.5),M(.015,.785,0,1,1.1,1),2]];const p=[],n=[],k=[];for(const[g0,mm,id]of parts){const g=g0.toNonIndexed().applyMatrix4(mm);p.push(...g.attributes.position.array);n.push(...g.attributes.normal.array);for(let i=0;i<g.attributes.position.count;i++)k.push(id)}const g=new BufferGeometry();g.setAttribute('position',new FA(p,3));g.setAttribute('normal',new FA(n,3));g.setAttribute('aK',new FA(k,1));return g})();
  const put=(i,s,len)=>{const o=i*3,base=frame(t,i,s*(hw(i)+4.6),0),px=t.p[o]+t.L[o]*s*(hw(i)+10),pz=t.p[o+2]+t.L[o+2]*s*(hw(i)+10);for(let j=0;j<t.n;j+=3)if(Math.abs(j-i)>len&&Math.hypot(t.p[j*3]-px,t.p[j*3+2]-pz)<len*.5+14)return;
    const g=Math.max(-8,H(px,pz)),drop=t.p[o+1]-g,mm=(x,y,z,a,b,c)=>base.clone().multiply(M(s*x,y,z,a,b,c));
    for(let r=0;r<10;r++){st.push({m:mm(r*1.15,.3+r*.58-.6,0,1.15,1.4,len)});for(let k=0;k<len*1.55;k++)if(rnd()>.17){const z=(k/1.55-len/2+.35)+(rnd()-.5)*.14,y=.4+r*.58+(rnd()>.88?.12:0),e=.92+rnd()*.16;cr.push({m:base.clone().multiply(M(s*(r*1.15+.1),y,z,e,e,e,(s>0?0:Math.PI)+(rnd()-.5)*.7)),c:cols[rnd()*10|0]})}}
    st.push({m:mm(11.9,2.6,0,.4,8.4,len)});rf.push({m:base.clone().multiply(M(s*6.2,10.2,0,1,1,1,0,0,s*.09)).multiply(M(0,0,0,14.4,.16,len+2))});for(let z=-len/2;z<=len/2+.1;z+=len/8){br.push({m:base.clone().multiply(M(s*6.2,9.85,z,1,1,1,0,0,s*.09)).multiply(M(0,0,0,14.2,.42,.12))})}
    lt.push({m:mm(1.4,9.45,0,.12,.05,len-2)});lt.push({m:mm(7,9.95,0,.12,.05,len-2)});for(let z=-len/2+1;z<=len/2;z+=(len-2)/4){leg.push({m:mm(11.6,5,z,.32,10.4,.32)});for(const x of[.8,10.9])st.push({m:mm(x,-drop/2-1,z,.8,drop+1,.8)})}};
  put(t.start+26,1,44);put(t.start+26,-1,44);put(t.finish-24,1,40);put(t.finish-24,-1,40);for(let i=1;i<t.n;i++){if(t.f[i]&LOOP&&!(t.f[i-1]&LOOP)){put(i-26,1,36);put(i-26,-1,36)}if(t.f[i]&VOID&&!(t.f[i-1]&VOID))put(i+95,rnd()>.5?1:-1,34)}
  inst(box,conc,st,{bake:[.4,.38,.36]});
  const pm=lit(std({roughness:.85}),{k:'crowd',off:'.9',vpars:'uniform float time;attribute float aK;varying float vK,vH;',vert:'vK=aK;{vec2 c=instanceMatrix[3].xz;float h=fract(sin(dot(c,vec2(12.9,78.2)))*43758.5);vH=h;float w=max(0.,sin(time*(3.+h*3.)+h*40.))*step(.55,h);transformed.y+=w*.1;if(aK<.5&&abs(position.z)>.2)transformed.y+=w*.22;}',pars:'varying float vK,vH;',frag:[['#include <color_fragment>','#include <color_fragment>\nif(vK>1.5)diffuseColor.rgb=vH>.6?diffuseColor.rgb*.8:mix(vec3(.02,.014,.01),vec3(.16,.09,.04),fract(vH*7.));else if(vK>.5)diffuseColor.rgb=mix(vec3(.5,.3,.2),vec3(.13,.065,.035),fract(vH*13.)*fract(vH*13.));']]});
  inst(per,pm,q.high?cr:cr.filter((_,i)=>i%2),{cast:false,bake:[.22,.18,.16],op:.8,small:1});inst(box,L({color:'#dfe3e6',roughness:.4,metalness:.4}),rf,{bake:[.6,.6,.6]});inst(box,steel,br,{bake:0});inst(box,steel,leg,{bake:0});
  const I=m.night?9:0;if(I)inst(box,glow('#ffe9cc',I),lt,{cast:false,recv:false,emit:[I*2.4,I*2.1,I*1.7]});
}
