// Four spring-damper wheels on a rigid body, tire forces inside a friction circle, speed-dependent downforce,
// and a yaw-rate controller so the stick or keys ask for a turn rate the tires can actually hold.
// The road is evaluated analytically (cubic between samples), so loops and wall rides need no mesh raycasts.
import {VOID,BOOST,WALL_L,WALL_R} from './track.js';
export const H=1/240,GRAV=18;
export const K={m:800,I:[1250,1300,520],zf:1.75,zr:-1.65,xw:.8,r:.36,ride:.425,rest:.458,k:110e3,c:7000,maxc:.105,mu:2.05,B:13,Br:14.5,C:1.4,Cr:1.2,P:640e3,F:12000,brake:25000,cd:.92,cl:2.7,boost:27,rmin:8.5};
const clamp=(v,a,b)=>v<a?a:v>b?b:v,ss=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const FO=new Float64Array(3),TQ=new Float64Array(3),R=new Float64Array(3),VV=new Float64Array(3),WB=new Float64Array(3),BT=new Float64Array(3);
const mkS=()=>({U:[0,1,0],L:[1,0,0],T:[0,0,1],h:0,w:0,j:0,hw:7,f:0});
export class Car{
  constructor(t){this.t=t;this.pos=[0,0,0];this.vel=[0,0,0];this.w=[0,0,0];this.q=[0,0,0,1];this.F=[0,0,1];this.U=[0,1,0];this.L=[1,0,0];this.comp=[0,0,0,0];this.slip=[0,0,0,0];this.load=[0,0,0,0];this.sf=mkS();this.s0=mkS();this.sw=[mkS(),mkS(),mkS(),mkS()];this.reset()}
  reset(){this.place(this.t.start,0);this.time=0;this.next=0;this.splits=[];this.done=false;this.save=null}
  place(i,v){const t=this.t,j=i*3;for(let a=0;a<3;a++){this.pos[a]=t.p[j+a]+t.U[j+a]*K.ride;this.vel[a]=t.T[j+a]*v;this.w[a]=0;this.F[a]=t.T[j+a];this.U[a]=t.U[j+a];this.L[a]=t.L[j+a]}
    this.i=i;this.steer=0;this.gas=0;this.brk=0;this.air=0;this.boost=0;this.dead=0;this.flip=0;this.comp.fill(.033);this.scrape=0;this.speed=v;this.vF=v;this.n=4;this.grip=GRAV;this.yawT=0;this.hitF=0;this.drift=0;this.basisToQ()}
  basisToQ(){const[a,b,c]=this.L,[d,e,f]=this.U,[g,h,k]=this.F,t=a+e+k,q=this.q;
    if(t>0){const s=Math.sqrt(t+1)*2;q[3]=s/4;q[0]=(f-h)/s;q[1]=(g-c)/s;q[2]=(b-d)/s}
    else if(a>e&&a>k){const s=Math.sqrt(1+a-e-k)*2;q[3]=(f-h)/s;q[0]=s/4;q[1]=(d+b)/s;q[2]=(g+c)/s}
    else if(e>k){const s=Math.sqrt(1+e-a-k)*2;q[3]=(g-c)/s;q[0]=(d+b)/s;q[1]=s/4;q[2]=(h+f)/s}
    else{const s=Math.sqrt(1+k-a-e)*2;q[3]=(b-d)/s;q[0]=(g+c)/s;q[1]=(h+f)/s;q[2]=s/4}}
  qToBasis(){const[x,y,z,w]=this.q,L=this.L,U=this.U,F=this.F;L[0]=1-2*(y*y+z*z);L[1]=2*(x*y+z*w);L[2]=2*(x*z-y*w);U[0]=2*(x*y-z*w);U[1]=1-2*(x*x+z*z);U[2]=2*(y*z+x*w);F[0]=2*(x*z+y*w);F[1]=2*(y*z-x*w);F[2]=1-2*(x*x+y*y)}
  locate(){const t=this.t,p=this.pos,d=i=>(t.p[i*3]-p[0])**2+(t.p[i*3+1]-p[1])**2+(t.p[i*3+2]-p[2])**2;let i=this.i,b=d(i);
    while(i<t.n-2){const e=d(i+1);if(e<b){b=e;i++}else break}while(i>0){const e=d(i-1);if(e<b){b=e;i--}else break}this.i=i}
  surf(x,y,z,s=this.sf){const t=this.t,P=t.p,TT=t.T;let j=this.i,a=0;
    for(let g=0;g<5;g++){const o=j*3;a=((x-P[o])*TT[o]+(y-P[o+1])*TT[o+1]+(z-P[o+2])*TT[o+2])/t.sl[j];const m=Math.floor(a);if(!m)break;const q=clamp(j+m,0,t.n-2);if(q===j)break;j=q}
    a=clamp(a,0,1);const o=j*3,e=o+3,l=t.sl[j],a2=a*a,a3=a2*a,h0=2*a3-3*a2+1,h1=(a3-2*a2+a)*l,h2=3*a2-2*a3,h3=(a3-a2)*l,U=s.U,L=s.L,T=s.T;let n=0,q=0;
    for(let k=0;k<3;k++){U[k]=t.U[o+k]+(t.U[e+k]-t.U[o+k])*a;L[k]=t.L[o+k]+(t.L[e+k]-t.L[o+k])*a;T[k]=TT[o+k]+(TT[e+k]-TT[o+k])*a;n+=U[k]*U[k];q+=L[k]*L[k]}
    n=1/Math.sqrt(n);q=1/Math.sqrt(q);let h=0,w=0;for(let k=0;k<3;k++){U[k]*=n;L[k]*=q;const d=(k===0?x:k===1?y:z)-(P[o+k]*h0+TT[o+k]*h1+P[e+k]*h2+TT[e+k]*h3);h+=d*U[k];w+=d*L[k]}
    s.h=h;s.w=w;s.j=j;s.a=a;s.hw=t.hw[j]+(t.hw[j+1]-t.hw[j])*a;s.f=t.f[j];return s}
  // sideways acceleration the tires can give right now, and the yaw rate that uses all of it
  rmax(){const v=Math.max(3,Math.abs(this.vF));return Math.min(.9*K.mu*this.grip*(1-.2*ss(48,95,v))/v,v/K.rmin)}
  step(I){
    const h=H,{pos,vel,w,F,U,L,t,comp,load,slip}=this,m=K.m;this.locate();FO[0]=0;FO[1]=-GRAV*m;FO[2]=0;TQ.fill(0);
    const vF=vel[0]*F[0]+vel[1]*F[1]+vel[2]*F[2],sp=Math.hypot(vel[0],vel[1],vel[2]);this.speed=sp;this.vF=vF;
    const vl=vel[0]*L[0]+vel[1]*L[1]+vel[2]*L[2],yr=w[0]*U[0]+w[1]*U[1]+w[2]*U[2],vv=Math.max(Math.abs(vF),5);
    this.gas+=clamp(I.gas-this.gas,-12*h,12*h);this.brk+=clamp(I.brake-this.brk,-14*h,14*h);
    // sliding is something you ask for: handbrake, or brake while turning
    const ask=this.n&&sp>14&&(I.hand>.3||(this.brk>.35&&Math.abs(I.steer)>.55))?1:0;this.drift+=clamp(ask-this.drift,-2.2*h,5*h);
    const rm=this.rmax(),rq=I.steer*rm*(1+.42*this.drift)*(vF<-.5?-1:1);
    const flow=Math.atan2(vl+K.zf*yr,vv),geo=Math.atan((K.zf-K.zr)*rq/vv),want=clamp(vF>4?flow*.9+I.steer*.105:geo,-.5,.5);
    this.steer+=clamp(want-this.steer,-6*h,6*h);
    const rev=vF<2&&I.brake>.1&&!(I.gas>.1),down=K.cl*vF*vF;let n=0,bst=0,slide=0,NN=0;this.scrape=0;
    const g0=this.surf(pos[0],pos[1],pos[2],this.s0),lip=(t.f[Math.min(t.n-1,this.i+4+Math.round(sp*.05))]|t.f[this.i])&VOID,gU=g0.U,up0=gU[0]*U[0]+gU[1]*U[1]+gU[2]*U[2];
    const glue=!lip&&up0>.6&&Math.abs(g0.w)<g0.hw+.3&&g0.h>.15&&g0.h<1.5?1-Math.max(0,(g0.h-.6)/.9):0,cs=Math.cos(this.steer),sn=Math.sin(this.steer);
    const add=(fx,fy,fz,rx,ry,rz)=>{FO[0]+=fx;FO[1]+=fy;FO[2]+=fz;TQ[0]+=ry*fz-rz*fy;TQ[1]+=rz*fx-rx*fz;TQ[2]+=rx*fy-ry*fx};
    for(let k=0;k<4;k++){const lx=k%2?-K.xw:K.xw,lz=k<2?K.zf:K.zr,rx=L[0]*lx+F[0]*lz,ry=L[1]*lx+F[1]*lz,rz=L[2]*lx+F[2]*lz;
      const s=this.surf(pos[0]+rx,pos[1]+ry,pos[2]+rz,this.sw[k]),N3=s.U,up=N3[0]*U[0]+N3[1]*U[1]+N3[2]*U[2],cmp=K.rest-s.h/Math.max(.35,up);
      load[k]=0;slip[k]=0;s.on=false;
      if(cmp<=-.12*glue||up<.35||s.h<-1.3||(s.f&VOID)||Math.abs(s.w)>s.hw+.25){comp[k]=Math.max(-.07,comp[k]-1.3*h);continue}
      n++;s.on=true;if(s.f&BOOST)bst=1;comp[k]=clamp(cmp,-.07,K.maxc+.02);
      const vx=vel[0]+w[1]*rz-w[2]*ry,vy=vel[1]+w[2]*rx-w[0]*rz,vz=vel[2]+w[0]*ry-w[1]*rx,vn=vx*N3[0]+vy*N3[1]+vz*N3[2];
      if(cmp>K.maxc)this.scrape=Math.max(this.scrape,cmp-K.maxc+.004);
      const N=clamp(cmp>0?K.k*Math.min(cmp,K.maxc)-K.c*vn:0,0,4e4),Ng=Math.max(N,glue*(2200+down*.22));load[k]=N;NN+=Ng;
      let fx=F[0],fy=F[1],fz=F[2];if(k<2){fx=F[0]*cs+L[0]*sn;fy=F[1]*cs+L[1]*sn;fz=F[2]*cs+L[2]*sn}
      const d=fx*N3[0]+fy*N3[1]+fz*N3[2];fx-=d*N3[0];fy-=d*N3[1];fz-=d*N3[2];const q=1/Math.hypot(fx,fy,fz);fx*=q;fy*=q;fz*=q;
      const gx=N3[1]*fz-N3[2]*fy,gy=N3[2]*fx-N3[0]*fz,gz=N3[0]*fy-N3[1]*fx,vf=vx*fx+vy*fy+vz*fz,vs=vx*gx+vy*gy+vz*gz,al=Math.atan2(vs,Math.max(Math.abs(vf),4));
      const cap=K.mu*Ng*(k>1?1-.4*this.drift:1);
      let X=0;if(k>1)X+=Math.min(.5*this.gas*Math.min(K.F,K.P/Math.max(8,vf)),cap*.9*Math.max(.25,Math.sqrt(Math.max(0,1-(al/.2)**2))));
      if(rev)X=k>1?-2800*(vf>-10):0;else X-=this.brk*(K.brake+1.2*down)*(k<2?.28:.22)*Math.tanh(vf*.6)*(1-.55*this.drift);
      if(I.hand>.3&&k>1)X-=cap*.22*Math.tanh(vf*.5);
      X=clamp(X,-.9*cap,.9*cap);
      const Y=-Math.sqrt(cap*cap-X*X)*Math.sin((k<2?K.C:K.Cr)*Math.atan((k<2?K.B:K.Br)*al));
      slip[k]=Math.abs(al)*Math.min(1,sp/12);slide=Math.max(slide,slip[k]);
      add(X*fx+Y*gx,X*fy+Y*gy,X*fz+Y*gz,rx-U[0]*.1,ry-U[1]*.1,rz-U[2]*.1);add(N3[0]*N,N3[1]*N,N3[2]*N,rx,ry,rz)}
    this.n=n;this.slide=slide;const a0=this.air;this.air=n?0:this.air+h;
    if(n)this.grip+=(clamp(NN/m,8,75)-this.grip)*Math.min(1,14*h);
    const dr=K.cd*sp;for(let a=0;a<3;a++)FO[a]-=dr*vel[a];
    {const g=Math.max(n/4,glue)*down+(g0.h>.44?glue*m*22:0);if(g>0)for(let a=0;a<3;a++)FO[a]-=(n>2?U[a]:gU[a])*g}
    this.boost=bst?Math.min(1,this.boost+8*h):Math.max(0,this.boost-1.6*h);
    if(this.boost>0&&sp<118)for(let a=0;a<3;a++)FO[a]+=F[a]*K.boost*m*this.boost;
    WB[0]=w[0]*L[0]+w[1]*L[1]+w[2]*L[2];WB[1]=yr;WB[2]=w[0]*F[0]+w[1]*F[1]+w[2]*F[2];
    BT[0]=TQ[0]*L[0]+TQ[1]*L[1]+TQ[2]*L[2];BT[1]=TQ[0]*U[0]+TQ[1]*U[1]+TQ[2]*U[2];BT[2]=TQ[0]*F[0]+TQ[1]*F[1]+TQ[2]*F[2];
    if(n){ // turn rate follows the input; the tires then drag the car's path round behind it
      const beta=Math.atan2(vl,Math.max(6,Math.abs(vF))),lim=.1+.38*this.drift,over=Math.sign(beta)*Math.max(0,Math.abs(beta)-lim),on=ss(1,8,Math.abs(vF))*Math.min(1,n/2);
      WB[1]+=clamp((rq+over*7-yr)*16,-34,34)*on*h;BT[1]*=1-.75*on;
      WB[0]-=WB[0]*2.5*h;WB[2]-=WB[2]*3.5*h}
    else{ // in the air: brake freezes rotation, otherwise the car lines itself up with its flight path and the road below
      const s=g0,hold=I.brake>.3?9:1.8;
      if(s.h>-1&&Math.abs(s.w)>2.5&&Math.abs(s.w)<16&&I.help){const a=-Math.sign(s.w)*Math.min(9,(Math.abs(s.w)-2.5)*2.4),lv=vel[0]*s.L[0]+vel[1]*s.L[1]+vel[2]*s.L[2];for(let k=0;k<3;k++)FO[k]+=s.L[k]*(a-lv*.9)*m}
      for(let a=0;a<3;a++)WB[a]-=WB[a]*hold*h;
      const ex=U[1]*gU[2]-U[2]*gU[1],ey=U[2]*gU[0]-U[0]*gU[2],ez=U[0]*gU[1]-U[1]*gU[0];WB[2]+=(ex*F[0]+ey*F[1]+ez*F[2])*16*h;
      const near=1-ss(1,5,s.h),pitch=ex*L[0]+ey*L[1]+ez*L[2];WB[0]+=pitch*10*near*h;
      if(sp>15){const vu=(vel[0]*U[0]+vel[1]*U[1]+vel[2]*U[2])/sp;WB[0]-=vu*9*(1-near)*h;WB[1]+=vl/sp*5*h}
      WB[1]+=I.steer*1.2*h}
    for(let a=0;a<3;a++)WB[a]=clamp(WB[a]+BT[a]/K.I[a]*h,-7,7);
    for(let a=0;a<3;a++){vel[a]+=FO[a]/m*h;w[a]=L[a]*WB[0]+U[a]*WB[1]+F[a]*WB[2]}
    this.walls();
    const q=this.q,[x,y,z,o]=q,e=.5*h;for(let a=0;a<3;a++)pos[a]+=vel[a]*h;
    q[0]+=e*(w[0]*o+w[1]*z-w[2]*y);q[1]+=e*(w[1]*o+w[2]*x-w[0]*z);q[2]+=e*(w[2]*o+w[0]*y-w[1]*x);q[3]+=e*(-w[0]*x-w[1]*y-w[2]*z);
    const l=1/Math.hypot(q[0],q[1],q[2],q[3]);for(let a=0;a<4;a++)q[a]*=l;this.qToBasis();
    this.solid(a0);
    this.time+=h;
    if(this.next<t.cps.length&&this.i>=t.cps[this.next]){this.splits.push(this.time);this.next++;this.event='cp';this.save={i:t.cps[this.next-1],v:Math.max(30,sp*.85)}}
    if(!this.done&&this.i>=t.finish&&this.next>=t.cps.length){this.done=true;this.final=this.time;this.event='finish'}
    const s=this.s0,up=U[0]*s.U[0]+U[1]*s.U[1]+U[2]*s.U[2],fwd=F[0]*s.T[0]+F[1]*s.T[1]+F[2]*s.T[2];this.flip=(up<.3&&s.h<1.2)||(n&&fwd<-.55)?this.flip+h:0;
    if(s.h<-14||pos[1]<.35||this.flip>1.2||(this.air>.5&&s.h<-1&&(this.gc=(this.gc||0)+1)%10===0&&pos[1]<t.ground(pos[0],pos[2])+.4)||this.i>=t.n-4)this.dead=1;
  }
  // hard limit: a wheel can never go through the road, whatever the springs say
  solid(){const{pos,vel,w,F,U,L,t,comp}=this,m=K.m;
    for(let it=0;it<2;it++)for(let k=0;k<4;k++){const lx=k%2?-K.xw:K.xw,lz=k<2?K.zf:K.zr,rx=L[0]*lx+F[0]*lz,ry=L[1]*lx+F[1]*lz,rz=L[2]*lx+F[2]*lz,s=this.surf(pos[0]+rx,pos[1]+ry,pos[2]+rz,this.sw[k]);
      const N=s.U,up=N[0]*U[0]+N[1]*U[1]+N[2]*U[2];if(up<.2||s.h<-1.6||(s.f&VOID)||Math.abs(s.w)>s.hw+.2)continue;
      const pen=(K.rest-K.maxc)*Math.max(.35,up)-s.h;if(pen<=0){if(s.on)comp[k]=clamp(K.rest-s.h/up,-.07,K.maxc);continue}
      const cx=ry*N[2]-rz*N[1],cy=rz*N[0]-rx*N[2],cz=rx*N[1]-ry*N[0],ca=(cx*L[0]+cy*L[1]+cz*L[2]),cb=(cx*F[0]+cy*F[1]+cz*F[2]),inv=1/m+ca*ca/K.I[0]+cb*cb/K.I[2];
      const vn=(vel[0]+w[1]*rz-w[2]*ry)*N[0]+(vel[1]+w[2]*rx-w[0]*rz)*N[1]+(vel[2]+w[0]*ry-w[1]*rx)*N[2];
      if(vn<0){const j=-vn/inv;for(let a=0;a<3;a++){vel[a]+=N[a]*j/m;w[a]+=L[a]*ca*j/K.I[0]+F[a]*cb*j/K.I[2]}}
      for(let a=0;a<3;a++)pos[a]+=N[a]*pen*.7;comp[k]=K.maxc}}
  walls(){const{pos,vel,w,F,U,L,t}=this;this.hitF*=.97;let best=0,bs=null,sd=0;
    for(let k=0;k<4;k++){const lx=k%2?-.95:.95,lz=k<2?2.5:-2.15,s=this.surf(pos[0]+L[0]*lx+F[0]*lz,pos[1]+L[1]*lx+F[1]*lz,pos[2]+L[2]*lx+F[2]*lz,this.sf),g=Math.sign(s.w),pen=Math.abs(s.w)-(s.hw-.06);
      if(pen<=best||pen>1.8||s.h<-.7||s.h>1.35||(s.f&VOID)||!(s.f&(g>0?WALL_L:WALL_R)))continue;best=pen;sd=g;bs=bs||[0,0,0,0,0,0,0];for(let a=0;a<3;a++){bs[a]=-g*s.L[a];bs[a+3]=s.T[a]}bs[6]=lz;this.hitP=[pos[0]+L[0]*lx+F[0]*lz,pos[1]+L[1]*lx+F[1]*lz,pos[2]+L[2]*lx+F[2]*lz]}
    if(!best)return;const vn=vel[0]*bs[0]+vel[1]*bs[1]+vel[2]*bs[2];for(let a=0;a<3;a++)pos[a]+=bs[a]*best;
    // turn the nose along the wall so you slide off it instead of bouncing or sticking
    const yaw=Math.atan2(bs[3]*L[0]+bs[4]*L[1]+bs[5]*L[2],bs[3]*F[0]+bs[4]*F[1]+bs[5]*F[2]);
    if(Math.abs(yaw)<1.3&&Math.sign(yaw)*sd<0){const yr=w[0]*U[0]+w[1]*U[1]+w[2]*U[2],d=clamp(yaw*7,-3,3)-yr;for(let a=0;a<3;a++)w[a]+=U[a]*d*.35}
    if(vn<0){const f=1-Math.min(.3,.011*-vn);for(let a=0;a<3;a++)vel[a]=(vel[a]-bs[a]*vn*1.08)*f;if(-vn>1.2)this.hitF=Math.max(this.hitF,Math.min(1,-vn/14+.12))}}
  respawn(){const s=this.save;if(s)this.place(s.i,s.v);else this.place(this.t.start,0)}
}

