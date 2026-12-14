import * as THREE from 'three';
import { CONFIG } from './config.js';
import { save } from './save.js';
import { sfx, vibrate } from './audio.js';

// Smooth 3D race: spline track, delta-time, shared geo/mat, instancing, capped pixel ratio.
let renderer, scene, camera, curve, curveLen, raf=0, lastT=0;
let racers=[], coins=[], gates=[], obstacles=[], water, spray=[];
let state=null, input={left:false,right:false,boost:false};
const V=new THREE.Vector3(), V2=new THREE.Vector3(), T=new THREE.Vector3(), N=new THREE.Vector3();
const dummy=new THREE.Object3D();
let coinMesh, onHud=null, onFinish=null;

function jetSki(colorHex){
  const g=new THREE.Group();
  const mat=new THREE.MeshStandardMaterial({color:colorHex,roughness:.35,metalness:.1});
  const dark=new THREE.MeshStandardMaterial({color:0x1b2430,roughness:.6});
  const hull=new THREE.Mesh(new THREE.SphereGeometry(1,18,12),mat); hull.position.y=.32; hull.scale.set(.85,.42,1.95); g.add(hull);
  const belly=new THREE.Mesh(new THREE.SphereGeometry(1,18,10),dark); belly.position.y=.12; belly.scale.set(.8,.34,1.85); g.add(belly);
  const nose=new THREE.Mesh(new THREE.ConeGeometry(.78,1.5,4),mat); nose.rotation.x=-Math.PI/2; nose.rotation.y=Math.PI/4; nose.position.set(0,.42,2.15); nose.scale.y=1; g.add(nose);
  const seat=new THREE.Mesh(new THREE.BoxGeometry(.9,.35,1.7),dark); seat.position.set(0,.72,-.55); g.add(seat);
  const cowl=new THREE.Mesh(new THREE.BoxGeometry(1.05,.5,1.0),mat); cowl.position.set(0,.75,1.05); cowl.rotation.x=-.25; g.add(cowl);
  const bar=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,1.1,8),dark); bar.rotation.z=Math.PI/2; bar.position.set(0,1.15,.75); g.add(bar);
  // rider
  const skin=new THREE.MeshStandardMaterial({color:0xf2c49b,roughness:.7});
  const vest=new THREE.MeshStandardMaterial({color:colorHex,roughness:.6});
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.55,4,10),vest); torso.position.set(0,1.35,-.25); torso.rotation.x=.35; g.add(torso);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.34,14,12),skin); head.position.set(0,1.95,-.05); g.add(head);
  const helmet=new THREE.Mesh(new THREE.SphereGeometry(.40,14,10,0,Math.PI*2,0,Math.PI*.62),mat); helmet.position.copy(head.position); helmet.position.y+=.05; g.add(helmet);
  const stripe=new THREE.Mesh(new THREE.BoxGeometry(.16,.1,.72),new THREE.MeshStandardMaterial({color:0xffffff})); stripe.position.set(0,2.32,-.05); g.add(stripe);
  [-1,1].forEach(s=>{
    const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.13,.5,3,8),skin);
    arm.position.set(s*.42,1.35,.35); arm.rotation.x=1.1; arm.rotation.z=s*.35; g.add(arm);
    const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.15,.45,3,8),dark);
    leg.position.set(s*.45,.85,-.35); leg.rotation.x=1.25; g.add(leg);
  });
  g.traverse(o=>{ if(o.isMesh) o.castShadow=true; });
  return g;
}

