import { save } from './save.js';
let ctx=null, musicTimer=null, note=0, unlocked=false;
window.addEventListener('pointerdown',()=>{unlocked=true;},{once:true});
window.addEventListener('keydown',()=>{unlocked=true;},{once:true});
const NOTES=[523,587,659,784,659,587,523,440];
function ac(){ if(!ctx) ctx=new (window.AudioContext||window.webkitAudioContext)(); if(ctx.state==='suspended') ctx.resume(); return ctx; }
function tone(freq,dur=0.12,type='sine',vol=0.15,when=0){
  if(!unlocked)return;
  try{ const c=ac(),o=c.createOscillator(),g=c.createGain(),t=c.currentTime+when;
  o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol*(save.settings.sound/100),t);
  g.gain.exponentialRampToValueAtTime(0.001,t+dur);o.connect(g).connect(c.destination);o.start(t);o.stop(t+dur);}catch(e){}
}
export const sfx={
  click:()=>tone(700,0.07,'triangle',0.12),
  coin:()=>{tone(1200,0.08,'sine',0.14);tone(1600,0.12,'sine',0.12,0.06);},
  boost:()=>tone(300,0.35,'sawtooth',0.05),
  splash:()=>tone(220,0.2,'sine',0.1),
  win:()=>[523,659,784,1046].forEach((f,i)=>tone(f,0.25,'triangle',0.16,i*0.13)),
  buy:()=>[880,1174].forEach((f,i)=>tone(f,0.15,'triangle',0.15,i*0.09)),
  error:()=>tone(180,0.2,'square',0.07),
  count:()=>tone(600,0.12,'sine',0.15),
  go:()=>tone(1000,0.35,'sine',0.18),
};
export function startMusic(){
  stopMusic();
  musicTimer=setInterval(()=>{ if(save.settings.music>0){ tone(NOTES[note%NOTES.length],0.42,'triangle',0.05*(save.settings.music/70)); note++; } },460);
}
export function stopMusic(){ if(musicTimer){clearInterval(musicTimer);musicTimer=null;} }
export function vibrate(ms=40){ if(save.settings.vibration && navigator.vibrate) navigator.vibrate(ms); }
