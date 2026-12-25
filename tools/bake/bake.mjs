// Bakes the path-traced lighting for each track into a/bake_<track>.bin.
//   npm install && npm run bake            all tracks
//   npm run bake -- bay --quick            one track, rough quality
// The game builds the scene in a headless browser, trace.cpp lights it, and this script filters and packs the result.
import fs from 'node:fs';import http from 'node:http';import path from 'node:path';import os from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {TRACKS,buildTrack,VOID,TUNNEL,WALL_L,WALL_R} from '../../track.js';

const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../..'),args=process.argv.slice(2),quick=args.includes('--quick'),want=args.filter(a=>!a.startsWith('--'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bake-')),ROWS=68,TL=1024,HN=320,Q=quick?.12:1;
const spp=n=>Math.max(16,Math.round(n*Q)),clamp=(v,a,b)=>v<a?a:v>b?b:v;

// ---------- file format: u32 header length, JSON header, blocks ----------
function pack(parts){let o=0;const j={};for(const[k,d,m]of parts){j[k]={...m,o,b:d.byteLength};o+=d.byteLength+3&~3}let s=JSON.stringify(j);while((s.length+4)%4)s+=' ';const out=Buffer.alloc(4+s.length+o);out.writeUInt32LE(s.length);out.write(s,4);for(const[k,d]of parts)Buffer.from(d.buffer,d.byteOffset,d.byteLength).copy(out,4+s.length+j[k].o);return out}
function e5(r,g,b){const M=65408;r=clamp(r||0,0,M);g=clamp(g||0,0,M);b=clamp(b||0,0,M);const m=Math.max(r,g,b);if(m<1e-7)return 0;let e=Math.max(-16,Math.floor(Math.log2(m)))+1,s=2**(e-9);if(Math.round(m/s)>511){e++;s*=2}return(Math.round(r/s)|Math.round(g/s)<<9|Math.round(b/s)<<18|(e+15)<<27)>>>0}

// ---------- where light is measured ----------
function layout(t){const[cx,cz,rad]=t.center,size=(rad+520)*2,hg=new Int16Array((HN+1)**2);
  for(let j=0,k=0;j<=HN;j++)for(let i=0;i<=HN;i++)hg[k++]=Math.round(t.ground(cx+(i/HN-.5)*size,cz+(j/HN-.5)*size)*100);
  let y1=-1e9;for(let i=0;i<t.n;i++)y1=Math.max(y1,t.p[i*3+1]);const[x0,x1,z0,z1]=t.box,m=70;
  const vol={w:88,h:88,D:10,min:[x0-m,-2,z0-m],size:[x1-x0+2*m,y1+14,z1-z0+2*m]};
  return{cx,cz,size,hg,vol,car:{ds:4,n:Math.ceil((t.n-1)/4)+1,w:5}}}
