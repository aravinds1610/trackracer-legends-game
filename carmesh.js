// Modern open-wheel car, built in code. Origin is on the ground under the centre, nose toward +Z, +X is left.
// Everything static is merged into two draws (painted panels, and a "parts" material whose finish is stored per vertex).
import * as THREE from 'three';
import {lit} from './gfx.js';
const V=(x,y,z)=>new THREE.Vector3(x,y,z),TAU=Math.PI*2,PI=Math.PI,clamp=(v,a,b)=>v<a?a:v>b?b:v,mix=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
export const PAINTS=[['Signal','#e01f26','#f7f5f0'],['Papaya','#ff7a00','#12233f'],['Petrol','#00a19b','#0d1216'],['Royal','#1a3fd0','#ffd21f'],['Ivory','#f3efe6','#c81e3a']];
const pw=(c,e)=>Math.sign(c)*Math.abs(c)**e;
// Catmull-Rom through rows of numbers
const cr=(R,t)=>{const n=R.length-1,i=clamp(Math.floor(t),0,n-1),f=t-i,a=R[Math.max(0,i-1)],b=R[i],c=R[i+1],d=R[Math.min(n,i+2)];return b.map((_,k)=>.5*(2*b[k]+(c[k]-a[k])*f+(2*a[k]-5*b[k]+4*c[k]-d[k])*f*f+(3*b[k]-a[k]-3*c[k]+d[k])*f*f*f))};

// ---------- mesh helpers: each returns {p,n,i,u?} in car space ----------
function grid(fn,nu,nv,{wrap=false,flip=false,weld=false}={}){const p=[],ix=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const q=fn(i/nu,j/nv);p.push(q[0],q[1],q[2])}
  const w=nu+1;for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*w+i,b=a+1,c=a+w,d=c+1;flip?ix.push(a,c,b,b,c,d):ix.push(a,b,c,b,d,c)}
  const m=norm({p,i:ix});if(wrap||weld)for(let j=0;j<=nv;j++){const a=(j*w)*3,b=(j*w+nu)*3;if(weld&&!wrap&&Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2])>1e-4)continue;for(let k=0;k<3;k++){const s=m.n[a+k]+m.n[b+k];m.n[a+k]=m.n[b+k]=s}}return m}
function norm(m){const{p,i}=m,n=new Array(p.length).fill(0);for(let k=0;k<i.length;k+=3){const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3,x1=p[b]-p[a],y1=p[b+1]-p[a+1],z1=p[b+2]-p[a+2],x2=p[c]-p[a],y2=p[c+1]-p[a+1],z2=p[c+2]-p[a+2],x=y1*z2-z1*y2,y=z1*x2-x1*z2,z=x1*y2-y1*x2;for(const v of[a,b,c]){n[v]+=x;n[v+1]+=y;n[v+2]+=z}}m.n=n;return m}
const join=(...a)=>{const o={p:[],n:[],i:[],u:[]};let u=false;for(const m of a)if(m.u)u=true;for(const m of a){const b=o.p.length/3;for(const v of m.p)o.p.push(v);for(const v of m.n)o.n.push(v);for(const v of m.i)o.i.push(v+b);if(u)for(let k=0;k<m.p.length/3*2;k++)o.u.push(m.u?m.u[k]:-1)}if(!u)delete o.u;return o};
const xf=(m,M)=>{const p=[],n=[],v=V(),N=new THREE.Matrix3().getNormalMatrix(M),fl=M.determinant()<0;for(let k=0;k<m.p.length;k+=3){v.set(m.p[k],m.p[k+1],m.p[k+2]).applyMatrix4(M);p.push(v.x,v.y,v.z);v.set(m.n[k],m.n[k+1],m.n[k+2]).applyMatrix3(N).normalize();n.push(v.x,v.y,v.z)}const i=m.i.slice();if(fl)for(let k=0;k<i.length;k+=3){const t=i[k+1];i[k+1]=i[k+2];i[k+2]=t}return{...m,p,n,i}};
const T=(x,y,z,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),V(sx,sy,sz));
const mirX=m=>xf(m,new THREE.Matrix4().makeScale(-1,1,1)),both=m=>join(m,mirX(m));
const from=g=>{const a=g.index?g:g,q=a.attributes;return{p:[...q.position.array],n:[...q.normal.array],i:a.index?[...a.index.array]:Array.from({length:q.position.count},(_,k)=>k)}};
const fan=(pts,out)=>{const c=[0,0,0];for(const q of pts)for(let k=0;k<3;k++)c[k]+=q[k]/pts.length;const p=[...c];for(const q of pts)p.push(...q);const i=[];for(let k=0;k<pts.length;k++)i.push(0,1+k,1+(k+1)%pts.length);const m=norm({p,i});const d=m.n[0]*out[0]+m.n[1]*out[1]+m.n[2]*out[2];if(d<0){for(let k=0;k<i.length;k+=3){const t=i[k+1];i[k+1]=i[k+2];i[k+2]=t}norm(m)}for(let k=0;k<p.length;k+=3){m.n[k]=out[0];m.n[k+1]=out[1];m.n[k+2]=out[2]}return m};
// superellipsoid: rounded boxes, pods, padding
const pod=(sx,sy,sz,e=4,seg=20)=>grid((u,v)=>{const a=u*TAU,b=(v-.5)*PI,c=Math.cos(b);return[sx*pw(c,2/e)*pw(Math.cos(a),2/e),sy*pw(Math.sin(b),2/e),sz*pw(c,2/e)*pw(Math.sin(a),2/e)]},seg,Math.max(8,seg*.6|0),{wrap:true,flip:true});
// thin curved panel with real thickness; S(u,v) gives the middle surface
function shell(S,nu,nv,th){const e=1e-3,P=(u,v)=>V(...S(clamp(u,0,1),clamp(v,0,1))),N=(u,v)=>{const a=P(u+e,v).sub(P(u-e,v)),b=P(u,v+e).sub(P(u,v-e));return a.cross(b).normalize()};const t=typeof th==='function'?th:()=>th;
  const off=s=>(u,v)=>{const q=P(u,v).addScaledVector(N(u,v),s*t(u,v)/2);return[q.x,q.y,q.z]},A=off(1),B=off(-1),out=[grid(A,nu,nv),grid(B,nu,nv,{flip:true})];
  const edge=(f,n)=>{const g=grid((a,b)=>{const[u,v]=f(a),x=A(u,v),y=B(u,v);return[mix(x[0],y[0],b),mix(x[1],y[1],b),mix(x[2],y[2],b)]},n,1);return g};
  out.push(edge(a=>[a,1],nu),edge(a=>[1,1-a],nv),edge(a=>[1-a,0],nu),edge(a=>[0,a],nv));return join(...out)}
// body loft. row: [z, cx, cy, halfWidth, up, down, topSquareness, bottomSquareness, undercut]
function body(rows,{seg=44,sub=9,capF=true,capB=true,sc=1}={}){const at=(u,v)=>{const q=cr(rows,v*(rows.length-1)),[z,x,y,w,hu,hd,nt,nb,uc]=q,a=u*TAU,c=Math.cos(a),s=Math.sin(a),n=s>=0?nt:nb,h=s>=0?hu:hd,yy=pw(s,2/n),k=s<0?1-(uc||0)*Math.abs(yy)**1.4:1;return[x+Math.max(.002,w*sc)*pw(c,2/n)*k,y+Math.max(.002,h*sc)*yy,z]};
  const back=rows[0][0]>rows[rows.length-1][0],nv=(rows.length-1)*sub,m=grid(at,seg,nv,{wrap:true,flip:back}),o=[m],ring=v=>Array.from({length:seg},(_,k)=>at(k/seg,v));if(capF)o.push(fan(ring(0),[0,0,back?1:-1]));if(capB)o.push(fan(ring(1),[0,0,back?-1:1]));const r=join(...o);r.at=at;return r}
