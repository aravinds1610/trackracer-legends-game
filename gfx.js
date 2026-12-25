// Shared shading: baked path-traced light (lightmap, light volume), screen-space ray-marched reflections, sun-tinted fog.
import * as THREE from 'three';
export const U={tLM:{value:null},tSV:{value:null},tVol:{value:null},vMin:{value:new THREE.Vector3},vInv:{value:new THREE.Vector3},vDim:{value:new THREE.Vector3(1,1,1)},gi:{value:1},skyE:{value:2},shC:{value:new THREE.Vector4(0,0,0,100)},
 tHist:{value:null},pPV:{value:new THREE.Matrix4},pV:{value:new THREE.Matrix4},ssrK:{value:0},time:{value:0},AC:{value:Array.from({length:6},()=>new THREE.Vector3(1,1,1))},carSun:{value:1},tCube:{value:null},cubeK:{value:1},
 carM:{value:new THREE.Matrix4},carC:{value:new THREE.Color(0,0,0)},carOn:{value:0},wet:{value:0},hTex:{value:new THREE.Vector2(1,1)}};
let MOOD='x';export const mood=k=>{MOOD=k};
THREE.Material.prototype.customProgramCacheKey=function(){return this.onBeforeCompile.toString()+(this.userData.key||'')+MOOD};
const C=THREE.ShaderChunk;
C.lights_fragment_begin=C.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;\s*#endif)/,'$1\n\t\tdirectLight.color *= gSun;');
if(!C.lights_fragment_begin.includes('gSun'))console.warn('sun patch missing');
C.common+='\nfloat gSun=1.;\nfloat sat(float x){return clamp(x,0.,1.);}\nfloat lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}\n';
const lin=c=>{const k=Array.isArray(c)?c:new THREE.Color(c).toArray();return`vec3(${k.map(v=>(+v).toFixed(5)).join(',')})`};
export const vec=a=>{const v=new THREE.Vector3(...a).normalize();return`vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`};
export function setFog(m){
  C.fog_pars_vertex='#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';C.fog_vertex='#ifdef USE_FOG\nvFogV=mvPosition.xyz;\n#endif';
  C.fog_pars_fragment='#ifdef USE_FOG\nuniform vec3 fogColor;varying vec3 vFogV;\nuniform float fogDensity;\n#endif';
  C.fog_fragment=`#ifdef USE_FOG
  {float fd=length(vFogV);vec3 fw=(vec4(vFogV/fd,0.)*viewMatrix).xyz;float hy=max(0.,cameraPosition.y+fw.y*fd*.5);
  float ff=1.-exp(-fogDensity*fd*exp(-hy*${m.hk.toFixed(4)})*(1.+fd*.0005));vec3 fc=mix(fogColor,${lin(m.sunFog)},pow(max(dot(fw,${vec(m.sun)}),0.),6.)*.8);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,clamp(ff,0.,1.));}
  #endif`}
export {lin};
const VOL=`uniform highp sampler3D tVol;uniform vec3 vMin,vInv,vDim;
vec3 volS(vec3 p,float k){return texture(tVol,vec3(p.xy,(k+clamp(p.z*vDim.z,.5,vDim.z-.5)/vDim.z)/7.)).rgb;}
vec3 volE(vec3 w,vec3 n){vec3 p=clamp((w.xzy-vMin)*vInv,vec3(.004),vec3(.996)),q=n*n;return volS(p,n.x>0.?0.:1.)*q.x+volS(p,n.y>0.?2.:3.)*q.y+volS(p,n.z>0.?4.:5.)*q.z;}
float volSun(vec3 w){return volS(clamp((w.xzy-vMin)*vInv,vec3(.004),vec3(.996)),6.).r;}`;
const SSR=`uniform sampler2D tHist;uniform mat4 pPV,pV;uniform float ssrK;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
// march the reflected ray through last frame's depth; a hit returns the colour that was there
vec4 ssr(vec3 w,vec3 r,float rough,float maxD){if(ssrK<.5)return vec4(0.);float j=ign(gl_FragCoord.xy),t=.12+.25*j,dt=.35;vec3 p;vec2 u=vec2(0.);float hit=0.,pt=0.;
 for(int i=0;i<26;i++){p=w+r*t;vec4 c=pPV*vec4(p,1.);if(c.w<.1)break;u=c.xy/c.w*.5+.5;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)break;float z=textureLod(tHist,u,0.).a,d=-(pV*vec4(p,1.)).z-z;
  if(d>0.&&d<dt*1.6+.35){float a=pt,b=t;for(int k=0;k<5;k++){float m=(a+b)*.5;p=w+r*m;c=pPV*vec4(p,1.);u=c.xy/c.w*.5+.5;d=-(pV*vec4(p,1.)).z-textureLod(tHist,u,0.).a;if(d>0.)b=m;else a=m;}hit=1.;t=b;break;}
  pt=t;t+=dt;dt*=1.2;if(t>maxD)break;}
 if(hit<.5)return vec4(0.);vec2 e=smoothstep(vec2(0.),vec2(.1),u)*smoothstep(vec2(0.),vec2(.1),1.-u);
 return vec4(min(textureLod(tHist,u,clamp(log2(1.+rough*t*26.),0.,6.)).rgb,vec3(24.)),e.x*e.y*(1.-smoothstep(maxD*.6,maxD,t)));}`;
