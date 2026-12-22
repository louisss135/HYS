// Procedural textures (color + normal maps) and shared materials.
import * as THREE from 'three';
import { fbm, vnoise, makeRng, clamp } from '../core/util.js';
import { G } from './renderer.js';

const cache = {};

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTex(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Build color + normal maps from a per-pixel function returning [r,g,b,height]
function gen(size, fn, normalStrength = 2) {
  const c = canvas(size), n = canvas(size);
  const cx = c.getContext('2d'), nx = n.getContext('2d');
  const img = cx.createImageData(size, size);
  const nimg = nx.createImageData(size, size);
  const hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = fn(x / size, y / size, x, y);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(o[0], 0, 255);
      img.data[i + 1] = clamp(o[1], 0, 255);
      img.data[i + 2] = clamp(o[2], 0, 255);
      img.data[i + 3] = 255;
      hgt[y * size + x] = o[3] || 0;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = hgt[y * size + ((x - 1 + size) % size)], r = hgt[y * size + ((x + 1) % size)];
      const u = hgt[((y - 1 + size) % size) * size + x], d = hgt[((y + 1) % size) * size + x];
      let dx = (l - r) * normalStrength, dy = (u - d) * normalStrength, dz = 1;
      const len = Math.hypot(dx, dy, dz);
      const i = (y * size + x) * 4;
      nimg.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = ((dz / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 3] = 255;
    }
  cx.putImageData(img, 0, 0);
  nx.putImageData(nimg, 0, 0);
  return { color: c, normal: n };
}

// tileable fbm: sample on a torus via blending
const tf = (u, v, s, o = 4) => {
  const a = fbm(u * s, v * s, o), b = fbm((u - 1) * s, v * s, o), c = fbm(u * s, (v - 1) * s, o), d = fbm((u - 1) * s, (v - 1) * s, o);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
};

const GENS = {
  asphalt: (u, v) => {
    const n = tf(u, v, 24, 3), g = vnoise(u * 300, v * 300);
    const k = 52 + n * 30 + g * 22 + (g > 0.9 ? 40 : 0);
    return [k, k, k + 4, n * 0.6 + g * 0.5];
  },
  dirt: (u, v) => {
    const n = tf(u, v, 8, 5), g = vnoise(u * 180, v * 180), p = vnoise(u * 60 + 3, v * 60);
    const pebble = p > 0.82 ? 1 : 0;
    return [128 + n * 70 + g * 18 + pebble * 25, 92 + n * 50 + g * 12 + pebble * 20, 58 + n * 30 + g * 8 + pebble * 18, n + g * 0.4 + pebble * 0.6];
  },
  grass: (u, v) => {
    const n = tf(u, v, 6, 5), g = vnoise(u * 400, v * 90), dry = tf(u + 0.3, v, 3, 3);
    const blade = g * 0.5 + vnoise(u * 90, v * 400) * 0.5;
    return [72 + dry * 60 + blade * 14 - n * 8, 104 + n * 30 + blade * 18, 40 + dry * 18 + blade * 6, blade * 0.6 + n * 0.5];
  },
  sand: (u, v) => {
    const n = tf(u, v, 10, 4), r = Math.sin((u * 18 + tf(u, v, 3, 2) * 4) * Math.PI * 2) * 0.5 + 0.5, g = vnoise(u * 500, v * 500);
    return [214 + n * 25 + g * 12 - r * 10, 188 + n * 22 + g * 10 - r * 10, 140 + n * 18 + g * 8 - r * 8, r * 0.5 + g * 0.3];
  },
  concrete: (u, v) => {
    const n = tf(u, v, 12, 4), g = vnoise(u * 350, v * 350);
    const seam = (u * 4) % 1 < 0.008 || (v * 4) % 1 < 0.008 ? 1 : 0;
    const k = 150 + n * 40 + g * 18 - seam * 55;
    return [k, k - 2, k - 6, n * 0.4 + g * 0.3 - seam * 1.5];
  },
  wood: (u, v) => {
    const plank = Math.floor(v * 8), pv = (v * 8) % 1;
    const off = (plank * 0.37) % 1;
    const grain = Math.sin((u * 3 + off) * 60 + tf(u, v, 6, 3) * 12) * 0.5 + 0.5;
    const edge = pv < 0.05 || pv > 0.95 ? 1 : 0;
    const endj = ((u + off * 2) * 2) % 1 < 0.006 ? 1 : 0;
    const tone = 0.8 + ((plank * 0.61) % 1) * 0.4;
    return [(120 + grain * 40) * tone - edge * 50 - endj * 40, (78 + grain * 26) * tone - edge * 35 - endj * 30, (44 + grain * 14) * tone - edge * 20, grain * 0.4 - edge * 2 - endj * 2];
  },
  brick: (u, v) => {
    const rows = 16, cols = 8;
    const r = Math.floor(v * rows), vv = (v * rows) % 1;
    const uu = (u * cols + (r % 2) * 0.5) % 1;
    const c = Math.floor(u * cols + (r % 2) * 0.5);
    const mortar = vv < 0.1 || uu < 0.05 ? 1 : 0;
    const var_ = vnoise(c * 3.1, r * 7.7);
    const n = vnoise(u * 200, v * 200);
    if (mortar) return [150 + n * 20, 140 + n * 20, 125 + n * 18, -0.8];
    return [140 + var_ * 50 + n * 20, 60 + var_ * 22 + n * 12, 42 + var_ * 14 + n * 10, 0.4 + n * 0.3];
  },
  metal: (u, v) => {
    const rib = Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5;
    const rust = clamp(tf(u, v, 5, 5) * 1.6 - 0.75, 0, 1);
    const n = vnoise(u * 300, v * 60);
    const k = 150 + rib * 40 + n * 15;
    return [k * (1 - rust) + rust * 150, k * (1 - rust) + rust * 80, k * (1 - rust) + rust * 40 + 6, rib * 1.5 + n * 0.2];
  },
  shingle: (u, v) => {
    const rows = 12;
    const r = Math.floor(v * rows), vv = (v * rows) % 1;
    const uu = (u * 10 + (r % 2) * 0.5) % 1;
    const tone = vnoise(Math.floor(u * 10 + (r % 2) * 0.5) * 2.3, r * 5.1);
    const gap = uu < 0.04 ? 1 : 0;
    const n = vnoise(u * 260, v * 260);
    const k = 70 + tone * 30 + n * 14 - vv * 25 - gap * 30;
    return [k + 20, k * 0.75, k * 0.6, -vv - gap + n * 0.2];
  },
  tile: (u, v) => {
    const t = Math.floor(u * 8) + Math.floor(v * 8);
    const grout = (u * 8) % 1 < 0.04 || (v * 8) % 1 < 0.04;
    const n = vnoise(u * 200, v * 200);
    if (grout) return [70, 64, 58, -1];
    const c = t % 2 ? [225, 220, 205] : [40, 36, 34];
    return [c[0] + n * 15, c[1] + n * 15, c[2] + n * 15, 0.2];
  },
  gravel: (u, v) => {
    const a = vnoise(u * 140, v * 140), b = vnoise(u * 70 + 9, v * 70);
    const st = a > 0.55 ? (a - 0.55) * 2 : 0;
    const k = 105 + b * 50 + st * 80;
    return [k, k * 0.95, k * 0.86, st * 2 + b * 0.3];
  },
  fabric: (u, v) => {
    const w = (Math.sin(u * 400) * Math.sin(v * 400)) * 0.5 + 0.5;
    const k = 200 + w * 40;
    return [k, k, k, w * 0.6];
  },
  plaster: (u, v) => {
    const n = tf(u, v, 10, 5), g = vnoise(u * 300, v * 300);
    const k = 200 + n * 35 + g * 15;
    return [k, k - 6, k - 18, n * 0.8 + g * 0.3];
  },
  planks_v: (u, v) => {
    // vertical siding boards
    const b = Math.floor(u * 10), bu = (u * 10) % 1;
    const grain = Math.sin((v * 2 + b * 0.3) * 40 + tf(u, v, 5, 3) * 8) * 0.5 + 0.5;
    const edge = bu < 0.06 ? 1 : 0;
    const tone = 0.85 + vnoise(b * 3.3, 1) * 0.3;
    const k = (200 + grain * 30) * tone - edge * 70;
    return [k, k * 0.97, k * 0.92, grain * 0.3 - edge * 2];
  },
};

export function texture(name, size = 512, repeat = 1, normalStrength = 2) {
  const key = name + size;
  if (!cache[key]) {
    const t = gen(size, GENS[name], normalStrength);
    cache[key] = { color: t.color, normal: t.normal };
  }
  const t = cache[key];
  return { map: toTex(t.color, repeat), normalMap: toTex(t.normal, repeat, false) };
}

const mats = {};
// Shared world materials. UV scale is handled per-geometry (world-space UVs).
export function mat(name, opts = {}) {
  const key = name + JSON.stringify(opts);
  if (mats[key]) return mats[key];
  let m;
  const T = (n, s = 512, ns = 2) => texture(n, s, 1, ns);
  switch (name) {
    case 'asphalt': m = new THREE.MeshStandardMaterial({ ...T('asphalt'), roughness: 0.92, normalScale: new THREE.Vector2(0.6, 0.6) }); break;
    case 'dirt': m = new THREE.MeshStandardMaterial({ ...T('dirt'), roughness: 1 }); break;
    case 'grass': m = new THREE.MeshStandardMaterial({ ...T('grass'), roughness: 1 }); break;
    case 'sand': m = new THREE.MeshStandardMaterial({ ...T('sand'), roughness: 1 }); break;
    case 'concrete': m = new THREE.MeshStandardMaterial({ ...T('concrete'), roughness: 0.9 }); break;
    case 'wood': m = new THREE.MeshStandardMaterial({ ...T('wood', 512, 3), roughness: 0.8 }); break;
    case 'brick': m = new THREE.MeshStandardMaterial({ ...T('brick', 512, 3), roughness: 0.9 }); break;
    case 'metal': m = new THREE.MeshStandardMaterial({ ...T('metal', 256, 2), roughness: 0.5, metalness: 0.6 }); break;
    case 'shingle': m = new THREE.MeshStandardMaterial({ ...T('shingle', 256, 3), roughness: 0.95 }); break;
    case 'tile': m = new THREE.MeshStandardMaterial({ ...T('tile', 256), roughness: 0.35 }); break;
    case 'gravel': m = new THREE.MeshStandardMaterial({ ...T('gravel', 256, 3), roughness: 1 }); break;
    case 'plaster': m = new THREE.MeshStandardMaterial({ ...T('plaster', 256), roughness: 0.95 }); break;
    case 'siding': m = new THREE.MeshStandardMaterial({ ...T('planks_v', 256, 3), roughness: 0.85 }); break;
    case 'fabric': m = new THREE.MeshStandardMaterial({ ...T('fabric', 128), roughness: 1 }); break;
    case 'glass': m = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.9, envMapIntensity: 1 }); break;
    case 'chrome': m = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.15, metalness: 1 }); break;
    case 'rubber': m = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }); break;
    case 'vc': m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); break;
    case 'vcDouble': m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }); break;
    case 'vcShiny': m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25 }); break;
    case 'emissive':
      m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: opts.color || 0xffffff, emissiveIntensity: opts.intensity || 3, roughness: 0.5 });
      break;
    case 'color':
      m = new THREE.MeshStandardMaterial({ color: opts.color || 0xffffff, roughness: opts.rough ?? 0.7, metalness: opts.metal ?? 0 });
      break;
    default: m = new THREE.MeshStandardMaterial({ color: 0xff00ff });
  }
  if (!opts.noVC) m.vertexColors = true;
  if (opts.tint && m.color) m.color.setHex(opts.tint);
  mats[key] = m;
  return m;
}

