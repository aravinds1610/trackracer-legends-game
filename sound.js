// Synthesised engine, wind, tire scrub and boost. Starts on the first Drive press.
export class Sound{
  constructor(){this.on=true;this.ctx=null}
  start(){if(this.ctx){this.ctx.resume?.();return}try{const C=window.AudioContext||window.webkitAudioContext;const c=this.ctx=new C(),o=this.out=c.createGain();o.gain.value=0;const comp=c.createDynamicsCompressor();o.connect(comp).connect(c.destination);
    const buf=c.createBuffer(1,c.sampleRate*2,c.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    const ns=(type,f,q)=>{const s=c.createBufferSource();s.buffer=buf;s.loop=true;const b=c.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;const g=c.createGain();g.gain.value=0;s.connect(b).connect(g).connect(o);s.start();return{b,g}};
    this.wind=ns('lowpass',500,.4);this.tire=ns('bandpass',1150,3.5);this.whoosh=ns('bandpass',700,1.2);
    const sh=c.createWaveShaper(),cv=new Float32Array(513);for(let i=0;i<513;i++){const x=i/256-1;cv[i]=Math.tanh(x*2.6)}sh.curve=cv;this.lp=c.createBiquadFilter();this.lp.type='lowpass';this.lp.Q.value=.8;this.eg=c.createGain();this.eg.gain.value=0;sh.connect(this.lp).connect(this.eg).connect(o);
    this.osc=[[1,'sawtooth',.4],[.5,'square',.22],[1.5,'sawtooth',.2],[2.01,'sawtooth',.14],[3,'triangle',.12]].map(([m,t,g])=>{const s=c.createOscillator();s.type=t;const a=c.createGain();a.gain.value=g;s.connect(a).connect(sh);s.start();return{s,m}});this.set(this.on)}catch(e){this.ctx=null}}
  set(v){this.on=v;if(this.ctx)this.out.gain.setTargetAtTime(v?.34:0,this.ctx.currentTime,.05)}
  mute(v){if(this.ctx)this.out.gain.setTargetAtTime(v||!this.on?0:.34,this.ctx.currentTime,.08)}
  beep(f,t=.12,v=.25){if(!this.ctx||!this.on)return;const c=this.ctx,s=c.createOscillator(),g=c.createGain();s.type='triangle';s.frequency.value=f;g.gain.setValueAtTime(v,c.currentTime);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+t);s.connect(g).connect(this.out);s.start();s.stop(c.currentTime+t)}
  thud(v){if(!this.ctx||!this.on)return;const c=this.ctx,s=c.createOscillator(),g=c.createGain();s.frequency.setValueAtTime(130,c.currentTime);s.frequency.exponentialRampToValueAtTime(38,c.currentTime+.16);g.gain.setValueAtTime(Math.min(.9,v),c.currentTime);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+.22);s.connect(g).connect(this.out);s.start();s.stop(c.currentTime+.25)}
  tick(rpm,gas,sp,slide,boost,air){if(!this.ctx)return;const t=this.ctx.currentTime,f=70+rpm*330;for(const o of this.osc)o.s.frequency.setTargetAtTime(f*o.m,t,.018);this.lp.frequency.setTargetAtTime(500+rpm*2400+gas*2600,t,.04);this.eg.gain.setTargetAtTime(.1+gas*.2+rpm*.05,t,.04);
    this.wind.g.gain.setTargetAtTime(Math.min(.5,(sp/95)**2*.45),t,.1);this.wind.b.frequency.setTargetAtTime(250+sp*14,t,.1);this.tire.g.gain.setTargetAtTime(air?0:Math.min(.32,Math.max(0,slide-.1)*2.4),t,.04);this.whoosh.g.gain.setTargetAtTime(boost*.5,t,.05)}
}
