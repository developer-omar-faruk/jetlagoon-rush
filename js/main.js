import { CONFIG } from './config.js';
import { save, loadSave, persist, resetSave, levelFromPoints } from './save.js';
import { sfx, startMusic, stopMusic, setMusicVolume, vibrate, startRaceAudio, stopRaceAudio } from './audio.js';
import { ASSETS } from './assets.js';
import { initRace, startRace, togglePause, stopRace, setTouchInput, applyGraphics } from './race.js';

loadSave();
document.documentElement.style.setProperty('--container-bg',`url(${ASSETS['container.webp']})`);
document.documentElement.style.setProperty('--menu-panel-bg',`url(${ASSETS['menu-panel.webp']})`);
const app=document.getElementById('app');
const canvas=document.getElementById('raceCanvas');
let screen='loading', selectedLevel=Math.min(save.unlockedLevel,CONFIG.levels), musicStarted=false;
const fmt=n=>n.toLocaleString('en-US');
const fmtTime=s=>{ if(s===null||s===undefined)return'--:--'; const m=Math.floor(s/60),ss=(s%60).toFixed(2).padStart(5,'0'); return `${String(m).padStart(2,'0')}:${ss}`; };
const colorOf=id=>CONFIG.colors.find(c=>c.id===id)||CONFIG.colors[0];
let raceTheme=Math.floor(Math.random()*CONFIG.maps.length);
const mapOf=()=>CONFIG.maps[raceTheme];
const CONTROLS='W/\u2B06 GAS \u00B7 S/\u2B07 BRAKE \u00B7 A D STEER \u00B7 F/SPACE NOS \u00B7 C CAMERA \u00B7 T LOOK BACK \u00B7 R RESET \u00B7 P PAUSE'; // one shared controls list (Step 6d)

document.addEventListener('pointerdown',()=>{ if(!musicStarted){musicStarted=true;startMusic(screen==='race'?'race':'menu');} });
musicStarted=true; startMusic('menu'); // autoplay on load
document.addEventListener('contextmenu',e=>e.preventDefault());
function toast(msg){ const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),2400); }
function toggleSound(){ const on=save.settings.music>0||save.settings.sound>0;
 if(on){save.settings.music=0;save.settings.sound=0;stopMusic();}
 else{save.settings.music=35;save.settings.sound=50;musicStarted=true;startMusic(screen==='race'?'race':'menu');}
 persist(); }
function show(html){ canvas.style.display='none'; app.style.display='block'; app.innerHTML=html; bind(); }
function go(s){ stopRaceAudio(); screen=s; if(s==='levels')raceTheme=Math.floor(Math.random()*CONFIG.maps.length); sfx.click(); if(musicStarted)startMusic('menu'); render(); }
function bind(){
 app.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
 app.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>actions[b.dataset.act](b));
}

/* ===== Website-style design =====
 Background = image only (no buttons in image).
 All buttons, panels, cards, prices and text = HTML + CSS. */
const page=(bg,inner)=>`<div class="page" style="background-image:url(${ASSETS[bg]})">${inner}</div>`;
const pill=(icon,label,val,cls='')=>`<div class="pill2 ${cls}"><span class="pill-ic ${cls==='cyan'?'gem':'coin'}"></span>
 <span class="pill-tx"><small>${label}</small><b>${val}</b></span></div>`;
const topbar=(backTo)=>`<header class="topbar2">
 ${backTo?`<button class="btn2 back" data-go="${backTo}">◀ BACK</button>`:pill('','COINS',fmt(save.coins),'gold')}
 <div class="top-right">${backTo?pill('','COINS',fmt(save.coins),'gold'):''}${pill('','GEMS',fmt(save.gems),'cyan')}<button class="sound-btn" data-act="soundToggle" aria-label="Sound on/off">${save.settings.music>0||save.settings.sound>0?'🔊':'🔇'}</button></div>
</header>`;
const title2=t=>`<h1 class="title2">${t}</h1>`;
const titleImg=(name,alt)=>`<img class="title-img" src="${ASSETS['title-'+name+'.webp']}" alt="${alt}">`;

