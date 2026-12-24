import * as THREE from 'three';
import { CONFIG } from './config.js';
import { save } from './save.js';
import { sfx, vibrate, setRaceAudio, pauseRaceAudio, stopRaceAudio } from './audio.js';

// Smooth 3D race: spline track, delta-time, shared geo/mat, instancing, capped pixel ratio.
let renderer, scene, camera, curve, curveLen, raf=0, lastT=0; const jumps=[];
let racers=[], coins=[], gates=[], obstacles=[], water, spray=[], scenery=[];
// Step 4 driving feel (approved demo v3, 2026-12-20): lateral steering +
// smoothing, nose-first mild yaw, handlebar/arms, bank scrub, bot bump.
const TUNE={turn:1,lean:1,bank:1,bump:1,bots:1};
let state=null, input={left:false,right:false,boost:false,gas:false,brake:false,lookBack:false};
let camMode=0; // 0 chase, 1 far, 2 close
const V=new THREE.Vector3(), V2=new THREE.Vector3(), T=new THREE.Vector3(), N=new THREE.Vector3();
const dummy=new THREE.Object3D();
let coinMesh, onHud=null, onFinish=null;


// procedural textures (no external files): water sparkle, sand, grass
// Jetlagoon Rush - ALL MAP RELATED CODE  (v2 - longer track, realistic tropical decor)
// Give this file to another AI to improve, then bring its code back to Muse
// to replace/update only the map part.
//
// KEEP THIS EXACT INTERFACE:
//   function buildTrack(level, map)   // level 1..12
//   map = CONFIG.maps item: { id, name, sky, fog, water, sun, sunI, hemiI, horizon }
// Uses existing globals, do not redeclare/rename:
//   THREE, CONFIG, scene, curve, curveLen, scenery, coins, coinMesh, gates,
//   obstacles, jumps, water, V, T, N, dummy
// Rules:
//   - Return ONLY texture helpers + toolkit + buildTrack(level, map), same names.
//   - Every scenery object gets userData.t (0..1) for streaming.
//   - No clouds. No sun/moon disc. No external files/textures/models.
//   - map.day / map.id==='day' / map.sunI>=2.5 switches on the DAY look (see DAY in buildTrack).
//   - Boat/jetSki code NOT included - do not add/change boat code.
//   - Wide track (buoys/ribbon at 17), Jump Busters left/middle/right,
//     orange/red gates/buoys/arrows, waveH(x,z,t) for water waves.
//
// v2 CHANGES
//   - Track is longer: TRACK_LEN_MULT (below) multiplies CONFIG.trackLength(level).
//     Turn frequency, islands, gates, ramps, obstacles and decor all scale with it.
//   - REMOVED: the big orange/red chevron arch gates (posts + top box) and the
//     wooden pier deck over the track (only weathered pilings remain as obstacles).
//   - NEW decor: jungle islands, sand cays with umbrellas, rock stacks, rock arches,
//     sandbars, lighthouses on rock bases, wooden jetties, stilt beach huts with
//     thatch roofs, watch towers, tiki torches, driftwood, ferns, boulders, reef
//     rocks, turquoise shallows around islands, mainland forest + coast palms,
//     seagull flocks, checkpoint banners, buoy flags + lamps.
// ============================================================
function makeTex(draw,size=256,rep=8){
  const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
const waterTex=()=>makeTex((x,s)=>{x.fillStyle='#ffffff';x.fillRect(0,0,s,s);
  for(let i=0;i<900;i++){x.strokeStyle=`rgba(255,255,255,${.25+Math.random()*.6})`;x.lineWidth=1+Math.random()*1.6;
    const px=Math.random()*s,py=Math.random()*s,l=6+Math.random()*22;
    x.beginPath();x.moveTo(px,py);x.quadraticCurveTo(px+l/2,py-3,px+l,py);x.stroke();}
  for(let i=0;i<500;i++){x.fillStyle=`rgba(0,60,110,${Math.random()*.18})`;
    x.fillRect(Math.random()*s,Math.random()*s,2+Math.random()*8,1.5);}},256,26);
const sandTex=()=>makeTex((x,s)=>{x.fillStyle='#f6e3b4';x.fillRect(0,0,s,s);
  for(let i=0;i<2600;i++){x.fillStyle=Math.random()<.5?'rgba(190,150,90,.35)':'rgba(255,250,230,.5)';
    x.fillRect(Math.random()*s,Math.random()*s,1.6,1.6);}},256,4);
const grassTex=()=>makeTex((x,s)=>{x.fillStyle='#2fae5f';x.fillRect(0,0,s,s);
  for(let i=0;i<3200;i++){x.strokeStyle=Math.random()<.5?'rgba(10,90,40,.55)':'rgba(140,230,150,.5)';
    const px=Math.random()*s,py=Math.random()*s;x.beginPath();x.moveTo(px,py);x.lineTo(px+(Math.random()-.5)*3,py-4-Math.random()*5);x.stroke();}},256,5);

const rockTex=()=>makeTex((x,s)=>{x.fillStyle='#7d8894';x.fillRect(0,0,s,s);
  for(let i=0;i<240;i++){const px=Math.random()*s,py=Math.random()*s,r=6+Math.random()*30;
    x.fillStyle=`rgba(${90+Math.random()*70|0},${100+Math.random()*60|0},${105+Math.random()*55|0},.55)`;
    x.beginPath();x.moveTo(px,py);for(let k=0;k<6;k++)x.lineTo(px+(Math.random()-.5)*r*2,py+(Math.random()-.5)*r*2);x.fill();}
  for(let i=0;i<90;i++){x.strokeStyle='rgba(40,48,58,.5)';x.lineWidth=1+Math.random()*2;
    const px=Math.random()*s,py=Math.random()*s;x.beginPath();x.moveTo(px,py);
    x.lineTo(px+(Math.random()-.5)*70,py+(Math.random()-.5)*70);x.stroke();}
  for(let i=0;i<1400;i++){x.fillStyle=Math.random()<.5?'rgba(255,255,255,.25)':'rgba(20,26,34,.3)';
    x.fillRect(Math.random()*s,Math.random()*s,2,2);}},512,3);
const cliffTex=()=>makeTex((x,s)=>{x.fillStyle='#6d7a58';x.fillRect(0,0,s,s);
  for(let i=0;i<200;i++){const px=Math.random()*s,py=Math.random()*s,r=8+Math.random()*36;
    x.fillStyle=`rgba(${80+Math.random()*60|0},${105+Math.random()*55|0},${60+Math.random()*40|0},.6)`;
    x.beginPath();x.arc(px,py,r,0,7);x.fill();}
  for(let i=0;i<120;i++){x.fillStyle='rgba(120,105,80,.5)';
    x.fillRect(Math.random()*s,Math.random()*s,4+Math.random()*20,3+Math.random()*10);}
  for(let i=0;i<2600;i++){x.strokeStyle=Math.random()<.5?'rgba(30,80,35,.6)':'rgba(170,220,140,.45)';
    const px=Math.random()*s,py=Math.random()*s;x.beginPath();x.moveTo(px,py);x.lineTo(px+2,py-5);x.stroke();}},512,3);
const woodTex=()=>makeTex((x,s)=>{x.fillStyle='#9a6a3f';x.fillRect(0,0,s,s);
  for(let p=0;p<6;p++){x.fillStyle=p%2?'rgba(120,78,42,.55)':'rgba(190,140,90,.4)';
    x.fillRect(0,p*s/6,s,s/6-3);}
  for(let i=0;i<160;i++){x.strokeStyle=`rgba(80,50,25,${.25+Math.random()*.4})`;x.lineWidth=1;
    const py=Math.random()*s;x.beginPath();x.moveTo(0,py);
    x.bezierCurveTo(s*.3,py+4,s*.6,py-4,s,py+2);x.stroke();}},512,2);
const leafTex=()=>makeTex((x,s)=>{x.fillStyle='#159947';x.fillRect(0,0,s,s);
  for(let i=0;i<500;i++){x.strokeStyle=Math.random()<.5?'rgba(6,70,30,.65)':'rgba(150,240,160,.55)';
    x.lineWidth=1.4;const px=Math.random()*s,py=Math.random()*s;
    x.beginPath();x.moveTo(px,py);x.quadraticCurveTo(px+14,py-6,px+30,py+2);x.stroke();}},256,2);

// ===== improved map toolkit (his code): tileable fbm + normal maps, warp, waveH =====
const _hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
function _vn(x,y,px,py){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  const m=(a,p)=>((a%p)+p)%p,h=(i,j)=>_hash(m(i,px),m(j,py));
  return h(xi,yi)*(1-u)*(1-v)+h(xi+1,yi)*u*(1-v)+h(xi,yi+1)*(1-u)*v+h(xi+1,yi+1)*u*v}
function _fbm(x,y,o=5,px=1e5,py=px){let a=.5,s=0;for(let i=0;i<o;i++){s+=a*_vn(x,y,px,py);x*=2;y*=2;px*=2;py*=2;a*=.5}return s/.97}
const _mx=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t), _cl=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const _sstep=(a,b,x)=>{const t=_cl((x-a)/(b-a));return t*t*(3-2*t)};
function _pTex(size,rep,fn,nrm=0){
  const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d'),im=x.createImageData(size,size),H=new Float32Array(size*size);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){const [r,g,b,h]=fn(i/size,j/size),k=j*size+i;
    im.data[k*4]=r;im.data[k*4+1]=g;im.data[k*4+2]=b;im.data[k*4+3]=255;H[k]=h;}
  x.putImageData(im,0,0);
  const mk=cv=>{const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);t.anisotropy=8;return t};
  const map=mk(c);map.colorSpace=THREE.SRGBColorSpace;let normalMap=null;
  if(nrm){const nc=document.createElement('canvas');nc.width=nc.height=size;const nx=nc.getContext('2d'),ni=nx.createImageData(size,size),w=size;
    for(let j=0;j<w;j++)for(let i=0;i<w;i++){const k=j*w+i,dx=(H[j*w+(i+1)%w]-H[j*w+(i+w-1)%w])*nrm,dy=(H[((j+1)%w)*w+i]-H[((j+w-1)%w)*w+i])*nrm,l=Math.hypot(dx,dy,1);
      ni.data[k*4]=(-dx/l*.5+.5)*255;ni.data[k*4+1]=(dy/l*.5+.5)*255;ni.data[k*4+2]=(1/l*.5+.5)*255;ni.data[k*4+3]=255;}
    nx.putImageData(ni,0,0);normalMap=mk(nc);}
  return {map,normalMap};
}
const _sandT=()=>_pTex(256,6,(u,v)=>{const n=_fbm(u*8,v*8,4,8),g=.9+Math.random()*.18,c=_mx([232,206,154],[190,160,108],n).map(q=>q*g);return[...c,n*.5+Math.random()*.5]},2.2);
const _grassT=()=>_pTex(256,6,(u,v)=>{const n=_fbm(u*10,v*10,4,10),s=_fbm(u*48,v*6,3,48,6),c=_mx([24,84,32],[110,168,60],n*.7+s*.5);return[...c,s*.8+n*.2]},2.5);
const _rockT=()=>_pTex(256,4,(u,v)=>{const n=_fbm(u*6,v*6,5,6),cr=Math.abs(_fbm(u*9,v*9,3,9)-.5)*2,c=_mx([84,88,94],[158,148,134],n).map(q=>q*(.55+cr*.9));return[...c,n+cr*.9]},3.2);
const _barkT=()=>_pTex(128,1,(u,v)=>{const n=_fbm(u*5,v*24,4,5,24),c=_mx([70,46,28],[140,98,60],n);return[...c,n]},3);
const _leafT=()=>_pTex(128,1,(u,v)=>{const n=_fbm(u*6,v*6,3,6),ve=Math.pow(Math.abs(Math.sin(v*Math.PI*14)),8),c=_mx([14,110,44],[70,170,70],n).map(q=>q*(1-.35*ve));return[...c,n-ve*.4]},2);
const _waterT=()=>_pTex(256,70,(u,v)=>{const n=_fbm(u*8,v*8,5,8);return[255,255,255,n]},5);
const _detailT=()=>_pTex(256,60,(u,v)=>{const n=_fbm(u*16,v*16,5,16),c=_mx([140,140,140],[245,245,245],n);return[...c,n+_fbm(u*64,v*64,2,64)*.4]},3);
const _pm=(t,o={})=>new THREE.MeshStandardMaterial(Object.assign({map:t.map,normalMap:t.normalMap,normalScale:new THREE.Vector2(1.2,1.2),roughness:.95},o));
function _warp(g,amp,f,seed=0,flatY=false){const p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),n=1+(_fbm(x*f+seed+50,z*f+y*f+seed+50,3,1e4)-.5)*amp;p.setXYZ(i,x*n,flatY?y:y*n,z*n);}
  g.computeVertexNormals();return g;}
function waveH(x,z,t){return Math.sin(x*.045+z*.02+t*1.1)*.32+Math.sin(z*.07-x*.03+t*1.6)*.2+Math.sin((x+z)*.13+t*2.3)*.08;}

// ===== v2 toolkit additions =====
const TRACK_LEN_MULT=CONFIG.trackLenMult;   // race length multiplier (config.js; distance text uses the same value)
function _rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function _bannerTex(txt,bg,fg){
  const c=document.createElement('canvas');c.width=512;c.height=128;const x=c.getContext('2d');
  x.fillStyle=bg;x.fillRect(0,0,512,128);
  x.fillStyle='rgba(255,255,255,.16)';for(let i=-2;i<10;i++){x.beginPath();x.moveTo(i*64,128);x.lineTo(i*64+40,0);x.lineTo(i*64+72,0);x.lineTo(i*64+32,128);x.fill();}
  x.fillStyle=fg;x.font='bold '+(txt.length>8?56:88)+'px Arial Black, Impact, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(txt,256,70);
  x.strokeStyle=fg;x.lineWidth=6;x.strokeRect(5,5,502,118);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
const _thatchT=()=>_pTex(128,2,(u,v)=>{const n=_fbm(u*8,v*40,3,8,40),st=Math.abs(Math.sin(v*Math.PI*18)),c=_mx([120,86,40],[196,160,88],n).map(q=>q*(.8+.2*st));return[...c,n+st*.5]},2);
function _gullG(){const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,1.1,-.2,0,-.6,.2,0,-.6,  -.12,0,.3,-2.5,.5,-.25,-.2,0,-.45,  .12,0,.3,.2,0,-.45,2.5,.5,-.25],3));
  g.computeVertexNormals();return g;}

