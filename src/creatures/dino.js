// Procedural animated dinosaurs: T-rex, raptors, triceratops, stegosaurus. Pen life, feeding, and the rare escape.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { mat } from '../render/textures.js';
import { geo, Builder } from '../render/geo.js';
import { Col } from '../world/collide.js';
import { Places, interact } from '../world/map.js';
import { NPCs, NPCSys } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { Vehicles } from '../vehicles/vehicle.js';
import { Player } from '../player/player.js';
import { Interact, pay, reward } from '../player/interact.js';
import { Audio } from '../audio/audio.js';
import { FX } from '../fx/particles.js';
import { UI } from '../ui/ui.js';
import { Bus } from '../core/bus.js';
import { Progress } from '../core/settings.js';
import { registerEvent, announce, recruit, act, release } from '../director/director.js';
import { itemMesh } from '../chars/items.js';
import { clamp, damp, dampAngle, angDiff, rng, makeRng, TAU, shade } from '../core/util.js';

export const DinoList = [];

const SPECS = {
  rex: { name: 'T-Rex', biped: true, hip: 3.3, len: 12, walk: 2.4, run: 8.5, stride: 3.6, rad: 2.0, color: 0x4f6a32, belly: 0xb8a878, stripe: 0x2f3a1e, dmg: 34, mass: 3 },
  raptor: { name: 'Raptor', biped: true, hip: 0.95, len: 3.2, walk: 2.2, run: 10.5, stride: 1.4, rad: 0.6, color: 0x8a6a3a, belly: 0xd8c8a0, stripe: 0x4a2a14, dmg: 12, mass: 0.5 },
  trike: { name: 'Triceratops', biped: false, hip: 1.7, len: 7.5, walk: 1.5, run: 5, stride: 2.2, rad: 1.8, color: 0x6a5a4a, belly: 0xa89878, stripe: 0x9a4a2a, dmg: 25, mass: 2.5 },
  stego: { name: 'Stegosaurus', biped: false, hip: 1.9, len: 8, walk: 1.3, run: 4, stride: 2.2, rad: 1.8, color: 0x5a6a4a, belly: 0xb0a888, stripe: 0xb04a22, dmg: 20, mass: 2.5 },
};

let _skin = null;
function skinMat() {
  if (_skin) return _skin;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, S, S);
  const r = makeRng(9);
  for (let i = 0; i < 900; i++) {
    const v = 200 + r() * 55;
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.beginPath();
    x.arc(r() * S, r() * S, 1 + r() * 4, 0, TAU);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  _skin = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.78, metalness: 0 });
  return _skin;
}
function part(fn) {
  const b = new Builder();
  fn(b, skinMat(), mat('vc'));
  const g = b.toGroup();
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  return g;
}
const pivot = (x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  return g;
};

