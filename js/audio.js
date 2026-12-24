import {SFX_ENGINE_LOOP,SFX_WATER_LOOP,SFX_SPLASH_1,SFX_SPLASH_2} from './sfx-audio.js';
const RACE_SRC={engine:SFX_ENGINE_LOOP,water:SFX_WATER_LOOP,splash:[SFX_SPLASH_1,SFX_SPLASH_2]};
import {MUSIC_RACE} from './music-race.js';
import {MUSIC_MENU} from './music-menu.js';
import { save } from './save.js';
let ctx=null, musicTimer=null, step=0, unlocked=true, mode='menu', engine=null;
window.addEventListener('pointerdown',()=>{unlocked=true;},{once:true});
window.addEventListener('keydown',()=>{unlocked=true;},{once:true});
function ac(){ if(!ctx) ctx=new (window.AudioContext||window.webkitAudioContext)(); if(ctx.state==='suspended') ctx.resume(); return ctx; }
function env(g,t,vol,dur){ g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur); }
function tone(freq,dur=0.12,type='sine',vol=0.15,when=0,slideTo=0){
  if(!unlocked)return;
  try{ const c=ac(),o=c.createOscillator(),g=c.createGain(),t=c.currentTime+when;
  o.type=type;o.frequency.setValueAtTime(freq,t);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
  env(g,t,vol*(save.settings.sound/100),dur);
  o.connect(g).connect(c.destination);o.start(t);o.stop(t+dur+0.02);}catch(e){}
}
function noise(dur,vol,when=0,freq=1200){
  if(!unlocked)return;
  try{ const c=ac(),len=c.sampleRate*dur,buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  const s=c.createBufferSource();s.buffer=buf;
  const f=c.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;f.Q.value=0.8;
  const g=c.createGain(),t=c.currentTime+when;env(g,t,vol*(save.settings.sound/100),dur);
  s.connect(f).connect(g).connect(c.destination);s.start(t);}catch(e){}
}
export const sfx={
  click:()=>tone(660,0.07,'triangle',0.12),
  coin:()=>{tone(1318,0.09,'sine',0.14);tone(1760,0.14,'sine',0.12,0.06);},
  boost:()=>{noise(0.45,0.10,0,900);tone(240,0.45,'sawtooth',0.05,0,720);},
  splash:()=>playSplash(),
  win:()=>[523,659,784,1046].forEach((f,i)=>tone(f,0.28,'triangle',0.16,i*0.13)),
  buy:()=>[880,1174].forEach((f,i)=>tone(f,0.15,'triangle',0.15,i*0.09)),
  error:()=>tone(180,0.2,'square',0.07),
  count:()=>tone(587,0.14,'square',0.11),
  go:()=>{tone(880,0.4,'square',0.13);noise(0.3,0.08,0,1000);},
};
// Music: Trap Music Pack by Janevo (free for commercial games)
let track=null; const tracks={};
export function startMusic(m='menu'){
  if(mode===m&&track&&!track.paused){track.volume=save.settings.music/100;return;}
  mode=m; if(track)track.pause();
  if(!tracks[m]){tracks[m]=new Audio(m==='race'?MUSIC_RACE:MUSIC_MENU);tracks[m].loop=true;}
  track=tracks[m]; track.volume=save.settings.music/100;
  if(unlocked&&save.settings.music>0)track.play().catch(()=>{});
}
export function stopMusic(){ if(track)track.pause(); if(musicTimer){clearInterval(musicTimer);musicTimer=null;} }
export function vibrate(ms=40){ if(save.settings.vibration && navigator.vibrate) navigator.vibrate(ms); }

let wasPlaying=false;
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){wasPlaying=!!(track&&!track.paused);if(track)track.pause();pauseRaceAudio(true);}
  else{ if(wasPlaying&&track&&save.settings.music>0)track.play().catch(()=>{}); wasPlaying=false; if(raceWant)pauseRaceAudio(false); }
});
window.addEventListener('pagehide',()=>{if(track)track.pause();});

export function setMusicVolume(){ if(track){track.volume=save.settings.music/100; if(save.settings.music>0&&track.paused)track.play().catch(()=>{}); if(save.settings.music===0)track.pause();} }

