// Procedural skinned humanoid characters: appearance generation, one SkinnedMesh per character
// (single draw call, vertex-coloured), procedural animation library with cross-fading.
import * as THREE from 'three';
import { geo, prep } from '../render/geo.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng, clamp, lerp, TAU } from '../core/util.js';
import { itemMesh } from './items.js';

export const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const PARENT = { root: null, hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', uaL: 'chest', faL: 'uaL', haL: 'faL', uaR: 'chest', faR: 'uaR', haR: 'faR', thL: 'hips', shL: 'thL', ftL: 'shL', thR: 'hips', shR: 'thR', ftR: 'shR' };

let sharedMat = null;
function charMat() {
  if (!sharedMat) sharedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
  return sharedMat;
}

// ---------------------------------------------------------------- appearance
const SKIN = [0xf2c9a8, 0xe8b48e, 0xd29a74, 0xb67a52, 0x8c5a3a, 0x6a4028, 0x4a2c1c, 0xf6d6bc];
const HAIR = [0x1a1210, 0x2e1e14, 0x5a3a22, 0x8a6a42, 0xc8a060, 0xe0d0b0, 0x9a9a9a, 0xd8d8d8, 0xa02818, 0x101010];
const DENIM = [0x2a3a5a, 0x3a4c70, 0x22283a, 0x4a5a78, 0x1a1a22];
const LEATHER = [0x1a1412, 0x24180f, 0x3a2414, 0x101010];

export const ARCHETYPES = {
  biker: { w: 10, h: [1.8, 2.0], bulk: [1.15, 1.5], belly: [0.2, 0.9], muscle: [0.3, 0.8], tops: ['vest', 'tank', 'tee', 'jacket'], hats: [['bandana', 3], ['none', 2], ['helmet', 1], ['cap', 1]], beard: [['full', 4], ['goatee', 2], ['handlebar', 2], ['long', 3], ['none', 1]], hairs: ['bald', 'short', 'long', 'pony'], shades: 0.6, tattoo: 0.8, female: 0.12, colors: [0x1a1412, 0x2a2a2a, 0x3a2414], legs: 'jeans', boots: 0x1a1210 },
  regular: { w: 8, h: [1.68, 1.9], bulk: [1.0, 1.35], belly: [0.4, 1.0], muscle: [0, 0.3], tops: ['tee', 'flannel', 'tank'], hats: [['cap', 4], ['none', 3], ['cowboy', 2]], beard: [['stubble', 3], ['full', 2], ['mustache', 2], ['none', 2]], hairs: ['short', 'bald', 'mullet'], shades: 0.2, tattoo: 0.3, female: 0.25, colors: [0xa02020, 0x2050a0, 0x407040, 0xd0a040, 0x6a3a8a, 0xe06020], legs: 'jeans', boots: 0x4a3220 },
  mechanic: { w: 6, h: [1.7, 1.92], bulk: [1.0, 1.35], belly: [0.1, 0.6], muscle: [0.3, 0.7], tops: ['overall', 'tank', 'tee'], hats: [['cap', 4], ['none', 3], ['bandana', 2]], beard: [['stubble', 3], ['goatee', 2], ['none', 2], ['full', 2]], hairs: ['short', 'buzz', 'mullet'], shades: 0.1, tattoo: 0.6, female: 0.15, colors: [0x2a4a6a, 0x5a5a5a, 0x6a4a2a, 0xd05a20], legs: 'work', boots: 0x2a1e14, grease: true },
  wrestler: { w: 3, h: [1.85, 2.05], bulk: [1.4, 1.7], belly: [0, 0.5], muscle: [0.8, 1], tops: ['none', 'tank'], hats: [['none', 4], ['bandana', 2]], beard: [['none', 2], ['goatee', 2], ['handlebar', 2], ['full', 1]], hairs: ['bald', 'long', 'mohawk', 'buzz'], shades: 0.3, tattoo: 0.7, female: 0.1, colors: [0xd02020, 0xf0c020, 0x2040d0, 0x101010], legs: 'tights', boots: 0xd02020, mask: 0.3 },
  rocker: { w: 4, h: [1.7, 1.92], bulk: [0.85, 1.1], belly: [0, 0.3], muscle: [0, 0.3], tops: ['tee', 'jacket', 'tank'], hats: [['none', 6], ['beanie', 1], ['cowboy', 1]], beard: [['none', 3], ['stubble', 2], ['goatee', 2]], hairs: ['long', 'long', 'mohawk', 'spiky'], shades: 0.4, tattoo: 0.7, female: 0.3, colors: [0x101010, 0x1a1a1a, 0x6a0a0a, 0x2a0a3a], legs: 'black', boots: 0x101010 },
  party: { w: 7, h: [1.65, 1.9], bulk: [0.9, 1.2], belly: [0, 0.6], muscle: [0, 0.5], tops: ['hawaii', 'tank', 'none', 'tee'], hats: [['none', 4], ['cap', 2], ['cowboy', 2], ['party', 1]], beard: [['none', 3], ['stubble', 2], ['mustache', 1]], hairs: ['short', 'spiky', 'long', 'mullet'], shades: 0.7, tattoo: 0.3, female: 0.45, colors: [0xff5a20, 0x20c0d0, 0xf020a0, 0xf0e020, 0x30d060], legs: 'shorts', boots: 0xe0e0e0 },
  tourist: { w: 4, h: [1.6, 1.85], bulk: [0.9, 1.3], belly: [0.3, 1], muscle: [0, 0.2], tops: ['hawaii', 'tee', 'polo'], hats: [['sunhat', 3], ['cap', 3], ['none', 2]], beard: [['none', 4], ['mustache', 1], ['stubble', 1]], hairs: ['short', 'bald', 'long'], shades: 0.6, tattoo: 0, female: 0.45, colors: [0x40a0e0, 0xf0f0e0, 0xf08040, 0x80d080], legs: 'shorts', boots: 0xe8e0d0, camera: 0.5 },
  staff: { w: 3, h: [1.65, 1.9], bulk: [0.9, 1.2], belly: [0, 0.5], muscle: [0, 0.4], tops: ['uniform'], hats: [['cap', 5], ['sunhat', 2]], beard: [['none', 4], ['stubble', 1]], hairs: ['short', 'pony'], shades: 0.3, tattoo: 0.1, female: 0.4, colors: [0x2e6a2e], legs: 'khaki', boots: 0x3a2a1a },
  stunt: { w: 3, h: [1.72, 1.9], bulk: [0.95, 1.2], belly: [0, 0.2], muscle: [0.3, 0.6], tops: ['suit'], hats: [['none', 3], ['cap', 1]], beard: [['stubble', 2], ['none', 2], ['goatee', 1]], hairs: ['short', 'spiky', 'buzz'], shades: 0.8, tattoo: 0.3, female: 0.2, colors: [0xf0f0f0, 0xd02020, 0xf0b020, 0x2040c0], legs: 'suit', boots: 0x101010 },
  bodybuilder: { w: 3, h: [1.75, 1.95], bulk: [1.4, 1.65], belly: [0, 0.1], muscle: [0.9, 1], tops: ['tank', 'none'], hats: [['none', 4], ['cap', 2]], beard: [['none', 3], ['stubble', 2]], hairs: ['buzz', 'short', 'bald'], shades: 0.5, tattoo: 0.4, female: 0.15, colors: [0xf02090, 0x20e0f0, 0xf0f020], legs: 'shorts', boots: 0xf0f0f0, tan: true },
  security: { w: 2, h: [1.8, 2.0], bulk: [1.25, 1.5], belly: [0.1, 0.5], muscle: [0.5, 0.8], tops: ['security'], hats: [['none', 3], ['cap', 1]], beard: [['none', 3], ['goatee', 1]], hairs: ['bald', 'buzz'], shades: 0.8, tattoo: 0.2, female: 0.15, colors: [0x101010], legs: 'black', boots: 0x101010 },
  cowboy: { w: 5, h: [1.72, 1.95], bulk: [0.95, 1.3], belly: [0.1, 0.8], muscle: [0.1, 0.5], tops: ['flannel', 'vest', 'tee'], hats: [['cowboy', 9], ['none', 1]], beard: [['mustache', 3], ['stubble', 2], ['full', 2], ['handlebar', 1]], hairs: ['short', 'long', 'mullet'], shades: 0.25, tattoo: 0.2, female: 0.3, colors: [0xa03020, 0x3a5a8a, 0xd0b080, 0x5a3a20], legs: 'jeans', boots: 0x6a3a1a },
  racer: { w: 2, h: [1.68, 1.85], bulk: [1.0, 1.3], belly: [0.4, 1], muscle: [0.1, 0.3], tops: ['jacket', 'suit'], hats: [['cap', 4], ['none', 1]], beard: [['mustache', 3], ['full', 2], ['none', 1]], hairs: ['bald', 'short'], shades: 0.6, tattoo: 0.2, female: 0.1, colors: [0xd02020, 0x202020, 0xf0f0f0], legs: 'jeans', boots: 0x101010, old: true },
};

const pickW = (r, arr) => {
  let t = 0;
  for (const a of arr) t += a[1];
  let x = r() * t;
  for (const a of arr) if ((x -= a[1]) <= 0) return a[0];
  return arr[0][0];
};

export function makeLook(arch = 'regular', seed = Math.random() * 1e9) {
  const r = makeRng(seed | 0);
  const A = ARCHETYPES[arch] || ARCHETYPES.regular;
  const female = r() < A.female;
  const L = {
    arch,
    female,
    height: r.range(A.h[0], A.h[1]) * (female ? 0.93 : 1),
    bulk: r.range(A.bulk[0], A.bulk[1]) * (female ? 0.85 : 1),
    belly: female ? r.range(0, 0.3) * A.belly[1] : r.range(A.belly[0], A.belly[1]),
    muscle: r.range(A.muscle[0], A.muscle[1]),
    skin: A.tan ? r.pick([0xc88a5a, 0xb07040, 0xd8986a]) : r.pick(SKIN),
    hairColor: A.old ? r.pick([0x9a9a9a, 0xd8d8d8, 0xe8e8e8]) : r.pick(HAIR),
    top: r.pick(A.tops),
    topColor: r.pick(A.colors),
    topColor2: r.pick([0xf0e8d8, 0x101010, 0xd02020, 0x203a6a, 0xf0c020]),
    hat: pickW(r, A.hats),
    hatColor: r.pick([0x101010, 0xd02020, 0x203a6a, 0x5a3a1a, 0xf0e8d8, 0x2a5a2a, 0x8a6a42]),
    beard: female ? 'none' : pickW(r, A.beard),
    hair: female ? r.pick(['long', 'pony', 'long', 'bob']) : r.pick(A.hairs),
    shades: r() < A.shades,
    tattoo: r() < A.tattoo,
    legs: A.legs,
    legColor: A.legs === 'jeans' ? r.pick(DENIM) : A.legs === 'black' ? 0x151515 : A.legs === 'khaki' ? 0xb09a6a : A.legs === 'work' ? r.pick([0x2a3a4a, 0x3a3a3a, 0x4a3a2a]) : A.legs === 'shorts' ? r.pick([0x3a5a8a, 0xd0c090, 0xe05020, 0x2a2a2a, 0x40a060]) : A.legs === 'tights' ? r.pick(A.colors) : A.legs === 'suit' ? r.pick(A.colors) : 0x2a3a5a,
    boots: A.boots,
    chain: r() < 0.3,
    mask: A.mask && r() < A.mask,
    camera: A.camera && r() < A.camera,
    grease: !!A.grease,
    seed,
  };
  if (L.hat === 'helmet') L.hair = 'short';
  if (L.top === 'none' && female) L.top = 'tank';
  if (female && L.legs === 'tights') L.legs = 'shorts';
  return L;
}

// ---------------------------------------------------------------- geometry
function skinPart(g, bone, w2 = null) {
  // w2: {bone, fromY, toY} vertices with y between fromY..toY blend to second bone (0..0.5)
  prep(g);
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const pos = g.attributes.position;
  for (let i = 0; i < n; i++) {
    si[i * 4] = bone;
    sw[i * 4] = 1;
    if (w2) {
      const y = pos.getY(i);
      const t = clamp((y - w2.fromY) / (w2.toY - w2.fromY), 0, 1) * 0.5;
      if (t > 0) {
        si[i * 4 + 1] = w2.bone;
        sw[i * 4] = 1 - t;
        sw[i * 4 + 1] = t;
      }
    }
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

// Capsule-like limb segment from top point down by length, with radii rTop -> rBot
function limb(x, yTop, z, len, rTop, rBot, color, seg = 8) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 3, false);
  g.translate(x, yTop - len / 2, z);
  return place2(g, color);
}
function place2(g, color) {
  prep(g, color);
  const c = new THREE.Color(color);
  const a = g.attributes.color;
  for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b);
  return g;
}
function ball(x, y, z, r, color, sx = 1, sy = 1, sz = 1, ws = 10, hs = 8) {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return place2(g, color);
}
function capB(x, y, z, w, h, d, color, rot = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rot) g.rotateX(rot[0] || 0), g.rotateY(rot[1] || 0), g.rotateZ(rot[2] || 0);
  g.translate(x, y, z);
  return place2(g, color);
}

