// Tracks are lists of blocks. Each block sweeps the road forward; the result is one sample per metre
// holding position, forward (T), up (U) and left (L) vectors, half width and flags.
export const VOID=1,BOOST=2,TUNNEL=4,WALL_L=8,WALL_R=16,LOOP=32;
const ss=t=>t*t*(3-2*t);
const S=(len,o={})=>({k:'s',len,...o}), C=(deg,R,o={})=>({k:'c',deg,R,...o});
const J=(ramp,gap,land,o={})=>({k:'j',ramp,gap,land,m:.1,v:55,...o}), LP=(R,shift,o={})=>({k:'l',R,shift,...o});
const CP={k:'cp'};
const both=WALL_L|WALL_R;

export const TRACKS=[
 {id:'bay',name:'Golden Bay',mood:'sunset',theme:'coast',seed:3,y:26,blocks:[
  S(110,{f:both}),C(75,80,{bank:16,dy:5,f:both}),S(55,{boost:20}),C(-115,62,{bank:26,f:both}),CP,S(50,{f:both}),
  J(40,46,70,{m:.13}),S(70),C(100,78,{bank:22,dy:-5,f:both}),S(70,{boost:25}),CP,C(165,72,{bank:60,dy:15,f:both}),S(70,{f:both}),
  LP(19,17),S(60,{f:both}),CP,C(-125,66,{bank:26,dy:-18,f:both}),S(50,{f:TUNNEL|both}),C(-55,120,{bank:12,dy:-6,f:TUNNEL|both}),S(50,{f:TUNNEL|both}),
  CP,C(38,60,{bank:8}),C(-76,60,{bank:8}),C(38,60,{bank:8}),S(75,{boost:30}),J(40,62,90,{m:.15,v:62}),S(60,{f:both}),S(70,{f:both})]},
 {id:'harbor',name:'Neon Harbor',mood:'night',theme:'city',seed:11,y:16,blocks:[
  S(100,{f:both}),C(-90,48,{bank:20,f:both}),S(40,{f:both}),C(90,48,{bank:20,f:both}),S(60,{boost:20,f:TUNNEL|both}),C(80,95,{bank:18,dy:8,f:TUNNEL|both}),CP,
  S(40,{f:both}),C(150,66,{bank:68,dy:8,f:both}),S(60,{boost:20}),J(40,44,70,{m:.13}),S(80),CP,C(-85,55,{bank:20,f:both}),S(30),C(-85,55,{bank:20,dy:-6,f:both}),
  S(60,{boost:25,f:both}),LP(20,17),S(50,{f:both}),CP,C(110,70,{bank:24,dy:-6,f:both}),S(50,{f:both}),C(-60,45,{bank:10,f:both}),C(60,45,{bank:10,f:both}),S(70,{boost:30,f:TUNNEL|both}),
  C(-100,85,{bank:58,dy:6,f:both}),S(140,{f:both})]},
 {id:'mesa',name:'Red Mesa',mood:'day',theme:'canyon',seed:7,y:34,blocks:[
  S(110,{f:both}),S(90,{dy:-10,boost:30}),C(-70,110,{bank:20,f:both}),J(45,60,90,{m:.14,v:60}),S(70,{f:both}),CP,C(-110,85,{bank:28,dy:6,f:both}),S(60,{boost:20}),
  C(130,68,{bank:64,dy:12,f:both}),S(50),CP,S(90,{dy:-9}),S(80,{dy:6}),S(80,{dy:-6}),S(60,{f:both}),C(90,70,{bank:24,f:both}),S(40,{f:both}),LP(21,18),S(50,{f:both}),CP,
  C(70,60,{bank:20,f:both}),C(-80,60,{bank:20,f:both}),S(100,{boost:40,dy:4}),J(50,75,110,{m:.17,v:64}),S(130,{f:both})]}
];

