// First-person arms viewmodel: holds items, procedural animations (drink, smoke, eat, punch, throw, swing, steer).
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { geo, Builder } from '../render/geo.js';
import { mat } from '../render/textures.js';
import { itemMesh } from '../chars/items.js';
import { FX } from '../fx/particles.js';
import { clamp, lerp, damp } from '../core/util.js';
import { Player } from './player.js';

const SKIN = 0xd29a74, SLEEVE = 0x1a1412;

function buildArm(side) {
  const b = new Builder();
  const v = mat('vc');
  // forearm with leather jacket sleeve and cuff, forearm skin with tattoo band
  b.add(v, geo.cyl(0.055, 0.06, 0.34, 10, { rx: Math.PI / 2, z: 0.26, color: SLEEVE }));
  b.add(v, geo.cyl(0.062, 0.062, 0.05, 10, { rx: Math.PI / 2, z: 0.1, color: 0x2a1e18 }));
  b.add(v, geo.cyl(0.045, 0.052, 0.12, 10, { rx: Math.PI / 2, z: 0.03, color: SKIN }));
  b.add(v, geo.cyl(0.047, 0.047, 0.04, 10, { rx: Math.PI / 2, z: 0.04, color: 0x2a3a50 }));
  // hand: palm + fingers (curled) + thumb
  b.add(v, geo.rbox(0.085, 0.04, 0.1, 0.018, { z: -0.07, color: SKIN }));
  for (let i = 0; i < 4; i++) {
    b.add(v, geo.rbox(0.019, 0.022, 0.05, 0.008, { x: -0.03 + i * 0.02, y: -0.012, z: -0.13, rx: 0.6, color: SKIN }));
    b.add(v, geo.rbox(0.018, 0.02, 0.035, 0.008, { x: -0.03 + i * 0.02, y: -0.035, z: -0.145, rx: 1.6, color: SKIN }));
  }
  b.add(v, geo.rbox(0.022, 0.022, 0.06, 0.008, { x: side * 0.045, y: -0.012, z: -0.09, ry: side * 0.6, rz: side * 0.5, color: SKIN }));
  // ring
  b.add(mat('chrome'), geo.torus(0.012, 0.004, 4, 8, Math.PI * 2, { x: 0.0, y: -0.012, z: -0.115, ry: Math.PI / 2, color: 0xd8b040 }));
  const g = b.toGroup({ cast: false, receive: false });
  const pivot = new THREE.Group();
  pivot.add(g);
  const grip = new THREE.Group();
  grip.position.set(0, -0.035, -0.11);
  pivot.add(grip);
  return { pivot, grip };
}

const REST_R = new THREE.Vector3(0.24, -0.24, -0.42);
const REST_L = new THREE.Vector3(-0.26, -0.26, -0.44);