// --------- Sign / text textures -----------
export function signTexture(lines, o = {}) {
  const w = o.w || 1024, h = o.h || 256;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  if (o.bg) {
    x.fillStyle = o.bg;
    x.fillRect(0, 0, w, h);
  }
  if (o.border) {
    x.strokeStyle = o.border;
    x.lineWidth = o.borderW || 14;
    x.strokeRect(10, 10, w - 20, h - 20);
  }
  const font = o.font || 'Impact, "Arial Black", sans-serif';
  const n = lines.length;
  lines.forEach((ln, i) => {
    const size = (o.size || h * 0.6 / n) * (ln.scale || 1);
    x.font = `${o.weight || 'bold'} ${size}px ${font}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const y = h * (i + 0.5) / n + (o.dy || 0);
    const txt = ln.t ?? ln;
    if (o.glow) {
      x.shadowColor = ln.glow || o.glow;
      x.shadowBlur = size * 0.35;
    }
    if (o.stroke) {
      x.lineWidth = size * 0.12;
      x.strokeStyle = o.stroke;
      x.strokeText(txt, w / 2, y);
    }
    x.fillStyle = ln.c || o.color || '#fff';
    x.fillText(txt, w / 2, y);
    if (o.glow) {
      x.shadowBlur = size * 0.1;
      x.fillText(txt, w / 2, y);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Generic canvas-painted texture for posters, labels, etc.
export function paintTexture(w, h, painter) {
  const c = canvas(w, h);
  painter(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function rngFor(seed) {
  return makeRng(seed);
}