export function buildTrack(def){
  const P=[],U=[],HW=[],F=[],cps=[],HWD=7.5;
  let p=[0,def.y,0],psi=0;
  const L0=()=>[Math.cos(psi),0,-Math.sin(psi)],F0=()=>[Math.sin(psi),0,Math.cos(psi)];
  const push=(q,u,hw,f)=>{P.push(q.slice());U.push(u);HW.push(hw);F.push(f)};
  const flat=b=>{const l=L0(),c=Math.cos(b),s=Math.sin(b);return[l[0]*s,c,l[2]*s]};
  for(const b of def.blocks){const hw=b.hw||HWD,fl=b.f||0;
    if(b.k==='cp'){cps.push(P.length-1);continue}
    if(b.k==='s'){const y0=p[1],n=b.len,f=F0();for(let i=1;i<=n;i++){p[0]+=f[0];p[2]+=f[2];p[1]=y0+(b.dy||0)*ss(i/n);push(p,[0,1,0],hw,fl|(b.boost&&i>6&&i<=6+b.boost?BOOST:0))}}
    if(b.k==='c'){ // curvature ramps in and out so there is no sideways jerk
      const tot=b.deg*Math.PI/180,k=Math.sign(tot)/b.R,arc=Math.abs(tot)*b.R,e=Math.min(arc*.48,34+Math.max(0,(b.bank||0)-20)*1.1),n=Math.round(arc+e),y0=p[1];let sum=0;const w=[];
      for(let i=0;i<n;i++){const s=i+.5,q=Math.min(1,s/e,(n-s)/e);w.push(ss(q));sum+=ss(q)}
      const g=tot/sum;for(let i=0;i<n;i++){psi+=g*w[i];const f=F0();p[0]+=f[0];p[2]+=f[2];p[1]=y0+(b.dy||0)*ss((i+1)/n);push(p,flat(Math.sign(k)*(b.bank||0)*Math.PI/180*w[i]),hw,fl)}}
    if(b.k==='j'){const f=F0(),G=18;let y0=p[1];
      for(let i=1;i<=b.ramp;i++){p[0]+=f[0];p[2]+=f[2];p[1]=y0+b.m*i*i/(2*b.ramp);push(p,[0,1,0],hw,fl)}
      y0=p[1];for(let i=1;i<=b.gap;i++){p[0]+=f[0];p[2]+=f[2];p[1]=y0+b.m*i-G*i*i/(2*b.v*b.v);push(p,[0,1,0],hw,VOID)}
      const m2=b.m-G*b.gap/(b.v*b.v);y0=p[1];for(let i=1;i<=b.land;i++){const t=i/b.land;p[0]+=f[0];p[2]+=f[2];p[1]=y0+m2*b.land*(t-t*t/2);push(p,[0,1,0],hw+1.5*(1-ss(t)),fl)}}
    if(b.k==='l'){ // teardrop loop: tightest at the top, slides sideways so entry and exit clear each other
      const f=F0(),l=L0(),W=[];const n=Math.round(b.R*2*Math.PI*1.62);let sum=0;for(let i=0;i<n;i++){const t=(i+.5)/n,q=.16+.84*Math.sin(Math.PI*t)**1.5;const r=q*Math.min(1,t*14,(1-t)*14);W.push(r);sum+=r}
      let th=0,x=0,y=0;const o=p.slice();for(let i=0;i<n;i++){const d=2*Math.PI*W[i]/sum;th+=d/2;x+=Math.cos(th);y+=Math.sin(th);th+=d/2;const sh=b.shift*ss((i+1)/n);
        p=[o[0]+f[0]*x+l[0]*sh,o[1]+y,o[2]+f[2]*x+l[2]*sh];push(p,[-f[0]*Math.sin(th),Math.cos(th),-f[2]*Math.sin(th)],6.5,LOOP|both)}
      p[1]=o[1]}
  }
  const n=P.length,A=()=>new Float64Array(n*3),t={n,def,p:A(),T:A(),U:A(),L:A(),hw:new Float64Array(n),f:Uint8Array.from(F),cps,start:14,finish:n-55};
  // widths ease between blocks
  for(let i=0;i<n;i++){let a=0,c=0;for(let j=Math.max(0,i-6);j<=Math.min(n-1,i+6);j++){a+=HW[j];c++}t.hw[i]=a/c}
  for(let i=0;i<n;i++){const a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)];let T=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];const m=Math.hypot(...T);T=T.map(v=>v/m);
    let u=U[i];const d=u[0]*T[0]+u[1]*T[1]+u[2]*T[2];u=u.map((v,j)=>v-d*T[j]);const q=Math.hypot(...u);u=u.map(v=>v/q);
    const l=[u[1]*T[2]-u[2]*T[1],u[2]*T[0]-u[0]*T[2],u[0]*T[1]-u[1]*T[0]];
    for(let j=0;j<3;j++){t.p[i*3+j]=P[i][j];t.T[i*3+j]=T[j];t.U[i*3+j]=u[j];t.L[i*3+j]=l[j]}}
  t.sl=new Float64Array(n).fill(1);for(let i=0;i<n-1;i++)t.sl[i]=Math.hypot(t.p[i*3+3]-t.p[i*3],t.p[i*3+4]-t.p[i*3+1],t.p[i*3+5]-t.p[i*3+2]);
  t.ground=makeGround(t,def);return t}