// ---------------------------------------------------------------- model builder
function buildModel(kind, seed) {
  const S = SPECS[kind];
  const r = makeRng(seed);
  const c = shade(S.color, r.range(0.85, 1.15)), bel = S.belly, st = S.stripe;
  const root = new THREE.Group();
  const hips = pivot(0, S.hip, 0);
  root.add(hips);
  const M = { root, hips, legs: [], tail: [], spec: S };
  if (kind === 'rex' || kind === 'raptor') {
    const k = kind === 'rex' ? 1 : 0.3;
    // body: forward is +z
    hips.add(part((b, sk) => {
      b.add(sk, geo.sphere(1.6 * k, 16, 12, { z: 0.6 * k, y: 0.3 * k, sx: 1.05, sy: 1.15, sz: 1.9, rx: -0.25, color: c }));
      b.add(sk, geo.sphere(1.3 * k, 14, 10, { z: 0.9 * k, y: -0.25 * k, sx: 0.95, sy: 0.85, sz: 1.6, rx: -0.25, color: bel }));
      for (let i = 0; i < 7; i++) b.add(sk, geo.box(0.12 * k, 0.4 * k, 1.0 * k, { y: 1.6 * k - i * 0.05 * k, z: -1.2 * k + i * 0.55 * k, color: st }));
      if (kind === 'raptor') for (let i = 0; i < 8; i++) b.add(sk, geo.cone(0.08 * k * 3, 0.5, 4, { y: 1.5 * k + 0.15, z: -0.6 + i * 0.2, rx: -0.3, color: 0xc04020 }));
    }));
    // neck + head
    const neck = pivot(0, 1.1 * k, 2.8 * k);
    neck.rotation.x = -0.35;
    hips.add(neck);
    neck.add(part((b, sk) => b.add(sk, geo.cyl(0.65 * k, 0.9 * k, 1.8 * k, 12, { y: 0.7 * k, z: 0.2 * k, rx: 0.5, color: c }))));
    const head = pivot(0, 1.5 * k, 0.75 * k);
    neck.add(head);
    head.add(part((b, sk, V) => {
      b.add(sk, geo.rbox(1.15 * k, 1.05 * k, 2.4 * k, 0.35 * k, { z: 0.9 * k, y: 0.1 * k, color: c }));
      b.add(sk, geo.rbox(0.95 * k, 0.5 * k, 1.6 * k, 0.2 * k, { z: 1.5 * k, y: 0.45 * k, color: shade(c, 0.9) }));
      for (const s of [-1, 1]) {
        b.add(V, geo.sphere(0.13 * k, 8, 6, { x: s * 0.55 * k, y: 0.4 * k, z: 0.55 * k, color: 0xf0c020 }));
        b.add(V, geo.sphere(0.07 * k, 6, 4, { x: s * 0.62 * k, y: 0.4 * k, z: 0.6 * k, color: 0x101010 }));
        b.add(sk, geo.box(0.12 * k, 0.15 * k, 0.5 * k, { x: s * 0.45 * k, y: 0.58 * k, z: 0.6 * k, color: shade(c, 0.7) }));
      }
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.add(V, geo.cone(0.06 * k, 0.24 * k, 4, { x: s * 0.46 * k, y: -0.38 * k, z: 0.4 * k + i * 0.24 * k, rx: Math.PI, color: 0xf2ecd8 }));
    }));
    const jaw = pivot(0, -0.35 * k, 0.1 * k);
    head.add(jaw);
    jaw.add(part((b, sk, V) => {
      b.add(sk, geo.rbox(1.0 * k, 0.4 * k, 2.2 * k, 0.15 * k, { z: 1.0 * k, y: -0.15 * k, color: bel }));
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(V, geo.cone(0.05 * k, 0.2 * k, 4, { x: s * 0.4 * k, y: 0.1 * k, z: 0.4 * k + i * 0.24 * k, color: 0xf2ecd8 }));
      b.add(V, geo.box(0.6 * k, 0.05 * k, 1.6 * k, { z: 1.0 * k, y: 0.06 * k, color: 0x8a2020 }));
    }));
    M.neck = neck;
    M.head = head;
    M.jaw = jaw;
    // tiny arms
    for (const s of [-1, 1]) {
      const arm = pivot(s * 0.75 * k, 0.2 * k, 2.2 * k);
      hips.add(arm);
      arm.add(part((b, sk) => {
        b.add(sk, geo.cyl(0.14 * k, 0.18 * k, 0.8 * k, 6, { y: -0.3 * k, rx: 0.6, color: c }));
        b.add(sk, geo.cyl(0.1 * k, 0.12 * k, 0.6 * k, 6, { y: -0.75 * k, z: 0.35 * k, rx: 1.4, color: c }));
      }));
      M[s < 0 ? 'armL' : 'armR'] = arm;
    }
    // legs
    for (const s of [-1, 1]) {
      const thigh = pivot(s * 1.0 * k, 0, 0.2 * k);
      hips.add(thigh);
      thigh.add(part((b, sk) => b.add(sk, geo.sphere(0.8 * k, 10, 8, { y: -0.7 * k, sy: 1.6, sx: 0.7, color: c }))));
      const shin = pivot(0, -1.75 * k, 0.15 * k);
      thigh.add(shin);
      shin.add(part((b, sk) => b.add(sk, geo.cyl(0.32 * k, 0.42 * k, 1.6 * k, 8, { y: -0.7 * k, z: -0.3 * k, rx: -0.45, color: c }))));
      const foot = pivot(0, -1.45 * k, -0.62 * k);
      shin.add(foot);
      foot.add(part((b, sk, V) => {
        b.add(sk, geo.rbox(0.7 * k, 0.28 * k, 1.3 * k, 0.1 * k, { y: -0.08 * k, z: 0.45 * k, color: shade(c, 0.8) }));
        for (const t of [-1, 0, 1]) b.add(V, geo.cone(0.07 * k, 0.3 * k, 4, { x: t * 0.25 * k, y: -0.1 * k, z: 1.1 * k, rx: Math.PI / 2, color: 0x2a2a20 }));
        if (kind === 'raptor') b.add(V, geo.cone(0.05, 0.25, 4, { x: s * 0.1, y: 0.05, z: 0.35, rx: -0.6, color: 0x111111 }));
      }));
      M.legs.push({ thigh, shin, foot, side: s, phase: s < 0 ? 0 : Math.PI });
    }
    // tail chain
    let parent = hips, z0 = -1.6 * k, rad = 1.0 * k;
    for (let i = 0; i < 5; i++) {
      const seg = pivot(0, i === 0 ? 0.2 * k : 0, i === 0 ? z0 : -1.5 * k);
      parent.add(seg);
      const rr = rad, l = 1.7 * k;
      seg.add(part((b, sk) => {
        b.add(sk, geo.cyl(rr * 0.65, rr, l, 10, { z: -l / 2, rx: Math.PI / 2, color: c }));
        b.add(sk, geo.box(0.1 * k, 0.3 * k, l * 0.8, { y: rr * 0.7, z: -l / 2, color: st }));
      }));
      M.tail.push(seg);
      parent = seg;
      rad *= 0.68;
    }
  } else {
    // quadrupeds
    const k = 1;
    hips.add(part((b, sk, V) => {
      b.add(sk, geo.sphere(1.5, 16, 12, { y: 0.4, sx: 1.25, sy: 1.0, sz: 2.2, color: c }));
      b.add(sk, geo.sphere(1.3, 14, 10, { y: 0.05, sx: 1.1, sy: 0.8, sz: 2.0, color: bel }));
      if (kind === 'stego') {
        for (let i = 0; i < 9; i++) {
          const z = -2.4 + i * 0.6, h = 0.7 + Math.sin((i / 8) * Math.PI) * 0.9;
          for (const s of [-1, 1]) b.add(V, geo.extrude([[-0.45, 0], [0.45, 0], [0, h]], 0.08, { x: s * 0.18, y: 1.6 + Math.sin((i / 8) * Math.PI) * 0.35, z: z + s * 0.25, ry: Math.PI / 2, color: i % 2 ? st : shade(st, 1.2) }));
        }
      }
    }));
    const neck = pivot(0, 0.5, 2.9);
    hips.add(neck);
    const head = pivot(0, 0, 0.6);
    neck.add(head);
    if (kind === 'trike') {
      head.add(part((b, sk, V) => {
        b.add(sk, geo.rbox(1.3, 1.1, 1.8, 0.35, { z: 0.6, color: c }));
        b.add(sk, geo.cone(0.4, 0.8, 8, { z: 1.7, y: -0.2, rx: Math.PI / 2, color: shade(c, 0.85) }));
        b.add(sk, geo.cyl(2.0, 1.6, 0.3, 16, { z: -0.2, y: 0.8, rx: -1.15, color: st }));
        for (let i = 0; i < 9; i++) {
          const a = -1.4 + i * 0.35;
          b.add(V, geo.cone(0.14, 0.45, 5, { x: Math.sin(a) * 1.95, y: 0.8 + Math.cos(a) * 1.8, z: -0.75, rz: -a, color: 0xe8dcc0 }));
        }
        for (const s of [-1, 1]) {
          b.add(V, geo.cone(0.16, 1.6, 8, { x: s * 0.4, y: 0.75, z: 1.2, rx: 1.0, color: 0xf0e6d0 }));
          b.add(V, geo.sphere(0.1, 6, 5, { x: s * 0.6, y: 0.35, z: 0.9, color: 0x101010 }));
        }
        b.add(V, geo.cone(0.12, 0.55, 6, { y: 0.35, z: 2.0, rx: 1.2, color: 0xf0e6d0 }));
      }));
    } else {
      head.add(part((b, sk, V) => {
        b.add(sk, geo.cyl(0.5, 0.7, 1.6, 10, { z: 0, y: 0.1, rx: Math.PI / 2 + 0.4, color: c }));
        b.add(sk, geo.rbox(0.6, 0.55, 1.1, 0.2, { z: 1.1, y: -0.2, color: c }));
        for (const s of [-1, 1]) b.add(V, geo.sphere(0.07, 6, 5, { x: s * 0.3, y: -0.05, z: 1.1, color: 0x101010 }));
      }));
    }
    const jaw = pivot(0, -0.3, 0.6);
    head.add(jaw);
    M.neck = neck;
    M.head = head;
    M.jaw = jaw;
    const LP = [[-0.95, 1.8, 0], [0.95, 1.8, Math.PI], [-0.95, -1.9, Math.PI], [0.95, -1.9, 0]];
    for (const [x, z, ph] of LP) {
      const thigh = pivot(x, -0.2, z);
      hips.add(thigh);
      const back = z < 0;
      thigh.add(part((b, sk) => b.add(sk, geo.cyl(0.45, back ? 0.65 : 0.5, 1.0, 10, { y: -0.45, color: c }))));
      const shin = pivot(0, -0.9, 0);
      thigh.add(shin);
      shin.add(part((b, sk, V) => {
        b.add(sk, geo.cyl(0.38, 0.42, S.hip - 1.1, 10, { y: -(S.hip - 1.1) / 2 + 0.1, color: c }));
        b.add(V, geo.cyl(0.46, 0.5, 0.2, 10, { y: -(S.hip - 1.1) + 0.15, color: shade(c, 0.6) }));
      }));
      M.legs.push({ thigh, shin, side: x < 0 ? -1 : 1, phase: ph, quad: true });
    }
    let parent = hips, rad = 0.9;
    for (let i = 0; i < 4; i++) {
      const seg = pivot(0, i === 0 ? 0.3 : 0, i === 0 ? -3.0 : -1.4);
      parent.add(seg);
      const rr = rad;
      seg.add(part((b, sk, V) => {
        b.add(sk, geo.cyl(rr * 0.6, rr, 1.6, 10, { z: -0.8, rx: Math.PI / 2, color: c }));
        if (kind === 'stego' && i === 3) for (const s of [-1, 1]) for (const z of [-0.9, -1.4]) b.add(V, geo.cone(0.1, 0.9, 6, { x: s * 0.3, y: 0.3, z, rz: -s * 1.0, color: 0xe8dcc0 }));
      }));
      seg.rotation.x = 0.12;
      M.tail.push(seg);
      parent = seg;
      rad *= 0.7;
    }
  }
  return M;
}

