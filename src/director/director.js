// World Director: schedules coherent multi-stage events with intensity budgeting, cooldowns and consequences.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { NPCs, NPCSys } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { Places, zoneAt } from '../world/map.js';
import { Nav } from '../world/nav.js';
import { Vehicles } from '../vehicles/vehicle.js';
import { FX } from '../fx/particles.js';
import { Audio } from '../audio/audio.js';
import { UI } from '../ui/ui.js';
import { Bus } from '../core/bus.js';
import { Player } from '../player/player.js';
import { rng, clamp, dampAngle, weighted } from '../core/util.js';
import { Traffic } from '../vehicles/traffic.js';

const TIER = { small: 1, major: 3, exceptional: 6 };
export const EventTypes = [];
export function registerEvent(def) {
  EventTypes.push({ cooldown: 60, weight: 1, tier: 'small', ...def, lastT: -1e9 });
}

// ---------------------------------------------------------------- helpers for scripted NPC behaviour
export function freeNPC(n) {
  return !n.fixed && !n.scripted && n.knockT <= 0 && !n.inVehicle && !n.fightPlayer && !n.busyEvent;
}
export function recruit(x, z, r, n, filter = () => true) {
  const c = NPCs.filter((q) => freeNPC(q) && filter(q) && Math.hypot(q.pos.x - x, q.pos.z - z) < r);
  c.sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z));
  const out = c.slice(0, n);
  for (const q of out) claim(q);
  return out;
}
export function claim(q) {
  if (q.task) q.setTask(null);
  if (q.group) q.group.leave(q);
  q.busyEvent = true;
  q.scripted = { update() {} };
}
export function release(q) {
  if (!q) return;
  q.busyEvent = false;
  q.scripted = null;
  q.lookAt = null;
  q.running = false;
  q.speedOverride = 0;
  q.seatY = 0;
}
// Walk to a point then run an animation facing a target
export function act(q, x, z, o = {}) {
  q.goto(x, z);
  q.running = !!o.run;
  q.char.hold(o.hold === undefined ? q.char.held.R?.userData.item || null : o.hold);
  q.scripted = {
    t: 0,
    update(n, dt) {
      this.t += dt;
      if (!n.arrived()) return;
      n.running = false;
      if (o.face) n.yaw = dampAngle(n.yaw, Math.atan2(o.face.x - n.pos.x, o.face.z - n.pos.z), 6, dt);
      if (o.faceYaw !== undefined) n.yaw = dampAngle(n.yaw, o.faceYaw, 6, dt);
      n.lookAt = o.look || null;
      const a = typeof o.anim === 'function' ? o.anim(n, this.t) : o.anim || 'idle';
      n.char.play(a);
      if (o.bark && n.rnd() < dt * (o.barkRate || 0.12)) n.say(bark(o.bark), 2.2);
      if (o.update) o.update(n, dt, this.t);
    },
  };
}
// gather spectators in a ring around a point
export function spectators(x, z, count, r0, r1, barkKind, anim = 'cheer', filter) {
  const s = recruit(x, z, 45, count, filter || ((q) => q.traits.curious + q.traits.loud + q.traits.impressionable > 1.1));
  s.forEach((q, i) => {
    const a = Math.atan2(q.pos.z - z, q.pos.x - x) + (rng() - 0.5) * 0.5;
    const d = r0 + rng() * (r1 - r0);
    const p = Nav.free(x + Math.cos(a) * d, z + Math.sin(a) * d, 3) || { x: q.pos.x, z: q.pos.z };
    act(q, p.x, p.z, { face: { x, z }, look: { x, z }, anim: (n, t) => (Math.sin(t * 0.7 + n.id) > 0.2 ? anim : n.rnd() < 0.5 ? 'clap' : 'idle'), bark: barkKind, run: Math.hypot(q.pos.x - p.x, q.pos.z - p.z) > 15 });
  });
  return s;
}
export function announce(text, x, z, maxD = 70) {
  const d = Math.hypot(Player.pos.x - x, Player.pos.z - z);
  if (d < maxD) UI.feed(text);
}

