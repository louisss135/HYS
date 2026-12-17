// NPC-driven vehicles: cruising traffic on roads, street races, showy arrivals.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { Vehicles, spawnVehicle } from './vehicle.js';
import { NPC, NPCs } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { Player } from '../player/player.js';
import { Nav } from '../world/nav.js';
import { Places } from '../world/map.js';
import { rng, clamp, angDiff, TAU } from '../core/util.js';
import { Audio } from '../audio/audio.js';
import { UI } from '../ui/ui.js';
import { Bus } from '../core/bus.js';

export const Drivers = [];
export const ROUTES = {};

function ring(rx, rz, n, phase = 0, wob = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + phase;
    const r = 1 + Math.sin(a * 3) * wob;
    pts.push([Math.cos(a) * rx * r, Math.sin(a) * rz * r]);
  }
  return pts;
}
// offset polyline to drive on the right side
function lane(pts, off, reverse) {
  const p = reverse ? pts.slice().reverse() : pts;
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    dx /= l;
    dz /= l;
    // right of travel direction (dx,dz) is (-dz, dx)?  forward (sin h, cos h); right = (-cos h, sin h) = (-dz, dx)
    out.push([p[i][0] - dz * off, p[i][1] + dx * off]);
  }
  return out;
}

export class Driver {
  constructor(v, npc, route, idx = 0, speed = 12) {
    this.v = v;
    this.npc = npc;
    this.route = route;
    this.idx = idx;
    this.speed = speed;
    this.isNPCDriver = true;
    this.mode = 'cruise';
    v.driver = this;
    npc.inVehicle = v;
    npc.busyEvent = true;
    npc.scripted = { update(n) {} };
    if (npc.task) npc.setTask(null);
    if (npc.group) npc.group.leave(npc);
    G.scene.remove(npc.char.group);
    v.group.add(npc.char.group);
    const s = v.m.seat;
    npc.char.group.position.set(s.x, s.y - (v.spec.ride ? 0.05 : 0.1), s.z);
    npc.char.group.rotation.set(0, 0, 0);
    npc.char.play(v.spec.ride ? 'ride' : 'drive', 0);
    npc.char.hold(null);
    Drivers.push(this);
  }
  eject() {
    const v = this.v, n = this.npc;
    v.group.remove(n.char.group);
    G.scene.add(n.char.group);
    const side = v.spec.wid / 2 + 0.9;
    const p = Nav.free(v.pos.x + Math.cos(v.heading) * side, v.pos.z - Math.sin(v.heading) * side, 5) || { x: v.pos.x + 2, z: v.pos.z };
    n.pos.set(p.x, 0, p.z);
    n.inVehicle = null;
    n.busyEvent = false;
    n.scripted = null;
    n.char.play('idle');
    n.sync();
    if (v.driver === this) v.driver = null;
    v.control(0, 1, 0);
    const i = Drivers.indexOf(this);
    if (i >= 0) Drivers.splice(i, 1);
    this.dead = true;
  }
  update(dt) {
    this.npc.pos.set(this.v.pos.x, this.v.pos.y + 0.6, this.v.pos.z);
    const v = this.v;
    if (this.custom) return this.custom(dt);
    if (this.mode === 'park') {
      v.control(0, 1, 0);
      return;
    }
    const R = this.route;
    // advance waypoint
    let wp = R[this.idx];
    let dx = wp[0] - v.pos.x, dz = wp[1] - v.pos.z;
    if (Math.hypot(dx, dz) < 7) {
      this.idx++;
      if (this.idx >= R.length) {
        if (this.onLoop && this.onLoop()) return;
        this.idx = 0;
      }
      wp = R[this.idx];
      dx = wp[0] - v.pos.x;
      dz = wp[1] - v.pos.z;
    }
    const hd = Math.atan2(dx, dz);
    const diff = angDiff(v.heading, hd);
    const steer = clamp(diff * 2.2, -1, 1);
    // obstacle avoidance: anything ahead in lane
    let block = 99;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const check = (x, z, r) => {
      const ox = x - v.pos.x, oz = z - v.pos.z;
      const along = ox * fx + oz * fz;
      if (along < 0 || along > 14) return;
      const lat = Math.abs(ox * fz - oz * fx);
      if (lat < 1.6 + r) block = Math.min(block, along);
    };
    if (!this.aggressive) check(Player.pos.x, Player.pos.z, 0.4);
    if (!this.aggressive) for (const o of Vehicles) if (o !== v) check(o.pos.x, o.pos.z, o.spec.wid * 0.5);
    if (!this.aggressive) for (const n of NPCs) if (!n.inVehicle && Math.abs(n.pos.x - v.pos.x) < 15 && Math.abs(n.pos.z - v.pos.z) < 15) check(n.pos.x, n.pos.z, 0.3);
    let target = this.speed * (1 - Math.min(0.6, Math.abs(diff)));
    if (block < 14) target = Math.min(target, (block - 5) * 1.2);
    const fs = v.fwdSpeed;
    // stuck recovery: wanted to move but can't -> back up with opposite lock
    if (this.backT > 0) {
      this.backT -= dt;
      v.control(-1, 0, -steer, false);
      return;
    }
    if (target > 3 && Math.abs(fs) < 0.8 && block > 8) {
      this.stuckT = (this.stuckT || 0) + dt;
      if (this.stuckT > 1.6) {
        this.stuckT = 0;
        this.backT = 1.3;
      }
    } else this.stuckT = 0;
    const th = target > fs + 0.5 ? 1 : target < fs - 1 ? -0.6 : 0.1;
    this._dbg = [block.toFixed(1), target.toFixed(1), th, this.idx];
    v.control(target <= 0.2 && fs < 1 ? 0 : th, target <= 0 ? 1 : 0, steer, false);
    if (block < 7 && fs < 1 && rng() < dt * 0.3) {
      Audio.horn(v);
      this.npc.say(rng.pick(['MOVE IT!', 'Outta the road!', 'Beep beep, buddy!']), 2);
    }
  }
}

