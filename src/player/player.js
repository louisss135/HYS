// First-person player controller: walking, sprint, jump, step-up, head-bob, vehicle seat & chase camera.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { Input } from '../core/input.js';
import { Settings } from '../core/settings.js';
import { Col } from '../world/collide.js';
import { heightOuter, inWater, WORLD_R } from '../world/ground.js';
import { clamp, lerp, damp, dampAngle } from '../core/util.js';
import { Bus } from '../core/bus.js';

export const Player = {
  pos: new THREE.Vector3(0, 0, 18),
  vel: new THREE.Vector3(),
  yaw: Math.PI,
  pitch: -0.05,
  onGround: true,
  eye: 1.68,
  bob: 0,
  bobAmt: 0,
  land: 0,
  roll: 0,
  radius: 0.35,
  vehicle: null,
  chase: false,
  swimming: false,
  stamina: 1,
  health: 100,
  drunk: 0,
  frozen: false, // during minigames
  sit: null, // {x,y,z,face}
  lookOverride: null,
  shake: 0,
  speedNow: 0,
  camYawOff: 0,
  stepAcc: 0,
  fwd: new THREE.Vector3(),
  update(dt) {
    const cam = G.camera;
    // mouse look
    const sens = 0.0022 * Settings.sensitivity;
    if (Input.locked && !this.lookLock) {
      this.yaw -= Input.mouseDX * sens;
      this.pitch -= Input.mouseDY * sens * (Settings.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.45, 1.45);
    }
    if (this.vehicle) return this.updateVehicleCam(dt);
    if (this.sit) {
      this.pos.set(this.sit.x, this.sit.y, this.sit.z);
      this.vel.set(0, 0, 0);
      this.applyCam(dt, 1.12, 0);
      return;
    }
    // movement
    const f = (Input.down('KeyW') ? 1 : 0) - (Input.down('KeyS') ? 1 : 0);
    const s = (Input.down('KeyD') ? 1 : 0) - (Input.down('KeyA') ? 1 : 0);
    const sprint = Input.down('ShiftLeft') || Input.down('ShiftRight');
    const water = inWater(this.pos.x, this.pos.z);
    this.swimming = !!water && this.pos.y < 0.3;
    let speed = this.swimming ? 2.6 : sprint && this.stamina > 0.05 ? 7.6 : 4.3;
    if (this.drunk > 0.5) speed *= 0.85;
    if (this.frozen) speed = 0;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = fx * f + rx * s, mz = fz * f + rz * s;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) {
      mx /= ml;
      mz /= ml;
    }
    // drunk stagger
    if (this.drunk > 0.3) {
      const t = performance.now() / 1000;
      const k = (this.drunk - 0.3) * 0.6;
      mx += Math.sin(t * 1.3) * k * (ml > 0 ? 1 : 0.3);
      mz += Math.cos(t * 1.1) * k * (ml > 0 ? 1 : 0.3);
    }
    const accel = this.onGround ? 14 : 3;
    this.vel.x = damp(this.vel.x, mx * speed, accel, dt);
    this.vel.z = damp(this.vel.z, mz * speed, accel, dt);
    if (sprint && ml > 0 && !this.swimming) this.stamina = Math.max(0, this.stamina - dt * 0.12);
    else this.stamina = Math.min(1, this.stamina + dt * 0.2);
    // jump / gravity
    if (this.onGround && Input.hit('Space') && !this.frozen && !this.swimming) {
      this.vel.y = 5.6;
      this.onGround = false;
      Bus.emit('playerJump', {});
    }
    if (this.swimming) {
      this.vel.y = damp(this.vel.y, (-0.35 - this.pos.y) * 3, 6, dt);
    } else this.vel.y -= 20 * dt;
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    let ny = this.pos.y + this.vel.y * dt;
    const res = Col.resolve(nx, nz, this.radius, this.pos.y + 0.35, 1.5);
    nx = res.x;
    nz = res.z;
    // world bounds
    const r = Math.hypot(nx, nz);
    if (r > WORLD_R) {
      nx *= WORLD_R / r;
      nz *= WORLD_R / r;
    }
    const ground = Math.max(Col.heightAt(nx, nz, 0.55, this.pos.y), heightOuter(nx, nz));
    if (this.swimming) {
      ny = Math.max(ny, -0.9);
      this.onGround = false;
      if (!inWater(nx, nz)) {
        ny = Math.max(ny, ground);
      }
    } else if (ny <= ground) {
      if (!this.onGround && this.vel.y < -6) {
        this.land = Math.min(0.25, -this.vel.y * 0.02);
        Bus.emit('playerLand', { v: -this.vel.y });
      }
      ny = ground;
      this.vel.y = 0;
      this.onGround = true;
    } else if (ny > ground + 0.05) this.onGround = false;
    // step smoothing
    if (this.onGround && ground > this.pos.y && ground - this.pos.y < 0.6) ny = lerp(this.pos.y, ground, Math.min(1, dt * 18));
    this.pos.set(nx, ny, nz);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.speedNow = hs;
    // head bob
    if (this.onGround && hs > 0.5) {
      this.bob += dt * hs * 1.9;
      this.bobAmt = damp(this.bobAmt, Math.min(1, hs / 7), 8, dt);
      this.stepAcc += hs * dt;
      if (this.stepAcc > (sprint ? 0.95 : 0.75)) {
        this.stepAcc = 0;
        Bus.emit('footstep', { x: nx, z: nz, run: sprint });
      }
    } else this.bobAmt = damp(this.bobAmt, 0, 6, dt);
    this.roll = damp(this.roll, -s * 0.012 * (hs / 5), 6, dt);
    this.land = damp(this.land, 0, 8, dt);
    const eye = this.swimming ? 0.35 : this.eye;
    this.applyCam(dt, eye, 1);
  },
  applyCam(dt, eye, bobK) {
    const cam = G.camera;
    const by = Math.sin(this.bob * 2) * 0.045 * this.bobAmt * bobK;
    const bx = Math.cos(this.bob) * 0.03 * this.bobAmt * bobK;
    this.shake = Math.max(0, this.shake - dt * 2);
    const sh = this.shake * this.shake;
    const t = performance.now() / 1000;
    cam.position.set(this.pos.x + Math.cos(this.yaw) * bx, this.pos.y + eye + by - this.land, this.pos.z - Math.sin(this.yaw) * bx);
    cam.position.x += (Math.random() - 0.5) * sh * 0.3;
    cam.position.y += (Math.random() - 0.5) * sh * 0.3;
    let roll = this.roll + (this.drunk > 0.2 ? Math.sin(t * 0.9) * 0.05 * this.drunk : 0);
    cam.rotation.set(this.pitch + (this.drunk > 0.2 ? Math.sin(t * 0.7) * 0.03 * this.drunk : 0), this.yaw, roll);
    this.fwd.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  },
  updateVehicleCam(dt) {
    const v = this.vehicle;
    const cam = G.camera;
    const seat = v.m.seat;
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    if (!this.chase) {
      // first person in seat: yaw relative to vehicle
      this.pitch = clamp(this.pitch, -0.9, 0.7);
      const lx = seat.x, ly = seat.y + 0.78, lz = seat.z + (v.spec.ride ? 0.15 : 0);
      const p = new THREE.Vector3(lx, ly, lz).applyEuler(new THREE.Euler(v.group.rotation.x, v.heading, v.group.rotation.z, 'YXZ'));
      cam.position.set(v.pos.x + p.x, v.pos.y + p.y + v.body.position.y, v.pos.z + p.z);
      // look direction: vehicle forward is +z (heading), camera default looks -z, so add PI
      const relYaw = this.yaw;
      cam.rotation.set(this.pitch + v.group.rotation.x * 0.6, v.heading + Math.PI + relYaw, v.group.rotation.z * 0.6);
      // recenter look slowly when driving fast
      if (Math.abs(Input.mouseDX) < 0.5 && v.speed > 6) this.yaw = damp(this.yaw, 0, 1.2, dt);
    } else {
      const cc = v.spec.cam;
      const back = -cc[2], up = cc[1];
      this.camYawOff = damp(this.camYawOff, 0, 2, dt);
      const yaw = v.heading + this.yaw;
      const tx = v.pos.x - Math.sin(yaw) * back, tz = v.pos.z - Math.cos(yaw) * back;
      const ty = v.pos.y + up - this.pitch * 3;
      if (!this._chaseInit) {
        cam.position.set(tx, ty, tz);
        this._chaseInit = true;
      }
      cam.position.x = damp(cam.position.x, tx, 8, dt);
      cam.position.y = damp(cam.position.y, Math.max(ty, heightOuter(tx, tz) + 0.8), 8, dt);
      cam.position.z = damp(cam.position.z, tz, 8, dt);
      cam.lookAt(v.pos.x, v.pos.y + 1.4, v.pos.z);
    }
    this.pos.copy(v.pos);
    this.shake = Math.max(0, this.shake - dt * 2);
    if (this.shake > 0) {
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.2;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.2;
    }
    const sp = v.speed;
    const targetFov = Settings.fov + clamp(sp - 10, 0, 30) * 0.5;
    if (Math.abs(cam.fov - targetFov) > 0.1) {
      cam.fov = damp(cam.fov, targetFov, 3, dt);
      cam.updateProjectionMatrix();
    }
  },
  resetFov() {
    G.camera.fov = Settings.fov;
    G.camera.updateProjectionMatrix();
  },
};