// strut with an airfoil-like section, chord along z
function arm(a,b,ch,th,n=10){a=V(...a);b=V(...b);const d=b.clone().sub(a),l=d.length();d.normalize();const c=V(0,0,1).addScaledVector(d,-d.z).normalize(),t=d.clone().cross(c);return grid((u,v)=>{const A=u*TAU,x=Math.cos(A),k=ch*x*(x>0?.42:.62),q=a.clone().addScaledVector(d,v*l).addScaledVector(c,k).addScaledVector(t,th*.5*Math.sin(A)*(1-.25*(x<0?-x:0)));return[q.x,q.y,q.z]},n,1,{wrap:true,flip:true})}
function tube(pts,r,{seg=10,n=40,flat=1,closed=false}={}){const c=new THREE.CatmullRomCurve3(pts.map(p=>V(...p)),closed),F=c.computeFrenetFrames(n,closed);return grid((u,v)=>{const k=Math.round(v*n),p=c.getPointAt(v),a=u*TAU,R=typeof r==='function'?r(v):r,nn=V(0,1,0).addScaledVector(F.tangents[k],-F.tangents[k].y).normalize(),bb=F.tangents[k].clone().cross(nn);p.addScaledVector(bb,R*Math.cos(a)).addScaledVector(nn,R*flat*Math.sin(a));return[p.x,p.y,p.z]},seg,n,{wrap:true})}
// lifting surface. f(u) for u in -1..1 gives {x,y,z,c,t,cam,a}: leading edge, chord, thickness, camber, nose-up angle
function wing(f,nx=40,nc=12,u0=-1,u1=1){const pt=(u,s)=>{const q=f(u),top=s<.5,t=top?1-s*2:s*2-1,x=t*t*(3-2*t),th=q.t*(2.9*Math.sqrt(x)*(1-x)+.06*(1-x)+.04),cm=-4*q.cam*x*(1-x),h=cm+(top?th:-th)*.5,X=-x*q.c,ca=Math.cos(q.a),sa=Math.sin(q.a);return[q.x,q.y+h*ca-X*sa,q.z+X*ca+h*sa]};
  const m=grid((s,v)=>pt(mix(u0,u1,v),s),nc*2,nx,{wrap:true}),o=[m];for(const[v,d]of[[u0,-1],[u1,1]])o.push(fan(Array.from({length:nc*2},(_,k)=>pt(v,k/(nc*2))),[d,0,0]));const r=join(...o);r.pt=pt;return r}

