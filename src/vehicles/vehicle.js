// Arcade vehicle physics: grip/drift model, suspension visuals, ramps & airtime, collisions, water.
import * as THREE from 'three';
import { buildVehicleModel } from './models.js';
import { G, registerLight } from '../render/renderer.js';
import { Col } from '../world/collide.js';
import { heightOuter, inWater, WORLD_R } from '../world/ground.js';
import { clamp, lerp, angDiff, damp } from '../core/util.js';
import { Bus } from '../core/bus.js';

export const Vehicles = [];
const _v = new THREE.Vector3();

export class Vehicle {
  constructor(type, x, z, heading = 0, seed = 1, opts = {}) {
    const m = buildVehicleModel(type, seed);
    this.m = m;
    this.type = type;
    this.spec = m.spec;
    this.group = m.group;
    this.body = m.bodyGroup;
    this.wheels = m.wheels;
    this.pos = new THREE.Vector3(x, opts.y || 0, z);
    this.heading = heading;
    this.vel = new THREE.Vector2(0, 0);
    this.vy = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.rpm = 0;
    this.air = 0;
    this.pitch = 0;
    this.roll = 0;
    this.pitchVel = 0;
    this.airPitch = 0;
    this.susp = 0;
    this.suspV = 0;
    this.driver = null;
    this.damage = 0;
    this.spin = 0;
    this.lastHit = 0;
    this.honk = 0;
    this.name = opts.name || m.spec.name;
    this.home = { x, z, h: heading };
    this.radius = Math.max(m.spec.wid, m.spec.len) * 0.5;
    this.boat = !!m.spec.boat;
    this.inWater = false;
    this.headLights = [];
    this.airTime = 0;
    this.flips = 0;
    this.collider = null;
    // headlight spot comes from a small shared pool (see updateHeadlights)
    this.head = m.head && m.head.length ? m.head[0] : null;
    G.scene.add(this.group);
    Vehicles.push(this);
    this.sync();
  }
  get speed() {
    return this.vel.length();
  }
  get fwdSpeed() {
    return this.vel.x * Math.sin(this.heading) + this.vel.y * Math.cos(this.heading);
  }
  control(throttle, brake, steer, hand = false) {
    this.throttle = throttle;
    this.brake = brake;
    this.steerIn = steer;
    this.hand = hand;
  }
  groundAt(x, z, fromY) {
    let h = Col.heightAt(x, z, 1.2, fromY);
    const ho = heightOuter(x, z);
    return Math.max(h, ho);
  }
  update(dt) {
    const S = this.spec;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx; // right vector (x,z) -> facing +z, right = -x ... (consistent with lateral calc)
    let vf = this.vel.x * fx + this.vel.y * fz;
    let vs = this.vel.x * rx + this.vel.y * rz;
    const water = inWater(this.pos.x, this.pos.z);
    this.inWater = !!water;
    const grounded = this.air <= 0.0;
    const canDrive = this.boat ? this.inWater : !this.inWater || this.pos.y > 0.3;
    // steering
    const steerTarget = (this.steerIn || 0) * S.steer * (1 - clamp(Math.abs(vf) / (S.top * 1.6), 0, 0.55));
    this.steer = damp(this.steer, steerTarget, 8, dt);
    if (grounded && canDrive) {
      // engine
      const throttle = this.throttle || 0;
      const top = S.top * (this.damage > 80 ? 0.6 : 1);
      if (throttle > 0) {
        const k = 1 - clamp(vf / top, 0, 1) ** 2;
        vf += S.power * throttle * k * dt;
      } else if (throttle < 0) {
        if (vf > 1) vf -= S.power * 1.6 * -throttle * dt;
        else vf += S.power * 0.6 * throttle * (1 - clamp(-vf / (top * 0.35), 0, 1)) * dt;
      }
      if (this.brake) vf = damp(vf, 0, 4, dt);
      // rolling resistance / drag
      vf -= vf * (throttle === 0 ? 0.55 : 0.08) * dt;
      vf -= Math.sign(vf) * Math.min(Math.abs(vf), 0.4 * dt);
      // lateral grip
      const grip = this.hand ? 1.2 : S.grip;
      vs = damp(vs, 0, grip, dt);
      // yaw from steering (bicycle model)
      const wheelbase = S.len * 0.6;
      let yr = (vf * Math.tan(this.steer)) / wheelbase;
      if (this.hand) yr *= 1.35;
      this.yawRate = damp(this.yawRate, yr, this.boat ? 3 : 10, dt);
    } else if (!grounded) {
      this.yawRate *= 1 - dt * 0.5;
    } else {
      // stuck (car in water or boat on land): heavy damping
      vf = damp(vf, 0, this.boat ? 6 : 2.5, dt);
      vs = damp(vs, 0, 4, dt);
      this.yawRate = damp(this.yawRate, ((this.steerIn || 0) * vf) / 6, 4, dt);
      if (!this.boat && this.inWater && Math.random() < dt * 4) Bus.emit('splash', { x: this.pos.x, y: 0.2, z: this.pos.z, s: 0.6 });
    }
    if (this.boat && this.inWater) {
      // water drag + gentle bob
      vs = damp(vs, 0, S.grip, dt);
    }
    this.heading += this.yawRate * dt;
    const nfx = Math.sin(this.heading), nfz = Math.cos(this.heading);
    const nrx = nfz, nrz = -nfx;
    this.vel.set(nfx * vf + nrx * vs, nfz * vf + nrz * vs);
    // integrate
    const ox = this.pos.x, oz = this.pos.z;
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;
    // world boundary
    const r = Math.hypot(nx, nz);
    if (r > WORLD_R + 20) {
      nx *= (WORLD_R + 20) / r;
      nz *= (WORLD_R + 20) / r;
      this.vel.multiplyScalar(0.5);
    }
    // collisions: 3 circles along length
    const cr = S.wid * 0.5;
    let hitC = null;
    const off = S.len * 0.5 - cr;
    for (const k of [-1, 0, 1]) {
      const px = nx + nfx * off * k, pz = nz + nfz * off * k;
      const dir = (this._lastVf || 0) < 0 ? -cr : cr;
      const cy = Math.max(this.pos.y, this.groundAt(px, pz, this.pos.y + 0.8), this.groundAt(px + nfx * dir, pz + nfz * dir, this.pos.y + 0.8)) + 0.35;
      const res = Col.resolve(px, pz, cr, cy, S.hgt, this.ignoreTag);
      if (res.hit) {
        if (S.crush && res.hit.tag === 'crush' && this.speed > 3) {
          Bus.emit('crush', { col: res.hit, v: this });
          continue;
        }
        nx += res.x - px;
        nz += res.z - pz;
        hitC = res.hit;
        this._hit = res.hit;
      }
    }
    if (hitC) {
      const imp = this.speed;
      // bounce: reflect along movement correction
      const cx = nx - (this.pos.x + this.vel.x * dt), cz = nz - (this.pos.z + this.vel.y * dt);
      const cl = Math.hypot(cx, cz) || 1;
      const n = new THREE.Vector2(cx / cl, cz / cl);
      const vn = this.vel.dot(n);
      if (vn < 0) this.vel.addScaledVector(n, -vn * 1.35);
      this.vel.multiplyScalar(0.8);
      if (imp > 4 && performance.now() - this.lastHit > 300) {
        this.lastHit = performance.now();
        this.damage = Math.min(100, this.damage + imp * 0.8);
        Bus.emit('vehicleHit', { v: this, x: nx, y: this.pos.y + 0.8, z: nz, imp });
      }
    }
    this.pos.x = nx;
    this.pos.z = nz;
    // vertical: ground following with airtime off ramps
    const g = this.groundAt(nx, nz, this.pos.y + 0.6);
    if (this.boat) {
      this.pos.y = this.inWater ? 0.05 + Math.sin(performance.now() * 0.002 + this.home.x) * 0.05 : Math.max(g, this.pos.y);
      this.air = 0;
    } else if (this.pos.y > g + 0.08 && this.air >= 0) {
      // airborne
      this.vy -= 22 * dt;
      this.pos.y += this.vy * dt;
      this.air += dt;
      this.airTime += dt;
      this.airPitch += this.pitchVel * dt;
      if (this.pos.y <= g) {
        const impact = -this.vy;
        this.pos.y = g;
        this.vy = 0;
        this.suspV -= impact * 0.25;
        if (this.airTime > 0.5) Bus.emit('landing', { v: this, air: this.airTime, impact, x: nx, z: nz });
        this.air = 0;
        this.airTime = 0;
        this.pitchVel = 0;
        this.airPitch *= 0.3;
      }
    } else {
      const prevY = this.pos.y;
      this.pos.y = g;
      const gv = (g - prevY) / Math.max(dt, 1e-3);
      // detect leaving a ramp: ground ahead drops while we were rising
      const ahead = this.groundAt(nx + nfx * 1.2, nz + nfz * 1.2, this.pos.y + 0.6);
      if (gv > 0.5 && ahead < g - 0.3) {
        this.vy = gv * 1.0;
        this.pos.y += 0.1;
        this.air = 0.001;
        this.pitchVel = -0.25;
        Bus.emit('jump', { v: this });
      } else this.vy = 0;
      this.air = this.pos.y > g + 0.08 ? 0.001 : 0;
      if (this.pos.y > g + 0.08) this.air = 0.001;
    }
    // suspension & body attitude
    const accel = (vf - (this._lastVf || 0)) / Math.max(dt, 1e-3);
    this._lastVf = vf;
    this.suspV += (-this.susp * 120 - this.suspV * 12) * dt;
    this.susp += this.suspV * dt;
    const tgtPitch = clamp(-accel * 0.004 * (S.susp * 6 + 0.3), -0.12, 0.12);
    const tgtRoll = clamp(-this.yawRate * vf * 0.004 * (S.susp * 6 + 0.3), -0.15, 0.15) * (S.bike ? -2.5 : 1);
    this.pitch = damp(this.pitch, tgtPitch, 6, dt);
    if (this.air === 0 && !this.boat) {
      const gf = this.groundAt(nx + nfx * S.len * 0.45, nz + nfz * S.len * 0.45, this.pos.y + 0.8);
      const gb = this.groundAt(nx - nfx * S.len * 0.45, nz - nfz * S.len * 0.45, this.pos.y + 0.8);
      this.slope = damp(this.slope || 0, -Math.atan2(gf - gb, S.len * 0.9), 12, dt);
    } else this.slope = damp(this.slope || 0, 0, 1.5, dt);
    this.roll = damp(this.roll, tgtRoll, 6, dt);
    // engine
    const sp = Math.abs(vf);
    const gear = Math.floor(sp / (S.top / 4));
    this.rpm = damp(this.rpm, clamp(0.2 + ((sp % (S.top / 4)) / (S.top / 4)) * 0.7 + Math.abs(this.throttle || 0) * 0.15 + (this.air > 0 ? Math.abs(this.throttle) * 0.5 : 0), 0.15, 1.1) + (gear === 0 ? 0 : 0.05), 6, dt);
    if (!this.driver) this.rpm = damp(this.rpm, 0, 2, dt);
    this.spin += (vf * dt) / 0.45;
    this.sync(dt);
  }
  sync(dt = 0) {
    const g = this.group;
    // distance LOD: hide far vehicles, drop shadows past mid range
    const cam = G.camera.position;
    const cd = Math.hypot(this.pos.x - cam.x, this.pos.z - cam.z);
    g.visible = cd < 170;
    const sh = cd < 45;
    if (sh !== this._sh) {
      this._sh = sh;
      g.traverse((o) => o.isMesh && (o.castShadow = sh));
    }
    g.position.copy(this.pos);
    g.rotation.order = 'YXZ';
    g.rotation.y = this.heading;
    g.rotation.x = this.pitch + this.airPitch + (this.slope || 0);
    g.rotation.z = this.roll;
    this.body.position.y = this.susp * 0.6 + (this.boat ? 0 : 0);
    for (const w of this.wheels) {
      w.steer.rotation.y = w.isSteer ? this.steer * (w.z < 0 ? -0.6 : 1) : 0;
      w.spin.rotation.x = this.spin * (0.45 / w.r);
    }
  }
  remove() {
    G.scene.remove(this.group);
    // free the GPU buffers of this one-off model (materials are shared)
    this.group.traverse((o) => o.isMesh && !o.isSkinnedMesh && o.geometry.dispose());
    const i = Vehicles.indexOf(this);
    if (i >= 0) Vehicles.splice(i, 1);
  }
}