// ---------------------------------------------------------------- dino
class Dino {
  constructor(kind, pen, seed) {
    this.kind = kind;
    this.S = SPECS[kind];
    this.m = buildModel(kind, seed);
    G.scene.add(this.m.root);
    this.pen = pen;
    this.rnd = makeRng(seed);
    const a = this.rnd() * TAU, d = this.rnd() * pen.r * 0.5;
    this.pos = new THREE.Vector3(pen.x + Math.cos(a) * d, 0, pen.z + Math.sin(a) * d);
    this.yaw = this.rnd() * TAU;
    this.speed = 0;
    this.state = 'idle';
    this.st = 2;
    this.phase = 0;
    this.t = this.rnd() * 10;
    this.target = null;
    this.roarT = 0;
    this.stun = 0;
    this.hp = 3;
    this.escaped = false;
    this.lie = 0;
    this.headPitch = 0;
    this.biteCD = 0;
    DinoList.push(this);
  }
  pickPenTarget() {
    const p = this.pen;
    const a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * (p.r - this.S.rad - 2.5);
    this.target = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
  }
  roar() {
    if (this.roarT > 0) return;
    this.roarT = 2.6;
    Audio.sfx('roar', this.pos, this.kind === 'rex' ? 1.6 : this.kind === 'raptor' ? 0.7 : 1, this.kind === 'rex' ? 30 : 10);
    if (this.kind === 'rex') Player.shake = Math.max(Player.shake, clamp(1 - Math.hypot(Player.pos.x - this.pos.x, Player.pos.z - this.pos.z) / 40, 0, 0.6));
    for (const n of NPCSys.near(this.pos.x, this.pos.z, 30)) if (!n.fixed && !this.escaped && n.rnd() < 0.3) n.say(bark('dinoWatch'));
  }
  update(dt, t) {
    this.t += dt;
    this.roarT -= dt;
    this.biteCD -= dt;
    const S = this.S;
    let want = 0;
    if (this.stun > 0) {
      this.stun -= dt;
      this.state = this.stun > 0 ? this.state : this.escaped ? 'hunt' : 'idle';
    }
    switch (this.state) {
      case 'idle':
        this.st -= dt;
        if (this.st < 0) {
          const r = this.rnd();
          if (r < 0.55) {
            this.pickPenTarget();
            this.state = 'walk';
          } else if (r < 0.75) {
            this.state = 'graze';
            this.st = 4 + this.rnd() * 5;
          } else {
            if (this.kind !== 'stego') this.roar();
            this.st = 3 + this.rnd() * 4;
          }
          if (this.state === 'idle') this.st = 2 + this.rnd() * 4;
        }
        break;
      case 'graze':
        this.st -= dt;
        if (this.st < 0) {
          this.state = 'idle';
          this.st = 1;
        }
        break;
      case 'walk':
      case 'food':
        want = this.state === 'food' ? S.walk * 1.6 : S.walk;
        if (this.steerTo(this.target, dt) < S.rad + 0.6) {
          if (this.state === 'food') {
            this.state = 'eat';
            this.st = 5;
            if (this.food) {
              this.food.parent && this.food.parent.remove(this.food);
              this.food = null;
            }
            Audio.sfx('munch', this.pos, 1.5, 12);
          } else {
            this.state = 'idle';
            this.st = 2 + this.rnd() * 5;
          }
        }
        break;
      case 'eat':
        this.st -= dt;
        if (this.st < 0) {
          this.state = 'idle';
          this.st = 1;
          this.roar();
        }
        break;
      case 'hunt': {
        // escaped: chase the closest living thing, otherwise stomp towards the plaza
        let prey = null, pd = 30;
        const pp = Player.vehicle ? null : Player.pos;
        if (pp) {
          const d = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
          if (d < pd) {
            pd = d;
            prey = { x: pp.x, z: pp.z, player: true };
          }
        }
        if (!prey || pd > 18)
          for (const n of NPCs) {
            if (n.knockT > 0 || n.inVehicle || n.fixed) continue;
            const d = Math.hypot(n.pos.x - this.pos.x, n.pos.z - this.pos.z);
            if (d < Math.min(20, pd * 0.8)) {
              pd = d;
              prey = { x: n.pos.x, z: n.pos.z, npc: n };
            }
          }
        if (!prey) {
          if (!this.target || Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z) < 6) {
            const route = Places.dinoRoute;
            this.ri = Math.max(1, (this.ri || 1) + (this.target ? 1 : 0));
            if (this.ri >= route.length) this.ri = route.length - 4;
            const w = route[this.ri];
            this.target = { x: w.x + (this.rnd() - 0.5) * 16, z: w.z + (this.rnd() - 0.5) * 16 };
          }
          want = S.run * 0.6;
          this.steerTo(this.target, dt);
        } else {
          want = S.run * (pd < 10 ? 1 : 0.85);
          this.steerTo(prey, dt);
          if (pd < S.rad + 1.4 && this.biteCD < 0) {
            this.biteCD = 1.6;
            this.attack = 0.6;
            Audio.sfx('roar', this.pos, 0.8, 10);
            if (prey.player) {
              Interact.hurtPlayer(S.dmg, { pos: this.pos });
              Player.vel.y = 5;
            } else if (prey.npc) {
              prey.npc.react({ type: 'carhit', x: this.pos.x, z: this.pos.z });
              prey.npc.knockT = 4;
            }
          }
        }
        if (this.rnd() < dt * 0.25) this.roar();
        if (this.rnd() < dt) NPCSys.broadcast({ type: 'dino', x: this.pos.x, z: this.pos.z, r: 32 });
        break;
      }
      case 'exit': {
        // leave the pen through the broken gate before hunting
        want = S.run * 0.7;
        const p = this.exitPts[0];
        if (this.steerTo(p, dt) < 2.2) {
          this.exitPts.shift();
          if (!this.exitPts.length) {
            this.state = 'hunt';
            this.ri = 1;
            this.target = null;
            this.roar();
          }
        }
        break;
      }
      case 'sleep':
        this.lie = Math.min(1, this.lie + dt * 0.8);
        break;
    }
    if (this.stun > 0) want = 0;
    this.speed = damp(this.speed, want, 3, dt);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let nx = this.pos.x + fx * this.speed * dt, nz = this.pos.z + fz * this.speed * dt;
    if (this.escaped && this.state !== 'exit') {
      // big dinos step over anything low (fences, barriers, benches)
      const res = Col.resolve(nx, nz, S.rad, this.kind === 'raptor' ? 0.2 : 1.45, S.hip * 1.5);
      if (res) {
        nx = res.x ?? nx;
        nz = res.z ?? nz;
      }
    }
    this.pos.x = nx;
    this.pos.z = nz;
    if (this.state !== 'sleep') this.lie = Math.max(0, this.lie - dt);
    // push the player out of the body
    const dx = Player.pos.x - this.pos.x, dz = Player.pos.z - this.pos.z, d = Math.hypot(dx, dz);
    if (!Player.vehicle && d < S.rad + 0.5 && d > 0.01 && Player.pos.y < S.hip * 1.6) {
      Player.pos.x = this.pos.x + (dx / d) * (S.rad + 0.5);
      Player.pos.z = this.pos.z + (dz / d) * (S.rad + 0.5);
    }
    // vehicle impacts
    if (this.escaped)
      for (const v of Vehicles) {
        const vd = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z);
        const sp = v.vel.length();
        if (vd < S.rad + v.radius * 0.8 && sp > 7 && this.stun <= 0) {
          this.stun = 2.5;
          this.hp--;
          v.vel.multiplyScalar(-0.35);
          Audio.sfx('crash', this.pos, 1.2, 10);
          Audio.sfx('roar', this.pos, 1, 20);
          FX.spark(this.pos.x, 1.5, this.pos.z, 20, 1.2);
          if (v.driver === Player) {
            Player.shake = 1;
            this.hitByPlayer = (this.hitByPlayer || 0) + 1;
            Bus.emit('dinoRam', {});
          }
        }
      }
    this.animate(dt);
  }
  steerTo(p, dt) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    const ty = Math.atan2(dx, dz);
    this.yaw = dampAngle(this.yaw, ty, this.escaped ? 3.5 : 1.6, dt);
    return Math.hypot(dx, dz);
  }
  animate(dt) {
    const m = this.m, S = this.S;
    this.phase += (this.speed / S.stride) * dt * TAU * 0.5;
    const run = clamp(this.speed / S.run, 0, 1), mv = clamp(this.speed / S.walk, 0, 1);
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    const bob = Math.abs(Math.sin(this.phase)) * 0.12 * S.hip * 0.3 * mv;
    m.hips.position.y = S.hip - bob - this.lie * S.hip * 0.72;
    m.hips.rotation.z = Math.sin(this.phase) * 0.04 * mv + this.lie * 0.5;
    m.hips.rotation.x = (S.biped ? 0.08 + run * 0.12 : 0) + (this.attack > 0 ? 0.15 : 0);
    if (this.attack > 0) this.attack -= dt;
    for (const L of m.legs) {
      const p = this.phase + L.phase;
      if (L.quad) {
        L.thigh.rotation.x = Math.sin(p) * 0.45 * mv;
        L.shin.rotation.x = Math.max(0, -Math.cos(p)) * 0.5 * mv;
      } else {
        L.thigh.rotation.x = Math.sin(p) * (0.55 + run * 0.35) * mv - 0.1;
        L.shin.rotation.x = -(0.25 + Math.max(0, Math.cos(p)) * 0.7 * mv);
        L.foot.rotation.x = 0.35 - L.shin.rotation.x - L.thigh.rotation.x;
      }
      if (this.lie > 0) L.thigh.rotation.x = lerpN(L.thigh.rotation.x, -1.2, this.lie);
    }
    // tail sway
    const sw = Math.sin(this.t * 1.4 + this.phase * 0.5) * (0.12 + mv * 0.1);
    m.tail.forEach((s, i) => {
      s.rotation.y = sw * (1 + i * 0.3);
      s.rotation.x = (S.biped ? -0.05 + i * 0.04 : 0.12) + Math.sin(this.t * 1.2 + i) * 0.02;
    });
    // head
    let pitch = 0, jaw = 0.05;
    if (this.state === 'graze' || this.state === 'eat') {
      pitch = S.biped ? 0.9 : 0.7;
      jaw = 0.15 + Math.abs(Math.sin(this.t * 6)) * 0.3;
    }
    if (this.roarT > 0.4) {
      pitch = -0.35;
      jaw = 0.75 * Math.min(1, (2.6 - this.roarT) * 3);
      m.head.rotation.z = Math.sin(this.t * 30) * 0.04;
    } else m.head.rotation.z = 0;
    if (this.attack > 0) {
      pitch = 0.4;
      jaw = 0.8;
    }
    this.headPitch = damp(this.headPitch, pitch, 5, dt);
    m.neck.rotation.x = (S.biped ? -0.35 : 0) + this.headPitch * 0.6;
    m.head.rotation.x = this.headPitch * 0.4 + Math.sin(this.t * 0.9) * 0.04;
    m.head.rotation.y = Math.sin(this.t * 0.4) * 0.25 * (1 - mv);
    m.jaw.rotation.x = damp(m.jaw.rotation.x, jaw, 12, dt);
    if (m.armL) {
      m.armL.rotation.x = Math.sin(this.t * 2) * 0.15;
      m.armR.rotation.x = Math.sin(this.t * 2 + 1) * 0.15;
    }
  }
}
const lerpN = (a, b, k) => a + (b - a) * k;

