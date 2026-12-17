// District events: monster truck show, demolition derby, lake party + jet ski race, backyard pool party,
// garage burnout contest, T-rex feeding show.
import { G } from '../render/renderer.js';
import { NPC, NPCs, NPCSys } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { Places } from '../world/map.js';
import { Spots } from '../world/props.js';
import { Nav } from '../world/nav.js';
import { Vehicles, spawnVehicle } from '../vehicles/vehicle.js';
import { Driver } from '../vehicles/traffic.js';
import { FX } from '../fx/particles.js';
import { Audio } from '../audio/audio.js';
import { UI } from '../ui/ui.js';
import { Bus } from '../core/bus.js';
import { Player } from '../player/player.js';
import { reward } from '../player/interact.js';
import { Dinos } from '../creatures/dino.js';
import { registerEvent, recruit, act, release, announce, spectators, Director } from './director.js';
import { rng, clamp, angDiff, dampAngle, TAU } from '../core/util.js';

const near = (p, r) => Math.hypot(Player.pos.x - p.x, Player.pos.z - p.z) < r;
const inArena = () => {
  const A = Places.arena;
  return A && Math.hypot((Player.pos.x - A.x) / (A.rx + 4), (Player.pos.z - A.z) / (A.rz + 4)) < 1;
};

// fill stand seats with spectators (walk there, then snap onto the bench)
function fillStands(zoneName, cx, cz, count, radius = 120) {
  const seats = Spots.filter((s) => s.spect && !s.owner && Math.hypot(s.x - cx, s.z - cz) < 60);
  seats.sort(() => rng() - 0.5);
  const fans = recruit(cx, cz, radius, Math.min(count, seats.length));
  fans.forEach((q, i) => {
    const s = seats[i];
    s.owner = q;
    q.seat = s;
    q.goto(s.x, s.z + 3);
    q.running = Math.hypot(q.pos.x - s.x, q.pos.z - s.z) > 30;
    q.scripted = {
      t: 0,
      sat: false,
      update(n, dt) {
        this.t += dt;
        if (!this.sat && (Math.hypot(n.pos.x - s.x, n.pos.z - s.z) < 5 || this.t > 30 || n.arrived())) {
          this.sat = true;
          n.pos.set(s.x, 0, s.z);
          n.path = null;
          n.running = false;
        }
        if (!this.sat) return;
        n.pos.x = s.x;
        n.pos.z = s.z;
        n.yaw = s.face;
        const hype = Director.hype || 0;
        const stand = hype > 0.5 || Math.sin(this.t * 0.6 + n.id) > 0.75;
        n.seatY = stand ? s.y - 0.05 : s.y - 0.47 * n.char.s;
        n.char.play(stand ? (n.id % 3 ? 'cheer' : 'clap') : n.id % 4 === 0 ? 'sitDrink' : 'sit');
        if (stand && n.rnd() < dt * 0.08) n.say(bark('cheer'), 1.8);
      },
    };
  });
  return fans;
}
function freeSeats(fans) {
  for (const q of fans) {
    if (q.seat) q.seat.owner = null;
    q.seat = null;
    q.pos.y = 0;
    release(q);
  }
}
function npcDriver(v, arch, route, speed) {
  const [q] = recruit(v.pos.x, v.pos.z, 90, 1, (n) => !arch || arch.includes(n.arch));
  const npc = q || new NPC(arch ? arch[0] : 'stunt', v.pos.x + 2, v.pos.z);
  if (q) release(q);
  return new Driver(v, npc, route, 0, speed);
}
const freeVehicle = (v) => v && !v.driver && v.group.parent;