function buildTrack(level,map){
  const pts=[]; const L=CONFIG.trackLength(level);
  const bends=5+(level%4);
  for(let i=0;i<=bends;i++){
    const t=i/bends;
    pts.push(new THREE.Vector3(Math.sin(t*Math.PI*(2+level%3))*(60+level*4),0,-t*L));
  }
  curve=new THREE.CatmullRomCurve3(pts,false,'catmullrom',.35);
  curveLen=curve.getLength();
  // water
  const wgeo=new THREE.PlaneGeometry(900,L+500,30,44);
  water=new THREE.Mesh(wgeo,new THREE.MeshStandardMaterial({color:map.water,roughness:.25,metalness:.05,transparent:true,opacity:.96}));
  water.rotation.x=-Math.PI/2; water.position.set(0,0,-L/2); water.receiveShadow=true; scene.add(water);
  water.userData.base=wgeo.attributes.position.array.slice();

  // lighter racing ribbon along the spline
  { const seg=140, posArr=[], idx=[];
    for(let i=0;i<=seg;i++){ const tt=i/seg; curve.getPointAt(tt,V); curve.getTangentAt(tt,T); N.set(-T.z,0,T.x);
      posArr.push(V.x-N.x*11,.06,V.z-N.z*11, V.x+N.x*11,.06,V.z+N.z*11);
      if(i<seg){ const a=i*2; idx.push(a,a+1,a+2, a+1,a+3,a+2); } }
    const rg=new THREE.BufferGeometry();
    rg.setAttribute('position',new THREE.Float32BufferAttribute(posArr,3)); rg.setIndex(idx); rg.computeVertexNormals();
    const ribbon=new THREE.Mesh(rg,new THREE.MeshStandardMaterial({color:0x35c4f3,roughness:.2,transparent:true,opacity:.75}));
    scene.add(ribbon); }
  // buoys both sides (instanced)
  const buoyGeo=new THREE.CylinderGeometry(.55,.75,1.5,10);
  const buoyMat=new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.5});
  const nB=Math.floor(curveLen/26);
  const buoys=new THREE.InstancedMesh(buoyGeo,buoyMat,nB*2);
  const bandGeo=new THREE.CylinderGeometry(.62,.62,.4,10);
  const bands=new THREE.InstancedMesh(bandGeo,new THREE.MeshStandardMaterial({color:0xffffff}),nB*2);
  for(let i=0;i<nB;i++){
    const t=i/(nB-1); curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    [-1,1].forEach((s,k)=>{
      dummy.position.set(V.x+N.x*11*s,.55,V.z+N.z*11*s); dummy.rotation.set(0,0,0); dummy.scale.setScalar(1);
      dummy.updateMatrix(); buoys.setMatrixAt(i*2+k,dummy.matrix);
      dummy.position.y=.75; dummy.updateMatrix(); bands.setMatrixAt(i*2+k,dummy.matrix);
    });
  }
  scene.add(buoys,bands);
  // islands + palms (instanced trunks/leaves)
  const islMat=new THREE.MeshStandardMaterial({color:0xf2ddae,roughness:1});
  const rockMat=new THREE.MeshStandardMaterial({color:0x8d99a6,roughness:1,flatShading:true});
  const trunkG=new THREE.CylinderGeometry(.18,.3,4.4,7), leafG=new THREE.ConeGeometry(2.2,1.6,8);
  const nP=70, trunks=new THREE.InstancedMesh(trunkG,new THREE.MeshStandardMaterial({color:0x8a5a33}),nP);
  const leaves=new THREE.InstancedMesh(leafG,new THREE.MeshStandardMaterial({color:0x1faa59,flatShading:true}),nP);
  let pi=0;
  for(let i=0;i<16;i++){
    const t=(i+Math.random()*.7)/16; curve.getPointAt(Math.min(t,1),V); curve.getTangentAt(Math.min(t,1),T); N.set(-T.z,0,T.x);
    const side=i%2?1:-1, dist=34+Math.random()*46;
    const ix=V.x+N.x*dist*side, iz=V.z+N.z*dist*side, r=9+Math.random()*13;
    const isl=new THREE.Mesh(new THREE.CylinderGeometry(r,r*1.25,2.4,9),islMat);
    isl.position.set(ix,.4,iz); scene.add(isl);
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(r*.32,0),rockMat);
    rock.position.set(ix+r*.3,1.6,iz-r*.2); scene.add(rock);
    const palms=3+Math.floor(Math.random()*3);
    for(let j=0;j<palms&&pi<nP;j++,pi++){
      const px=ix+(Math.random()-.5)*r*1.1, pz=iz+(Math.random()-.5)*r*1.1;
      dummy.position.set(px,3.4,pz); dummy.rotation.set((Math.random()-.5)*.35,0,(Math.random()-.5)*.35); dummy.scale.setScalar(.9+Math.random()*.5);
      dummy.updateMatrix(); trunks.setMatrixAt(pi,dummy.matrix);
      dummy.position.y=6.1*dummy.scale.y; dummy.updateMatrix(); leaves.setMatrixAt(pi,dummy.matrix);
    }
  }
  trunks.count=leaves.count=pi; scene.add(trunks,leaves);
  // gates (arches) at checkpoints
  gates=[];
  const gateMat=new THREE.MeshStandardMaterial({color:0xff7b1c,emissive:0x552200});
  [.22,.45,.68,.88].forEach((t,idx)=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(10,.34,8,24,Math.PI),gateMat);
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z); scene.add(arch);
    gates.push({t,passed:false,arch});
  });
  // start/finish arch
  [0.014,0.995].forEach((t,idx)=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(10.5,.38,8,24,Math.PI),
      new THREE.MeshStandardMaterial({color:idx?0xf5b301:0x2ecc71,emissive:idx?0x553a00:0x0a4422}));
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z); scene.add(arch);
  });
  // coins (instanced, spin in loop)
  coins=[];
  const coinGeo=new THREE.CylinderGeometry(.85,.85,.18,18);
  coinMesh=new THREE.InstancedMesh(coinGeo,new THREE.MeshStandardMaterial({color:0xffc400,emissive:0x664d00,metalness:.6,roughness:.25}),CONFIG.trackCoins);
  for(let i=0;i<CONFIG.trackCoins;i++){
    const t=.07+ (i/(CONFIG.trackCoins-1))*.86;
    coins.push({t,lat:Math.sin(i*2.3)*6,taken:false});
  }
  scene.add(coinMesh);
  // obstacles: rocks in water near edges
  obstacles=[];
  const nO=4+Math.min(level,8);
  for(let i=0;i<nO;i++){
    const t=.12+ (i/nO)*.78, lat=(i%2?1:-1)*(5+Math.random()*4);
    curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.5,0),rockMat);
    rock.position.set(V.x+N.x*lat,.5,V.z+N.z*lat); rock.castShadow=true; scene.add(rock);
    obstacles.push({t,lat,hit:false});
  }
  // ramps
  [.35,.6,.82].forEach(t=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const ramp=new THREE.Mesh(new THREE.BoxGeometry(7,.5,9),new THREE.MeshStandardMaterial({color:0xffa726,roughness:.6}));
    ramp.position.set(V.x,.8,V.z); ramp.rotation.y=Math.atan2(T.x,T.z); ramp.rotation.x=-.32; scene.add(ramp);
  });
}