// ---------------------------------------------------------------- Director
export const Director = {
  running: [],
  t: 0,
  nextT: 4,
  wave: 0,
  log: [],
  init() {
    Bus.on('noise', (ev) => this.noise(ev));
    Bus.on('vehicleHit', (e) => {
      if (e.imp > 8) {
        Audio.sfx('crash', e, clamp(e.imp / 20, 0.4, 1.2), 5);
        FX.spark(e.x, e.y, e.z, 14, 1);
        this.noise({ type: 'crash', x: e.x, z: e.z, r: 25 });
      } else Audio.sfx('metal', e, 0.5, 4);
      if (e.v.driver === Player) Player.shake = Math.min(1, e.imp / 15);
    });
    Bus.on('landing', (e) => {
      Audio.sfx('land', e.v.pos, clamp(e.impact / 10, 0.3, 1.5), 5);
      FX.dust(e.x, 0.2, e.z, 2);
      if (e.v.driver === Player) {
        Player.shake = Math.min(1, e.impact / 12);
        if (e.air > 1.0) Bus.emit('stunt', { air: e.air, v: e.v, x: e.x, z: e.z });
      }
    });
    Bus.on('stunt', (e) => {
      this.noise({ type: 'stunt', x: e.x, z: e.z, r: 45 });
    });
    Bus.on('speech', (e) => {
      const d = Math.hypot(e.npc.pos.x - G.camera.position.x, e.npc.pos.z - G.camera.position.z);
      if (d < 20) Audio.voice(e.npc.pos, e.text, e.npc.look.female ? 1.9 : 1 / (0.7 + e.npc.look.bulk * 0.3));
    });
    Bus.on('footstep', (e) => Audio.sfx('step', null, e.run ? 0.5 : 0.3));
    Bus.on('playerLand', (e) => Audio.sfx('step', null, 0.8));
    Bus.on('launchFirework', (e) => this.launchRocket(e.x, e.z));
  },
  noise(ev) {
    NPCSys.broadcast({ ...ev, type: ev.type === 'crash' || ev.type === 'smash' ? 'explosion' : ev.type });
    for (const r of this.running) if (r.onNoise) r.onNoise(ev);
  },
  intensity() {
    let s = 0;
    for (const r of this.running) s += TIER[r.def.tier];
    return s;
  },
  update(dt, t) {
    this.t += dt;
    this.wave += dt;
    // running events
    for (let i = this.running.length - 1; i >= 0; i--) {
      const r = this.running[i];
      r.t += dt;
      let done = false;
      try {
        done = r.update(dt, r.t) || r.t > (r.def.maxDur || 240);
      } catch (e) {
        console.error('[HY] event error', r.def.name, e);
        done = true;
      }
      if (done) {
        try {
          r.end && r.end();
        } catch (e) {}
        for (const q of r.npcs || []) release(q);
        this.running.splice(i, 1);
      }
    }
    // schedule new events
    this.nextT -= dt;
    if (this.nextT > 0) return;
    // target intensity breathes between calm and busy over ~3 minutes
    const target = 3 + Math.sin(this.wave / 30) * 2 + (G.night > 0.5 ? 1.5 : 0);
    const cur = this.intensity();
    this.nextT = 3 + rng() * 6;
    if (cur >= target) return;
    const ctx = { t: this.t, night: G.night, player: Player, cur };
    const cands = [];
    for (const d of EventTypes) {
      if (this.t - d.lastT < d.cooldown) continue;
      if (d.unique !== false && this.running.some((r) => r.def === d)) continue;
      if (d.tier === 'major' && this.running.some((r) => r.def.tier === 'major')) continue;
      if (d.tier === 'exceptional' && (this.running.some((r) => r.def.tier !== 'small') || this.t < 240)) continue;
      if (cur + TIER[d.tier] > target + 2) continue;
      if (d.can && !d.can(ctx)) continue;
      let w = typeof d.weight === 'function' ? d.weight(ctx) : d.weight;
      // prefer events near the player so there is always something to see
      if (d.at) {
        const p = d.at();
        const dist = Math.hypot(p.x - Player.pos.x, p.z - Player.pos.z);
        w *= dist < 60 ? 2.5 : dist < 120 ? 1.2 : 0.6;
      }
      if (w > 0) cands.push([d, w]);
    }
    if (!cands.length) return;
    const d = weighted(cands);
    this.startEvent(d, ctx);
  },
  startEvent(d, ctx = {}) {
    const inst = d.start(ctx);
    if (!inst) return null;
    inst.def = d;
    inst.t = 0;
    d.lastT = this.t;
    this.running.push(inst);
    this.log.push(d.name);
    return inst;
  },
  trigger(name) {
    const d = EventTypes.find((e) => e.name === name);
    if (d) return this.startEvent(d, { t: this.t, night: G.night, player: Player });
  },
  launchRocket(x, z, color) {
    const rk = { x, y: 0.5, z, vy: 22 + rng() * 6, vx: (rng() - 0.5) * 3, vz: (rng() - 0.5) * 3, t: 0 };
    Audio.sfx('whistle', { x, y: 5, z }, 0.8, 8);
    const col = color || rng.pick([[1, 0.3, 0.3], [0.3, 0.6, 1], [1, 0.85, 0.2], [0.4, 1, 0.4], [1, 0.3, 0.9], [1, 1, 1]]);
    const upd = () => {
      rk.t += 0.016;
      rk.x += rk.vx * 0.016;
      rk.z += rk.vz * 0.016;
      rk.y += rk.vy * 0.016;
      rk.vy -= 9 * 0.016;
      FX.trail(rk.x, rk.y, rk.z);
      if (rk.vy < 4 || rk.t > 3) {
        FX.firework(rk.x, rk.y, rk.z, col, 1);
        Audio.sfx('firework', { x: rk.x, y: rk.y, z: rk.z }, 1.2, 25);
        this.noise({ type: 'spectacle', x: rk.x, z: rk.z, r: 60 });
        return;
      }
      setTimeout(upd, 16);
    };
    upd();
  },
};