// ================================================================== MONSTER TRUCK SHOW
let showOn = false;
Bus.on('stunt', (e) => {
  if (showOn && e.v && e.v.driver === Player && inArena()) {
    reward(40, 8, 'The Beast Arena crowd LOST IT');
    Director.hype = 1;
    Audio.sfx('cheer', Player.pos, 1.2, 30);
  }
});
Bus.on('crushed', (e) => {
  if (e.v && e.v.driver === Player) {
    reward(showOn ? 25 : 10, showOn ? 5 : 2, 'Car crushed');
    Audio.sfx('cheer', e, 0.8, 30);
  }
  if (showOn) Director.hype = 1;
});

registerEvent({
  name: 'monsterShow',
  tier: 'major',
  cooldown: 420,
  weight: (c) => (c.t > 60 ? 1.6 + c.night * 1.5 : 0),
  at: () => Places.arena,
  maxDur: 170,
  start() {
    const A = Places.arena;
    const trucks = Vehicles.filter((v) => v.type === 'monster' && freeVehicle(v) && Math.hypot(v.pos.x - A.x, v.pos.z - A.z) < 50).slice(0, 2);
    if (!trucks.length) return null;
    const P = (x, z) => [A.x + x, A.z + z];
    const loop = [P(-24, -2), P(-12, -2), P(4, -2), P(16, -2), P(21, 5), P(14, 12), P(5, 15), P(-8, 15), P(-18, 11), P(-25, 4)];
    const drivers = trucks.map((v, i) => {
      const route = i === 0 ? loop : loop.slice(5).concat(loop.slice(0, 5));
      // teleport to start positions so they line up for the first jump
      const st = route[route.length - 1];
      v.pos.set(st[0], 0, st[1]);
      const nx = route[0];
      v.heading = Math.atan2(nx[0] - st[0], nx[1] - st[1]);
      v.vel.set(0, 0);
      v.sync();
      const d = npcDriver(v, ['stunt', 'racer', 'biker'], route, 0);
      d.mode = 'park';
      d.aggressive = true;
      return d;
    });
    const fans = fillStands('arena', A.x, A.z, 34);
    announce('🔥 <b>MONSTER TRUCK SHOW</b> at the Beast Arena! Get in there!', A.x, A.z, 1e9);
    let stage = 'intro', st = 0;
    showOn = true;
    Director.hype = 0;
    Audio.boombox('arena', { x: A.x, z: A.z - A.rz - 8 }, true);
    return {
      npcs: fans,
      onNoise(ev) {
        if (ev.type === 'crash') Director.hype = 1;
      },
      update(dt, t) {
        Director.hype = Math.max(0, (Director.hype || 0) - dt * 0.25);
        for (const d of drivers) if (d.dead) return t > 20;
        if (stage === 'intro') {
          for (const d of drivers) d.v.rpm = 0.6 + Math.abs(Math.sin(t * 4 + d.npc.id)) * 0.6;
          if (t > 12) {
            stage = 'laps';
            st = t;
            for (const d of drivers) {
              d.mode = 'cruise';
              d.speed = 21;
            }
            Audio.sfx('cheer', A, 1.5, 40);
            Director.hype = 1;
            if (near(A, 80)) UI.feed('🎤 "LADIES AND GENTLEMEN... START YOUR ENGINES!"');
          }
        } else if (stage === 'laps') {
          for (const d of drivers) if (d.v.air > 0.3) Director.hype = 1;
          if (t - st > 70) {
            stage = 'donuts';
            st = t;
            if (near(A, 80)) UI.feed('🎤 "DONUT TIME, BABY!"');
          }
        } else if (stage === 'donuts') {
          for (const d of drivers) {
            d.custom = () => {
              d.v.control(1, 0, d.npc.id % 2 ? 1 : -1, true);
              if (rng() < 0.5) FX.dust(d.v.pos.x, 0.3, d.v.pos.z, 1.5);
            };
          }
          Director.hype = 0.8;
          if (t - st > 12) {
            stage = 'bow';
            st = t;
            for (const d of drivers) {
              d.custom = null;
              d.mode = 'park';
            }
          }
        } else if (stage === 'bow') {
          if (t - st > 3 && !this.ejected) {
            this.ejected = true;
            for (const d of drivers) {
              const n = d.npc;
              d.eject();
              n.reactAnim('flex', 5);
              n.say(bark('win'), 3);
            }
            Audio.sfx('cheer', A, 1.6, 40);
            Director.hype = 1;
            if (near(A, 80)) UI.feed('🏆 What a show! The trucks are free to drive now...');
          }
          if (t - st > 10) return true;
        }
        return false;
      },
      end() {
        showOn = false;
        Audio.boombox('arena', null, false);
        for (const d of drivers) if (!d.dead) d.eject();
        freeSeats(fans);
      },
    };
  },
});

