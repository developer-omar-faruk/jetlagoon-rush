import * as THREE from 'three';
import { CONFIG } from './config.js';
import { save } from './save.js';
import { sfx, vibrate } from './audio.js';

// Smooth 3D race: spline track, delta-time, shared geo/mat, instancing, capped pixel ratio.
let renderer, scene, camera, curve, curveLen, raf=0, lastT=0; const jumps=[];
let racers=[], coins=[], gates=[], obstacles=[], water, spray=[], scenery=[];
let state=null, input={left:false,right:false,boost:false,gas:false,brake:false,lookBack:false};
let camMode=0; // 0 chase, 1 far, 2 close
const V=new THREE.Vector3(), V2=new THREE.Vector3(), T=new THREE.Vector3(), N=new THREE.Vector3();
const dummy=new THREE.Object3D();
let coinMesh, onHud=null, onFinish=null;


// procedural textures (no external files): water sparkle, sand, grass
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

function jetSki(colorHex){
  const g=new THREE.Group();
  const mat=new THREE.MeshPhysicalMaterial({color:colorHex,roughness:.18,metalness:.05,clearcoat:.9,clearcoatRoughness:.25});
  const dark=new THREE.MeshStandardMaterial({color:0x141c26,roughness:.45});
  const white=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.35});
  const add=(geo,m,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.set(rx,ry,rz);g.add(o);return o;};
  // glossy hull like reference: blue top, black belly, pointed nose
  add(new THREE.SphereGeometry(1,24,16),mat,0,.38,0,.92,.46,2.05);
  add(new THREE.SphereGeometry(1,24,14),dark,0,.10,-.05,.86,.38,1.95);
  add(new THREE.ConeGeometry(.68,1.5,20),mat,0,.44,2.05,1,.5,1,Math.PI/2);
  add(new THREE.SphereGeometry(1,20,12),mat,0,.78,.95,.62,.42,1.05);            // front cowl
  add(new THREE.BoxGeometry(.95,.16,1.15),dark,0,.86,.72,1,1,1,-.28);          // cowl trim
  add(new THREE.SphereGeometry(1,18,12),dark,0,.78,-.85,.52,.30,1.05);         // seat
  add(new THREE.BoxGeometry(1.15,.10,.5),mat,0,.55,-1.95);                     // rear deck
  [-1,1].forEach(s=>add(new THREE.BoxGeometry(.14,.22,2.6),white,s*.88,.42,-.1)); // side stripes
  add(new THREE.CylinderGeometry(.07,.07,.5,8),dark,0,1.08,.62,1,1,1,.5);      // steering column
  add(new THREE.CylinderGeometry(.06,.06,1.15,10),dark,0,1.28,.48,1,1,1,0,0,Math.PI/2); // handlebar
  [-1,1].forEach(s=>add(new THREE.SphereGeometry(.11,10,8),dark,s*.58,1.28,.48));      // grips
  // rider: helmet with white stripes, vest, arms to bars
  const skin=new THREE.MeshStandardMaterial({color:0xf6c79a,roughness:.65});
  add(new THREE.CapsuleGeometry(.36,.55,6,14),mat,0,1.42,-.42,1,1,1,.38);      // torso/vest
  add(new THREE.BoxGeometry(.62,.14,.5),dark,0,1.18,-.30,1,1,1,.38);           // vest belt
  add(new THREE.SphereGeometry(.35,18,14),skin,0,2.05,-.18);                   // head
  add(new THREE.SphereGeometry(.42,20,14,0,Math.PI*2,0,Math.PI*.66),mat,0,2.10,-.18); // helmet
  [-.17,0,.17].forEach(x=>add(new THREE.BoxGeometry(.11,.07,.70),white,x,2.43,-.18,1,1,1,.12)); // helmet stripes
  [-1,1].forEach(s=>{
    add(new THREE.CapsuleGeometry(.13,.52,4,10),skin,s*.44,1.48,.05,1,1,1,1.15,0,s*.30); // arm
    add(new THREE.CapsuleGeometry(.16,.45,4,10),dark,s*.48,.92,-.55,1,1,1,1.25);          // leg
  });
  // wake: foam V-trail behind + spray droplets (animated in placeRacer)
  const wakeGeo=new THREE.BufferGeometry();
  wakeGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.7,0,-2.0, .7,0,-2.0, -2.6,0,-9.5, 2.6,0,-9.5],3));
  wakeGeo.setIndex([0,1,2,1,3,2]); wakeGeo.computeVertexNormals();
  const wake=new THREE.Mesh(wakeGeo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.30,side:THREE.DoubleSide,depthWrite:false}));
  wake.position.y=-.18; g.add(wake);
  const N=46, pos=new Float32Array(N*3), seed=new Float32Array(N);
  for(let i=0;i<N;i++)seed[i]=Math.random();
  const sprayGeo=new THREE.BufferGeometry();
  sprayGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const cv=document.createElement('canvas');cv.width=cv.height=64;const cx=cv.getContext('2d');
  const gr=cx.createRadialGradient(32,32,2,32,32,30);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(1,'rgba(255,255,255,0)');
  cx.fillStyle=gr;cx.fillRect(0,0,64,64);
  const sprayPts=new THREE.Points(sprayGeo,new THREE.PointsMaterial({color:0xeaf7ff,size:.5,map:new THREE.CanvasTexture(cv),transparent:true,opacity:.95,depthWrite:false}));
  g.add(sprayPts);
  g.userData={wake,sprayPts,seed};
  g.traverse(o=>{ if(o.isMesh&&o!==wake) o.castShadow=true; });
  return g;
}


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