function buildTrack(level,map){
  const R=_rng(level*7919+13), LEN=TRACK_LEN_MULT, TW=17;
  // DAY look: brighter turquoise water, no night glows. On when map.day, map.id==='day' or map.sunI>=2.5
  const DAY=!!(map&&(map.day||map.id==='day'||map.sunI>=2.5));
  scenery=[];
  const L=CONFIG.trackLength(level)*LEN;
  const fq=(2+level%3)*LEN, bends=Math.ceil(fq*4)+2, amp=60+level*4, pts=[];
  for(let i=0;i<=bends;i++){ const t=i/bends;
    pts.push(new THREE.Vector3(Math.sin(t*Math.PI*fq)*amp+Math.sin(t*Math.PI*fq*1.9)*(8+level),0,-t*L)); }
  curve=new THREE.CatmullRomCurve3(pts,false,'catmullrom',.35);
  curveLen=curve.getLength();

  // ---------- shared samples / helpers ----------
  const nS=Math.ceil(curveLen/14), SP=new Float32Array((nS+1)*2);
  for(let i=0;i<=nS;i++){curve.getPointAt(i/nS,V);SP[i*2]=V.x;SP[i*2+1]=V.z;}
  const nearD=(x,z)=>{let m=1e12;for(let i=0;i<SP.length;i+=2){const dx=x-SP[i],dz=z-SP[i+1],d=dx*dx+dz*dz;if(d<m)m=d}return Math.sqrt(m)};
  const at=(t)=>{const u=Math.min(1,Math.max(0,t));curve.getPointAt(u,V);curve.getTangentAt(u,T);N.set(-T.z,0,T.x);};
  const GATE_T=[.17,.29,.415,.545,.675,.805,.93];
  const JUMP=[[.11,7],[.23,-7],[.35,0],[.48,7],[.61,-7],[.74,0],[.87,7]];
  const near=(t,pad)=>GATE_T.some(g=>Math.abs(g-t)<pad)||JUMP.some(j=>Math.abs(j[0]-t)<pad);
  const M=(x,y,z,rx,ry,rz,sx,sy,sz)=>{dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);
    dummy.scale.set(sx,sy===undefined?sx:sy,sz===undefined?sx:sz);dummy.updateMatrix();return dummy.matrix.clone()};
  const mesh=(g,m,x,y,z,par,cast)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);if(cast)o.castShadow=true;if(par)par.add(o);return o};
  const _rc=new THREE.Raycaster(), _ro=new THREE.Vector3(), _rd=new THREE.Vector3(0,-1,0), _tv=new THREE.Vector3();
  const gY=(ms,x,z)=>{_ro.set(x,80,z);_rc.set(_ro,_rd);const h=_rc.intersectObjects(ms,false);return h.length?h[0].point.y:null};
  const scatter=(ms,cx,cz,rad,n,minY,fn,avoid)=>{
    for(let k=0,got=0;k<n*8&&got<n;k++){
      const a=R()*6.2832,d=Math.sqrt(R())*rad,x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d;
      if(avoid&&avoid.some(o=>Math.hypot(x-o[0],z-o[1])<o[2]))continue;
      const y=gY(ms,x,z); if(y===null||y<minY)continue; got++; fn(x,y,z,a,d);
    }};

  // ---------- materials ----------
  const sandM=_pm(_sandT()), grassM=_pm(_grassT()), rockM=_pm(_rockT(),{roughness:.9});
  const _ct=cliffTex(); const cliffM=new THREE.MeshStandardMaterial({map:_ct,bumpMap:_ct,bumpScale:1.8,roughness:1,flatShading:true});
  const _wd=woodTex();
  const woodM=new THREE.MeshStandardMaterial({map:_wd,bumpMap:_wd,bumpScale:.6,roughness:.9});
  const wallM=new THREE.MeshStandardMaterial({map:_wd,color:0xe9cfa4,roughness:.9});
  const thatchM=_pm(_thatchT(),{roughness:1,flatShading:true});
  const glowM=new THREE.MeshBasicMaterial({color:DAY?0x9fc4d8:0xffd27a});
  const haloM=new THREE.MeshBasicMaterial({color:0xffb050,transparent:true,opacity:DAY?0:.2,depthWrite:false,blending:THREE.AdditiveBlending});
  const flameM=new THREE.MeshBasicMaterial({color:0xff8a1f});
  const _bark=_barkT(); _bark.map.repeat.set(2,4); _bark.normalMap.repeat.set(2,4);
  const barkM=_pm(_bark,{roughness:1});

  // foam rings
  const foamTex=makeTex((x,sz)=>{ const gr=x.createRadialGradient(sz/2,sz/2,0,sz/2,sz/2,sz/2);
    gr.addColorStop(0,'rgba(255,255,255,0)'); gr.addColorStop(.66,'rgba(255,255,255,0)');
    gr.addColorStop(.78,'rgba(255,255,255,.95)'); gr.addColorStop(.9,'rgba(255,255,255,.35)');
    gr.addColorStop(1,'rgba(255,255,255,0)'); x.fillStyle=gr; x.fillRect(0,0,sz,sz); },256,1);
  foamTex.wrapS=foamTex.wrapT=THREE.ClampToEdgeWrapping;
  const foamGeo=new THREE.CircleGeometry(1.3,40); foamGeo.rotateX(-Math.PI/2);
  const foamMat=new THREE.MeshBasicMaterial({map:foamTex,transparent:true,opacity:.72,depthWrite:false});
  const mkFoam=(g,x,z,sx,sz)=>{const f=new THREE.Mesh(foamGeo,foamMat);f.scale.set(sx,1,sz);f.position.set(x,.08,z);f.renderOrder=1;g.add(f);return f};
  const domeG=(seed)=>_warp(new THREE.SphereGeometry(1,32,14,0,Math.PI*2,0,Math.PI/2),.45,1.3,seed,true);

  // ---------- island plan (before water so shallows can be tinted) ----------
  const ISL=[];
  const plan=(kind,t,side,r,extra)=>{
    at(t); let dist=r*1.25+24+R()*extra;
    const tx=T.x,tz=T.z,nx=N.x*side,nz=N.z*side,vx=V.x,vz=V.z;
    for(let k=0;k<6;k++,dist+=10){
      const ix=vx+nx*dist, iz=vz+nz*dist;
      if(nearD(ix,iz)<r*1.28+22||dist+r*1.2>124)continue;
      if(ISL.some(e=>Math.hypot(ix-e.ix,iz-e.iz)<r+e.r+14))continue;
      ISL.push({kind,t,side,dist,ix,iz,r,tx,tz,nx,nz}); return true;
    } return false; };
  [.26,.57,.89].forEach((t,i)=>plan('light',t,i%2?1:-1,9,10));
  for(let i=0;i<Math.round(2*LEN);i++)plan('arch',.08+i*(.84/Math.round(2*LEN))+R()*.05,i%2?-1:1,9,12);
  const kinds=['jungle','cay','jungle','rock','jungle','cay'], nI=Math.round(18*LEN);
  for(let i=0;i<nI;i++){ const kind=kinds[i%6];
    const r=kind==='jungle'?15+R()*13:kind==='cay'?8+R()*5:6+R()*5;
    plan(kind,.03+((i+.12+R()*.7)/nI)*.94,i%2?1:-1,r,22); }
  for(let i=0;i<Math.round(6*LEN);i++)plan('bar',.05+R()*.9,R()<.5?-1:1,6+R()*5,14);

  // ---------- water ----------
  const wgeo=new THREE.PlaneGeometry(1700,L+800,80,Math.floor((L+800)/18));
  { const wp=wgeo.attributes.position,wc=new Float32Array(wp.count*3);
    for(let i=0;i<wp.count;i++){ const x=wp.getX(i),z=-wp.getY(i)-L/2;
      let c=_mx(DAY?[.05,.66,.7]:[.02,.5,.55],DAY?[.01,.26,.42]:[0,.06,.17],Math.pow(_sstep(25,170,nearD(x,z)),.7)), sh=0;
      for(let k=0;k<ISL.length;k++){const d=ISL[k],q=Math.hypot(x-d.ix,z-d.iz)/(d.r*1.25); if(q<1.7)sh=Math.max(sh,1-_sstep(.7,1.7,q));}
      if(sh>0)c=_mx(c,DAY?[.3,.95,.84]:[.12,.78,.72],sh*.8);
      wc.set(c,i*3); }
    wgeo.setAttribute('color',new THREE.BufferAttribute(wc,3)); }
  const _wn=_waterT();
  water=new THREE.Mesh(wgeo,new THREE.MeshPhysicalMaterial({vertexColors:true,normalMap:_wn.normalMap,normalScale:new THREE.Vector2(.9,.9),roughness:.05,metalness:0,clearcoat:1,clearcoatRoughness:.06,transparent:true,opacity:.92,envMapIntensity:1.4,ior:1.33}));
  water.rotation.x=-Math.PI/2; water.position.set(0,0,-L/2); water.receiveShadow=true; scene.add(water);
  water.userData.base=wgeo.attributes.position.array.slice();

  // ---------- racing ribbon ----------
  { const seg=Math.ceil(curveLen/24), posArr=[], idx=[];
    for(let i=0;i<=seg;i++){ at(i/seg);
      posArr.push(V.x-N.x*TW,.06,V.z-N.z*TW, V.x+N.x*TW,.06,V.z+N.z*TW);
      if(i<seg){ const a=i*2; idx.push(a,a+1,a+2, a+1,a+3,a+2); } }
    const rg=new THREE.BufferGeometry();
    rg.setAttribute('position',new THREE.Float32BufferAttribute(posArr,3)); rg.setIndex(idx); rg.computeVertexNormals();
    scene.add(new THREE.Mesh(rg,new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.2,transparent:true,opacity:.12,depthWrite:false}))); }

  // ---------- buoys (+ lamps, + flags on every 4th) ----------
  { const nB=Math.floor(curveLen/26);
    const buoys=new THREE.InstancedMesh(new THREE.CylinderGeometry(.55,.75,1.5,10),new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.5}),nB*2);
    const bands=new THREE.InstancedMesh(new THREE.CylinderGeometry(.62,.62,.4,10),new THREE.MeshStandardMaterial({color:0xd62828,roughness:.4}),nB*2);
    const lamps=new THREE.InstancedMesh(new THREE.SphereGeometry(.3,8,6),new THREE.MeshBasicMaterial({color:0xffe2a8}),nB*2);
    const poleG=new THREE.CylinderGeometry(.05,.05,3.2,5); poleG.translate(0,2.9,0);
    const flagG=new THREE.BufferGeometry(); flagG.setAttribute('position',new THREE.Float32BufferAttribute([0,4.5,0,1.7,4.1,0,0,3.7,0],3)); flagG.computeVertexNormals();
    const nF=Math.ceil(nB/4)*2;
    const poles=new THREE.InstancedMesh(poleG,new THREE.MeshStandardMaterial({color:0xeeeeee,roughness:.6}),nF);
    const flags=new THREE.InstancedMesh(flagG,new THREE.MeshBasicMaterial({color:0xd62828,side:THREE.DoubleSide}),nF);
    let fi=0;
    for(let i=0;i<nB;i++){ at(i/(nB-1));
      [-1,1].forEach((s,k)=>{
        const bx=V.x+N.x*TW*s,bz=V.z+N.z*TW*s;
        dummy.position.set(bx,.55,bz); dummy.rotation.set(0,0,0); dummy.scale.setScalar(1);
        dummy.updateMatrix(); buoys.setMatrixAt(i*2+k,dummy.matrix);
        dummy.position.y=.75; dummy.updateMatrix(); bands.setMatrixAt(i*2+k,dummy.matrix);
        dummy.position.y=1.55; dummy.updateMatrix(); lamps.setMatrixAt(i*2+k,dummy.matrix);
        if(i%4===0&&fi<nF){ dummy.position.set(bx,.9,bz); dummy.rotation.set(0,.4,0); dummy.updateMatrix();
          poles.setMatrixAt(fi,dummy.matrix); flags.setMatrixAt(fi,dummy.matrix); fi++; }
      }); }
    poles.count=flags.count=fi;
    [buoys,bands,lamps,poles,flags].forEach(m=>{m.frustumCulled=false;scene.add(m)}); }

  // ---------- instanced decor lists ----------
  const LM={trunk:[],frond:[],nut:[],bush:[],bushC:[],flower:[],flowerC:[],tiki:[],boulder:[],boulder2:[],drift:[],tTrunk:[],tCan:[],tCanC:[]};
  const trunkG=new THREE.CylinderGeometry(.16,.34,5.2,7,8,true); trunkG.translate(0,2.6,0);
  { const tp=trunkG.attributes.position; for(let i=0;i<tp.count;i++){ const y=tp.getY(i); tp.setX(i,tp.getX(i)+.16*y*y/5.2); } trunkG.computeVertexNormals(); }
  const frondG=(()=>{ const segs=7,FL=3.4,pos=[],idx=[];
    for(let i=0;i<=segs;i++){ const u=i/segs,x=u*FL,y=1.1*u-2.2*u*u,w=.05+.55*Math.pow(Math.sin(Math.min(u,.999)*Math.PI),.7);
      pos.push(x,y-.12*w,-w, x,y+.06,0, x,y-.12*w,w); }
    for(let i=0;i<segs;i++){ const a=i*3,b=a+3; idx.push(a,b,a+1, a+1,b,b+1, a+1,b+1,a+2, a+2,b+1,b+2); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const addPalm=(x,y,z,sc)=>{
    dummy.position.set(x,y-.3,z); dummy.rotation.set((R()-.5)*.3,R()*6.283,(R()-.5)*.3); dummy.scale.setScalar(sc); dummy.updateMatrix();
    LM.trunk.push(dummy.matrix.clone());
    _tv.set(.832,5.2,0).applyMatrix4(dummy.matrix);
    const tx=_tv.x,ty=_tv.y,tz=_tv.z;
    for(let k=0;k<8;k++){
      dummy.position.set(tx,ty,tz); dummy.rotation.set(0,0,0); dummy.rotateY(-k/8*6.283+R()*.3); dummy.rotateZ(-.12+R()*.3);
      dummy.scale.setScalar(sc*(.92+R()*.2)); dummy.updateMatrix(); LM.frond.push(dummy.matrix.clone());
    }
    for(let k=0;k<3;k++)LM.nut.push(M(tx+(R()-.5)*.6*sc,ty-.35*sc,tz+(R()-.5)*.6*sc,0,0,0,sc));
  };
  const addFern=(x,y,z)=>{ for(let k=0;k<5;k++){
      dummy.position.set(x,y,z); dummy.rotation.set(0,0,0); dummy.rotateY(k*1.2566+R()*.5); dummy.rotateZ(.3+R()*.3);
      dummy.scale.setScalar(.45+R()*.3); dummy.updateMatrix(); LM.frond.push(dummy.matrix.clone()); } };
  const addBush=(x,y,z,s)=>{ LM.bush.push(M(x,y+.3*s,z,0,R()*3,0,s*(1+R()*.7),s*(.7+R()*.5),s*(1+R()*.7)));
    const g=_mx([.08,.4,.14],[.2,.62,.2],R()); LM.bushC.push(new THREE.Color(g[0],g[1],g[2])); };
  const flowerPal=[[1,.36,.56],[1,.82,.2],[1,1,1],[.7,.4,1]];
  const addFlower=(x,y,z)=>{ LM.flower.push(M(x,y+.25,z,0,0,0,.8+R()*.6)); const c=flowerPal[(R()*4)|0]; LM.flowerC.push(new THREE.Color(c[0],c[1],c[2])); };
  const addTiki=(x,y,z)=>LM.tiki.push(M(x,y-.3,z,0,0,0,1));
  const addBoulder=(x,y,z,s)=>(R()<.5?LM.boulder:LM.boulder2).push(M(x,y,z,R()*3,R()*6,R()*3,s*(1+R()*.4),s*(.7+R()*.3),s*(1+R()*.4)));
  const addDrift=(x,y,z)=>LM.drift.push(M(x,y+.2,z,0,R()*6,Math.PI/2,1,.8+R()*.8,1));

  // ---------- buildings & props ----------
  const legG=new THREE.CylinderGeometry(.22,.3,7,8), deckG=new THREE.BoxGeometry(4.6,.4,4.6), cabinG=new THREE.BoxGeometry(3.4,2.4,3.4), winG=new THREE.BoxGeometry(3.5,.9,3.5), roofG=new THREE.ConeGeometry(3.2,2.0,4);
  const cabinM=new THREE.MeshStandardMaterial({color:0xf3e2c2,roughness:.85}), winM=new THREE.MeshStandardMaterial({color:0x1c3d5a,roughness:.2,metalness:.3}), roofM=new THREE.MeshStandardMaterial({color:0xc0392b,roughness:.8,flatShading:true});
  const addTower=(g,x,y,z)=>{ const wt=new THREE.Group(); wt.position.set(x,y-.4,z);
    [[-1.4,-1.4],[1.4,-1.4],[-1.4,1.4],[1.4,1.4]].forEach(([lx,lz])=>{const leg=mesh(legG,woodM,lx*.8,3.5,lz*.8,wt,true);leg.rotation.z=-lx*.06;leg.rotation.x=lz*.06;});
    mesh(deckG,woodM,0,7.1,0,wt,true).receiveShadow=true;
    mesh(cabinG,cabinM,0,8.5,0,wt,true); mesh(winG,winM,0,8.9,0,wt);
    mesh(roofG,roofM,0,10.7,0,wt,true).rotation.y=Math.PI/4;
    [-2.2,2.2].forEach(s=>{ mesh(new THREE.BoxGeometry(4.6,.1,.1),woodM,0,7.9,s,wt); mesh(new THREE.BoxGeometry(.1,.1,4.6),woodM,s,7.9,0,wt);
      [-2.2,2.2].forEach(s2=>mesh(new THREE.CylinderGeometry(.06,.06,.9,5),woodM,s,7.55,s2,wt)); });
    mesh(new THREE.SphereGeometry(.2,8,6),glowM,2.3,8.4,2.3,wt); g.add(wt); };
  const postG=new THREE.CylinderGeometry(.18,.22,1.8,6), floorG=new THREE.BoxGeometry(4.8,.25,4.2), bodyG=new THREE.BoxGeometry(4.2,2.5,3.6), hutRoofG=new THREE.ConeGeometry(3.9,2.4,4),
        doorG=new THREE.BoxGeometry(.95,1.7,.1), hwinG=new THREE.PlaneGeometry(.85,.7), porchG=new THREE.BoxGeometry(4.8,.2,1.5), lampPostG=new THREE.CylinderGeometry(.06,.06,2,5), bulbG=new THREE.SphereGeometry(.22,8,6), haloG=new THREE.SphereGeometry(.7,8,6);
  const doorM=new THREE.MeshStandardMaterial({color:0x3a2416,roughness:.8});
  const lantern=(g,x,y,z)=>{ mesh(lampPostG,woodM,x,y+1,z,g); mesh(bulbG,glowM,x,y+2.1,z,g); mesh(haloG,haloM,x,y+2.1,z,g); };
  const addHut=(g,x,y,z,yaw)=>{ const h=new THREE.Group(); h.position.set(x,y,z); h.rotation.y=yaw;
    [[-1.9,-1.6],[1.9,-1.6],[-1.9,1.6],[1.9,1.6]].forEach(([a,b])=>mesh(postG,woodM,a,.2,b,h));
    mesh(floorG,woodM,0,.95,0,h,true); mesh(bodyG,wallM,0,2.3,-.1,h,true);
    mesh(hutRoofG,thatchM,0,4.7,-.1,h,true).rotation.y=Math.PI/4;
    mesh(doorG,doorM,0,2.0,1.72,h);
    [-1.35,1.35].forEach(s=>mesh(hwinG,glowM,s,2.7,1.71,h));
    mesh(porchG,woodM,0,.9,2.55,h,true); lantern(h,2.1,.9,3.1); lantern(h,-2.1,.9,3.1); g.add(h); };
  const addJetty=(g,d)=>{ const z0=d.r*.62; let len=Math.min(15,d.dist-z0-26);
    const dx=-d.nx,dz=-d.nz;
    while(len>=5&&nearD(d.ix+dx*(z0+len),d.iz+dz*(z0+len))<24)len-=1.5;
    if(len<5)return false;
    const j=new THREE.Group(); j.position.set(d.ix,0,d.iz); j.rotation.y=Math.atan2(dx,dz);
    mesh(new THREE.BoxGeometry(2.6,.22,len),woodM,0,1.05,z0+len/2,j,true).receiveShadow=true;
    for(let z=z0+.8;z<z0+len;z+=2.6)[-1.2,1.2].forEach(s=>mesh(new THREE.CylinderGeometry(.18,.22,3.4,6),woodM,s,-.3,z,j));
    for(let z=z0+.3;z<z0+len;z+=.5)mesh(new THREE.BoxGeometry(2.7,.05,.06),wallM,0,1.18,z,j);
    lantern(j,1.1,1.15,z0+len-.4); lantern(j,-1.1,1.15,z0+len-.4);
    const crate=mesh(new THREE.BoxGeometry(.9,.8,.9),woodM,-.7,1.55,z0+len*.55,j,true); crate.rotation.y=R();
    mesh(new THREE.CylinderGeometry(.35,.35,.9,10),barkM,.7,1.6,z0+len*.35,j,true);
    g.add(j); return true; };
  const umbM=[new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.7,side:THREE.DoubleSide}),new THREE.MeshStandardMaterial({color:0xf2eee2,roughness:.7,side:THREE.DoubleSide})];
  const bedM=new THREE.MeshStandardMaterial({color:0xf7f3ea,roughness:.8});
  const umbG=new THREE.ConeGeometry(1.9,.75,10,1,true), umbPoleG=new THREE.CylinderGeometry(.05,.05,2.9,5), bedG=new THREE.BoxGeometry(.9,.14,1.9), bedBackG=new THREE.BoxGeometry(.9,.12,.8);
  const addUmbrella=(g,x,y,z,k)=>{ mesh(umbPoleG,woodM,x,y+1.4,z,g); mesh(umbG,umbM[k%2],x,y+2.95,z,g,true);
    [-1.1,1.1].forEach(s=>{ const yaw=R()*.6; const b=mesh(bedG,bedM,x+s,y+.25,z+1.4,g); b.rotation.y=yaw;
      const bk=mesh(bedBackG,bedM,x+s,y+.5,z+2.1,g); bk.rotation.x=-.9; bk.rotation.y=yaw; }); };
  const addLight=(d,gy,grp)=>{ const lh=new THREE.Group(); lh.position.set(d.ix,gy-.3,d.iz);
    const rm=new THREE.MeshStandardMaterial({color:0xe63946,roughness:.6}), wm=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.6});
    for(let k=0;k<4;k++){ const rb=2.3-.7*(3*k/12), rt=2.3-.7*((3*k+3)/12);
      mesh(new THREE.CylinderGeometry(rt,rb,3,14),k%2?rm:wm,0,1.5+k*3,0,lh,true); }
    mesh(new THREE.CylinderGeometry(2.5,2.4,.35,14),woodM,0,12.15,0,lh,true);
    const rail=mesh(new THREE.TorusGeometry(2.4,.06,6,20),new THREE.MeshStandardMaterial({color:0x222a35}),0,12.9,0,lh); rail.rotation.x=Math.PI/2;
    mesh(new THREE.CylinderGeometry(1.15,1.15,2,14),new THREE.MeshBasicMaterial({color:0xffe27a}),0,13.3,0,lh);
    mesh(new THREE.SphereGeometry(2.6,12,10),haloM,0,13.3,0,lh);
    mesh(new THREE.ConeGeometry(1.7,1.6,14),new THREE.MeshStandardMaterial({color:0x22304a}),0,15.1,0,lh,true);
    mesh(new THREE.SphereGeometry(.25,8,6),new THREE.MeshStandardMaterial({color:0x22304a}),0,16.1,0,lh);
    mesh(new THREE.BoxGeometry(.9,1.6,.2),doorM,0,1.5,2.2,lh).rotation.y=0;
    grp.add(lh); };

  // ---------- islands ----------
  const grpList=[]; let jn=0,towerN=0;
  ISL.forEach((d,idx)=>{
    const grp=new THREE.Group(); grp.userData.t=d.t; const cx=d.ix,cz=d.iz,r=d.r, dx=-d.nx,dz=-d.nz;
    const yawTo=Math.atan2(dx,dz);
    if(d.kind==='jungle'){ jn++;
      const sg=domeG(idx*7);
      const isl=new THREE.Mesh(sg,sandM); isl.scale.set(r,2.6,r*.92); isl.position.set(cx,-.5,cz); isl.castShadow=isl.receiveShadow=true; grp.add(isl);
      const gr=new THREE.Mesh(sg.clone(),grassM); gr.scale.set(r*.78,3.0,r*.72); gr.position.set(cx,-.5,cz); gr.castShadow=gr.receiveShadow=true; grp.add(gr);
      isl.updateMatrixWorld(true); gr.updateMatrixWorld(true);
      const surf=[gr,isl], av=[];
      mkFoam(grp,cx,cz,r*1.06,r*.98);
      if(jn%3===1&&towerN<7){ towerN++; const x=cx,z=cz,y=gY(surf,x,z); if(y!==null){ addTower(grp,x,y,z); av.push([x,z,5]); } }
      if(jn%2===0){ const x=cx+dx*r*.4,z=cz+dz*r*.4,y=gY(surf,x,z); if(y!==null&&y>1.2){ addHut(grp,x,y-.05,z,yawTo); av.push([x,z,6]); } }
      if(jn%2===0)addJetty(grp,d);
      scatter(surf,cx,cz,r*.62,Math.round(r*.3)+(R()*3|0),1.2,(x,y,z)=>addPalm(x,y,z,1.35+R()*.8),av);
      scatter(surf,cx,cz,r*.7,10+(R()*5|0),1.0,(x,y,z)=>addBush(x,y,z,1.2+R()*1.3),av);
      scatter(surf,cx,cz,r*.7,7,1.0,(x,y,z)=>addFern(x,y,z),av);
      scatter(surf,cx,cz,r*.75,9,1.0,(x,y,z)=>addFlower(x,y,z),av);
      for(let k=0;k<5;k++){ const a=k/5*6.283+R(),x=cx+Math.cos(a)*r*.7,z=cz+Math.sin(a)*r*.7,y=gY(surf,x,z); if(y!==null&&y>.5)addTiki(x,y,z); }
      for(let k=0;k<5;k++){ const a=R()*6.283,rr=r*(.78+R()*.2),x=cx+Math.cos(a)*rr,z=cz+Math.sin(a)*rr,y=gY(surf,x,z); if(y!==null&&y>.15){ addBoulder(x,y+.1,z,.7+R()*1.5); if(R()<.4)addDrift(x+1,y,z); } }
      const rk=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(r*.30,2),.7,.9,idx),rockM); rk.position.set(cx+r*.35,1.8,cz-r*.2); rk.castShadow=true; grp.add(rk);
    } else if(d.kind==='cay'){
      const sg=domeG(idx*7);
      const isl=new THREE.Mesh(sg,sandM); isl.scale.set(r,1.9,r*.9); isl.position.set(cx,-.5,cz); isl.castShadow=isl.receiveShadow=true; grp.add(isl);
      const tf=new THREE.Mesh(sg.clone(),grassM); tf.scale.set(r*.5,2.3,r*.46); tf.position.set(cx,-.5,cz); tf.receiveShadow=true; grp.add(tf);
      isl.updateMatrixWorld(true); tf.updateMatrixWorld(true);
      const surf=[tf,isl]; mkFoam(grp,cx,cz,r*1.06,r*.96);
      scatter(surf,cx,cz,r*.45,2+(R()*3|0),.9,(x,y,z)=>addPalm(x,y,z,1.3+R()*.7));
      scatter(surf,cx,cz,r*.5,4,.8,(x,y,z)=>addBush(x,y,z,.9+R()*.9));
      scatter(surf,cx,cz,r*.5,3,.8,(x,y,z)=>addFern(x,y,z));
      if(r>9.5){ const x=cx+dx*r*.18,z=cz+dz*r*.18,y=gY(surf,x,z); if(y!==null)addUmbrella(grp,x,y,z,idx); }
      for(let k=0;k<3;k++){ const a=R()*6.283,rr=r*(.7+R()*.2),x=cx+Math.cos(a)*rr,z=cz+Math.sin(a)*rr,y=gY(surf,x,z); if(y!==null&&y>.1){ addBoulder(x,y+.1,z,.6+R()*1.1); if(R()<.5)addDrift(x,y,z); } }
      for(let k=0;k<3;k++){ const a=k*2.1+R(),x=cx+Math.cos(a)*r*.6,z=cz+Math.sin(a)*r*.6,y=gY(surf,x,z); if(y!==null&&y>.5)addTiki(x,y,z); }
    } else if(d.kind==='rock'){
      const a=r*.7;
      const main=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(1,2),.7,.9,idx),cliffM); main.scale.set(a,a*1.8,a*.92); main.position.set(cx,a*.9-.9,cz); main.castShadow=main.receiveShadow=true; grp.add(main);
      for(let k=0;k<3;k++){ const ang=k*2.1+R(),s=a*(.4+R()*.25),sr=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(1,2),.7,.9,idx+k+1),k%2?rockM:cliffM);
        sr.scale.set(s,s*(1+R()*.8),s); sr.position.set(cx+Math.cos(ang)*a*.85,s*.5-.5,cz+Math.sin(ang)*a*.85); sr.castShadow=true; grp.add(sr); }
      main.updateMatrixWorld(true);
      scatter([main],cx,cz,a*.35,4,3,(x,y,z)=>addBush(x,y-.2,z,1+R()*.8));
      const ty=gY([main],cx,cz); if(ty!==null)addPalm(cx+a*.1,ty,cz,.9+R()*.3);
      mkFoam(grp,cx,cz,a*1.35,a*1.25);
    } else if(d.kind==='bar'){
      const isl=new THREE.Mesh(domeG(idx*5),sandM); isl.scale.set(r,.95,r*.88); isl.position.set(cx,-.55,cz); isl.receiveShadow=true; grp.add(isl);
      mkFoam(grp,cx,cz,r*1.08,r*.95); isl.updateMatrixWorld(true);
      for(let k=0;k<2;k++){ const a=R()*6.283,x=cx+Math.cos(a)*r*.4,z=cz+Math.sin(a)*r*.4; addBoulder(x,.1,z,.5+R()*.8); }
    } else if(d.kind==='light'){
      const base=new THREE.Mesh(domeG(idx*3),rockM); base.scale.set(r,3.4,r*.92); base.position.set(cx,-.9,cz); base.castShadow=base.receiveShadow=true; grp.add(base); base.updateMatrixWorld(true);
      const gy=gY([base],cx,cz); addLight(d,gy===null?2.4:gy,grp);
      mkFoam(grp,cx,cz,r*1.1,r); scatter([base],cx,cz,r*.8,6,.6,(x,y,z)=>{ if(Math.hypot(x-cx,z-cz)>3.2)addBoulder(x,y,z,.7+R()*1.2); });
      scatter([base],cx,cz,r*.7,4,.8,(x,y,z)=>{ if(Math.hypot(x-cx,z-cz)>3.6)addBush(x,y,z,.7+R()*.6); });
    } else if(d.kind==='arch'){
      const ag=_warp(new THREE.TorusGeometry(6.6,2.3,10,20,Math.PI),.55,.9,idx),arc=new THREE.Mesh(ag,cliffM);
      arc.scale.y=1.15; arc.position.set(cx,.2,cz); arc.rotation.y=Math.atan2(d.tx,d.tz)+Math.PI/2; arc.castShadow=true; grp.add(arc);
      const ex=Math.cos(arc.rotation.y)*6.6, ez=-Math.sin(arc.rotation.y)*6.6;
      [-1,1].forEach(s=>{ const b=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(1,2),.7,.9,idx+s),cliffM); b.scale.set(3.6,2.4,3.6); b.position.set(cx+ex*s,.3,cz+ez*s); b.castShadow=true; grp.add(b); mkFoam(grp,cx+ex*s,cz+ez*s,4.4,4.2); });
      mkFoam(grp,cx,cz,9,4);
    }
    // reef rocks poking out of the shallows
    if(d.kind!=='bar'&&d.kind!=='arch')for(let k=0;k<3;k++){ const a=R()*6.283,rr=r*(1.12+R()*.16); addBoulder(cx+Math.cos(a)*rr,.05+R()*.2,cz+Math.sin(a)*rr,.8+R()*1.3); }
    scene.add(grp); scenery.push(grp);
  });

  // ---------- mainland: terrain, forest, shore ----------
  const tH=(x,z)=>{const k=_sstep(105,340,nearD(x,z)),n=_fbm(x*.0035+9,z*.0035+9,5,1e4);
    return -3+k*(26+n*125)+(_fbm(x*.02,z*.02,4,1e4)-.5)*14*k;};
  { const L2=curveLen, tg=new THREE.PlaneGeometry(1700,L2+800,110,Math.floor((L2+800)/18)); tg.rotateX(-Math.PI/2);
    const p=tg.attributes.position,col=new Float32Array(p.count*3),cz=-L2/2;
    for(let i=0;i<p.count;i++)p.setY(i,tH(p.getX(i),p.getZ(i)+cz));
    tg.computeVertexNormals();const nr=tg.attributes.normal;
    for(let i=0;i<p.count;i++){const h=p.getY(i),x=p.getX(i),z=p.getZ(i),n=_fbm(x*.05,z*.05,3,1e4),slope=1-nr.getY(i);
      let c=_mx([.5,.4,.22],[.62,.5,.28],n);
      c=_mx(c,_mx([.04,.16,.04],[.12,.3,.07],n),_sstep(1.5,9,h));
      c=_mx(c,_mx([.2,.2,.21],[.34,.32,.3],n),Math.max(_sstep(.35,.6,slope+h*.002),_sstep(70,110,h)));
      c=_mx(c,[.8,.82,.85],_sstep(130,160,h+n*20));
      col.set(c,i*3);}
    tg.setAttribute('color',new THREE.BufferAttribute(col,3));
    const dt=_detailT(); dt.map.repeat.set(1700/28,(L2+800)/28); dt.normalMap.repeat.copy(dt.map.repeat);
    const tm=new THREE.Mesh(tg,_pm(dt,{vertexColors:true,roughness:1})); tm.position.z=cz; tm.receiveShadow=true; scene.add(tm);

    let forest=0,coast=0;
    for(let a=0;a<5200&&forest<760;a++){
      at(R()); const side=R()<.5?-1:1, lat=112+R()*210;
      const x=V.x+N.x*lat*side, z=V.z+N.z*lat*side, h=tH(x,z);
      if(h<.9||h>78)continue;
      if(Math.hypot(tH(x+4,z)-h,tH(x,z+4)-h)/4>.75)continue;
      if(h<4.5){ if(coast<150&&R()<.8){coast++;addPalm(x,h,z,1.4+R()*.9);} continue; }
      if(R()>1-h/90)continue;
      forest++; const ht=3+R()*3, cs=2.8+R()*2.2, dark=1-h/170, g=_mx([.05,.28,.07],[.18,.48,.11],R());
      LM.tTrunk.push(M(x,h-.4,z,0,R()*6,0,.7+R()*.4,ht,.7+R()*.4));
      LM.tCan.push(M(x,h+ht+cs*.35,z,0,R()*6,0,cs,cs*.85,cs)); LM.tCanC.push(new THREE.Color(g[0]*dark,g[1]*dark,g[2]*dark));
      LM.tCan.push(M(x+(R()-.5)*cs*.9,h+ht+cs*.8,z+(R()-.5)*cs*.9,0,R()*6,0,cs*.7,cs*.65,cs*.7)); LM.tCanC.push(new THREE.Color(g[0]*dark*1.15,g[1]*dark*1.15,g[2]*dark*1.15));
    }
    for(let a=0,b=0;a<2200&&b<240;a++){
      at(R()); const side=R()<.5?-1:1, lat=108+R()*60, x=V.x+N.x*lat*side, z=V.z+N.z*lat*side, h=tH(x,z);
      if(h<-.5||h>1.7)continue; b++; const s=.9+R()*R()*3.6;
      addBoulder(x,h+s*.2,z,s); if(R()<.2)addDrift(x+2,h,z);
    }
  }

  // ---------- build the instanced decor ----------
  const inst=(geo,mat,list,cast,cols)=>{ if(!list.length)return null;
    const m=new THREE.InstancedMesh(geo,mat,list.length);
    for(let i=0;i<list.length;i++){m.setMatrixAt(i,list[i]); if(cols)m.setColorAt(i,cols[i]);}
    m.instanceMatrix.needsUpdate=true; if(m.instanceColor)m.instanceColor.needsUpdate=true;
    m.castShadow=!!cast; m.frustumCulled=false; scene.add(m); return m; };
  inst(trunkG,barkM,LM.trunk,true);
  inst(frondG,_pm(_leafT(),{roughness:.7,side:THREE.DoubleSide}),LM.frond,true);
  inst(new THREE.SphereGeometry(.24,8,6),new THREE.MeshStandardMaterial({color:0x6b4423}),LM.nut);
  inst(_warp(new THREE.IcosahedronGeometry(1,2),.5,2,3),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),LM.bush,true,LM.bushC);
  inst(new THREE.SphereGeometry(.16,6,5),new THREE.MeshBasicMaterial({color:0xffffff}),LM.flower,false,LM.flowerC);
  { const pg=new THREE.CylinderGeometry(.07,.09,2.6,6), fg=new THREE.SphereGeometry(.22,8,6); pg.translate(0,1.3,0); fg.translate(0,2.75,0);
    inst(pg,barkM,LM.tiki); inst(fg,flameM,LM.tiki); }
  inst(_warp(new THREE.IcosahedronGeometry(1,2),.7,.9,5),rockM,LM.boulder,true);
  inst(_warp(new THREE.IcosahedronGeometry(1,2),.7,.9,9),rockM,LM.boulder2,true);
  inst(new THREE.CylinderGeometry(.2,.26,3.6,6),barkM,LM.drift);
  { const tg2=new THREE.CylinderGeometry(.35,.6,1,6); tg2.translate(0,.5,0);
    inst(tg2,new THREE.MeshStandardMaterial({color:0x5a3f28,roughness:1,flatShading:true}),LM.tTrunk);
    inst(_warp(new THREE.IcosahedronGeometry(1,1),.5,1.5,4),new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),LM.tCan,true,LM.tCanC); }


  // ---------- checkpoint gates (+ banners) ----------
  gates=[];
  const gateMat=new THREE.MeshStandardMaterial({color:0xff7b1c,emissive:0x552200});
  const ropeM=new THREE.MeshStandardMaterial({color:0x222222}), footG=new THREE.CylinderGeometry(1.1,1.4,2.2,12), footM=new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.5,emissive:0x331500});
  const banner=(arch,txt,bg,fg,w,y)=>{ const b=new THREE.Mesh(new THREE.PlaneGeometry(w,w/4),new THREE.MeshBasicMaterial({map:_bannerTex(txt,bg,fg)}));
    b.position.set(0,y,0); b.rotation.y=Math.PI; arch.add(b);
    [-1,1].forEach(s=>mesh(new THREE.CylinderGeometry(.07,.07,.9,5),ropeM,s*(w/2-1),y+w/8+.4,0,arch)); };
  GATE_T.forEach((t,idx)=>{ at(t);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(16,.4,8,28,Math.PI),gateMat);
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z); arch.userData.t=t;
    [-16,16].forEach(x=>mesh(footG,footM,x,.8,0,arch,true));
    banner(arch,'CHECKPOINT '+(idx+1),'#ff7b1c','#ffffff',11,12.7);
    scene.add(arch); scenery.push(arch); gates.push({t,passed:false,arch}); });
  [[0.014,'START','#1f9d55','#ffffff'],[0.995,'FINISH','#f5b301','#1a1a1a']].forEach(([t,txt,bg,fg],idx)=>{ at(t);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(16.5,.45,8,28,Math.PI),
      new THREE.MeshStandardMaterial({color:idx?0xf5b301:0x2ecc71,emissive:idx?0x553a00:0x0a4422}));
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z);
    [-16.5,16.5].forEach(x=>mesh(footG,footM,x,.8,0,arch,true));
    banner(arch,txt,bg,fg,13,12.4); scene.add(arch); });

  // ---------- direction arrows ----------
  { const ash=new THREE.Shape(); ash.moveTo(0,2.0); ash.lineTo(1.8,-.6); ash.lineTo(.9,-.6); ash.lineTo(0,.7); ash.lineTo(-.9,-.6); ash.lineTo(-1.8,-.6); ash.lineTo(0,2.0);
    const arrowG=new THREE.ExtrudeGeometry(ash,{depth:.22,bevelEnabled:false}); arrowG.rotateX(Math.PI/2); arrowG.translate(0,.22,-.7);
    const nA=Math.floor(curveLen/46);
    const arrows=new THREE.InstancedMesh(arrowG,
      new THREE.MeshStandardMaterial({color:0xff7b1c,emissive:0x8a3000,emissiveIntensity:.8,roughness:.35,transparent:true,opacity:.95}),nA);
    for(let i=0;i<nA;i++){ at(.03+(i/nA)*.94);
      dummy.position.set(V.x,.30,V.z); dummy.rotation.set(0,Math.atan2(T.x,T.z),0);
      dummy.scale.setScalar(1); dummy.updateMatrix(); arrows.setMatrixAt(i,dummy.matrix); }
    arrows.frustumCulled=false; scene.add(arrows); }
  // checkered start line + finish line
  const checker=makeTex((x,s)=>{ const n=8,q=s/n;
    for(let i=0;i<n;i++)for(let j=0;j<2;j++){ x.fillStyle=(i+j)%2?'#111':'#fff'; x.fillRect(i*q,j*s/2,q,s/2);} },256,1);
  checker.repeat.set(6,1);
  [.009,.993].forEach(t=>{ at(t);
    const line=new THREE.Mesh(new THREE.PlaneGeometry(34,3.4),new THREE.MeshBasicMaterial({map:checker}));
    line.rotation.x=-Math.PI/2; line.rotateOnWorldAxis(new THREE.Vector3(0,1,0),Math.atan2(T.x,T.z)+Math.PI);
    line.position.set(V.x,.18,V.z); line.userData.t=t; scene.add(line); scenery.push(line); });

  // ---------- coins ----------
  coins=[];
  coinMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.85,.85,.18,18),new THREE.MeshStandardMaterial({color:0xffc400,emissive:0x664d00,metalness:.6,roughness:.25}),CONFIG.trackCoins);
  for(let i=0;i<CONFIG.trackCoins;i++){
    const t=.07+(i/(CONFIG.trackCoins-1))*.86;
    coins.push({t,lat:Math.sin(i*2.3)*6,taken:false});
  }
  scene.add(coinMesh);

  // ---------- obstacles: rocks near the lane + weathered pilings ----------
  obstacles=[];
  const nO=Math.round((4+Math.min(level,8))*LEN);
  for(let i=0;i<nO;i++){
    let t=.12+(i/nO)*.78+R()*.01; for(let k=0;k<3&&near(t,.016);k++)t+=.02;
    const lat=(i%2?1:-1)*(5+R()*4); at(t);
    const g=new THREE.Group(); g.userData.t=t;
    const rock=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(1.5,2),.7,.9,3+i),rockM);
    rock.position.set(V.x+N.x*lat,.5,V.z+N.z*lat); rock.rotation.y=R()*6; rock.castShadow=true; g.add(rock);
    mkFoam(g,rock.position.x,rock.position.z,2.1,2.1);
    scene.add(g); scenery.push(g); obstacles.push({t,lat,hit:false});
  }
  const plankG=new THREE.BoxGeometry(.3,.3,3.2);
  [.055,.20,.36,.52,.64,.80,.91].filter(t=>!near(t,.02)).slice(0,Math.round(3*LEN)).forEach(t=>{
    at(t); const g=new THREE.Group(); g.userData.t=t; const tx=T.x,tz=T.z;
    [-5,5].forEach(lat=>{ const px=V.x+N.x*lat, pz=V.z+N.z*lat;
      [[-.9,6.2],[0,4.6],[.9,5.4]].forEach(([o,h],k)=>{
        const p=mesh(new THREE.CylinderGeometry(.34,.44,h+1.4,9),woodM,px+tx*o+(R()-.5)*.3,h/2-.7,pz+tz*o+(R()-.5)*.3,g,true);
        p.rotation.z=(R()-.5)*.12; p.rotation.x=(R()-.5)*.12; });
      const beam=mesh(plankG,woodM,px,3.1,pz,g,true); beam.rotation.y=Math.atan2(tx,tz);
      mkFoam(g,px,pz,2.8,2.8);
      obstacles.push({t,lat,hit:false}); });
    scene.add(g); scenery.push(g); });

  // ---------- narrow cliff channels (just outside the buoys) ----------
  [.14,.46,.78].forEach(t0=>{
    const step=32/curveLen;
    for(let i=0;i<18;i++){ const t=t0+i*step; if(t>.97)break; at(t);
      [-1,1].forEach(s=>{ const rad=4.5+R()*3, lat=TW+1+rad*1.25+R()*3;
        const x=V.x+N.x*lat*s, z=V.z+N.z*lat*s, g=new THREE.Group(); g.userData.t=t;
        const c=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(rad,2),.7,.9,(R()*50)|0),cliffM);
        c.position.set(x,2.2,z); c.scale.y=1.5+R(); c.rotation.y=R()*3; c.castShadow=true; g.add(c);
        const sr=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(rad*.55,2),.7,.9,(R()*50)|0),rockM);
        sr.position.set(x+(R()-.5)*rad*1.6,.9,z+(R()-.5)*rad*1.6); sr.castShadow=true; g.add(sr);
        mkFoam(g,x,z,rad*1.15,rad*1.1); scene.add(g); scenery.push(g); }); } });

  // ---------- Jump Buster ramps: hazard deck, neon edges, boost ring (left / middle / right) ----------
  jumps.length=0;
  { const W=8,JL=12,HL=6,H0=.35,H1=3.0;
    const deckTex=makeTex((x,s)=>{ x.fillStyle='#14171d'; x.fillRect(0,0,s,s);
      x.fillStyle='#ffd21f'; for(let i=0;i<4;i++)x.fillRect(0,i*64+4,s,18);
      x.strokeStyle='#ffd21f'; x.lineWidth=16; x.lineJoin='miter';
      for(let r2=0;r2<3;r2++)for(let c2=0;c2<2;c2++){ const cx2=64+c2*128,cy2=60+r2*80;
        x.beginPath(); x.moveTo(cx2-42,cy2-22); x.lineTo(cx2,cy2+14); x.lineTo(cx2+42,cy2-22); x.stroke(); } },256,1);
    const hazTex=makeTex((x,s)=>{ x.fillStyle='#ffd21f'; x.fillRect(0,0,s,s); x.fillStyle='#14171d';
      for(let i=-3;i<4;i++){ x.beginPath(); x.moveTo(i*64,0); x.lineTo(i*64+32,0);
        x.lineTo(i*64+160,s); x.lineTo(i*64+128,s); x.fill(); } },256,1);
    const prof=new THREE.Shape(); prof.moveTo(-HL,-.5); prof.lineTo(HL,-.5); prof.lineTo(HL,H1); prof.lineTo(-HL,H0); prof.closePath();
    const bodyGeo=new THREE.ExtrudeGeometry(prof,{depth:W,bevelEnabled:false});
    bodyGeo.rotateY(-Math.PI/2); bodyGeo.translate(W/2,0,0);
    const slopeLen=Math.hypot(JL,H1-H0), slope=Math.atan2(H1-H0,JL), midY=(H0+H1)/2;
    const blackMat=new THREE.MeshStandardMaterial({color:0x14171d,roughness:.6,metalness:.2});
    const deckMat=new THREE.MeshStandardMaterial({map:deckTex,roughness:.55,metalness:.1});
    const sideMat=new THREE.MeshStandardMaterial({map:hazTex,roughness:.6,side:THREE.DoubleSide});
    const neonMat=new THREE.MeshBasicMaterial({color:0xff6a1a});
    const ringMat=new THREE.MeshStandardMaterial({color:0xff8a1f,emissive:0xff5a00,emissiveIntensity:.9,roughness:.4});
    JUMP.forEach(([t,lat])=>{
      at(t);
      const g=new THREE.Group(); g.position.set(V.x+N.x*lat,0,V.z+N.z*lat);
      g.rotation.y=Math.atan2(T.x,T.z); g.userData.t=t;
      const body=new THREE.Mesh(bodyGeo,blackMat); body.castShadow=true; g.add(body);
      const deck=new THREE.Mesh(new THREE.PlaneGeometry(W,slopeLen),deckMat);
      deck.rotation.x=-Math.PI/2-slope; deck.position.y=midY+.04; g.add(deck);
      [-1,1].forEach(s=>{ const side=new THREE.Mesh(new THREE.ShapeGeometry(prof),sideMat);
        side.rotation.y=-Math.PI/2; side.position.x=s*(W/2+.02); if(s>0)side.scale.x=-1; g.add(side);
        const edge=new THREE.Mesh(new THREE.BoxGeometry(.16,.12,slopeLen),neonMat);
        edge.position.set(s*(W/2-.08),midY+.1,0); edge.rotation.x=-slope; g.add(edge); });
      const lip=new THREE.Mesh(new THREE.BoxGeometry(W,.14,.26),neonMat);
      lip.position.set(0,H1+.06,HL-.05); g.add(lip);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(3.6,.26,12,40),ringMat);
      ring.position.set(0,6.2,HL+8); ring.castShadow=true; g.add(ring);
      const ringIn=new THREE.Mesh(new THREE.TorusGeometry(3.0,.09,8,40),new THREE.MeshBasicMaterial({color:0xff3030}));
      ringIn.position.copy(ring.position); g.add(ringIn); g.userData.ringIn=ringIn;
      scene.add(g); scenery.push(g);
      jumps.push({t,lat,halfW:W/2});
    });
  }
}