// ================================================================== DEMOLITION DERBY
registerEvent({
  name: 'derby',
  tier: 'major',
  cooldown: 520,
  weight: (c) => (c.t > 200 ? 1.2 : 0),
  at: () => Places.arena,
  maxDur: 150,
  can: () => !showOn,
  start() {
    const A = Places.arena;
    const cars = [];
    const kinds = ['pickup', 'muscle', 'jeep', 'pickup', 'muscle'];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const x = A.x + Math.cos(a) * (A.rx - 8), z = A.z + Math.sin(a) * (A.rz - 6);
      if (Vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 4)) continue;
      const v = spawnVehicle(kinds[i], x, z, Math.atan2(A.x - x, A.z - z), 7000 + Math.floor(rng() * 999));
      v.derby = true;
      v.damage = 0;
      cars.push(v);
    }
    if (cars.length < 3) {
      cars.forEach((v) => v.remove());
      return null;
    }
    const drivers = cars.map((v) => npcDriver(v, ['racer', 'stunt', 'mechanic', 'biker'], [[v.pos.x, v.pos.z]], 0));
    drivers.forEach((d) => (d.aggressive = true));
    drivers.forEach((d) => (d.mode = 'park'));
    const fans = fillStands('arena', A.x, A.z, 30);
    showOn = true;
    announce('💥 <b>DEMOLITION DERBY</b> at the Beast Arena! Last car running wins. Bring a car to join!', A.x, A.z, 1e9);
    Audio.boombox('arena', { x: A.x, z: A.z - A.rz - 8 }, true);
    let stage = 'intro', winner = null, playerIn = false;
    const smokers = new Map();
    const alive = () => drivers.filter((d) => !d.out);
    return {
      npcs: fans,
      update(dt, t) {
        Director.hype = Math.max(0, (Director.hype || 0) - dt * 0.3);
        if (stage === 'intro') {
          if (t > 10) {
            stage = 'fight';
            Audio.sfx('buzzer', A, 1.4, 40);
            if (near(A, 90)) UI.feed('🎤 "3... 2... 1... SMASH!"');
            for (const d of drivers) {
              d.custom = () => {
                const v = d.v;
                if (d.out) return v.control(0, 1, 0);
                // target: nearest other derby car or the player's car
                let tgt = null, bd = 1e9;
                const cands = alive().map((q) => q.v).filter((q) => q !== v);
                if (Player.vehicle && inArena()) cands.push(Player.vehicle);
                for (const o of cands) {
                  const dd = Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) + (o === d.lastT ? 6 : 0);
                  if (dd < bd) {
                    bd = dd;
                    tgt = o;
                  }
                }
                if (!tgt) return v.control(0, 1, 0);
                d.backT = (d.backT || 0) - dt;
                const diff = angDiff(v.heading, Math.atan2(tgt.pos.x - v.pos.x, tgt.pos.z - v.pos.z));
                if (d.backT > 0) return v.control(-1, 0, -clamp(diff * 2, -1, 1));
                if (Math.abs(v.fwdSpeed) < 1 && (d.stuckT = (d.stuckT || 0) + dt) > 1.5) {
                  d.stuckT = 0;
                  d.backT = 1.2;
                  d.lastT = tgt;
                }
                v.control(Math.abs(diff) > 1.6 && bd < 10 ? 0.4 : 1, 0, clamp(diff * 2.4, -1, 1));
              };
            }
          }
        } else if (stage === 'fight') {
          if (Player.vehicle && inArena() && !playerIn) {
            playerIn = true;
            Player.vehicle.damage = Math.min(Player.vehicle.damage, 20);
            UI.feed('💥 You joined the derby! Last car running wins $200.');
          }
          for (const d of drivers) {
            if (d.out) continue;
            if (d.v.damage >= 95) {
              d.out = true;
              Audio.sfx('explosion', d.v.pos, 0.6, 20);
              FX.explosion(d.v.pos.x, 1, d.v.pos.z, 0.5);
              smokers.set(d, FX.emitter('smoke', d.v.pos.x, 1.2, d.v.pos.z, 1));
              d.npc.say(bark('lose'), 2.5);
              Director.hype = 1;
              if (near(A, 90)) UI.feed(`💥 <b>${d.npc.name}</b> is OUT!`);
            }
          }
          for (const [d, e] of smokers) e.x = d.v.pos.x, e.z = d.v.pos.z;
          const left = alive();
          const playerAlive = playerIn && Player.vehicle && Player.vehicle.damage < 95;
          if (playerIn && Player.vehicle && Player.vehicle.damage >= 95 && !this.playerOut) {
            this.playerOut = true;
            UI.feed('💥 Your car is toast. You are OUT!');
            FX.explosion(Player.vehicle.pos.x, 1, Player.vehicle.pos.z, 0.5);
          }
          if (left.length + (playerAlive ? 1 : 0) <= 1 || t > 130) {
            stage = 'done';
            this.doneT = t;
            if (playerAlive && left.length === 0) {
              winner = 'player';
              reward(200, 40, 'DEMOLITION DERBY CHAMPION');
              Player.vehicle && (Player.vehicle.damage = 0);
            } else if (left[0]) {
              winner = left[0];
              left[0].npc.say(bark('win'), 3);
              if (near(A, 90)) UI.feed(`🏆 <b>${left[0].npc.name}</b> wins the demolition derby!`);
            }
            Audio.sfx('cheer', A, 1.6, 40);
            Director.hype = 1;
          }
        } else if (stage === 'done') {
          for (const d of drivers) d.custom = () => d.v.control(0, 1, 0);
          if (t - this.doneT > 6 && !this.ej) {
            this.ej = true;
            for (const d of drivers) {
              const n = d.npc;
              if (!d.dead) d.eject();
              n.reactAnim(d === winner ? 'flex' : 'shrug', 4);
            }
          }
          if (t - this.doneT > 14) return true;
        }
        return false;
      },
      end() {
        showOn = false;
        Audio.boombox('arena', null, false);
        for (const d of drivers) if (!d.dead) d.eject();
        for (const e of smokers.values()) FX.removeEmitter(e);
        freeSeats(fans);
        // tow the wrecks away later
        setTimeout(() => {
          for (const v of cars) if (!v.driver && Math.hypot(v.pos.x - Player.pos.x, v.pos.z - Player.pos.z) > 30) v.remove();
        }, 30000);
      },
    };
  },
});