// ---------- decals: one mask atlas. red: lettering in the contrast colour, green: panel gaps, blue: slots ----------
let atlas,tyreT;
const FF='"Barlow Condensed","Arial Narrow",Impact,sans-serif',Z0=-2.6,ZL=5.6; // side view covers z -2.6..3.0
function decals(){if(atlas)return atlas;const W=2048,c=document.createElement('canvas');c.width=c.height=W;const g=c.getContext('2d'),S=W/ZL;g.fillStyle='#000';g.fillRect(0,0,W,W);g.globalCompositeOperation='lighter';
  // rows: 0-420 left side, 420-840 right side, 840-1572 top, 1572-2048 free strips
  const side=(oy,dir)=>{const X=z=>dir>0?(3-z)*S:(z-Z0)*S,Y=y=>oy+415-y*S;
    const word=(s,z,y,h,col='#f00',sk=0,sp=0)=>{g.save();g.translate(X(z),Y(y));g.transform(1,0,sk,1,0,0);g.font=`italic 800 ${h*S*1.38}px ${FF}`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;if('letterSpacing' in g)g.letterSpacing=sp+'px';g.fillText(s,0,0);g.restore()};
    word('LEGENDS',-.09,.42,.14);word('NO LIFT',-1.02,.36,.075);word('7',-1.6,.705,.17);word('FULL SEND',1.72,.36,.075);word('FULL SEND',-2.165,.665,.066);
    g.strokeStyle='#0f0';g.lineWidth=2.2;const ln=(...p)=>{g.beginPath();p.forEach(([z,y],i)=>i?g.lineTo(X(z),Y(y)):g.moveTo(X(z),Y(y)));g.stroke()};
    ln([2.28,.05],[2.28,.5]);ln([1.12,.2],[1.12,.75]);ln([1.5,.42],[1.12,.44]);ln([-.02,.3],[-.02,1]);ln([-.02,.64],[-.6,.62],[-1.3,.5]);ln([-1.42,.2],[-1.42,.7]);ln([.44,.2],[.44,.62]);ln([-.74,.2],[-.74,.6]);
    g.fillStyle='#0f0';for(const[z,y]of[[2.24,.42],[2.24,.26],[1.16,.55],[1.16,.35],[.4,.55],[.4,.3],[-.7,.5],[-.7,.3],[-1.38,.42],[-.08,.6],[-.55,.58]]){g.beginPath();g.arc(X(z),Y(y),3.2,0,7);g.fill()}};
  side(0,1);side(420,-1);
  const X=x=>1206+x*S,Yz=z=>(3-z)*S; // top view: across = canvas y, along = canvas x
  const top=(s,z,x,h,rot,col='#f00')=>{g.save();g.translate(Yz(z),X(x));g.rotate(rot);g.font=`italic 800 ${h*S*1.38}px ${FF}`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;g.fillText(s,0,0);g.restore()};
  top('7',2.02,0,.2,-PI/2);
  g.strokeStyle='#0f0';g.lineWidth=2.2;const lt=(...p)=>{g.beginPath();p.forEach(([z,x],i)=>i?g.lineTo(Yz(z),X(x)):g.moveTo(Yz(z),X(x)));g.stroke()};
  lt([2.28,-.3],[2.28,.3]);lt([1.12,-.4],[1.12,.4]);for(const s of[1,-1]){lt([1.5,s*.12],[1.12,s*.14]);lt([1.5,s*.12],[1.5,s*.3]);lt([.44,s*.24],[.44,s*.8]);lt([-.74,s*.12],[-.74,s*.8]);lt([-1.42,s*.05],[-1.42,s*.5]);lt([.05,s*.24],[-.6,s*.2],[-1.42,s*.1])}
  // strips with their own coordinates
  const strip=(s,y,h,x=0,w=1024,sz=.86)=>{g.font=`italic 800 ${h*sz}px ${FF}`;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#f00';g.fillText(s,x+w/2,y+h/2+h*.05,w-30)};
  strip('LEGENDS',1580,150,0,1024,1);strip('FULL SEND',1740,120,0,1024,.95);strip('NO LIFT',1580,150,1030,560,.95);strip('7',1580,300,1640,300,1.05);strip('FLAT OUT',1740,120,1030,560,.95);
  atlas=new THREE.CanvasTexture(c);atlas.flipY=false;atlas.anisotropy=12;atlas.generateMipmaps=true;atlas.minFilter=THREE.LinearMipmapLinearFilter;return atlas}
const ST={legends:[0,1580,1024,150],send:[0,1740,1024,120],lift:[1030,1580,560,150],seven:[1640,1580,300,300],flat:[1030,1740,560,120]};
function tyre(){if(tyreT)return tyreT;const W=1024,c=document.createElement('canvas');c.width=c.height=W;const g=c.getContext('2d'),R=W/2;g.fillStyle='#000';g.fillRect(0,0,W,W); // red: band colour, green: grey lettering, blue: wear
  g.translate(R,R);const ring=(r,w,col,a0=0,a1=TAU)=>{g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.arc(0,0,r*R,a0,a1);g.stroke()};
  const arc=(s,r,h,col,mid)=>{g.fillStyle=col;g.font=`italic 800 ${h*R}px ${FF}`;g.textAlign='center';g.textBaseline='middle';const w=[...s].map(x=>g.measureText(x).width*1.06),L=w.reduce((a,b)=>a+b,0);let a=mid-L/2/(r*R);[...s].forEach((x,i)=>{a+=w[i]/2/(r*R);g.save();g.rotate(a);g.translate(0,-r*R);g.fillText(x,0,0);g.restore();a+=w[i]/2/(r*R)})};
  for(const k of[0,1]){const o=k*PI;ring(.845,.04*R,'#f00',o-PI/2+.62,o+PI/2-.62);arc('LEGENDS',.845,.115,'#f00',o)}
  for(const k of[0,1]){arc('7-305/720-18  RACING ONLY',.735,.036,'#0f0',k*PI+PI/2)}ring(.945,2,'#0f0');ring(.7,2,'#0f0');
  tyreT=new THREE.CanvasTexture(c);tyreT.anisotropy=8;return tyreT}

// ---------- geometry (built once, shared by every car) ----------
const FIN={carbon:['#17191d',.36,.0,1,.75],carbonM:['#121317',.5,0,1,.15],black:['#08090a',.8,0,0,0],foam:['#101114',.92,0,0,0],metal:['#8c9096',.3,1,0,0],dark:['#2a2d32',.42,.85,0,0],halo:['#1b1d21',.38,.6,0,.5],titan:['#7f766b',.34,1,0,0],suit:['#15181f',.85,0,0,0],suitL:['#c9c7c2',.85,0,0,0],glove:['#1c1d20',.8,0,0,0],gold:['#c08a2a',.3,1,0,0],mirror:['#c9d2da',.04,1,0,0],lens:['#0a1016',.06,.2,0,1],yellow:['#d9a40a',.45,0,0,.4],hub:['#33363b',.4,.9,0,0]};
let GEO=null;
function build(){if(GEO)return GEO;const paint=[],parts=[],P=(m,r=0)=>{paint.push([m,r]);return m},Q=(m,f)=>{parts.push([m,f]);return m};
  // --- chassis: a loft whose top is open around the driver
  const rows=[[2.842,0,.224,.012,.006,.006,2.1,2.1,0],[2.828,0,.225,.05,.023,.024,2.2,2.2,0],[2.78,0,.229,.086,.037,.038,2.4,2.4,0],[2.6,0,.245,.118,.052,.055,2.7,2.6,0],[2.3,0,.29,.142,.07,.085,3,2.8,0],[2.0,0,.345,.162,.085,.115,3.2,2.9,0],[1.7,0,.405,.186,.1,.15,3.4,3,.05],[1.4,0,.445,.21,.12,.19,3.6,3,.1],[1.12,0,.465,.238,.15,.22,3.6,3,.14],[.9,0,.47,.268,.172,.24,3.6,3,.18],[.6,0,.47,.3,.19,.26,3.5,3,.2],[.3,0,.47,.318,.205,.27,3.4,3,.2],[.0,0,.47,.318,.225,.28,3.2,3,.2],[-.3,0,.47,.29,.2,.28,3,3,.2],[-.8,0,.44,.24,.17,.26,2.8,3,.2],[-1.4,0,.38,.17,.12,.18,2.6,2.8,.1]];
  const RIM=z=>{const f=ss(.98,.8,z)*(1-ss(.17,.05,z));return z>.97||z<.05?0:Math.max(0,.215*Math.sqrt(clamp(f,0,1)))};
  const tubAt=(z,a)=>{let lo=0,hi=rows.length-1;for(let k=0;k<24;k++){const m=(lo+hi)/2;cr(rows,m)[0]>z?lo=m:hi=m}const q=cr(rows,lo),c=Math.cos(a),s=Math.sin(a),n=s>=0?q[6]:q[7],yy=pw(s,2/n),k=s<0?1-q[8]*Math.abs(yy)**1.4:1;return[q[3]*pw(c,2/n)*k,q[2]+(s>=0?q[4]:q[5])*yy,z]};
  const a0=z=>{const r=RIM(z);if(r<=0)return PI/2;let lo=.02,hi=PI/2;for(let k=0;k<22;k++){const m=(lo+hi)/2;tubAt(z,m)[0]>r?lo=m:hi=m}return hi};
  const zs=[];for(const z of[2.842,2.84,2.836,2.83,2.82,2.805,2.785,2.76,2.72])zs.push(z);for(let k=1;k<=26;k++)zs.push(2.72-1.72*k/26);for(let k=1;k<=44;k++)zs.push(1.0-.98*k/44);for(let k=1;k<=14;k++)zs.push(.02-1.42*k/14);
  P(grid((u,v)=>{const z=zs[Math.round(v*(zs.length-1))],s=a0(z),a=s-(TAU-2*(PI/2-s))*u;return tubAt(z,a)},40,zs.length-1,{weld:true}));P(fan(Array.from({length:30},(_,k)=>tubAt(2.842,k/30*TAU)),[0,0,1]));
  // cockpit lining, padded rim, headrest
  const cz=[];for(let k=0;k<=30;k++)cz.push(.965-.905*k/30);const rimP=(z,s)=>{const q=tubAt(z,a0(z));return[s*q[0],q[1],z]};
  Q(grid((u,v)=>{const z=cz[Math.round(v*30)],q=tubAt(z,a0(z)),a=PI*u;return[q[0]*Math.cos(a)*(1+.06*Math.sin(a)),q[1]-.3*Math.sin(a)**.8,z]},20,30,{flip:false}),'foam');
  const rp=[];for(let k=0;k<=14;k++)rp.push(rimP(.955-.87*k/14,1));for(let k=13;k>=0;k--)rp.push(rimP(.955-.87*k/14,-1));Q(tube(rp.map(q=>[q[0],q[1]+.004,q[2]]),.0125,{n:64,seg:6,closed:true}),'carbon');
  Q(tube([[.185,.665,.5],[.2,.695,.32],[.19,.72,.16],[.12,.745,.07],[0,.752,.05],[-.12,.745,.07],[-.19,.72,.16],[-.2,.695,.32],[-.185,.665,.5]],v=>.038+.03*Math.sin(v*PI),{n:50,seg:12,flat:1.05}),'foam');
  // --- engine cover with an open intake, sharp spine, shrink-wrapped tail
  const ec=[[.045,0,.862,.098,.098,.085,2.5,2.3,0],[.0,0,.858,.112,.11,.1,2.5,2.3,0],[-.14,0,.835,.138,.128,.16,2.5,2.4,0],[-.4,0,.765,.172,.165,.2,2.3,2.4,0],[-.75,0,.67,.182,.178,.22,2.1,2.4,0],[-1.1,0,.575,.158,.165,.2,2,2.4,0],[-1.45,0,.49,.118,.135,.17,2,2.3,0],[-1.8,0,.425,.08,.098,.12,2,2.2,0],[-2.02,0,.395,.058,.07,.085,2,2.2,0]];
  const EC=P(body(ec,{capF:false,capB:false,seg:40,sub:6}));const ring=(k,z)=>u=>{const q=EC.at(u,0);return[q[0]*k,(q[1]-.866)*k+.866,z]};
  P(grid((u,v)=>{const k=1-.13*v,z=.045+.016*Math.sin(v*PI);const q=ring(k,z)(u);return q},48,5,{wrap:true,flip:false}));Q(grid((u,v)=>ring(.87-.12*v,.045-.3*v)(u),40,4,{wrap:true,flip:false}),'black');Q(fan(Array.from({length:40},(_,k)=>ring(.75,-.255)(k/40)),[0,0,1]),'black');
  Q(xf(from(new THREE.CylinderGeometry(.006,.006,.19,6)),T(0,.866,.02,0,0,0,1)),'carbon');
  // --- fin
  const top=z=>{let lo=0,hi=1;for(let k=0;k<20;k++){const m=(lo+hi)/2;EC.at(.25,m)[2]>z?lo=m:hi=m}return EC.at(.25,lo)[1]};
  P(shell((u,v)=>{const z=mix(-.55,-1.86,u),b=top(z)-.02,h=mix(.0,.265,ss(0,.62,u))*(1-.3*ss(.8,1,u)),z2=z-.1*v*ss(.3,1,u);return[0,b+(h+.022)*v,z2]},26,5,(u,v)=>.012*(1-.5*v)));
  // --- sidepods: high wide inlets, deep undercut, ramp down to the tail
  const sp=[[.6,.49,.535,.205,.088,.092,4.2,3.6,.12],[.5,.49,.525,.222,.1,.12,4,3.2,.2],[.3,.485,.5,.248,.115,.19,3.8,2.9,.32],[.0,.47,.47,.268,.12,.24,3.6,2.8,.42],[-.35,.44,.435,.27,.118,.24,3.4,2.7,.46],[-.7,.395,.39,.25,.112,.22,3.1,2.6,.44],[-1.05,.335,.34,.212,.1,.18,2.8,2.5,.36],[-1.4,.26,.295,.16,.08,.14,2.6,2.4,.22],[-1.7,.19,.265,.11,.058,.11,2.4,2.3,.1],[-1.9,.15,.25,.07,.04,.085,2.2,2.2,0]];
  const SP=body(sp,{capF:false,seg:40,sub:6});P(both(SP));const inl=(k,z)=>u=>{const q=SP.at(u,0);return[(q[0]-.49)*k+.49,(q[1]-.533)*k+.533,z]};
  P(both(grid((u,v)=>{const e=1-.085*v,z=.6+.018*Math.sin(v*PI);const q=SP.at(u,0),w=v*.013;return[q[0]-w*Math.sign(q[0]-.49)*Math.min(1,Math.abs(q[0]-.49)*14),q[1]-w*Math.sign(q[1]-.533)*Math.min(1,Math.abs(q[1]-.533)*14),z]},52,5,{wrap:true,flip:false})));
  Q(both(grid((u,v)=>{const q=SP.at(u,0),k=1-.12*v;return[(q[0]-Math.sign(q[0]-.49)*.013-.49)*k+.49,(q[1]-Math.sign(q[1]-.533)*.013-.533)*k+.533,.6-.24*v]},52,3,{wrap:true,flip:false})),'black');
  {const m=[];for(let k=0;k<9;k++)m.push(xf(pod(.004,.075,.05,3,8),T(.3+k*.047,.53,.47)));Q(both(join(...m)),'carbonM');Q(both(xf(pod(.2,.088,.004,8,12),T(.49,.532,.42))),'dark')}
  // cooling gills on the pod shoulders
  {const m=[],b=[];for(let k=0;k<9;k++){const z=-.12-k*.075,v0=(()=>{let lo=0,hi=1;for(let i=0;i<20;i++){const q=(lo+hi)/2;SP.at(.2,q)[2]>z?lo=q:hi=q}return lo})();const S=(u,w)=>{const a=mix(.125,.285,u),A=SP.at(a,v0+w*.021),r=w*.017*Math.sin(clamp(u,0,1)*PI)**.4,B=SP.at(a+.004,v0+w*.021),C=SP.at(a,v0+w*.021+.004),n=V(B[0]-A[0],B[1]-A[1],B[2]-A[2]).cross(V(C[0]-A[0],C[1]-A[1],C[2]-A[2])).normalize();if(n.y<0)n.negate();return[A[0]+n.x*r,A[1]+n.y*r+.0015,A[2]+n.z*r]};m.push(shell(S,12,2,.005));b.push(grid((u,w)=>{const p=S(mix(.03,.97,u),1),q=SP.at(mix(.13,.28,u),v0+.0235);return[mix(q[0],p[0],w),mix(q[1]+.001,p[1]-.003,w),mix(q[2],p[2],w)+.002]},16,1))}P(both(join(...m)));Q(both(join(...b,...b.map(x=>({...x,i:x.i.slice().reverse(),n:x.n.map(v=>-v)})))),'black')}
  // --- floor, edge wing, inlet fences, diffuser
  const fw=z=>z>.95?mix(.36,.6,ss(1.28,.95,z)):z>.6?mix(.6,.735,ss(.95,.6,z)):z>-.9?.735:mix(.735,.56,ss(-.9,-1.3,z));
  Q(shell((u,v)=>{const z=mix(1.28,-1.45,v),x=(u*2-1)*fw(z),e=Math.abs(u*2-1);return[x,.075+.05*ss(.9,1.28,z)*(1-e*.4)-.012*ss(.75,1,e),z]},16,34,.014),'carbon');
  Q(both(shell((u,v)=>{const z=mix(.5,-.78,v),x=fw(z)+mix(-.02,.045,u);return[x,.1+.02*Math.sin(u*2)+.012*Math.sin(v*PI),z]},3,24,.007)),'carbon');
  {const m=[];for(let k=0;k<4;k++){const x0=.27+k*.085;m.push(shell((u,v)=>{const z=mix(1.26-k*.05,.72,u);return[x0+k*.022*u+.05*ss(0,1,1-u)*(k*.6)*0+.045*u*u*(k*.7),.07+v*mix(.165,.03,ss(.15,1,u))*(1-.18*k*.3),z]},12,2,.007))}for(let k=0;k<7;k++)m.push(xf(pod(.004,.028,.045,3,8),T(.7,.115,.36-k*.17,0,.25)));Q(both(join(...m)),'carbon')}
  Q(xf(pod(.15,.012,1.35,12,14),T(0,.05,-.15)),'titan');
  Q(shell((u,v)=>{const z=mix(-1.4,-2.2,v),x=(u*2-1)*mix(.5,.53,v);return[x,.066+.23*v**1.35,z]},16,16,.012),'carbonM');
  {const m=[];for(const x of[.1,.24,.38])m.push(shell((u,v)=>{const z=mix(-1.5,mix(-1.98,-2.19,v),u),y1=.062+.23*((-1.4-z)/.8)**1.35;return[x*(1+.12*u),mix(.052+.03*u,y1,v),z]},10,2,.007));m.push(shell((u,v)=>{const z=mix(-1.36,mix(-2.05,-2.24,v),u),y1=.075+.24*Math.max(0,(-1.4-z)/.8)**1.35;return[.525+.012*u,mix(.05+.025*u,y1,v),z]},12,2,.01));Q(both(join(...m)),'carbon')}
  // --- front wing: four elements that sweep back and roll up into curved endplates
  const fe=(z0,y0,c,sw,rise,t,cam,a,x0,x1)=>u=>{const s=Math.sign(u)||1,e=Math.abs(u),x=mix(x0,x1,e),k=x/.94;return{x:s*x,y:y0+rise*ss(.35,1,k)+.018*ss(.75,1,k),z:z0-sw*k**1.6,c:c*mix(1,.78,k),t,cam,a:a*mix(1,.82,ss(.5,1,k))}};
  const F1=fe(2.86,.088,.27,.2,.012,.024,.016,-.03,0,.93),F2=fe(2.625,.112,.2,.165,.02,.015,.022,.2,0,.93),F3=fe(2.455,.158,.165,.135,.03,.012,.022,.36,.17,.93),F4=fe(2.325,.218,.135,.105,.036,.01,.02,.5,.17,.925);
  Q(wing(F1,48,8),'carbon');P(wing(F2,48,8),2);for(const[f,r]of[[F3,1],[F4,2]]){P(both(wing(f,26,8,0,1)),r)}
  // endplate: leans out at the top, foot turns outward
  const epx=(u,v)=>.94+.03*ss(.5,1,v)*(1-u*.4)+.035*(1-ss(0,.3,v))*ss(.1,.8,u)+.018*Math.sin(u*PI);
  P(both(shell((u,v)=>{const zf=mix(2.7,2.56,v**1.4),zb=mix(2.1,2.15,v),h=mix(.2,.335,ss(0,.55,u))*(1-.12*ss(.86,1,u));return[epx(u,v),.05+h*v,mix(zf,zb,u)]},18,12,.009)),3);
  Q(both(shell((u,v)=>{const z=mix(2.62,2.12,u);return[mix(.945,1.0,v*Math.sin(clamp(u*1.1,0,1)*PI*.55+.1)),.05+.014*v,z]},14,3,.007)),'carbon');
  Q(both(wing(u=>{const e=(u+1)/2;return{x:mix(.955,.995,e),y:.21+.03*e,z:2.46-.02*e,c:.2,t:.012,cam:.02,a:.25}},4,8)),'carbon');
  Q(both(shell((u,v)=>[.075+.01*v,mix(.1,.2,v),mix(2.66,2.44,u)-.03*v],6,3,.012)),'carbon');
  // --- rear wing: spoon main plane, steep flap, rolled tips
  const RM=u=>{const e=Math.abs(u);return{x:u*.485,y:.835+.05*ss(.35,1,e)-.0*e,z:-1.965+.015*e,c:.29*mix(1,.86,ss(.4,1,e)),t:.034,cam:.036,a:.2}},RFl=u=>{const e=Math.abs(u);return{x:u*.482,y:.918+.03*ss(.4,1,e),z:-2.222,c:.2,t:.018,cam:.026,a:.62}};
  const mw=wing(RM,44,12),fl=wing(RFl,44,12);Q(mw,'carbon');P(uvStrip(fl,'legends',p=>[.5-p[0]/.92,clamp((1.062-p[1])/.135,-.2,1.2)]),6);
  const ew=(u,v)=>{const y=mix(.36,1.03,v),a=ss(.36,.7,y),fz=mix(-2.02,-1.87,a),bz=mix(-2.2,-2.47,ss(.36,.66,y)),r=.16*ss(.72,1,v)**2;return[.5-.06*(1-ss(0,.5,v))-.03*ss(.86,1,v)**1.5,y-.075*(1-u)**1.5*ss(.72,1,v),mix(fz-r*.75,bz+r*.3,u)]};
  P(both(shell(ew,12,26,.011)),0);Q(both(join(...[0,1,2,3].map(k=>shell((u,v)=>{const q=ew(mix(.74,.97,u),  .7+k*.04);return[q[0]+.012*v+.004,q[1],q[2]]},4,1,.004)))),'black');
  Q(join(wing(u=>({x:u*.455,y:.44+.035*u*u,z:-1.99,c:.15,t:.016,cam:.022,a:.3}),24,8),wing(u=>({x:u*.455,y:.505+.035*u*u,z:-2.1,c:.13,t:.013,cam:.02,a:.55}),24,8)),'carbon');
  Q(both(shell((u,v)=>{const pts=[[.36,-1.9],[.55,-1.86],[.76,-1.83],[.9,-1.87],[.925,-1.96],[.885,-2.03]],q=cr(pts,v*5),w=mix(.12,.075,v),d=cr(pts,Math.min(4.999,v*5+.05)),l=Math.hypot(d[0]-q[0],d[1]-q[1])||1,nx=(d[1]-q[1])/l,ny=-(d[0]-q[0])/l;return[.075+.012*v,q[0]+nx*(u-.5)*w,q[1]+ny*(u-.5)*w]},5,30,.012)),'carbon');
  Q(xf(pod(.022,.026,.11,3,14),T(0,.915,-2.14,-.35)),'carbon');Q(arm([0,.93,-2.2],[0,.985,-2.27],.016,.014),'metal');
  // --- tail: gearbox, crash box, exhaust
  Q(body([[-1.3,0,.33,.15,.1,.17,2.6,2.6,0],[-1.7,0,.32,.11,.09,.15,2.6,2.6,0],[-2.05,0,.325,.075,.07,.09,2.8,2.8,0],[-2.34,0,.335,.055,.05,.055,3.4,3.4,0]],{seg:24,sub:5}),'carbon');
  Q(tube([[0,.395,-1.95],[0,.405,-2.1],[0,.415,-2.2]],.052,{n:8,seg:24}),'titan');Q(xf(from(new THREE.CylinderGeometry(.045,.045,.2,24,1,true).scale(1,1,1)),T(0,.405,-2.1,PI/2-.05)),'black');Q(fan(Array.from({length:20},(_,k)=>[.046*Math.cos(k/20*TAU),.41+.046*Math.sin(k/20*TAU),-2.12]),[0,0,-1]),'black');
  Q(xf(pod(.05,.075,.016,6,16),T(0,.335,-2.345)),'black');Q(both(xf(pod(.007,.045,.008,4,10),T(.486,.9,-2.462))),'black');
  // --- halo
  const hl=[[.262,.69,-.13],[.292,.775,-.02],[.303,.855,.14],[.293,.9,.36],[.24,.915,.58],[.14,.92,.75],[.05,.918,.82],[-.05,.918,.82],[-.14,.92,.75],[-.24,.915,.58],[-.293,.9,.36],[-.303,.855,.14],[-.292,.775,-.02],[-.262,.69,-.13]];Q(tube(hl,.0265,{n:64,seg:12,flat:.85}),'halo');
  Q(shell((u,v)=>{const q=cr([[.915,.83],[.86,.885],[.77,.955],[.68,1.04],[.61,1.12]],v*4),w=mix(.05,.085,v**2);return[0,q[0],q[1]-w*(u-.5)*1.1]},6,18,(u,v)=>.034*Math.sin(clamp(u*.92+.06,0,1)*PI)**.6),'halo');
  P(tube(hl.slice(4,10).map(q=>[q[0]*1.0,q[1]+.0215,q[2]+.012]),.013,{n:44,seg:8,flat:.55}),2);
  // --- driver
  Q(xf(pod(.2,.12,.13,3,20),T(0,.545,.23)),'suit');Q(both(xf(pod(.03,.022,.1,3,12),T(.075,.655,.24,-.2))),'suitL');for(const s of[1,-1]){Q(arm([s*.17,.57,.27],[s*.2,.5,.46],.075,.075,12),'suit');Q(arm([s*.2,.5,.46],[s*.115,.575,.655],.062,.06,12),'suit');Q(xf(pod(.032,.04,.034,3,12),T(s*.112,.585,.675)),'glove')}
  Q(xf(join(pod(.105,.055,.014,3.4,24),both(xf(pod(.018,.05,.018,3,12),T(.112,.0,.004)))),T(0,.59,.7,-.35)),'carbonM');Q(xf(pod(.05,.03,.004,6,12),T(0,.603,.689,-.35)),'lens');Q(join(...[[.075,.02],[-.075,.02],[.07,-.025],[-.07,-.025]].map(([x,y],k)=>xf(pod(.009,.009,.006,2.4,8),T(x,.59+y,.684+y*.1,-.35)))),'yellow');
  const HX=T(0,.765,.225,.05);P(xf(grid((u,v)=>{const a=u*TAU,b=(v-.5)*PI,c=Math.cos(b),s=Math.sin(b),x=Math.sin(a),z=Math.cos(a);const chin=ss(.1,-.75,s)*Math.max(0,z);return[.121*c*x*(1-.12*ss(-.2,-.9,s)),.134*s*(s<0?.94:1),(z>0?.137:.142)*c*z+.022*chin]},32,20,{wrap:true,flip:false}),HX),5);
  const visor=xf(grid((u,v)=>{const a=(u-.5)*2.5,s=mix(-.12,.42,v)-.05*Math.abs(u-.5),c=Math.sqrt(1-s*s);return[.1245*c*Math.sin(a),.137*s,.1435*c*Math.cos(a)+.002]},28,8,{flip:false}),HX);
  // --- mirrors, cameras, antennas
  P(both(xf(pod(.082,.036,.052,3.2,22),T(.555,.705,.735,0,.12))),1);Q(both(xf(pod(.07,.027,.004,5,14),T(.549,.705,.682,0,.12))),'mirror');Q(both(join(arm([.29,.6,.74],[.49,.7,.74],.05,.01),arm([.5,.62,.6],[.555,.68,.72],.03,.008))),'carbon');
  Q(xf(pod(.055,.026,.09,3,18),T(0,1.0,-.03)),'yellow');Q(xf(pod(.018,.02,.05,3,12),T(0,.972,-.03)),'carbon');Q(both(xf(pod(.014,.014,.006,2.2,12),T(.028,1.002,.057))),'lens');
  Q(both(xf(pod(.055,.017,.04,2.6,14),T(.2,.4,2.06))),'carbon');Q(both(xf(pod(.012,.012,.005,2.2,10),T(.235,.4,2.1))),'lens');
  Q(join(xf(from(new THREE.CylinderGeometry(.0022,.003,.12,6)),T(0,.555,1.78)),xf(from(new THREE.CylinderGeometry(.0022,.003,.15,6)),T(0,.62,1.42)),xf(from(new THREE.CylinderGeometry(.003,.003,.075,6)),T(.05,.575,1.6)),xf(from(new THREE.CylinderGeometry(.0035,.0022,.1,6)),T(.05,.61,1.645,PI/2))),'metal');
  // --- suspension
  const A=[];const W=(a,b,c=.062,t=.016)=>A.push(arm(a,b,c,t));W([.15,.47,2.0],[.675,.475,1.775]);W([.19,.51,1.4],[.675,.475,1.745]);W([.15,.265,2.0],[.675,.245,1.775]);W([.19,.27,1.38],[.675,.245,1.745]);W([.18,.5,1.68],[.665,.275,1.755],.04,.02);W([.16,.4,1.93],[.675,.4,1.865],.045,.013);
  W([.11,.41,-1.34],[.64,.475,-1.63]);W([.07,.39,-1.95],[.64,.475,-1.67]);W([.12,.235,-1.28],[.64,.23,-1.63]);W([.07,.24,-2.0],[.64,.23,-1.67]);W([.1,.27,-1.5],[.63,.42,-1.6],.04,.02);W([.08,.32,-1.98],[.64,.3,-1.78],.04,.013);Q(both(join(...A)),'carbon');Q(both(arm([.09,.33,-1.65],[.6,.355,-1.65],.075,.05)),'carbonM');

  // ---------- wheels, modelled for the +X side; hub at the origin ----------
  const wheel=f=>{const w=f?.305:.4,r=.36,h=w/2,spin=[],hub=[],R=(m,k)=>spin.push([m,k]),H=(m,k)=>hub.push([m,k]);
    const lathe=(pr,seg)=>grid((u,v)=>{const q=pr[Math.round(v*(pr.length-1))],a=u*TAU;return[q[1],q[0]*Math.cos(a),q[0]*Math.sin(a)]},seg,pr.length-1,{wrap:true,flip:false});
    const sm=(p,k)=>{const o=[];for(let i=0;i<=(p.length-1)*k;i++)o.push(cr(p,i/k));return o};
    const tp=sm([[.234,-h*.82],[.252,-h*.93],[.285,-h*1.0],[.318,-h*.99],[.342,-h*.93],[.354,-h*.82],[.3585,-h*.62],[.36,-h*.3],[.36,0],[.36,h*.3],[.3585,h*.62],[.354,h*.82],[.342,h*.93],[.318,h*.99],[.285,h*1.0],[.252,h*.93],[.234,h*.82]],2);const t=lathe(tp,52);t.u=[];for(let k=0;k<t.p.length;k+=3){const x=t.p[k],y=t.p[k+1],z=t.p[k+2],s=x>0?-1:1;t.u.push(.5+s*z/r*.5*.999,.5+y/r*.5*.999)}R(t,'tyre');
    const rm=sm([[.236,-h*.8],[.226,-h*.84],[.212,-h*.7],[.2,-h*.2],[.202,h*.4],[.214,h*.66],[.228,h*.86],[.2375,h*.84],[.236,h*.78]],2);const rg=lathe(rm,44);R({...rg,i:rg.i.slice().reverse(),n:rg.n.map(v=>-v)},'dark');R(lathe([[.2375,h*.83],[.2405,h*.87],[.236,h*.9],[.229,h*.875],[.226,h*.83]],60),'metal');
    // ten twin spokes, dished face, single nut
    const N=10;for(let k=0;k<N;k++)for(const o of[-.085,.085]){const a=k/N*TAU,b=a+o*1.55,x0=h*.42,x1=h*.8;const S=(u,v)=>{const rr=mix(.05,.229,v),aa=mix(a+o*.6,b,v)+(u-.5)*mix(.34,.075,v**.55),x=mix(x0,x1,ss(0,1,v))+.018*Math.sin(v*PI);return[x,rr*Math.cos(aa),rr*Math.sin(aa)]};R(shell(S,2,5,.014),'hub')}
    R(lathe(sm([[.075,h*.3],[.074,h*.5],[.06,h*.57],[.04,h*.585]],3),30),'hub');R(lathe([[.036,h*.5],[.036,h*.72],[.03,h*.76],[.018,h*.765],[.017,h*.66],[.001,h*.65]],12),'gold');R(xf(pod(.004,.008,.012,3,8),T(h*.86,.2325,0)),'yellow');
    R(fan(Array.from({length:40},(_,k)=>[-h*.55,.21*Math.cos(k/40*TAU),.21*Math.sin(k/40*TAU)]),[1,0,0]),'black');
    // upright, brake drum with scoop (does not spin)
    H(lathe(sm([[.05,-h*.2],[.195,-h*.25],[.206,-h*.4],[.206,-h*.92],[.196,-h*1.03],[.12,-h*1.08],[.02,-h*1.08]],3),36),'carbonM');H(xf(pod(.034,.085,.05,3.4,16),T(-h*1.1,.03,.13,0,0,0)),'carbon');H(xf(pod(.022,.068,.004,6,12),T(-h*1.1,.03,.1795)),'black');H(shell((u,v)=>[-h*1.12-.012*Math.sin(u*PI),mix(-.17,-.09,v)+.05*u,mix(.16,-.16,u)],8,3,.006),'carbon');
    const disc=lathe([[.09,h*.22],[.168,h*.22],[.17,h*.2],[.17,h*.04],[.168,h*.02],[.09,h*.02]],48);return{spin,hub,disc}};
  const wf=wheel(1),wr=wheel(0);

  // ---------- sky-visibility baked into every vertex by marching a coarse voxel copy of the car ----------
  const VX=.045,gx=52,gy=28,gz=128,ox=-1.17,oy=0,oz=-2.68,vox=new Uint8Array(gx*gy*gz),mark=(m,dx=0,dy=0,dz=0,s=1)=>{const{p,i}=m;for(let k=0;k<i.length;k+=3){const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3,n=Math.min(12,Math.ceil(Math.max(Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]),Math.hypot(p[a]-p[c],p[a+1]-p[c+1],p[a+2]-p[c+2]),Math.hypot(p[c]-p[b],p[c+1]-p[b+1],p[c+2]-p[b+2]))/VX*1.4));for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){const f=u/n,g=v/n,e=1-f-g,x=((p[a]*e+p[b]*f+p[c]*g)*s+dx-ox)/VX|0,y=(p[a+1]*e+p[b+1]*f+p[c+1]*g+dy-oy)/VX|0,z=(p[a+2]*e+p[b+2]*f+p[c+2]*g+dz-oz)/VX|0;if(x>=0&&y>=0&&z>=0&&x<gx&&y<gy&&z<gz)vox[(z*gy+y)*gx+x]=1}}};
  for(const[m]of paint)mark(m);for(const[m]of parts)mark(m);for(const s of[1,-1])for(const[w,x,z]of[[wf,.8,1.75],[wr,.77,-1.65]])for(const[m]of[...w.spin,...w.hub])mark(m,s*x,.36,z,s);
  const dirs=[];for(let k=0;k<22;k++){const y=1-(k+.5)/22,r=Math.sqrt(1-y*y),a=k*2.39996;dirs.push([r*Math.cos(a),y,r*Math.sin(a)])}
  const occ=(m,dx=0,dy=0,dz=0)=>{const{p,n}=m,o=new Float32Array(p.length/3);for(let k=0;k<o.length;k++){const nx=n[k*3],ny=n[k*3+1],nz=n[k*3+2],l=Math.hypot(nx,ny,nz)||1,N=V(nx/l,ny/l,nz/l),t=Math.abs(N.y)<.9?V(0,1,0):V(1,0,0),b1=t.cross(N).normalize(),b2=N.clone().cross(b1),X=p[k*3]+dx+N.x*.062,Y=p[k*3+1]+dy+N.y*.062,Z=p[k*3+2]+dz+N.z*.062;let s=0,w=0;for(const d of dirs){const qx=b1.x*d[0]+N.x*d[1]+b2.x*d[2],qy=b1.y*d[0]+N.y*d[1]+b2.y*d[2],qz=b1.z*d[0]+N.z*d[1]+b2.z*d[2];let h=1;for(let e=1;e<=9;e++){const g=e*.05,x=(X+qx*g-ox)/VX|0,y=Math.floor((Y+qy*g-oy)/VX),z=(Z+qz*g-oz)/VX|0;if(y<0){h=.55;break}if(x<0||x>=gx||y>=gy||z<0||z>=gz)break;if(vox[(z*gy+y)*gx+x]){h=e/9*.75;break}}const q=d[1]+.15;s+=h*q;w+=q}o[k]=Math.min(1,s/w*1.12)}return o};
  // ---------- pack ----------
  const pack=(list,kind,ao)=>{let nv=0,ni=0;for(const[m]of list){nv+=m.p.length/3;ni+=m.i.length}const p=new Float32Array(nv*3),n=new Float32Array(nv*3),i=new Uint32Array(ni),a=new Float32Array(nv).fill(1),c=kind?new Float32Array(nv*3):null,f=kind?new Float32Array(nv*4):null,u=new Float32Array(nv*2).fill(-1),r=kind?null:new Float32Array(nv),C=new THREE.Color();let v=0,e=0;
    for(const[m,k]of list){const q=m.p.length/3;p.set(m.p,v*3);n.set(m.n,v*3);if(m.u)u.set(m.u,v*2);if(ao)a.set(typeof ao==='function'?ao(m):occ(m),v);if(kind){const F=k==='tyre'?['#0e0e0f',.8,0,2,0]:FIN[k];C.set(F[0]);for(let j=v;j<v+q;j++){c[j*3]=C.r;c[j*3+1]=C.g;c[j*3+2]=C.b;f.set(F.slice(1),j*4)}}else r.fill(k,v,v+q);for(let j=0;j<m.i.length;j++)i[e+j]=m.i[j]+v;v+=q;e+=m.i.length}
    for(let k=0;k<nv;k++){const l=1/(Math.hypot(n[k*3],n[k*3+1],n[k*3+2])||1);n[k*3]*=l;n[k*3+1]*=l;n[k*3+2]*=l}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(n,3));g.setAttribute('uvD',new THREE.BufferAttribute(u,2));g.setAttribute('aO',new THREE.BufferAttribute(a,1));if(kind){g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('aM',new THREE.BufferAttribute(f,4))}else g.setAttribute('aR',new THREE.BufferAttribute(r,1));g.setIndex(new THREE.BufferAttribute(i,1));g.userData.keep=1;return g};
  const flat=m=>pack([[m,'dark']],1,null);
  const lo=[body(rows,{seg:14,sub:1}),body(ec,{seg:12,sub:1}),both(body(sp,{seg:12,sub:1})),wing(F1,10,4),wing(F2,10,4),both(wing(F3,5,4,0,1)),both(wing(F4,5,4,0,1)),wing(RM,8,4),wing(RFl,8,4),both(shell(ew,4,8,.012)),both(shell((u,v)=>[epx(u,v),.05+.3*v,mix(2.62,2.12,u)],4,3,.01)),tube(hl,.027,{n:20,seg:6}),grid((u,v)=>{const z=mix(1.28,-1.45,v);return[(u*2-1)*fw(z),.09,z]},2,10,{flip:true})].map(m=>[m,0]);
  const gw=f=>{const w=f?.305:.4;return pack([[grid((u,v)=>{const q=[[.23,-.5],[.33,-.49],[.36,-.4],[.36,.4],[.33,.49],[.23,.5]][Math.round(v*5)],a=u*TAU;return[q[1]*w,q[0]*Math.cos(a),q[0]*Math.sin(a)]},22,5,{wrap:true}),0],[both(join(...[0,1,2,3,4].map(k=>xf(pod(.006,.105,.02,3,6),T(w*.42,.12*Math.cos(k/5*TAU),.12*Math.sin(k/5*TAU),k/5*TAU))))),0]],0,null)};
  GEO={ghost:pack(lo,0,null),gwF:gw(1),gwR:gw(0),paint:pack(paint,0,1),parts:pack(parts,1,1),visor:flat(visor),spinF:pack(wf.spin,1,null),spinR:pack(wr.spin,1,null),hubF:pack(wf.hub,1,m=>occ(m,.8,.36,1.75)),hubR:pack(wr.hub,1,m=>occ(m,.77,.36,-1.65)),discF:flat(wf.disc),discR:flat(wr.disc),rain:flat(xf(pod(.042,.066,.006,6,12),T(0,.335,-2.364)))};return GEO}