function jetSki(colorHex){
  const T=THREE, g=new T.Group();
  const BOAT_SIZE=1.75/1.5;   // total scale = 1.5 * BOAT_SIZE = 1.75
  g.scale.setScalar(1.5*BOAT_SIZE);
  const C=jetSki._c||(jetSki._c={});
  const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const tex=(c,rep,lin)=>{const t=new T.CanvasTexture(c);if(!lin)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep[0],rep[1]);}return t;};
  const clamp01=v=>Math.min(1,Math.max(0,v));
  const ss=(a,b,x)=>{x=clamp01((x-a)/(b-a));return x*x*(3-2*x);};
  const R=(s=>()=>{s=(s*16807)%2147483647;return s/2147483647;})(20260);

  // ---------- colours ----------
  const base=new T.Color(colorHex), WH=new T.Color(0xffffff), BK=new T.Color(0);
  const sh=k=>'#'+(k>=0?base.clone().lerp(WH,k):base.clone().lerp(BK,-k)).getHexString();
  const c0=sh(0), cL=sh(.32), cD=sh(-.4), cDD=sh(-.68);
  const bh=base.getHex(), BR=(bh>>16)&255, BG=(bh>>8)&255, BB=bh&255;

  // ---------- shared, colour-independent resources ----------
  if(!C.sh){
    const S={};
    {const N=128,faces=[];                       // procedural sky cube (reflections)
     const side=sun=>{const c=mk(N,N),x=c.getContext('2d'),gr=x.createLinearGradient(0,0,0,N);
       gr.addColorStop(0,'#2f6fb4');gr.addColorStop(.42,'#8fc0e6');gr.addColorStop(.5,'#e4f3fc');gr.addColorStop(.52,'#4f9bcb');gr.addColorStop(.75,'#14598f');gr.addColorStop(1,'#08365c');
       x.fillStyle=gr;x.fillRect(0,0,N,N);x.fillStyle='rgba(255,255,255,.4)';
       for(let i=0;i<6;i++){x.beginPath();x.ellipse(R()*N,N*(.1+R()*.25),14+R()*22,4+R()*5,0,0,6.3);x.fill();}
       if(sun){const g2=x.createRadialGradient(sun[0]*N,sun[1]*N,1,sun[0]*N,sun[1]*N,N*.28);
         g2.addColorStop(0,'rgba(255,255,240,1)');g2.addColorStop(.3,'rgba(255,248,215,.6)');g2.addColorStop(1,'rgba(255,248,215,0)');x.fillStyle=g2;x.fillRect(0,0,N,N);}
       return c;};
     const flat=(a,b)=>{const c=mk(N,N),x=c.getContext('2d'),q=x.createRadialGradient(N/2,N/2,4,N/2,N/2,N*.75);q.addColorStop(0,a);q.addColorStop(1,b);x.fillStyle=q;x.fillRect(0,0,N,N);return c;};
     const top=flat('#5a9fdc','#2a6cb4');const tx=top.getContext('2d');tx.fillStyle='rgba(255,255,255,.5)';
     for(let i=0;i<7;i++){tx.beginPath();tx.ellipse(R()*N,R()*N,10+R()*20,4+R()*6,R()*3,0,6.3);tx.fill();}
     faces.push(side([.62,.3]),side(),top,flat('#1d78b4','#0a4170'),side([.3,.28]),side());
     const e=new T.CubeTexture(faces);e.colorSpace=T.SRGBColorSpace;e.needsUpdate=true;S.env=e;}

    {const W=256,H=512,c=mk(W,H),x=c.getContext('2d');           // black hull plastic
     const gr=x.createLinearGradient(0,0,W,0);
     gr.addColorStop(0,'#2a3340');gr.addColorStop(.12,'#171d26');gr.addColorStop(.5,'#0c1117');gr.addColorStop(.88,'#171d26');gr.addColorStop(1,'#2a3340');
     x.fillStyle=gr;x.fillRect(0,0,W,H);
     x.fillStyle='rgba(120,140,165,.30)';x.fillRect(W*.494,0,W*.012,H);
     x.fillStyle='rgba(120,140,165,.16)';[.2,.8,.34,.66].forEach(u=>x.fillRect(W*u-1,H*.1,2,H*.75));
     x.fillStyle='rgba(150,175,200,.16)';x.fillRect(0,0,W*.05,H);x.fillRect(W*.95,0,W*.05,H);
     x.strokeStyle='rgba(185,205,225,.07)';
     for(let i=0;i<110;i++){const px=R()*W,py=R()*H;x.beginPath();x.moveTo(px,py);x.lineTo(px+(R()-.5)*6,py+16+R()*70);x.stroke();}
     for(let i=0;i<2600;i++){x.fillStyle='rgba(255,255,255,'+(.02+R()*.05)+')';x.fillRect(R()*W,R()*H,1.4,1.4);}
     S.belly=tex(c);}

    {const N=256,c=mk(N,N),x=c.getContext('2d');                 // quilted seat
     x.fillStyle='#171b22';x.fillRect(0,0,N,N);x.lineWidth=4;x.strokeStyle='#06080b';
     for(let k=-N;k<=2*N;k+=64){x.beginPath();x.moveTo(k,0);x.lineTo(k+N,N);x.stroke();x.beginPath();x.moveTo(k,N);x.lineTo(k+N,0);x.stroke();}
     x.lineWidth=1.2;x.strokeStyle='rgba(165,180,200,.5)';
     for(let k=-N;k<=2*N;k+=64){x.beginPath();x.moveTo(k+3,0);x.lineTo(k+N+3,N);x.stroke();x.beginPath();x.moveTo(k+3,N);x.lineTo(k+N+3,0);x.stroke();}
     for(let i=0;i<2400;i++){x.fillStyle='rgba(255,255,255,'+(.015+R()*.04)+')';x.fillRect(R()*N,R()*N,1.3,1.3);}
     S.seat=tex(c,[2,3]);}

    {const N=128,c=mk(N,N),x=c.getContext('2d');                 // diamond grip mat
     x.fillStyle='#10141a';x.fillRect(0,0,N,N);x.fillStyle='#2b323b';
     for(let gy=0;gy<N;gy+=16)for(let gx=0;gx<N;gx+=16){x.beginPath();x.moveTo(gx+8,gy+2);x.lineTo(gx+14,gy+8);x.lineTo(gx+8,gy+14);x.lineTo(gx+2,gy+8);x.closePath();x.fill();}
     S.mat=tex(c,[2,9]);}

    {const N=128,c=mk(N,N),x=c.getContext('2d'),im=x.createImageData(N,N);   // plastic grain (bump)
     for(let i=0;i<N*N;i++){const v=110+R()*60;im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=v;im.data[i*4+3]=255;}
     x.putImageData(im,0,0);S.grain=tex(c,[6,6],true);}

    {const W=512,H=256,c=mk(W,H),x=c.getContext('2d');           // face
     const gr=x.createLinearGradient(0,0,0,H);gr.addColorStop(0,'#f2bf94');gr.addColorStop(.6,'#f6c9a0');gr.addColorStop(1,'#e3ac80');
     x.fillStyle=gr;x.fillRect(0,0,W,H);
     x.fillStyle='rgba(205,130,95,.55)';[0,256].forEach(cx=>{x.beginPath();x.ellipse(cx,134,13,22,0,0,6.3);x.fill();});
     const fx=128;x.fillStyle='rgba(240,120,110,.38)';[-44,44].forEach(o=>{x.beginPath();x.ellipse(fx+o,158,13,9,0,0,6.3);x.fill();});
     x.strokeStyle='#2b1a12';x.lineCap='round';x.lineWidth=5;
     [-1,1].forEach(s=>{x.beginPath();x.moveTo(fx+s*18,114);x.quadraticCurveTo(fx+s*32,104,fx+s*46,112);x.stroke();});
     [-1,1].forEach(s=>{x.fillStyle='#fffaf3';x.beginPath();x.ellipse(fx+s*32,136,11,13,0,0,6.3);x.fill();
       x.fillStyle='#35200f';x.beginPath();x.ellipse(fx+s*32,137,8.5,11,0,0,6.3);x.fill();
       x.fillStyle='#0d0805';x.beginPath();x.ellipse(fx+s*32,138,5,7,0,0,6.3);x.fill();
       x.fillStyle='#fff';x.beginPath();x.arc(fx+s*32+3,132,3,0,6.3);x.fill();});
     x.fillStyle='rgba(150,85,55,.35)';x.beginPath();x.ellipse(fx,157,6,4,0,0,6.3);x.fill();
     x.fillStyle='#6f1a26';x.beginPath();x.ellipse(fx,178,19,13,0,0,Math.PI);x.fill();
     x.fillStyle='#fff';x.fillRect(fx-16,177,32,5);x.fillStyle='#d9576a';x.beginPath();x.ellipse(fx,187,10,5,0,Math.PI,6.3);x.fill();
     S.face=tex(c);}

    {const c=mk(64,64),x=c.getContext('2d'),gr=x.createRadialGradient(32,32,1,32,32,30);   // droplet
     gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.35,'rgba(255,255,255,.75)');gr.addColorStop(1,'rgba(255,255,255,0)');
     x.fillStyle=gr;x.fillRect(0,0,64,64);S.drop=new T.CanvasTexture(c);}

    {const W=256,H=512,c=mk(W,H),x=c.getContext('2d');           // foam wake
     const blob=(px,py,r,a)=>{const gr=x.createRadialGradient(px,py,0,px,py,r);gr.addColorStop(0,'rgba(255,255,255,'+a+')');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.beginPath();x.arc(px,py,r,0,6.3);x.fill();};
     for(let i=0;i<2600;i++){const py=R()*H,f=py/H,fade=Math.pow(1-f,1.1),m=R();let px;
       if(m<.42)px=W*(.04+R()*.17);else if(m<.84)px=W*(.79+R()*.17);else px=W*(.3+R()*.4);
       if(m>=.84&&R()<.5)px=W*(.46+R()*.08);blob(px,py,2+R()*9,(.10+R()*.22)*fade+.02*fade);}
     x.globalCompositeOperation='destination-in';
     let mg=x.createLinearGradient(0,0,0,H);mg.addColorStop(0,'rgba(0,0,0,.95)');mg.addColorStop(.7,'rgba(0,0,0,.5)');mg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=mg;x.fillRect(0,0,W,H);
     mg=x.createLinearGradient(0,0,W,0);mg.addColorStop(0,'rgba(0,0,0,0)');mg.addColorStop(.1,'#000');mg.addColorStop(.9,'#000');mg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=mg;x.fillRect(0,0,W,H);
     S.wake=new T.CanvasTexture(c);S.wake.colorSpace=T.SRGBColorSpace;}
    C.sh=S;
  }
  const SH=C.sh, env=SH.env;

  // ---------- hull: lofted sections, stern(t=0) -> bow(t=1) ----------
  // pointed bow, bow rising ~50% above the stern, black lower hull with a blue overhanging lip,
  // sculpted deck (foot wells, centre tunnel, raised hood)
  const L0=-2.3, L1=3.0, NS=64, NJ=40;
  const sec=t=>{
    const b=ss(.45,1,t);
    let w=(.86+.10*ss(0,.4,t))*Math.sqrt(Math.max(0,1-Math.pow(b,2.3)));   // full, rounded bow
    const top=.70+.05*t+.34*Math.pow(ss(.5,.96,t),1.1)-.10*ss(.96,1,t);
    const bot=.02+.72*Math.pow(ss(.36,1,t),1.35);
    let k=1;if(t<.04){const q=1-t/.04;k=.85+.15*Math.sqrt(Math.max(0,1-q*q));}
    return{w:Math.max(w*k,.025),yc:(top+bot)/2,h:Math.max((top-bot)/2*k,.05)};
  };
  if(!C.geo){
    const ring=[];
    for(let i=0;i<=NS;i++){const t=i/NS,q=sec(t),z=L0+(L1-L0)*t,row=[];
      for(let j=0;j<NJ;j++){
        const a=j/NJ*Math.PI*2,s=Math.sin(a),c=Math.cos(a),up=c>=0;
        const f=1-.05*(1-ss(-.5,.1,c));                       // lip: lower hull tucks in under the deck edge
        const x=q.w*Math.sign(s)*Math.pow(Math.abs(s),up?.8:.95)*f;
        let y=q.yc+q.h*Math.sign(c)*Math.pow(Math.abs(c),up?.6:1);
        if(up){const xn=Math.min(1,Math.abs(x)/q.w),k=ss(0,.5,c);
          y+=k*(-.07*ss(.12,.2,t)*(1-ss(.55,.65,t))*ss(.45,.6,xn)*(1-ss(.9,1,xn))      // foot wells
               +.07*ss(.2,.3,t)*(1-ss(.6,.7,t))*(1-ss(.35,.5,xn))                      // seat tunnel
               +.14*ss(.55,.68,t)*(1-ss(.9,.97,t))*Math.pow(Math.max(0,1-xn),1.2));}  // hood
        row.push([x,y,z]);}
      ring.push(row);}
    const loft=js=>{const n=js.length,pos=[],uv=[],idx=[];
      for(let i=0;i<=NS;i++)for(let k=0;k<n;k++){const p=ring[i][js[k]%NJ];pos.push(p[0],p[1],p[2]);uv.push(k/(n-1),i/NS);}
      for(let i=0;i<NS;i++)for(let k=0;k<n-1;k++){const A=i*n+k,B=A+1,D=(i+1)*n+k+1,E=(i+1)*n+k;idx.push(A,E,B,B,E,D);}
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(idx);geo.computeVertexNormals();return geo;};
    const paintJ=[],bellyJ=[];for(let j=28;j<=50;j++)paintJ.push(j);for(let j=12;j<=28;j++)bellyJ.push(j);
    const cp=[0,0,0];ring[0].forEach(p=>{cp[0]+=p[0]/NJ;cp[1]+=p[1]/NJ;cp[2]+=p[2]/NJ;});
    const cpos=[cp[0],cp[1],cp[2]],cuv=[.5,.5],cidx=[];
    for(let j=0;j<NJ;j++){const p=ring[0][j];cpos.push(p[0],p[1],p[2]);cuv.push(.5+p[0]*.5,(p[1]-.02)*1.4);}
    for(let j=0;j<NJ;j++)cidx.push(0,1+j,1+(j+1)%NJ);
    const cap=new T.BufferGeometry();cap.setAttribute('position',new T.Float32BufferAttribute(cpos,3));cap.setAttribute('uv',new T.Float32BufferAttribute(cuv,2));cap.setIndex(cidx);cap.computeVertexNormals();
    const rail=j=>{const pts=[];for(let i=2;i<=NS-1;i++){const p=ring[i][j];pts.push(new T.Vector3(p[0]*1.01,p[1],p[2]));}
      return new T.TubeGeometry(new T.CatmullRomCurve3(pts),110,.05,8,false);};
    C.geo={paint:loft(paintJ),belly:loft(bellyJ),cap,railR:rail(12),railL:rail(28)};
  }
  const G=C.geo;

  // ---------- colour-dependent textures ----------
  const ck='k'+colorHex;
  if(!C[ck]){
    const X={};
    {const W=512,H=1024,c=mk(W,H),x=c.getContext('2d');          // hull paint
     let gr=x.createLinearGradient(0,0,W,0);
     gr.addColorStop(0,cD);gr.addColorStop(.2,c0);gr.addColorStop(.5,sh(.12));gr.addColorStop(.8,c0);gr.addColorStop(1,cD);
     x.fillStyle=gr;x.fillRect(0,0,W,H);
     gr=x.createLinearGradient(0,H,0,0);gr.addColorStop(0,'rgba(0,0,0,.30)');gr.addColorStop(.45,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(255,255,255,.12)');
     x.fillStyle=gr;x.fillRect(0,0,W,H);
     const Xp=u=>W*u,Yp=t=>H*(1-t);
     const stripe=(u0,w0,t0,t1,col)=>{x.fillStyle=col;x.beginPath();x.moveTo(Xp(u0-w0),Yp(t0));x.lineTo(Xp(u0+w0),Yp(t0));x.lineTo(Xp(u0+w0*.35),Yp(t1));x.lineTo(Xp(u0-w0*.35),Yp(t1));x.closePath();x.fill();};
     [.2,.8].forEach(u=>{stripe(u,.016,.08,.92,'#f4f8ff');stripe(u+(u<.5?.04:-.04),.006,.08,.9,cDD);});
     x.lineJoin='round';x.lineCap='round';                         // dark hood chevron
     x.strokeStyle=cDD;x.lineWidth=22;x.beginPath();x.moveTo(Xp(.27),Yp(.50));x.lineTo(Xp(.5),Yp(.70));x.lineTo(Xp(.73),Yp(.50));x.stroke();
     x.strokeStyle='rgba(255,255,255,.28)';x.lineWidth=3;x.beginPath();x.moveTo(Xp(.27),Yp(.525));x.lineTo(Xp(.5),Yp(.725));x.lineTo(Xp(.73),Yp(.525));x.stroke();
     x.strokeStyle='rgba(0,0,0,.30)';x.lineWidth=2;                // panel lines
     [.44,.56].forEach(u=>{x.beginPath();x.moveTo(Xp(u),Yp(.22));x.lineTo(Xp(u),Yp(.46));x.stroke();});
     for(let i=0;i<9000;i++){const light=R()<.6;x.fillStyle=light?'rgba(255,255,255,'+(.04+R()*.08)+')':'rgba(0,0,0,'+(.04+R()*.06)+')';x.fillRect(R()*W,R()*H,1+R()*1.4,1+R()*1.4);}
     X.paint=tex(c);}

    {const W=512,H=512,c=mk(W,H),x=c.getContext('2d');           // life vest
     let gr=x.createLinearGradient(0,0,0,H);gr.addColorStop(0,cL);gr.addColorStop(.5,c0);gr.addColorStop(.7,cD);x.fillStyle=gr;x.fillRect(0,0,W,H);
     x.strokeStyle='rgba(0,0,30,.30)';x.lineWidth=3;
     for(let y=88;y<330;y+=34){x.beginPath();x.moveTo(0,y);x.lineTo(W,y);x.stroke();}
     [58,198,314,454,384].forEach(sx=>{x.beginPath();x.moveTo(sx,70);x.lineTo(sx,330);x.stroke();});
     x.strokeStyle='#cfd6df';x.lineWidth=4;x.beginPath();x.moveTo(128,64);x.lineTo(128,330);x.stroke();
     const by=H*.64,bh2=H*.075;x.fillStyle='#10141a';x.fillRect(0,by,W,bh2);
     x.fillStyle='#aab2bd';x.fillRect(112,by-3,32,bh2+6);x.fillStyle='#10141a';x.fillRect(119,by+5,18,bh2-10);
     x.fillStyle=cD;[68,168,326,426].forEach(tx=>x.fillRect(tx,by-9,20,bh2+18));
     x.fillStyle='#0f131a';x.fillRect(0,H*.715,W,H);x.fillStyle=cDD;x.fillRect(0,0,W,34);
     for(let i=0;i<3500;i++){x.fillStyle='rgba(255,255,255,'+(.02+R()*.04)+')';x.fillRect(R()*W,R()*H,1.3,1.3);}
     X.vest=tex(c);}

    const helmet=(thS,thL,phS,phL,band)=>{                        // analytic stripes stay parallel on the sphere
      const W=256,H=128,c=mk(W,H),x=c.getContext('2d'),im=x.createImageData(W,H),d=im.data;
      const LR=BR+(255-BR)*.74,LG=BG+(255-BG)*.74,LB=BB+(255-BB)*.74;
      for(let py=0;py<H;py++)for(let px=0;px<W;px++){
        const u=(px+.5)/W,v=(py+.5)/H,th=thS+v*thL,ph=phS+u*phL,ex=Math.abs(-Math.cos(ph)*Math.sin(th));
        const s=Math.max(1-ss(.07,.086,ex),ss(.145,.158,ex)*(1-ss(.185,.198,ex)));
        const sd=1.10-.38*th/Math.PI,trim=band&&v>.93?.32:1,i=(py*W+px)*4;
        d[i]=clamp01((BR*sd*(1-s*.92)+LR*s*.92)/255)*255*trim;
        d[i+1]=clamp01((BG*sd*(1-s*.92)+LG*s*.92)/255)*255*trim;
        d[i+2]=clamp01((BB*sd*(1-s*.92)+LB*s*.92)/255)*255*trim;d[i+3]=255;}
      x.putImageData(im,0,0);return tex(c);};
    X.hDome=helmet(0,Math.PI*.5,0,Math.PI*2,false);
    X.hBand=helmet(Math.PI*.5,Math.PI*.23,Math.PI/2+.85,Math.PI*2-1.7,true);
    C[ck]=X;
  }
  const X=C[ck];

  // ---------- materials ----------
  const phys=o=>{const m=new T.MeshPhysicalMaterial(o);m.envMap=env;return m;};
  const std=o=>{const m=new T.MeshStandardMaterial(o);m.envMap=env;return m;};
  const paint=phys({map:X.paint,roughness:.34,metalness:.14,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:.9});
  const paintPlain=phys({color:colorHex,roughness:.32,metalness:.12,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:.9});
  const bellyM=std({map:SH.belly,bumpMap:SH.belly,bumpScale:.8,roughness:.42,metalness:.1,envMapIntensity:.8});
  const dark=std({color:0x151b24,roughness:.5,metalness:.05,bumpMap:SH.grain,bumpScale:.5,envMapIntensity:.8});
  const rubber=std({color:0x0c0f14,roughness:.82,envMapIntensity:.4});
  const glossDark=phys({color:0x0a1018,roughness:.12,metalness:.3,clearcoat:1,clearcoatRoughness:.03,envMapIntensity:1.3});
  const metal=std({color:0x8b95a3,roughness:.32,metalness:.9,envMapIntensity:1.1});
  const glass=phys({color:0x9fd4f2,roughness:.04,metalness:0,transparent:true,opacity:.38,clearcoat:1,envMapIntensity:1.6,side:T.DoubleSide,depthWrite:false});
  const seatM=std({map:SH.seat,bumpMap:SH.seat,bumpScale:1.6,roughness:.55,envMapIntensity:.7});
  const matM=std({map:SH.mat,bumpMap:SH.mat,bumpScale:1.2,roughness:.85,envMapIntensity:.3});
  const skin=std({color:0xf3c39a,roughness:.6,envMapIntensity:.4,emissive:0x5a3a22,emissiveIntensity:.5});
  const faceM=std({map:SH.face,roughness:.6,envMapIntensity:.4,emissive:0xffffff,emissiveMap:SH.face,emissiveIntensity:.28});
  const vestM=std({map:X.vest,bumpMap:X.vest,bumpScale:1.0,roughness:.78,envMapIntensity:.45});
  const shorts=std({color:0x12171f,roughness:.9,envMapIntensity:.3});
  const shoe=std({color:0x2b2f36,roughness:.7,envMapIntensity:.4});
  const helm=m=>phys({map:m,roughness:.28,metalness:.1,clearcoat:1,clearcoatRoughness:.06,envMapIntensity:1.2});
  const helmD=helm(X.hDome), helmB=helm(X.hBand);helmB.side=T.DoubleSide;

  const deck=new T.Group();deck.position.y=.16;g.add(deck);
  const add=(geo,m,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.set(rx,ry,rz);deck.add(o);return o;};
  const Yv=new T.Vector3(0,1,0);
  const limb=(a,b,r,m)=>{const A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),len=d.length();
    const o=new T.Mesh(new T.CapsuleGeometry(r,Math.max(.01,len-2*r),5,12),m);
    o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(Yv,d.normalize());deck.add(o);return o;};

  // ---------- hull ----------
  const hullP=new T.Mesh(G.paint,paint), hullB=new T.Mesh(G.belly,bellyM);
  g.add(hullP,hullB,new T.Mesh(G.cap,bellyM),new T.Mesh(G.railR,rubber),new T.Mesh(G.railL,rubber));

  // ---------- deck hardware ----------
  add(new T.SphereGeometry(1,32,20),paintPlain,0,.80,1.25,.52,.26,1.15);                  // raised hood
  add(new T.SphereGeometry(1,24,12),dark,0,.90,.50,.58,.12,.50);                           // trim ring
  add(new T.SphereGeometry(1,24,16),glossDark,0,1.0,.50,.38,.16,.38);                     // dash
  add(new T.SphereGeometry(1,20,10,0,Math.PI*2,0,Math.PI*.42),glass,0,1.02,.98,.34,.30,.30,-.45); // windscreen
  [-1,1].forEach(s=>{
    add(new T.BoxGeometry(.30,.06,.18),dark,s*.50,.95,.56,1,1,1,0,s*-.30,s*.10);          // mirror wings
    add(new T.BoxGeometry(.10,.02,.55),glossDark,s*.30,1.0,1.45,1,1,1,.18,s*.2,0);        // hood vents
    add(new T.BoxGeometry(.34,.03,1.3),matM,s*.58,.59,-.35);                               // foot mats
    add(new T.BoxGeometry(.16,.20,.9),paintPlain,s*.82,.55,-1.55,1,1,1,0,s*.05,0);         // rear sponsons
  });
  add(new T.SphereGeometry(1,28,16),seatM,0,.78,-.85,.46,.26,1.0);                         // rider seat
  add(new T.SphereGeometry(1,24,14),seatM,0,.84,-1.62,.42,.18,.55);                        // passenger pad
  add(new T.TorusGeometry(.3,.03,8,20,Math.PI),metal,0,.62,-2.05);                         // grab handle
  add(new T.SphereGeometry(1,16,12),rubber,0,.71,2.93,.11,.07,.10);                      // bow bumper
  add(new T.BoxGeometry(.90,.10,.16),dark,0,.56,-2.12);                                    // rear bumper
  add(new T.CylinderGeometry(.21,.24,.24,20),metal,0,.21,-2.30,1,1,1,Math.PI/2);
  // electric jet fan (duct + 3-blade propeller + hub); spun by jetSki.update()
  const duct=std({color:0x1b222c,roughness:.45,metalness:.4,side:T.DoubleSide,envMapIntensity:.9});
  const fanM=std({color:colorHex,roughness:.3,metalness:.45,envMapIntensity:1.1,side:T.DoubleSide});   // blades follow boat colour
  const hubM=std({color:cD,roughness:.3,metalness:.5,envMapIntensity:1.1});
  add(new T.CylinderGeometry(.34,.34,.26,28,1,true),duct,0,-.01,-2.36,1,1,1,Math.PI/2);
  add(new T.TorusGeometry(.345,.03,10,32),paintPlain,0,-.01,-2.49);
  const fan=new T.Group();fan.position.set(0,-.01,-2.40);deck.add(fan);
  {const hub=new T.Mesh(new T.CylinderGeometry(.11,.13,.22,20),hubM);hub.rotation.x=Math.PI/2;fan.add(hub);
   const cap=new T.Mesh(new T.CylinderGeometry(.055,.055,.05,12),metal);cap.rotation.x=Math.PI/2;cap.position.z=-.12;fan.add(cap);
   for(let k=0;k<3;k++){const pv=new T.Group();pv.rotation.z=k/3*Math.PI*2;                    // 3 wide propeller blades
     const bl=new T.Mesh(new T.SphereGeometry(1,18,10),fanM);bl.scale.set(.125,.16,.014);
     bl.position.y=.18;bl.rotation.set(.12,.62,0);pv.add(bl);fan.add(pv);}}          // jet nozzle
  add(new T.CylinderGeometry(.06,.07,.42,10),dark,0,1.12,.50,1,1,1,.42);                   // steering column
  const barPivot=new T.Group();barPivot.position.set(0,1.28,.46);deck.add(barPivot);      // STEP4 v3: steering pivot
  {const bar=new T.Mesh(new T.CylinderGeometry(.05,.05,1.17,12),rubber);bar.rotation.z=Math.PI/2;barPivot.add(bar);} // handlebar

  // ---------- rider: Step 5 A1 Pro Racer (confirmed by Omar Faruk 2026-12-24) ----------
  // Full-face helmet + visor, slimmer taller torso, navy suit, vest back panel,
  // suit sleeves + gloves. Hull untouched; same builder for player + bots.
  const suitM=std({color:0x2e4a66,roughness:.65,envMapIntensity:.55});
  const gloveM=std({color:0x14181f,roughness:.8,envMapIntensity:.3});
  add(new T.SphereGeometry(1,28,20),suitM,0,1.50,-.42,.36,.62,.30,.36);
  add(new T.SphereGeometry(1,24,16),vestM,0,1.52,-.58,.29,.42,.16,.36);
  add(new T.SphereGeometry(.335,32,20),helmD,0,2.10,-.18);
  add(new T.SphereGeometry(.30,28,16),glossDark,0,2.10,-.02,.88,.52,.72); // visor
  add(new T.BoxGeometry(.34,.14,.20),helmD,0,1.88,.02); // chin bar
  const armPivots=[];
  [-1,1].forEach(s=>{
    // STEP4 v3: arm+hand in shoulder-pivot space so hands can follow grips.
    // Same capsule/sphere, same rest pose as original (shoulder->grip).
    const pivot=new T.Group();pivot.position.set(s*.48,1.70,-.22);deck.add(pivot);
    const handOff=new T.Vector3(s*.04,-.42,.68), armLen=handOff.length();
    const armMesh=new T.Mesh(new T.CapsuleGeometry(.105,Math.max(.01,armLen-.21),5,12),suitM);
    armMesh.position.copy(handOff).multiplyScalar(.5);
    armMesh.quaternion.setFromUnitVectors(Yv,handOff.clone().normalize());pivot.add(armMesh);
    const handMesh=new T.Mesh(new T.SphereGeometry(.115,16,12),gloveM);
    handMesh.position.copy(handOff);pivot.add(handMesh);
    armPivots.push({pivot,side:s,armMesh,handMesh,armLen});
    limb([s*.27,1.08,-.80],[s*.50,.98,-.12],.15,suitM);
    limb([s*.50,.98,-.12],[s*.56,.70,-.30],.09,suitM);
    add(new T.BoxGeometry(.2,.12,.34),shoe,s*.56,.64,-.26);
  });

  // ---------- wake, spray, waterline foam ----------
  const wp=[],wu=[],wi=[],RS=16;
  for(let r=0;r<=RS;r++){const f=r/RS,hw=.7+1.9*f,z=-2.0-7.5*f;wp.push(-hw,0,z,hw,0,z);wu.push(0,1-f,1,1-f);if(r<RS){const a=2*r;wi.push(a,a+1,a+2,a+1,a+3,a+2);}}
  const wakeGeo=new T.BufferGeometry();
  wakeGeo.setAttribute('position',new T.Float32BufferAttribute(wp,3));wakeGeo.setAttribute('uv',new T.Float32BufferAttribute(wu,2));
  wakeGeo.setIndex(wi);wakeGeo.computeVertexNormals();
  const wake=new T.Mesh(wakeGeo,new T.MeshBasicMaterial({map:SH.wake,transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false,toneMapped:false}));
  wake.position.y=-.18;wake.frustumCulled=false;g.add(wake);

  const N=46,pos=new Float32Array(N*3),seed=new Float32Array(N);
  for(let i=0;i<N;i++)seed[i]=Math.random();
  const sprayGeo=new T.BufferGeometry();sprayGeo.setAttribute('position',new T.BufferAttribute(pos,3));
  const sprayPts=new T.Points(sprayGeo,new T.PointsMaterial({color:0xf4fbff,size:.55,map:SH.drop,transparent:true,opacity:.95,depthWrite:false,toneMapped:false,fog:false}));
  sprayPts.frustumCulled=false;g.add(sprayPts);
  // water thrown by the fan: rooster-tail particles + churning foam disc (both fade with fan speed)
  const JN=70,jr=new Float32Array(JN*3);for(let i=0;i<JN*3;i++)jr[i]=Math.random();
  const jet=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(JN*3),3)),
    new T.PointsMaterial({color:0xeaf8ff,size:.5,map:SH.drop,transparent:true,opacity:0,depthWrite:false,toneMapped:false,fog:false}));
  jet.frustumCulled=false;g.add(jet);
  const churn=new T.Mesh(new T.CircleGeometry(1,28),new T.MeshBasicMaterial({map:SH.drop,transparent:true,opacity:0,depthWrite:false,toneMapped:false}));
  churn.rotation.x=-Math.PI/2;churn.position.set(0,.05,-2.9);g.add(churn);
  wake.material.opacity=0;wake.visible=sprayPts.visible=jet.visible=churn.visible=false;

  if(!C.foam){
    const W=288,H=480,c=mk(W,H),x=c.getContext('2d');
    const cx=px=>(px/3.6+.5)*W, cy=z=>(z+2.6)/6.0*H;
    const outline=k=>{x.beginPath();for(let i=0;i<=40;i++){const t=i/40,w=sec(t).w*k,z=L0+(L1-L0)*t;i?x.lineTo(cx(w),cy(z)):x.moveTo(cx(w),cy(z));}
      for(let i=40;i>=0;i--){const t=i/40,w=sec(t).w*k,z=L0+(L1-L0)*t;x.lineTo(cx(-w),cy(z));}x.closePath();};
    x.shadowColor='rgba(255,255,255,.9)';x.shadowBlur=16;x.strokeStyle='rgba(255,255,255,.55)';x.lineWidth=14;outline(1.04);x.stroke();
    x.shadowBlur=0;x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=5;outline(1.02);x.stroke();
    for(let i=0;i<1800;i++){const t=R(),w=sec(t).w*(1.04+R()*.22),z=L0+(L1-L0)*t+(R()-.5)*.2,side=R()<.5?-1:1;
      x.fillStyle='rgba(255,255,255,'+(.15+R()*.5)+')';x.beginPath();x.arc(cx(side*w),cy(z),1+R()*3.2,0,6.3);x.fill();}
    for(let i=0;i<500;i++){const px=(R()-.5)*1.5,z=-2.2-R()*.4;x.fillStyle='rgba(255,255,255,'+(.15+R()*.4)+')';x.beginPath();x.arc(cx(px),cy(z),1.5+R()*4,0,6.3);x.fill();}
    for(let i=0;i<260;i++){const t=.78+R()*.22,w=sec(t).w*(1.1+R()*.4),z=L0+(L1-L0)*t+R()*.3,side=R()<.5?-1:1;
      x.fillStyle='rgba(255,255,255,'+(.3+R()*.5)+')';x.beginPath();x.arc(cx(side*w),cy(z),1.5+R()*3.5,0,6.3);x.fill();}
    C.foam=new T.CanvasTexture(c);C.foam.colorSpace=T.SRGBColorSpace;
  }
  const foam=new T.Mesh(new T.PlaneGeometry(3.6,6.0),new T.MeshBasicMaterial({map:C.foam,transparent:true,opacity:.9,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2}));
  foam.rotation.x=-Math.PI/2;foam.position.set(0,.035,.4);g.add(foam);

  // ---------- shadows ----------
  g.traverse(o=>{if(o.isMesh&&o!==wake&&o!==foam&&o!==churn&&o.material!==glass)o.castShadow=true;});
  g.traverse(o=>{if(o.isMesh&&(o===hullP||o===hullB||o.material===seatM||o.material===vestM||o.material===faceM||o.material===paintPlain||o.material===dark))o.receiveShadow=true;});

  g.userData={wake,sprayPts,seed,fan,jet,jr,churn,spin:0,power:0,t:0,barPivot,armPivots}; // STEP4 v3 steering parts
  return g;
}