// ================================================================== LAKE PARTY + JET SKI RACE
registerEvent({
  name: 'lakeParty',
  tier: 'major',
  cooldown: 400,
  weight: (c) => (c.t > 90 ? 1.3 : 0),
  at: () => Places.lake,
  maxDur: 150,
  start() {
    const L = Places.lake;
    const skis = Vehicles.filter((v) => (v.type === 'jetski' || v.type === 'boat') && freeVehicle(v)).slice(0, 2);
    const loop = [];
    for (let i = 0; i < 12; i++) loop.push(L.pt((i / 12) * TAU, 0.68));
    const racers = skis.map((v, i) => {
      const d = npcDriver(v, ['party', 'bodybuilder', 'stunt', 'racer'], loop, 0);
      d.mode = 'park';
      d.aggressive = true;
      return d;
    });
    const dancers = recruit(Places.lakeSpeaker.x, Places.lakeSpeaker.z, 90, 14, (q) => q.arch !== 'staff');
    dancers.forEach((q, i) => {
      const a = rng() * TAU, r = 3 + rng() * 6;
      const p = Nav.free(Places.lakeSpeaker.x + Math.cos(a) * r, Places.lakeSpeaker.z + Math.sin(a) * r, 3) || q.pos;
      act(q, p.x, p.z, { anim: (n, t) => (Math.sin(t * 0.3 + n.id) > -0.3 ? 'dance' : 'drink'), hold: i % 2 ? 'beer' : 'can', bark: 'music', barkRate: 0.04, look: { x: L.x, z: L.z } });
    });
    Audio.boombox('lake', Places.lakeSpeaker, true);
    announce('🌊 <b>BEER LAKE PARTY</b> — music, beers, and a jet ski race!', L.x, L.z, 1e9);
    let stage = 'party', lapsDone = new Map(), winner = null;
    return {
      npcs: dancers,
      update(dt, t) {
        if (stage === 'party' && t > 25 && racers.length) {
          stage = 'race';
          for (const d of racers) {
            d.mode = 'cruise';
            d.speed = 15 + rng() * 2;
            d.onLoop = () => {
              lapsDone.set(d, (lapsDone.get(d) || 0) + 1);
              if (!winner && lapsDone.get(d) >= 2) {
                winner = d;
                d.npc.say(bark('win'), 3);
                if (near(L, 90)) UI.feed(`🏁 <b>${d.npc.name}</b> wins the jet ski race!`);
                for (const q of dancers) q.reactAnim && q.char.play('cheer');
              }
              return false;
            };
          }
          if (near(L, 90)) UI.feed('🏁 Jet ski race: two laps around Beer Lake!');
        }
        if (stage === 'race') {
          for (const d of racers) if (d.v.inWater && rng() < dt * 8) FX.splash(d.v.pos.x - Math.sin(d.v.heading) * 1.5, 0.2, d.v.pos.z - Math.cos(d.v.heading) * 1.5, 0.4);
          if (winner && t > 30 && !this.wt) this.wt = t;
          if (this.wt && t - this.wt > 12) {
            stage = 'chill';
            for (const d of racers) d.speed = 6;
          }
        }
        // cannonballs off the dock now and then
        if (t > 10 && rng() < dt * 0.08) {
          const dk = rng.pick(Places.docks);
          const ex = dk.x + Math.sin(dk.dir) * 9, ez = dk.z + Math.cos(dk.dir) * 9;
          FX.splash(ex, 0.2, ez, 1.6);
          Audio.sfx('splash', { x: ex, y: 0, z: ez }, 1, 10);
          if (near(L, 50) && rng() < 0.5) UI.feed('💦 CANNONBALL!');
        }
        return t > 140;
      },
      end() {
        Audio.boombox('lake', null, false);
        for (const d of racers) {
          if (d.dead) continue;
          d.custom = () => d.v.control(0, 1, 0);
          setTimeout(() => !d.dead && d.eject(), 100);
        }
      },
    };
  },
});