// ================================================================ PLAZA EVENTS
const PLAZA = { x: 0, z: 0 };
const inPlaza = (q) => Math.hypot(q.pos.x, q.pos.z) < 45;

// 1. Argument that can escalate into a fight, attracts spectators, security breaks it up
registerEvent({
  name: 'argument',
  tier: 'small',
  cooldown: 50,
  weight: 3,
  at: () => PLAZA,
  start() {
    const a = recruit(0, 0, 40, 1, (q) => q.traits.aggressive + q.traits.drunk > 0.9 && inPlaza(q));
    if (!a.length) return null;
    const b = recruit(a[0].pos.x, a[0].pos.z, 15, 1, (q) => q !== a[0] && q.traits.confident > 0.3);
    if (!b.length) {
      release(a[0]);
      return null;
    }
    const A = a[0], B = b[0];
    const npcs = [A, B];
    const mid = { x: (A.pos.x + B.pos.x) / 2, z: (A.pos.z + B.pos.z) / 2 };
    const p = Nav.free(mid.x, mid.z, 5) || mid;
    act(A, p.x - 0.8, p.z, { face: B.pos, look: B.pos, anim: 'argue', bark: 'argue', barkRate: 0.35 });
    act(B, p.x + 0.8, p.z, { face: A.pos, look: A.pos, anim: (n, t) => (Math.sin(t * 1.3) > 0 ? 'argue' : 'point'), bark: 'argue', barkRate: 0.3 });
    const escalate = rng() < 0.55 || A.traits.aggressive > 0.75;
    let stage = 'argue', spect = [], secu = null, winner = null;
    announce(`<b>${A.name}</b> and <b>${B.name}</b> are getting into it...`, p.x, p.z, 50);
    return {
      npcs,
      update(dt, t) {
        if (stage === 'argue' && t > 9) {
          if (escalate) {
            stage = 'fight';
            spect = spectators(p.x, p.z, 7, 3, 5.5, 'fightWatch', 'cheer');
            this.npcs.push(...spect);
            A.say(bark('fightStart'));
            announce('<b>FIGHT!</b> Bar brawl in the plaza!', p.x, p.z, 80);
            for (const [X, Y] of [[A, B], [B, A]]) {
              let cd = 0.6 + rng();
              act(X, X.pos.x, X.pos.z, {
                face: Y.pos,
                look: Y.pos,
                anim: () => (X.char.anim === 'punch' && X.char.actT < 0.35 ? 'punch' : 'fight'),
                update(n, dt) {
                  cd -= dt;
                  // close distance
                  const d = Math.hypot(Y.pos.x - n.pos.x, Y.pos.z - n.pos.z);
                  if (d > 1.3) {
                    n.pos.x += ((Y.pos.x - n.pos.x) / d) * dt * 1.2;
                    n.pos.z += ((Y.pos.z - n.pos.z) / d) * dt * 1.2;
                    n.char.phase += dt * 5;
                  }
                  if (cd <= 0) {
                    cd = 0.8 + rng() * 1.2;
                    n.char.play('punch', 0.05);
                    n.char.actT = 0;
                    if (rng() < 0.6) {
                      setTimeout(() => {
                        Y.char.play('hit', 0.05);
                        Y.char.actT = 0;
                        Y.hp -= 12 + n.look.bulk * 6;
                        Audio.sfx('punch', Y.pos, 0.9, 3);
                        if (rng() < 0.3) Y.say(bark('hit'), 1.5);
                      }, 180);
                    }
                  }
                },
              });
            }
          } else {
            stage = 'makeup';
            act(A, A.pos.x, A.pos.z, { face: B.pos, anim: 'laugh' });
            act(B, B.pos.x, B.pos.z, { face: A.pos, anim: 'laugh' });
            A.say('Ahh, whatever. Beer\'s on me.');
            setTimeout(() => B.say('HELL YEAH!'), 1800);
            this.endT = t + 6;
          }
        }
        if (stage === 'fight') {
          for (const X of [A, B])
            if (X.hp <= 0 && !winner) {
              winner = X === A ? B : A;
              X.hp = 100;
              X.knockT = 7;
              X.scripted = null;
              X.busyEvent = false;
              winner.say(bark('win'), 3);
              act(winner, winner.pos.x, winner.pos.z, { anim: 'flex' });
              for (const s of spect) s.say(bark('cheer'), 2);
              Audio.sfx('cheer', winner.pos, 1, 6);
              this.endT = t + 7;
              stage = 'after';
            }
          // security comes to break it up
          if (!secu && t > 18) {
            secu = NPCs.find((q) => q.role === 'security');
            if (secu) {
              secu.say('BREAK IT UP!', 3);
              const sp = secu.pos.clone();
              secu.scripted = {
                update(n, dt) {
                  n.goto(p.x, p.z + 1.2);
                  n.running = true;
                  n.scripted = { update(nn) { if (nn.arrived()) { nn.char.play('point'); nn.running = false; } } };
                },
              };
              this.secHome = sp;
            }
          }
          if (secu && Math.hypot(secu.pos.x - p.x, secu.pos.z - p.z) < 3 && stage === 'fight') {
            stage = 'after';
            A.say('He started it!');
            B.say(bark('lose'));
            act(A, A.pos.x - 2, A.pos.z, { anim: 'shrug' });
            act(B, B.pos.x + 2, B.pos.z, { anim: 'argue' });
            this.endT = t + 6;
          }
        }
        if (this.endT && t > this.endT) {
          if (secu && this.secHome) {
            secu.scripted = null;
            secu.goto(this.secHome.x, this.secHome.z);
            secu.task = { type: 'post', anim: 'idle', started: true, t: 0, dur: 1e9 };
          }
          return true;
        }
        if (Player.pos && t > 80) return true;
      },
      onNoise(ev) {},
    };
  },
});