export function spawnVehicle(type, x, z, heading, seed, opts) {
  const v = new Vehicle(type, x, z, heading, seed, opts);
  for (const w of v.wheels) w.isSteer = w.st || (v.spec.fourWS && w.z < 0);
  return v;
}

// Assign the pooled headlight spots to the nearest driven vehicles at night (player's first).
const _hv = new THREE.Vector3();
export function updateHeadlights(playerVehicle) {
  const spots = G.spots;
  if (!spots) return;
  let list = [];
  if (G.night > 0.3) {
    const cam = G.camera.position;
    for (const v of Vehicles) {
      if (!v.head || !v.driver || !v.group.visible) continue;
      const d = v === playerVehicle ? -1 : Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z);
      if (d < 80) list.push([d, v]);
    }
    list.sort((a, b) => a[0] - b[0]);
  }
  for (let i = 0; i < spots.length; i++) {
    const sl = spots[i];
    const e = list[i];
    if (!e) {
      sl.intensity = 0;
      continue;
    }
    const v = e[1];
    v.group.updateMatrixWorld();
    sl.position.copy(_hv.set(0, v.head[1], v.head[2]).applyMatrix4(v.group.matrixWorld));
    sl.target.position.copy(_hv.set(0, 0, 14).applyMatrix4(v.group.matrixWorld));
    sl.target.updateMatrixWorld();
    sl.intensity = 60;
  }
}