// ================================================================== BACKYARD POOL PARTY
registerEvent({
  name: 'poolParty',
  tier: 'small',
  cooldown: 300,
  weight: (c) => (c.t > 60 ? 1.2 + c.night : 0),
  at: () => Places.yard,
  maxDur: 140,
  start() {
    const pools = Places.pools || [];
    if (!pools.length) return null;
    const pool = rng.pick(pools);
    const guests = recruit(pool.x, pool.z, 80, 12, (q) => q.arch !== 'staff' && q.arch !== 'security');
    if (guests.length < 4) {
      guests.forEach(release);
      return null;
    }
    guests.forEach((q, i) => {
      const a = (i / guests.length) * TAU, r = 6 + rng() * 2;
      const p = Nav.free(pool.x + Math.cos(a) * r, pool.z + Math.sin(a) * r, 3) || q.pos;
      act(q, p.x, p.z, { face: pool, anim: (n, t) => (Math.sin(t * 0.4 + n.id) > 0 ? 'dance' : n.id % 2 ? 'drink' : 'laugh'), hold: 'can', bark: 'music', barkRate: 0.05 });
    });
    Audio.boombox('pool' + pools.indexOf(pool), pool, true);
    announce('🏊 Pool party in the Backyard District! Cannonball contest!', pool.x, pool.z, 150);
    let stage = 0, nextJump = 15;
    return {
      npcs: guests,
      update(dt, t) {
        if (t > nextJump) {
          nextJump = t + 6 + rng() * 6;
          const q = rng.pick(guests);
          if (!q || q.jumping) return false;
          q.jumping = true;
          const sx = q.pos.x, sz = q.pos.z;
          let k = 0;
          const prev = q.scripted;
          q.scripted = {
            update(n, ddt) {
              k += ddt / 1.1;
              const e = Math.min(1, k);
              n.pos.x = sx + (pool.x - sx) * e;
              n.pos.z = sz + (pool.z - sz) * e;
              n.seatY = Math.sin(e * Math.PI) * 2.2 - e * 1.0;
              n.yaw = Math.atan2(pool.x - sx, pool.z - sz);
              n.char.play(e < 1 ? 'cheer' : 'tread');
              if (k >= 1 && !this.sp) {
                this.sp = true;
                FX.splash(pool.x, 0.2, pool.z, 1.8);
                Audio.sfx('splash', pool, 1.3, 12);
                for (const g of guests) if (g !== n && g.rnd() < 0.5) g.say(bark(g.rnd() < 0.7 ? 'impressed' : 'cheer'), 2);
              }
              if (k > 4) {
                n.seatY = 0;
                n.pos.x = sx;
                n.pos.z = sz;
                n.jumping = false;
                n.scripted = prev;
              }
            },
          };
        }
        return t > 130;
      },
      end() {
        Audio.boombox('pool' + pools.indexOf(pool), null, false);
        guests.forEach((q) => (q.jumping = false));
      },
    };
  },
});
// player cannonball: jumping into any pool from a height while near people
let wasAir = false;
Bus.on('playerLand', () => {});
setInterval(() => {
  if (!window.HY || window.HY.Game.state !== 'play') return;
  const pools = Places.pools || [];
  const air = !Player.onGround && Player.pos.y > 0.8;
  if (wasAir && Player.swimming) {
    const p = pools.find((q) => Math.hypot(q.x - Player.pos.x, q.z - Player.pos.z) < 6);
    if (p) {
      FX.splash(Player.pos.x, 0.2, Player.pos.z, 2);
      Audio.sfx('splash', Player.pos, 1.4, 10);
      const fans = NPCSys.near(Player.pos.x, Player.pos.z, 15).filter((n) => !n.fixed);
      if (fans.length) {
        fans.slice(0, 5).forEach((n) => n.say(bark('impressed'), 2));
        reward(5, 3, 'Cannonball!');
      }
    }
  }
  wasAir = air;
}, 120);