// soft shade and coloured bounce from the car onto whatever is next to it, traced against a box
const CARAO=`uniform mat4 carM;uniform vec3 carC;uniform float carOn;
float boxOcc(vec3 p,vec3 n,vec3 b){vec3 q=max(abs(p)-b,0.);float d=length(q);vec3 c=clamp(p,-b,b)-p;float l=length(c)+.001;return sat(dot(n,c/l)*.75+.25)*exp(-d*2.1);}
float carShade(vec3 w,vec3 n){if(carOn<.5)return 0.;vec3 p=(carM*vec4(w,1.)).xyz;if(dot(p,p)>36.)return 0.;vec3 m=mat3(carM)*n;p.y-=.36;float a=boxOcc(p-vec3(0.,0.,.2),m,vec3(.42,.2,2.1));a=max(a,boxOcc(p-vec3(0.,-.02,-1.6),m,vec3(.88,.26,.3)));a=max(a,boxOcc(p-vec3(0.,-.02,1.75),m,vec3(.88,.26,.3)));return a;}`;
export const TBN=`mat3 tbnOf(vec3 p,vec3 n,vec2 uv){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 pb=cross(b,n),pa=cross(n,a),T=pb*c.x+pa*d.x,B=pb*c.y+pa*d.y;float m=max(dot(T,T),dot(B,B));float s=m==0.?0.:inversesqrt(m);return mat3(T*s,B*s,n);}
vec3 nrm(vec3 t,float k){vec2 a=(t.xy*2.-1.)*k;return vec3(a,sqrt(max(.05,1.-dot(a,a))));}`;
// o.lm: use the lightmap; o.ssr: reflect the scene; o.car: car lit by the light probes along the track
export function lit(mat,o={}){const prev=o.patch;mat.userData.key='lit'+JSON.stringify([!!o.lm,!!o.ssr,!!o.car,o.k||'']);
  mat.onBeforeCompile=s=>{Object.assign(s.uniforms,U,o.uniforms||{});const V0=o.lm?'attribute vec2 uvL;varying vec2 vLM;':'';
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;'+V0+(o.vpars||'')).replace('#include <project_vertex>','#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvWP=(modelMatrix*q).xyz;}'+(o.lm?'vLM=uvL;':'')).replace('#include <begin_vertex>','#include <begin_vertex>\n'+(o.vert||''));
    let f=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;uniform float gi,skyE,time,wet;uniform vec4 shC;'+(o.lm?'varying vec2 vLM;uniform sampler2D tLM,tSV;':'')+VOL+(o.ssr?SSR:'')+(o.car?'uniform vec3 AC[6];uniform float carSun,cubeK;':CARAO)+TBN+(o.pars||''));
    f=f.replace('#include <lights_fragment_begin>',`{float sd=length(vWP-shC.xyz);float bk=${o.car?'carSun':o.lm?'texture2D(tSV,vLM).r':'volSun(vWP+vec3(0.,1.,0.))'};${o.car?'gSun=bk;':'gSun=mix(1.,bk,smoothstep(shC.w*.8,shC.w,sd));'}}\n#include <lights_fragment_begin>`);
    f=f.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
    {vec3 wn=inverseTransformDirection(normal,viewMatrix),wg=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
     ${o.car?'vec3 q=wn*wn;vec3 E=(wn.x>0.?AC[0]:AC[1])*q.x+(wn.y>0.?AC[2]:AC[3])*q.y+(wn.z>0.?AC[4]:AC[5])*q.z;':o.lm?'vec3 E=texture2D(tLM,vLM).rgb;E*=clamp(1.+(wn.y-wg.y)*1.1+dot(wn-wg,normalize(vec3(.3,.2,.5)))*.35,.35,1.7);':'vec3 E=volE(vWP+wg*'+(o.off||'.7')+',wn);'}
     float cs=0.;${o.car?'':'cs=carShade(vWP,wn);'}
     E*=gi;vec3 kd=BRDF_Lambert(material.diffuseColor);reflectedLight.indirectDiffuse=E*kd*(1.-cs*.92)${o.car?'':'+carC*cs*(1.-cs)*.5*kd'};${o.trans?'reflectedLight.indirectDiffuse+=volE(vWP,-wn)*gi*kd*'+o.trans+';':''}
     float so=sat(lum(E)/skyE*1.25);so=mix(so,1.,${o.car?'.0':'.04'});reflectedLight.indirectSpecular*=${o.car?'mix(1.,.35+.65*so,.6)':'so*(1.-cs*.8)'};
     #ifdef USE_CLEARCOAT
     ${o.car?'':'clearcoatSpecularIndirect*=so;'}
     #endif
     ${o.ssr?`if(material.roughness<.52){vec3 vd=normalize(vWP-cameraPosition),rr=reflect(vd,normalize(mix(wg,wn,${o.ssrN||'.5'})));if(dot(rr,wg)>0.02){vec4 h=ssr(vWP+wg*.03,rr,material.roughness,${o.ssrD||'70.'});h.a*=smoothstep(.52,.34,material.roughness);
      reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,h.rgb*EnvironmentBRDF(normal,normalize(vViewPosition),material.specularColor,material.specularF90,material.roughness),h.a);}}`:''}
    }`);
    if(o.car)f=f.replace('#include <envmap_physical_pars_fragment>',`uniform samplerCube tCube;
     vec3 getIBLIrradiance(const in vec3 n){return vec3(0.);}
     vec3 getIBLRadiance(const in vec3 v,const in vec3 n,const in float r){vec3 q=reflect(-v,n);q=normalize(mix(q,n,r*r));q=inverseTransformDirection(q,viewMatrix);return textureLod(tCube,q,r*6.5).rgb*cubeK;}`);
    for(const[a,b]of o.frag||[]){if(!f.includes(a))console.warn('patch miss',a);f=f.replace(a,b)}
    s.fragmentShader=f;s.glslVersion=s.glslVersion;prev&&prev(s)};
  return mat}
export const rgb9e5=(buf,w,h,d)=>{const a=new Uint32Array(buf);const t=d?new THREE.Data3DTexture(a,w,h,d):new THREE.DataTexture(a,w,h);t.format=THREE.RGBFormat;t.type=THREE.UnsignedInt5999Type;t.internalFormat='RGB9_E5';t.minFilter=t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=t.wrapR=THREE.ClampToEdgeWrapping;t.generateMipmaps=false;t.unpackAlignment=4;t.needsUpdate=true;return t};
const u5=v=>{const e=Math.pow(2,(v>>>27)-24);return[(v&511)*e,(v>>>9&511)*e,(v>>>18&511)*e]};export {u5};

// ---------- frame pipeline ----------
export class Pipe{
  constructor(R){this.R=R;const o={type:THREE.HalfFloatType,format:THREE.RGBAFormat};this.main=new THREE.WebGLRenderTarget(4,4,{...o,samples:globalThis.__ms??4,depthTexture:new THREE.DepthTexture(4,4,THREE.UnsignedIntType)});
    this.hist=new THREE.WebGLRenderTarget(4,4,{...o,depthBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter});
    this.b=Array.from({length:6},()=>new THREE.WebGLRenderTarget(4,4,{...o,depthBuffer:false}));this.q=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3)));this.q.frustumCulled=false;this.cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.s=new THREE.Scene();this.s.add(this.q);
    const vs='varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',M=(uniforms,fs)=>new THREE.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs,depthTest:false,depthWrite:false,toneMapped:false});
    this.mHist=M({c:{value:null},d:{value:null},n:{value:.1},f:{value:100}},'varying vec2 u;uniform sampler2D c,d;uniform float n,f;void main(){float z=texture2D(d,u).r*2.-1.;float v=2.*n*f/(f+n-z*(f-n));gl_FragColor=vec4(min(texture2D(c,u).rgb,vec3(40.)),v);}');
    this.mDown=M({c:{value:null},p:{value:new THREE.Vector2},first:{value:0},th:{value:1}},`varying vec2 u;uniform sampler2D c;uniform vec2 p;uniform float first,th;vec3 s(float x,float y){vec3 k=texture2D(c,u+p*vec2(x,y)).rgb;if(first>.5){float l=max(k.r,max(k.g,k.b));k*=max(0.,l-th)/max(l,.001);k/=1.+max(k.r,max(k.g,k.b))*.04;}return k;}
      void main(){vec3 r=s(0.,0.)*.125;r+=(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125;r+=(s(0.,-2.)+s(-2.,0.)+s(2.,0.)+s(0.,2.))*.0625;r+=(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125;gl_FragColor=vec4(max(r,0.),1.);}`);
    this.mUp=M({c:{value:null},p:{value:new THREE.Vector2},k:{value:1}},'varying vec2 u;uniform sampler2D c;uniform vec2 p;uniform float k;vec3 s(float x,float y){return texture2D(c,u+p*vec2(x,y)).rgb;}void main(){vec3 r=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.);gl_FragColor=vec4(r/16.*k,1.);}');this.mUp.blending=THREE.CustomBlending;this.mUp.blendSrc=THREE.OneFactor;this.mUp.blendDst=THREE.OneFactor;
    this.F={c:{value:null},b:{value:null},d:{value:null},blur:{value:0},sun:{value:new THREE.Vector2},ray:{value:0},rayC:{value:new THREE.Color(1,.7,.4)},asp:{value:1},ex:{value:1},bl:{value:.06},t:{value:0},sat:{value:1.06},con:{value:1.03},lift:{value:new THREE.Color(0,0,0)}};
    this.mOut=M(this.F,`varying vec2 u;uniform sampler2D c,b,d;uniform float blur,ray,asp,ex,bl,t,sat_,con;uniform vec2 sun;uniform vec3 rayC,lift;
     float n(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
     vec3 agx(vec3 v){const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=A*v;v=clamp((log2(max(v,1e-6))+12.47393)/(4.026069+12.47393),0.,1.);vec3 a=v*v,e=a*a;
      v=15.5*e*a-40.14*e*v+31.96*e-6.868*a*v+.4298*a+.1191*v-.00232;float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v,0.),vec3(1.28));v=l+(v-l)*1.32;
      const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return clamp(B*v,0.,1.);}
     void main(){vec2 q=vec2(.5,.47),e=u-q;float r=length(e*vec2(asp,1.)),j=n(gl_FragCoord.xy+t*61.);float k=blur*smoothstep(.2,1.,r);vec3 o=vec3(0.);
      if(k>.0006){for(int i=0;i<12;i++){o+=min(texture2D(c,q+e*(1.-k*(float(i)+j)/12.)).rgb,vec3(30.));}o/=12.;}else o=texture2D(c,u).rgb;
      o=mix(o,texture2D(b,u).rgb,bl);
      if(ray>.001){vec2 g=(sun-u)/26.,s=u+g*j;float a=0.,w=1.;for(int i=0;i<24;i++){float far=step(.99999,texture2D(d,clamp(s,0.,1.)).r);a+=w*far*min(lum3(texture2D(c,clamp(s,0.,1.)).rgb),4.);s+=g;w*=.94;}o+=rayC*a*ray*.011*smoothstep(1.3,.0,length((sun-u)*vec2(asp,1.)));}
      o*=1.-.3*smoothstep(.45,1.2,r);o=agx(o*ex);o=mix(vec3(dot(o,vec3(.2126,.7152,.0722))),o,1.08);o=mix(vec3(.44),o,con);o+=lift*(1.-o);gl_FragColor=vec4(o+(n(gl_FragCoord.yx+t*37.)-.5)*.011,1.);}`.replace('varying vec2 u;','varying vec2 u;float lum3(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}').replace(',sat_',''))}
  size(w,h){this.main.setSize(w,h);const a=Math.max(2,w>>1),b=Math.max(2,h>>1);this.hist.setSize(a,b);this.b.forEach((t,i)=>t.setSize(Math.max(2,w>>(i+1)),Math.max(2,h>>(i+1))));this.F.asp.value=w/h}
  pass(m,to){this.q.material=m;this.R.setRenderTarget(to);this.R.render(this.s,this.cam)}
  render(scene,cam,o){const R=this.R;R.setRenderTarget(this.main);R.render(scene,cam);
    const h=this.mHist.uniforms;h.c.value=this.main.texture;h.d.value=this.main.depthTexture;h.n.value=cam.near;h.f.value=cam.far;if(o.ssr){this.pass(this.mHist,this.hist);U.tHist.value=this.hist.texture;U.pV.value.copy(cam.matrixWorldInverse);U.pPV.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)}
    const D=this.mDown.uniforms,ac=R.autoClear;R.autoClear=false;for(let i=0;i<6;i++){const s=i?this.b[i-1]:this.main;D.c.value=s.texture;D.p.value.set(1/s.width,1/s.height);D.first.value=i?0:1;D.th.value=o.th;this.pass(this.mDown,this.b[i])}
    const P=this.mUp.uniforms;for(let i=5;i>0;i--){P.c.value=this.b[i].texture;P.p.value.set(1/this.b[i].width,1/this.b[i].height);P.k.value=.9;this.pass(this.mUp,this.b[i-1])}
    this.F.c.value=this.main.texture;this.F.b.value=this.b[0].texture;this.F.d.value=this.main.depthTexture;this.pass(this.mOut,null);R.autoClear=ac}
}
