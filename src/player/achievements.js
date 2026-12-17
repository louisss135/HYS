// Achievements: tracked from stats & bus events, unlocked with a toast + sound.
import { Progress, saveProgress } from '../core/settings.js';
import { Bus } from '../core/bus.js';
import { UI } from '../ui/ui.js';
import { Audio } from '../audio/audio.js';
import { Player } from './player.js';
import { zoneAt } from '../world/map.js';

const S = () => Progress.stats;
const ext = () => (Progress.ext = Progress.ext || { zones: {}, rides: {}, crushes: 0, bigAir: 0, escapes: 0, bullBest: 0, dartsBest: 0, arcadeBest: 0, kos: 0, swims: 0, fireworks: 0, rexRams: 0 });

const LIST = [
  { id: 'first_beer', name: 'Hydration Is Key', desc: 'Drink your first beer.', test: () => S().beers >= 1 },
  { id: 'ten_beers', name: 'Liver of Steel', desc: 'Drink 10 beers.', test: () => S().beers >= 10 },
  { id: 'fifty_beers', name: 'Beer Lake Is A Lifestyle', desc: 'Drink 50 beers.', test: () => S().beers >= 50 },
  { id: 'burger', name: 'Protein Event', desc: 'Eat something from a food truck.', test: () => S().burgers >= 1 },
  { id: 'win1', name: 'Winner Winner', desc: 'Win any contest.', test: () => S().wins >= 1 },
  { id: 'win10', name: 'Local Legend', desc: 'Win 10 contests.', test: () => S().wins >= 10 },
  { id: 'fight', name: 'Disagreement Resolved', desc: 'Get into a fist fight.', test: () => S().fights >= 1 },
  { id: 'ko', name: 'Lights Out', desc: 'Knock out 5 people. Responsibly.', test: () => ext().kos >= 5 },
  { id: 'boxing', name: 'Float Like A Beer Can', desc: 'Win a boxing match in the ring.', test: () => (ext().boxing || 0) >= 1 },
  { id: 'stunt', name: 'Airtime', desc: 'Land a jump in any vehicle.', test: () => S().stunts >= 1 },
  { id: 'bigair', name: 'Low Orbit', desc: 'Stay airborne for more than 2.5 seconds.', test: () => ext().bigAir >= 2.5 },
  { id: 'crush', name: 'Car Crusher', desc: 'Crush a car with a monster truck.', test: () => ext().crushes >= 1 },
  { id: 'crush10', name: 'Scrap King', desc: 'Crush 10 cars.', test: () => ext().crushes >= 10 },
  { id: 'dino', name: 'Feeding Time', desc: 'Feed or pet a dinosaur.', test: () => S().dinosFed >= 1 },
  { id: 'escape', name: 'Life Finds A Way', desc: 'Witness a dinosaur escape.', test: () => ext().escapes >= 1 },
  { id: 'rexram', name: 'Jurassic Bumper Cars', desc: 'Ram an escaped dinosaur with a vehicle.', test: () => ext().rexRams >= 1 },
  { id: 'explorer', name: 'Tourist Trap', desc: 'Visit every district.', test: () => Object.keys(ext().zones).length >= 6 },
  { id: 'rides', name: 'Licence? What Licence?', desc: 'Drive 5 different kinds of vehicle.', test: () => Object.keys(ext().rides).length >= 5 },
  { id: 'boat', name: 'Captain Hell Yeah', desc: 'Drive a boat or jet ski.', test: () => ext().rides.boat || ext().rides.jetski },
  { id: 'swim', name: 'Skinny Dip', desc: 'Go for a swim.', test: () => ext().swims >= 1 },
  { id: 'fish', name: 'Gone Fishin\'', desc: 'Catch a fish at Beer Lake.', test: () => (ext().fish || 0) >= 1 },
  { id: 'legend', name: 'The Legend Is Real', desc: 'Catch the legendary Beer Lake Monster Carp.', test: () => !!ext().legendFish },
  { id: 'jetski', name: 'Wave Rider', desc: 'Beat par on the Lake Time Trial.', test: () => ext().best_jetski && ext().best_jetski < 45 },
  { id: 'arenarun', name: 'Arena Ace', desc: 'Beat par on the Arena Run.', test: () => ext().best_arena && ext().best_arena < 30 },
  { id: 'distance', name: 'Road Warrior', desc: 'Travel 10 km in total.', test: () => S().distance >= 10000 },
  { id: 'rich', name: 'Making It Rain', desc: 'Have $1,000 in your pocket.', test: () => Progress.cash >= 1000 },
  { id: 'rep', name: 'HELL YEAH Certified', desc: 'Reach 250 reputation.', test: () => Progress.hellYeah >= 250 },
  { id: 'hour', name: 'Regular', desc: 'Spend an hour in HELL YEAH.', test: () => Progress.playTime >= 3600 },
];

let lastX = null, lastZ = null;
Bus.on('stunt', (e) => {
  if (e.v && e.v.driver === Player) {
    S().stunts++;
    ext().bigAir = Math.max(ext().bigAir, e.air || 0);
  }
});
Bus.on('crushed', (e) => {
  if (e.v && e.v.driver === Player) ext().crushes++;
});
Bus.on('dinoEscape', () => ext().escapes++);
Bus.on('dinoRam', () => ext().rexRams++);
Bus.on('knockout', () => ext().kos++);
Bus.on('boxingWin', () => (ext().boxing = (ext().boxing || 0) + 1));

export const Achievements = {
  list() {
    return LIST.map((a) => ({ name: a.name, desc: a.desc, done: !!Progress.achievements[a.id] }));
  },
  track() {
    // cheap per-second tracking of exploration, rides, swims, distance
    const x = Player.pos.x, z = Player.pos.z;
    if (lastX !== null) {
      const d = Math.hypot(x - lastX, z - lastZ);
      if (d < 80) S().distance += d;
    }
    lastX = x;
    lastZ = z;
    const zn = zoneAt(x, z);
    if (zn && zn.name !== 'HELL YEAH SALOON') ext().zones[zn.name] = 1;
    if (Player.vehicle) ext().rides[Player.vehicle.type] = 1;
    if (Player.swimming) ext().swims++;
  },
  check() {
    let n = 0;
    for (const a of LIST) {
      if (Progress.achievements[a.id]) continue;
      let ok = false;
      try {
        ok = a.test();
      } catch (e) {}
      if (ok) {
        Progress.achievements[a.id] = Date.now();
        n++;
        setTimeout(() => {
          UI.toast('🏆 ' + a.name, a.desc, 4200);
          Audio.ui('achievement');
        }, n * 1600);
      }
    }
    if (n) saveProgress();
  },
};
setInterval(() => {
  if (window.HY && window.HY.Game && window.HY.Game.state === 'play') Achievements.track();
}, 1000);