const cell=(u,v)=>{const a=clamp(u*HN,0,HN-.001),b=clamp(v*HN,0,HN-.001),i=Math.floor(a),j=Math.floor(b);return[i,j,a-i,b-j]};
const height=(L,u,v)=>{const[i,j,a,b]=cell(u,v),h=(p,q)=>L.hg[(j+q)*(HN+1)+i+p]/100;return a+b<1?h(0,0)+(h(1,0)-h(0,0))*a+(h(0,1)-h(0,0))*b:h(1,1)+(h(0,1)-h(1,1))*(1-a)+(h(1,0)-h(1,1))*(1-b)};
const groundAt=(L,x,z)=>height(L,(x-L.cx)/L.size+.5,(z-L.cz)/L.size+.5);
// same cubic as sweep() in world.js
function at(t,x){const i=clamp(Math.floor(x),0,t.n-1),a=x-i,e=Math.min(t.n-1,i+1),l=t.sl[i],a2=a*a,a3=a2*a,h0=2*a3-3*a2+1,h1=(a3-2*a2+a)*l,h2=3*a2-2*a3,h3=(a3-a2)*l,p=[],L=[],U=[];for(let q=0;q<3;q++){p[q]=t.p[i*3+q]*h0+t.T[i*3+q]*h1+t.p[e*3+q]*h2+t.T[e*3+q]*h3;L[q]=t.L[i*3+q]*(1-a)+t.L[e*3+q]*a;U[q]=t.U[i*3+q]*(1-a)+t.U[e*3+q]*a}return{p,L,U,i,hw:t.hw[i]*(1-a)+t.hw[e]*a}}
function points(t,L){const S=[],P=[],W=t.n*2,lm=new Int32Array(W*ROWS).fill(-1),tl=new Int32Array(TL*TL).fill(-1);
  const surf=(f,w,h,nl,nu,n)=>{const p=[0,1,2].map(q=>f.p[q]+f.L[q]*w+f.U[q]*h),N=[0,1,2].map(q=>f.L[q]*nl+f.U[q]*nu),m=Math.hypot(...N);S.push(...p,...N.map(v=>v/m),n);return S.length/7-1};
  const wall=[[0,.03],[.0355,.333],[.043,.667],[.05,.985]];
  for(let c=0;c<W;c++){const x=Math.min(t.n-1,c/2),f=at(t,x),F=t.f[f.i],G=t.f[Math.min(t.n-1,f.i+1)];if((F|G)&VOID)continue;
    for(let r=0;r<36;r++)lm[r*W+c]=surf(f,(r/35*2-1)*f.hw*.998,0,0,1,spp(640));
    for(const[fl,s,row]of[[WALL_L,1,36],[WALL_R,-1,40]])if(F&fl)wall.forEach(([w,h],k)=>{lm[(row+k)*W+c]=surf(f,s*(f.hw+w-.01),h,-s,0,spp(512))});
    if((F|G)&TUNNEL){const h=f.hw+1.1,arch=b=>[Math.cos(b)*h,Math.sin(b)**.72*7.2-.3];for(let r=0;r<24;r++){const b=clamp(r/23*Math.PI,.02,Math.PI-.02),[w,y]=arch(b),[w0,y0]=arch(Math.max(.001,b-.05)),[w1,y1]=arch(Math.min(Math.PI-.001,b+.05));let nl=y0-y1,nu=w1-w0;if(nl*-w+nu*(2-y)<0){nl=-nl;nu=-nu}lm[(44+r)*W+c]=surf(f,w*.99,y*.99,nl,nu,spp(384))}}}
  for(let j=0;j<TL;j++)for(let i=0;i<TL;i++){const u=(i+.5)/TL,v=(j+.5)/TL,y=height(L,u,v);if(y<-1.2)continue;const x=L.cx+(u-.5)*L.size,z=L.cz+(v-.5)*L.size,e=1/HN,k=L.size/HN*2,dx=(height(L,u+e,v)-height(L,u-e,v))/k,dz=(height(L,u,v+e)-height(L,u,v-e))/k,m=1/Math.hypot(dx,1,dz);
    tl[j*TL+i]=S.length/7;S.push(x,Math.max(y,0)+.06,z,-dx*m,m,-dz*m,Math.hypot(x-L.cx,z-L.cz)<L.size/2-420?spp(128):spp(72))}
  const V=L.vol;for(let k=0;k<V.D;k++)for(let j=0;j<V.h;j++)for(let i=0;i<V.w;i++){const x=V.min[0]+(i+.5)/V.w*V.size[0],z=V.min[2]+(j+.5)/V.h*V.size[2],y=V.min[1]+(k+.5)/V.D*V.size[1];P.push(x,Math.max(y,groundAt(L,x,z)+.4,.3),z,spp(384))}
  for(let i=0;i<L.car.n;i++){const f=at(t,Math.min(t.n-1,i*L.car.ds));for(const w of[-1,0,1])for(const h of[.6,3])P.push(...[0,1,2].map(q=>f.p[q]+f.L[q]*w*L.car.w+f.U[q]*h),spp(1024))}
  return{S,P,lm,tl,W}}