// ================================================================== GARAGE BURNOUT CONTEST
registerEvent({
  name: 'burnout',
  tier: 'small',
  cooldown: 200,
  weight: 1.2,
  at: () => Places.garage,
  maxDur: 60,
  start() {
    const Gd = Places.garages[Math.floor(rng() * Places.garages.length)];
    const spot = { x: Gd.x, z: Gd.z + 12 };
    let v = Vehicles.find((q) => freeVehicle(q) && ['muscle', 'pickup'].includes(q.type) && Math.hypot(q.pos.x - spot.x, q.pos.z - spot.z) < 40);
    if (!v) {
      if (Vehicles.some((q) => Math.hypot(q.pos.x - spot.x, q.pos.z - spot.z) < 5)) return null;
      v = spawnVehicle('muscle', spot.x, spot.z, Math.PI / 2, Math.floor(rng() * 999));
      v.temp = true;
    }
    const d = npcDriver(v, ['racer', 'mechanic', 'biker'], [[spot.x, spot.z]], 8);
    d.mode = 'cruise';
    const crowd = spectators(spot.x, spot.z, 10, 6, 9, 'vehicle', 'cheer');
    let stage = 'drive', smoke = null;
    if (near(spot, 70)) UI.feed('🔥 Burnout contest at the garages!');
    return {
      npcs: crowd,
      update(dt, t) {
        if (d.dead) return true;
        if (stage === 'drive' && (Math.hypot(v.pos.x - spot.x, v.pos.z - spot.z) < 7.5 || t > 20)) {
          stage = 'burn';
          this.t0 = t;
          smoke = FX.emitter('smoke', v.pos.x, 0.4, v.pos.z, 1.6);
          d.custom = () => {
            v.control(0, 1, Math.sin(t * 2) * 0.2);
            v.rpm = 1.1 + Math.sin(performance.now() * 0.02) * 0.1;
            v.heading += Math.sin(performance.now() * 0.004) * dt * 0.3;
          };
        }
        if (stage === 'burn') {
          const rx = v.pos.x - Math.sin(v.heading) * 1.8, rz = v.pos.z - Math.cos(v.heading) * 1.8;
          smoke.x = rx;
          smoke.z = rz;
          if (rng() < dt * 6) Audio.sfx('skid', v.pos, 0.8, 8);
          if (rng() < dt * 3) FX.dust(rx, 0.3, rz, 1.5, [0.8, 0.8, 0.8]);
          if (t - this.t0 > 12) {
            stage = 'done';
            this.t1 = t;
            FX.removeEmitter(smoke);
            smoke = null;
            d.custom = () => v.control(0, 1, 0);
            Audio.sfx('cheer', v.pos, 1, 20);
          }
        }
        if (stage === 'done' && t - this.t1 > 3) {
          const n = d.npc;
          d.eject();
          n.reactAnim('flex', 4);
          n.say(bark('win'), 3);
          return true;
        }
        return false;
      },
      end() {
        if (smoke) FX.removeEmitter(smoke);
        if (!d.dead) d.eject();
      },
    };
  },
});

