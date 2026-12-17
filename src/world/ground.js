// Terrain: base ground, surface patches (asphalt, dirt, sand...), roads with markings, outer hills, water.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { mat } from '../render/textures.js';
import { Static, prep } from '../render/geo.js';
import { fbm, clamp, smooth } from '../core/util.js';

export const WORLD_R = 255; // playable radius

// world-space UVs for flat XZ geometry
function worldUV(g, scale) {
  const p = g.attributes.position, uv = g.attributes.uv || new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / scale, -p.getZ(i) / scale);
  g.setAttribute('uv', uv);
  return g;
}

// Flat polygon patch from [[x,z],...] at height y
export function patch(points, material, y = 0.03, uvScale = 6, opts = {}) {
  if (typeof material === 'string') material = mat(material, opts.tint ? { tint: opts.tint } : undefined);
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ShapeGeometry(shape, 6);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  worldUV(g, uvScale);
  prep(g, opts.color ?? 0xffffff);
  if (opts.edgeDark) edgeDarken(g, points, opts.edgeDark);
  Static.add(material, g, { cast: false });
  return g;
}
export function rectPatch(x0, z0, x1, z1, material, y = 0.03, uvScale = 6, opts) {
  return patch([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], material, y, uvScale, opts);
}
export function circlePatch(cx, cz, rx, rz, material, y = 0.03, uvScale = 6, seg = 40, opts) {
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  return patch(pts, material, y, uvScale, opts);
}
function edgeDarken() {}

// Road ribbon along polyline with optional markings
export function road(pts, width = 9, opts = {}) {
  const mAsph = mat('asphalt');
  const half = width / 2;
  const pos = [], uv = [], idx = [];
  let dist = 0;
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const nx = -dz, nz = dx;
    if (i > 0) dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    pos.push(p[0] + nx * half, 0.05, p[1] + nz * half, p[0] - nx * half, 0.05, p[1] - nz * half);
    uv.push((p[0] + nx * half) / 6, (p[1] + nz * half) / 6, (p[0] - nx * half) / 6, (p[1] - nz * half) / 6);
    if (i < N - 1) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  prep(g, opts.tint ?? 0xffffff);
  Static.add(mAsph, g, { cast: false });
  // curbs / dirt shoulders
  if (opts.shoulder !== false) ribbon(pts, width + 2.4, 0.035, mat('gravel'), 4);
  // markings: dashed centre line + edge lines
  if (opts.lines !== false) {
    const paintY = mat('color', { color: 0xf2e6c0, rough: 0.6 });
    const paintW = mat('color', { color: 0xf8b820, rough: 0.6 });
    dashes(pts, 0, 0.18, 3, 3, paintW);
    dashes(pts, half - 0.35, 0.14, 1e9, 0, paintY);
    dashes(pts, -half + 0.35, 0.14, 1e9, 0, paintY);
  }
  return g;
}

function ribbon(pts, width, y, material, uvs) {
  const half = width / 2;
  const pos = [], uv = [], idx = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    pos.push(p[0] + nx * half, y, p[1] + nz * half, p[0] - nx * half, y, p[1] - nz * half);
    uv.push((p[0] + nx * half) / uvs, (p[1] + nz * half) / uvs, (p[0] - nx * half) / uvs, (p[1] - nz * half) / uvs);
    if (i < N - 1) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  prep(g);
  Static.add(material, g, { cast: false });
}

function dashes(pts, offset, w, on, off, material) {
  // sample along polyline
  const out = [];
  let acc = 0, drawing = true, seg = [];
  const step = 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    const nx = -dz, nz = dx;
    for (let d = 0; d < L; d += step) {
      const x = a[0] + dx * d + nx * offset, z = a[1] + dz * d + nz * offset;
      acc += step;
      if (drawing) seg.push([x, z]);
      if (drawing && acc >= on) {
        if (seg.length > 1) out.push(seg);
        seg = [];
        drawing = off <= 0;
        acc = 0;
      } else if (!drawing && acc >= off) {
        drawing = true;
        acc = 0;
      }
    }
  }
  if (seg.length > 1) out.push(seg);
  for (const s of out) ribbon(s, w, 0.065, material, 1);
}

