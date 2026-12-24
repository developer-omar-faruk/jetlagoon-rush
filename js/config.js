// Jetlagoon Rush — all changeable values in one place
export const CONFIG = {
  startCoins: 100, startGems: 5,
  // Step 6b: each ski has a small real stat identity (multipliers,
  // ~2-6% trade-offs so Garage upgrades still matter).
  colors: [
    { id:'blue',  name:'BLUE',  hex:0x1e90ff, css:'#1e90ff', price:0,   currency:'coins', tag:'BALANCED',    stats:{speed:1.00,accel:1.00,handling:1.00,boost:1.00} },
    { id:'red',   name:'RED',   hex:0xe63946, css:'#e63946', price:300, currency:'coins', tag:'FAST START',  stats:{speed:1.01,accel:1.05,handling:0.98,boost:1.00} },
    { id:'green', name:'GREEN', hex:0x2ecc71, css:'#2ecc71', price:500, currency:'coins', tag:'SHARP TURNS', stats:{speed:1.00,accel:0.98,handling:1.06,boost:1.00} },
    { id:'gold',  name:'GOLD',  hex:0xf5b301, css:'#f5b301', price:20,  currency:'gems',  tag:'NOS POWER',   stats:{speed:1.02,accel:1.02,handling:1.02,boost:1.08} },
  ],
  levelUpCoins: 25,             // Step 6d: coin bonus granted on player level-up
  botColors: [0xe63946,0xf5b301,0x2ecc71,0x9b5de5,0xff7b00,0x00c2a8,0xff4d8d],
  botNames: ['Ruby','Sunny','Lila','Frost','Blaze','Coral','Wave'],
  coinsPerPosition: [30,25,20,15,14,13,12,10],
  pointsPerPosition: [100,80,65,50,40,30,25,20],
  trackCoins: 10,               // collectable coins per match (5-10 range target)
  gemsTop3Every: 3,             // 1 gem every 3rd top-3 finish
  dailyRewards: [               // Day 1..7
    {coins:50,gems:0},{coins:75,gems:0},{coins:100,gems:1},{coins:125,gems:0},
    {coins:150,gems:2},{coins:175,gems:0},{coins:200,gems:5},
  ],
  upgradeCosts: [100,200,350,550,800], // per upgrade level 1..5
  levels: 12,
  maps: [
    { id:'beach',  name:'Calm Beach',  sky:0x1f8fe0, fog:0xcfeeff, water:0x06b6cf, sun:0xffffff, sunI:3.0, hemiI:1.25, horizon:0xd8f4ff, exposure:1.12 }, // Step 5 B2 Crisp Noon
    { id:'sunset', name:'Sunset Sea',  sky:0x35508e, fog:0xf2b183, water:0x0b6e8f, sun:0xffb066, sunI:2.2, hemiI:0.8, horizon:0xffb36b, exposure:1.05 }, // Step 5 B1 Warm Sunset
    { id:'neon',   name:'Neon Harbor', sky:0x0b1035, fog:0x1a2456, water:0x0a3d66, sun:0x9fd8ff, sunI:1.4, hemiI:0.7, horizon:0x2a3a7a, exposure:1.15 },
  ],
  // difficulty per level (1..12): bot base speed factor, track length factor
  botSpeed: l => 0.90 + l*0.018,          // Step 4: level 1 ~0.92, level 12 ~1.12 of player base
  trackLength: l => 900 + l*60,           // metres-ish (before trackLenMult)
  trackLenMult: 2.0,                       // race length multiplier; race.js + distance text both use this
};