// ---------------------------------------------------------------- feeding
const Treats = [];
function throwMeat(d, from, byPlayer = true) {
  const m = itemMesh('meat');
  m.scale.setScalar(2.2);
  G.scene.add(m);
  const pen = d.pen;
  const a = Math.atan2(from.z - pen.z, from.x - pen.x) + (rng() - 0.5) * 0.4;
  const dest = { x: pen.x + Math.cos(a) * (pen.r - 6), z: pen.z + Math.sin(a) * (pen.r - 6) };
  Treats.push({ m, t: 0, from: { x: from.x, y: 1.6, z: from.z }, dest, d, byPlayer });
  Audio.sfx('swoosh', from, 0.8, 4);
}

// ---------------------------------------------------------------- escape event
registerEvent({
  name: 'dinoEscape',
  tier: 'exceptional',
  cooldown: 1100,
  weight: (c) => (c.t > 420 ? 0.9 : 0),
  at: () => Places.dino,
  maxDur: 150,
  start() {
    const rex = DinoList.find((d) => d.kind === 'rex');
    const raps = DinoList.filter((d) => d.kind === 'raptor');
    const useRaptors = rng() < 0.35;
    const runners = useRaptors ? raps : [rex];
    if (!runners.length || runners.some((d) => d.escaped)) return null;
    const pen = runners[0].pen;
    pen.gate.smash();
    Audio.sfx('crash', pen.gate, 1.5, 30);
    Audio.sfx('alarm', { x: 0, y: 5, z: -120 }, 1.2, 80);
    for (const d of runners) {
      const g = pen.gate;
      const ox = g.x - pen.x, oz = g.z - pen.z, ol = Math.hypot(ox, oz) || 1;
      d.exitPts = [{ x: g.x - (ox / ol) * 4, z: g.z - (oz / ol) * 4 }, { x: g.x + (ox / ol) * 9, z: g.z + (oz / ol) * 9 }];
      d.escaped = true;
      d.state = 'exit';
      d.hp = useRaptors ? 1 : 3;
      d.hitByPlayer = 0;
      d.ri = 0;
      d.target = { x: pen.gate.x, z: pen.gate.z };
      d.roar();
    }
    const label = useRaptors ? 'THE RAPTORS ARE LOOSE' : 'THE T-REX IS LOOSE';
    announce(`🦖 <b>${label}!</b> Dino World containment breach. Run. Or don't, we're not your mom.`, 0, 0, 1e9);
    UI.toast(`🦖 ${label}!`, 'Dino World containment breach', 4000);
    Bus.emit('dinoEscape', {});
    let staff = [], stage = 0;
    return {
      npcs: staff,
      update(dt, t) {
        // dino-park staff chase with tranquilizer rifles after a bit
        if (stage === 0 && t > 25) {
          stage = 1;
          staff = recruit(runners[0].pos.x, runners[0].pos.z, 200, 4, (q) => q.arch === 'staff' || q.arch === 'security');
          staff.forEach((q) => act(q, q.pos.x, q.pos.z, { anim: 'point', hold: 'bat', bark: 'security', barkRate: 0.1 }));
          announce('🚙 Dino World staff are on their way with tranquilizers.', 0, 0, 1e9);
        }
        if (stage === 1)
          for (const q of staff) {
            const d = runners[0];
            const dd = Math.hypot(q.pos.x - d.pos.x, q.pos.z - d.pos.z);
            if (dd > 10 && rng() < dt * 0.7) q.goto(d.pos.x + (q.id % 3) * 4 - 4, d.pos.z + 6);
          }
        // knockout conditions: time, or the player rams it enough
        for (const d of runners) {
          if (d.state === 'sleep') continue;
          if (d.hp <= 0 || t > 95 + (d.kind === 'raptor' ? 0 : 15)) {
            d.state = 'sleep';
            d.speed = 0;
            Audio.sfx('thud', d.pos, 1.5, 15);
            FX.dust(d.pos.x, 0.3, d.pos.z, 4);
            if (d.hitByPlayer >= d.hp + 1 || d.hp <= 0) {
              if (d.hitByPlayer) reward(150, 25, `Took down the ${d.S.name} with a vehicle. Absolute legend.`);
            }
          }
        }
        if (runners.every((d) => d.state === 'sleep')) {
          if (stage < 2) {
            stage = 2;
            this.sleepT = t;
            announce('💤 The ' + (useRaptors ? 'raptors are' : 'T-Rex is') + ' down. Crane truck incoming.', 0, 0, 1e9);
          }
          if (t - this.sleepT > 12) return true;
        }
        return false;
      },
      end() {
        for (const d of runners) {
          d.escaped = false;
          d.state = 'idle';
          d.lie = 0;
          d.stun = 0;
          const a = rng() * TAU;
          d.pos.set(d.pen.x + Math.cos(a) * 3, 0, d.pen.z + Math.sin(a) * 3);
          d.target = null;
        }
        pen.gate.repair();
        staff.forEach(release);
      },
    };
  },
});