// Call every frame:  jetSki.update(boatGroup, dt, engineOn)
// engineOn=true  -> fan spins up, wake / spray / rooster-tail fade in.
// engineOn=false -> fan spins down, all water effects fade out and switch off.
// boatGroup.userData.power (0..1) tells you how strong the effect currently is.
// update() also animates the spray points, so remove any old spray animation from placeRacer.
jetSki.update=function(g,dt,on){
  const u=g.userData;if(!u||!u.fan)return;
  const MAX=20;   // fan speed in rad/s (was 32). Lower = slower rotation
  u.spin+=((on?MAX:0)-u.spin)*Math.min(1,dt*(on?2.5:1.2));
  if(!on&&u.spin<.3)u.spin=0;
  const p=u.power=u.spin/MAX;
  u.fan.rotation.z-=u.spin*dt;
  u.t+=dt*p;
  const vis=p>.01;
  u.wake.visible=u.sprayPts.visible=u.jet.visible=u.churn.visible=vis;
  if(!vis)return;
  u.wake.material.opacity=.55*p;u.sprayPts.material.opacity=.95*p;u.jet.material.opacity=.9*p;
  u.churn.material.opacity=.8*p;u.churn.scale.setScalar(.7+.5*p+.08*Math.sin(u.t*20));
  const a=u.jet.geometry.attributes.position,r=u.jr;
  for(let i=0;i<70;i++){const f=(u.t*1.7+r[i*3])%1,sp=(r[i*3+1]-.5)*(.25+f*1.0);
    a.setXYZ(i,sp,.08+Math.sin(f*Math.PI)*(.12+r[i*3+2]*.3),-2.7-f*3.2);}
  a.needsUpdate=true;
  const sq=u.sprayPts.geometry.attributes.position,sd=u.seed;        // bow spray + low stern spray
  for(let i=0;i<46;i++){const f=(u.t*.9+sd[i])%1,s=i%2?1:-1;
    if(i<26)sq.setXYZ(i,s*(.8+f*1.2),.1+Math.sin(f*Math.PI)*.55,1.8-f*2.8);
    else sq.setXYZ(i,(sd[i]-.5)*.6,.06+Math.sin(f*Math.PI)*.22,-2.7-f*2.2);}
  sq.needsUpdate=true;
};

