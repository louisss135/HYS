// Prop library: each builder returns { b: Builder, col: [...], lights: [...], spots: [...], dyn: [...] } in local space.
import * as THREE from 'three';
import { geo, Builder, mtx, Static, groundAO, setColor } from '../render/geo.js';
import { mat, signTexture } from '../render/textures.js';
import { G, registerLight } from '../render/renderer.js';
import { Col } from './collide.js';
import { makeRng, TAU } from '../core/util.js';

const V = () => mat('vc');
const VS = () => mat('vcShiny');
const W = () => mat('wood');
const M = () => mat('metal');

export const Spots = []; // activity spots registered by props (used by NPC AI)
export const Interactables = []; // player-interactable things
export const Anims = []; // animated dynamic objects (update(dt,t))

const P = {};

P.picnicTable = () => {
  const b = new Builder();
  const w = W();
  b.add(w, geo.box(2.2, 0.08, 0.9, { y: 0.76 }));
  for (const z of [-0.65, 0.65]) b.add(w, geo.box(2.2, 0.06, 0.3, { y: 0.45, z }));
  for (const x of [-0.85, 0.85]) {
    b.add(w, geo.box(0.08, 0.95, 0.08, { x, y: 0.4, z: 0.35, rx: 0.45 }));
    b.add(w, geo.box(0.08, 0.95, 0.08, { x, y: 0.4, z: -0.35, rx: -0.45 }));
    b.add(w, geo.box(0.08, 0.06, 1.6, { x, y: 0.42 }));
  }
  const spots = [];
  for (const z of [-0.65, 0.65]) for (const x of [-0.55, 0.55]) spots.push({ x, z: z * 1.0, face: z < 0 ? 0 : Math.PI, type: 'seat', anim: 'sitDrink', y: 0.45 });
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 1.1, hd: 0.8, h: 0.8 }], spots };
};

P.barStool = () => {
  const b = new Builder();
  b.add(VS(), geo.cyl(0.2, 0.2, 0.08, 14, { y: 0.78, color: 0xa01818 }));
  b.add(M(), geo.cyl(0.03, 0.03, 0.75, 8, { y: 0.4, color: 0xbbbbbb }));
  b.add(M(), geo.cyl(0.22, 0.22, 0.03, 12, { y: 0.02, color: 0x888888 }));
  b.add(M(), geo.torus(0.17, 0.012, 4, 14, TAU, { y: 0.3, rx: Math.PI / 2, color: 0xaaaaaa }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.2, h: 0.8 }] };
};

P.chair = () => {
  const b = new Builder();
  const w = W();
  b.add(w, geo.box(0.46, 0.05, 0.46, { y: 0.46 }));
  b.add(w, geo.box(0.46, 0.5, 0.05, { y: 0.72, z: -0.21 }));
  for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) b.add(w, geo.box(0.05, 0.46, 0.05, { x, y: 0.23, z }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.25, h: 0.5 }], spots: [{ x: 0, z: 0.05, face: 0, type: 'seat', anim: 'sitDrink', y: 0.47 }] };
};

P.roundTable = () => {
  const b = new Builder();
  b.add(W(), geo.cyl(0.55, 0.55, 0.05, 16, { y: 0.75 }));
  b.add(M(), geo.cyl(0.05, 0.05, 0.72, 8, { y: 0.37, color: 0x333333 }));
  b.add(M(), geo.cyl(0.3, 0.3, 0.04, 12, { y: 0.02, color: 0x333333 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.55, h: 0.8 }] };
};

P.umbrellaTable = (o = {}) => {
  const r = P.roundTable();
  const c = o.color ?? 0xd02020;
  r.b.add(M(), geo.cyl(0.025, 0.025, 2.4, 6, { y: 1.2, color: 0xdddddd }));
  const cone = new THREE.ConeGeometry(1.6, 0.6, 8, 1, true);
  r.b.add(mat('fabric'), geo.cone(1.6, 0.55, 8, { y: 2.3, color: c }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    r.b.add(mat('fabric'), geo.box(0.06, 0.56, 0.02, { x: Math.cos(a) * 0.8, y: 2.3, z: Math.sin(a) * 0.8, ry: -a, rz: 1.2, color: 0xf6f0e0 }));
  }
  r.spots = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    const ch = P.chair();
    const x = Math.cos(a) * 1.0, z = Math.sin(a) * 1.0;
    ch.b.toStatic && null;
    r.sub = r.sub || [];
    r.sub.push({ name: 'chair', x, z, ry: -a - Math.PI / 2 });
  }
  return r;
};

P.barrel = (o = {}) => {
  const b = new Builder();
  const c = o.color ?? 0x2a5a8a;
  const g = geo.lathe([[0, 0], [0.29, 0], [0.31, 0.15], [0.33, 0.45], [0.31, 0.75], [0.29, 0.9], [0, 0.9]], 16, { color: c });
  b.add(M(), g);
  for (const y of [0.15, 0.75]) b.add(M(), geo.torus(0.315, 0.015, 4, 16, TAU, { y, rx: Math.PI / 2, color: 0x555555 }));
  if (o.fire) {
    // burn barrel
    b.add(V(), geo.cyl(0.27, 0.27, 0.02, 12, { y: 0.88, color: 0x1a0a04 }));
  }
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.33, h: 0.9 }], lights: o.fire ? [{ x: 0, y: 1.3, z: 0, color: 0xff7a20, i: 1.2, r: 10, f: 0.35 }] : [], fx: o.fire ? [{ type: 'fire', x: 0, y: 0.95, z: 0, s: 0.45 }] : [] };
};

P.woodBarrel = () => {
  const b = new Builder();
  b.add(W(), geo.lathe([[0, 0], [0.3, 0], [0.36, 0.2], [0.38, 0.5], [0.36, 0.8], [0.3, 1.0], [0, 1.0]], 16));
  for (const y of [0.12, 0.88]) b.add(M(), geo.torus(0.33, 0.016, 4, 16, TAU, { y, rx: Math.PI / 2, color: 0x333333 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.38, h: 1 }] };
};

P.keg = () => {
  const b = new Builder();
  b.add(mat('chrome'), geo.lathe([[0, 0], [0.2, 0], [0.22, 0.05], [0.22, 0.55], [0.2, 0.6], [0, 0.6]], 16, { color: 0xcccccc }));
  b.add(M(), geo.cyl(0.04, 0.04, 0.08, 8, { y: 0.64, color: 0x222222 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.22, h: 0.6 }] };
};

P.crate = (o = {}) => {
  const b = new Builder();
  const s = o.s || 0.8;
  b.add(W(), geo.box(s, s, s, { y: s / 2, uv: 1 }));
  for (const sx of [-1, 1]) b.add(W(), geo.box(s * 1.02, s * 0.12, 0.04, { y: s / 2, z: (sx * s) / 2, rz: 0.78, color: 0x8a6a4a }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: s / 2, hd: s / 2, h: s }] };
};