// Lofted tube through elliptical sections (top to bottom), vertex-coloured per section and skinned via weightFn(y)
function loft(secs, seg, weightFn, opts = {}) {
  const pos = [], col = [], idx = [], si = [], sw = [];
  const c = new THREE.Color();
  // insert hard colour boundaries between sections of different colour
  const S2 = [];
  for (let j = 0; j < secs.length; j++) {
    S2.push(secs[j]);
    const n = secs[j + 1];
    if (n && n.c !== secs[j].c && Math.abs(n.y - secs[j].y) > 0.004) {
      const m = (k) => ({ y: lerp(secs[j].y, n.y, k), rx: lerp(secs[j].rx, n.rx, k), rz: lerp(secs[j].rz, n.rz, k), z: lerp(secs[j].z || 0, n.z || 0, k), x: lerp(secs[j].x || 0, n.x || 0, k) });
      S2.push({ ...m(0.48), c: secs[j].c }, { ...m(0.52), c: n.c });
    }
  }
  secs = S2;
  const pushV = (x, y, z, color) => {
    pos.push(x, y, z);
    c.set(color);
    col.push(c.r, c.g, c.b);
    const w = weightFn(y);
    si.push(w[0][0], w[1] ? w[1][0] : 0, 0, 0);
    sw.push(w[0][1], w[1] ? w[1][1] : 0, 0, 0);
  };
  for (const sc of secs)
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      pushV((sc.x || 0) + Math.sin(a) * sc.rx, sc.y, (sc.z || 0) + Math.cos(a) * sc.rz, sc.c);
    }
  for (let j = 0; j < secs.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + ((i + 1) % seg), cc = (j + 1) * seg + i, d = (j + 1) * seg + ((i + 1) % seg);
      idx.push(a, cc, b, b, cc, d);
    }
  const capAt = (j, down) => {
    const sc = secs[j];
    const ci = pos.length / 3;
    pushV(sc.x || 0, sc.y + (down ? -0.004 : 0.004), sc.z || 0, sc.c);
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + ((i + 1) % seg);
      if (down) idx.push(ci, b, a); else idx.push(ci, a, b);
    }
  };
  if (opts.capBottom) capAt(secs.length - 1, true);
  if (opts.capTop) capAt(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildCharacter(L) {
  const s = L.height / 1.8;
  const bw = L.bulk;
  const mus = L.muscle;
  const fem = L.female;
  // bone rest positions (model space)
  const hipY = 0.95 * s;
  const P = {};
  P.root = [0, 0, 0];
  P.hips = [0, hipY, 0];
  P.spine = [0, hipY + 0.1 * s, 0];
  P.chest = [0, hipY + 0.3 * s, 0];
  P.neck = [0, hipY + 0.55 * s, 0];
  P.head = [0, hipY + 0.62 * s, 0];
  const shW = (0.19 + 0.03 * mus) * s * bw * (fem ? 0.9 : 1);
  const shY = hipY + 0.5 * s;
  P.uaL = [shW, shY, 0];
  P.faL = [shW + 0.01, shY - 0.3 * s, 0];
  P.haL = [shW + 0.015, shY - 0.56 * s, 0];
  P.uaR = [-shW, shY, 0];
  P.faR = [-shW - 0.01, shY - 0.3 * s, 0];
  P.haR = [-shW - 0.015, shY - 0.56 * s, 0];
  const hipW = 0.1 * s * Math.max(1, bw * 0.92) * (fem ? 1.12 : 1);
  P.thL = [hipW, hipY - 0.04 * s, 0];
  P.shL = [hipW, hipY - 0.47 * s, 0.01];
  P.ftL = [hipW, 0.08 * s, 0];
  P.thR = [-hipW, hipY - 0.04 * s, 0];
  P.shR = [-hipW, hipY - 0.47 * s, 0.01];
  P.ftR = [-hipW, 0.08 * s, 0];

  const parts = [];
  const add = (bone, g, w2) => parts.push(skinPart(g, B[bone], w2 ? { bone: B[w2[0]], fromY: w2[1], toY: w2[2] } : null));

  const skin = L.skin;
  const skinD = new THREE.Color(skin).multiplyScalar(0.82).getHex();
  const top = L.top;
  const tc = L.topColor;
  const legC = L.legColor;
  const bare = top === 'none';
  const sleeveLen = { tee: 0.45, polo: 0.45, hawaii: 0.5, flannel: 1, jacket: 1, suit: 1, uniform: 0.5, security: 0.5, overall: 0.4, tank: 0, vest: 0, none: 0 }[top] ?? 0.5;
  const torsoC = bare ? skin : top === 'overall' ? legC : tc;
  const armThick = (0.055 + 0.03 * mus) * s * Math.sqrt(bw);
  const legThick = (0.075 + 0.02 * mus) * s * Math.sqrt(bw) * (fem ? 1.05 : 1);

  // --- torso (lofted elliptical sections, smoothly skinned hips -> spine -> chest)
  const chestW = shW * 1.02, chestD = (0.12 + 0.045 * mus) * s * Math.sqrt(bw);
  const bel = L.belly;
  const hipR = hipW * 1.75;
  const waistR = (fem ? 0.13 : 0.15) * s * bw + bel * 0.05 * s;
  const beltY = hipY + 0.07 * s;
  const pantsTop = top === 'overall' ? hipY + 0.42 * s : beltY - 0.012 * s;
  const tcol = (y) => (y < pantsTop ? legC : y < beltY + 0.02 * s && top !== 'overall' && top !== 'suit' ? 0x1a1210 : torsoC);
  const T = [
    [hipY - 0.1 * s, hipR * 0.82, 0.095 * s * bw, 0],
    [hipY - 0.02 * s, hipR, 0.11 * s * bw, -0.005],
    [beltY - 0.013 * s, waistR * 1.02 + (fem ? 0.02 * s : 0), (0.105 + bel * 0.07) * s * bw, bel * 0.03 * s],
    [beltY - 0.011 * s, waistR * 1.04 + (fem ? 0.02 * s : 0), (0.107 + bel * 0.07) * s * bw, bel * 0.03 * s],
    [beltY + 0.021 * s, waistR * 1.04, (0.107 + bel * 0.08) * s * bw, bel * 0.035 * s],
    [beltY + 0.023 * s, waistR * 1.03, (0.105 + bel * 0.08) * s * bw, bel * 0.035 * s],
    [hipY + 0.19 * s, waistR * (1.02 + bel * 0.18), (0.11 + bel * 0.13) * s * bw, bel * 0.07 * s],
    [hipY + 0.3 * s, chestW * 0.86 + bel * 0.02 * s, chestD * (0.95 + bel * 0.2), 0.01 * s + bel * 0.03 * s],
    [hipY + 0.41 * s, chestW * 0.98, chestD * 1.05 + (fem ? 0.025 * s : 0), 0.015 * s + (fem ? 0.02 * s : 0)],
    [hipY + 0.48 * s, chestW * 1.0, chestD * 0.95, 0.005 * s],
    [hipY + 0.53 * s, shW * 0.86, chestD * 0.72, -0.005 * s],
    [hipY + 0.575 * s, shW * 0.45 + 0.02 * s * mus, 0.075 * s * bw, -0.01 * s],
    [hipY + 0.6 * s, (0.06 + 0.02 * mus) * s * bw, 0.06 * s * bw, -0.005 * s],
  ];
  const torsoW = (y) => {
    // returns [[bone,w],...]
    const a = hipY + 0.06 * s, b = hipY + 0.2 * s, c = hipY + 0.28 * s, d = hipY + 0.4 * s;
    if (y < a) return [[B.hips, 1]];
    if (y < b) { const t = (y - a) / (b - a); return [[B.hips, 1 - t], [B.spine, t]]; }
    if (y < c) return [[B.spine, 1]];
    if (y < d) { const t = (y - c) / (d - c); return [[B.spine, 1 - t], [B.chest, t]]; }
    return [[B.chest, 1]];
  };
  parts.push(loft(T.map((r) => ({ y: r[0], rx: r[1], rz: r[2], z: r[3], c: tcol(r[0]) })), 14, torsoW, { capBottom: true }));
  // buckle
  if (top !== 'overall' && top !== 'suit')
    add('hips', capB(0, beltY + 0.005 * s, (0.107 + bel * 0.075) * s * bw + bel * 0.03 * s + 0.004, 0.07 * s, 0.045 * s, 0.015, L.arch === 'cowboy' || L.arch === 'biker' ? 0xd8b040 : 0x999999));
  if (mus > 0.6 && bare) {
    add('chest', ball(0.065 * s * bw, hipY + 0.42 * s, chestD * 0.78, 1, skinD, 0.075 * s * bw, 0.055 * s, 0.035 * s, 8, 6));
    add('chest', ball(-0.065 * s * bw, hipY + 0.42 * s, chestD * 0.78, 1, skinD, 0.075 * s * bw, 0.055 * s, 0.035 * s, 8, 6));
  }
  if (fem) {
    add('chest', ball(0.06 * s, hipY + 0.4 * s, chestD * 0.85, 1, torsoC, 0.058 * s, 0.055 * s, 0.05 * s, 8, 6));
    add('chest', ball(-0.06 * s, hipY + 0.4 * s, chestD * 0.85, 1, torsoC, 0.058 * s, 0.055 * s, 0.05 * s, 8, 6));
  }
  // deltoids
  const deltC = sleeveLen > 0 || top === 'jacket' ? tc : skin;
  add('ua' + 'L', ball(shW * 1.0, shY - 0.01 * s, 0, 1, deltC, (0.062 + 0.03 * mus) * s * Math.sqrt(bw), 0.075 * s, (0.068 + 0.02 * mus) * s * Math.sqrt(bw), 10, 8));
  add('ua' + 'R', ball(-shW * 1.0, shY - 0.01 * s, 0, 1, deltC, (0.062 + 0.03 * mus) * s * Math.sqrt(bw), 0.075 * s, (0.068 + 0.02 * mus) * s * Math.sqrt(bw), 10, 8));
  if (top === 'vest' || top === 'jacket') {
    // open vest/jacket panels: two front flaps + back
    const vc = top === 'vest' ? tc : tc;
    const inner = top === 'vest' ? (mus > 0.5 ? skin : L.topColor2) : L.topColor2;
    add('chest', ball(0, hipY + 0.38 * s, chestD * 0.5, 1, inner, chestW * 0.32, 0.2 * s, chestD * 0.62, 10, 8));
    for (const sx of [1, -1]) add('chest', capB(sx * chestW * 0.55, hipY + 0.33 * s, chestD * 0.88, chestW * 0.45, 0.4 * s, 0.025 * s, vc, [0.05, 0, sx * 0.05]));
    if (top === 'vest') add('chest', capB(0, hipY + 0.4 * s, -chestD * 1.02, 0.2 * s, 0.12 * s, 0.01, 0xd8b040));
  }
  if (top === 'hawaii') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      add('chest', ball(Math.cos(a) * chestW * 0.9, hipY + (0.22 + (i % 3) * 0.08) * s, Math.sin(a) * chestD * 1.0, 0.03 * s, L.topColor2, 1, 1, 0.35, 6, 4));
    }
  }
  if (top === 'flannel') for (let i = -2; i <= 2; i++) add('chest', capB(i * chestW * 0.33, hipY + 0.33 * s, chestD * 1.02, 0.01 * s, 0.34 * s, 0.008, 0x101010));
  if (top === 'security') add('chest', capB(0, hipY + 0.42 * s, -chestD * 1.04, 0.26 * s, 0.07 * s, 0.01, 0xf0e020));
  if (top === 'uniform') add('chest', capB(chestW * 0.45, hipY + 0.42 * s, chestD * 0.98, 0.06 * s, 0.04 * s, 0.01, 0xf0c020));
  if (top === 'overall') for (const sx of [1, -1]) add('chest', capB(sx * chestW * 0.45, hipY + 0.47 * s, 0, 0.045 * s, 0.03 * s, chestD * 2.1, legC));
  if (top === 'suit') add('chest', capB(0, hipY + 0.34 * s, chestD * 1.02, 0.05 * s, 0.3 * s, 0.012, L.topColor2));
  if (top === 'tank' || top === 'none') {
    // nothing extra; tank top is simply torso colour with bare arms
  }
  if (L.chain) add('chest', place2(new THREE.TorusGeometry(0.075 * s * bw, 0.007, 4, 18).scale(1, 1, 0.8).rotateX(1.25).translate(0, hipY + 0.52 * s, chestD * 0.42), 0xe8c040));
  if (L.camera) add('chest', capB(0, hipY + 0.3 * s, chestD + 0.05, 0.12, 0.08, 0.07, 0x1a1a1a));

  // --- neck & head
  const neckC = skin;
  add('neck', limb(0, P.neck[1] + 0.08 * s, 0, 0.13 * s, (0.055 + 0.025 * mus) * s * bw, (0.065 + 0.03 * mus) * s * bw, neckC), ['chest', P.neck[1] - 0.06 * s, P.neck[1] + 0.02 * s]);
  const hy = P.head[1] + 0.11 * s;
  const hr = 0.112 * s;
  add('head', ball(0, hy, 0.005, hr, skin, 0.92, 1.12, 1.0, 14, 12));
  // jaw
  add('head', ball(0, hy - 0.06 * s, 0.03 * s, hr * 0.75, skin, L.female ? 0.95 : 1.12, 0.7, 1, 10, 8));
  // nose
  add('head', ball(0, hy - 0.005 * s, hr * 0.98, 0.022 * s, skinD, 0.8, 1.2, 1.1, 6, 6));
  // ears
  add('head', ball(hr * 0.92, hy, 0, 0.025 * s, skinD, 0.5, 1.1, 0.8, 6, 6));
  add('head', ball(-hr * 0.92, hy, 0, 0.025 * s, skinD, 0.5, 1.1, 0.8, 6, 6));
  // eyes
  const ey = hy + 0.022 * s, ez = hr * 0.86, ex = 0.036 * s;
  if (L.shades) {
    add('head', capB(0, ey, ez + 0.012, 0.16 * s, 0.035 * s, 0.015, 0x080808));
    add('head', capB(0, ey + 0.012 * s, ez + 0.014, 0.17 * s, 0.008 * s, 0.016, 0x303030));
  } else {
    add('head', ball(ex, ey, ez, 0.016 * s, 0xf4f0e8, 1, 0.8, 0.6, 6, 5));
    add('head', ball(-ex, ey, ez, 0.016 * s, 0xf4f0e8, 1, 0.8, 0.6, 6, 5));
    add('head', ball(ex, ey, ez + 0.008, 0.008 * s, 0x2a1a10, 1, 1, 0.6, 5, 4));
    add('head', ball(-ex, ey, ez + 0.008, 0.008 * s, 0x2a1a10, 1, 1, 0.6, 5, 4));
  }
  // brows
  const browC = L.hair === 'bald' ? L.hairColor : L.hairColor;
  add('head', capB(ex, ey + 0.028 * s, ez + 0.006, 0.04 * s, 0.01 * s, 0.012, browC, [0, 0, -0.15]));
  add('head', capB(-ex, ey + 0.028 * s, ez + 0.006, 0.04 * s, 0.01 * s, 0.012, browC, [0, 0, 0.15]));
  // mouth
  add('head', capB(0, hy - 0.06 * s, hr * 0.9, 0.045 * s, 0.009 * s, 0.01, L.female ? 0xa83a3a : 0x5a2a20));
  // beard / mustache
  const bc = L.hairColor;
  switch (L.beard) {
    case 'full':
      add('head', ball(0, hy - 0.07 * s, 0.03 * s, hr * 0.82, bc, 1.2, 0.85, 1.05, 10, 8));
      break;
    case 'long':
      add('head', ball(0, hy - 0.08 * s, 0.04 * s, hr * 0.8, bc, 1.15, 0.9, 1.0, 10, 8));
      add('head', ball(0, hy - 0.17 * s, 0.07 * s, hr * 0.55, bc, 1.1, 1.4, 0.7, 8, 6));
      break;
    case 'goatee':
      add('head', ball(0, hy - 0.1 * s, hr * 0.72, 0.035 * s, bc, 1, 1.5, 0.8, 6, 6));
      add('head', capB(0, hy - 0.04 * s, hr * 0.95, 0.07 * s, 0.014 * s, 0.015, bc));
      break;
    case 'handlebar':
      add('head', capB(0, hy - 0.04 * s, hr * 0.96, 0.09 * s, 0.016 * s, 0.016, bc));
      add('head', capB(0.05 * s, hy - 0.07 * s, hr * 0.9, 0.014 * s, 0.06 * s, 0.014, bc));
      add('head', capB(-0.05 * s, hy - 0.07 * s, hr * 0.9, 0.014 * s, 0.06 * s, 0.014, bc));
      break;
    case 'mustache':
      add('head', capB(0, hy - 0.038 * s, hr * 0.97, 0.085 * s, 0.02 * s, 0.018, bc));
      break;
    case 'stubble':
      add('head', ball(0, hy - 0.065 * s, 0.03 * s, hr * 0.76, new THREE.Color(skin).lerp(new THREE.Color(bc), 0.3).getHex(), 1.13, 0.7, 1.01, 10, 8));
      break;
  }
  // hair
  const hc = L.hairColor;
  const capHair = (scale = 1.06, thetaLen = 1.25) => {
    const g = new THREE.SphereGeometry(hr * scale, 14, 8, 0, TAU, 0, thetaLen);
    g.scale(0.94, 1.1, 1.04);
    g.rotateX(-0.25);
    g.translate(0, hy + 0.005 * s, -0.005);
    return place2(g, hc);
  };
  switch (L.hair) {
    case 'short': add('head', capHair(1.05, 1.15)); break;
    case 'buzz': add('head', capHair(1.02, 1.1)); break;
    case 'spiky':
      add('head', capHair(1.05, 1.1));
      for (let i = 0; i < 7; i++) add('head', place2(new THREE.ConeGeometry(0.025 * s, 0.07 * s, 5).rotateX(-0.4 + (i % 3) * 0.3).rotateZ((i - 3) * 0.25).translate((i - 3) * 0.02 * s, hy + hr * 1.05, -0.01 + (i % 2) * 0.02), hc));
      break;
    case 'mohawk':
      for (let i = 0; i < 6; i++) add('head', capB(0, hy + hr * 1.05, hr * (0.7 - i * 0.3), 0.025 * s, 0.1 * s, 0.05 * s, hc === 0x101010 ? 0xd02020 : hc));
      break;
    case 'long':
      add('head', capHair(1.07, 1.35));
      add('head', ball(0, hy - 0.08 * s, -0.06 * s, hr * 0.9, hc, 1.05, 1.9, 0.5, 10, 8), ['chest', hy - 0.25 * s, hy - 0.15 * s]);
      break;
    case 'pony':
      add('head', capHair(1.06, 1.25));
      add('head', ball(0, hy - 0.06 * s, -hr * 1.1, 0.04 * s, hc, 1, 2.6, 1, 8, 6));
      break;
    case 'mullet':
      add('head', capHair(1.06, 1.2));
      add('head', ball(0, hy - 0.09 * s, -0.07 * s, hr * 0.7, hc, 1.2, 1.4, 0.55, 8, 6));
      break;
    case 'bob':
      add('head', capHair(1.1, 1.5));
      break;
    default: break; // bald
  }
  // hats
  const hatc = L.hatColor;
  switch (L.hat) {
    case 'cowboy': {
      add('head', place2(new THREE.CylinderGeometry(hr * 2.0, hr * 2.0, 0.012 * s, 18).scale(1, 1, 0.85).translate(0, hy + hr * 0.62, 0), 0x6a4422 === hatc ? hatc : (hatc === 0x101010 ? 0x1a1410 : 0x8a5a2a)));
      add('head', place2(new THREE.CylinderGeometry(hr * 0.88, hr * 1.02, hr * 0.75, 14).translate(0, hy + hr * 0.98, 0), hatc === 0x101010 ? 0x1a1410 : 0x8a5a2a));
      add('head', place2(new THREE.CylinderGeometry(hr * 1.03, hr * 1.03, 0.025 * s, 14).translate(0, hy + hr * 0.7, 0), 0x2a1a10));
      break;
    }
    case 'cap':
      add('head', capHair(1.1, 1.35) && place2(new THREE.SphereGeometry(hr * 1.08, 14, 8, 0, TAU, 0, 1.45).scale(0.95, 0.9, 1.02).translate(0, hy + 0.02 * s, 0), hatc));
      add('head', capB(0, hy + hr * 0.45, hr * 1.15, hr * 1.4, 0.012 * s, hr * 0.9, hatc, [0.15, 0, 0]));
      break;
    case 'bandana':
      add('head', place2(new THREE.SphereGeometry(hr * 1.07, 14, 8, 0, TAU, 0, 1.3).scale(0.95, 1.0, 1.03).rotateX(-0.15).translate(0, hy + 0.005 * s, 0), hatc === 0xf0e8d8 ? 0xd02020 : hatc));
      add('head', ball(0, hy + 0.02 * s, -hr * 1.05, 0.03 * s, hatc === 0xf0e8d8 ? 0xd02020 : hatc, 1, 1, 1, 6, 5));
      break;
    case 'beanie':
      add('head', place2(new THREE.SphereGeometry(hr * 1.1, 14, 8, 0, TAU, 0, 1.4).scale(0.95, 1.15, 1.02).translate(0, hy + 0.01 * s, 0), hatc));
      break;
    case 'helmet':
      add('head', place2(new THREE.SphereGeometry(hr * 1.18, 14, 10, 0, TAU, 0, 1.55).translate(0, hy + 0.01 * s, 0), 0x101010));
      add('head', capB(0, hy + hr * 0.4, hr * 0.6, hr * 0.5, 0.02 * s, hr * 0.9, 0x303030));
      break;
    case 'sunhat':
      add('head', place2(new THREE.CylinderGeometry(hr * 1.8, hr * 1.8, 0.01 * s, 16).translate(0, hy + hr * 0.55, 0), 0xe8d8a8));
      add('head', place2(new THREE.SphereGeometry(hr * 1.05, 12, 8, 0, TAU, 0, 1.3).translate(0, hy + hr * 0.3, 0), 0xe8d8a8));
      add('head', place2(new THREE.CylinderGeometry(hr * 1.06, hr * 1.06, 0.02 * s, 12).translate(0, hy + hr * 0.6, 0), 0xd02020));
      break;
    case 'party':
      add('head', place2(new THREE.ConeGeometry(hr * 0.5, hr * 1.4, 10).translate(0, hy + hr * 1.5, 0), 0xf020a0));
      break;
  }
  if (L.mask) {
    add('head', place2(new THREE.SphereGeometry(hr * 1.04, 14, 10, 0, TAU, 0, 2.2).scale(0.94, 1.12, 1.02).translate(0, hy + 0.003, 0.004), L.topColor));
    add('head', capB(ex, ey, ez + 0.01, 0.05 * s, 0.03 * s, 0.01, 0xf0f0f0));
    add('head', capB(-ex, ey, ez + 0.01, 0.05 * s, 0.03 * s, 0.01, 0xf0f0f0));
  }

  // --- arms (lofted, muscle profile, sleeves by colour)
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    const ua = P['ua' + side], fa = P['fa' + side], ha = P['ha' + side];
    const sleeve = top === 'overall' ? skin : tc;
    const cuffC = top === 'jacket' || top === 'suit' ? L.topColor2 : sleeve;
    const upperLen = ua[1] - fa[1];
    const bic = armThick * (1.05 + mus * 0.35);
    const slY = sleeveLen >= 1 ? -1e9 : sleeveLen <= 0 ? 1e9 : ua[1] - upperLen * sleeveLen * 1.4;
    const ucol = (y) => (y > slY ? sleeve : L.tattoo && y < ua[1] - upperLen * 0.4 && y > ua[1] - upperLen * 0.85 ? (side === 'L' ? 0x3a4a5a : 0x4a3a48) : skin);
    const U = [[0.03, bic * 0.95, bic * 0.95, 0], [-0.02, bic * 1.02, bic, 0], [-upperLen * 0.4, bic * (1 + mus * 0.12), bic * 1.05, 0.012 * s], [-upperLen * 0.75, armThick * 0.95, armThick * 0.95, 0.005], [-upperLen - 0.02, armThick * 0.82, armThick * 0.85, 0]];
    if (sleeveLen > 0 && sleeveLen < 1) {
      // add a lip at sleeve end
      U.splice(2, 0, [slY - ua[1] + 0.006, bic * 1.12, bic * 1.1, 0.004], [slY - ua[1] - 0.006, bic * 0.99, bic * 0.97, 0.004]);
      U.sort((a, b) => b[0] - a[0]);
    }
    parts.push(loft(U.map((r) => ({ y: ua[1] + r[0], rx: r[1], rz: r[2], z: r[3], x: ua[0], c: ucol(ua[1] + r[0] - 0.001) })), 10, (y) => (y > ua[1] - 0.03 ? [[B['ua' + side], 0.6], [B.chest, 0.4]] : [[B['ua' + side], 1]]), { capBottom: false }));
    const foreLen = fa[1] - ha[1];
    const fcol = (y) => (sleeveLen >= 1 ? (y < ha[1] + 0.04 ? cuffC : sleeve) : L.tattoo && side === 'R' && y > ha[1] + foreLen * 0.35 && y < ha[1] + foreLen * 0.75 ? 0x3a4a5a : L.grease && y < ha[1] + 0.06 ? 0x4a3a30 : skin);
    const Fp = [[0.02, armThick * 0.84], [-foreLen * 0.25, armThick * (0.95 + mus * 0.2)], [-foreLen * 0.75, armThick * 0.68], [-foreLen, armThick * 0.6]];
    parts.push(loft(Fp.map((r) => ({ y: fa[1] + r[0], rx: r[1], rz: r[1] * 0.9, z: 0, x: fa[0], c: fcol(fa[1] + r[0]) })), 10, (y) => (y > fa[1] - 0.025 ? [[B['fa' + side], 0.55], [B['ua' + side], 0.45]] : [[B['fa' + side], 1]]), { capBottom: true }));
    // hand: palm, finger block, thumb, knuckles
    const hw = armThick * 1.1;
    add('ha' + side, ball(ha[0], ha[1] - 0.035 * s, 0.004, 1, skin, hw * 0.62, 0.05 * s, hw * 0.42, 8, 6));
    add('ha' + side, ball(ha[0], ha[1] - 0.08 * s, 0.012, 1, skin, hw * 0.6, 0.035 * s, hw * 0.45, 8, 6));
    add('ha' + side, ball(ha[0] - sx * 0.004, ha[1] - 0.045 * s, 0.028 * s, 0.016 * s, skin, 1, 1.5, 1, 6, 5));
  }

  // --- legs
  const shortsK = L.legs === 'shorts' ? 0.55 : 1.05;
  for (const side of ['L', 'R']) {
    const th = P['th' + side], sh = P['sh' + side], ft = P['ft' + side];
    const l1 = th[1] - sh[1], l2 = sh[1] - ft[1];
    const thR = legThick * (1.2 + mus * 0.25) * (fem ? 1.05 : 1);
    const bootH = L.legs === 'shorts' ? 0.09 * s : 0.24 * s;
    const bootTop = ft[1] + bootH;
    const pantsEnd = shortsK < 1 ? th[1] - l1 * shortsK : -1e9;
    const lc = (y) => (y < bootTop ? L.boots : y > pantsEnd ? legC : skin);
    const TH = [[0.06, thR * 1.0], [-l1 * 0.15, thR], [-l1 * 0.55, thR * 0.86], [-l1 * 0.95, legThick * 0.86], [-l1 - 0.02, legThick * 0.82]];
    if (shortsK < 1) {
      const yy = pantsEnd - th[1];
      TH.push([yy + 0.006, thR * 0.95], [yy - 0.006, thR * 0.82]);
      TH.sort((a, b) => b[0] - a[0]);
    }
    parts.push(loft(TH.map((r) => ({ y: th[1] + r[0], rx: r[1], rz: r[1] * 1.02, z: 0, x: th[0], c: lc(th[1] + r[0] + (r[0] < -l1 * 0.6 && shortsK < 1 ? 0 : 0.001)) })), 10, (y) => (y > th[1] - 0.06 ? [[B['th' + side], 0.55], [B.hips, 0.45]] : [[B['th' + side], 1]])));
    const SH = [[0.02, legThick * 0.82, 0], [-l2 * 0.28, legThick * 0.92, -0.012 * s], [-(l2 - bootH) + 0.012, legThick * 0.7, 0], [-(l2 - bootH) + 0.001, legThick * (L.legs === 'shorts' ? 0.68 : 0.8), 0], [-(l2 - bootH) - 0.001, legThick * (L.legs === 'shorts' ? 0.7 : 0.84), 0], [-l2 + 0.01, legThick * 0.8, 0]];
    parts.push(loft(SH.map((r) => ({ y: sh[1] + r[0], rx: r[1], rz: r[1], z: r[2], x: sh[0], c: lc(sh[1] + r[0] + 0.0001) })), 10, (y) => (y > sh[1] - 0.04 ? [[B['sh' + side], 0.55], [B['th' + side], 0.45]] : [[B['sh' + side], 1]]), { capBottom: true }));
    // foot: boot body + toe + sole
    add('ft' + side, ball(ft[0], ft[1] - 0.035 * s, 0.045 * s, 1, L.boots, legThick * 0.85, 0.06 * s, 0.13 * s, 10, 6));
    add('ft' + side, capB(ft[0], ft[1] - 0.075 * s, 0.045 * s, legThick * 1.6, 0.02 * s, 0.26 * s, 0x141008));
  }

  // merge
  const geom = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();

  // skeleton
  const bones = BONES.map((n) => {
    const b = new THREE.Bone();
    b.name = n;
    return b;
  });
  BONES.forEach((n, i) => {
    const p = PARENT[n];
    const pos = P[n];
    if (p) {
      const pp = P[p];
      bones[i].position.set(pos[0] - pp[0], pos[1] - pp[1], pos[2] - pp[2]);
      bones[B[p]].add(bones[i]);
    } else bones[i].position.set(pos[0], pos[1], pos[2]);
  });
  const skel = new THREE.Skeleton(bones);
  const mesh = new THREE.SkinnedMesh(geom, charMat());
  mesh.add(bones[0]);
  mesh.bind(skel);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // fixed bounds (skinned bounds are expensive to recompute) so the renderer can frustum-cull characters
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0 * s, 0), 1.7 * s);
  mesh.frustumCulled = true;
  return { mesh, bones, P, s };
}