function placeRacer(r){
  const t=Math.min(r.t,1);
  curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
  const bob=Math.sin(state.time*6+r.phase)*.14;
  const jump=r.jump>0?Math.sin((1-r.jump)*Math.PI)*8.5:0;
  r.obj.position.set(V.x+N.x*r.lat,.25+bob+jump,V.z+N.z*r.lat);
  r.obj.rotation.y=Math.atan2(T.x,T.z)+(r.psi||0); // STEP4: nose follows heading, not just spline
  r.obj.rotation.z=THREE.MathUtils.lerp(r.obj.rotation.z,(r.lean||0),.12);
  // STEP4 v3: handlebar + arms turn with steering. psi<0 = steer right
  // (nose-first sign), bar angle follows psi, hands stay on grips via
  // shoulder-pivot yaw solved from grip position.
  {const u=r.obj.userData;
   if(u.barPivot){const th=THREE.MathUtils.clamp((r.psi||0)*2.8,-.5,.5);u.barPivot.rotation.y=th;r.barAngle=th;
     u.armPivots.forEach(a=>{const gx=a.side*.52*Math.cos(th),gz=.46-a.side*.52*Math.sin(th);
       // hand exactly on grip; single-piece arm stretches/shortens along
       // its axis (elbow straighten/bend illusion, max ~25% at full lock)
       const tgt=_tgt.set(gx-a.side*.48,-.42,gz+.22),len=tgt.length();
       a.handMesh.position.copy(tgt);
       a.armMesh.position.copy(tgt).multiplyScalar(.5);
       a.armMesh.quaternion.setFromUnitVectors(_up,tgt.normalize());
       a.armMesh.scale.set(1,len/a.armLen,1);});}}
  const slip=THREE.MathUtils.clamp((r.psi||0)-(r.phi||0),-.2,.2); // v2: wake trails velocity, capped
  if(r.obj.userData.wake){r.obj.userData.wake.rotation.y=slip*.9; // v3: tail trails opposite travel
    r.obj.userData.wake.material.opacity=Math.min(.85,(r.obj.userData.wake.material.opacity||0)+Math.abs(slip)*.5);}
  if(r.obj.userData.sprayPts&&Math.abs(slip)>.08)r.obj.userData.sprayPts.visible=true;
  r.obj.rotation.x=r.jump>0?-.28:Math.sin(state.time*6+r.phase)*.04;
  jetSki.update(r.obj, state.dt||1/60, (r.speed||0)>1);
}