// ---------------------------------------------------------------- base terrain with outer hills
export function heightOuter(x, z) {
  const r = Math.hypot(x, z);
  const k = smooth(clamp((r - WORLD_R + 15) / 70, 0, 1));
  const n = fbm(x * 0.012 + 10, z * 0.012, 4);
  return k * (6 + n * 32) + (n - 0.5) * 0.0;
}

export function buildTerrain() {
  const size = 900, seg = 220;
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const h = heightOuter(x, z);
    p.setY(i, h);
    const n = fbm(x * 0.045, z * 0.045, 3);
    const dry = smooth(clamp((fbm(x * 0.009 + 50, z * 0.009, 3) - 0.42) * 3.2, 0, 1));
    const lush = smooth(clamp((fbm(x * 0.02 - 30, z * 0.02 + 7, 2) - 0.5) * 3, 0, 1));
    const lake = clamp(1 - Math.hypot(x + 150, z - 80) / 90, 0, 1);
    const k = 0.82 + n * 0.32;
    let r = 0.78, gg = 0.95, b = 0.7;
    r += dry * 0.42 - lush * 0.18 - lake * 0.15;
    gg += dry * 0.08 - lush * 0.05 + lake * 0.05;
    b += dry * 0.05 - lush * 0.12;
    r *= k; gg *= k; b *= k;
    col[i * 3] = r;
    col[i * 3 + 1] = gg;
    col[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  worldUV(g, 7);
  g.computeVertexNormals();
  const m = mat('grass');
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  G.scene.add(mesh);
  // distant mountains ring
  const mg = new THREE.CylinderGeometry(520, 560, 1, 96, 1, true);
  const mp = mg.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), z = mp.getZ(i);
    if (mp.getY(i) > 0) {
      const a = Math.atan2(z, x);
      const h = 40 + fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3, 5) * 150;
      mp.setY(i, h);
    } else mp.setY(i, -10);
  }
  mg.computeVertexNormals();
  const mm = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x5a6a7a, side: THREE.BackSide, fog: false }));
  G.scene.add(mm);
  G.mountains = mm;
  return mesh;
}

// ---------------------------------------------------------------- water
export const Waters = [];
export function water(points, y = 0.05) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ShapeGeometry(shape, 12);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  worldUV(g, 10);
  const nt = waterNormal();
  const m = new THREE.MeshStandardMaterial({ color: 0x1f5a6a, roughness: 0.06, metalness: 0.1, normalMap: nt, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.88 });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  G.scene.add(mesh);
  Waters.push({ mesh, points, y, tex: nt });
  return mesh;
}
let wn = null;
function waterNormal() {
  if (wn) return wn;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const img = x.createImageData(S, S);
  const hgt = (u, v) => {
    let h = 0;
    for (let k = 1; k <= 4; k++) h += Math.sin((u * k * 3 + v * (5 - k) * 2) * Math.PI * 2 + k) / k + Math.sin((v * k * 4 - u * k) * Math.PI * 2 + k * 2) / (k * 1.5);
    return h;
  };
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const u = i / S, v = j / S, e = 1 / S;
      const dx = hgt(u + e, v) - hgt(u - e, v), dz = hgt(u, v + e) - hgt(u, v - e);
      const n = new THREE.Vector3(-dx * 0.6, -dz * 0.6, 1).normalize();
      const o = (j * S + i) * 4;
      img.data[o] = (n.x * 0.5 + 0.5) * 255;
      img.data[o + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[o + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  wn = new THREE.CanvasTexture(c);
  wn.wrapS = wn.wrapT = THREE.RepeatWrapping;
  return wn;
}
export function updateWater(t) {
  for (const w of Waters) {
    w.tex.offset.set(t * 0.012, t * 0.007);
  }
}
export function inWater(x, z) {
  for (const w of Waters) if (pointInPoly(x, z, w.points)) return w;
  return null;
}
export function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
