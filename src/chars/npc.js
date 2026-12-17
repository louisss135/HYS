// NPC agents: personality, needs, activity selection, navigation, groups, reactions and simulation LOD.
import * as THREE from 'three';
import { Character, makeLook } from './character.js';
import { makeName, bark } from './dialogue.js';
import { G } from '../render/renderer.js';
import { Nav } from '../world/nav.js';
import { Col } from '../world/collide.js';
import { Spots } from '../world/props.js';
import { zoneAt } from '../world/map.js';
import { rng, clamp, lerp, angDiff, damp, dampAngle, weighted, makeRng } from '../core/util.js';
import { Bus } from '../core/bus.js';
import { inWater } from '../world/ground.js';

export const NPCs = [];
export const Groups = [];
const HASH = new Map();
const HC = 4;
function hkey(x, z) {
  return ((Math.floor(x / HC) + 500) << 12) | (Math.floor(z / HC) + 500);
}

let nextId = 1;
// Personality traits 0..1
const TRAITS = ['aggressive', 'friendly', 'competitive', 'drunk', 'shy', 'loud', 'reckless', 'curious', 'lazy', 'confident', 'impressionable'];
const ARCH_TRAITS = {
  biker: { aggressive: 0.6, loud: 0.7, confident: 0.8, drunk: 0.5, competitive: 0.6 },
  regular: { drunk: 0.8, friendly: 0.7, lazy: 0.6, loud: 0.6 },
  mechanic: { lazy: 0.3, curious: 0.6, friendly: 0.5 },
  wrestler: { aggressive: 0.7, competitive: 0.9, loud: 0.9, confident: 0.9 },
  rocker: { loud: 0.8, reckless: 0.6, drunk: 0.6 },
  party: { friendly: 0.8, drunk: 0.7, reckless: 0.7, loud: 0.8, impressionable: 0.8 },
  tourist: { curious: 0.9, shy: 0.6, impressionable: 0.9, friendly: 0.6 },
  staff: { friendly: 0.7, lazy: 0.3 },
  stunt: { reckless: 0.9, confident: 0.9, competitive: 0.7 },
  bodybuilder: { confident: 0.9, competitive: 0.8, loud: 0.6 },
  security: { aggressive: 0.5, confident: 0.8, shy: 0.1 },
  cowboy: { friendly: 0.6, confident: 0.7, drunk: 0.5, competitive: 0.6 },
  racer: { competitive: 0.8, confident: 0.7, curious: 0.5 },
};

// Activity preferences per archetype: weights for spot types & zones
const PREFS = {
  biker: { zones: { plaza: 3, porch: 3, bonfire: 3, bar: 3, arm: 2, garage: 2 }, kinds: ['bikes', 'group', 'spot', 'spot', 'wander'] },
  regular: { zones: { bar: 5, porch: 3, bonfire: 2, picnic: 2 }, kinds: ['spot', 'spot', 'group', 'food'] },
  mechanic: { zones: { garage: 6, plaza: 1 }, kinds: ['spot', 'spot', 'group'] },
  wrestler: { zones: { arm: 4, gym: 4, bar: 2, plaza: 2 }, kinds: ['spot', 'group', 'wander'] },
  rocker: { zones: { bonfire: 3, bar: 3, plaza: 2 }, kinds: ['group', 'spot', 'wander'] },
  party: { zones: { bonfire: 4, plaza: 3, beach: 4, picnic: 2, bar: 2 }, kinds: ['group', 'dance', 'spot', 'food'] },
  tourist: { zones: { dino: 5, plaza: 2, picnic: 2, beach: 2 }, kinds: ['wander', 'spot', 'photo', 'food'] },
  staff: { zones: { dino: 6 }, kinds: ['spot', 'wander'] },
  stunt: { zones: { arena: 6, garage: 2 }, kinds: ['group', 'spot', 'wander'] },
  bodybuilder: { zones: { gym: 6, beach: 3, arm: 2 }, kinds: ['spot', 'spot', 'group'] },
  security: { zones: { plaza: 3, bar: 2, porch: 2 }, kinds: ['patrol', 'patrol', 'spot'] },
  cowboy: { zones: { bar: 3, porch: 3, bonfire: 3, picnic: 2 }, kinds: ['spot', 'group', 'food'] },
  racer: { zones: { garage: 3, arena: 3, plaza: 2 }, kinds: ['group', 'spot', 'wander'] },
};