// give a wing its own lettering strip on the face that q() selects
function uvStrip(m,name,f){const s=ST[name];m.u=[];for(let k=0;k<m.p.length/3;k++){const p=[m.p[k*3],m.p[k*3+1],m.p[k*3+2]],n=[m.n[k*3],m.n[k*3+1],m.n[k*3+2]],q=f(p,n);m.u.push((s[0]+q[0]*s[2])/2048,(s[1]+q[1]*s[3])/2048)}return m}

// ---------- materials ----------
const VP='attribute vec2 uvD;attribute float aO;varying vec3 vO3,vN3;varying vec2 vU;varying float vA;',VB='vO3=position;vN3=normal;vU=uvD;vA=aO;',PP='varying vec3 vO3,vN3;varying vec2 vU;varying float vA;float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}\n';
const AOF=[['E*=gi;','E*=gi*vA*(.55+.45*vA);'],['reflectedLight.indirectSpecular*=mix(','float sO=mix(.16,1.,smoothstep(.12,.8,vA));reflectedLight.indirectSpecular*=sO*mix('],['#ifdef USE_CLEARCOAT\n     ','#ifdef USE_CLEARCOAT\n     clearcoatSpecularIndirect*=sO;']];
const FIXU=s=>{s.fragmentShader=s.fragmentShader.replace('uniform samplerCube tCube;uniform float envMapIntensity;','uniform samplerCube tCube;')}; // already declared by three's shared chunk
const PAINT_F=`{float R=floor(vR+.5);vec3 p=vO3,n=normalize(vN3),c=cA,o=cB;float ax=abs(p.x),mB=0.,dk=0.,e=fwidth(p.z)+fwidth(p.y)+.0008;vec3 T=vec3(0.);
 if(R<.5){float f=p.z+1.15*(p.y-.4)+.12*ax;mB=smoothstep(e,-e,f+.66);mB=max(mB,smoothstep(e,-e,abs(f+.575)-.022));float nz=p.z-ax*.9-(p.y-.24)*.8;mB=max(mB,smoothstep(-e,e,nz-2.36));mB=max(mB,smoothstep(e,-e,abs(nz-2.3)-.014));
  dk=smoothstep(.2+e,.2-e,p.y-.03*smoothstep(1.4,2.6,p.z)*0.)*step(p.z,2.2);dk=max(dk,smoothstep(-.6,-.8,n.y));
  vec2 uv=abs(n.x)>abs(n.y)*.95?(p.x>0.?vec2((3.-p.z)/5.6,(415.-p.y*365.714)/2048.):vec2((p.z+2.6)/5.6,(835.-p.y*365.714)/2048.)):vec2((3.-p.z)/5.6,(1206.+p.x*365.714)/2048.);vec2 dx=dFdx(p.zy).xy;T=textureGrad(tL,uv,vec2(length(dFdx(p.zyx))/5.6,0.),vec2(0.,length(dFdy(p.zyx))/5.6)).rgb;if(abs(n.x)>abs(n.y)*.95&&n.x*p.x<0.)T=vec3(0.);}
 else if(R<1.5){}else if(R<2.5)mB=1.;
 else if(R<3.5){mB=smoothstep(e,-e,p.y-.13-(2.6-p.z)*.12);if(n.x*p.x>0.){vec2 q=vec2(p.x>0.?(2.52-p.z)/.37:(p.z-2.15)/.37,(.3-p.y)/.099);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)T.r=textureGrad(tL,(vec2(1030.,1580.)+q*vec2(560.,150.))/2048.,dFdx(p.zy)*.6,dFdy(p.zy)*.6).r;}}
 else if(R<5.5){vec3 d=p-vec3(0.,.765,.225);mB=1.;float k=smoothstep(e,-e,abs(ax-.034)-.012);k=max(k,smoothstep(e,-e,d.y+.045-d.z*.12));k=max(k,smoothstep(e,-e,abs(d.y-.015-d.z*.12)-.006)*step(d.z,.03));mB=1.-k;}
 else{mB=smoothstep(e,-e,ax-.44);if(n.z<-.1&&n.y<.3)T.r=texture2D(tL,vU).r;}
 c=mix(cA,cB,mB);o=mix(cB,cA,mB);c=mix(c,o,smoothstep(.25,.75,T.r));c=mix(c,vec3(.011,.012,.014),dk);gDk=max(dk,T.b);c*=1.-.82*T.g;
 float w=1.-smoothstep(.35,1.1,length(fwidth(vO3))*520.);gFl=(h13(floor(vO3*520.)+3.)-.5)*w;diffuseColor.rgb=c;}`;