P.hay = () => {
  const b = new Builder();
  b.add(V(), geo.rbox(1.2, 0.5, 0.6, 0.08, { y: 0.25, color: 0xd8b860 }));
  b.add(V(), geo.box(1.22, 0.02, 0.62, { y: 0.15, color: 0x8a6a2a }));
  b.add(V(), geo.box(1.22, 0.02, 0.62, { y: 0.35, color: 0x8a6a2a }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.6, hd: 0.3, h: 0.5 }], spots: [{ x: 0, z: 0, face: 0, type: 'seat', anim: 'sitDrink', y: 0.5 }] };
};

P.tires = (o = {}) => {
  const b = new Builder();
  const n = o.n || 4;
  for (let i = 0; i < n; i++) b.add(mat('rubber'), geo.torus(0.38, 0.14, 8, 16, TAU, { y: 0.14 + i * 0.27, rx: Math.PI / 2, rz: i * 0.3, color: 0x161616 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.52, h: n * 0.27 }] };
};

P.trash = () => {
  const b = new Builder();
  b.add(M(), geo.cyl(0.3, 0.27, 0.9, 12, { y: 0.45, color: 0x3a5a3a }));
  b.add(M(), geo.cyl(0.33, 0.33, 0.06, 12, { y: 0.92, color: 0x2a4a2a }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.32, h: 0.95 }] };
};

P.dumpster = () => {
  const b = new Builder();
  b.add(M(), geo.box(2.0, 1.2, 1.2, { y: 0.7, color: 0x2a6a3a }));
  b.add(M(), geo.box(2.05, 0.08, 1.3, { y: 1.33, rx: -0.15, z: -0.05, color: 0x1a4a2a }));
  b.add(V(), geo.box(1.9, 0.12, 1.1, { y: 0.07, color: 0x111111 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 1.0, hd: 0.6, h: 1.4 }] };
};

P.lamp = (o = {}) => {
  const b = new Builder();
  b.add(M(), geo.cyl(0.06, 0.09, 5.2, 8, { y: 2.6, color: 0x2a2a2a }));
  b.add(M(), geo.box(1.3, 0.08, 0.08, { x: 0.6, y: 5.1, color: 0x2a2a2a }));
  b.add(M(), geo.cyl(0.08, 0.28, 0.25, 10, { x: 1.2, y: 4.95, color: 0x2a2a2a }));
  b.add(mat('emissive', { color: 0xffd8a0, intensity: 4 }), geo.cyl(0.22, 0.22, 0.03, 10, { x: 1.2, y: 4.82 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.12, h: 5 }], lights: [{ x: 1.2, y: 4.6, z: 0, color: 0xffc888, i: 1.6, r: 16 }] };
};

P.stringLights = (o = {}) => {
  // between (0,0) and (o.dx,o.dz) with poles
  const b = new Builder();
  const dx = o.dx || 10, dz = o.dz || 0;
  const len = Math.hypot(dx, dz);
  const h = o.h || 4;
  for (const [x, z] of [[0, 0], [dx, dz]]) if (!o.noPoles) b.add(W(), geo.cyl(0.07, 0.09, h, 8, { x, y: h / 2, z }));
  const n = Math.max(4, Math.floor(len / 0.8));
  const colors = o.colors || [0xffd070, 0xff5030, 0x40e0ff, 0x70ff60, 0xff40c0];
  const lights = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const sag = Math.sin(t * Math.PI) * (o.sag ?? 0.7);
    const x = dx * t, z = dz * t, y = h - 0.1 - sag;
    if (i < n) {
      const t2 = (i + 1) / n;
      const x2 = dx * t2, z2 = dz * t2, y2 = h - 0.1 - Math.sin(t2 * Math.PI) * (o.sag ?? 0.7);
      const L = Math.hypot(x2 - x, y2 - y, z2 - z);
      const wire = geo.cyl(0.008, 0.008, L, 3, { color: 0x111111 });
      wire.lookAt && null;
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x, y, z), new THREE.Vector3(x2, y2, z2), new THREE.Vector3(0, 1, 0));
      wire.rotateX(Math.PI / 2);
      wire.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(m)));
      wire.translate((x + x2) / 2, (y + y2) / 2, (z + z2) / 2);
      b.add(V(), wire);
    }
    const c = colors[i % colors.length];
    b.add(mat('emissive', { color: c, intensity: 5 }), geo.sphere(0.06, 6, 5, { x, y: y - 0.08, z }));
    if (i % 4 === 2) lights.push({ x, y: y - 0.3, z, color: c, i: 0.5, r: 7 });
  }
  return { b, col: o.noPoles ? [] : [{ t: 'c', x: 0, z: 0, r: 0.1, h }, { t: 'c', x: dx, z: dz, r: 0.1, h }], lights };
};

P.fence = (o = {}) => {
  // wooden ranch fence along +x for length
  const b = new Builder();
  const len = o.len || 6;
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= n; i++) b.add(W(), geo.box(0.14, 1.3, 0.14, { x: (i / n) * len, y: 0.65 }));
  for (const y of [0.45, 0.95]) b.add(W(), geo.box(len, 0.14, 0.05, { x: len / 2, y, z: 0.08 }));
  return { b, col: [{ t: 'b', x: len / 2, z: 0, hw: len / 2, hd: 0.12, h: 1.3 }] };
};

P.metalFence = (o = {}) => {
  const b = new Builder();
  const len = o.len || 6, h = o.h || 2.4;
  const n = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= n; i++) b.add(M(), geo.cyl(0.05, 0.05, h, 6, { x: (i / n) * len, y: h / 2, color: 0x777777 }));
  b.add(M(), geo.cyl(0.03, 0.03, len, 6, { x: len / 2, y: h - 0.05, rz: Math.PI / 2, color: 0x777777 }));
  // chain-link mesh as semi-transparent plane
  b.add(chainMat(), geo.plane(len, h - 0.1, { x: len / 2, y: h / 2 }));
  return { b, col: [{ t: 'b', x: len / 2, z: 0, hw: len / 2, hd: 0.08, h }] };
};
let _chain = null;
function chainMat() {
  if (_chain) return _chain;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.strokeStyle = '#bbb';
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64);
  x.moveTo(32, -32); x.lineTo(96, 32); x.moveTo(-32, 32); x.lineTo(32, 96);
  x.moveTo(32, 96); x.lineTo(96, 32); x.moveTo(-32, 32); x.lineTo(32, -32);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  _chain = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5, vertexColors: true });
  // world-ish uv: plane uv 0..1 -> scale in onBeforeCompile is overkill; use repeat on large default
  t.repeat.set(12, 6);
  return _chain;
}

P.barrier = (o = {}) => {
  // concrete jersey barrier
  const b = new Builder();
  const len = o.len || 3;
  b.add(mat('concrete'), geo.extrude([[-0.3, 0], [0.3, 0], [0.12, 0.35], [0.1, 0.8], [-0.1, 0.8], [-0.12, 0.35]], len, { ry: Math.PI / 2, x: 0, color: o.color ?? 0xffffff }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: len / 2, hd: 0.3, h: 0.8 }] };
};

P.tree = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 1);
  const h = o.h || r.range(5, 8);
  b.add(V(), geo.cyl(0.18, 0.3, h * 0.6, 7, { y: h * 0.3, color: 0x5a3e28 }));
  const leaf = o.dry ? 0x6a7a2a : 0x3a6a24;
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU, d = r.range(0.6, 1.6);
    const g = geo.sphere(r.range(1.3, 2.0), 7, 5, { x: Math.cos(a) * d, y: h * 0.62 + r.range(0, h * 0.35), z: Math.sin(a) * d, color: leaf });
    setColor(g, leaf, (x, y) => 0.75 + (y - h * 0.5) * 0.06 + r() * 0.15);
    b.add(V(), g);
  }
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.35, h }] };
};