// ===== Step 6: AUTO graphics + scene disposal =====
// Manual LOW/MEDIUM/HIGH behave as before and stay saved. AUTO picks a
// starting tier from device signals, then a live FPS monitor steps quality
// down/up during the race (pixel ratio, shadows, water animation) without
// restarting. Shadow map stays enabled; AUTO-low turns the sun's shadow
// casting off instead, so no shader recompile hitch mid-race.
const TIERS=['low','medium','high'];
let effTier='medium', autoCeil='medium', fpsAcc=0, fpsN=0, lastTierChange=0, goodWins=0, frameNo=0, disposedStats=null;
const _tgt=new THREE.Vector3(), _up=new THREE.Vector3(0,1,0);
function guessTier(){
  const mobile=/Android|iPhone|iPad/i.test(navigator.userAgent);
  const cores=navigator.hardwareConcurrency||4, mem=navigator.deviceMemory||0;
  if(mobile) return (cores<=4||(mem&&mem<=2))?'low':'medium';
  if(cores<=2||(mem&&mem<=2)) return 'low';
  if(cores>=8&&(!mem||mem>=8)) return 'high';
  return 'medium';
}
export function effectiveGraphics(){ return effTier; }
function tierCap(t){ const mobile=/Android|iPhone|iPad/i.test(navigator.userAgent);
  return t==='low'?1:t==='medium'?(mobile?1.5:1.75):(mobile?1.75:2); }