// 2. NPC vs NPC arm wrestling match at the arm-wrestling table
registerEvent({
  name: 'armwrestle',
  tier: 'small',
  cooldown: 70,
  weight: 2.5,
  at: () => Places.armWrestle,
  can: () => !Places.armWrestle.busy,
  start() {
    const P = Places.armWrestle;
    const c = recruit(P.x, P.z, 50, 2, (q) => q.traits.competitive > 0.45 || q.arch === 'wrestler' || q.arch === 'biker');
    if (c.length < 2) {
      c.forEach(release);
      return null;
    }
    P.busy = true;
    const [A, B] = c;
    const ax = Math.cos(-P.ry), az = Math.sin(-P.ry); // table local x axis in world
    const pa = { x: P.x + ax * 0.75, z: P.z + az * 0.75 }, pb = { x: P.x - ax * 0.75, z: P.z - az * 0.75 };
    let bal = 0, stage = 0;
    const strA = A.look.muscle + A.look.bulk * 0.5 + rng() * 0.6, strB = B.look.muscle + B.look.bulk * 0.5 + rng() * 0.6;
    act(A, pa.x, pa.z, { face: P, look: B.pos, anim: 'armwrestle', hold: null });
    act(B, pb.x, pb.z, { face: P, look: A.pos, anim: 'armwrestle', hold: null });
    A.say(bark('challenge'));
    const sp = spectators(P.x, P.z, 6, 2.2, 3.8, 'cheer', 'cheer');
    announce(`Arm-wrestling match: <b>${A.name}</b> vs <b>${B.name}</b>!`, P.x, P.z, 50);
    return {
      npcs: [A, B, ...sp],
      update(dt, t) {
        if (stage === 0 && A.arrived() && B.arrived() && t > 3) stage = 1;
        if (stage === 1) {
          bal += (strA - strB) * dt * 0.08 + (rng() - 0.5) * dt * 0.9;
          A.char.strain = bal * 0.6;
          B.char.strain = -bal * 0.6;
          if (Math.abs(bal) > 1) {
            stage = 2;
            const W = bal > 0 ? A : B, L = bal > 0 ? B : A;
            W.say(bark('win'), 3);
            L.say(bark('lose'), 3);
            act(W, W.pos.x, W.pos.z, { anim: 'cheer' });
            act(L, L.pos.x, L.pos.z, { anim: 'shrug' });
            Audio.sfx('cheer', P, 1, 5);
            Audio.sfx('thud', P, 0.7, 3);
            this.endT = t + 5;
          }
        }
        if (this.endT && t > this.endT) return true;
        return t > 60;
      },
      end() {
        P.busy = false;
        A.char.strain = 0;
        B.char.strain = 0;
      },
    };
  },
});