// ---------- terrain height, always kept below the road ----------
export const hash=(x,y,s)=>{let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(s|0,1274126177);h=Math.imul(h^h>>>13,1103515245);return((h^h>>>16)>>>0)/4294967296};
export function noise(x,y,s){const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,u=a*a*(3-2*a),v=b*b*(3-2*b);
  return(hash(i,j,s)*(1-u)+hash(i+1,j,s)*u)*(1-v)+(hash(i,j+1,s)*(1-u)+hash(i+1,j+1,s)*u)*v}
const fbm=(x,y,s,o=5)=>{let a=.5,r=0;for(let i=0;i<o;i++){r+=a*noise(x,y,s+i);x=x*2.03+17;y=y*2.03+9;a*=.5}return r};
function makeGround(t,def){
  let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(let i=0;i<t.n;i++){const x=t.p[i*3],z=t.p[i*3+2];x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z)}
  t.box=[x0,x1,z0,z1];const cx=(x0+x1)/2,cz=(z0+z1)/2,rad=Math.hypot(x1-x0,z1-z0)/2,s=def.seed*31;
  const Q=[];for(let i=0;i<t.n;i+=5)Q.push(t.p[i*3],t.p[i*3+1],t.p[i*3+2]);
  const near=(x,z)=>{let d=1e9,c=1e9;for(let i=0;i<Q.length;i+=3){const e=Math.hypot(Q[i]-x,Q[i+2]-z);if(e<d)d=e;if(e<90){const h=Q[i+1]-5.5+Math.max(0,e-15)*.75;if(h<c)c=h}}return[d,c]};
  t.near=near;t.center=[cx,cz,rad];
  return(x,z)=>{const r=Math.hypot(x-cx,z-cz)/(rad+160),[,cap]=near(x,z);let h;
    if(def.theme==='canyon'){const a=fbm(x/210,z/210,s),q=a*5.2,st=Math.floor(q),fr=q-st;h=(st+ss(Math.min(1,Math.max(0,(fr-.62)/.3))))*21-24+fbm(x/30,z/30,s+9,3)*5+Math.max(0,r-.95)*150*fbm(x/300,z/300,s+5,3)}
    else if(def.theme==='city')h=Math.min(5,(fbm(x/170,z/170,s,3)-.43)*70)-Math.max(0,r-.85)*60;
    else{const a=fbm(x/190,z/190,s);h=(a-.44)*150;if(h>0)h=h*(.55+.9*fbm(x/70,z/70,s+3,3));h-=Math.max(0,r-.8)*110*(1-ss(Math.min(1,Math.max(0,(r-1.5)))))}
    return Math.max(-9,Math.min(h,cap))}}