// ---------- the driver behind the author ghost ----------
export const BOT={bay:[.78,.18,.9,24,3.6],harbor:[.78,.22,.9,24,3.6],mesa:[.78,.18,.9,24,3.6]};
export function racingLine(t,B=BOT[t.def.id]){
  const D=5,n=Math.floor((t.n-1)/D)+1,o=new Float64Array(n),x=new Float64Array(n*3),lim=new Float64Array(n);
  for(let i=0;i<n;i++){const j=i*D;lim[i]=(t.f[j]&(32|1))||j<30?0:Math.max(0,t.hw[j]-B[4])}
  for(let i=1;i<n-1;i++)if(!lim[i])for(const q of[1,2,3,4])for(const k of[i-q,i+q])if(lim[k]>q*1.1)lim[k]=q*1.1;
  const set=i=>{for(let a=0;a<3;a++)x[i*3+a]=t.p[i*D*3+a]+o[i]*t.L[i*D*3+a]};for(let i=0;i<n;i++)set(i);
  for(let s=0;s<2500;s++)for(let i=2;i<n-2;i++){let g=0;for(let a=0;a<3;a++){const e=i*3+a;g+=(x[e-6]-4*x[e-3]+6*x[e]-4*x[e+3]+x[e+6])*t.L[i*D*3+a]}o[i]=clamp(o[i]-1.5*g/6,-lim[i],lim[i]);set(i)}
  const P=new Float64Array(t.n*3),off=new Float64Array(t.n);for(let i=0;i<t.n;i++){const a=Math.min(n-2,Math.floor(i/D)),f=clamp(i/D-a,0,1),w=off[i]=o[a]+(o[a+1]-o[a])*f;for(let k=0;k<3;k++)P[i*3+k]=t.p[i*3+k]+w*t.L[i*3+k]}
  // corner speed from curvature split into the part that loads the car and the part tires must hold
  const v=new Float64Array(t.n).fill(110),q=8,seg=new Float64Array(t.n).fill(1);
  for(let i=q;i<t.n-q;i++){if(t.f[i]&1)continue;const a=(i-q)*3,b=i*3,c=(i+q)*3,d1=[],d2=[];for(let k=0;k<3;k++){d1.push(P[b+k]-P[a+k]);d2.push(P[c+k]-P[b+k])}const l1=Math.hypot(...d1),l2=Math.hypot(...d2);let kl=0,kn=0;for(let k=0;k<3;k++){const c2=(d2[k]/l2-d1[k]/l1)/((l1+l2)/2);kl+=c2*t.L[b+k];kn+=c2*t.U[b+k]}seg[i]=l2/q;
    const gl=-GRAV*t.L[b+1],gn=GRAV*t.U[b+1];for(let u=110;u>15;u-=1){const N=gn+(kn+K.cl/K.m)*u*u;if(Math.abs(kl*u*u-gl)<K.mu*B[0]*Math.max(0,N)||(Math.abs(kl)<.0025)){v[i]=u;break}v[i]=u}}
  for(let i=t.n-2;i>=0;i--)if(!(t.f[i]&1))v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*seg[i]*B[3]));else v[i]=v[i+1];
  return{P,v,off,B}}