// 3. A biker's motorcycle refuses to start — the crowd heckles, then cheers when it roars
registerEvent({
  name: 'bikeWontStart',
  tier: 'small',
  cooldown: 90,
  weight: 1.6,
  at: () => ({ x: -20, z: 26 }),
  start() {
    const bikes = Vehicles.filter((v) => v.type === 'moto' && !v.driver && Math.hypot(v.pos.x, v.pos.z - 26) < 20);
    if (!bikes.length) return null;
    const bike = rng.pick(bikes);
    const c = recruit(bike.pos.x, bike.pos.z, 45, 1, (q) => q.arch === 'biker');
    if (!c.length) return null;
    const B = c[0];
    const side = { x: bike.pos.x + Math.cos(bike.heading) * 0.9, z: bike.pos.z - Math.sin(bike.heading) * 0.9 };
    act(B, side.x, side.z, { face: bike.pos, anim: 'crouchWork', hold: 'wrench' });
    let stage = 0, kicks = 0;
    const watchers = spectators(bike.pos.x, bike.pos.z, 3, 2.5, 4, null, 'laugh', (q) => q.arch === 'biker' || q.traits.loud > 0.6);
    return {
      npcs: [B, ...watchers],
      update(dt, t) {
        if (stage === 0 && B.arrived() && t > 3) stage = 1;
        if (stage === 1 && t > 4 + kicks * 3.5) {
          kicks++;
          Audio.sfx('engineStart', bike.pos, 0.9, 4);
          FX.smoke(bike.pos.x, 0.5, bike.pos.z - Math.cos(bike.heading), 0.5, 0.6);
          if (kicks < 4) {
            B.say(bark('bikeFail'), 2.5);
            if (watchers[kicks - 1]) watchers[kicks - 1].say(rng.pick(['Buy a Japanese bike!', 'Kick it harder!', 'Have you tried praying?', 'HAHAHA']), 2);
          } else {
            stage = 2;
            B.say(bark('bikeOk'), 3);
            bike.rpm = 1;
            for (const w of watchers) w.say(bark('cheer'), 2);
            act(B, B.pos.x, B.pos.z, { anim: 'cheer' });
            this.endT = t + 5;
            this.revT = 0;
          }
        }
        if (stage === 2) {
          bike.rpm = 0.6 + Math.abs(Math.sin(t * 3)) * 0.5;
          FX.smoke(bike.pos.x - Math.sin(bike.heading) * 1.1, 0.5, bike.pos.z - Math.cos(bike.heading) * 1.1, 0.3, 0.7);
        }
        if (this.endT && t > this.endT) {
          bike.rpm = 0;
          return true;
        }
      },
    };
  },
});