P.pine = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 2);
  const h = o.h || r.range(7, 12);
  b.add(V(), geo.cyl(0.15, 0.28, h * 0.4, 6, { y: h * 0.2, color: 0x4a3020 }));
  for (let i = 0; i < 4; i++) {
    const g = geo.cone(h * (0.32 - i * 0.06), h * 0.35, 8, { y: h * (0.35 + i * 0.17), color: 0x1e4a26, ry: r() });
    setColor(g, 0x24502a, (x, y) => 0.7 + r() * 0.25);
    b.add(V(), g);
  }
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.3, h }] };
};

P.palm = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 3);
  const h = o.h || r.range(6, 9);
  const lean = r.range(-0.25, 0.25);
  let x = 0, y = 0;
  for (let i = 0; i < 8; i++) {
    const g = geo.cyl(0.16 - i * 0.008, 0.19 - i * 0.008, h / 8 + 0.05, 7, { x: x, y: y + h / 16, rz: -lean, color: i % 2 ? 0x8a6a48 : 0x7a5a3a });
    b.add(V(), g);
    x += Math.sin(lean) * (h / 8) * (1 + i * 0.1);
    y += h / 8;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + r() * 0.3;
    const leaf = geo.box(2.6, 0.04, 0.5, { color: 0x3a7a28 });
    const pos = leaf.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const lx = pos.getX(k) + 1.3;
      pos.setX(k, lx);
      pos.setY(k, pos.getY(k) - lx * lx * 0.12);
      pos.setZ(k, pos.getZ(k) * (1 - lx / 3));
    }
    leaf.rotateZ(0.25);
    leaf.rotateY(a);
    leaf.translate(x, y, 0);
    b.add(V(), leaf);
  }
  b.add(V(), geo.sphere(0.25, 6, 5, { x, y: y - 0.1, color: 0x5a4a20 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.25, h }] };
};

P.bush = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 4);
  for (let i = 0; i < 4; i++) b.add(V(), geo.sphere(r.range(0.5, 0.9), 7, 5, { x: r.range(-0.6, 0.6), y: 0.4, z: r.range(-0.6, 0.6), sy: 0.75, color: r.pick([0x3a6a24, 0x4a7a2a, 0x2e5a20]) }));
  return { b, col: [] };
};

P.rock = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 5);
  const s = o.s || r.range(0.5, 1.5);
  const g = new THREE.IcosahedronGeometry(s, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + r() * 0.4;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  b.add(mat('concrete'), geo.box(0, 0, 0) && (g.translate(0, s * 0.3, 0), g));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: s * 0.85, h: s }] };
};

P.bonfire = () => {
  const b = new Builder();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    b.add(mat('concrete'), geo.sphere(0.32, 6, 5, { x: Math.cos(a) * 1.3, y: 0.15, z: Math.sin(a) * 1.3, sy: 0.6, color: 0x8a8a8a }));
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    b.add(V(), geo.cyl(0.11, 0.13, 1.7, 7, { x: Math.cos(a) * 0.3, y: 0.55, z: Math.sin(a) * 0.3, rz: Math.cos(a) * 0.55, rx: -Math.sin(a) * 0.55, color: 0x3a2414 }));
  }
  b.add(V(), geo.cyl(0.9, 1.0, 0.06, 14, { y: 0.03, color: 0x1a1008 }));
  const spots = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    spots.push({ x: Math.cos(a) * 3.2, z: Math.sin(a) * 3.2, face: Math.atan2(-Math.cos(a), -Math.sin(a)), type: 'stand', anim: ['drink', 'talk', 'dance', 'laugh', 'idle', 'smoke'][i % 6], group: 'bonfire' });
  }
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 1.5, h: 0.6 }], lights: [{ x: 0, y: 1.8, z: 0, color: 0xff7a20, i: 3.5, r: 20, f: 0.3, always: true }], fx: [{ type: 'fire', x: 0, y: 0.3, z: 0, s: 1.6 }], spots };
};

P.grill = () => {
  const b = new Builder();
  b.add(M(), geo.sphere(0.4, 12, 6, { y: 0.85, sy: 0.6, color: 0x1a1a1a }));
  b.add(M(), geo.cyl(0.42, 0.42, 0.03, 12, { y: 0.88, color: 0x444444 }));
  for (const a of [0, 2.1, 4.2]) b.add(M(), geo.cyl(0.02, 0.02, 0.8, 5, { x: Math.cos(a) * 0.25, y: 0.4, z: Math.sin(a) * 0.25, color: 0x1a1a1a }));
  for (let i = -3; i <= 3; i++) b.add(V(), geo.box(0.18, 0.04, 0.1, { x: i * 0.09, y: 0.91, color: i % 2 ? 0x6a2a10 : 0x8a3a18 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.45, h: 1 }], fx: [{ type: 'smoke', x: 0, y: 1.0, z: 0, s: 0.4 }], lights: [{ x: 0, y: 1.2, z: 0, color: 0xff5010, i: 0.5, r: 4, f: 0.3 }], spots: [{ x: 0, z: 0.75, face: Math.PI, type: 'work', anim: 'grill', hold: 'spatula' }] };
};

P.speaker = (o = {}) => {
  const b = new Builder();
  const h = o.h || 1.6;
  b.add(V(), geo.box(0.9, h, 0.7, { y: h / 2, color: 0x141414 }));
  const n = Math.max(1, Math.floor(h / 0.75));
  for (let i = 0; i < n; i++) {
    b.add(V(), geo.cyl(0.3, 0.3, 0.04, 16, { y: 0.4 + i * 0.75, z: 0.36, rx: Math.PI / 2, color: 0x2a2a2a }));
    b.add(V(), geo.cyl(0.1, 0.1, 0.06, 10, { y: 0.4 + i * 0.75, z: 0.37, rx: Math.PI / 2, color: 0x555555 }));
  }
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.45, hd: 0.35, h }] };
};