function placeRacer(r){
  const t=Math.min(r.t,1);
  curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
  const bob=Math.sin(state.time*6+r.phase)*.14;
  const jump=r.jump>0?Math.sin((1-r.jump)*Math.PI)*3.2:0;
  r.obj.position.set(V.x+N.x*r.lat,.25+bob+jump,V.z+N.z*r.lat);
  r.obj.rotation.y=Math.atan2(T.x,T.z);
  r.obj.rotation.z=THREE.MathUtils.lerp(r.obj.rotation.z,(r.lean||0),.12);
  r.obj.rotation.x=r.jump>0?-.28:Math.sin(state.time*6+r.phase)*.04;
}

export function initRace(canvas,hudCb,finishCb){
  onHud=hudCb; onFinish=finishCb;
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  applyGraphics();
  camera=new THREE.PerspectiveCamera(62,1,.1,1400);
  window.addEventListener('resize',resize); resize();
  const kd=e=>{ const k=e.key.toLowerCase();
    if(k==='arrowleft'||k==='a')input.left=true; if(k==='arrowright'||k==='d')input.right=true;
    if(k===' '){input.boost=true;e.preventDefault();}
    if((k==='escape'||k==='p')&&state&&state.running&&!state.finished) togglePause();
  };
  const ku=e=>{ const k=e.key.toLowerCase();
    if(k==='arrowleft'||k==='a')input.left=false; if(k==='arrowright'||k==='d')input.right=false;
    if(k===' ')input.boost=false;
  };
  window.addEventListener('keydown',kd); window.addEventListener('keyup',ku);
}
export function setTouchInput(k,v){ input[k]=v; }
function resize(){
  if(!renderer||!camera)return;
  const w=innerWidth,h=innerHeight;
  renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
}
export function applyGraphics(){
  if(!renderer)return;
  const g=save.settings.graphics, mobile=/Android|iPhone|iPad/i.test(navigator.userAgent);
  const cap=g==='low'?1:g==='medium'?(mobile?1.5:1.75):(mobile?1.75:2);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,cap));
  renderer.shadowMap.enabled=g!=='low';
  renderer.shadowMap.type=THREE.PCFShadowMap;
  resize();
}