function applyTier(t){
  effTier=t; if(!renderer) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,tierCap(t)));
  if(state&&state.sun){ const sun=state.sun; sun.castShadow=t!=='low';
    const sz=t==='high'?1024:512;
    if(sun.shadow.mapSize.x!==sz){ sun.shadow.mapSize.set(sz,sz);
      if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map=null; } } }
  resize();
}
function fpsTick(rawDt){
  if(save.settings.graphics!=='auto'||!state||state.paused||document.hidden) return;
  if(!(rawDt>0)) return;
  // Countdown frames count too (same render load; weakest devices may spend
  // a long time there). Cap one frame's contribution so a tab-switch hitch
  // cannot fake a slow window, but never ignore slow frames outright.
  fpsAcc+=Math.min(rawDt,.25); fpsN++;
  if(fpsAcc<2) return;
  const fps=fpsN/fpsAcc; fpsAcc=0; fpsN=0;
  const now=performance.now(); if(now-lastTierChange<6000) return;
  const i=TIERS.indexOf(effTier);
  if(fps<45&&i>0){ applyTier(TIERS[i-1]); lastTierChange=now; goodWins=0; }
  else if(fps>58&&i<2){ if(++goodWins>=3){ applyTier(TIERS[i+1]); lastTierChange=now; goodWins=0; } }
  else goodWins=0;
}
// Dispose the old race scene's GPU resources. The boat/rider code caches
// shared geometries/textures in jetSki._c and reuses them every race, so
// those are kept; everything else (track, scenery, per-racer materials,
// canvas textures, shadow map, instanced buffers) is released.
function disposeScene(){
  if(!scene) return;
  const keep=new Set(), C=jetSki._c||{};
  if(C.geo) Object.values(C.geo).forEach(g=>keep.add(g));
  if(C.foam) keep.add(C.foam);
  if(C.sh) Object.values(C.sh).forEach(v=>{ if(v&&v.isTexture) keep.add(v); });
  const geos=new Set(), mats=new Set(), texs=new Set();
  scene.traverse(o=>{
    if(o.geometry&&!keep.has(o.geometry)) geos.add(o.geometry);
    const ms=Array.isArray(o.material)?o.material:(o.material?[o.material]:[]);
    ms.forEach(m=>{ mats.add(m);
      for(const k in m){ const v=m[k]; if(v&&v.isTexture&&!keep.has(v)) texs.add(v); }
      if(m.uniforms) Object.values(m.uniforms).forEach(u=>{ if(u&&u.value&&u.value.isTexture&&!keep.has(u.value)) texs.add(u.value); });
    });
    if(o.isInstancedMesh&&o.dispose) o.dispose();
    if(o.isLight&&o.shadow&&o.shadow.map){ o.shadow.map.dispose(); o.shadow.map=null; }
  });
  texs.forEach(t=>t.dispose()); mats.forEach(m=>m.dispose()); geos.forEach(g=>g.dispose());
  disposedStats={geometries:geos.size,materials:mats.size,textures:texs.size,keptShared:keep.size};
  scene=null; state=null; racers=[]; coins=[]; gates=[]; obstacles=[]; scenery=[];
  jumps.length=0; water=null; coinMesh=null; _mini=null;
}