P.foodTruck = (o = {}) => {
  const b = new Builder();
  const c = o.color ?? 0xe8a020;
  const sh = VS();
  b.add(sh, geo.rbox(6.2, 2.6, 2.4, 0.15, { y: 1.9, color: c }));
  b.add(sh, geo.rbox(1.8, 1.8, 2.3, 0.2, { x: 3.7, y: 1.5, color: c }));
  b.add(mat('glass'), geo.box(0.1, 0.8, 2.0, { x: 4.62, y: 1.95, rz: -0.3 }));
  b.add(V(), geo.box(6.3, 0.3, 2.42, { y: 0.75, color: 0x222222 }));
  // serving window (on +z side)
  b.add(V(), geo.box(3.2, 1.1, 0.05, { x: -0.4, y: 2.1, z: 1.21, color: 0x1a1008 }));
  b.add(V(), geo.box(3.4, 0.08, 0.6, { x: -0.4, y: 1.55, z: 1.45, color: 0xbbbbbb }));
  // awning
  b.add(mat('fabric'), geo.box(3.6, 0.05, 1.3, { x: -0.4, y: 2.95, z: 1.75, rx: 0.25, color: o.awning ?? 0xd02020 }));
  for (let i = 0; i < 6; i++) b.add(mat('fabric'), geo.box(0.3, 0.05, 1.31, { x: -2.0 + i * 0.6, y: 2.951, z: 1.751, rx: 0.25, color: 0xf6f0e0 }));
  // wheels
  for (const x of [-2.0, 2.6]) for (const z of [-1.1, 1.1]) b.add(mat('rubber'), geo.cyl(0.45, 0.45, 0.3, 14, { x, y: 0.45, z, rx: Math.PI / 2 }));
  // roof sign
  const spots = [{ x: -0.4, z: 2.4, face: Math.PI, type: 'queue', anim: 'idle' }, { x: -1.4, z: 3.2, face: Math.PI, type: 'queue', anim: 'talk' }, { x: 0.8, z: 3.0, face: Math.PI, type: 'queue', anim: 'idle' }, { x: -0.4, z: 0.5, face: 0, type: 'work', anim: 'talk', staff: true }];
  return { b, col: [{ t: 'b', x: 0.4, z: 0, hw: 3.7, hd: 1.25, h: 3.2 }], spots, sign: o.sign ? { text: o.sign, x: -0.4, y: 3.6, z: 0, w: 4, h: 0.9, ry: 0 } : null, lights: [{ x: -0.4, y: 2.6, z: 2.0, color: 0xffd8a0, i: 1.0, r: 8 }] };
};

P.armTable = () => {
  const b = new Builder();
  b.add(W(), geo.box(1.0, 0.06, 0.7, { y: 1.05 }));
  b.add(W(), geo.box(0.5, 1.0, 0.4, { y: 0.52, color: 0x9a7a5a }));
  b.add(V(), geo.cyl(0.05, 0.05, 0.12, 8, { x: 0.38, y: 1.12, color: 0xd02020 }));
  b.add(V(), geo.cyl(0.05, 0.05, 0.12, 8, { x: -0.38, y: 1.12, color: 0x2040d0 }));
  b.add(V(), geo.box(0.16, 0.02, 0.16, { y: 1.09, color: 0x6a1a1a }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.5, hd: 0.35, h: 1.1 }] };
};

P.poolTable = () => {
  const b = new Builder();
  b.add(W(), geo.box(2.6, 0.2, 1.5, { y: 0.78, color: 0x6a3a1a }));
  b.add(V(), geo.box(2.3, 0.04, 1.2, { y: 0.88, color: 0x1a6a3a }));
  for (const x of [-1.15, 1.15]) b.add(W(), geo.box(0.12, 0.14, 1.5, { x, y: 0.93, color: 0x4a2a12 }));
  for (const z of [-0.69, 0.69]) b.add(W(), geo.box(2.6, 0.14, 0.12, { y: 0.93, z, color: 0x4a2a12 }));
  for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.6]) b.add(W(), geo.box(0.16, 0.7, 0.16, { x, y: 0.35, z, color: 0x4a2a12 }));
  const r = makeRng(9);
  const cols = [0xf0c020, 0x2040d0, 0xd02020, 0x6a2090, 0xf07020, 0x208040, 0x8a1a1a, 0x111111];
  for (let i = 0; i < 9; i++) b.add(VS(), geo.sphere(0.03, 8, 6, { x: r.range(-0.9, 0.9), y: 0.93, z: r.range(-0.45, 0.45), color: i === 0 ? 0xf6f6f0 : cols[i % cols.length] }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 1.3, hd: 0.75, h: 1 }], spots: [{ x: 1.7, z: 0.3, face: -Math.PI / 2, type: 'play', anim: 'lean', hold: 'cue' }, { x: -1.7, z: -0.3, face: Math.PI / 2, type: 'play', anim: 'idle', hold: 'cue' }] };
};

P.dartBoard = () => {
  const b = new Builder();
  b.add(W(), geo.box(0.8, 0.8, 0.05, { y: 1.73, color: 0x3a2212 }));
  const rings = [[0.23, 0x111111], [0.2, 0xf0e8d0], [0.14, 0x111111], [0.1, 0xd02020], [0.05, 0x20a040], [0.02, 0xd02020]];
  rings.forEach(([r, c], i) => b.add(V(), geo.cyl(r, r, 0.02, 20, { y: 1.73, z: 0.03 + i * 0.004, rx: Math.PI / 2, color: c })));
  return { b, col: [] };
};

P.jukebox = () => {
  const b = new Builder();
  b.add(VS(), geo.rbox(0.9, 1.4, 0.6, 0.1, { y: 0.7, color: 0x8a1a1a }));
  b.add(VS(), geo.cyl(0.45, 0.45, 0.6, 16, { y: 1.4, rx: Math.PI / 2, color: 0x8a1a1a, sx: 1, sy: 1 }));
  b.add(mat('emissive', { color: 0xff8a20, intensity: 3 }), geo.box(0.7, 0.5, 0.02, { y: 1.0, z: 0.31 }));
  b.add(mat('emissive', { color: 0x40d0ff, intensity: 4 }), geo.torus(0.38, 0.03, 4, 20, Math.PI, { y: 1.4, z: 0.3 }));
  b.add(mat('chrome'), geo.box(0.6, 0.2, 0.02, { y: 0.45, z: 0.31, color: 0xdddddd }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.45, hd: 0.3, h: 1.8 }], lights: [{ x: 0, y: 1.2, z: 0.6, color: 0xff8a40, i: 0.6, r: 5, always: true }] };
};

P.vending = (o = {}) => {
  const b = new Builder();
  const c = o.color ?? 0xd02020;
  b.add(VS(), geo.box(1.0, 1.95, 0.8, { y: 0.98, color: c }));
  b.add(mat('emissive', { color: 0xf6f0ff, intensity: 1.5 }), geo.box(0.62, 1.3, 0.02, { x: -0.12, y: 1.15, z: 0.41 }));
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) b.add(V(), geo.cyl(0.05, 0.05, 0.14, 8, { x: -0.34 + k * 0.15, y: 0.7 + r * 0.3, z: 0.36, color: [0xd02020, 0x2050d0, 0xf0c020, 0x20a040][(r + k) % 4] }));
  b.add(V(), geo.box(0.16, 0.5, 0.02, { x: 0.36, y: 1.2, z: 0.41, color: 0x222222 }));
  b.add(V(), geo.box(0.6, 0.18, 0.05, { x: -0.12, y: 0.25, z: 0.41, color: 0x111111 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.5, hd: 0.4, h: 2 }], lights: [{ x: 0, y: 1.2, z: 0.8, color: 0xe0e8ff, i: 0.5, r: 4, always: true }] };
};