// ---------------------------------------------------------------- system
export const Dinos = {
  list: DinoList,
  feed(from) {
    const rex = DinoList.find((d) => d.kind === 'rex');
    if (rex && !rex.escaped && rex.state !== 'sleep') throwMeat(rex, from, false);
    return rex;
  },
  init() {
    if (!Places.rexPen) return;
    Places.dinoRoute = [{ x: Places.rexPen.gate.x, z: Places.rexPen.gate.z }, { x: 0, z: -125 }, { x: 0, z: -95 }, { x: 0, z: -62 }, { x: 22, z: -48 }, { x: 24, z: -12 }, { x: 8, z: 12 }, { x: -16, z: 10 }, { x: -24, z: -12 }];
    new Dino('rex', Places.rexPen, 11);
    new Dino('trike', Places.trikePen, 21);
    new Dino('trike', Places.trikePen, 22);
    new Dino('stego', Places.trikePen, 23);
    for (let i = 0; i < 3; i++) new Dino('raptor', Places.raptorPen, 31 + i);
    const F = Places.rexFeed;
    interact({
      x: F.x, y: 1.4, z: F.z, r: 3,
      label: 'Feed the T-Rex ($5)',
      sub: 'Throw a whole slab of meat over the fence',
      act: () => {
        const rex = DinoList.find((d) => d.kind === 'rex');
        if (!rex || rex.escaped) return UI.feed('The T-Rex is... not in there right now.');
        if (!pay(5, 'meat slab')) return;
        throwMeat(rex, Player.pos);
      },
    });
    const tp = Places.trikePen;
    const tx = tp.x + Math.cos(tp.gateAngle + Math.PI) * (tp.r + 1.2), tz = tp.z + Math.sin(tp.gateAngle + Math.PI) * (tp.r + 1.2);
    interact({
      x: tx, y: 1.2, z: tz, r: 3,
      label: 'Pet the Triceratops',
      sub: 'It is mostly friendly',
      cond: () => DinoList.some((d) => d.kind === 'trike' && Math.hypot(d.pos.x - tx, d.pos.z - tz) < 7),
      act: () => {
        const d = DinoList.find((q) => q.kind === 'trike' && Math.hypot(q.pos.x - tx, q.pos.z - tz) < 7);
        d.state = 'idle';
        d.st = 4;
        d.yaw = Math.atan2(tx - d.pos.x, tz - d.pos.z);
        Audio.sfx('grunt', d.pos, 1.2, 8);
        reward(0, 2, 'Petted a Triceratops');
        Progress.stats.dinosFed++;
      },
    });
    // lure trikes to the fence sometimes for petting
    this.lureT = 0;
  },
  update(dt, t) {
    const cam = G.camera.position;
    for (const d of DinoList) {
      const dist = Math.hypot(d.pos.x - cam.x, d.pos.z - cam.z);
      d.m.root.visible = dist < 260;
      if (dist > 160 && !d.escaped) continue;
      d.update(dt, t);
    }
    for (let i = Treats.length - 1; i >= 0; i--) {
      const tr = Treats[i];
      tr.t += dt / 1.1;
      const k = Math.min(1, tr.t);
      tr.m.position.set(tr.from.x + (tr.dest.x - tr.from.x) * k, tr.from.y + Math.sin(k * Math.PI) * 6 * (1 - k * 0.15) - k * 1.4, tr.from.z + (tr.dest.z - tr.from.z) * k);
      tr.m.rotation.x += dt * 8;
      if (k >= 1) {
        Treats.splice(i, 1);
        tr.m.position.y = 0.15;
        Audio.sfx('thud', tr.m.position, 0.8, 6);
        const d = tr.d;
        d.state = 'food';
        d.target = tr.dest;
        d.food = tr.m;
        if (tr.byPlayer) {
          Progress.stats.dinosFed++;
          reward(0, 3, 'Fed the T-Rex. It looked you in the soul.');
        }
        for (const n of NPCSys.near(d.pos.x, d.pos.z, 30)) if (!n.fixed && n.rnd() < 0.4) n.reactAnim('cheer', 3);
      }
    }
    // trikes wander to visitors at the fence from time to time
    this.lureT -= dt;
    if (this.lureT < 0) {
      this.lureT = 25;
      const tp = Places.trikePen;
      const d = DinoList.find((q) => q.kind === 'trike' && q.state === 'idle');
      if (d && tp) {
        const a = tp.gateAngle + Math.PI;
        d.target = { x: tp.x + Math.cos(a) * (tp.r - 3.5), z: tp.z + Math.sin(a) * (tp.r - 3.5) };
        d.state = 'walk';
      }
    }
  },
};