export const Hands = {
  root: null,
  R: null,
  L: null,
  item: null,
  itemId: null,
  anim: null,
  t: 0,
  sway: new THREE.Vector2(),
  visible: false,
  init() {
    this.root = new THREE.Group();
    G.camera.add(this.root);
    this.R = buildArm(-1);
    this.L = buildArm(1);
    this.root.add(this.R.pivot, this.L.pivot);
    this.R.pivot.position.copy(REST_R);
    this.L.pivot.position.copy(REST_L);
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.renderOrder = 10;
      }
    });
    this.setVisible(false);
  },
  setVisible(v) {
    this.visible = v;
    if (this.root) this.root.visible = v;
  },
  hold(id) {
    if (this.itemId === id) return;
    if (this.item) this.R.grip.remove(this.item);
    this.item = null;
    this.itemId = id;
    if (!id) return;
    const m = itemMesh(id);
    if (!m) return;
    m.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.renderOrder = 10;
      }
    });
    if (id === 'cigar' || id === 'cig') m.rotation.set(0, Math.PI / 2 + 0.3, 0);
    if (id === 'bat' || id === 'wrench') m.rotation.set(-0.6, 0, 0);
    if (id === 'burger' || id === 'hotdog' || id === 'meat') m.position.set(0, 0.03, -0.02);
    this.R.grip.add(m);
    this.item = m;
  },
  busy() {
    return !!this.anim;
  },
  play(name, done) {
    if (this.anim) return false;
    this.anim = { name, t: 0, done, dur: { drink: 2.4, smoke: 3.0, eat: 2.2, punchR: 0.4, punchL: 0.4, throw: 0.55, swing: 0.55, use: 0.6, wave: 1.2, cheer: 1.6, grab: 0.5 }[name] || 1 };
    return true;
  },
  update(dt, t) {
    if (!this.visible) return;
    const inCar = !!Player.vehicle;
    this.root.visible = !(inCar && Player.chase);
    // sway from mouse & movement
    const sp = Player.speedNow || 0;
    const bob = Math.sin(Player.bob * 2) * 0.012 * Player.bobAmt, bobx = Math.cos(Player.bob) * 0.012 * Player.bobAmt;
    const R = this.R.pivot, L = this.L.pivot;
    let rp = REST_R.clone(), lp = REST_L.clone();
    let rr = new THREE.Euler(0, 0, 0), lr = new THREE.Euler(0, 0, 0);
    const hasItem = !!this.itemId;
    // left hand hidden down unless used
    lp.y -= 0.12;
    if (!hasItem) rp.y -= 0.1;
    if (inCar) {
      // hands on the wheel / bars
      const s = Player.vehicle.steer * 1.2;
      rp.set(0.2, -0.28 + s * 0.05, -0.48);
      lp.set(-0.2, -0.28 - s * 0.05, -0.48);
      rr.set(0.4, 0, -0.3 + s);
      lr.set(0.4, 0, 0.3 + s);
    }
    const a = this.anim;
    if (a) {
      a.t += dt;
      const k = clamp(a.t / a.dur, 0, 1);
      const bell = Math.sin(k * Math.PI);
      switch (a.name) {
        case 'drink': {
          const up = clamp(k * 3, 0, 1) * clamp((1 - k) * 3.5, 0, 1);
          rp.lerp(new THREE.Vector3(0.06, -0.08, -0.22), up);
          rr.x += up * 1.7;
          rr.z -= up * 0.4;
          if (up > 0.95 && Math.random() < 0.2) Player.pitch += 0;
          break;
        }
        case 'smoke': {
          const up = clamp(k * 4, 0, 1) * clamp((0.55 - k) * 6, 0, 1);
          rp.lerp(new THREE.Vector3(0.04, -0.11, -0.2), up);
          rr.x += up * 0.5;
          rr.y += up * 0.6;
          if (k > 0.6 && !a.exhaled) {
            a.exhaled = true;
            const cam = G.camera;
            const f = new THREE.Vector3(0, -0.05, -1).applyQuaternion(cam.quaternion);
            FX.exhale(cam.position.x + f.x * 0.25, cam.position.y - 0.1, cam.position.z + f.z * 0.25, f.x, f.z);
          }
          break;
        }
        case 'eat': {
          const up = clamp(k * 3, 0, 1) * clamp((1 - k) * 3, 0, 1);
          rp.lerp(new THREE.Vector3(0.02, -0.12, -0.2), up);
          rr.x += up * 0.3;
          if (this.item) this.item.position.y = 0.03 + Math.sin(a.t * 18) * 0.008 * up;
          break;
        }
        case 'punchR':
          rp.lerp(new THREE.Vector3(0.08, -0.12, -0.75), bell);
          rr.x += bell * 0.2;
          break;
        case 'punchL':
          lp.set(-0.26, -0.26, -0.44);
          lp.lerp(new THREE.Vector3(-0.06, -0.12, -0.75), bell);
          break;
        case 'throw': {
          const back = clamp(k * 3, 0, 1) * (1 - clamp((k - 0.35) * 4, 0, 1));
          const fwd = clamp((k - 0.35) * 3, 0, 1) * (1 - clamp((k - 0.8) * 5, 0, 1));
          rp.add(new THREE.Vector3(0.1 * back - 0.05 * fwd, 0.25 * back, 0.2 * back - 0.35 * fwd));
          rr.x += -1.2 * back + 0.8 * fwd;
          break;
        }
        case 'swing': {
          rp.add(new THREE.Vector3(-0.3 * bell, 0.15 * bell, -0.2 * bell));
          rr.z += bell * 1.2;
          rr.x -= bell * 0.6;
          break;
        }
        case 'cheer':
          rp.lerp(new THREE.Vector3(0.25, 0.18 + Math.sin(a.t * 14) * 0.05, -0.5), bell);
          rr.x += bell * 1.4;
          lp.lerp(new THREE.Vector3(-0.25, 0.18 + Math.cos(a.t * 14) * 0.05, -0.5), bell);
          lr.x += bell * 1.4;
          break;
        case 'grab':
        case 'use':
          rp.lerp(new THREE.Vector3(0.1, -0.15, -0.6), bell);
          break;
        case 'wave':
          rp.lerp(new THREE.Vector3(0.25, 0.1, -0.5), bell);
          rr.z += Math.sin(a.t * 14) * 0.4 * bell;
          rr.x += bell * 1.2;
          break;
      }
      if (a.t >= a.dur) {
        this.anim = null;
        if (a.done) a.done();
      }
    }
    // mouse sway
    this.sway.x = damp(this.sway.x, -clamp(window.__mdx || 0, -30, 30) * 0.0006, 10, dt);
    rp.x += bobx + this.sway.x;
    rp.y += bob;
    lp.x += bobx + this.sway.x;
    lp.y += bob;
    R.position.lerp(rp, 1 - Math.exp(-18 * dt));
    L.position.lerp(lp, 1 - Math.exp(-18 * dt));
    R.rotation.x = damp(R.rotation.x, rr.x, 14, dt);
    R.rotation.y = damp(R.rotation.y, rr.y, 14, dt);
    R.rotation.z = damp(R.rotation.z, rr.z, 14, dt);
    L.rotation.x = damp(L.rotation.x, lr.x, 14, dt);
    L.rotation.y = damp(L.rotation.y, lr.y, 14, dt);
    L.rotation.z = damp(L.rotation.z, lr.z, 14, dt);
    // smoking item: tip glow particles
    if ((this.itemId === 'cig' || this.itemId === 'cigar') && Math.random() < dt * 3) {
      const p = new THREE.Vector3(0.0, 0, 0.1);
      this.item.localToWorld(p);
      FX.exhale(p.x, p.y, p.z, 0, 0);
    }
  },
};
