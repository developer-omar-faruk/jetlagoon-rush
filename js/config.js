// Jetlagoon Rush — all changeable values in one place
export const CONFIG = {
  startCoins: 100, startGems: 5,
  colors: [
    { id:'blue',  name:'BLUE',  hex:0x1e90ff, css:'#1e90ff', price:0,   currency:'coins' },
    { id:'red',   name:'RED',   hex:0xe63946, css:'#e63946', price:300, currency:'coins' },
    { id:'green', name:'GREEN', hex:0x2ecc71, css:'#2ecc71', price:500, currency:'coins' },
    { id:'gold',  name:'GOLD',  hex:0xf5b301, css:'#f5b301', price:30,  currency:'gems'  },
  ],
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
    { id:'beach',  name:'Calm Beach',  sky:0x3fa9e0, fog:0xcfeeff, water:0x08a6c9, sun:0xfff2d9, sunI:2.8, hemiI:1.15, horizon:0xffe9c4 },
    { id:'sunset', name:'Sunset Sea',  sky:0xff7e5f, fog:0xffc79e, water:0x0e7fa8, sun:0xffc98a, sunI:2.4, hemiI:0.95, horizon:0xffd9a8 },
    { id:'neon',   name:'Neon Harbor', sky:0x0b1035, fog:0x1a2456, water:0x0a3d66, sun:0x9fd8ff, sunI:1.4, hemiI:0.7, horizon:0x2a3a7a },
  ],
  // difficulty per level (1..12): bot base speed factor, track length factor
  botSpeed: l => 0.90 + l*0.018,          // Step 4: level 1 ~0.92, level 12 ~1.12 of player base
  trackLength: l => 900 + l*60,           // metres-ish (before trackLenMult)
  trackLenMult: 2.0,                       // race length multiplier; race.js + distance text both use this
};