export class NPC {
  constructor(arch, x, z, opts = {}) {
    this.id = nextId++;
    this.arch = arch;
    const seed = opts.seed ?? Math.floor(rng() * 1e9);
    const look = makeLook(arch, seed);
    this.look = look;
    this.char = new Character(look);
    this.name = opts.name || makeName(look.female, arch);
    this.rnd = makeRng(seed + 7);
    this.traits = {};
    const base = ARCH_TRAITS[arch] || {};
    for (const t of TRAITS) this.traits[t] = clamp((base[t] ?? 0.4) + (this.rnd() - 0.5) * 0.5, 0, 1);
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = this.rnd() * Math.PI * 2;
    this.vel = new THREE.Vector2();
    this.speed = 0;
    this.home = opts.home || null; // home zone name
    this.homeArea = opts.area || { x, z, r: 30 };
    this.task = null;
    this.path = null;
    this.pathI = 0;
    this.thinkT = this.rnd() * 2;
    this.needs = { thirst: this.rnd(), hunger: this.rnd() * 0.5, social: this.rnd(), fun: this.rnd() };
    this.mood = 0.3;
    this.anger = 0;
    this.barkT = 3 + this.rnd() * 10;
    this.speech = null; // {text, t}
    this.lod = 0;
    this.group = null;
    this.scripted = null; // director control {update(npc,dt)}
    this.hp = 100;
    this.knockT = 0;
    this.fixed = !!opts.fixed; // stays at post (bartender etc)
    this.role = opts.role || null;
    this.lookAt = null;
    this.radius = 0.32 * look.bulk;
    this.visible = true;
    G.scene.add(this.char.group);
    NPCs.push(this);
    this.sync();
  }
  say(text, dur = 3) {
    if (!text) return;
    this.speech = { text, t: dur };
    Bus.emit('speech', { npc: this, text });
  }
  // ---------------- tasks
  setTask(t) {
    if (this.task && this.task.spot) this.task.spot.owner = null;
    if (this.task && this.task.onEnd) this.task.onEnd(this);
    this.task = t;
    this.path = null;
    this.pathI = 0;
    this.char.hold(t && t.hold ? t.hold : this.defaultHold(), 'R');
    if (t && t.spot) t.spot.owner = this;
    if (t && t.dest) this.goto(t.dest.x, t.dest.z);
  }
  defaultHold() {
    if (this.traits.drunk > 0.55 && this.rnd() < 0.7) return this.rnd() < 0.5 ? 'beer' : 'can';
    if (this.arch === 'biker' && this.rnd() < 0.3) return 'cigar';
    return null;
  }
  goto(x, z) {
    this.target = { x, z };
    const p = Nav.path(this.pos.x, this.pos.z, x, z);
    this.path = p || [{ x, z }];
    this.pathI = 0;
  }
  arrived() {
    return !this.path || this.pathI >= this.path.length;
  }
  think() {
    if (this.fixed || this.scripted) return;
    // pick a new activity
    const P = PREFS[this.arch] || PREFS.regular;
    const kinds = P.kinds;
    let kind = this.rnd.pick(kinds);
    if (this.needs.thirst > 0.8 && this.rnd() < 0.5) kind = 'drinkspot';
    if (this.needs.hunger > 0.85 && this.rnd() < 0.5) kind = 'food';
    if (this.needs.social > 0.7 && this.rnd() < 0.5) kind = 'group';
    const ok = this.tryKind(kind) || this.tryKind('spot') || this.tryKind('group') || this.tryKind('wander');
    return ok;
  }
  tryKind(kind) {
    const P = PREFS[this.arch] || PREFS.regular;
    const ha = this.homeArea;
    if (kind === 'spot' || kind === 'drinkspot' || kind === 'dance') {
      const cands = [];
      for (const s of Spots) {
        if (s.owner || s.disabled) continue;
        const d = Math.hypot(s.x - ha.x, s.z - ha.z);
        if (d > ha.r * 1.6) continue;
        if (s.staff && this.role !== 'staff') continue;
        if (s.spect) continue;
        let w = (P.zones[s.zone] || 0.3) / (1 + d * 0.03);
        if (kind === 'drinkspot' && !(s.anim === 'sitDrink' || s.zone === 'bar')) w *= 0.1;
        if (s.type === 'work' && this.traits.lazy > 0.6) w *= 0.3;
        if (s.type === 'queue') w *= 0.2;
        cands.push([s, w]);
      }
      if (!cands.length) return false;
      const s = weighted(cands, this.rnd);
      this.setTask({ type: 'spot', spot: s, dest: { x: s.x, z: s.z }, dur: 20 + this.rnd() * 50, anim: s.anim, hold: s.hold || (s.anim === 'sitDrink' || s.anim === 'drink' ? this.rnd.pick(['beer', 'can', 'mug']) : s.anim === 'smoke' ? 'cig' : null) });
      return true;
    }
    if (kind === 'group') {
      // join an existing nearby group or start one
      let best = null, bd = 1e9;
      for (const g of Groups) {
        if (g.members.length >= g.max) continue;
        const d = Math.hypot(g.x - this.pos.x, g.z - this.pos.z);
        if (d < 40 && d < bd && Math.hypot(g.x - ha.x, g.z - ha.z) < ha.r * 1.5) {
          bd = d;
          best = g;
        }
      }
      if (!best || this.rnd() < 0.25) {
        const p = Nav.randomFreeNear(ha.x, ha.z, ha.r * 0.8, this.rnd);
        if (!p) return false;
        best = new SocialGroup(p.x, p.z, this.rnd.pick(['chat', 'chat', 'drink', 'drink', 'smoke', 'laugh']));
      }
      best.join(this);
      return true;
    }
    if (kind === 'food') {
      const s = Spots.filter((q) => q.type === 'queue' && !q.owner && Math.hypot(q.x - ha.x, q.z - ha.z) < ha.r * 1.6);
      if (!s.length) return false;
      const q = this.rnd.pick(s);
      this.setTask({ type: 'spot', spot: q, dest: { x: q.x, z: q.z }, dur: 8 + this.rnd() * 8, anim: 'idle', after: () => (this.needs.hunger = 0), afterHold: this.rnd.pick(['burger', 'hotdog', 'meat']) });
      return true;
    }
    if (kind === 'wander' || kind === 'photo' || kind === 'patrol' || kind === 'bikes') {
      const p = Nav.randomFreeNear(ha.x, ha.z, ha.r, this.rnd);
      if (!p) return false;
      this.setTask({ type: 'wander', dest: p, dur: kind === 'photo' ? 6 : 2 + this.rnd() * 6, anim: kind === 'photo' ? 'photo' : this.rnd() < 0.3 ? 'smoke' : 'idle', hold: kind === 'photo' ? 'phone' : undefined, faceRandom: true });
      return true;
    }
    return false;
  }
  // ---------------- update
  update(dt, t, player, lod) {
    this.lod = lod;
    const c = this.char;
    if (this.inVehicle) {
      if (this.speech) {
        this.speech.t -= dt;
        if (this.speech.t <= 0) this.speech = null;
      }
      return;
    }
    // needs
    this.needs.thirst = Math.min(1, this.needs.thirst + dt * 0.004);
    this.needs.hunger = Math.min(1, this.needs.hunger + dt * 0.002);
    this.needs.social = Math.min(1, this.needs.social + dt * 0.003);
    this.anger = Math.max(0, this.anger - dt * 0.02);
    if (this.speech) {
      this.speech.t -= dt;
      if (this.speech.t <= 0) this.speech = null;
    }
    if (this.knockT > 0) {
      this.knockT -= dt;
      c.play('knocked', 0.15);
      if (this.knockT <= 0) {
        c.play('idle', 0.6);
        this.say(bark(this.anger > 0.5 ? 'annoyed' : 'hit'));
      }
      this.sync(dt, t, lod);
      return;
    }
    if (this.scripted) {
      this.scripted.update(this, dt, t);
    } else {
      if (!this.task) {
        this.thinkT -= dt;
        if (this.thinkT <= 0) {
          this.thinkT = 0.5 + this.rnd() * 1.5;
          this.think();
        }
        c.play('idle');
      } else this.runTask(dt, t);
    }
    // move along path
    this.moveAlong(dt);
    // ambient barks
    this.barkT -= dt;
    if (this.barkT <= 0) {
      this.barkT = 8 + this.rnd() * 25 * (1.5 - this.traits.loud);
      const dp = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      if (dp < 18 && !this.speech) {
        if (this.group && this.group.members.length > 1) this.group.converse(this);
        else if (this.task && this.task.anim === 'sitDrink' && this.rnd() < 0.4) this.say(bark('drink'));
        else if (this.role === 'bartender') this.say(bark('bartender'));
        else if (this.role === 'cook') this.say(bark('cook'));
        else if (this.role === 'mechanic') this.say(bark('mechanic'));
        else if (this.arch === 'security') this.say(bark('security'));
        else if (this.rnd() < 0.3) this.say(bark('chatter'));
      }
    }
    // look at player when close
    const dpx = player.pos.x - this.pos.x, dpz = player.pos.z - this.pos.z;
    const dp2 = dpx * dpx + dpz * dpz;
    if (this.lookAt) c.lookTarget = this.lookAt;
    else if (dp2 < 36 && !player.vehicle) {
      c.lookTarget = player.pos;
      if (!this.greeted && dp2 < 9 && this.traits.friendly > 0.4 && !this.speech && this.rnd() < 0.02) {
        this.greeted = true;
        this.say(bark(zoneAt(this.pos.x, this.pos.z)?.name === 'HELL YEAH SALOON' ? 'greetBar' : 'greet'));
      }
    } else c.lookTarget = null;
    this.sync(dt, t, lod);
  }
  runTask(dt, t) {
    const T = this.task;
    const c = this.char;
    if (!this.arrived()) return;
    if (!T.started) {
      T.started = true;
      T.t = 0;
      if (T.spot) {
        // snap to spot
        this.pos.x = T.spot.x;
        this.pos.z = T.spot.z;
        this.pos.y = T.spot.anim === 'sit' || T.spot.anim === 'sitDrink' || T.spot.type === 'seat' ? 0 : T.spot.y || 0;
        this.yaw = T.spot.face;
        this.seatY = T.spot.type === 'seat' ? (T.spot.y || 0.45) - 0.47 * c.s + (T.spot.lie ? 0.4 : 0) : 0;
        if (T.spot.lie) this.seatY = (T.spot.y || 0.3);
      }
      if (T.faceRandom) this.yawTarget = this.rnd() * Math.PI * 2;
    }
    T.t += dt;
    c.play(T.anim || 'idle');
    if (this.yawTarget !== undefined && T.faceRandom) this.yaw = dampAngle(this.yaw, this.yawTarget, 3, dt);
    if (T.anim === 'sitDrink' || T.anim === 'drink') this.needs.thirst = Math.max(0, this.needs.thirst - dt * 0.02);
    if (T.update) T.update(this, dt, t);
    if (T.t > (T.dur || 10)) {
      if (T.after) T.after(this);
      const ah = T.afterHold;
      this.seatY = 0;
      this.setTask(null);
      if (ah) this.char.hold(ah);
      this.thinkT = 0.3 + this.rnd();
    }
  }
  moveAlong(dt) {
    const c = this.char;
    if (this.path && this.pathI < this.path.length) {
      const wp = this.path[this.pathI];
      const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      const run = this.running || (this.task && this.task.run);
      const sp = this.speedOverride || (run ? (this.flee ? 6.2 : 5.2) : 1.35 + this.traits.confident * 0.2 - this.traits.drunk * 0.2);
      if (d < (this.pathI === this.path.length - 1 ? 0.15 : 0.6)) {
        this.pathI++;
        if (this.pathI >= this.path.length) {
          this.speed = 0;
          if (this.task && !this.task.started && this.task.spot) {
            this.pos.x = wp.x;
            this.pos.z = wp.z;
          }
        }
      } else {
        const ty = Math.atan2(dx, dz);
        this.yaw = dampAngle(this.yaw, ty, 8, dt);
        this.speed = damp(this.speed, sp, 6, dt);
        let nx = this.pos.x + (dx / d) * this.speed * dt, nz = this.pos.z + (dz / d) * this.speed * dt;
        // separation from neighbours
        const sep = this.separation();
        nx += sep[0] * dt * 2.5;
        nz += sep[1] * dt * 2.5;
        if (this.lod < 2) {
          const r = Col.resolve(nx, nz, this.radius, 0.3, 1.4);
          nx = r.x;
          nz = r.z;
        }
        this.pos.x = nx;
        this.pos.z = nz;
        this.pos.y = Col.heightAt(nx, nz, 0.6, this.pos.y);
        c.phase += (this.speed * dt) / (0.55 * c.s) * 1.0;
        c.play(this.flee ? 'flee' : this.speed > 3 ? 'run' : 'walk', 0.2);
        // stuck detection
        this.stuckT = (this.stuckT || 0) + dt;
        if (this.stuckT > 25) {
          this.stuckT = 0;
          this.path = null;
          if (this.task) this.setTask(null);
        }
      }
    } else {
      this.speed = 0;
      this.stuckT = 0;
    }
  }
  separation() {
    let sx = 0, sz = 0;
    const k = hkey(this.pos.x, this.pos.z);
    for (const dk of [0, 1, -1, 4096, -4096, 4097, 4095, -4097, -4095]) {
      const l = HASH.get(k + dk);
      if (!l) continue;
      for (const o of l) {
        if (o === this) continue;
        const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.64 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          sx += (dx / d) * (0.8 - d);
          sz += (dz / d) * (0.8 - d);
        }
      }
    }
    return [sx, sz];
  }
  sync(dt = 0, t = 0, lod = 0) {
    if (this.inVehicle) return;
    const g = this.char.group;
    g.position.set(this.pos.x, this.pos.y + (this.seatY || 0), this.pos.z);
    g.rotation.y = this.yaw;
  }
  // ---------------- reactions
  react(ev) {
    if (this.fixed && ev.type !== 'dino' && ev.type !== 'explosion') return;
    if (this.knockT > 0) return;
    const d = Math.hypot(ev.x - this.pos.x, ev.z - this.pos.z);
    const tr = this.traits;
    switch (ev.type) {
      case 'stunt':
      case 'spectacle':
        if (this.rnd() < 0.6 + tr.impressionable * 0.4) {
          this.lookAt = { x: ev.x, z: ev.z };
          this.say(bark(this.rnd() < 0.5 ? 'impressed' : 'cheer'), 2.5);
          this.reactAnim('cheer', 3);
        }
        break;
      case 'explosion':
        this.lookAt = { x: ev.x, z: ev.z };
        if (d < 12 && tr.shy > 0.5) this.startFlee(ev.x, ev.z, 25);
        else {
          this.say(bark('explosion'), 2);
          this.reactAnim(tr.reckless > 0.5 ? 'cheer' : 'cower', 2.5);
        }
        break;
      case 'fight':
        if (d < 14 && !this.scripted) {
          if (tr.aggressive > 0.6 || tr.curious > 0.6 || tr.loud > 0.7) {
            this.watch(ev.x, ev.z, 3.5 + this.rnd() * 2, 'fightWatch', 12);
          } else if (tr.shy > 0.6) this.startFlee(ev.x, ev.z, 15);
        }
        break;
      case 'dino':
        if (d < (ev.r || 25)) {
          if (tr.reckless > 0.75 && this.rnd() < 0.4) this.watch(ev.x, ev.z, 12, 'dino', 8);
          else this.startFlee(ev.x, ev.z, 40);
        }
        break;
      case 'bump':
        this.anger += 0.35 * (0.5 + tr.aggressive);
        this.lookAt = { x: ev.x, z: ev.z };
        setTimeout(() => (this.lookAt = null), 2500);
        if (this.anger > 0.6) this.say(bark('annoyed'));
        break;
      case 'carhit':
        this.knockT = 2.5 + this.rnd() * 2;
        this.anger = 1;
        this.say(bark('hitByCar'));
        break;
      case 'music':
        if (!this.scripted && !this.task && tr.friendly + tr.drunk > 0.8 && this.rnd() < 0.5) this.watch(ev.x, ev.z, 6 + this.rnd() * 5, 'music', 30, 'dance');
        break;
    }
  }
  reactAnim(anim, dur) {
    if (this.scripted) return;
    const prev = this.task;
    if (prev && prev.started && (prev.anim === 'sitDrink' || prev.anim === 'sit')) return;
    this.char.play(anim, 0.15);
    this._react = { anim, t: dur };
    const self = this;
    this.scripted = {
      update(n, dt) {
        self._react.t -= dt;
        n.char.play(self._react.anim);
        if (self._react.t <= 0) {
          n.scripted = null;
          n.lookAt = null;
        }
      },
    };
  }
  startFlee(fx, fz, dist) {
    if (this.task) this.setTask(null);
    if (this.group) this.group.leave(this);
    const dx = this.pos.x - fx, dz = this.pos.z - fz;
    const d = Math.hypot(dx, dz) || 1;
    const p = Nav.free(this.pos.x + (dx / d) * dist, this.pos.z + (dz / d) * dist, 10) || Nav.randomFreeNear(this.pos.x, this.pos.z, dist);
    if (!p) return;
    this.say(bark('flee'), 2);
    this.flee = true;
    this.running = true;
    this.goto(p.x, p.z);
    const self = this;
    this.scripted = {
      t: 0,
      update(n, dt) {
        this.t += dt;
        if (n.arrived() || this.t > 15) {
          n.flee = false;
          n.running = false;
          n.scripted = null;
          n.char.play('cower');
          n.reactAnim('cower', 2 + n.rnd() * 2);
        }
      },
    };
  }
  watch(x, z, dist, barkKind, dur, anim = 'cheer') {
    if (this.task) this.setTask(null);
    if (this.group) this.group.leave(this);
    const a = Math.atan2(this.pos.z - z, this.pos.x - x) + (this.rnd() - 0.5) * 0.6;
    const p = Nav.free(x + Math.cos(a) * dist, z + Math.sin(a) * dist, 4);
    if (!p) return;
    this.goto(p.x, p.z);
    this.running = Math.hypot(this.pos.x - p.x, this.pos.z - p.z) > 10;
    const self = this;
    this.scripted = {
      t: 0,
      update(n, dt) {
        this.t += dt;
        if (n.arrived()) {
          n.running = false;
          n.yaw = dampAngle(n.yaw, Math.atan2(x - n.pos.x, z - n.pos.z), 5, dt);
          n.lookAt = { x, z };
          n.char.play(anim === 'cheer' && Math.sin(this.t * 0.9 + n.id) > 0.3 ? 'clap' : anim);
          if (barkKind && n.rnd() < dt * 0.15) n.say(bark(barkKind), 2);
        }
        if (this.t > dur) {
          n.scripted = null;
          n.lookAt = null;
          n.running = false;
        }
      },
    };
  }
  remove() {
    G.scene.remove(this.char.group);
    this.char.dispose();
    const i = NPCs.indexOf(this);
    if (i >= 0) NPCs.splice(i, 1);
    if (this.group) this.group.leave(this);
    if (this.task && this.task.spot) this.task.spot.owner = null;
  }
}