P.arcade = (o = {}) => {
  const b = new Builder();
  const c = o.color ?? 0x2a1a6a;
  b.add(VS(), geo.box(0.75, 1.8, 0.8, { y: 0.9, color: c }));
  b.add(V(), geo.box(0.7, 0.55, 0.3, { y: 1.35, z: 0.3, rx: -0.25, color: 0x050505 }));
  b.add(V(), geo.box(0.75, 0.12, 0.45, { y: 0.98, z: 0.4, rx: 0.1, color: 0x111111 }));
  b.add(mat('emissive', { color: o.marquee ?? 0xff40a0, intensity: 3 }), geo.box(0.7, 0.2, 0.05, { y: 1.75, z: 0.38 }));
  for (const [x, cc] of [[-0.15, 0xd02020], [0.05, 0xf0c020], [0.15, 0x20a0f0]]) b.add(VS(), geo.cyl(0.025, 0.025, 0.04, 8, { x, y: 1.06, z: 0.45, color: cc }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.38, hd: 0.4, h: 1.9 }], screen: { x: 0, y: 1.36, z: 0.46, w: 0.58, h: 0.44, rx: -0.25 } };
};

P.weights = () => {
  const b = new Builder();
  b.add(M(), geo.box(1.4, 0.08, 0.4, { y: 0.45, color: 0x222222 }));
  for (const x of [-0.6, 0.6]) b.add(M(), geo.box(0.06, 0.45, 0.35, { x, y: 0.22, color: 0x333333 }));
  b.add(M(), geo.cyl(0.02, 0.02, 1.8, 6, { y: 1.05, rz: Math.PI / 2, color: 0xbbbbbb }));
  for (const x of [-0.75, 0.75]) b.add(M(), geo.cyl(0.22, 0.22, 0.08, 14, { x, y: 1.05, rz: Math.PI / 2, color: 0x111111 }));
  for (const x of [-0.6, 0.6]) b.add(M(), geo.box(0.05, 1.1, 0.05, { x, y: 0.55, z: -0.15, color: 0x333333 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.9, hd: 0.3, h: 1.2 }], spots: [{ x: 0, z: 0.6, face: Math.PI, type: 'work', anim: 'lift' }] };
};

P.flag = (o = {}) => {
  const b = new Builder();
  const h = o.h || 8;
  b.add(M(), geo.cyl(0.06, 0.08, h, 8, { y: h / 2, color: 0xcccccc }));
  b.add(M(), geo.sphere(0.12, 8, 6, { y: h, color: 0xe0c040 }));
  // animated flag cloth as dynamic mesh
  const tex = signTexture([o.text || 'HELL YEAH'], { w: 512, h: 320, bg: o.bg || '#c81e1e', color: '#fff6d8', stroke: '#000', size: 110 });
  const g = new THREE.PlaneGeometry(2.4, 1.5, 16, 6);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }));
  m.castShadow = true;
  const base = g.attributes.position.array.slice();
  m.position.set(1.2, h - 0.85, 0);
  const anim = {
    seed: Math.random() * 10,
    update(dt, t) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3] + 1.2;
        p.setZ(i, Math.sin(t * 5 + x * 2.6 + this.seed) * 0.12 * x * 0.6);
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    },
  };
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.12, h }], dyn: [m], anims: [anim] };
};

P.carWreck = (o = {}) => {
  const b = new Builder();
  const r = makeRng(o.seed || 7);
  const c = o.color ?? r.pick([0x8a2a1a, 0x2a4a6a, 0x5a5a3a, 0x6a6a6a, 0xa08030]);
  const crush = o.crush ?? r.range(0.2, 0.7);
  const body = geo.rbox(4.2, 0.9, 1.8, 0.15, { y: 0.55, color: c });
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * 2.1 + r() * 0.3) * 0.08 * crush - (p.getY(i) > 0.7 ? crush * 0.2 : 0));
  body.computeVertexNormals();
  b.add(VS(), body);
  b.add(VS(), geo.rbox(2.0, 0.6 * (1 - crush * 0.7), 1.6, 0.1, { x: -0.3, y: 1.1 - crush * 0.2, color: c, rz: (r() - 0.5) * 0.2 * crush }));
  b.add(mat('glass'), geo.box(2.05, 0.4 * (1 - crush * 0.7), 1.5, { x: -0.3, y: 1.1 - crush * 0.2 }));
  for (const x of [-1.3, 1.3]) for (const z of [-0.85, 0.85]) b.add(mat('rubber'), geo.cyl(0.33, 0.33, 0.22, 12, { x, y: 0.33, z, rx: Math.PI / 2 }));
  // rust patches
  for (let i = 0; i < 5; i++) b.add(V(), geo.sphere(r.range(0.15, 0.35), 6, 4, { x: r.range(-1.8, 1.8), y: r.range(0.5, 0.9), z: r.sign() * 0.9, sz: 0.1, color: 0x6a3a1a }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 2.1, hd: 0.95, h: 1.3 }] };
};

P.dinoStatue = (o = {}) => {
  // big fibreglass T-rex statue built from shapes
  const b = new Builder();
  const c = o.color ?? 0x4a7a3a;
  const s = o.s || 1;
  const vs = VS();
  b.add(vs, geo.sphere(1.6 * s, 12, 10, { y: 3.4 * s, sx: 1.5, sy: 1.1, rz: 0.35, color: c }));
  b.add(vs, geo.cyl(0.55 * s, 0.9 * s, 2.0 * s, 10, { x: 1.6 * s, y: 4.6 * s, rz: -0.9, color: c }));
  b.add(vs, geo.rbox(1.9 * s, 0.9 * s, 0.95 * s, 0.25 * s, { x: 2.7 * s, y: 5.7 * s, color: c }));
  b.add(vs, geo.rbox(1.5 * s, 0.35 * s, 0.85 * s, 0.12 * s, { x: 2.9 * s, y: 5.1 * s, rz: -0.25, color: shadeC(c, 0.85) }));
  for (let i = 0; i < 6; i++) b.add(V(), geo.cone(0.06 * s, 0.18 * s, 4, { x: (2.3 + i * 0.25) * s, y: 5.27 * s, z: 0.4 * s, rx: Math.PI, color: 0xf6f0e0 }));
  b.add(V(), geo.sphere(0.12 * s, 8, 6, { x: 3.0 * s, y: 6.0 * s, z: 0.45 * s, color: 0xf0d020 }));
  b.add(V(), geo.sphere(0.12 * s, 8, 6, { x: 3.0 * s, y: 6.0 * s, z: -0.45 * s, color: 0xf0d020 }));
  b.add(vs, geo.cyl(0.25 * s, 0.7 * s, 4.5 * s, 10, { x: -3.2 * s, y: 2.6 * s, rz: 1.25, color: c }));
  for (const z of [-0.7, 0.7]) {
    b.add(vs, geo.cyl(0.45 * s, 0.6 * s, 2.0 * s, 8, { x: -0.1 * s, y: 2.2 * s, z: z * s, rz: 0.3, color: c }));
    b.add(vs, geo.cyl(0.3 * s, 0.4 * s, 1.8 * s, 8, { x: 0.15 * s, y: 0.9 * s, z: z * s, rz: -0.3, color: c }));
    b.add(vs, geo.rbox(1.0 * s, 0.3 * s, 0.5 * s, 0.1 * s, { x: 0.5 * s, y: 0.15 * s, z: z * s, color: shadeC(c, 0.8) }));
    b.add(vs, geo.cyl(0.08 * s, 0.1 * s, 0.7 * s, 6, { x: 1.7 * s, y: 3.6 * s, z: z * 0.8 * s, rz: -1.9, color: c }));
  }
  // stripes
  for (let i = 0; i < 5; i++) b.add(V(), geo.box(0.2 * s, 1.2 * s, 2.2 * s, { x: (-1.0 + i * 0.55) * s, y: 3.9 * s, rz: 0.4, color: shadeC(c, 0.7), sz: 0.6 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 1.4 * s, h: 6 * s }, { t: 'c', x: 2.4 * s, z: 0, r: 0.8 * s, h: 6 * s }] };
};
function shadeC(c, k) {
  return new THREE.Color(c).multiplyScalar(k).getHex();
}