export const Traffic = {
  init() {
    ROUTES.ring = lane(ring(62, 58, 48), 2.3, false);
    ROUTES.ringR = lane(ring(62, 58, 48), 2.3, true);
    const outer = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const rr = 200 + Math.sin(a * 3) * 12;
      outer.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.92]);
    }
    ROUTES.outer = lane(outer, 2.3, false);
    ROUTES.outerR = lane(outer, 2.3, true);
    // initial cruising traffic
    const kinds = ['pickup', 'muscle', 'moto', 'pickup', 'jeep', 'moto', 'buggy', 'pickup'];
    const routes = ['ring', 'outer', 'ringR', 'outerR', 'outer', 'ring', 'outerR', 'outer'];
    kinds.forEach((k, i) => {
      const R = ROUTES[routes[i]];
      const idx = Math.floor((i / kinds.length) * R.length + rng() * 4) % R.length;
      this.spawnDriver(k, R, idx, k === 'moto' ? 15 : 12);
    });
  },
  spawnDriver(kind, R, idx, speed, arch) {
    const p = R[idx], q = R[(idx + 1) % R.length];
    const h = Math.atan2(q[0] - p[0], q[1] - p[1]);
    const v = spawnVehicle(kind, p[0], p[1], h, Math.floor(rng() * 1000));
    const npc = new NPC(arch || (kind === 'moto' ? 'biker' : rng.pick(['regular', 'cowboy', 'racer', 'party', 'mechanic'])), p[0], p[1]);
    const d = new Driver(v, npc, R, (idx + 1) % R.length, speed);
    return d;
  },
  update(dt) {
    // keep traffic bounded: retire a far-away cruiser when there are too many
    this.cullT = (this.cullT || 0) - dt;
    if (this.cullT < 0) {
      this.cullT = 5;
      const cruisers = Drivers.filter((d) => !d.dead && d.mode === 'cruise' && !d.custom && !d.aggressive);
      if (cruisers.length > 12) {
        const cam = G.camera.position;
        const far = cruisers.find((d) => Math.hypot(d.v.pos.x - cam.x, d.v.pos.z - cam.z) > 120);
        if (far) {
          far.dead = true;
          const i = Drivers.indexOf(far);
          if (i >= 0) Drivers.splice(i, 1);
          far.v.group.remove(far.npc.char.group);
          far.npc.inVehicle = null;
          far.npc.remove();
          far.v.remove();
        }
      }
    }
    for (const d of Drivers.slice()) {
      if (d.dead) continue;
      if (d.v.driver !== d) {
        d.dead = true;
        continue;
      }
      d.update(dt);
    }
  },
  // ---------------- director hooks
  startRace() {
    const R = ROUTES.ring;
    // start line near south (z ~ +58)
    let si = 0, bd = 1e9;
    R.forEach((p, i) => {
      const d = Math.hypot(p[0] - 8, p[1] - 58);
      if (d < bd) {
        bd = d;
        si = i;
      }
    });
    const near = Math.hypot(Player.pos.x - R[si][0], Player.pos.z - R[si][1]);
    if (Vehicles.some((v) => Math.hypot(v.pos.x - R[si][0], v.pos.z - R[si][1]) < 8)) return null;
    const route = R.slice(si + 1).concat(R.slice(0, si + 1));
    const a = this.spawnDriver('moto', R, si, 0, 'biker');
    const pp = R[si], pn = R[(si + 1) % R.length];
    const h = Math.atan2(pn[0] - pp[0], pn[1] - pp[1]);
    const offx = Math.cos(h) * 1.6, offz = -Math.sin(h) * 1.6;
    a.v.pos.x += offx;
    a.v.pos.z += offz;
    const b = this.spawnDriver(rng() < 0.5 ? 'muscle' : 'moto', R, si, 0, 'racer');
    b.v.pos.x -= offx * 1.3;
    b.v.pos.z -= offz * 1.3;
    for (const d of [a, b]) {
      d.route = route;
      d.idx = 0;
      d.speed = 0;
      d.v.sync();
    }
    let stage = 0, winner = null;
    const npcs = [];
    if (near < 90) UI.feed('🏁 Street race starting on the ring road!');
    a.npc.say(bark('race'), 3);
    return {
      npcs,
      update(dt, t) {
        if (stage === 0) {
          a.v.rpm = b.v.rpm = 0.6 + Math.abs(Math.sin(t * 5)) * 0.5;
          if (t > 4) {
            stage = 1;
            a.speed = 24;
            b.speed = 23 + rng() * 3;
            Audio.sfx('skid', a.v.pos, 1, 6);
          }
        }
        if (stage === 1) {
          for (const d of [a, b]) {
            if (!winner && d.idx >= route.length - 2) {
              winner = d;
              winner.npc.say(bark('win'), 3);
              if (Math.hypot(Player.pos.x - d.v.pos.x, Player.pos.z - d.v.pos.z) < 80) UI.feed(`🏁 <b>${d.npc.name}</b> wins the street race!`);
              window.HY.Director.noise({ type: 'spectacle', x: d.v.pos.x, z: d.v.pos.z, r: 40 });
            }
            d.onLoop = () => {
              d.route = ROUTES.ring;
              d.idx = 0;
              d.speed = 12;
              return true;
            };
          }
          if (winner && t > 8) {
            a.speed = 12;
            b.speed = 12;
            return true;
          }
        }
        return t > 120;
      },
    };
  },
  arrival() {
    // a showy vehicle drives in from the south entrance and parks near the arch
    const kind = rng.pick(['monster', 'muscle', 'pickup', 'buggy', 'moto']);
    const parked = Vehicles.filter((v) => v.arrived);
    if (parked.length >= 3) {
      const old = parked.find((v) => !v.driver && Math.hypot(v.pos.x - Player.pos.x, v.pos.z - Player.pos.z) > 40);
      if (old) old.remove();
      else return null;
    }
    const slot = rng.pick([{ x: -12, z: 47 }, { x: 12, z: 47 }, { x: -18, z: 46 }, { x: 18, z: 46 }]);
    if (Vehicles.some((v) => Math.hypot(v.pos.x - slot.x, v.pos.z - slot.z) < 4)) return null;
    const start = { x: 0, z: 120 };
    const route = [[0, 90], [0, 62], [slot.x * 0.6, 54], [slot.x, slot.z + 1]];
    const v = spawnVehicle(kind, start.x, start.z, Math.PI, Math.floor(rng() * 999));
    v.arrived = true;
    const npc = new NPC(kind === 'moto' ? 'biker' : rng.pick(['stunt', 'cowboy', 'biker', 'racer', 'bodybuilder']), start.x, start.z);
    const d = new Driver(v, npc, route, 0, 14);
    let stage = 0;
    let watchers = [];
    return {
      npcs: [],
      update(dt, t) {
        if (d.dead) return true;
        if (stage === 0 && d.idx >= route.length - 1 && Math.hypot(v.pos.x - slot.x, v.pos.z - slot.z) < 3) {
          stage = 1;
          d.mode = 'park';
          v.rpm = 1;
          Audio.horn(v);
          watchers = NPCs.filter((q) => !q.fixed && !q.scripted && !q.inVehicle && Math.hypot(q.pos.x - v.pos.x, q.pos.z - v.pos.z) < 25).slice(0, 6);
          for (const w of watchers) {
            w.lookAt = { x: v.pos.x, z: v.pos.z };
            if (w.rnd() < 0.6) setTimeout(() => w.say(bark('vehicle'), 2.5), w.rnd() * 1500);
          }
          this.t1 = t;
        }
        if (stage === 1 && t - this.t1 > 2.5) {
          stage = 2;
          d.eject();
          npc.say(rng.pick(['Did somebody order a LEGEND?', 'The party can start now.', 'HELL YEAH, I\'M HERE!', 'Don\'t touch the paint.']), 3);
          npc.reactAnim('flex', 4);
          for (const w of watchers) w.reactAnim(w.rnd() < 0.5 ? 'cheer' : 'clap', 3);
        }
        if (stage === 2 && t - this.t1 > 8) {
          for (const w of watchers) w.lookAt = null;
          return true;
        }
        return t > 90;
      },
    };
  },
};
Bus.on('enterVehicle', () => {});