// ---------------------------------------------------------------- social groups
export class SocialGroup {
  constructor(x, z, kind = 'chat') {
    this.x = x;
    this.z = z;
    this.kind = kind;
    this.members = [];
    this.max = 3 + Math.floor(rng() * 4);
    this.t = 0;
    this.life = 40 + rng() * 80;
    this.speaker = null;
    Groups.push(this);
  }
  join(n) {
    if (n.group) n.group.leave(n);
    n.group = this;
    this.members.push(n);
    this.relayout();
    const g = this;
    const hold = this.kind === 'drink' ? rng.pick(['beer', 'can', 'mug']) : this.kind === 'smoke' ? rng.pick(['cig', 'cigar']) : n.defaultHold();
    n.setTask({
      type: 'group',
      dest: n.slot,
      dur: 1e9,
      anim: 'idle',
      hold,
      update(npc, dt, t) {
        // face centre and animate depending on speaking
        npc.yaw = dampAngle(npc.yaw, Math.atan2(g.x - npc.pos.x, g.z - npc.pos.z), 4, dt);
        if (g.speaker === npc) npc.char.play('talk');
        else if (g.kind === 'laugh' && Math.sin(t * 0.5 + npc.id) > 0.85) npc.char.play('laugh');
        else if (hold === 'beer' || hold === 'can' || hold === 'mug') npc.char.play('drink');
        else if (hold === 'cig' || hold === 'cigar') npc.char.play('smoke');
        else npc.char.play('idle');
        if (g.speaker && g.speaker !== npc) npc.lookAt = g.speaker.pos;
        else npc.lookAt = null;
      },
      onEnd(npc) {
        npc.lookAt = null;
        g.leave(npc, true);
      },
    });
  }
  leave(n, fromTask) {
    const i = this.members.indexOf(n);
    if (i >= 0) this.members.splice(i, 1);
    if (n.group === this) n.group = null;
    if (!fromTask && n.task && n.task.type === 'group') n.setTask(null);
    if (this.members.length === 0) this.dissolve();
    else this.relayout();
  }
  relayout() {
    const n = this.members.length;
    const r = 0.9 + n * 0.18;
    this.members.forEach((m, i) => {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const p = { x: this.x + Math.cos(a) * r, z: this.z + Math.sin(a) * r };
      m.slot = p;
      if (m.task && m.task.type === 'group') m.goto(p.x, p.z);
    });
  }
  converse(n) {
    this.speaker = n;
    if (rng() < 0.15 && n.traits.competitive > 0.6) n.say(rng.pick(['Arm wrestle anyone?', 'Who wants to race?', 'Drinking contest. Now.']));
    else n.say(bark('chatter'), 3.5);
    const other = this.members.find((m) => m !== n);
    if (other)
      setTimeout(() => {
        if (other.group === this) {
          this.speaker = other;
          other.say(bark('reply'), 2.5);
          if (rng() < 0.3) for (const m of this.members) if (m !== other && m !== n) m.char.play('laugh');
        }
      }, 3200);
  }
  update(dt) {
    this.t += dt;
    if (this.t > this.life) {
      for (const m of this.members.slice()) {
        m.needs.social = 0;
        m.setTask(null);
      }
      this.dissolve();
    }
  }
  dissolve() {
    const i = Groups.indexOf(this);
    if (i >= 0) Groups.splice(i, 1);
    for (const m of this.members) if (m.group === this) m.group = null;
    this.members = [];
  }
}