export function startRace(level){
  cancelAnimationFrame(raf);
  const map=CONFIG.maps[(level-1)%CONFIG.maps.length];
  scene=new THREE.Scene(); scene.background=new THREE.Color(map.sky);
  scene.fog=new THREE.Fog(map.fog,140,720);
  camera.fov=62; camera.updateProjectionMatrix();
  scene.add(new THREE.HemisphereLight(0xcfefff,0x1a5f7a,map.hemiI));
  const sun=new THREE.DirectionalLight(map.sun,map.sunI);
  sun.position.set(80,140,60); sun.castShadow=save.settings.graphics!=='low';
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=-60;sun.shadow.camera.right=60;sun.shadow.camera.top=60;sun.shadow.camera.bottom=-60;
  sun.shadow.camera.far=420; scene.add(sun); scene.add(sun.target);
  buildTrack(level,map);
  // racers
  racers=[];
  const playerColor=CONFIG.colors.find(c=>c.id===save.selectedColor)||CONFIG.colors[0];
  const mk=(name,colorHex,isPlayer,i)=>({
    name,isPlayer,t:.004+ (i%2)*.0022,lat:(i-3.5)*2.6,speed:0,
    skill:isPlayer?1:(0.93+Math.random()*.13),phase:Math.random()*6.28,
    obj:jetSki(colorHex),jump:0,lean:0,finished:false,finishTime:0,colorCss:'#'+colorHex.toString(16).padStart(6,'0'),
    wob:Math.random()*6.28,
  });
  racers.push(mk('YOU',playerColor.hex,true,3));
  CONFIG.botNames.forEach((n,i)=>racers.push(mk(n,CONFIG.botColors[i],false,i<3?i:i+1)));
  racers.forEach(r=>{scene.add(r.obj);});
  state={level,map,time:0,countdown:3.2,running:true,paused:false,finished:false,
    coinsCollected:0,boost:.55,gateMsg:'',gateMsgT:0,position:8,sun};
  racers.forEach(placeRacer); updateCamera(1); updateCoins(0);
  lastT=performance.now();
  raf=requestAnimationFrame(loop);
  return map;
}