P.bench = () => {
  const b = new Builder();
  b.add(W(), geo.box(2.0, 0.06, 0.45, { y: 0.45 }));
  b.add(W(), geo.box(2.0, 0.4, 0.05, { y: 0.75, z: -0.22, rx: -0.15 }));
  for (const x of [-0.85, 0.85]) b.add(M(), geo.box(0.08, 0.45, 0.45, { x, y: 0.22, color: 0x222222 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 1, hd: 0.25, h: 0.5 }], spots: [{ x: -0.5, z: 0.05, face: 0, type: 'seat', anim: 'sit', y: 0.47 }, { x: 0.5, z: 0.05, face: 0, type: 'seat', anim: 'sitDrink', y: 0.47 }] };
};

P.cooler = () => {
  const b = new Builder();
  b.add(VS(), geo.rbox(0.8, 0.45, 0.45, 0.05, { y: 0.23, color: 0x2060c0 }));
  b.add(VS(), geo.rbox(0.82, 0.08, 0.47, 0.03, { y: 0.48, color: 0xf0f0f0 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.4, hd: 0.23, h: 0.5 }] };
};

P.lounger = () => {
  const b = new Builder();
  b.add(V(), geo.box(0.7, 0.08, 1.9, { y: 0.3, color: 0xf0f0f0 }));
  b.add(V(), geo.box(0.7, 0.08, 0.7, { y: 0.6, z: -0.8, rx: -0.9, color: 0xf0f0f0 }));
  b.add(mat('fabric'), geo.box(0.66, 0.04, 1.85, { y: 0.36, color: 0x2090d0 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.35, hd: 0.95, h: 0.5 }], spots: [{ x: 0, z: 0.1, face: 0, type: 'seat', anim: 'sunbathe', y: 0.33, lie: true }] };
};

P.parasol = (o = {}) => {
  const b = new Builder();
  b.add(M(), geo.cyl(0.03, 0.03, 2.5, 6, { y: 1.25, color: 0xeeeeee }));
  b.add(mat('fabric'), geo.cone(1.5, 0.5, 10, { y: 2.4, color: o.color ?? 0xf0c020 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.06, h: 2.4 }] };
};

P.tent = (o = {}) => {
  const b = new Builder();
  b.add(mat('fabric'), geo.cone(1.6, 1.8, 4, { y: 0.9, ry: Math.PI / 4, color: o.color ?? 0x3a7a3a }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 1.2, h: 1.8 }] };
};

P.campfire = () => {
  const b = new Builder();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    b.add(mat('concrete'), geo.sphere(0.18, 6, 5, { x: Math.cos(a) * 0.55, y: 0.08, z: Math.sin(a) * 0.55, sy: 0.6, color: 0x7a7a7a }));
  }
  for (let i = 0; i < 4; i++) b.add(V(), geo.cyl(0.06, 0.07, 0.8, 6, { y: 0.15, rz: Math.PI / 2, ry: i * 0.8, color: 0x3a2414 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.6, h: 0.3 }], lights: [{ x: 0, y: 1, z: 0, color: 0xff7a20, i: 1.6, r: 12, f: 0.35 }], fx: [{ type: 'fire', x: 0, y: 0.15, z: 0, s: 0.6 }] };
};

P.fern = (o = {}) => {
  // prehistoric-looking fern: arching flattened fronds around a core
  const b = new Builder();
  const r = makeRng(o.seed || 9);
  const n = 7 + Math.floor(r() * 4);
  const s = o.s || r.range(0.8, 1.4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.range(-0.2, 0.2);
    const len = r.range(0.9, 1.4) * s;
    b.add(V(), geo.cone(0.16 * s, len, 4, { x: Math.cos(a) * len * 0.35, y: 0.35 * s, z: Math.sin(a) * len * 0.35, sz: 0.25, rx: 0, rz: 0, ry: -a, color: r.pick([0x3e7a2a, 0x4e8a30, 0x356a22]) }).rotateZ(0));
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.3;
    b.add(V(), geo.box(0.12 * s, 0.03, 1.1 * s, { x: Math.cos(a) * 0.5 * s, y: 0.32 * s, z: Math.sin(a) * 0.5 * s, ry: Math.PI / 2 - a, rx: 0.5, color: r.pick([0x4a8a2e, 0x3a7426]) }));
  }
  b.add(V(), geo.sphere(0.22 * s, 6, 5, { y: 0.12 * s, sy: 0.6, color: 0x3a2a18 }));
  return { b, col: [] };
};

P.bunting = (o = {}) => {
  // a sagging line of triangular pennants between (0,0) and (dx,dz)
  const b = new Builder();
  const dx = o.dx || 10, dz = o.dz || 0, h = o.h || 5, sag = o.sag ?? 0.8;
  const len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const colors = o.colors || [0xd02020, 0xf0c020, 0x111111, 0xf0f0f0];
  const n = Math.floor(len / 0.7);
  const yAt = (t) => h - Math.sin(t * Math.PI) * sag;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
    const x0 = dx * t0, z0 = dz * t0, x1 = dx * t1, z1 = dz * t1;
    const g = new THREE.BufferGeometry();
    const w = 0.24;
    const xm = dx * tm, zm = dz * tm;
    g.setAttribute('position', new THREE.Float32BufferAttribute([xm - ux * w, yAt(tm), zm - uz * w, xm + ux * w, yAt(tm), zm + uz * w, xm, yAt(tm) - 0.45, zm], 3));
    g.computeVertexNormals();
    const c = new THREE.Color(colors[i % colors.length]);
    g.setAttribute('color', new THREE.Float32BufferAttribute([c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    b.add(mat('vcDouble'), g);
    const L = Math.hypot(x1 - x0, yAt(t1) - yAt(t0), z1 - z0);
    const wire = geo.cyl(0.01, 0.01, L, 3, { color: 0x111111 });
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x0, yAt(t0), z0), new THREE.Vector3(x1, yAt(t1), z1), new THREE.Vector3(0, 1, 0));
    wire.rotateX(Math.PI / 2);
    wire.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(m)));
    wire.translate((x0 + x1) / 2, (yAt(t0) + yAt(t1)) / 2, (z0 + z1) / 2);
    b.add(V(), wire);
  }
  return { b, col: [] };
};

P.mailbox = (o = {}) => {
  const b = new Builder();
  b.add(W(), geo.box(0.1, 1.05, 0.1, { y: 0.52, color: 0x6a4a2a }));
  b.add(M(), geo.box(0.26, 0.24, 0.5, { y: 1.15, color: o.color ?? 0x2a3a5a }));
  b.add(M(), geo.cyl(0.13, 0.13, 0.5, 10, { y: 1.27, rx: Math.PI / 2, color: o.color ?? 0x2a3a5a }));
  b.add(M(), geo.box(0.03, 0.2, 0.06, { x: 0.15, y: 1.35, z: -0.12, color: 0xd02020 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.12, h: 1.3 }] };
};