// ---------- scene export, run inside the game page ----------
async function exportScene(i){const THREE=await import('three'),D=window.__dbg;D.opt.high=true;await D.loadTrack(i);const{W}=D.s,m=W.mood,R=D.R,P=[],I=[],M=[],keys=new Map(),V=new THREE.Vector3(),X=new THREE.Matrix4();
  const mat=(a,e,op,closed)=>{const v=[...(a||[0,0,0]),...(e||[0,0,0]),op,closed],k=v.join();if(!keys.has(k)){keys.set(k,M.length/8);M.push(...v)}return keys.get(k)};
  W.G.updateMatrixWorld(true);W.G.traverse(o=>{const b=o.isMesh&&o.userData.bake;if(!b||o.userData.dyn)return;let g=o.geometry;
    // people and ribbed containers become plain boxes
    if(g.attributes.aK||g.parameters?.widthSegments>1){g.computeBoundingBox();const s=g.boundingBox.getSize(new THREE.Vector3()),c=g.boundingBox.getCenter(new THREE.Vector3());g=new THREE.BoxGeometry(s.x,s.y,s.z).translate(c.x,c.y,c.z)}
    const p=g.attributes.position,ix=g.index,n=ix?ix.count:p.count,glow=o.material.blending===THREE.AdditiveBlending,id=mat(glow?[.075,.075,.078]:b.a,b.e,b.op,o.isInstancedMesh&&b.op===1?1:0),c=o.isInstancedMesh?o.count:1;
    for(let k=0;k<c;k++){if(o.isInstancedMesh){o.getMatrixAt(k,X);X.premultiply(o.matrixWorld)}else X.copy(o.matrixWorld);for(let q=0;q<n;q++){V.fromBufferAttribute(p,ix?ix.getX(q):q).applyMatrix4(X);P.push(V.x,V.y,V.z);if(q%3===2)I.push(id)}}});
  // the sky as an equirect picture, without the sun or the tight glow round it (both are traced as directional light)
  const sm=W.G.children.find(o=>o.renderOrder===-10).material,w=1024,h=512,rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.FloatType,depthBuffer:false});let fs=sm.fragmentShader.replace('varying vec3 d;','varying vec2 u;vec3 d;').replace('void main(){','void main(){float az=(u.x-.5)*6.2831853,pl=(1.-u.y)*3.14159265;d=vec3(sin(az)*sin(pl),cos(pl),cos(az)*sin(pl));');if(m.sky){const c=fs;fs=fs.replace('+pow(sd,900.)*4.','');if(c===fs)throw new Error('sky glow term not found')}
  const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{...sm.uniforms,disc:{value:0}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:fs,depthTest:false}));q.frustumCulled=false;const s=new THREE.Scene();s.add(q);R.setRenderTarget(rt);R.render(s,new THREE.Camera());const px=new Float32Array(w*h*4);R.readRenderTargetPixels(rt,0,0,w,h,px);R.setRenderTarget(null);
  const sky=new Float32Array(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++)sky[((h-1-y)*w+x)*3+k]=px[(y*w+x)*4+k];
  const sun=W.sunV.toArray(),E=m.sunCol.map(v=>v*m.sunI),glow=m.sky?m.sunCol.map(v=>v*4*2*Math.PI/901):[0,0,0],wa=new THREE.Color(m.water).toArray();
  await fetch('/__scene',{method:'POST',body:new Blob([new Int32Array([M.length/8,I.length,w,h]),new Float32Array([...sun,...E,...glow,...wa]),new Float32Array(M),new Float32Array(P),new Int32Array(I),sky])});return{tris:I.length,sky:sky.reduce((a,b)=>a+b,0)/sky.length}}

// ---------- filtering ----------
// Averages neighbours that differ by no more than their own noise. ok(a,b) keeps light from crossing edges.
function smooth(E,err,w,h,rad,step,ok){const o=E.slice(),e2=err.slice(),l=k=>.2126*E[k*3]+.7152*E[k*3+1]+.0722*E[k*3+2];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=y*w+x;if(err[a]<0)continue;const la=l(a);let s=0,r=0,g=0,b=0,v=0;
    for(let j=-rad[1];j<=rad[1];j++)for(let i=-rad[0];i<=rad[0];i++){const X=x+i*step,Y=y+j*step;if(X<0||Y<0||X>=w||Y>=h)continue;const c=Y*w+X;if(err[c]<0)continue;const g0=ok(a,c,x,y,X,Y);if(!g0)continue;const d=la-l(c),q=g0*Math.exp(-(i*i+j*j)*.25)*Math.exp(-d*d/(8*(err[a]**2+err[c]**2)+(la*.015)**2+1e-9));s+=q;r+=E[c*3]*q;g+=E[c*3+1]*q;b+=E[c*3+2]*q;v+=(err[c]*q)**2}
    o[a*3]=r/s;o[a*3+1]=g/s;o[a*3+2]=b/s;e2[a]=Math.sqrt(v)/s}E.set(o);err.set(e2)}