function updateCamera(snap=0){
  const p=racers[0]; if(!p)return;
  curve.getPointAt(Math.min(p.t,1),V); curve.getTangentAt(Math.min(p.t,1),T); N.set(-T.z,0,T.x);
  V2.set(V.x+N.x*p.lat*.55-T.x*12.5,6.2,V.z+N.z*p.lat*.55-T.z*12.5);
  if(snap)camera.position.copy(V2); else camera.position.lerp(V2,.09);
  camera.lookAt(V.x+N.x*p.lat+T.x*26,2.2,V.z+N.z*p.lat+T.z*26);
  if(state&&state.sun){ state.sun.position.set(p.obj.position.x+80,140,p.obj.position.z+60);
    state.sun.target.position.copy(p.obj.position); }
}
function updateCoins(time){
  coins.forEach((c,i)=>{
    if(c.taken){ dummy.position.set(0,-50,0); dummy.scale.setScalar(.001); }
    else{
      curve.getPointAt(c.t,V); curve.getTangentAt(c.t,T); N.set(-T.z,0,T.x);
      dummy.position.set(V.x+N.x*c.lat,1.15+Math.sin(time*3+i)*.2,V.z+N.z*c.lat);
      dummy.rotation.set(Math.PI/2,0,time*3.2+i); dummy.scale.setScalar(1);
    }
    dummy.updateMatrix(); coinMesh.setMatrixAt(i,dummy.matrix);
  });
  coinMesh.instanceMatrix.needsUpdate=true;
}
function turnHint(){
  const p=racers[0], t1=Math.min(p.t+.035,1), t2=Math.min(p.t+.075,1);
  curve.getTangentAt(t1,T); const a1=Math.atan2(T.x,T.z);
  curve.getTangentAt(t2,V2); const a2=Math.atan2(V2.x,V2.z);
  let d=a2-a1; while(d>Math.PI)d-=Math.PI*2; while(d<-Math.PI)d+=Math.PI*2;
  if(d>.16)return'RIGHT'; if(d<-.16)return'LEFT'; return'STRAIGHT';
}
export function togglePause(force){
  if(!state||state.finished)return state?state.paused:false;
  state.paused=force!==undefined?force:!state.paused;
  if(onHud)onHud(hudData());
  return state.paused;
}
export function stopRace(){ cancelAnimationFrame(raf); if(state)state.running=false; }
function hudData(){
  const p=racers[0];
  return {position:state.position,time:state.time,coins:state.coinsCollected,
    speed:Math.round(p.speed*3.6),boost:state.boost,turn:turnHint(),
    countdown:state.countdown,paused:state.paused,level:state.level,
    progress:racers.map(r=>({t:r.t,lat:r.lat,you:r.isPlayer})),curvePts:miniPts()};
}
let _mini=null;
function miniPts(){
  if(_mini&&_mini.level===state.level)return _mini.pts;
  const pts=[]; for(let i=0;i<=60;i++){curve.getPointAt(i/60,V);pts.push([V.x,V.z]);}
  _mini={level:state.level,pts}; return pts;
}

