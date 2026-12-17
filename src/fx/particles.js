// GPU point-sprite particle systems (additive: fire/sparks/fireworks; alpha: smoke/dust/splash) + emitters.
import * as THREE from 'three';
import { G, quality } from '../render/renderer.js';
import { rng, clamp } from '../core/util.js';
import { Settings } from '../core/settings.js';

function spriteTex(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (kind === 'soft') {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  } else {
    // puffy smoke
    for (let i = 0; i < 14; i++) {
      const px = 32 + (Math.random() - 0.5) * 26, py = 32 + (Math.random() - 0.5) * 26, r = 10 + Math.random() * 12;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
    }
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

const vert = `
  attribute float size; attribute vec4 pcolor; attribute float rot;
  varying vec4 vC; varying float vR;
  uniform float scale;
  #include <fog_pars_vertex>
  void main(){
    vC = pcolor; vR = rot;
    vec4 mvPosition = modelViewMatrix * vec4(position,1.0);
    gl_PointSize = size * scale / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const frag = `
  uniform sampler2D tex; varying vec4 vC; varying float vR;
  #include <common>
  #include <fog_pars_fragment>
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vR), s = sin(vR);
    p = vec2(c*p.x - s*p.y, s*p.x + c*p.y) + 0.5;
    vec4 t = texture2D(tex, p);
    gl_FragColor = vec4(vC.rgb * t.rgb, vC.a * t.a);
    if (gl_FragColor.a < 0.003) discard;
    #include <fog_fragment>
  }`;

class System {
  constructor(cap, additive, tex) {
    this.cap = cap;
    this.n = 0;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.c0 = new Float32Array(cap * 4);
    this.c1 = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.max = new Float32Array(cap);
    this.rot = new Float32Array(cap);
    this.rotV = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('pcolor', this.aCol);
    g.setAttribute('size', this.aSize);
    g.setAttribute('rot', this.aRot);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tex: { value: tex }, scale: { value: 600 } }]),
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    G.scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav = 0, drag = 0, rotV = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = 0;
    this.max[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    for (let k = 0; k < 4; k++) {
      this.c0[i * 4 + k] = c0[k];
      this.c1[i * 4 + k] = c1[k];
    }
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.rot[i] = Math.random() * 6.28;
    this.rotV[i] = rotV * (Math.random() - 0.5);
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.max[i]) {
        // swap-remove
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[j * 3 + k];
            this.vel[i * 3 + k] = this.vel[j * 3 + k];
          }
          for (let k = 0; k < 4; k++) {
            this.c0[i * 4 + k] = this.c0[j * 4 + k];
            this.c1[i * 4 + k] = this.c1[j * 4 + k];
          }
          this.life[i] = this.life[j]; this.max[i] = this.max[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
          this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]; this.rot[i] = this.rot[j]; this.rotV[i] = this.rotV[j];
        }
        continue;
      }
      const t = this.life[i] / this.max[i];
      const d = 1 - this.drag[i] * dt;
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02 && this.grav[i] > 0) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.3;
        this.vel[i * 3] *= 0.6;
        this.vel[i * 3 + 2] *= 0.6;
      }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const fadeIn = Math.min(1, t * 8);
      for (let k = 0; k < 4; k++) this.col[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * t;
      this.col[i * 4 + 3] *= fadeIn;
      this.rot[i] += this.rotV[i] * dt;
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = true;
    this.mat.uniforms.scale.value = G.renderer.domElement.height * 0.5 / Math.tan((G.camera.fov * Math.PI) / 360);
  }
}

let ADD, ALPHA;
export const FX = {
  emitters: [],
  init() {
    const q = Settings.quality;
    const k = q === 'low' ? 0.4 : q === 'medium' ? 0.7 : 1;
    ADD = new System(Math.floor(5000 * k), true, spriteTex('soft'));
    ALPHA = new System(Math.floor(3000 * k), false, spriteTex('smoke'));
  },
  density() {
    const q = Settings.quality;
    return q === 'low' ? 0.35 : q === 'medium' ? 0.65 : q === 'ultra' ? 1.2 : 1;
  },
  // persistent emitter
  emitter(type, x, y, z, s = 1, extra = {}) {
    const e = { type, x, y, z, s, acc: 0, on: true, ...extra };
    this.emitters.push(e);
    return e;
  },
  removeEmitter(e) {
    const i = this.emitters.indexOf(e);
    if (i >= 0) this.emitters.splice(i, 1);
  },
  fire(x, y, z, s = 1) {
    const r = rng;
    ADD.spawn(x + (r() - 0.5) * 0.5 * s, y + r() * 0.2 * s, z + (r() - 0.5) * 0.5 * s, (r() - 0.5) * 0.3, (1.2 + r() * 1.4) * Math.sqrt(s), (r() - 0.5) * 0.3, 0.5 + r() * 0.5, 0.9 * s, 0.25 * s, [1.0, 0.55, 0.15, 0.9], [0.9, 0.12, 0.02, 0], -0.5, 0.5, 2);
    if (r() < 0.3) ADD.spawn(x, y + 0.2 * s, z, (r() - 0.5) * 0.2, 1.0 * s, (r() - 0.5) * 0.2, 0.4, 0.6 * s, 0.2 * s, [1, 0.9, 0.5, 0.8], [1, 0.4, 0.1, 0], 0, 0.2, 0);
    if (r() < 0.12) ADD.spawn(x, y + 0.3 * s, z, (r() - 0.5) * 1.5, 2.5 + r() * 2.5, (r() - 0.5) * 1.5, 1.2 + r(), 0.08, 0.03, [1, 0.7, 0.2, 1], [1, 0.2, 0, 0], 1.5, 0.6, 0);
  },
  smoke(x, y, z, s = 1, dark = 0) {
    const r = rng;
    const c = 0.55 - dark * 0.4;
    ALPHA.spawn(x + (r() - 0.5) * 0.4 * s, y, z + (r() - 0.5) * 0.4 * s, (r() - 0.5) * 0.4 + 0.25, 0.8 + r() * 0.6, (r() - 0.5) * 0.4, 3 + r() * 2.5, 0.6 * s, 3.2 * s, [c, c, c, 0.32], [c + 0.1, c + 0.1, c + 0.1, 0], -0.05, 0.3, 0.6);
  },
  dust(x, y, z, s = 1, col = [0.62, 0.5, 0.36]) {
    const r = rng;
    ALPHA.spawn(x + (r() - 0.5) * s, y, z + (r() - 0.5) * s, (r() - 0.5) * 2 * s, 0.4 + r() * 0.8, (r() - 0.5) * 2 * s, 1.5 + r() * 1.5, 0.8 * s, 3.5 * s, [...col, 0.4], [...col, 0], 0, 1.2, 0.5);
  },
  spark(x, y, z, n = 10, s = 1) {
    const r = rng;
    for (let i = 0; i < n; i++) ADD.spawn(x, y, z, (r() - 0.5) * 8 * s, r() * 5 * s, (r() - 0.5) * 8 * s, 0.4 + r() * 0.5, 0.12, 0.04, [1, 0.85, 0.4, 1], [1, 0.3, 0.05, 0], 9, 0.8, 0);
  },
  explosion(x, y, z, s = 1) {
    const r = rng;
    const d = this.density();
    for (let i = 0; i < 40 * d * s; i++) {
      const a = r() * 6.28, b = r() * 1.5, v = (4 + r() * 8) * s;
      ADD.spawn(x, y, z, Math.cos(a) * Math.cos(b) * v, Math.sin(b) * v + 2, Math.sin(a) * Math.cos(b) * v, 0.5 + r() * 0.6, (2.5 + r() * 2) * s, 0.4 * s, [1, 0.75, 0.3, 1], [0.9, 0.15, 0.02, 0], 2, 2.5, 1);
    }
    for (let i = 0; i < 25 * d * s; i++) {
      const a = r() * 6.28, v = (1 + r() * 3) * s;
      ALPHA.spawn(x + (r() - 0.5) * 2 * s, y + r() * 2 * s, z + (r() - 0.5) * 2 * s, Math.cos(a) * v, 1.5 + r() * 2.5, Math.sin(a) * v, 3 + r() * 3, 2.5 * s, 7 * s, [0.18, 0.15, 0.13, 0.6], [0.35, 0.33, 0.32, 0], -0.2, 0.6, 0.4);
    }
    this.spark(x, y, z, 30 * d * s, 2 * s);
  },
  firework(x, y, z, color = [1, 0.4, 0.8], s = 1) {
    const r = rng;
    const d = this.density();
    const n = 90 * d * s;
    const c2 = [r(), r(), r()];
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, a = r() * 6.28, v = 9 + r() * 3;
      const k = Math.sqrt(1 - u * u);
      const cc = i % 3 === 0 ? c2 : color;
      ADD.spawn(x, y, z, Math.cos(a) * k * v, u * v, Math.sin(a) * k * v, 1.4 + r() * 0.8, 0.45, 0.12, [cc[0], cc[1], cc[2], 1], [cc[0], cc[1] * 0.5, cc[2] * 0.4, 0], 3.5, 1.6, 0);
    }
    ADD.spawn(x, y, z, 0, 0, 0, 0.25, 14 * s, 18 * s, [1, 1, 1, 0.8], [color[0], color[1], color[2], 0], 0, 0, 0);
  },
  trail(x, y, z) {
    ADD.spawn(x, y, z, (rng() - 0.5) * 0.4, -1, (rng() - 0.5) * 0.4, 0.5, 0.3, 0.05, [1, 0.8, 0.4, 1], [1, 0.3, 0, 0], 1, 0, 0);
  },
  splash(x, y, z, s = 1) {
    const r = rng;
    for (let i = 0; i < 18 * s; i++) ALPHA.spawn(x, y, z, (r() - 0.5) * 3 * s, 2 + r() * 3 * s, (r() - 0.5) * 3 * s, 0.8 + r() * 0.5, 0.25 * s, 0.6 * s, [0.85, 0.95, 1, 0.7], [0.8, 0.9, 1, 0], 9, 0.5, 0);
  },
  exhale(x, y, z, dx, dz) {
    for (let i = 0; i < 6; i++) ALPHA.spawn(x, y, z, dx * 0.8 + (rng() - 0.5) * 0.2, 0.2 + rng() * 0.2, dz * 0.8 + (rng() - 0.5) * 0.2, 2 + rng(), 0.08, 0.8, [0.85, 0.85, 0.85, 0.35], [0.9, 0.9, 0.9, 0], -0.05, 1.5, 0.5);
  },
  confetti(x, y, z, n = 60) {
    const cols = [[1, 0.2, 0.2], [1, 0.85, 0.1], [0.2, 0.6, 1], [0.3, 1, 0.4], [1, 0.3, 0.9]];
    for (let i = 0; i < n; i++) {
      const c = cols[i % cols.length];
      ADD.spawn(x, y, z, (rng() - 0.5) * 6, 3 + rng() * 5, (rng() - 0.5) * 6, 2.5 + rng(), 0.14, 0.12, [c[0], c[1], c[2], 1], [c[0], c[1], c[2], 0.6], 2.5, 1.2, 8);
    }
  },
  update(dt, camPos) {
    const d = this.density();
    for (const e of this.emitters) {
      if (!e.on) continue;
      const dist = Math.hypot(e.x - camPos.x, e.z - camPos.z);
      if (dist > 160) continue;
      const lod = dist < 40 ? 1 : dist < 90 ? 0.5 : 0.25;
      const rate = (e.type === 'fire' ? 26 * e.s : e.type === 'smoke' ? 3 * e.s : e.type === 'steam' ? 2 : 4) * d * lod;
      e.acc += rate * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        if (e.type === 'fire') {
          this.fire(e.x, e.y, e.z, e.s);
          if (rng() < 0.15) this.smoke(e.x, e.y + e.s * 1.2, e.z, e.s * 0.7, 0.4);
        } else if (e.type === 'smoke') this.smoke(e.x, e.y, e.z, e.s, e.dark || 0);
        else if (e.type === 'dust') this.dust(e.x, e.y, e.z, e.s);
      }
    }
    ADD.update(dt);
    ALPHA.update(dt);
  },
};