export function drive(car,ln,I){const t=car.t,p=car.pos,sp=Math.max(6,car.speed||6),B=ln.B,Ld=6+sp*B[1],j=Math.min(t.n-1,car.i+Math.round(Ld));
  const d=[ln.P[j*3]-p[0],ln.P[j*3+1]-p[1],ln.P[j*3+2]-p[2]],x=d[0]*car.L[0]+d[1]*car.L[1]+d[2]*car.L[2],z=d[0]*car.F[0]+d[1]*car.F[1]+d[2]*car.F[2];
  const vl=car.vel[0]*car.L[0]+car.vel[1]*car.L[1]+car.vel[2]*car.L[2],a=Math.atan2(x,z)-Math.atan2(vl,Math.max(5,car.vF||5))*.6;
  I.steer=clamp(2*sp*Math.sin(a)/Ld*B[2]/car.rmax(),-1,1);
  const v=ln.v[Math.min(t.n-1,car.i+3)];I.gas=sp<v?1:0;I.brake=sp>v+1.5?clamp((sp-v)/7,.15,1):0;if(Math.abs(I.steer)>.5)I.brake=Math.min(I.brake,.34);I.hand=0;return I}
export function authorRun(t,B){const ln=racingLine(t,B),c=new Car(t),I={steer:0,gas:0,brake:0,hand:0},fr=[];let n=0,deaths=0,hits=0,ph=0;
  while(!c.done&&n<240*120){if(n%8===0)rec(fr,c);drive(c,ln,I);c.step(I);if((c.hitF||0)>ph+.03)hits++;ph=c.hitF||0;if(c.dead){deaths++;c.respawn();if(deaths>12)break}n++}
  rec(fr,c);return{time:c.final||null,splits:c.splits,fr,deaths,hits,ln}}