function loop(){
  raf=requestAnimationFrame(loop);
  const now=performance.now(); const dt=Math.min((now-lastT)/1000,.08); lastT=now;
  if(!state||!state.running)return;
  if(state.paused){ renderer.render(scene,camera); return; }
  if(state.countdown>0){
    const prev=Math.ceil(state.countdown);
    state.countdown-=dt;
    const now=Math.ceil(state.countdown);
    if(now!==prev&&now>0)sfx.count();
    if(state.countdown<=0){state.countdown=0;sfx.go();}
    racers.forEach(r=>{r.obj.position.y=.25+Math.sin(performance.now()*.006+r.phase)*.12;});
    updateCamera(); if(onHud)onHud(hudData());
    renderer.render(scene,camera); return;
  }
  state.time+=dt;
  const p=racers[0], level=state.level;
  const up=save.upgrades;
  const baseSpeed=(30+up.speed*1.6)*(1+level*.006);
  // player
  const boosting=input.boost&&state.boost>0;
  if(boosting){state.boost=Math.max(0,state.boost-dt*.38); if(Math.random()<dt*2)sfx.boost();}
  else state.boost=Math.min(1,state.boost+dt*.045);
  const target=baseSpeed*(boosting?1.42:1)*(p.slow>0?.45:1);
  p.speed=THREE.MathUtils.lerp(p.speed,target,1-Math.exp(-dt*1.6));
  if(p.slow>0)p.slow-=dt;
  const steer=(input.left?-1:0)+(input.right?1:0);
  const handling=13+up.handling*2.2;
  p.lat=THREE.MathUtils.clamp(p.lat+steer*handling*dt,-9.5,9.5);
  p.lean=THREE.MathUtils.lerp(p.lean,-steer*.42,.15);
  p.t+=p.speed*dt/curveLen;
  if(p.jump>0)p.jump=Math.max(0,p.jump-dt*1.15);
  // ramps -> jump + boost
  [.35,.6,.82].forEach(rt=>{ if(Math.abs(p.t-rt)<.0016&&p.jump===0){p.jump=1;state.boost=Math.min(1,state.boost+.25);sfx.splash();vibrate(30);} });
  // coins
  coins.forEach(c=>{
    if(!c.taken&&Math.abs(c.t-p.t)*curveLen<3.2&&Math.abs(c.lat-p.lat)<2.6){
      c.taken=true;state.coinsCollected++;sfx.coin();vibrate(18);
    }
  });
  // gates
  gates.forEach(g=>{
    if(!g.passed&&p.t>=g.t){ g.passed=true;
      if(Math.abs(p.lat)<9){state.boost=Math.min(1,state.boost+.22);state.gateMsg='GATE! +BOOST';}
      else{state.gateMsg='GATE MISSED';p.slow=.8;}
      state.gateMsgT=1.6;
    }
  });
  // obstacles
  obstacles.forEach(o=>{
    if(!o.hit&&Math.abs(o.t-p.t)*curveLen<3&&Math.abs(o.lat-p.lat)<2.4){
      o.hit=true;p.slow=1.1;p.speed*=.45;sfx.splash();vibrate(70);state.gateMsg='ROCK! SLOWED';state.gateMsgT=1.4;
    }
  });
  if(state.gateMsgT>0)state.gateMsgT-=dt;
  // bots
  const botBase=baseSpeed*CONFIG.botSpeed(level);
  racers.forEach((r,i)=>{
    if(i===0)return;
    if(r.finished)return;
    const rubber=THREE.MathUtils.clamp(1+(p.t-r.t)*2.2,.9,1.1); // keep race close
    const bt=botBase*r.skill*rubber*(1+Math.sin(state.time*.7+r.wob)*.035);
    r.speed=THREE.MathUtils.lerp(r.speed,bt,1-Math.exp(-dt*1.4));
    r.t+=r.speed*dt/curveLen;
    const wantLat=Math.sin(r.t*40+r.wob)*6.5;
    r.lat=THREE.MathUtils.lerp(r.lat,wantLat,dt*.8);
    r.lean=THREE.MathUtils.lerp(r.lean,THREE.MathUtils.clamp((wantLat-r.lat)*-.06,-.4,.4),.1);
    [.35,.6,.82].forEach(rt=>{ if(Math.abs(r.t-rt)<.0016&&r.jump===0)r.jump=1; });
    if(r.jump>0)r.jump=Math.max(0,r.jump-dt*1.15);
    if(r.t>=1&&!r.finished){r.finished=true;r.finishTime=state.time;}
  });
  racers.forEach(placeRacer);
  // position
  const sorted=[...racers].sort((a,b)=>b.t-a.t);
  state.position=sorted.indexOf(p)+1;
  // water waves (cheap: only medium/high)
  if(save.settings.graphics!=='low'&&water){
    const pos=water.geometry.attributes.position, base=water.userData.base, tt=state.time;
    for(let i=0;i<pos.count;i++){
      const x=base[i*3],y=base[i*3+1];
      pos.array[i*3+2]=Math.sin(x*.06+tt*1.7)*.35+Math.cos(y*.05+tt*1.3)*.35;
    }
    pos.needsUpdate=true;
  }
  updateCoins(state.time);
  updateCamera();
  if(onHud)onHud(hudData());
  renderer.render(scene,camera);
  // finish
  if(p.t>=1&&!state.finished){
    state.finished=true;p.finished=true;p.finishTime=state.time;
    racers.forEach(r=>{ if(!r.finished){r.finished=true;
      r.finishTime=state.time+Math.max(.4,(1-r.t)*curveLen/Math.max(r.speed,12));} });
    const results=[...racers].sort((a,b)=>a.finishTime-b.finishTime)
      .map((r,i)=>({pos:i+1,name:r.name,you:r.isPlayer,time:r.finishTime,colorCss:r.colorCss}));
    const myPos=results.find(r=>r.you).pos;
    sfx.win(); vibrate(120);
    setTimeout(()=>{ stopRace(); if(onFinish)onFinish({position:myPos,time:state.time,coins:state.coinsCollected,results,level:state.level}); },900);
  }
}
export function raceState(){ return state; }