function scrLoading(){
 show(`<div class="load-full">
 <img class="load-img" src="${ASSETS['loading.webp']}" alt="Jetlagoon Rush">
 <div class="load-bottom">
 <div class="loadbar2"><i id="loadFill"></i><span id="loadPct">0%</span></div>
 <p class="tip2">Tip: Collect coins on the track and pass gates for boost!</p>
 </div>
 </div>`);
 let p=0; const iv=setInterval(()=>{ p=Math.min(100,p+Math.random()*30+35);
 const f=document.getElementById('loadFill'),t=document.getElementById('loadPct');
 if(f)f.style.width=p+'%'; if(t)t.textContent=Math.floor(p)+'%';
 if(p>=100){clearInterval(iv); go('menu'); maybeDailyPopup(); } },60);
}
function scrMenu(){
 show(page('bg-main.webp',`${topbar()}<img class="home-logo" src="${ASSETS['logo.webp']}" alt="Jetlagoon Rush">
 <nav class="panel2 menu-panel2">
 <button class="btn2 teal play" data-act="playNow">▶ PLAY</button>
 <div class="grid2">
 <button class="btn2 blue" data-go="levels">LEVELS</button>
 <button class="btn2 gold" data-go="shop">SHOP</button>
 <button class="btn2 blue" data-go="garage">GARAGE</button>
 <button class="btn2 gold" data-go="rewards">REWARDS</button>
 </div>
 <div class="grid3">
 <button class="btn2 blue small" data-go="daily">DAILY</button>
 <button class="btn2 blue small" data-go="profile">PROFILE</button>
 <button class="btn2 blue small" data-go="settings">SETTINGS</button>
 </div>
 <div class="menu-info">Level ${save.playerLevel} · ${fmt(save.points)} Points · ${colorOf(save.selectedColor).name} Jet Ski</div>
 </nav>`));
}
const NODE_POS=[[10,84],[20,68],[12,47],[18,34],[27,52],[28,30],[39,33],[47,40],[54,52],[53,28],[62,62],[63,38]];
function scrLevels(){
 const nodes=NODE_POS.map(([x,y],i)=>{
 const lv=i+1,locked=lv>save.unlockedLevel,stars=save.starsPerLevel[lv]||0;
 return `<button class="node2 ${locked?'locked':''} ${lv===selectedLevel?'sel':''}"
 style="left:${x}%;top:${y}%" data-lv="${lv}">${locked?'🔒':lv}
 <small>${locked?'':('★'.repeat(stars)+'☆'.repeat(3-stars))}</small></button>`;
 }).join('');
 show(page('bg-levels.webp',`${topbar('menu')}<img class="title-img page-title" src="${ASSETS['title-levels.webp']}" alt="Levels">${nodes}
 <aside class="panel2 side2">
 <div class="sel-head2">SELECTED — LEVEL ${selectedLevel}</div>
 <div class="row2"> MAP<b>${mapOf(selectedLevel).name}</b></div>
 <div class="row2">⏱️ BEST TIME<b>${fmtTime(save.bestTimePerLevel[selectedLevel])}</b></div>
 <div class="row2">STARS<span class="stars2">${'★'.repeat(save.starsPerLevel[selectedLevel]||0)}${'☆'.repeat(3-(save.starsPerLevel[selectedLevel]||0))}</span></div>
 <div class="row2"> WIN REWARD<b>${CONFIG.coinsPerPosition[0]} COINS</b></div>
 <button class="btn2 teal" data-act="startRace" ${selectedLevel>save.unlockedLevel?'disabled':''}>▶ START RACE</button>
 <p class="tip2">${selectedLevel<CONFIG.levels?`Complete to unlock LEVEL ${selectedLevel+1}`:'Final level — good luck!'}</p>
 </aside>`));
 app.querySelectorAll('[data-lv]').forEach(b=>b.onclick=()=>{
 const lv=+b.dataset.lv;
 if(lv>save.unlockedLevel){ sfx.error(); toast(`Complete Level ${lv-1} to unlock Level ${lv}`); return; }
 selectedLevel=lv; sfx.click(); beginRace();
 });
}
function scrShop(){
 const cards=CONFIG.colors.map(c=>{
 const owned=save.ownedColors.includes(c.id), sel=save.selectedColor===c.id;
 const price=c.price===0?'<span class="free">FREE</span>'
 :`${c.currency==='gems'?'':''} ${c.price} ${c.currency.toUpperCase()}`;
 const bars=[['SPD',c.stats.speed],['ACC',c.stats.accel],['HND',c.stats.handling],['NOS',c.stats.boost]].map(([k,v])=>`<div class="ski-stat2"><span>${k}</span><i><b style="width:${Math.round(v/1.10*100)}%"></b></i><em>${v>=1?'+':''}${Math.round((v-1)*100)}%</em></div>`).join('');
 return `<article class="card2 ${sel?'selected':''}">
 ${sel?'<div class="badge2">SELECTED</div>':''}
 <h3 style="color:${c.css}">${c.name}</h3>
 <div class="ski-tag2" style="color:${c.css}">${c.tag}</div>
 <img src="${ASSETS['ski-'+c.id+'.webp']}" alt="${c.name} jet ski">
 <div class="stats2">${bars}</div>
 <div class="price2">${price}</div>
 ${sel?`<button class="btn2 teal" disabled>✓ SELECTED</button>`
 :owned?`<button class="btn2 teal" data-act="selectColor" data-id="${c.id}">SELECT</button>`
 :`<button class="btn2 ${c.currency==='gems'?'purple':'gold'}" data-act="buyColor" data-id="${c.id}">BUY</button>`}
 </article>`;
 }).join('');
 show(page('bg-sea.webp',`${topbar('menu')}<img class="title-img page-title" src="${ASSETS['title-shop.webp']}" alt="Shop">
 <section class="panel2 shop-panel2">
 <p class="shop-sub"> CHOOSE YOUR JET SKI — EVERY SKI RIDES DIFFERENTLY! <br>BUY WITH COINS OR GEMS</p>
 <div class="cards2">${cards}</div>
 <p class="tip2">ℹ️ Tip: Play races to earn more <b>COINS</b>! · Owned skis show <b>SELECT</b> — tap to ride </p>
 </section>`));
}
function scrGarage(){
 const rows=[['speed','⚡ SPEED','Higher top speed'],['handling',' HANDLING','Sharper steering'],['boost',' BOOST','NOS +5% power & longer per level']].map(([k,label,desc])=>{
 const lv=save.upgrades[k],cost=CONFIG.upgradeCosts[lv];
 const segs=Array.from({length:5},(_,i)=>`<i class="${i<lv?'on':''}"></i>`).join('');
 return `<div class="up-row"><label>${label}<br><small class="up-desc">${desc}</small></label>
 <div class="segbar2">${segs}<span>Lv ${lv}/5</span></div>
 ${lv>=5?'<button class="btn2 gold" disabled>MAX</button>'
 :`<button class="btn2 gold" data-act="upgrade" data-id="${k}">UPGRADE<br><small> ${cost}</small></button>`}
 </div>`;
 }).join('');
 show(page('bg-sea.webp',`${topbar('menu')}
 <div class="garage-wrap">
 <img class="garage-rider" src="${ASSETS['ski-'+save.selectedColor+'.webp']}" alt="Your jet ski">
 <section class="panel2 garage-panel2">${titleImg('garage','Garage')}
 <p class="tip2" style="color:${colorOf(save.selectedColor).css}">${colorOf(save.selectedColor).name} JET SKI</p>
 ${rows}
 <p class="tip2">Upgrades apply to all your jet skis — faster and easier to control in every race.</p>
 </section>
 </div>`));
}
function dailyState(){
 const today=new Date().toDateString();
 const canClaim=save.lastRewardDate!==today;
 const dayIndex=Math.min(save.dailyRewardDay,6); // next day to claim
 // Step 6d: dailyRewardDay advances on claim, so the day actually claimed
 // today is the previous index (Day 7 claim wraps dailyRewardDay to 0).
 const claimedIndex=canClaim?-1:(save.dailyRewardDay+6)%7;
 const claimedCount=canClaim?save.dailyRewardDay:claimedIndex+1;
 return {today,canClaim,dayIndex,claimedIndex,claimedCount};
}
function scrDaily(){
 const {canClaim,dayIndex,claimedCount}=dailyState();
 const days=CONFIG.dailyRewards.map((r,i)=>{
 const claimed=i<claimedCount;
 const today=i===dayIndex&&canClaim;
 const label=r.coins&&r.gems?`${r.coins} COINS +<br>${r.gems} GEMS`:r.gems?`${r.gems} GEMS`:`${r.coins} COINS`;
 return `<article class="day2 ${claimed?'claimed':''} ${today?'today':''}">
 ${today?'<div class="today-tag">TODAY</div>':''}
 <h4>DAY ${i+1}</h4><div class="day-ic">${r.gems&&!r.coins?'':r.gems?'':''}</div>
 <b>${label}</b>
 <div class="day-st">${claimed?'CLAIMED ✓':today?'AVAILABLE NOW':'LOCKED '}</div>
 </article>`;
 }).join('');
 show(page('bg-sea.webp',`${topbar('menu')}
 <section class="panel2 daily-panel2">${titleImg('daily','Daily Reward')}
 <p class="tip2">Log in daily to claim your rewards!</p>
 <div class="days2">${days}</div>
 <div class="btn-row">
 <button class="btn2 blue" data-go="menu">◀ BACK</button>
 <button class="btn2 gold big" data-act="claimDaily" ${canClaim?'':'disabled'}> ${canClaim?'CLAIM':'CLAIMED ✓'}</button>
 </div>
 </section>`));
}
function scrRewards(){
 const {canClaim,dayIndex,claimedIndex}=dailyState();
 const shownDay=canClaim?dayIndex:claimedIndex; // claimed today, not tomorrow (Step 6d)
 const dr=CONFIG.dailyRewards[shownDay];
 const card=(ic,title,body,btn)=>`<article class="rew-card"><div class="rew-ic">${ic}</div><h3>${title}</h3><p>${body}</p>${btn}</article>`;
 show(page('bg-sea.webp',`${topbar('menu')}
 <section class="panel2 rewards-panel2"><div class="rew-title">REWARDS</div>
 <div class="rew-grid">
 ${card('','DAILY REWARD',`Day ${shownDay+1}: <b>${dr.coins} COINS${dr.gems?` + ${dr.gems} GEMS`:''}</b>${canClaim?'':' — claimed today'}`,
 `<button class="btn2 gold" data-go="daily">${canClaim?'CLAIM NOW':'CLAIMED ✓'}</button>`)}
 ${card('','RACE REWARDS',`1st <b>${CONFIG.coinsPerPosition[0]} COINS</b> · 2nd <b>${CONFIG.coinsPerPosition[1]}</b> · 3rd <b>${CONFIG.coinsPerPosition[2]}</b><br>1 GEM every 3rd top-3 finish`,
 `<button class="btn2 teal" data-act="playNow">▶ PLAY RACE</button>`)}
 ${card('','POINTS & LEVEL',`You have <b>${fmt(save.points)} POINTS</b> · Level <b>${save.playerLevel}</b><br>Win races to earn points · Level up: +${CONFIG.levelUpCoins} COINS`,
 `<button class="btn2 blue" data-go="profile"> MY PROFILE</button>`)}
 </div>
 <div class="btn-row"><button class="btn2 blue" data-go="menu">◀ BACK</button></div>
 </section>`));
}
function scrProfile(){
 const totalStars=Object.values(save.starsPerLevel).reduce((a,b)=>a+b,0);
 const best=Math.min(...Object.values(save.bestTimePerLevel).filter(Boolean),Infinity);
 const stat=(ic,label,val)=>`<div class="stat2"><span>${ic}</span><small>${label}</small><b>${val}</b></div>`;
 show(page('bg-sea.webp',`${topbar('menu')}
 <section class="panel2 profile-panel2">${titleImg('profile','Profile')}
 <img class="profile-rider" src="${ASSETS['ski-'+save.selectedColor+'.webp']}" alt="">
 <div class="level-badge">LEVEL ${save.playerLevel}</div>
 <div class="stat-grid2">
 ${stat('','POINTS',fmt(save.points))}${stat('','COINS',fmt(save.coins))}${stat('','GEMS',fmt(save.gems))}
 ${stat('★','STARS',`${totalStars} / ${CONFIG.levels*3}`)}${stat('','RACES WON',`${save.racesWon} / ${save.racesPlayed}`)}
 ${stat('⏱️','BEST TIME',isFinite(best)?fmtTime(best):'--:--')}
 </div>
 </section>`));
}
function scrSettings(){
 const s=save.settings;
 show(page('bg-sea.webp',`${topbar('menu')}
 <section class="panel2 settings-panel2">${titleImg('settings','Settings')}
 <div class="set-row2"><label>MUSIC</label>
 <input type="range" id="setMusic" min="0" max="100" value="${s.music}">
 <span class="set-val" id="musicVal">${s.music}%</span></div>
 <div class="set-row2"><label> SOUND</label>
 <input type="range" id="setSound" min="0" max="100" value="${s.sound}">
 <span class="set-val" id="soundVal">${s.sound}%</span></div>
 <div class="set-row2"><label> GRAPHICS</label><div class="seg2">
 ${['auto','low','medium','high'].map(g=>`<button class="btn2 ${s.graphics===g?'teal':'blue'}" data-act="graphics" data-id="${g}">${g.toUpperCase()}</button>`).join('')}
 </div></div>
 <div class="set-row2"><label></label><span class="tip2">AUTO adjusts quality for smooth play on this device. LOW / MEDIUM / HIGH stay fixed.</span><span></span></div>
 <div class="set-row2"><label> VIBRATION</label>
 <span class="set-val">${s.vibration?'ON':'OFF'}</span>
 <button class="toggle2 ${s.vibration?'on':''}" data-act="vibration" aria-label="Vibration"></button></div>
 <div class="set-row2"><label> CONTROLS</label>
 <span class="tip2">${CONTROLS}</span></div>
 <div class="btn-row">
 <button class="btn2 red" data-act="resetData"> RESET DATA</button>
 <button class="btn2 blue" data-go="menu">◀ BACK</button>
 </div>
 </section>`));
 const m=document.getElementById('setMusic'),sd=document.getElementById('setSound');
 m.oninput=()=>{save.settings.music=+m.value;document.getElementById('musicVal').textContent=m.value+'%';persist();setMusicVolume();};
 sd.oninput=()=>{save.settings.sound=+sd.value;document.getElementById('soundVal').textContent=sd.value+'%';persist();sfx.click();};
}
function maybeDailyPopup(){ if(dailyState().canClaim) setTimeout(()=>toast(' Daily Reward available! Tap DAILY REWARD'),600); }