// ================================================================== T-REX FEEDING SHOW
registerEvent({
  name: 'rexFeeding',
  tier: 'small',
  cooldown: 240,
  weight: 1.3,
  at: () => Places.dino,
  maxDur: 70,
  start() {
    const F = Places.rexFeed;
    if (!F) return null;
    const keeper = recruit(F.x, F.z, 120, 1, (q) => q.arch === 'staff')[0];
    if (!keeper) return null;
    act(keeper, F.x, F.z + 1, { face: Places.rexPen, anim: 'point', hold: 'meat', bark: 'dino', barkRate: 0.05 });
    const watchers = spectators(F.x, F.z, 12, 3, 7, 'dinoWatch', 'photo', (q) => q.arch === 'tourist' || q.traits.curious > 0.5);
    watchers.forEach((q) => q.char.hold('phone'));
    if (near(F, 90)) UI.feed('🦖 T-Rex feeding time at Dino World!');
    let thrown = 0;
    return {
      npcs: [keeper, ...watchers],
      update(dt, t) {
        if (keeper.arrived() && t > 12 && thrown < 2 && t > 12 + thrown * 18) {
          thrown++;
          keeper.char.play('punch');
          Dinos.feed(keeper.pos);
          setTimeout(() => watchers.forEach((q) => q.rnd() < 0.6 && q.say(bark('dinoWatch'), 2)), 1400);
        }
        return t > 55;
      },
    };
  },
});