// 4. Group toast
registerEvent({
  name: 'toast',
  tier: 'small',
  cooldown: 40,
  weight: 2,
  at: () => PLAZA,
  start() {
    const c = recruit(rng.range(-20, 20), rng.range(-15, 15), 25, 5, (q) => q.traits.drunk + q.traits.friendly > 0.8);
    if (c.length < 3) {
      c.forEach(release);
      return null;
    }
    const cx = c.reduce((s, q) => s + q.pos.x, 0) / c.length, cz = c.reduce((s, q) => s + q.pos.z, 0) / c.length;
    const p = Nav.free(cx, cz, 5) || { x: cx, z: cz };
    c.forEach((q, i) => {
      const a = (i / c.length) * Math.PI * 2;
      act(q, p.x + Math.cos(a) * 1.3, p.z + Math.sin(a) * 1.3, { face: p, hold: rng.pick(['beer', 'mug', 'can']), anim: 'drink' });
    });
    let stage = 0;
    return {
      npcs: c,
      update(dt, t) {
        if (stage === 0 && t > 7) {
          stage = 1;
          c[0].say('To the HELL YEAH!', 2.5);
          for (const q of c) {
            q.scripted.update = (n) => n.char.play('cheer');
          }
          setTimeout(() => c.forEach((q) => q.say('HELL YEAH!', 2)), 1200);
          Audio.sfx('cheer', p, 0.8, 4);
        }
        return t > 14;
      },
    };
  },
});