P.flamingo = () => {
  // plastic lawn flamingo
  const b = new Builder();
  const pink = 0xff5aa0;
  for (const x of [-0.04, 0.04]) b.add(M(), geo.cyl(0.008, 0.008, 0.55, 4, { x, y: 0.27, color: 0x222222 }));
  b.add(M(), geo.sphere(0.13, 10, 8, { y: 0.62, sx: 0.8, sz: 1.5, color: pink }));
  b.add(M(), geo.cyl(0.025, 0.03, 0.32, 6, { y: 0.82, z: 0.14, rx: -0.3, color: pink }));
  b.add(M(), geo.sphere(0.055, 8, 6, { y: 0.98, z: 0.2, color: pink }));
  b.add(M(), geo.cone(0.025, 0.1, 6, { y: 0.96, z: 0.28, rx: Math.PI / 2 + 0.5, color: 0x1a1a1a }));
  return { b, col: [] };
};

P.gnome = () => {
  const b = new Builder();
  b.add(M(), geo.cyl(0.11, 0.13, 0.25, 8, { y: 0.12, color: 0x2a5ab0 }));
  b.add(M(), geo.sphere(0.09, 8, 6, { y: 0.32, color: 0xf0c8a0 }));
  b.add(M(), geo.cone(0.07, 0.12, 8, { y: 0.27, z: 0.05, rx: 0.4, color: 0xf0f0f0 }));
  b.add(M(), geo.cone(0.09, 0.22, 8, { y: 0.48, color: 0xd02020 }));
  return { b, col: [] };
};

P.torch = () => {
  // bamboo tiki torch
  const b = new Builder();
  b.add(V(), geo.cyl(0.045, 0.06, 2.1, 6, { y: 1.05, color: 0xb89a5a }));
  for (const y of [0.5, 1.1, 1.7]) b.add(V(), geo.cyl(0.065, 0.065, 0.06, 6, { y, color: 0x6a4a2a }));
  b.add(V(), geo.cyl(0.11, 0.07, 0.28, 7, { y: 2.2, color: 0x3a2a1a }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.08, h: 2.2 }], lights: [{ x: 0, y: 2.6, z: 0, color: 0xff8a30, i: 0.9, r: 8, f: 0.35 }], fx: [{ type: 'fire', x: 0, y: 2.36, z: 0, s: 0.25 }] };
};

P.toolbench = () => {
  const b = new Builder();
  b.add(W(), geo.box(2.2, 0.08, 0.8, { y: 0.95 }));
  for (const x of [-1, 1]) for (const z of [-0.35, 0.35]) b.add(M(), geo.box(0.06, 0.95, 0.06, { x, y: 0.47, z, color: 0x444444 }));
  b.add(M(), geo.box(2.2, 1.2, 0.05, { y: 1.6, z: -0.4, color: 0x5a6a7a }));
  const r = makeRng(11);
  for (let i = 0; i < 10; i++) b.add(M(), geo.box(0.04, r.range(0.2, 0.4), 0.02, { x: -0.9 + i * 0.2, y: 1.6, z: -0.36, rz: r.range(-0.2, 0.2), color: r.pick([0xaaaaaa, 0xd02020, 0x2040a0, 0xf0c020]) }));
  b.add(M(), geo.box(0.5, 0.25, 0.3, { x: 0.6, y: 1.12, color: 0xd02020 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 1.1, hd: 0.45, h: 1.2 }], spots: [{ x: 0, z: 0.75, face: Math.PI, type: 'work', anim: 'work', hold: 'wrench' }] };
};

P.liftPost = () => {
  const b = new Builder();
  for (const x of [-1.6, 1.6]) b.add(M(), geo.box(0.3, 3.2, 0.3, { x, y: 1.6, color: 0x2a5aa0 }));
  b.add(M(), geo.box(3.5, 0.2, 0.3, { y: 3.2, color: 0x2a5aa0 }));
  return { b, col: [{ t: 'b', x: -1.6, z: 0, hw: 0.2, hd: 0.2, h: 3.2 }, { t: 'b', x: 1.6, z: 0, hw: 0.2, hd: 0.2, h: 3.2 }] };
};

P.gasPump = () => {
  const b = new Builder();
  b.add(VS(), geo.box(0.7, 1.8, 0.5, { y: 0.9, color: 0xd02020 }));
  b.add(mat('emissive', { color: 0xfff0c0, intensity: 1.5 }), geo.box(0.5, 0.3, 0.02, { y: 1.5, z: 0.26 }));
  b.add(V(), geo.box(0.12, 0.3, 0.12, { x: 0.38, y: 1.0, color: 0x111111 }));
  return { b, col: [{ t: 'b', x: 0, z: 0, hw: 0.35, hd: 0.25, h: 1.8 }] };
};

P.ramp = (o = {}) => {
  // stunt ramp rising along +x
  const b = new Builder();
  const len = o.len || 8, h = o.h || 2.2, w = o.w || 4;
  b.add(W(), geo.extrude([[0, 0], [len, h], [len, 0]], w, { ry: 0, rx: 0, color: 0xffffff }));
  const top = geo.box(Math.hypot(len, h), 0.05, w, { x: len / 2, y: h / 2 + 0.03, rz: Math.atan2(h, len), color: 0x8a8a8a });
  b.add(M(), top);
  for (let i = 0; i < 4; i++) b.add(V(), geo.box(0.3, 0.06, w, { x: len * (0.2 + i * 0.2), y: (h * (0.2 + i * 0.2)) + 0.06, rz: Math.atan2(h, len), color: i % 2 ? 0xf0c020 : 0x111111 }));
  return { b, col: [{ t: 'b', x: len - 0.2, z: 0, hw: 0.2, hd: w / 2, h: h * 0.5 }], floors: [{ x: len / 2, z: 0, hw: len / 2, hd: w / 2, h, type: 'ramp' }] };
};

P.stand = (o = {}) => {
  // bleacher stands: rows rising along -z (spectators face +z)
  const b = new Builder();
  const len = o.len || 20, rows = o.rows || 6;
  for (let i = 0; i < rows; i++) {
    b.add(W(), geo.box(len, 0.1, 0.5, { y: 0.45 + i * 0.45, z: -i * 0.8 }));
    b.add(M(), geo.box(len, 0.45 + i * 0.45, 0.05, { y: (0.45 + i * 0.45) / 2, z: -i * 0.8 + 0.3, color: 0x555555 }));
  }
  for (let x = 0; x <= len; x += 4) b.add(M(), geo.box(0.12, rows * 0.45 + 1, 0.12, { x: x - len / 2, y: (rows * 0.45 + 1) / 2, z: -(rows - 1) * 0.8 - 0.4, color: 0x444444 }));
  b.add(M(), geo.box(len, 0.08, 0.08, { y: rows * 0.45 + 1, z: -(rows - 1) * 0.8 - 0.4, color: 0x444444 }));
  const spots = [];
  for (let i = 0; i < rows; i++) for (let x = -len / 2 + 0.7; x < len / 2 - 0.5; x += 1.1) spots.push({ x, z: -i * 0.8 + 0.05, face: 0, type: 'seat', anim: 'sit', y: 0.5 + i * 0.45, spect: true });
  const floors = [];
  for (let i = 0; i < rows; i++) floors.push({ x: 0, z: -i * 0.8, hw: len / 2, hd: 0.42, h: 0.5 + i * 0.45, type: 'box' });
  return { b, col: [{ t: 'b', x: 0, z: -(rows - 1) * 0.4 - 0.2, hw: len / 2, hd: (rows * 0.8) / 2 + 0.2, h: 0.45 + 0, y0: 0 }], spots, floors };
};