// ---------------------------------------------------------------- manager
let frame = 0;
export const NPCSys = {
  update(dt, t, player) {
    frame++;
    HASH.clear();
    for (const n of NPCs) {
      const k = hkey(n.pos.x, n.pos.z);
      let l = HASH.get(k);
      if (!l) HASH.set(k, (l = []));
      l.push(n);
    }
    for (const g of Groups) g.update(dt);
    const cam = G.camera.position;
    const fwdX = -Math.sin(G.camera.rotation.y), fwdZ = -Math.cos(G.camera.rotation.y);
    for (let i = 0; i < NPCs.length; i++) {
      const n = NPCs[i];
      const dx = n.pos.x - cam.x, dz = n.pos.z - cam.z;
      const d = Math.hypot(dx, dz);
      const behind = (dx * fwdX + dz * fwdZ) < -4;
      // LOD: 0 full, 1 reduced, 2 far
      const lod = d < 45 ? 0 : d < 110 ? 1 : 2;
      const every = lod === 0 ? 1 : lod === 1 ? 2 : 4;
      if ((frame + i) % every === 0) n.update(dt * every, t, player, lod);
      // animation + visibility
      const vis = d < 170;
      n.char.group.visible = vis;
      if (vis) {
        const aEvery = d < 30 ? 1 : d < 70 ? 2 : 4;
        if (behind && d > 12) {
          if ((frame + i) % 6 === 0) n.char.update(dt * 6);
        } else if ((frame + i) % aEvery === 0) n.char.update(dt * aEvery);
        n.char.mesh.castShadow = d < 40;
      }
    }
  },
  broadcast(ev) {
    for (const n of NPCs) {
      const d = Math.hypot(ev.x - n.pos.x, ev.z - n.pos.z);
      if (d < (ev.r || 30)) n.react(ev);
    }
  },
  near(x, z, r) {
    const out = [];
    for (const n of NPCs) if (Math.hypot(n.pos.x - x, n.pos.z - z) < r) out.push(n);
    return out;
  },
};

export function spawnCrowd(spec, area, zoneName) {
  // spec: [[arch, count], ...]
  const out = [];
  for (const [arch, count] of spec)
    for (let i = 0; i < count; i++) {
      const p = Nav.randomFreeNear(area.x, area.z, area.r * 0.9) || { x: area.x, z: area.z };
      const n = new NPC(arch, p.x, p.z, { area, home: zoneName });
      out.push(n);
    }
  return out;
}