// 5. BBQ flare-up
registerEvent({
  name: 'grillFlare',
  tier: 'small',
  cooldown: 120,
  weight: 1,
  at: () => ({ x: -22, z: 15 }),
  start() {
    const p = rng() < 0.5 ? { x: -22, z: 15 } : { x: -14, z: 17 };
    const c = recruit(p.x, p.z, 30, 1);
    if (!c.length) return null;
    const C = c[0];
    act(C, p.x, p.z + 0.8, { face: p, anim: 'grill', hold: 'spatula' });
    let boom = false;
    return {
      npcs: [C],
      update(dt, t) {
        if (!boom && t > 6 && C.arrived()) {
          boom = true;
          for (let i = 0; i < 30; i++) FX.fire(p.x, 1.0, p.z, 1.6);
          FX.smoke(p.x, 1.5, p.z, 1.5, 0.6);
          Audio.sfx('explosion', { x: p.x, y: 1, z: p.z }, 0.4, 3);
          C.say(rng.pick(['MY EYEBROWS!', 'That\'s how you sear it!', 'More lighter fluid!']), 3);
          act(C, C.pos.x - 1.5, C.pos.z + 1, { anim: 'cower' });
          Director.noise({ type: 'explosion', x: p.x, z: p.z, r: 15 });
        }
        return t > 13;
      },
    };
  },
});

// 6. Dance-off by the bonfire (night-biased)
registerEvent({
  name: 'danceOff',
  tier: 'small',
  cooldown: 80,
  weight: (c) => 1 + c.night * 2,
  at: () => Places.bonfire,
  start() {
    const B = Places.bonfire;
    const c = recruit(B.x, B.z, 40, 2, (q) => q.traits.reckless + q.traits.loud > 0.9);
    if (c.length < 2) {
      c.forEach(release);
      return null;
    }
    const sp = spectators(B.x, B.z + 0.0, 8, 4, 6.5, 'cheer', 'clap');
    c.forEach((q, i) => {
      q.char.danceStyle = i;
      act(q, B.x + (i ? 1.5 : -1.5), B.z + 5.2, { face: { x: B.x, z: B.z + 8 }, anim: 'dance' });
    });
    c[0].say('DANCE-OFF! You and me!', 3);
    announce('Dance-off by the bonfire!', B.x, B.z, 60);
    return {
      npcs: [...c, ...sp],
      update(dt, t) {
        if (t > 22 && !this.done) {
          this.done = true;
          const w = rng.pick(c);
          w.say(bark('win'), 3);
          Audio.sfx('cheer', B, 1, 6);
        }
        return t > 27;
      },
    };
  },
});