// Spreads measured texels into empty neighbours so filtering at the edges never picks up black.
function dilate(E,sun,err,w,h,n,block=()=>0){for(let p=0;p<n;p++){const add=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=y*w+x;if(err[a]>=0)continue;let s=0,r=0,g=0,b=0,q=0;for(const[i,j]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+i,Y=y+j,c=Y*w+X;if(X<0||Y<0||X>=w||Y>=h||err[c]<0||block(y)!==block(Y))continue;s++;r+=E[c*3];g+=E[c*3+1];b+=E[c*3+2];q+=sun[c]}if(s)add.push([a,r/s,g/s,b/s,q/s])}if(!add.length)break;for(const[a,r,g,b,q]of add){E[a*3]=r;E[a*3+1]=g;E[a*3+2]=b;sun[a]=q;err[a]=0}}}
const enc=E=>{const o=new Uint32Array(E.length/3);for(let i=0;i<o.length;i++)o[i]=e5(E[i*3],E[i*3+1],E[i*3+2]);return o},b8=s=>Uint8Array.from(s,v=>Math.round(clamp(v,0,1)*255));
function gather(map,out){const n=map.length,E=new Float32Array(n*3),sun=new Float32Array(n),err=new Float32Array(n).fill(-1);for(let i=0;i<n;i++){const k=map[i]*5;if(k<0)continue;E[i*3]=out[k];E[i*3+1]=out[k+1];E[i*3+2]=out[k+2];sun[i]=out[k+3];err[i]=out[k+4]}return[E,sun,err]}

function finish(t,L,pt,out){const ns=pt.S.length/7,B=out.subarray(ns*5),blk=y=>y<36?0:y<40?1:y<44?2:3;
  const[le,ls,lx]=gather(pt.lm,out);const same=(a,c,x,y,X,Y)=>blk(y)===blk(Y)?1:0;smooth(le,lx,pt.W,ROWS,[3,1],1,same);smooth(le,lx,pt.W,ROWS,[2,1],2,same);dilate(le,ls,lx,pt.W,ROWS,6,blk);
  const[te,ts,tx]=gather(pt.tl,out),S=pt.S,id=pt.tl;const near=(a,c)=>{const p=id[a]*7,q=id[c]*7,n=S[p+3]*S[q+3]+S[p+4]*S[q+4]+S[p+5]*S[q+5];return n>0?n**12:0};smooth(te,tx,TL,TL,[2,2],1,near);smooth(te,tx,TL,TL,[2,2],2,near);dilate(te,ts,tx,TL,TL,8);
  // probes stuck inside solid things take the average of their free neighbours
  const V=L.vol,nv=V.w*V.h*V.D,bad=new Uint8Array(nv);for(let i=0;i<nv;i++)bad[i]=B[i*20+19]>.2?1:0;for(let p=0;p<8;p++){const fix=[];for(let k=0;k<V.D;k++)for(let j=0;j<V.h;j++)for(let i=0;i<V.w;i++){const a=(k*V.h+j)*V.w+i;if(!bad[a])continue;const s=new Float64Array(19);let c=0;for(const[x,y,z]of[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){const X=i+x,Y=j+y,Z=k+z;if(X<0||Y<0||Z<0||X>=V.w||Y>=V.h||Z>=V.D)continue;const b=(Z*V.h+Y)*V.w+X;if(bad[b])continue;c++;for(let q=0;q<19;q++)s[q]+=B[b*20+q]}if(c)fix.push([a,s,c])}if(!fix.length)break;for(const[a,s,c]of fix){for(let q=0;q<19;q++)B[a*20+q]=s[q]/c;bad[a]=0}}
  const vo=new Uint32Array(nv*7);for(let i=0;i<nv;i++){const b=i*20;for(let k=0;k<6;k++)vo[k*nv+i]=e5(B[b+k*3],B[b+k*3+1],B[b+k*3+2]);vo[6*nv+i]=e5(B[b+18],B[b+18],B[b+18])}
  const nc=L.car.n*6,co=new Uint32Array(nc*7);for(let i=0;i<nc;i++){const b=(nv+i)*20;for(let k=0;k<6;k++)co[i*7+k]=e5(B[b+k*3],B[b+k*3+1],B[b+k*3+2]);co[i*7+6]=e5(B[b+18],B[b+18],B[b+18])}
  return pack([['lm',enc(le),{w:pt.W,h:ROWS}],['sv',b8(ls),{w:pt.W,h:ROWS}],['tl',enc(te),{w:TL,h:TL}],['ts',b8(ts),{w:TL,h:TL}],['vol',vo,{w:V.w,h:V.h,d:V.D*7,min:V.min,size:V.size}],['hg',L.hg,{n:HN}],['car',co,L.car]])}
// Just enough of a bake for the game to build the scene on the final terrain.
const stage=L=>pack([['lm',new Uint32Array(4),{w:2,h:2}],['sv',new Uint8Array(4),{w:2,h:2}],['tl',new Uint32Array(4),{w:2,h:2}],['ts',new Uint8Array(4),{w:2,h:2}],['vol',new Uint32Array(56),{w:2,h:2,d:14,min:L.vol.min,size:L.vol.size}],['hg',L.hg,{n:HN}],['car',new Uint32Array(L.car.n*42),L.car]]);

// ---------- main ----------
const exe=path.join(tmp,'trace');execFileSync(process.env.CXX||'c++',['-O3','-march=native','-ffast-math','-std=c++17','-pthread',path.join(here,'trace.cpp'),'-o',exe],{stdio:'inherit'});
const jobs=TRACKS.map((d,i)=>({d,i})).filter(({d})=>!want.length||want.includes(d.id)).map(j=>{const t=buildTrack(j.d);return{...j,t,L:layout(t)}});if(!jobs.length)throw new Error('no such track: '+want);
const types={'.js':'text/javascript','.html':'text/html','.jpg':'image/jpeg','.webp':'image/webp'},three=path.join(here,'node_modules/three');let sceneFile;
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);if(u==='/__scene'){const s=fs.createWriteStream(sceneFile);q.pipe(s);s.on('finish',()=>r.end());return}const b=u.match(/^\/a\/bake_(\w+)\.bin$/);if(b){const j=jobs.find(j=>j.d.id===b[1]);if(!j){r.writeHead(404);return r.end()}return r.end(stage(j.L))}
  const f=path.join(root,u==='/'?'index.html':u);if(!f.startsWith(root+path.sep)){r.writeHead(403);return r.end()}fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{'content-type':types[path.extname(f)]||'application/octet-stream'});r.end(d)})});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const br=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}),pg=await br.newPage({viewport:{width:320,height:180}});pg.on('pageerror',e=>console.error('page:',e.message));