/* ---------- race ---------- */
let hudEls=null,lastHud={};
function buildHud(){
 app.style.display='block';
 app.innerHTML=`<div id="hud">
 <div class="hud-pill" id="hudPos"><small> POSITION</small><b id="hPos">–/8</b></div>
 <div class="hud-pill" id="hudMid">LEVEL ${selectedLevel} &nbsp; <span id="hTime">00:00</span> &nbsp;·&nbsp; <span id="hSpeed">0</span> KM/H</div>
 <div class="hud-pill" id="hudCoins"><button id="pauseBtn" class="btn" style="font-size:2.6vmin;padding:.6vmin 1.6vmin">⏸</button> <button id="muteBtn" class="btn" style="font-size:2.6vmin;padding:.6vmin 1.6vmin" aria-label="Sound on/off">${save.settings.music>0||save.settings.sound>0?'🔊':'🔇'}</button> COINS <b id="hCoins">+0</b></div>
 <div id="hudMap"><div style="text-align:center;font-size:2.2vmin">MAP &nbsp; FINISH</div>
 <canvas id="miniMap" width="340" height="190"></canvas><div id="hudTurn">STRAIGHT ⬆</div></div>
 <div id="hudMsg"></div><div id="hudCount"></div>
 <div id="hudHint">${CONTROLS}</div>
 <div class="touch left"><button class="tbtn" id="boostBtn">⚡</button><div id="boostBar"><i id="boostFill" style="width:55%"></i></div><div class="steer-row"><button class="tbtn" id="tLeft">◀</button><button class="tbtn" id="tRight">▶</button></div></div>
 <div class="touch right"><button class="tbtn" id="gasBtn">▲</button><button class="tbtn" id="brakeBtn">▼</button></div>
 <div id="pauseOverlay"></div>
 </div>`;
 hudEls={pos:el('hPos'),time:el('hTime'),coins:el('hCoins'),turn:el('hudTurn'),msg:el('hudMsg'),
 count:el('hudCount'),speed:el('hSpeed'),boost:el('boostFill'),mini:el('miniMap')};
 const hold=(id,key)=>{ const b=el(id);
 const on=e=>{e.preventDefault();setTouchInput(key,true);};
 const off=e=>{e.preventDefault();setTouchInput(key,false);};
 b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);
 b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off); };
 hold('tLeft','left');hold('tRight','right');hold('boostBtn','boost');hold('gasBtn','gas');hold('brakeBtn','brake');
 el('pauseBtn').onclick=()=>{ togglePause(); };
 el('muteBtn').onclick=()=>{ toggleSound(); el('muteBtn').textContent=save.settings.music>0||save.settings.sound>0?'🔊':'🔇'; };
}
const el=id=>document.getElementById(id);
function drawMini(h){
 const c=hudEls.mini; if(!c)return; const x=c.getContext('2d');
 x.clearRect(0,0,c.width,c.height);
 const pts=h.curvePts; if(!pts||!pts.length)return;
 let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
 pts.forEach(([px,pz])=>{minX=Math.min(minX,px);maxX=Math.max(maxX,px);minZ=Math.min(minZ,pz);maxZ=Math.max(maxZ,pz);});
 const sx=v=>18+(v-minX)/Math.max(maxX-minX,1)*(c.width-36);
 const sz=v=>14+(v-minZ)/Math.max(maxZ-minZ,1)*(c.height-28);
 x.strokeStyle='#4ff2e2';x.lineWidth=7;x.lineCap='round';x.beginPath();
 pts.forEach(([px,pz],i)=>i?x.lineTo(sx(px),sz(pz)):x.moveTo(sx(px),sz(pz)));x.stroke();
 x.fillStyle='#2ecc71';x.beginPath();x.arc(sx(pts[0][0]),sz(pts[0][1]),7,0,7);x.fill();
 x.fillStyle='#ffd54f';x.beginPath();x.arc(sx(pts[pts.length-1][0]),sz(pts[pts.length-1][1]),8,0,7);x.fill();
 h.progress.forEach(r=>{
 const idx=Math.min(60,Math.floor(r.t*60)),[px,pz]=pts[idx];
 x.fillStyle=r.you?'#ffffff':'#ff6b6b';x.strokeStyle=r.you?'#0277bd':'#7f1d1d';x.lineWidth=3;
 x.beginPath();x.arc(sx(px),sz(pz),r.you?9:6,0,7);x.fill();x.stroke();
 });
}
let pauseShown=false;
let hudTick=0;
function onHud(h){
 if(!hudEls)return;
 if(h.countdown<=0&&!h.paused&&(++hudTick%4!==0))return; // throttle DOM/mini-map updates for smooth FPS
 hudEls.pos.textContent=`${h.position}/8`;
 hudEls.time.textContent=fmtTime(h.time).slice(0,5);
 hudEls.coins.textContent='+'+h.coins;
 hudEls.speed.textContent=h.speed;
 hudEls.boost.style.width=(h.boost*100)+'%';
 hudEls.turn.textContent=h.turn==='LEFT'?'⬅ TURN LEFT':h.turn==='RIGHT'?'TURN RIGHT ➡':'STRAIGHT ⬆';
 hudEls.count.textContent=h.countdown>0?Math.ceil(h.countdown):'';
 const hint=el('hudHint'); if(hint&&h.countdown<=0)hint.remove();
 if(hudEls.msg.textContent!==(h.msg||''))hudEls.msg.textContent=h.msg||'';
 drawMini(h);
 if(h.paused&&!pauseShown){ pauseShown=true; showPause(); }
 if(!h.paused&&pauseShown){ pauseShown=false; const o=el('pauseOverlay'); if(o)o.innerHTML=''; }
}
function showPause(){
 el('pauseOverlay').innerHTML=`<div class="pause-wrap">
 <div class="pause-panel">
 <div class="pause-title">⏸ PAUSED</div>
 <button class="pause-btn" id="pResume">▶ RESUME</button>
 <button class="pause-btn" id="pSound">${save.settings.music>0||save.settings.sound>0?'🔊 SOUND ON':'🔇 SOUND OFF'}</button>
 <button class="pause-btn" id="pRestart">↻ RESTART</button>
 <button class="pause-btn quit" id="pHome"> HOME</button>
 </div></div>`;
 el('pResume').onclick=()=>togglePause(false);
 el('pSound').onclick=()=>{ toggleSound(); const on=save.settings.music>0||save.settings.sound>0; el('pSound').textContent=on?'🔊 SOUND ON':'🔇 SOUND OFF'; const mb=el('muteBtn'); if(mb)mb.textContent=on?'🔊':'🔇'; };
 el('pRestart').onclick=()=>{pauseShown=false;beginRace();};
 el('pHome').onclick=()=>{pauseShown=false;stopRace();go('menu');};
}
function beginRace(){
 const app=document.getElementById('app');
 const loader=document.createElement('div');
 loader.className='race-loader';
 const m=mapOf();
 loader.innerHTML=`<div class="race-loader-box"><div class="race-spinner"></div>
 <div class="race-loader-txt">LEVEL ${selectedLevel} — ${m.name.toUpperCase()}</div>
 <div class="race-info">${(CONFIG.trackLength(selectedLevel)*CONFIG.trackLenMult/1000).toFixed(1)} KM · ${CONFIG.trackCoins} COINS ON TRACK · WIN ${CONFIG.coinsPerPosition[0]} COINS</div>
 <div class="controls-box"><div class="controls-grid"><span><b>W / ↑</b> Gas</span><span><b>S / ↓</b> Brake</span><span><b>A D / ← →</b> Steer</span><span><b>F / Space</b> NOS Boost</span><span><b>C</b> Camera</span><span><b>T</b> Look Back</span><span><b>R</b> Reset</span><span><b>P</b> Pause</span><span><b>Touch</b> Buttons</span></div></div>
 <div class="race-loader-bar"><i></i></div></div>`;
 app.appendChild(loader);
 const start=()=>{
 screen='race'; canvas.style.display='block'; buildHud(); pauseShown=false;
 const hide=()=>{loader.style.opacity='0';setTimeout(()=>loader.remove(),250);};
 window.addEventListener('race-first-frame',hide,{once:true});
 setTimeout(()=>{window.removeEventListener('race-first-frame',hide);if(loader.isConnected)hide();},9000);
 startMusic('race'); startRaceAudio(); startRace(selectedLevel,raceTheme);
 };
 requestAnimationFrame(()=>requestAnimationFrame(start));
}
function onFinish(res){
 const pos=res.position;
 const coinReward=CONFIG.coinsPerPosition[pos-1]+res.coins;
 const points=CONFIG.pointsPerPosition[pos-1];
 let gems=0;
 save.racesPlayed++; if(pos===1)save.racesWon++;
 if(pos<=3){ save.top3Finishes++; if(save.top3Finishes%CONFIG.gemsTop3Every===0)gems=1; }
 const oldLevel=save.playerLevel;
 save.coins+=coinReward; save.gems+=gems; save.points+=points;
 save.playerLevel=levelFromPoints(save.points);
 const levelBonus=save.playerLevel>oldLevel?CONFIG.levelUpCoins*(save.playerLevel-oldLevel):0; // Step 6d level-up reward
 save.coins+=levelBonus;
 const stars=pos===1?3:pos<=3?2:1;
 if(stars>(save.starsPerLevel[res.level]||0))save.starsPerLevel[res.level]=stars;
 if(!save.bestTimePerLevel[res.level]||res.time<save.bestTimePerLevel[res.level])save.bestTimePerLevel[res.level]=res.time;
 if(res.level>=save.unlockedLevel&&res.level<CONFIG.levels)save.unlockedLevel=res.level+1;
 persist();
 scrResult(res,coinReward,points,gems,stars,levelBonus);
}
function scrResult(res,coinReward,points,gems,stars,levelBonus){
 screen='result';
 const top3=res.results.slice(0,3);
 const order=[top3[1],top3[0],top3[2]].filter(Boolean);
 const heights={1:15,2:10.5,3:7.5};
 const skiImg=c=>{const m=CONFIG.colors.find(x=>x.css===c);return m?ASSETS['ski-'+m.id+'.webp']:ASSETS['ski-blue.webp'];};
 const podium=order.map(r=>`<div class="pod2">
 <img src="${skiImg(r.colorCss)}" alt="">
 <div>${r.you?'YOU':r.name}<br>${fmtTime(r.time)}</div>
 <div class="pod-block" style="height:${heights[r.pos]}vmin">${r.pos}${['st','nd','rd'][r.pos-1]}</div>
 </div>`).join('');
 const rows=res.results.map(r=>`<tr class="${r.you?'you':''}"><td>${r.pos}</td>
 <td><span class="dot" style="background:${r.colorCss}"></span>${r.you?'YOU':r.name}</td>
 <td>${fmtTime(r.time)}</td><td> ${CONFIG.coinsPerPosition[r.pos-1]}</td>
 <td>${'★'.repeat(r.pos===1?3:r.pos<=3?2:1)}</td></tr>`).join('');
 const confetti=Array.from({length:50},()=>`<i style="left:${Math.random()*100}%;background:${['#ffd54f','#4ff2e2','#ff6b6b','#2ecc71','#b388ff'][Math.floor(Math.random()*5)]};animation-duration:${2.4+Math.random()*2}s;animation-delay:${Math.random()*.8}s"></i>`).join('');
 show(page('bg-sea.webp',`${topbar()}
 <div class="confetti">${confetti}</div>
 ${titleImg('result','Race Complete')}<p class="earned2"> You finished ${res.position}${['st','nd','rd'][res.position-1]||'th'}!</p>
 <div class="result-wrap">
 <div><div class="podium2">${podium}</div>
 <p class="earned2">You earned ${coinReward} coins · ${points} points${gems?` · ${gems} gem`:''}${levelBonus?` · LEVEL UP! +${levelBonus} coins`:''} · ${'★'.repeat(stars)}</p></div>
 <div class="panel2 board2"><table>${rows}</table></div>
 </div>
 <div class="btn-row">
 <button class="btn2 gold big" data-act="replay">↻ REPLAY</button>
 ${res.level<CONFIG.levels?`<button class="btn2 teal big" data-act="nextRace">▶ NEXT RACE</button>`:''}
 <button class="btn2 blue big" data-go="menu"> HOME</button>
 </div>`));
}