P.mechBull = () => {
  const b = new Builder();
  // padded ring
  b.add(mat('fabric'), geo.cyl(3.6, 3.6, 0.25, 24, { y: 0.12, color: 0xc02020 }));
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    b.add(mat('fabric'), geo.box(0.6, 0.6, 0.3, { x: Math.cos(a) * 3.75, y: 0.4, z: Math.sin(a) * 3.75, ry: -a + Math.PI / 2, color: i % 2 ? 0xf0c020 : 0x202020 }));
  }
  b.add(M(), geo.cyl(0.4, 0.5, 0.6, 10, { y: 0.55, color: 0x333333 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.6, h: 1.5 }] };
};

P.stageTruss = (o = {}) => {
  const b = new Builder();
  const w = o.w || 12, d = o.d || 8, h = o.h || 6;
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) b.add(M(), geo.box(0.3, h, 0.3, { x, y: h / 2, z, color: 0x888888 }));
  b.add(M(), geo.box(w + 0.3, 0.3, 0.3, { y: h, z: -d / 2, color: 0x888888 }));
  b.add(M(), geo.box(w + 0.3, 0.3, 0.3, { y: h, z: d / 2, color: 0x888888 }));
  b.add(M(), geo.box(0.3, 0.3, d, { x: -w / 2, y: h, color: 0x888888 }));
  b.add(M(), geo.box(0.3, 0.3, d, { x: w / 2, y: h, color: 0x888888 }));
  return { b, col: [] };
};

P.pole = (o = {}) => {
  const b = new Builder();
  b.add(W(), geo.cyl(0.12, 0.15, o.h || 6, 8, { y: (o.h || 6) / 2 }));
  return { b, col: [{ t: 'c', x: 0, z: 0, r: 0.15, h: o.h || 6 }] };
};

P.dock = (o = {}) => {
  const b = new Builder();
  const len = o.len || 14, w = o.w || 2.5;
  b.add(W(), geo.box(w, 0.15, len, { y: 0.6, z: len / 2, uv: 1.5 }));
  for (let z = 0; z <= len; z += 2.5) for (const x of [-w / 2, w / 2]) b.add(W(), geo.cyl(0.12, 0.12, 2.2, 6, { x, y: -0.4, z, color: 0x6a4a2a }));
  return { b, col: [], floors: [{ x: 0, z: len / 2, hw: w / 2, hd: len / 2, h: 0.68, type: 'box' }] };
};

P.billboard = (o = {}) => {
  const b = new Builder();
  const w = o.w || 8, h = o.h || 4, y = o.y || 5;
  for (const x of [-w / 3, w / 3]) b.add(M(), geo.box(0.25, y, 0.25, { x, y: y / 2, color: 0x444444 }));
  b.add(M(), geo.box(w + 0.3, h + 0.3, 0.2, { y: y + h / 2, z: -0.12, color: 0x222222 }));
  return { b, col: [{ t: 'c', x: -w / 3, z: 0, r: 0.2, h: y }, { t: 'c', x: w / 3, z: 0, r: 0.2, h: y }], sign: { text: o.text, x: 0, y: y + h / 2, z: 0.0, w, h, ry: 0, poster: o.poster }, lights: [{ x: 0, y: y + h + 0.6, z: 1.5, color: 0xfff0d0, i: 1.2, r: 10 }] };
};

export const PROPS = P;

// ------------------------------------------------------------ placement
const _v3 = new THREE.Vector3();
export function placeProp(name, x, z, ry = 0, o = {}, y = 0) {
  const def = P[name](o);
  if (!def) return null;
  const m = mtx(x, y, z, ry);
  def.b.toStatic(m, { cast: o.cast ?? true });
  const c = Math.cos(ry), s = Math.sin(ry);
  // local (lx,lz) -> world: rotation.y = ry => x' = lx*c + lz*s, z' = -lx*s + lz*c
  const W2 = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  for (const cl of def.col || []) {
    const [wx, wz] = W2(cl.x, cl.z);
    if (cl.t === 'c') Col.circle(wx, wz, cl.r, y + (cl.y0 || 0), y + cl.h, o.tag);
    else Col.box(wx, wz, cl.hw, cl.hd, -ry, y + (cl.y0 || 0), y + cl.h, o.tag);
  }
  for (const f of def.floors || []) {
    const [wx, wz] = W2(f.x, f.z);
    Col.floor(wx, wz, f.hw, f.hd, -ry, y + f.h, f.type, y);
  }
  for (const l of def.lights || []) {
    const [wx, wz] = W2(l.x, l.z);
    registerLight(new THREE.Vector3(wx, y + l.y, wz), l.color, l.i, l.r, l.f || 0, !l.always);
  }
  const spots = [];
  for (const sp of def.spots || []) {
    const [wx, wz] = W2(sp.x, sp.z);
    const spot = { ...sp, x: wx, z: wz, y: (sp.y || 0) + y, face: (sp.face || 0) + ry, prop: name, zone: o.zone, owner: null };
    Spots.push(spot);
    spots.push(spot);
  }
  const fx = (def.fx || []).map((f) => {
    const [wx, wz] = W2(f.x, f.z);
    return { ...f, x: wx, y: y + f.y, z: wz };
  });
  for (const d of def.dyn || []) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = ry;
    grp.add(d);
    G.scene.add(grp);
  }
  for (const a of def.anims || []) Anims.push(a);
  if (def.sign && (def.sign.text || def.sign.poster)) {
    const sg = def.sign;
    const tex = sg.poster ? sg.poster : signTexture(Array.isArray(sg.text) ? sg.text : [sg.text], { w: 1024, h: Math.round((1024 * sg.h) / sg.w), bg: o.signBg || '#1a0d06', color: o.signColor || '#ffd040', stroke: '#000', border: o.signBorder || '#ff4b1f' });
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(sg.w, sg.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: o.signGlow ?? 0.35 }));
    const [wx, wz] = W2(sg.x, sg.z);
    pm.position.set(wx, y + sg.y, wz);
    pm.rotation.y = ry + (sg.ry || 0);
    if (name === 'foodTruck') {
      // double-sided roof sign
      pm.position.y = y + 3.65;
      const back = pm.clone();
      back.rotation.y += Math.PI;
      G.scene.add(back);
    }
    G.scene.add(pm);
  }
  if (def.sub)
    for (const sb of def.sub) {
      const [wx, wz] = W2(sb.x, sb.z);
      placeProp(sb.name, wx, wz, ry + sb.ry, o, y);
    }
  return { def, spots, fx, x, z, ry };
}