// ---------------------------------------------------------------- animation
const NB = BONES.length;
// pose buffer: NB*3 euler angles + rootY offset
const mkPose = () => ({ r: new Float32Array(NB * 3), y: 0, z: 0 });
const setR = (p, b, x, y = 0, z = 0) => {
  const i = B[b] * 3;
  p.r[i] = x;
  p.r[i + 1] = y;
  p.r[i + 2] = z;
};
const addR = (p, b, x, y = 0, z = 0) => {
  const i = B[b] * 3;
  p.r[i] += x;
  p.r[i + 1] += y;
  p.r[i + 2] += z;
};
const S = Math.sin, C = Math.cos;

function base(p, c) {
  const o = 0.1 + c.bulk * 0.06 + c.muscle * 0.1;
  setR(p, 'uaL', 0.05, 0, o);
  setR(p, 'uaR', 0.05, 0, -o);
  setR(p, 'faL', -0.18);
  setR(p, 'faR', -0.18);
}
function breathe(p, t, k = 1) {
  addR(p, 'chest', S(t * 1.7) * 0.02 * k);
  addR(p, 'uaL', 0, 0, S(t * 1.7) * 0.015 * k);
  addR(p, 'uaR', 0, 0, -S(t * 1.7) * 0.015 * k);
}
function walkCycle(p, c, ph, amp, armAmp, lean = 0.05) {
  const s1 = S(ph), c1 = C(ph);
  setR(p, 'thL', -s1 * amp - 0.05);
  setR(p, 'thR', s1 * amp - 0.05);
  setR(p, 'shL', Math.max(0, -c1) * amp * 1.6 + 0.08);
  setR(p, 'shR', Math.max(0, c1) * amp * 1.6 + 0.08);
  setR(p, 'ftL', s1 * 0.2 * amp);
  setR(p, 'ftR', -s1 * 0.2 * amp);
  addR(p, 'uaL', s1 * armAmp);
  addR(p, 'uaR', -s1 * armAmp);
  addR(p, 'faL', -0.2 - Math.max(0, s1) * armAmp * 0.8);
  addR(p, 'faR', -0.2 - Math.max(0, -s1) * armAmp * 0.8);
  setR(p, 'hips', 0, s1 * 0.12, 0);
  setR(p, 'spine', lean, -s1 * 0.08, 0);
  setR(p, 'chest', 0, -s1 * 0.08 * (1 + c.swagger), S(ph) * 0.03 * c.swagger);
  p.y = Math.abs(c1) * 0.035 * amp * 2 - 0.025;
}