function buildTrack(level,map){
  scenery=[];
  const pts=[]; const L=CONFIG.trackLength(level);
  const bends=5+(level%4);
  for(let i=0;i<=bends;i++){
    const t=i/bends;
    pts.push(new THREE.Vector3(Math.sin(t*Math.PI*(2+level%3))*(60+level*4),0,-t*L));
  }
  curve=new THREE.CatmullRomCurve3(pts,false,'catmullrom',.35);
  curveLen=curve.getLength();
  // water
  const wgeo=new THREE.PlaneGeometry(1700,L+800,90,Math.floor((L+800)/16));
  { const SPw=[]; for(let i=0;i<=240;i++){curve.getPointAt(i/240,V);SPw.push(V.x,V.z);}
    const wp=wgeo.attributes.position,wc=new Float32Array(wp.count*3);
    for(let i=0;i<wp.count;i++){ let m=1e9; const x=wp.getX(i),z=-wp.getY(i)-L/2;
      for(let j=0;j<SPw.length;j+=2){const dx=x-SPw[j],dz=z-SPw[j+1],d=dx*dx+dz*dz;if(d<m)m=d}
      const t=Math.pow(_sstep(25,170,Math.sqrt(m)),.7);
      wc.set(_mx([.02,.5,.55],[0,.06,.17],t),i*3); }
    wgeo.setAttribute('color',new THREE.BufferAttribute(wc,3)); }
  const _wn=_waterT();
  water=new THREE.Mesh(wgeo,new THREE.MeshPhysicalMaterial({vertexColors:true,normalMap:_wn.normalMap,normalScale:new THREE.Vector2(.9,.9),roughness:.05,metalness:0,clearcoat:1,clearcoatRoughness:.06,transparent:true,opacity:.92,envMapIntensity:1.4,ior:1.33}));
  water.rotation.x=-Math.PI/2; water.position.set(0,0,-L/2); water.receiveShadow=true; scene.add(water);
  water.userData.base=wgeo.attributes.position.array.slice();

  // lighter racing ribbon along the spline
  { const seg=140, posArr=[], idx=[];
    for(let i=0;i<=seg;i++){ const tt=i/seg; curve.getPointAt(tt,V); curve.getTangentAt(tt,T); N.set(-T.z,0,T.x);
      posArr.push(V.x-N.x*17,.06,V.z-N.z*17, V.x+N.x*17,.06,V.z+N.z*17);
      if(i<seg){ const a=i*2; idx.push(a,a+1,a+2, a+1,a+3,a+2); } }
    const rg=new THREE.BufferGeometry();
    rg.setAttribute('position',new THREE.Float32BufferAttribute(posArr,3)); rg.setIndex(idx); rg.computeVertexNormals();
    const ribbon=new THREE.Mesh(rg,new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.2,transparent:true,opacity:.12,depthWrite:false}));
    scene.add(ribbon); }
  // buoys both sides (instanced)
  const buoyGeo=new THREE.CylinderGeometry(.55,.75,1.5,10);
  const buoyMat=new THREE.MeshStandardMaterial({color:0xff7b1c,roughness:.5});
  const nB=Math.floor(curveLen/26);
  const buoys=new THREE.InstancedMesh(buoyGeo,buoyMat,nB*2);
  const bandGeo=new THREE.CylinderGeometry(.62,.62,.4,10);
  const bands=new THREE.InstancedMesh(bandGeo,new THREE.MeshStandardMaterial({color:0xd62828,roughness:.4}),nB*2);
  for(let i=0;i<nB;i++){
    const t=i/(nB-1); curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    [-1,1].forEach((s,k)=>{
      dummy.position.set(V.x+N.x*17*s,.55,V.z+N.z*17*s); dummy.rotation.set(0,0,0); dummy.scale.setScalar(1);
      dummy.updateMatrix(); buoys.setMatrixAt(i*2+k,dummy.matrix);
      dummy.position.y=.75; dummy.updateMatrix(); bands.setMatrixAt(i*2+k,dummy.matrix);
    });
  }
  scene.add(buoys,bands);
  // islands + realistic palms (instanced trunks, fronds, coconuts) + clouds
  const islMat=_pm(_sandT());
  const grassMat=_pm(_grassT());
  const rockMat=_pm(_rockT(),{roughness:.9});
  const trunkG=new THREE.CylinderGeometry(.16,.34,5.2,7,8,true); trunkG.translate(0,2.6,0);
  { const tp=trunkG.attributes.position; for(let i=0;i<tp.count;i++){ const y=tp.getY(i); tp.setX(i,tp.getX(i)+.16*y*y/5.2); } trunkG.computeVertexNormals(); }
  const frondG=(()=>{ const segs=7,L=3.4,pos=[],idx=[];
    for(let i=0;i<=segs;i++){ const u=i/segs,x=u*L,y=1.1*u-2.2*u*u,w=.05+.55*Math.pow(Math.sin(Math.min(u,.999)*Math.PI),.7);
      pos.push(x,y-.12*w,-w, x,y+.06,0, x,y-.12*w,w); }
    for(let i=0;i<segs;i++){ const a=i*3,b=a+3; idx.push(a,b,a+1, a+1,b,b+1, a+1,b+1,a+2, a+2,b+1,b+2); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const nP=80, F=8;
  const _bark=_barkT(); _bark.map.repeat.set(2,4); _bark.normalMap.repeat.set(2,4);
  const trunks=new THREE.InstancedMesh(trunkG,_pm(_bark,{roughness:1}),nP);
  const fronds=new THREE.InstancedMesh(frondG,_pm(_leafT(),{roughness:.7,side:THREE.DoubleSide}),nP*F);
  const nuts=new THREE.InstancedMesh(new THREE.SphereGeometry(.24,8,6),new THREE.MeshStandardMaterial({color:0x6b4423}),nP*3);
  const domeGeo=new THREE.SphereGeometry(1,28,12,0,Math.PI*2,0,Math.PI/2);
  const foamTex=makeTex((x,sz)=>{ const gr=x.createRadialGradient(sz/2,sz/2,0,sz/2,sz/2,sz/2);
    gr.addColorStop(0,'rgba(255,255,255,0)'); gr.addColorStop(.66,'rgba(255,255,255,0)');
    gr.addColorStop(.78,'rgba(255,255,255,.95)'); gr.addColorStop(.9,'rgba(255,255,255,.35)');
    gr.addColorStop(1,'rgba(255,255,255,0)'); x.fillStyle=gr; x.fillRect(0,0,sz,sz); },256,1);
  foamTex.wrapS=foamTex.wrapT=THREE.ClampToEdgeWrapping;
  const foamGeo=new THREE.CircleGeometry(1.3,40); foamGeo.rotateX(-Math.PI/2);
  const foamMat=new THREE.MeshBasicMaterial({map:foamTex,transparent:true,opacity:.75,depthWrite:false});
  let pi=0,fi=0,ni=0,ci=0,watchN=0;
  for(let i=0;i<18;i++){
    const t=(i+Math.random()*.7)/18; curve.getPointAt(Math.min(t,1),V); curve.getTangentAt(Math.min(t,1),T); N.set(-T.z,0,T.x);
    const side=i%2?1:-1, dist=40+Math.random()*32;
    const ix=V.x+N.x*dist*side, iz=V.z+N.z*dist*side, r=13+Math.random()*14;
    const grp=new THREE.Group(); grp.userData.t=Math.min(t,1);
    const isl=new THREE.Mesh(_warp(new THREE.SphereGeometry(1,32,14,0,Math.PI*2,0,Math.PI/2),.45,1.3,i*7,true),islMat);
    isl.scale.set(r,2.6,r*.92); isl.position.set(ix,-.5,iz);
    isl.receiveShadow=true; isl.castShadow=true; grp.add(isl);
    const grass=new THREE.Mesh(_warp(new THREE.SphereGeometry(1,32,14,0,Math.PI*2,0,Math.PI/2),.45,1.3,i*7,true),grassMat);
    grass.scale.set(r*.78,3.0,r*.72); grass.position.set(ix,-.5,iz);
    grass.receiveShadow=true; grass.castShadow=true; grp.add(grass);
    const foam=new THREE.Mesh(foamGeo,foamMat);
    foam.scale.set(r,1,r*.92); foam.position.set(ix,.08,iz); foam.renderOrder=1; grp.add(foam);
    // watch tower on some islands: wooden legs, cabin, pyramid roof, railing
    if(watchN<4 && i%4===1){ watchN++;
      const wt=new THREE.Group(); const _wd2=woodTex();
      const woodM=new THREE.MeshStandardMaterial({map:_wd2,bumpMap:_wd2,bumpScale:.6,roughness:.9});
      [[-1.4,-1.4],[1.4,-1.4],[-1.4,1.4],[1.4,1.4]].forEach(([lx,lz])=>{
        const leg=new THREE.Mesh(new THREE.CylinderGeometry(.22,.3,7,8),woodM);
        leg.position.set(lx*.8,3.5,lz*.8); leg.rotation.z=-lx*.06; leg.rotation.x=lz*.06;
        leg.castShadow=true; wt.add(leg); });
      const deck=new THREE.Mesh(new THREE.BoxGeometry(4.6,.4,4.6),woodM);
      deck.position.y=7.1; deck.castShadow=true; deck.receiveShadow=true; wt.add(deck);
      const cabin=new THREE.Mesh(new THREE.BoxGeometry(3.4,2.4,3.4),
        new THREE.MeshStandardMaterial({color:0xf3e2c2,roughness:.85}));
      cabin.position.y=8.5; cabin.castShadow=true; wt.add(cabin);
      const win=new THREE.Mesh(new THREE.BoxGeometry(3.5,.9,3.5),
        new THREE.MeshStandardMaterial({color:0x1c3d5a,roughness:.2,metalness:.3}));
      win.position.y=8.9; wt.add(win);
      const roof=new THREE.Mesh(new THREE.ConeGeometry(3.2,2.0,4),
        new THREE.MeshStandardMaterial({color:0xc0392b,roughness:.8,flatShading:true}));
      roof.position.y=10.7; roof.rotation.y=Math.PI/4; roof.castShadow=true; wt.add(roof);
      wt.position.set(ix,2.2,iz); grp.add(wt);
    }
    const rock=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(r*.30,2),.7,.9,i),rockMat);
    rock.position.set(ix+r*.35,1.8,iz-r*.2); rock.castShadow=true; grp.add(rock);
    scene.add(grp); scenery.push(grp);
    const palms=4+Math.floor(Math.random()*4);
    for(let j=0;j<palms&&pi<nP;j++,pi++){
      const px=ix+(Math.random()-.5)*r*.95, pz=iz+(Math.random()-.5)*r*.95;
      const sc=1.35+Math.random()*.75, lean=(Math.random()-.5)*.38, leanZ=(Math.random()-.5)*.38;
      dummy.position.set(px,2.6,pz); dummy.rotation.set(lean,Math.random()*3,leanZ); dummy.scale.setScalar(sc);
      dummy.updateMatrix(); trunks.setMatrixAt(pi,dummy.matrix);
      const tx=px+.83*sc, tz=pz, ty=2.6+5.2*sc;
      for(let k=0;k<F;k++,fi++){
        dummy.position.set(tx,ty,tz);
        dummy.rotation.set(0,0,0); dummy.rotateY(-k/F*Math.PI*2+Math.random()*.3); dummy.rotateZ(-.12+Math.random()*.3);
        dummy.scale.set(sc,sc,sc); dummy.updateMatrix(); fronds.setMatrixAt(fi,dummy.matrix);
      }
      for(let k=0;k<3;k++,ni++){
        dummy.position.set(tx+(Math.random()-.5)*.6,ty-.35,tz+(Math.random()-.5)*.6);
        dummy.rotation.set(0,0,0); dummy.scale.setScalar(sc); dummy.updateMatrix(); nuts.setMatrixAt(ni,dummy.matrix);
      }
    }
  }
  trunks.count=pi; fronds.count=fi; nuts.count=ni;
  trunks.castShadow=fronds.castShadow=true;
  scene.add(trunks,fronds,nuts);

  // lush bushes + flowers on islands, distant mountains, lighthouse, birds
  const bush=new THREE.InstancedMesh(_warp(new THREE.IcosahedronGeometry(1,2),.5,2,3),
    new THREE.MeshStandardMaterial({color:0x1e9e4a,roughness:1,flatShading:true}),220);
  const flower=new THREE.InstancedMesh(new THREE.SphereGeometry(.16,6,5),
    new THREE.MeshBasicMaterial({color:0xff5d8f}),160);
  let bi=0,fl=0;
  for(const grp of scenery){ if(!grp.isGroup)continue;
    const isl=grp.children[0], cx=isl.position.x, cz=isl.position.z;
    for(let k=0;k<9&&bi<220;k++,bi++){ const a=Math.random()*6.28,d=Math.random()*7;
      dummy.position.set(cx+Math.cos(a)*d,2.9,cz+Math.sin(a)*d); dummy.rotation.set(0,Math.random()*3,0);
      dummy.scale.set(1.4+Math.random()*1.8,1+Math.random(),1.4+Math.random()*1.8);
      dummy.updateMatrix(); bush.setMatrixAt(bi,dummy.matrix); }
    for(let k=0;k<7&&fl<160;k++,fl++){ const a=Math.random()*6.28,d=Math.random()*8;
      dummy.position.set(cx+Math.cos(a)*d,3.3,cz+Math.sin(a)*d); dummy.rotation.set(0,0,0);
      dummy.scale.setScalar(1); dummy.updateMatrix(); flower.setMatrixAt(fl,dummy.matrix); }
  }
  bush.count=bi; flower.count=fl; scene.add(bush,flower);
  { const SP=[]; for(let i=0;i<=240;i++){curve.getPointAt(i/240,V);SP.push(V.x,V.z);}
    const nearD=(x,z)=>{let m=1e9;for(let i=0;i<SP.length;i+=2){const dx=x-SP[i],dz=z-SP[i+1],d=dx*dx+dz*dz;if(d<m)m=d}return Math.sqrt(m)};
    const L2=curveLen, tg=new THREE.PlaneGeometry(1700,L2+800,110,Math.floor((L2+800)/18)); tg.rotateX(-Math.PI/2);
    const p=tg.attributes.position,col=new Float32Array(p.count*3),cz=-L2/2;
    for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i)+cz,k=_sstep(105,340,nearD(x,z)),n=_fbm(x*.0035+9,z*.0035+9,5,1e4);
      p.setY(i,-3+k*(26+n*125)+(_fbm(x*.02,z*.02,4,1e4)-.5)*14*k);}
    tg.computeVertexNormals();const nr=tg.attributes.normal;
    for(let i=0;i<p.count;i++){const h=p.getY(i),x=p.getX(i),z=p.getZ(i),n=_fbm(x*.05,z*.05,3,1e4),slope=1-nr.getY(i);
      let c=_mx([.5,.4,.22],[.62,.5,.28],n);
      c=_mx(c,_mx([.04,.16,.04],[.12,.3,.07],n),_sstep(1.5,9,h));
      c=_mx(c,_mx([.2,.2,.21],[.34,.32,.3],n),Math.max(_sstep(.35,.6,slope+h*.002),_sstep(70,110,h)));
      c=_mx(c,[.8,.82,.85],_sstep(130,160,h+n*20));
      col.set(c,i*3);}
    tg.setAttribute('color',new THREE.BufferAttribute(col,3));
    const dt=_detailT(); dt.map.repeat.set(1700/28,(L2+800)/28); dt.normalMap.repeat.copy(dt.map.repeat);
    const tm=new THREE.Mesh(tg,_pm(dt,{vertexColors:true,roughness:1})); tm.position.z=cz; tm.receiveShadow=true; scene.add(tm); }
  // lighthouse on a mid island
  { curve.getPointAt(.5,V); curve.getTangentAt(.5,T); N.set(-T.z,0,T.x);
    const lx=V.x+N.x*34, lz=V.z+N.z*34, lh=new THREE.Group();
    const tower=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.2,11,12),
      new THREE.MeshStandardMaterial({color:0xffffff,roughness:.6})); tower.position.y=8; lh.add(tower);
    [5.5,9.5].forEach(y=>{ const band=new THREE.Mesh(new THREE.CylinderGeometry(1.85,1.95,1.8,12),
      new THREE.MeshStandardMaterial({color:0xe63946})); band.position.y=y; lh.add(band); });
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(1.1,10,8),
      new THREE.MeshBasicMaterial({color:0xffe66d})); lamp.position.y=14.2; lh.add(lamp);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(1.9,2,12),
      new THREE.MeshStandardMaterial({color:0x22304a})); roof.position.y=16; lh.add(roof);
    lh.position.set(lx,0,lz); lh.userData.t=.5; scene.add(lh); scenery.push(lh); }


  // beach huts + wooden piers + birds for a lived-in tropical look
  const hutWall=new THREE.MeshStandardMaterial({color:0xd9a066,roughness:1});
  const hutRoof=new THREE.MeshStandardMaterial({color:0x8a5a33,roughness:1,flatShading:true});
  let hutN=0;
  for(const grp of scenery){ if(!grp.isGroup||hutN>=6)continue; hutN++;
    const isl=grp.children[0], cx=isl.position.x, cz=isl.position.z;
    const hut=new THREE.Group();
    const base=new THREE.Mesh(new THREE.BoxGeometry(4.4,2.8,3.8),hutWall); base.position.y=1.4; hut.add(base);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(3.9,2.2,4),hutRoof);
    roof.position.y=3.9; roof.rotation.y=Math.PI/4; hut.add(roof);
    hut.position.set(cx+(Math.random()-.5)*6,2.6,cz+(Math.random()-.5)*6);
    hut.rotation.y=Math.random()*3; grp.add(hut);
  }
  const birdMat=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide});
  for(let i=0;i<14;i++){ const t=Math.random(); curve.getPointAt(t,V);
    const bird=new THREE.Mesh(new THREE.ConeGeometry(.5,1.8,3),birdMat);
    bird.scale.set(2.6,.25,.7); bird.rotation.z=Math.PI/2;
    bird.position.set(V.x+(Math.random()-.5)*90,26+Math.random()*16,V.z+(Math.random()-.5)*60);
    bird.userData.t=t; scene.add(bird); scenery.push(bird); }

  // gates (arches) at checkpoints
  gates=[];
  const gateMat=new THREE.MeshStandardMaterial({color:0xff7b1c,emissive:0x552200});
  [.22,.45,.68,.88].forEach((t,idx)=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(16,.4,8,28,Math.PI),gateMat);
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z); arch.userData.t=t; scene.add(arch); scenery.push(arch);
    gates.push({t,passed:false,arch});
  });
  // start/finish arch
  [0.014,0.995].forEach((t,idx)=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const arch=new THREE.Mesh(new THREE.TorusGeometry(16.5,.45,8,28,Math.PI),
      new THREE.MeshStandardMaterial({color:idx?0xf5b301:0x2ecc71,emissive:idx?0x553a00:0x0a4422}));
    arch.position.set(V.x,0,V.z); arch.rotation.y=Math.atan2(T.x,T.z); scene.add(arch);
  });

  // direction arrows on the water showing which way to go
  { const ash=new THREE.Shape(); ash.moveTo(0,2.0); ash.lineTo(1.8,-.6); ash.lineTo(.9,-.6); ash.lineTo(0,.7); ash.lineTo(-.9,-.6); ash.lineTo(-1.8,-.6); ash.lineTo(0,2.0);
    const arrowG=new THREE.ExtrudeGeometry(ash,{depth:.22,bevelEnabled:false}); arrowG.rotateX(Math.PI/2); arrowG.translate(0,.22,-.7);
    const nA=Math.floor(curveLen/46);
    const arrows=new THREE.InstancedMesh(arrowG,
      new THREE.MeshStandardMaterial({color:0xff7b1c,emissive:0x8a3000,emissiveIntensity:.8,roughness:.35,transparent:true,opacity:.95}),nA);
    for(let i=0;i<nA;i++){ const t=.03+(i/nA)*.94;
      curve.getPointAt(t,V); curve.getTangentAt(t,T);
      dummy.position.set(V.x,.30,V.z); dummy.rotation.set(0,Math.atan2(T.x,T.z),0);
      dummy.scale.setScalar(1); dummy.updateMatrix(); arrows.setMatrixAt(i,dummy.matrix); }
    scene.add(arrows); }
  // checkered start line + finish line
  const checker=makeTex((x,s)=>{ const n=8,q=s/n;
    for(let i=0;i<n;i++)for(let j=0;j<2;j++){ x.fillStyle=(i+j)%2?'#111':'#fff'; x.fillRect(i*q,j*s/2,q,s/2);} },256,1);
  checker.repeat.set(6,1);
  [[.009],[.993]].forEach(([t])=>{ curve.getPointAt(t,V); curve.getTangentAt(t,T);
    const line=new THREE.Mesh(new THREE.PlaneGeometry(34,3.4),
      new THREE.MeshBasicMaterial({map:checker}));
    line.rotation.x=-Math.PI/2; line.rotateOnWorldAxis(new THREE.Vector3(0,1,0),Math.atan2(T.x,T.z)+Math.PI);
    line.position.set(V.x,.18,V.z); line.userData.t=t; scene.add(line); scenery.push(line); });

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
    const rock=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(1.5,2),.7,.9,3),rockMat);
    rock.position.set(V.x+N.x*lat,.5,V.z+N.z*lat); rock.castShadow=true; rock.userData.t=t; scene.add(rock); scenery.push(rock);
    obstacles.push({t,lat,hit:false});
  }
  // --- reference style: big chevron arch gates, cliff channel, pier bridge, wedge ramps ---
  const chevTex=makeTex((x,s)=>{ x.fillStyle='#ff7b1c'; x.fillRect(0,0,s,s);
    x.fillStyle='#d62828'; for(let i=-2;i<6;i++){ x.beginPath();
      x.moveTo(i*64,s); x.lineTo(i*64+64,0); x.lineTo(i*64+128,0); x.lineTo(i*64+64,s); x.fill(); } },256,4);
  const gateCols=[0xff7b1c,0xd62828,0xff7b1c,0xd62828];
  [.10,.32,.55,.78].forEach((t,idx)=>{
    curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    const grp=new THREE.Group(); grp.userData.t=t;
    const mat=new THREE.MeshStandardMaterial({color:gateCols[idx],emissive:gateCols[idx],emissiveIntensity:.45,roughness:.4});
    [-1,1].forEach(s=>{ const post=new THREE.Mesh(new THREE.CylinderGeometry(.9,1.1,11,12),mat);
      post.position.set(V.x+N.x*11*s,5.5,V.z+N.z*11*s); post.castShadow=true; grp.add(post); });
    const top=new THREE.Mesh(new THREE.BoxGeometry(24,2.6,1.6),
      new THREE.MeshStandardMaterial({map:chevTex,roughness:.5}));
    top.position.set(V.x,11.4,V.z); top.rotation.y=Math.atan2(T.x,T.z)+Math.PI/2; grp.add(top);
    const band=new THREE.Mesh(new THREE.BoxGeometry(24,.9,1.7),mat);
    band.position.set(V.x,9.6,V.z); band.rotation.y=top.rotation.y; grp.add(band);
    scene.add(grp); scenery.push(grp);
  });
  // narrow cliff channel section (width rhythm): mossy rocks close both sides
  const _ct=cliffTex(); const cliffMat=new THREE.MeshStandardMaterial({map:_ct,bumpMap:_ct,bumpScale:1.8,roughness:1,flatShading:true});
  for(let i=0;i<16;i++){ const t=.16+i*.012;
    curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    [-1,1].forEach(s=>{ const c=new THREE.Mesh(_warp(new THREE.IcosahedronGeometry(4.5+Math.random()*3,2),.7,.9,i),cliffMat);
      c.position.set(V.x+N.x*(16+Math.random()*4)*s,2.2,V.z+N.z*(16+Math.random()*4)*s);
      c.scale.y=1.5+Math.random(); c.castShadow=true; c.userData.t=t; scene.add(c); scenery.push(c); });
  }
  // wooden pier bridge over the track, pillars in water as obstacles
  { const t=.42; curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
    const grp=new THREE.Group(); grp.userData.t=t;
    const _wd=woodTex(); const wood=new THREE.MeshStandardMaterial({map:_wd,bumpMap:_wd,bumpScale:.7,roughness:.9});
    const deck=new THREE.Mesh(new THREE.BoxGeometry(46,1,7),wood);
    deck.position.set(V.x,8.5,V.z); deck.rotation.y=Math.atan2(T.x,T.z)+Math.PI/2; grp.add(deck);
    [-14,-5,5,14].forEach(off=>{ const pil=new THREE.Mesh(new THREE.CylinderGeometry(.8,.9,9,10),wood);
      pil.position.set(V.x+N.x*off,4,V.z+N.z*off); pil.castShadow=true; grp.add(pil); });
    scene.add(grp); scenery.push(grp);
    obstacles.push({t,lat:-5,hit:false},{t,lat:5,hit:false});
  }
  // --- Jump Buster ramps: hazard deck, neon edges, boost ring (left / middle / right) ---
  jumps.length=0;
  { const W=8,L=12,HL=6,H0=.35,H1=3.0;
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
    const slopeLen=Math.hypot(L,H1-H0), slope=Math.atan2(H1-H0,L), midY=(H0+H1)/2;
    const blackMat=new THREE.MeshStandardMaterial({color:0x14171d,roughness:.6,metalness:.2});
    const deckMat=new THREE.MeshStandardMaterial({map:deckTex,roughness:.55,metalness:.1});
    const sideMat=new THREE.MeshStandardMaterial({map:hazTex,roughness:.6,side:THREE.DoubleSide});
    const neonMat=new THREE.MeshBasicMaterial({color:0xff6a1a});
    const ringMat=new THREE.MeshStandardMaterial({color:0xff8a1f,emissive:0xff5a00,emissiveIntensity:.9,roughness:.4});
    [[.22,-7],[.45,0],[.68,7],[.88,-7]].forEach(([t,lat])=>{
      curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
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

function placeRacer(r){
  const t=Math.min(r.t,1);
  curve.getPointAt(t,V); curve.getTangentAt(t,T); N.set(-T.z,0,T.x);
  const bob=Math.sin(state.time*6+r.phase)*.14;
  const jump=r.jump>0?Math.sin((1-r.jump)*Math.PI)*5.2:0;
  r.obj.position.set(V.x+N.x*r.lat,.25+bob+jump,V.z+N.z*r.lat);
  r.obj.rotation.y=Math.atan2(T.x,T.z);
  r.obj.rotation.z=THREE.MathUtils.lerp(r.obj.rotation.z,(r.lean||0),.12);
  r.obj.rotation.x=r.jump>0?-.28:Math.sin(state.time*6+r.phase)*.04;
  const u=r.obj.userData;
  if(u&&u.sprayPts){ const pos=u.sprayPts.geometry.attributes.position, sp=Math.min(1.6,(r.speed||20)/26);
    u.wake.scale.set(sp,1,sp); u.wake.material.opacity=.18+.16*sp;
    for(let i=0;i<u.seed.length;i++){ const k=(state.time*1.7+u.seed[i])%1, side=i%2?1:-1;
      pos.setXYZ(i, side*(.55+k*1.5), .05+Math.sin(k*Math.PI)*(.9+u.seed[i]) , -2.0-k*6.5*sp); }
    pos.needsUpdate=true; }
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
    if(k==='r'&&state&&state.running&&racers[0]){racers[0].lat=0;racers[0].speed=Math.min(racers[0].speed,8);}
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
  sun.position.set(80,140,60); sun.castShadow=save.settings.graphics!=='low';
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=-60;sun.shadow.camera.right=60;sun.shadow.camera.top=60;sun.shadow.camera.bottom=-60;
  sun.shadow.camera.far=420; scene.add(sun); scene.add(sun.target);
  buildTrack(level,map);
  // racers
  racers=[];
  const playerColor=CONFIG.colors.find(c=>c.id===save.selectedColor)||CONFIG.colors[0];
  const mk=(name,colorHex,isPlayer,i)=>({
    name,isPlayer,t:.010-Math.floor(i/3)*.0045,lat:((i%3)-1)*4.4,speed:0,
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
  const maxSpeed=baseSpeed*(boosting?1.42:1)*(p.slow>0?.45:1);
  if(input.gas||boosting) p.speed+= (boosting?26:17)*dt;      // accelerate only when player presses gas
  else if(input.brake) p.speed-=30*dt;                          // brake / slow down
  else p.speed-=p.speed*.55*dt+1.2*dt;                          // water drag, board stops by itself
  p.speed=THREE.MathUtils.clamp(p.speed,0,maxSpeed);
  if(p.slow>0)p.slow-=dt;
  const steer=(input.left?-1:0)+(input.right?1:0);
  const handling=13+up.handling*2.2;
  p.lat=THREE.MathUtils.clamp(p.lat+steer*handling*Math.min(1,p.speed/14)*dt,-15.5,15.5);
  p.lean=THREE.MathUtils.lerp(p.lean,-steer*.42,.15);
  p.t+=p.speed*dt/curveLen;
  if(p.jump>0)p.jump=Math.max(0,p.jump-dt*1.15);
  // ramps -> jump + boost
  jumps.forEach(j=>{ if(Math.abs(p.t-j.t)<.0016&&Math.abs(p.lat-j.lat)<j.halfW&&p.jump===0&&p.speed>8){p.jump=1;state.boost=Math.min(1,state.boost+.35);state.gateMsg='JUMP BUSTER! +BOOST';sfx.splash();vibrate(40);} });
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
    jumps.forEach(j=>{ if(Math.abs(r.t-j.t)<.0016&&Math.abs(r.lat-j.lat)<j.halfW&&r.jump===0)r.jump=1; });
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
      pos.array[i*3+2]=waveH(x,-y,tt);
    }
    pos.needsUpdate=true;
  }
  // streaming: only scenery near the player is shown/loaded, far parts stay hidden
  for(const o of scenery) o.visible=Math.abs(o.userData.t-p.t)<0.22;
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
