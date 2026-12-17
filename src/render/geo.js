// Geometry helpers + static batching (merges static meshes per material per spatial chunk).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { G } from './renderer.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _col = new THREE.Color();

// Normalise geometry so everything can be merged: indexed, has uv + color.
export function prep(g, color = 0xffffff) {
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.color) {
    _col.set(color);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      c[i * 3] = _col.r;
      c[i * 3 + 1] = _col.g;
      c[i * 3 + 2] = _col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  return g;
}

// Box with UVs in world units (1 uv = uvScale meters) so tiled textures keep a constant density.
export function boxGeo(w, h, d, uvScale = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // face order: +x,-x,+y,-y,+z,-z ; 4 verts each
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / uvScale, (uv.getY(k) * dims[f][1]) / uvScale);
    }
  return g;
}

export function rboxGeo(w, h, d, r = 0.05, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
}

// Apply transform + color to a geometry. t: {x,y,z, rx,ry,rz, sx,sy,sz, color}
export function place(g, t = {}) {
  prep(g, t.color ?? 0xffffff);
  if (t.color !== undefined) setColor(g, t.color);
  _e.set(t.rx || 0, t.ry || 0, t.rz || 0, t.order || 'XYZ');
  _q.setFromEuler(_e);
  _s.set(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1);
  _p.set(t.x || 0, t.y || 0, t.z || 0);
  _m.compose(_p, _q, _s);
  g.applyMatrix4(_m);
  return g;
}

export function setColor(g, color, varyFn) {
  _col.set(color);
  const c = g.attributes.color;
  const pos = g.attributes.position;
  for (let i = 0; i < c.count; i++) {
    let k = 1;
    if (varyFn) k = varyFn(pos.getX(i), pos.getY(i), pos.getZ(i));
    c.setXYZ(i, _col.r * k, _col.g * k, _col.b * k);
  }
  c.needsUpdate = true;
  return g;
}

// Darken vertices near the ground for a cheap ambient-occlusion feel.
export function groundAO(g, baseY = 0, height = 0.6, strength = 0.45) {
  const c = g.attributes.color, p = g.attributes.position;
  for (let i = 0; i < c.count; i++) {
    const y = p.getY(i) - baseY;
    const k = 1 - strength * Math.max(0, 1 - y / height);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

export const geo = {
  box: (w, h, d, t = {}) => place(boxGeo(w, h, d, t.uv || 2), t),
  rbox: (w, h, d, r, t = {}) => place(rboxGeo(w, h, d, r, t.seg || 2), t),
  cyl: (rt, rb, h, seg = 12, t = {}) => place(new THREE.CylinderGeometry(rt, rb, h, seg, t.hseg || 1, !!t.open), t),
  sphere: (r, ws = 12, hs = 8, t = {}) => place(new THREE.SphereGeometry(r, ws, hs), t),
  cone: (r, h, seg = 10, t = {}) => place(new THREE.ConeGeometry(r, h, seg), t),
  torus: (r, tube, rs = 8, ts = 16, arc = Math.PI * 2, t = {}) => place(new THREE.TorusGeometry(r, tube, rs, ts, arc), t),
  plane: (w, h, t = {}) => place(new THREE.PlaneGeometry(w, h), t),
  lathe: (pts, seg = 16, t = {}) => place(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), t),
  extrude: (shapePts, depth, t = {}) => {
    const sh = new THREE.Shape(shapePts.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: !!t.bevel, bevelSize: t.bevel || 0, bevelThickness: t.bevel || 0, bevelSegments: 2, curveSegments: t.curve || 8 });
    g.translate(0, 0, -depth / 2);
    return place(g, t);
  },
};

export function merge(list) {
  const arr = list.filter(Boolean).map((g) => prep(g));
  if (!arr.length) return null;
  return mergeGeometries(arr, false);
}

// A Part is a group of geometries per material, to be turned into a mesh or batched.
export class Builder {
  constructor() {
    this.parts = new Map(); // material -> [geometry]
  }
  add(material, g) {
    if (!g) return g;
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
    return g;
  }
  // Build a THREE.Group with one mesh per material.
  toGroup(opts = {}) {
    const grp = new THREE.Group();
    for (const [m, list] of this.parts) {
      const g = merge(list);
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = opts.cast ?? true;
      mesh.receiveShadow = opts.receive ?? true;
      grp.add(mesh);
    }
    return grp;
  }
  // Push into the static batcher with a world transform.
  toStatic(matrix, opts = {}) {
    for (const [m, list] of this.parts)
      for (const g of list) {
        const gg = g.clone();
        if (matrix) gg.applyMatrix4(matrix);
        Static.add(m, gg, opts);
      }
  }
}

// Static batcher: chunked by world position to allow frustum culling.
const CHUNK = 48;
export const Static = {
  buckets: new Map(),
  meshes: [],
  add(material, g, opts = {}) {
    prep(g);
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const cx = Math.floor((bb.min.x + bb.max.x) / 2 / CHUNK), cz = Math.floor((bb.min.z + bb.max.z) / 2 / CHUNK);
    const cast = opts.cast ?? true;
    const key = material.uuid + '|' + cx + '|' + cz + '|' + (cast ? 1 : 0);
    if (!this.buckets.has(key)) this.buckets.set(key, { material, list: [], cast });
    this.buckets.get(key).list.push(g);
  },
  build(scene) {
    for (const b of this.buckets.values()) {
      const g = mergeGeometries(b.list, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      this.meshes.push(mesh);
      for (const x of b.list) x.dispose();
    }
    this.buckets.clear();
  },
};

// Helper: transform matrix from position + yaw
export function mtx(x, y, z, ry = 0, s = 1) {
  const m = new THREE.Matrix4();
  _q.setFromEuler(_e.set(0, ry, 0));
  m.compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(s, s, s));
  return m;
}
