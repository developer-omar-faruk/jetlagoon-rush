import { CONFIG } from './config.js';
const KEY = 'jetlagoon-rush-save-v1';
const defaults = () => ({
  coins: CONFIG.startCoins, gems: CONFIG.startGems, points: 0, playerLevel: 1,
  unlockedLevel: 1, starsPerLevel: {}, bestTimePerLevel: {},
  upgrades: { speed:0, handling:0, boost:0 },
  selectedColor: 'blue', ownedColors: ['blue'],
  dailyRewardDay: 0, lastRewardDate: '',
  racesWon: 0, racesPlayed: 0, top3Finishes: 0,
  settings: { music:35, sound:50, graphics:'auto', vibration:true },
});
export let save = defaults();
export function loadSave(){
  try { const raw = localStorage.getItem(KEY); if(raw){ save = Object.assign(defaults(), JSON.parse(raw)); if(save.settings.music===70&&!save.settings.music35){save.settings.music=35;} save.settings.music35=true; if(!['auto','low','medium','high'].includes(save.settings.graphics))save.settings.graphics='auto'; } } catch(e){}
  return save;
}
export function persist(){ try { localStorage.setItem(KEY, JSON.stringify(save)); } catch(e){} }
export function resetSave(){ save = defaults(); persist(); return save; }
export function levelFromPoints(p){ return 1 + Math.floor(p/300); }