await pg.route('https://cdn.jsdelivr.net/npm/three@*/**',r=>r.fulfill({path:path.join(three,new URL(r.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//,'')),contentType:'text/javascript'}));await pg.route('https://fonts.googleapis.com/**',r=>r.abort());
await pg.goto(`http://127.0.0.1:${srv.address().port}/`);await pg.waitForFunction(()=>window.__up,null,{timeout:300000});await pg.evaluate(()=>window.__dbg.stop());
for(const j of jobs){j.scene=sceneFile=path.join(tmp,j.d.id+'.scene');const r=await pg.evaluate(exportScene,j.i);console.log(`${j.d.name}: ${r.tris} triangles, mean sky ${r.sky.toFixed(3)}`)}
await br.close();srv.close();
for(const j of jobs){const t0=Date.now(),pt=points(j.t,j.L),pf=path.join(tmp,'points'),of=path.join(tmp,'out');fs.writeFileSync(pf,Buffer.concat([new Int32Array([pt.S.length/7,pt.P.length/4]),Float32Array.from(pt.S),Float32Array.from(pt.P)].map(a=>Buffer.from(a.buffer))));
  if(spawnSync(exe,[j.scene,pf,of],{stdio:'inherit'}).status!==0)throw new Error('trace failed');const b=fs.readFileSync(of),bin=finish(j.t,j.L,pt,new Float32Array(b.buffer,b.byteOffset,b.length/4)),name=`bake_${j.d.id}.bin`;
  const to=process.env.OUT||path.join(root,'a');fs.mkdirSync(to,{recursive:true});fs.writeFileSync(path.join(to,name),bin);console.log(`${name}: ${(bin.length/1e6).toFixed(1)} MB in ${((Date.now()-t0)/1000).toFixed(0)} s`)}
fs.rmSync(tmp,{recursive:true});