/* ---------- actions ---------- */
const actions={
 soundToggle(){ toggleSound(); render(); },
 playNow(){ selectedLevel=Math.min(save.unlockedLevel,CONFIG.levels); raceTheme=Math.floor(Math.random()*CONFIG.maps.length); sfx.click(); beginRace(); },
 startRace(){ sfx.click(); beginRace(); },
 replay(){ sfx.click(); beginRace(); },
 nextRace(){ selectedLevel=Math.min(CONFIG.levels,selectedLevel+1); sfx.click(); beginRace(); },
 buyColor(b){ const c=colorOf(b.dataset.id);
 if(save[c.currency]<c.price){ sfx.error(); b.classList.add('shake'); toast(`Not enough ${c.currency}! Play races to earn more.`); return; }
 save[c.currency]-=c.price; save.ownedColors.push(c.id); save.selectedColor=c.id; persist();
 sfx.buy(); vibrate(60); toast(`${c.name} jet ski unlocked!`); render(); },
 selectColor(b){ save.selectedColor=b.dataset.id; persist(); sfx.click(); render(); },
 upgrade(b){ const k=b.dataset.id,lv=save.upgrades[k],cost=CONFIG.upgradeCosts[lv];
 if(save.coins<cost){ sfx.error(); b.classList.add('shake'); toast('Not enough coins!'); return; }
 save.coins-=cost; save.upgrades[k]++; persist(); sfx.buy(); toast(`${k.toUpperCase()} upgraded to Lv ${save.upgrades[k]}!`); render(); },
 claimDaily(){ const {today,canClaim,dayIndex}=dailyState(); if(!canClaim)return;
 const r=CONFIG.dailyRewards[dayIndex];
 save.coins+=r.coins; save.gems+=r.gems; save.dailyRewardDay=Math.min(dayIndex+1,7); save.lastRewardDate=today;
 if(save.dailyRewardDay>=7){ /* cycle restarts next claim after day 7 */ save.dailyRewardDay=0; }
 persist(); sfx.buy(); vibrate(80); toast(`Claimed ${r.coins?r.coins+' coins':''}${r.coins&&r.gems?' + ':''}${r.gems?r.gems+' gems':''}!`); render(); },
 graphics(b){ save.settings.graphics=b.dataset.id; persist(); applyGraphics(); sfx.click(); render(); },
 vibration(){ save.settings.vibration=!save.settings.vibration; persist(); vibrate(60); render(); },
 resetData(){ if(confirm('Reset all data? Coins, gems, levels and upgrades will be cleared.')){
 resetSave(); selectedLevel=1; applyGraphics(); toast('Data reset. Fresh start!'); go('menu'); } },
};

function render(){
 ({loading:scrLoading,menu:scrMenu,levels:scrLevels,shop:scrShop,
 garage:scrGarage,daily:scrDaily,rewards:scrRewards,profile:scrProfile,settings:scrSettings}[screen]||scrMenu)();
}
initRace(canvas,onHud,onFinish);
render();