export function makeCar(paintIdx=0,ghost=null){
  const G=build(),root=new THREE.Group(),body=new THREE.Group(),wheels=[];root.add(body);const add=(g,m,to)=>{const e=new THREE.Mesh(g,m);e.castShadow=!ghost;e.receiveShadow=!ghost;e.frustumCulled=false;to.add(e);return e};
  const hubs=fn=>{for(const[f,s]of[[1,1],[1,-1],[0,1],[0,-1]]){const hub=new THREE.Group(),spin=new THREE.Group();hub.position.set(s*(f?.8:.77),.36,f?1.75:-1.65);hub.add(spin);root.add(hub);fn(f,s,hub,spin);wheels.push({hub,spin,f,s,r:.36})}};
  if(ghost){const gm=new THREE.MeshStandardMaterial({color:ghost,emissive:ghost,emissiveIntensity:.35,transparent:true,opacity:.36,roughness:.4,depthWrite:true});add(G.ghost,gm,body);hubs((f,s,hub,spin)=>add(f?G.gwF:G.gwR,gm,spin));const rain=new THREE.Object3D();body.add(rain);return{root,body,wheels,rain,mat:null,gm,repaint(){}}}
  const A=PAINTS[paintIdx]||PAINTS[0],one=new THREE.MeshPhysicalMaterial({color:A[1]}),two=new THREE.MeshPhysicalMaterial({color:A[2]});
  const paint=lit(new THREE.MeshPhysicalMaterial({color:'#ffffff',roughness:.36,metalness:.18,clearcoat:1,clearcoatRoughness:.035,envMapIntensity:1}),{car:true,k:'carpaint',patch:FIXU,uniforms:{cA:{value:one.color},cB:{value:two.color},tL:{value:decals()}},vpars:VP+'attribute float aR;varying float vR;',vert:VB+'vR=aR;',pars:PP+'varying float vR;uniform vec3 cA,cB;uniform sampler2D tL;float gDk=0.,gFl=0.;',
    frag:[['#include <map_fragment>',PAINT_F],['#include <roughnessmap_fragment>','float roughnessFactor=mix(roughness,.5,gDk);'],['#include <metalnessmap_fragment>','float metalnessFactor=mix(metalness,0.,gDk);'],
      ['#include <normal_fragment_maps>','normal=normalize(normal+gFl*vec3(.10,.13,.0));'],['#include <clearcoat_normal_fragment_maps>','{vec3 q=vO3*46.;clearcoatNormal=normalize(clearcoatNormal+.0045*vec3(sin(q.x*2.1+sin(q.z*1.7)*2.),sin(q.z*2.3+sin(q.y*1.9)*2.),sin(q.y*2.2+q.x)));}'],...AOF]});
  const parts=lit(new THREE.MeshPhysicalMaterial({color:'#ffffff',vertexColors:true,roughness:1,metalness:1,clearcoat:1,clearcoatRoughness:.09,envMapIntensity:1}),{car:true,k:'carparts',patch:FIXU,uniforms:{tT:{value:tyre()},cT:{value:new THREE.Color('#e8b000')}},vpars:VP+'attribute vec4 aM;varying vec4 vM;',vert:VB+'vM=aM;',pars:PP+'varying vec4 vM;uniform sampler2D tT;uniform vec3 cT;float gRo=1.,gMe=0.;vec3 gBn=vec3(0.);',
    frag:[['#include <color_fragment>',`#include <color_fragment>
     {vec3 p=vO3,n=abs(normalize(vN3));gRo=vM.x;gMe=vM.y;if(vM.z>1.5){float r=length(p.yz)/.36;vec3 t=texture2D(tT,vU).rgb;float side=smoothstep(.985,.965,r);vec3 c=diffuseColor.rgb;c=mix(c,cT*.8,t.r*side);c=mix(c,vec3(.12),t.g*side*.8);gRo=mix(.74,.5,t.r*side);
       float w=1.-smoothstep(.4,1.4,length(fwidth(p))*160.),g=h13(floor(vec3(p.x*160.,atan(p.y,p.z)*52.,3.)));float tr=1.-side;c*=1.+tr*(.5*(g-.5)*w+.55*sin(p.x*62.)*sin(p.x*23.+1.)*.5);c+=tr*.006;gRo=mix(gRo,.86,tr);diffuseColor.rgb=c;}
      else if(vM.z>.5){vec2 q=(n.x>max(n.y,n.z)?p.zy:n.y>n.z?p.xz:p.xy)/.0062;float w=1.-smoothstep(.35,1.1,max(fwidth(q.x),fwidth(q.y)));vec2 i=floor(q),f=fract(q)-.5;float ov=step(mod(i.x-i.y,4.),1.5);float th=ov>.5?f.y:f.x;float s=mix(.62,1.34,ov)*(1.-1.6*th*th);diffuseColor.rgb*=mix(1.,s,w);gBn=(ov>.5?vec3(0.,th,0.):vec3(th,0.,0.))*.32*w;}
      else if(gMe>.8){float b=h13(floor(vec3(p.x*420.,p.y*420.,p.z*36.)));gRo*=.88+.3*b*(1.-smoothstep(.4,1.4,length(fwidth(p))*420.));}}`],
      ['#include <roughnessmap_fragment>','float roughnessFactor=gRo;'],['#include <metalnessmap_fragment>','float metalnessFactor=gMe;'],['#include <normal_fragment_maps>','normal=normalize(normal+gBn);'],['#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.clearcoat*=vM.w;'],...AOF]});
  const visor=lit(new THREE.MeshPhysicalMaterial({color:'#07090d',roughness:.05,metalness:.55,clearcoat:1,clearcoatRoughness:.02,envMapIntensity:1}),{car:true,k:'carvisor',patch:FIXU}),disc=lit(new THREE.MeshStandardMaterial({color:'#26272a',roughness:.5,metalness:.4,emissive:'#ff4a10',emissiveIntensity:0,side:THREE.DoubleSide}),{car:true,k:'cardisc',patch:FIXU}),rainM=new THREE.MeshBasicMaterial({color:new THREE.Color(4,.12,.08)});
  add(G.paint,paint,body);add(G.parts,parts,body);add(G.visor,visor,body).castShadow=false;const rain=add(G.rain,rainM,body);rain.castShadow=false;
  hubs((f,s,hub,spin)=>{const w=add(f?G.spinF:G.spinR,parts,spin);if(s<0)w.rotation.y=PI;for(const[g,m]of[[f?G.hubF:G.hubR,parts],[f?G.discF:G.discR,disc]]){const e=add(g,m,hub);if(s<0)e.scale.x=-1;if(m===disc)e.castShadow=false}});
  return{root,body,wheels,rain,gm:null,mat:{paint,parts,one,two,carbon:parts,metal:parts,tire:parts,helmet:paint,visor,disc,rain:rainM},
    repaint(i){const Q=PAINTS[i]||PAINTS[0];one.color.set(Q[1]);two.color.set(Q[2])}}}