export const ANIMS = {
  idle(p, t, c) {
    base(p, c);
    breathe(p, t);
    const w = S(t * 0.4 + c.seed) * 0.04;
    setR(p, 'hips', 0, 0, w);
    setR(p, 'spine', 0, 0, -w * 0.6);
    setR(p, 'thL', 0, 0, -w);
    setR(p, 'thR', 0, 0, -w);
    setR(p, 'head', S(t * 0.3 + c.seed) * 0.05, S(t * 0.23 + c.seed * 2) * 0.3, 0);
    if (c.swagger > 0.5) {
      // thumbs in belt
      setR(p, 'uaL', 0.1, 0, 0.35);
      setR(p, 'faL', -0.9, 0.5, 0);
      setR(p, 'uaR', 0.1, 0, -0.35);
      setR(p, 'faR', -0.9, -0.5, 0);
    }
  },
  walk(p, t, c) {
    base(p, c);
    walkCycle(p, c, c.phase, 0.45, 0.35);
  },
  run(p, t, c) {
    base(p, c);
    walkCycle(p, c, c.phase, 0.8, 0.8, 0.22);
    addR(p, 'faL', -0.9);
    addR(p, 'faR', -0.9);
    p.y *= 1.6;
  },
  flee(p, t, c) {
    base(p, c);
    walkCycle(p, c, c.phase, 0.85, 0.2, 0.25);
    setR(p, 'uaL', -0.4 + S(t * 14) * 0.5, 0, 2.2);
    setR(p, 'uaR', -0.4 + C(t * 13) * 0.5, 0, -2.2);
    setR(p, 'faL', -0.6);
    setR(p, 'faR', -0.6);
    p.y *= 1.6;
  },
  sit(p, t, c) {
    base(p, c);
    breathe(p, t);
    setR(p, 'thL', -1.5, 0, -0.1);
    setR(p, 'thR', -1.5, 0, 0.1);
    setR(p, 'shL', 1.45);
    setR(p, 'shR', 1.45);
    setR(p, 'spine', -0.05);
    setR(p, 'uaL', -0.35, 0, 0.15);
    setR(p, 'uaR', -0.35, 0, -0.15);
    setR(p, 'faL', -0.8);
    setR(p, 'faR', -0.8);
    setR(p, 'head', S(t * 0.3 + c.seed) * 0.05, S(t * 0.21 + c.seed) * 0.35, 0);
    p.y = -0.47 * c.s;
  },
  sitDrink(p, t, c) {
    ANIMS.sit(p, t, c);
    drinkArm(p, t, c);
  },
  drink(p, t, c) {
    ANIMS.idle(p, t, c);
    drinkArm(p, t, c);
  },
  smoke(p, t, c) {
    ANIMS.idle(p, t, c);
    const ph = (t * 0.22 + c.seed) % 1;
    const k = ph < 0.25 ? S((ph / 0.25) * Math.PI) : 0;
    setR(p, 'uaR', -0.5 - k * 0.6, 0, -0.25 - k * 0.1);
    setR(p, 'faR', -1.4 - k * 0.85, -0.3, 0);
    setR(p, 'uaL', 0.1, 0, 0.3);
    setR(p, 'faL', -1.2, 0.6, 0);
  },
  talk(p, t, c) {
    ANIMS.idle(p, t, c);
    const g = S(t * 3.1 + c.seed) * 0.5 + 0.5;
    setR(p, 'uaR', -0.35 - g * 0.5, 0, -0.25);
    setR(p, 'faR', -0.9 - g * 0.4, S(t * 2.3) * 0.4, 0);
    if (S(t * 0.7 + c.seed) > 0.3) {
      setR(p, 'uaL', -0.3 - (1 - g) * 0.4, 0, 0.3);
      setR(p, 'faL', -1.0);
    }
    addR(p, 'head', S(t * 4 + c.seed) * 0.06, S(t * 1.3) * 0.15, 0);
  },
  laugh(p, t, c) {
    ANIMS.idle(p, t, c);
    const b = Math.abs(S(t * 9)) * 0.1;
    setR(p, 'spine', 0.15 + b);
    setR(p, 'head', -0.35 + b, 0, 0);
    setR(p, 'uaL', -0.2, 0, 0.35);
    setR(p, 'faL', -1.3, 0.4, 0);
    setR(p, 'uaR', -0.4, 0, -0.3);
    setR(p, 'faR', -1.0);
    p.y = -b * 0.1;
  },
  argue(p, t, c) {
    base(p, c);
    const g = S(t * 5 + c.seed);
    setR(p, 'spine', 0.15);
    setR(p, 'chest', 0.1, g * 0.1, 0);
    setR(p, 'uaR', -1.2 + g * 0.3, 0, -0.2);
    setR(p, 'faR', -0.3 + g * 0.4);
    setR(p, 'uaL', -0.3 - g * 0.3, 0, 0.6);
    setR(p, 'faL', -1.2);
    setR(p, 'head', 0.1 + g * 0.08, 0, 0);
  },
  cheer(p, t, c) {
    base(p, c);
    const k = S(t * 8 + c.seed) * 0.5 + 0.5;
    setR(p, 'uaL', -0.3, 0, 2.5 + k * 0.3);
    setR(p, 'uaR', -0.3, 0, -2.5 - k * 0.3);
    setR(p, 'faL', -0.3 - k * 0.6);
    setR(p, 'faR', -0.3 - k * 0.6);
    setR(p, 'head', -0.3, 0, 0);
    setR(p, 'spine', -0.1);
    p.y = Math.abs(S(t * 8 + c.seed)) * 0.08;
  },
  clap(p, t, c) {
    base(p, c);
    const k = S(t * 14 + c.seed);
    setR(p, 'uaL', -0.9, 0, 0.05 + k * 0.15);
    setR(p, 'uaR', -0.9, 0, -0.05 - k * 0.15);
    setR(p, 'faL', -1.1, -0.6, 0);
    setR(p, 'faR', -1.1, 0.6, 0);
    breathe(p, t);
  },
  dance(p, t, c) {
    base(p, c);
    const st = c.danceStyle;
    const b = t * (st === 2 ? 5.2 : 4.4) + c.seed;
    const k = S(b);
    p.y = Math.abs(S(b)) * 0.06 - 0.04;
    setR(p, 'hips', 0, k * 0.25, k * 0.1);
    setR(p, 'chest', 0, -k * 0.2, -k * 0.08);
    setR(p, 'thL', -0.2 - Math.max(0, k) * 0.4);
    setR(p, 'shL', 0.3 + Math.max(0, k) * 0.6);
    setR(p, 'thR', -0.2 - Math.max(0, -k) * 0.4);
    setR(p, 'shR', 0.3 + Math.max(0, -k) * 0.6);
    if (st === 0) {
      setR(p, 'uaL', -0.6 + k * 0.4, 0, 0.8);
      setR(p, 'uaR', -0.6 - k * 0.4, 0, -0.8);
      setR(p, 'faL', -1.4);
      setR(p, 'faR', -1.4);
    } else if (st === 1) {
      // headbang + horns up
      setR(p, 'neck', 0.4 + S(b * 2) * 0.35);
      setR(p, 'head', 0.2 + S(b * 2) * 0.3);
      setR(p, 'uaR', -0.3, 0, -2.6);
      setR(p, 'faR', -0.2);
      setR(p, 'uaL', -0.6, 0, 0.4);
      setR(p, 'faL', -1.6);
    } else {
      setR(p, 'uaL', 0, 0, 2.2 + k * 0.6);
      setR(p, 'uaR', 0, 0, -2.2 + k * 0.6);
      setR(p, 'faL', -0.4);
      setR(p, 'faR', -0.4);
      setR(p, 'head', -0.2, k * 0.3, 0);
    }
  },
  fight(p, t, c) {
    base(p, c);
    const b = S(t * 6 + c.seed);
    setR(p, 'thL', -0.35, 0, 0.12);
    setR(p, 'thR', 0.15, 0, -0.12);
    setR(p, 'shL', 0.5);
    setR(p, 'shR', 0.35);
    setR(p, 'spine', 0.15, 0.35, 0);
    setR(p, 'uaL', -1.0, 0, 0.3);
    setR(p, 'faL', -2.1);
    setR(p, 'uaR', -0.8, 0, -0.35);
    setR(p, 'faR', -2.2);
    setR(p, 'head', 0.15, -0.3, 0);
    p.y = -0.06 + b * 0.02;
  },
  punch(p, t, c) {
    ANIMS.fight(p, t, c);
    const k = S(Math.min(1, c.actT * 4) * Math.PI);
    setR(p, 'uaR', -0.8 - k * 0.75, 0, -0.35 + k * 0.25);
    setR(p, 'faR', -2.2 + k * 2.1);
    addR(p, 'chest', 0, -k * 0.5, 0);
  },
  hit(p, t, c) {
    base(p, c);
    const k = Math.max(0, 1 - c.actT * 2.5);
    setR(p, 'spine', -0.4 * k);
    setR(p, 'head', -0.5 * k, 0.3 * k, 0);
    setR(p, 'uaL', -0.3, 0, 0.9 * k);
    setR(p, 'uaR', -0.3, 0, -0.9 * k);
  },
  knocked(p, t, c) {
    base(p, c);
    setR(p, 'hips', -1.5);
    setR(p, 'uaL', 0.3, 0, 1.2);
    setR(p, 'uaR', 0.3, 0, -1.4);
    setR(p, 'thL', 0.1, 0, 0.2);
    setR(p, 'thR', -0.3, 0, -0.1);
    setR(p, 'shR', 0.6);
    setR(p, 'head', -0.2, 0.6, 0);
    p.y = -0.78 * c.s;
    p.z = -0.0;
  },
  work(p, t, c) {
    base(p, c);
    const k = S(t * 7 + c.seed);
    setR(p, 'spine', 0.5);
    setR(p, 'chest', 0.35);
    setR(p, 'thL', -0.2);
    setR(p, 'thR', -0.1);
    setR(p, 'shL', 0.25);
    setR(p, 'uaR', -0.9 + k * 0.25, 0, -0.2);
    setR(p, 'faR', -0.6 + k * 0.3);
    setR(p, 'uaL', -0.8, 0, 0.3);
    setR(p, 'faL', -0.7);
    setR(p, 'head', 0.2, 0, 0);
  },
  crouchWork(p, t, c) {
    base(p, c);
    const k = S(t * 5 + c.seed);
    setR(p, 'thL', -1.8, 0, 0.2);
    setR(p, 'thR', -1.2, 0, -0.2);
    setR(p, 'shL', 2.2);
    setR(p, 'shR', 2.3);
    setR(p, 'spine', 0.45);
    setR(p, 'uaR', -1.0 + k * 0.3, 0, -0.1);
    setR(p, 'faR', -0.5);
    setR(p, 'uaL', -0.9, 0, 0.2);
    setR(p, 'faL', -0.5 + k * 0.2);
    p.y = -0.45 * c.s;
  },
  flex(p, t, c) {
    base(p, c);
    const k = S(t * 2 + c.seed) * 0.5 + 0.5;
    setR(p, 'uaL', 0, 0, 1.5);
    setR(p, 'uaR', 0, 0, -1.5);
    setR(p, 'faL', 0, 0, 1.7 + k * 0.3);
    setR(p, 'faR', 0, 0, -1.7 - k * 0.3);
    setR(p, 'spine', -0.08);
    setR(p, 'chest', -0.08 * k);
    setR(p, 'head', -0.15, S(t) * 0.2, 0);
  },
  armwrestle(p, t, c) {
    base(p, c);
    const k = S(t * 3 + c.seed) * 0.1 + (c.strain || 0);
    setR(p, 'spine', 0.55);
    setR(p, 'chest', 0.15, 0.2, 0);
    setR(p, 'thL', -0.3);
    setR(p, 'thR', 0.1);
    setR(p, 'shL', 0.3);
    setR(p, 'uaR', -1.3, 0, -0.1);
    setR(p, 'faR', -1.2 + k, 0, 0);
    setR(p, 'uaL', -0.9, 0, 0.3);
    setR(p, 'faL', -0.6);
    setR(p, 'head', -0.3, 0, 0);
  },
  lean(p, t, c) {
    base(p, c);
    breathe(p, t);
    setR(p, 'hips', 0, 0, 0.08);
    setR(p, 'spine', -0.12);
    setR(p, 'thL', -0.1, 0, -0.18);
    setR(p, 'thR', 0.05, 0, 0.0);
    setR(p, 'uaL', -0.45, 0.4, -0.05);
    setR(p, 'faL', -1.85, 0.4, 0);
    setR(p, 'uaR', -0.45, -0.4, 0.05);
    setR(p, 'faR', -1.85, -0.4, 0);
    setR(p, 'head', S(t * 0.25 + c.seed) * 0.05, S(t * 0.2 + c.seed) * 0.4, 0);
  },
  point(p, t, c) {
    ANIMS.idle(p, t, c);
    setR(p, 'uaR', -1.5, 0, -0.1);
    setR(p, 'faR', -0.1);
    setR(p, 'head', 0, 0, 0);
  },
  wave(p, t, c) {
    ANIMS.idle(p, t, c);
    setR(p, 'uaR', -0.2, 0, -2.4);
    setR(p, 'faR', 0, 0, -0.4 + S(t * 10) * 0.4);
  },
  swim(p, t, c) {
    base(p, c);
    const k = t * 4 + c.seed;
    setR(p, 'hips', 1.35);
    setR(p, 'uaL', -1.5 + S(k) * 1.6, 0, 0.3);
    setR(p, 'uaR', -1.5 - S(k) * 1.6, 0, -0.3);
    setR(p, 'thL', S(k * 2) * 0.3);
    setR(p, 'thR', -S(k * 2) * 0.3);
    setR(p, 'head', -0.9, 0, 0);
    p.y = -1.0 * c.s;
  },
  tread(p, t, c) {
    base(p, c);
    const k = t * 3 + c.seed;
    setR(p, 'uaL', -0.3, 0, 1.2 + S(k) * 0.3);
    setR(p, 'uaR', -0.3, 0, -1.2 - S(k) * 0.3);
    setR(p, 'thL', -0.4 + S(k) * 0.3);
    setR(p, 'thR', -0.4 - S(k) * 0.3);
    setR(p, 'shL', 0.6);
    setR(p, 'shR', 0.6);
    p.y = -1.25 * c.s + S(k) * 0.03;
  },
  ride(p, t, c) {
    base(p, c);
    setR(p, 'thL', -1.3, 0, 0.25);
    setR(p, 'thR', -1.3, 0, -0.25);
    setR(p, 'shL', 1.1);
    setR(p, 'shR', 1.1);
    setR(p, 'spine', 0.25);
    setR(p, 'uaL', -1.1, 0, 0.35);
    setR(p, 'uaR', -1.1, 0, -0.35);
    setR(p, 'faL', -0.4);
    setR(p, 'faR', -0.4);
    p.y = -0.38 * c.s;
  },
  drive(p, t, c) {
    ANIMS.sit(p, t, c);
    setR(p, 'uaL', -1.0, 0, 0.2);
    setR(p, 'uaR', -1.0, 0, -0.2);
    setR(p, 'faL', -0.7);
    setR(p, 'faR', -0.7);
  },
  guitar(p, t, c) {
    ANIMS.idle(p, t, c);
    const k = S(t * 12);
    setR(p, 'uaR', -0.35, 0, -0.35);
    setR(p, 'faR', -1.4 + k * 0.15, 0.6, 0);
    setR(p, 'uaL', -0.9, 0.5, 0.6);
    setR(p, 'faL', -1.1, 0, 0);
    setR(p, 'neck', 0.2 + Math.abs(S(t * 4)) * 0.3);
    setR(p, 'thL', -0.15);
    setR(p, 'shL', 0.2);
    p.y = -0.03 + Math.abs(S(t * 4)) * 0.03;
  },
  sing(p, t, c) {
    ANIMS.idle(p, t, c);
    setR(p, 'uaR', -0.6, 0, -0.3);
    setR(p, 'faR', -2.2, -0.3, 0);
    const k = S(t * 2.2);
    setR(p, 'uaL', -0.5 + k * 0.4, 0, 0.9 + k * 0.6);
    setR(p, 'faL', -0.4);
    setR(p, 'head', -0.15 + Math.abs(S(t * 4)) * 0.1, 0, 0);
  },
  drums(p, t, c) {
    ANIMS.sit(p, t, c);
    const k = S(t * 14), k2 = S(t * 14 + 1.5);
    setR(p, 'uaL', -0.8 + k * 0.3, 0, 0.4);
    setR(p, 'uaR', -0.8 + k2 * 0.3, 0, -0.4);
    setR(p, 'faL', -0.9 + k * 0.4);
    setR(p, 'faR', -0.9 + k2 * 0.4);
    setR(p, 'neck', 0.15 + Math.abs(S(t * 7)) * 0.25);
  },
  grill(p, t, c) {
    ANIMS.idle(p, t, c);
    const ph = (t * 0.5 + c.seed) % 1;
    const k = ph < 0.2 ? S((ph / 0.2) * Math.PI) : 0;
    setR(p, 'spine', 0.2);
    setR(p, 'uaR', -0.9 - k * 0.5, 0, -0.2);
    setR(p, 'faR', -0.6 - k * 0.6);
    setR(p, 'uaL', -0.3, 0, 0.35);
    setR(p, 'faL', -1.0);
    setR(p, 'head', 0.4, 0, 0);
  },
  fish(p, t, c) {
    ANIMS.idle(p, t, c);
    setR(p, 'uaR', -0.9, 0, -0.1);
    setR(p, 'faR', -0.6, 0.3, 0);
    setR(p, 'uaL', -0.7, 0, 0.3);
    setR(p, 'faL', -0.9, -0.3, 0);
    addR(p, 'uaR', S(t * 0.8) * 0.05);
  },
  sunbathe(p, t, c) {
    base(p, c);
    setR(p, 'hips', -1.5);
    setR(p, 'uaL', -2.6, 0, 0.6);
    setR(p, 'uaR', -2.6, 0, -0.6);
    setR(p, 'faL', -1.6);
    setR(p, 'faR', -1.6);
    setR(p, 'thL', 0.05, 0, 0.1);
    setR(p, 'thR', -0.5, 0, -0.05);
    setR(p, 'shR', 0.9);
    p.y = -0.72 * c.s;
  },
  lift(p, t, c) {
    base(p, c);
    const k = S(t * 2.5 + c.seed) * 0.5 + 0.5;
    setR(p, 'uaL', -0.15, 0, 0.25);
    setR(p, 'uaR', -0.15, 0, -0.25);
    setR(p, 'faL', -0.3 - k * 2.0);
    setR(p, 'faR', -0.3 - k * 2.0);
    setR(p, 'head', -0.1 * k, 0, 0);
    breathe(p, t, 2);
  },
  pushups(p, t, c) {
    base(p, c);
    const k = S(t * 3 + c.seed) * 0.5 + 0.5;
    setR(p, 'hips', 1.42);
    setR(p, 'uaL', -1.55 + k * 0.6, 0, 0.35);
    setR(p, 'uaR', -1.55 + k * 0.6, 0, -0.35);
    setR(p, 'faL', -0.2 - k * 0.9 + 0.9);
    setR(p, 'faR', -0.2 - k * 0.9 + 0.9);
    setR(p, 'head', -0.6, 0, 0);
    p.y = -0.6 * c.s - k * 0.15;
    p.z = 0;
  },
  bull(p, t, c) {
    ANIMS.ride(p, t, c);
    const k = S(t * 9 + c.seed);
    setR(p, 'uaR', -0.5, 0, -2.6 + k * 0.4);
    setR(p, 'faR', -0.3);
    addR(p, 'spine', k * 0.2, 0, k * 0.15);
  },
  cower(p, t, c) {
    base(p, c);
    setR(p, 'thL', -1.0, 0, 0.2);
    setR(p, 'thR', -1.0, 0, -0.2);
    setR(p, 'shL', 1.9);
    setR(p, 'shR', 1.9);
    setR(p, 'spine', 0.7);
    setR(p, 'uaL', -2.4, 0, 0.5);
    setR(p, 'uaR', -2.4, 0, -0.5);
    setR(p, 'faL', -1.8);
    setR(p, 'faR', -1.8);
    p.y = -0.4 * c.s + S(t * 30) * 0.005;
  },
  tug(p, t, c) {
    base(p, c);
    const k = S(t * 6 + c.seed) * 0.05;
    setR(p, 'spine', -0.45 + k);
    setR(p, 'thL', -0.6);
    setR(p, 'thR', 0.2);
    setR(p, 'shL', 0.4);
    setR(p, 'uaL', -1.3, 0, 0.1);
    setR(p, 'uaR', -1.3, 0, -0.1);
    setR(p, 'faL', -0.2);
    setR(p, 'faR', -0.2);
    p.y = -0.12;
  },
  photo(p, t, c) {
    ANIMS.idle(p, t, c);
    setR(p, 'uaL', -1.0, 0, -0.1);
    setR(p, 'uaR', -1.0, 0, 0.1);
    setR(p, 'faL', -1.6, 0, 0);
    setR(p, 'faR', -1.6, 0, 0);
  },
  shrug(p, t, c) {
    ANIMS.idle(p, t, c);
    const k = Math.max(0, S(t * 2));
    setR(p, 'uaL', -0.2, 0, 0.5 + k * 0.2);
    setR(p, 'uaR', -0.2, 0, -0.5 - k * 0.2);
    setR(p, 'faL', -1.2, 0, -0.6);
    setR(p, 'faR', -1.2, 0, 0.6);
    setR(p, 'head', 0, 0, 0.15 * k);
  },
};

