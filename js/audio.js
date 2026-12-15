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
  splash:()=>noise(0.35,0.14,0,700),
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
  if(document.hidden){wasPlaying=!!(track&&!track.paused);if(track)track.pause();}
  else if(wasPlaying&&track&&save.settings.music>0){track.play().catch(()=>{});wasPlaying=false;}
});
window.addEventListener('pagehide',()=>{if(track)track.pause();});

export function setMusicVolume(){ if(track){track.volume=save.settings.music/100; if(save.settings.music>0&&track.paused)track.play().catch(()=>{}); if(save.settings.music===0)track.pause();} }