// Engine + water race audio (Step 5). CC0: engine "boat engine throaty" by kyles
// (Freesound), water/splash by rubberduck (OpenGameArt). Music slider stays
// music-only; SOUND slider + master mute cover engine/water/splash.
let raceNodes=null, raceBufs=null, raceLoading=null, raceWant=false, racePaused=false;
let raceLast={norm:0,boost:false};
const raceCur={eg:0,wg:0,er:0.72,wr:0.85};
function loadRaceBufs(){
  if(raceBufs) return Promise.resolve(raceBufs);
  if(!raceLoading){
    const c=ac();
    const load=src=>fetch(src).then(r=>r.arrayBuffer()).then(b=>c.decodeAudioData(b));
    raceLoading=Promise.all([load(RACE_SRC.engine),load(RACE_SRC.water),
      load(RACE_SRC.splash[0]),load(RACE_SRC.splash[1])])
      .then(([engine,water,s1,s2])=>{ raceBufs={engine,water,splash:[s1,s2]}; return raceBufs; })
      .catch(()=>{ raceLoading=null; return null; });
  }
  return raceLoading;
}
window.addEventListener('pointerdown',()=>{ loadRaceBufs(); },{once:true});
export function startRaceAudio(){
  raceWant=true; racePaused=false;
  try{ ac(); }catch(e){ return; }
  loadRaceBufs().then(bufs=>{
    if(!bufs||!raceWant||raceNodes) return;
    try{
      const c=ac();
      const mk=(buf,rate)=>{ const s=c.createBufferSource(); s.buffer=buf; s.loop=true;
        s.playbackRate.value=rate; const g=c.createGain(); g.gain.value=0;
        s.connect(g).connect(c.destination); s.start(); return {s,g}; };
      raceNodes={engine:mk(bufs.engine,raceCur.er),water:mk(bufs.water,raceCur.wr)};
      setRaceAudio(raceLast.norm,raceLast.boost,0.3);
    }catch(e){}
  });
}
export function stopRaceAudio(){
  raceWant=false;
  if(!raceNodes) return;
  const nodes=raceNodes; raceNodes=null; raceCur.eg=0; raceCur.wg=0;
  try{ const t=ac().currentTime;
    [nodes.engine,nodes.water].forEach(n=>{ n.g.gain.cancelScheduledValues(t);
      n.g.gain.setTargetAtTime(0,t,0.08); n.s.stop(t+0.35); });
  }catch(e){}
}
export function pauseRaceAudio(p){
  racePaused=!!p;
  if(racePaused&&raceNodes){ try{ const t=ac().currentTime;
    raceNodes.engine.g.gain.setTargetAtTime(0,t,0.05);
    raceNodes.water.g.gain.setTargetAtTime(0,t,0.05); }catch(e){} }
  else setRaceAudio(raceLast.norm,raceLast.boost,0.2);
}
export function setRaceAudio(norm,boost,dt){
  norm=Math.max(0,Math.min(1.2,norm||0)); raceLast={norm,boost:!!boost};
  if(!raceNodes) return;
  const f=(racePaused||document.hidden)?0:Math.min(1.5,save.settings.sound/50);
  const eg=Math.min(0.32,0.12+0.16*Math.min(1,norm)+(boost?0.05:0))*f;
  const wg=(0.03+0.11*Math.min(1,norm)+(boost?0.03:0))*f;
  const er=Math.min(1.75,0.72+0.83*norm+(boost?0.20:0));
  const wr=0.85+0.40*Math.min(1,norm);
  const aG=1-Math.exp(-Math.max(dt,0.001)*4), aR=1-Math.exp(-Math.max(dt,0.001)*3);
  raceCur.eg+=(eg-raceCur.eg)*aG; raceCur.wg+=(wg-raceCur.wg)*aG;
  raceCur.er+=(er-raceCur.er)*aR; raceCur.wr+=(wr-raceCur.wr)*aR;
  try{
    raceNodes.engine.g.gain.value=raceCur.eg;
    raceNodes.water.g.gain.value=raceCur.wg;
    raceNodes.engine.s.playbackRate.value=raceCur.er;
    raceNodes.water.s.playbackRate.value=raceCur.wr;
  }catch(e){}
}
function playSplash(){
  if(raceBufs&&save.settings.sound>0&&!document.hidden){
    try{ const c=ac(),s=c.createBufferSource();
      s.buffer=raceBufs.splash[Math.random()<0.5?0:1];
      s.playbackRate.value=0.95+Math.random()*0.10;
      const g=c.createGain(); g.gain.value=0.18*Math.min(1.5,save.settings.sound/50);
      s.connect(g).connect(c.destination); s.start(); return;
    }catch(e){}
  }
  noise(0.35,0.14,0,700);
}