function drinkArm(p, t, c) {
  const ph = (t * 0.16 + c.seed * 0.37) % 1;
  const k = ph < 0.3 ? S((ph / 0.3) * Math.PI) : 0;
  setR(p, 'uaR', -0.45 - k * 0.75, 0, -0.28);
  setR(p, 'faR', -1.2 - k * 0.95, -0.25 * k, 0);
  setR(p, 'haR', -0.3 * k, 0, 0);
  addR(p, 'head', -0.35 * k, 0, 0);
}

// ---------------------------------------------------------------- Character runtime
export class Character {
  constructor(look) {
    this.look = look;
    const b = buildCharacter(look);
    this.mesh = b.mesh;
    this.bones = b.bones;
    this.s = b.s;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    this.anim = 'idle';
    this.prevAnim = 'idle';
    this.fade = 1;
    this.t = Math.random() * 100;
    this.phase = 0;
    this.actT = 0;
    this.seed = (look.seed % 1000) / 100;
    this.bulk = look.bulk;
    this.muscle = look.muscle;
    this.swagger = look.arch === 'biker' || look.arch === 'wrestler' || look.arch === 'cowboy' || look.arch === 'bodybuilder' || look.arch === 'security' ? 0.4 + Math.random() * 0.6 : Math.random() * 0.4;
    this.danceStyle = look.arch === 'rocker' || look.arch === 'biker' ? 1 : Math.floor(Math.random() * 3);
    this.pa = mkPose();
    this.pb = mkPose();
    this.held = { R: null, L: null };
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.lookTarget = null;
    this.lod = 0;
    this.updateAcc = 0;
  }
  play(name, fade = 0.25) {
    if (name === this.anim) return;
    if (!ANIMS[name]) name = 'idle';
    this.prevAnim = this.anim;
    this.anim = name;
    this.fade = 0;
    this.fadeDur = fade;
    this.actT = 0;
  }
  hold(item, hand = 'R') {
    const cur = this.held[hand];
    if (cur && cur.userData.item === item) return;
    if (cur) {
      cur.parent && cur.parent.remove(cur);
      this.held[hand] = null;
    }
    if (!item) return;
    const m = itemMesh(item);
    if (!m) return;
    const bone = this.bones[B['ha' + hand]];
    m.position.set(0, -0.08 * this.s, 0.04);
    if (item === 'cigar' || item === 'cig') {
      m.position.set(0, -0.09 * this.s, 0.03);
      m.rotation.set(0, -Math.PI / 2, 0);
    } else if (item === 'guitar') {
      m.position.set(0.15, -0.05, 0.1);
      m.rotation.set(0.2, 0, 0.5);
    } else if (item === 'rod') {
      m.rotation.set(1.1, 0, 0);
    } else if (item === 'mic') {
      m.rotation.set(-0.3, 0, 0);
    } else if (item === 'flag' || item === 'sign') {
      m.rotation.set(0, 0, 0);
    } else m.rotation.set(0, 0, 0);
    bone.add(m);
    this.held[hand] = m;
  }
  update(dt, camPos) {
    this.t += dt;
    this.actT += dt;
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / (this.fadeDur || 0.25));
    const pa = this.pa, pb = this.pb;
    pa.r.fill(0);
    pa.y = 0;
    pa.z = 0;
    ANIMS[this.anim](pa, this.t, this);
    let pose = pa;
    if (this.fade < 1) {
      pb.r.fill(0);
      pb.y = 0;
      pb.z = 0;
      ANIMS[this.prevAnim](pb, this.t, this);
      const f = this.fade * this.fade * (3 - 2 * this.fade);
      for (let i = 0; i < pa.r.length; i++) pa.r[i] = pb.r[i] + (pa.r[i] - pb.r[i]) * f;
      pa.y = pb.y + (pa.y - pb.y) * f;
    }
    // head look-at
    const bones = this.bones;
    for (let i = 1; i < NB; i++) {
      const bb = bones[i];
      bb.rotation.set(pose.r[i * 3], pose.r[i * 3 + 1], pose.r[i * 3 + 2]);
    }
    if (this.lookTarget) {
      const g = this.group;
      const dx = this.lookTarget.x - g.position.x, dz = this.lookTarget.z - g.position.z;
      let yaw = Math.atan2(dx, dz) - g.rotation.y;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      yaw = clamp(yaw, -1.1, 1.1);
      this.lookYaw = lerp(this.lookYaw, yaw, Math.min(1, dt * 5));
    } else this.lookYaw = lerp(this.lookYaw, 0, Math.min(1, dt * 3));
    bones[B.head].rotation.y += this.lookYaw * 0.65;
    bones[B.neck].rotation.y += this.lookYaw * 0.35;
    bones[B.hips].position.y = 0.95 * this.s + pose.y;
    bones[B.hips].position.z = pose.z;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
  }
}