export const rec=(fr,c)=>{for(const v of c.pos)fr.push(Math.round(v*100)/100);for(const v of c.q)fr.push(Math.round(v*1e4)/1e4)};
// Turns raw keys or stick into car input. Keys ramp in over about a tenth of a second.
// "help" only acts while you are not steering: it holds the car parallel to the road.
export function pilot(c,raw,I,help){const h=H,t=c.t,sp=Math.max(5,c.speed||5),g=raw.steer,s=I.k||0;
  if(raw.digital){const r=(g===0||g*s<0)?13:4.2+34/(sp*.45+5);I.k=s+clamp(g-s,-r*h,r*h)}else I.k=s+(g-s)*Math.min(1,38*h);
  let u=I.k;
  if(help&&c.n&&Math.abs(g)<.05&&sp>12){const j=Math.min(t.n-1,c.i+Math.round(4+sp*.12))*3,x=t.T[j]*c.L[0]+t.T[j+1]*c.L[1]+t.T[j+2]*c.L[2],z=t.T[j]*c.F[0]+t.T[j+1]*c.F[1]+t.T[j+2]*c.F[2];
    I.a=(I.a||0)+(clamp(Math.atan2(x,z)*3.2/c.rmax(),-.6,.6)-(I.a||0))*Math.min(1,7*h)}else I.a=(I.a||0)*(1-Math.min(1,16*h));
  I.steer=clamp(u+I.a,-1,1);I.gas=raw.gas;I.brake=raw.brake;I.hand=raw.hand;I.help=help;return I}