export function initRace(canvas,hudCb,finishCb){
  onHud=hudCb; onFinish=finishCb;
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.15; renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  applyGraphics();
  camera=new THREE.PerspectiveCamera(62,1,.1,1400);
  window.addEventListener('resize',resize); resize();
  const kd=e=>{ const k=e.key.toLowerCase();
    if(k==='arrowleft'||k==='a')input.left=true; if(k==='arrowright'||k==='d')input.right=true;
    if(k==='arrowup'||k==='w')input.gas=true; if(k==='arrowdown'||k==='s')input.brake=true;
    if(k===' '||k==='f'){input.boost=true;e.preventDefault();}
    if(k==='t')input.lookBack=true;
    if(k==='c'&&!e.repeat)camMode=(camMode+1)%3;
    if(k==='r'&&state&&state.running&&racers[0]){racers[0].lat=0;racers[0].psi=0;racers[0].phi=0;racers[0].latVel=0;racers[0].speed=Math.min(racers[0].speed,8);}
    if((k==='escape'||k==='p')&&state&&state.running&&!state.finished) togglePause();
  };
  const ku=e=>{ const k=e.key.toLowerCase();
    if(k==='arrowleft'||k==='a')input.left=false; if(k==='arrowright'||k==='d')input.right=false;
    if(k==='arrowup'||k==='w')input.gas=false; if(k==='arrowdown'||k==='s')input.brake=false;
    if(k===' '||k==='f')input.boost=false;
    if(k==='t')input.lookBack=false;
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
  const g=save.settings.graphics;
  renderer.shadowMap.enabled=true; // AUTO-low uses sun.castShadow=false (no mid-race recompile)
  renderer.shadowMap.type=THREE.PCFShadowMap; // was PCFSoft in initRace but always overridden to PCF here
  if(g==='auto'){ autoCeil=guessTier(); applyTier(autoCeil); }
  else applyTier(TIERS.includes(g)?g:'medium');
  fpsAcc=0; fpsN=0; goodWins=0;
}

export function startRace(level,themeIdx){
  cancelAnimationFrame(raf);
  disposeScene(); // Step 6: release previous race GPU resources
  window.__raceFirstFrame=false;
  const map=CONFIG.maps[themeIdx??Math.floor(Math.random()*CONFIG.maps.length)];
  if(renderer)renderer.toneMappingExposure=map.exposure||1.15; // Step 5 sky grades B1/B2
  scene=new THREE.Scene(); scene.background=new THREE.Color(map.sky);
  const skyDome=new THREE.Mesh(new THREE.SphereGeometry(900,20,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:new THREE.Color(map.sky)},bot:{value:new THREE.Color(map.horizon||0xeaf7ff)}},
    vertexShader:'varying vec3 vP; void main(){vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){float h=clamp(normalize(vP).y*1.6+.25,0.0,1.0); gl_FragColor=vec4(mix(bot,top,h),1.0);}'}));
  skyDome.position.z=-400; scene.add(skyDome);
  scene.fog=new THREE.Fog(map.fog,140,720);
  camera.fov=62; camera.updateProjectionMatrix();
  scene.add(new THREE.HemisphereLight(0xcfefff,0x1a5f7a,map.hemiI));
  const sun=new THREE.DirectionalLight(map.sun,map.sunI);
  sun.position.set(80,140,60); sun.castShadow=effTier!=='low';
  sun.shadow.mapSize.set(effTier==='high'?1024:512,effTier==='high'?1024:512);
  sun.shadow.camera.left=-60;sun.shadow.camera.right=60;sun.shadow.camera.top=60;sun.shadow.camera.bottom=-60;
  sun.shadow.camera.far=420; scene.add(sun); scene.add(sun.target);
  buildTrack(level,map);
  // racers
  racers=[];
  const playerColor=CONFIG.colors.find(c=>c.id===save.selectedColor)||CONFIG.colors[0];
  const mk=(name,colorHex,isPlayer,i)=>({
    name,isPlayer,t:.018-Math.floor(i/3)*.008,lat:((i%3)-1)*6.8,speed:0,
    skill:isPlayer?1:(0.95+Math.random()*.12),phase:Math.random()*6.28,psi:0,phi:0,latVel:0,bumpCd:0,bankCd:0,
    obj:jetSki(colorHex),jump:0,lean:0,finished:false,finishTime:0,colorCss:'#'+colorHex.toString(16).padStart(6,'0'),
    wob:Math.random()*6.28,
  });
  racers.push(mk('YOU',playerColor.hex,true,3));
  CONFIG.botNames.forEach((n,i)=>racers.push(mk(n,CONFIG.botColors[i],false,i<3?i:i+1)));
  racers.forEach(r=>{scene.add(r.obj);});
  state={level,map,time:0,countdown:3.2,running:true,paused:false,finished:false,
    coinsCollected:0,boost:.55,gateMsg:'',gateMsgT:0,sun};
  state.position=[...racers].sort((a,b)=>b.t-a.t).indexOf(racers[0])+1; // real grid position during countdown (player starts mid-grid)
  racers.forEach(placeRacer); updateCamera(1); updateCoins(0);
  // Step 6: apply scenery streaming before the first frame. Before, it only
  // ran after GO, so the countdown rendered the whole track (2,023 draw
  // calls measured headless) exactly when the device is warming up.
  for(const o of scenery) o.visible=Math.abs(o.userData.t-racers[0].t)<0.14;
  lastT=performance.now();
  raf=requestAnimationFrame(loop);
  return map;
}

function updateCamera(snap=0){
  const p=racers[0]; if(!p)return;
  curve.getPointAt(Math.min(p.t,1),V); curve.getTangentAt(Math.min(p.t,1),T); N.set(-T.z,0,T.x);
  const dist=[12.5,20,8][camMode], hgt=[6.2,10,4.2][camMode];
  const back=input.lookBack?-1:1;
  V2.set(V.x+N.x*p.lat*.55-T.x*dist*back,hgt,V.z+N.z*p.lat*.55-T.z*dist*back);
  if(snap)camera.position.copy(V2); else camera.position.lerp(V2,.09);
  camera.lookAt(V.x+N.x*p.lat+T.x*26*back,2.2,V.z+N.z*p.lat+T.z*26*back);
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
  pauseRaceAudio(state.paused);
  if(onHud)onHud(hudData());
  return state.paused;
}
export function stopRace(){ cancelAnimationFrame(raf); if(state)state.running=false; stopRaceAudio(); disposeScene(); }
function hudData(){
  const p=racers[0];
  return {position:state.position,time:state.time,coins:state.coinsCollected,
    speed:Math.round(p.speed*3.6),boost:state.boost,turn:turnHint(),
    countdown:state.countdown,paused:state.paused,level:state.level,
    msg:state.gateMsgT>0?state.gateMsg:'',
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
  const now=performance.now(); const rawDt=(now-lastT)/1000; const dt=Math.min(rawDt,.08); lastT=now; fpsTick(rawDt); frameNo++;
  if(!state||!state.running)return;
  if(state.paused){ renderer.render(scene,camera); return; }
  if(state.countdown>0){
    const prev=Math.ceil(state.countdown);
    state.countdown-=dt;
    const now=Math.ceil(state.countdown);
    if(now!==prev&&now>0)sfx.count();
    if(state.countdown<=0){state.countdown=0;sfx.go();}
    racers.forEach(r=>{r.obj.position.y=.25+Math.sin(performance.now()*.006+r.phase)*.12;});
    setRaceAudio(0,false,dt); updateCamera(); if(onHud)onHud(hudData());
    renderer.render(scene,camera); if(!window.__raceFirstFrame){window.__raceFirstFrame=true;window.dispatchEvent(new Event('race-first-frame'));} return;
  }
  state.time+=dt; state.dt=dt;
  const p=racers[0], level=state.level;
  const up=save.upgrades;
  const ski=(CONFIG.colors.find(c=>c.id===save.selectedColor)||CONFIG.colors[0]).stats||{speed:1,accel:1,handling:1,boost:1}; // Step 6b ski stats
  const baseSpeed=(30+up.speed*1.6)*(1+level*.006)*ski.speed;
  // player
  const boosting=input.boost&&state.boost>0;
  if(boosting){state.boost=Math.max(0,state.boost-dt*.38/((1+up.boost*.18)*ski.boost)); if(Math.random()<dt*2)sfx.boost();} // BOOST upgrade: NOS lasts longer per level
  else state.boost=Math.min(1,state.boost+dt*.045);
  const maxSpeed=baseSpeed*(boosting?(1.42+up.boost*.05)*ski.boost:1)*(p.slow>0?.45:1); // BOOST upgrade: +5% NOS top speed per level
  if(input.gas||boosting) p.speed+= (boosting?26+up.boost*3:17)*ski.accel*dt;      // accelerate only when player presses gas
  else if(input.brake) p.speed-=30*dt;                          // brake / slow down
  else p.speed-=p.speed*.55*dt+1.2*dt;                          // water drag, board stops by itself
  p.speed=THREE.MathUtils.clamp(p.speed,0,maxSpeed);
  setRaceAudio(p.speed/(baseSpeed*1.42),boosting,dt); // engine/water pitch+gain by speed
  if(p.slow>0)p.slow-=dt;
  const steer=(input.left?-1:0)+(input.right?1:0);
  // STEP4 v2 (Omar Faruk playtest 2026-12-20): heading steering REJECTED -
  // board kited sideways too much. Back to old lateral side movement
  // (steer*handling*speedFac, same responsiveness he liked), small
  // improvement only: smoothed lateral accel/decel + mild visual yaw.
  const handling=(13+up.handling*2.2)*ski.handling;
  const speedFac=Math.min(1,p.speed/14);
  const targetLatVel=steer*handling*speedFac*TUNE.turn; // old lateral speed
  p.latVel+=(targetLatVel-p.latVel)*(1-Math.exp(-9*dt)); // smooth, no jerk
  p.lat+=p.latVel*dt;
  p.phi=Math.atan2(p.latVel,Math.max(p.speed,1));        // travel angle (small)
  const targetPsi=-steer*.16*TUNE.lean*speedFac;         // v3: nose leads steer dir, max ~9deg (sign: +psi = nose to -lat)
  p.psi+=(targetPsi-p.psi)*(1-Math.exp(-7*dt));
  // STEP4 bank/edge: soft scrub zone then push-back, never a hard stop
  const EDGE=15.5, SOFT=13.6;
  if(Math.abs(p.lat)>SOFT&&p.speed>4){
    const over=(Math.abs(p.lat)-SOFT)/(EDGE-SOFT);
    p.speed*=Math.exp(-over*1.5*TUNE.bank*dt);
    if(p.bankCd<=0&&over>.35){state.gateMsg='BANK! SLOWED';state.gateMsgT=1.2;p.bankCd=1.6;sfx.splash();vibrate(35);}
  }
  if(Math.abs(p.lat)>EDGE){
    p.lat=Math.sign(p.lat)*EDGE;
    p.latVel*=-.25; p.psi*=.4;                           // bounce back into course
    p.speed*=Math.max(.55,1-.28*TUNE.bank);              // one clear speed loss on a hard hit
  }
  if(p.bankCd>0)p.bankCd-=dt;
  p.lean=THREE.MathUtils.lerp(p.lean,-steer*.42,.15);  // old lean, unchanged
  p.t+=p.speed*dt/curveLen;                              // old forward progress
  if(p.jump>0){p.jump=Math.max(0,p.jump-dt*.85); if(p.jump===0)sfx.splash();} // landing splash
  // ramps -> jump + boost
  jumps.forEach(j=>{ if(Math.abs(p.t-j.t)<.0016&&Math.abs(p.lat-j.lat)<j.halfW&&p.jump===0&&p.speed>8){p.jump=1;state.boost=Math.min(1,state.boost+.55);state.gateMsg='JUMP BUSTER! +BOOST';state.gateMsgT=1.6;sfx.splash();vibrate(40);} });
  // coins
  coins.forEach(c=>{
    if(!c.taken&&Math.abs(c.t-p.t)*curveLen<3.2&&Math.abs(c.lat-p.lat)<2.6){
      c.taken=true;state.coinsCollected++;sfx.coin();vibrate(18);
    }
  });
  // gates
  gates.forEach(g=>{
    if(!g.passed&&p.t>=g.t){ g.passed=true;
      if(Math.abs(p.lat)<15){state.boost=Math.min(1,state.boost+.22);state.gateMsg='GATE! +BOOST';}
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
  const botBase=baseSpeed*CONFIG.botSpeed(level)*TUNE.bots; // Step 4 bot strength
  racers.forEach((r,i)=>{
    if(i===0)return;
    if(r.finished)return;
    const rubber=THREE.MathUtils.clamp(1+(p.t-r.t)*2.2,.9,1.1); // keep race close
    const bt=botBase*r.skill*rubber*(1+Math.sin(state.time*.7+r.wob)*.035);
    r.speed=THREE.MathUtils.lerp(r.speed,bt,1-Math.exp(-dt*1.4));
    r.t+=r.speed*dt/curveLen;
    const wantLat=Math.sin(r.t*40+r.wob)*6.5;
    const prevLat=r.lat;
    r.lat=THREE.MathUtils.lerp(r.lat,wantLat,dt*.8);
    r.latVel=dt>0?(r.lat-prevLat)/dt:0;
    r.phi=Math.atan2(r.latVel,Math.max(r.speed,1)); r.psi=THREE.MathUtils.clamp(-r.phi*.5,-.12,.12); // v3: bot nose leads its lateral move
    r.lean=THREE.MathUtils.lerp(r.lean,THREE.MathUtils.clamp((wantLat-r.lat)*-.06,-.4,.4),.1);
    jumps.forEach(j=>{ if(Math.abs(r.t-j.t)<.0016&&Math.abs(r.lat-j.lat)<j.halfW&&r.jump===0)r.jump=1; });
    if(r.jump>0)r.jump=Math.max(0,r.jump-dt*.85);
    if(r.t>=1&&!r.finished){r.finished=true;r.finishTime=state.time;}
  });
  // STEP4 bot collision/bump: ellipse in (along-track, lateral) space.
  // Separation + speed loss both ways; no more passing through each other.
  for(let i=0;i<racers.length;i++)for(let j=i+1;j<racers.length;j++){
    const a=racers[i],b=racers[j];
    if(a.finished||b.finished||a.jump>0||b.jump>0)continue;
    const ds=(a.t-b.t)*curveLen, dl=a.lat-b.lat;
    const q=(ds/4.4)*(ds/4.4)+(dl/3.1)*(dl/3.1);
    if(q<1&&q>0.0001){
      const push=(1-Math.sqrt(q))*2.2*TUNE.bump;
      const dir=dl>=0?1:-1;
      a.lat=THREE.MathUtils.clamp(a.lat+dir*push*dt*3,-15.5,15.5);
      b.lat=THREE.MathUtils.clamp(b.lat-dir*push*dt*3,-15.5,15.5);
      const hit=Math.min(.22,(1-Math.sqrt(q))*.3)*TUNE.bump;
      a.speed*=1-hit*dt*4; b.speed*=1-hit*dt*4;
      if((a.isPlayer||b.isPlayer)&&p.bumpCd<=0){
        state.gateMsg='BUMP!';state.gateMsgT=1.1;p.bumpCd=1.4;sfx.splash();vibrate(55);
        p.psi-=dir*(a.isPlayer?1:-1)*.04*TUNE.bump; // v3: nose knocked away from bump
      }
    }
  }
  if(p.bumpCd>0)p.bumpCd-=dt;
  racers.forEach(placeRacer);
  // position
  const sorted=[...racers].sort((a,b)=>b.t-a.t);
  state.position=sorted.indexOf(p)+1;
  // water waves: off on low, every 2nd frame on medium, every frame on high
  if(effTier!=='low'&&water&&(effTier==='high'||frameNo%2===0)){
    const pos=water.geometry.attributes.position, base=water.userData.base, tt=state.time;
    for(let i=0;i<pos.count;i++){
      const x=base[i*3],y=base[i*3+1];
      pos.array[i*3+2]=waveH(x,-y,tt);
    }
    pos.needsUpdate=true;
  }
  // streaming: only scenery near the player is shown. Radius 0.22 -> 0.14
  // (Step 6 demo): at 0.22 the game drew scenery ~420m+ away on level 1,
  // past the 140-720 fog, so it was fog-hidden but still cost draw calls.
  for(const o of scenery) o.visible=Math.abs(o.userData.t-p.t)<0.14;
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
    stopRaceAudio(); sfx.win(); vibrate(120);
    setTimeout(()=>{ stopRace(); if(onFinish)onFinish({position:myPos,time:state.time,coins:state.coinsCollected,results,level:state.level}); },900);
  }
}
export function raceState(){ return state; }