// 7. MAJOR: live concert on the stage
registerEvent({
  name: 'concert',
  tier: 'major',
  cooldown: 300,
  weight: (c) => (c.t < 30 ? 0 : 1.5 + c.night * 3),
  at: () => Places.stage,
  maxDur: 260,
  start() {
    const S = Places.stage;
    const band = recruit(S.x - 10, S.z, 80, 4, (q) => q.arch === 'rocker' || q.arch === 'biker' || q.arch === 'party');
    if (band.length < 3) {
      band.forEach(release);
      return null;
    }
    // walk up the steps then take positions
    band.forEach((q, i) => {
      const pos = Places.stagePos[i] || Places.stagePos[0];
      q.goto(S.x - 6, S.z + 8.2);
      q.scripted = {
        st: 0,
        update(n, dt) {
          if (this.st === 0 && n.arrived()) {
            this.st = 1;
            n.goto(pos.x, pos.z);
          } else if (this.st === 1 && n.arrived()) {
            this.st = 2;
            n.yaw = -Math.PI / 2;
            n.char.hold(pos.hold || null);
            if (pos.seat) n.seatY = -0.4;
          } else if (this.st === 2) {
            n.yaw = dampAngle(n.yaw, -Math.PI / 2, 5, dt);
            n.char.play(Director.concertOn ? pos.anim : 'idle');
          }
        },
      };
    });
    let crowd = [], stage = 'setup';
    announce('🎸 <b>LIVE MUSIC</b> on the HELL YEAH stage!', S.x, S.z, 200);
    return {
      npcs: band,
      update(dt, t) {
        if (stage === 'setup' && t > 12) {
          stage = 'play';
          Director.concertOn = true;
          Audio.concert(true);
          for (const l of Places.stageLights) l.on = true;
          band[0].say('ARE YOU READY TO ROCK?!', 3);
          const C = Places.crowd;
          crowd = recruit(C.x, C.z, 70, 22, (q) => q.arch !== 'staff' && q.arch !== 'security');
          crowd.forEach((q) => {
            const p = Nav.randomFreeNear(C.x, C.z, C.r) || { x: C.x, z: C.z };
            q.char.danceStyle = q.arch === 'rocker' || q.arch === 'biker' ? 1 : Math.floor(rng() * 3);
            act(q, p.x, p.z, { faceYaw: Math.PI / 2, look: { x: S.x, z: S.z }, anim: (n, tt) => (Math.sin(tt * 0.4 + n.id) > -0.3 ? 'dance' : 'cheer'), bark: 'music', barkRate: 0.05, hold: rng() < 0.6 ? 'beer' : null });
          });
          this.npcs.push(...crowd);
          FX.explosion(S.x - 4, 2.5, S.z - 6, 0.4);
          FX.explosion(S.x - 4, 2.5, S.z + 6, 0.4);
        }
        if (stage === 'play') {
          // flashing stage lights
          Places.stageLights.forEach((l, i) => (l.intensity = 2 + Math.max(0, Math.sin(t * 4 + i * 2)) * 4));
          if (rng() < dt * 0.4) {
            const z = rng.pick([-6, 6]);
            for (let i = 0; i < 10; i++) FX.fire(S.x - 4, 1.4 + i * 0.2, S.z + z, 1.2);
          }
          if (t > 190) {
            stage = 'finale';
            for (let i = 0; i < 6; i++) setTimeout(() => Director.launchRocket(S.x + 2 + rng() * 2, S.z + (rng() - 0.5) * 10), i * 500);
            band[0].say('GOODNIGHT HELL YEAH!!!', 4);
            Audio.sfx('cheer', Places.crowd, 1.5, 15);
          }
        }
        if (stage === 'finale' && t > 200) {
          Audio.concert(false);
          Director.concertOn = false;
          for (const l of Places.stageLights) l.on = false;
          crowd.forEach((q) => act(q, q.pos.x, q.pos.z, { anim: 'clap' }));
          stage = 'out';
          this.endT = t + 6;
        }
        if (this.endT && t > this.endT) return true;
      },
      end() {
        Audio.concert(false);
        Director.concertOn = false;
        for (const l of Places.stageLights) l.on = false;
      },
    };
  },
});

// 8. MAJOR (night): fireworks show over the plaza
registerEvent({
  name: 'fireworks',
  tier: 'major',
  cooldown: 360,
  weight: (c) => (c.night > 0.6 ? 2.5 : 0),
  at: () => PLAZA,
  maxDur: 60,
  start() {
    const watchers = recruit(0, 0, 60, 18, () => true);
    watchers.forEach((q) => act(q, q.pos.x, q.pos.z, { anim: (n, t) => (Math.sin(t + n.id) > 0 ? 'cheer' : 'point'), look: { x: 0, z: 60 }, bark: 'impressed', barkRate: 0.05 }));
    announce('🎆 <b>FIREWORKS!</b> Look up!', 0, 0, 300);
    return {
      npcs: watchers,
      update(dt, t) {
        if (t < 40 && rng() < dt * (t > 32 ? 6 : 1.6)) Director.launchRocket(rng.range(-25, 25), rng.range(40, 48));
        return t > 46;
      },
    };
  },
});

// 9. Spontaneous street race: two NPC drivers race a lap of the ring road
registerEvent({
  name: 'streetRace',
  tier: 'small',
  cooldown: 150,
  weight: 1.4,
  at: () => ({ x: 0, z: 56 }),
  start() {
    return Traffic.startRace ? Traffic.startRace() : null;
  },
});

// 10. Vehicle arrival that turns heads
registerEvent({
  name: 'arrival',
  tier: 'small',
  cooldown: 45,
  weight: 1.5,
  at: () => PLAZA,
  start() {
    return Traffic.arrival ? Traffic.arrival() : null;
  },
});
