// World layout: roads, HELL YEAH Plaza, and district hooks.
import * as THREE from 'three';
import { G, registerLight } from '../render/renderer.js';
import { mat, signTexture, paintTexture } from '../render/textures.js';
import { geo, Builder, mtx, Static } from '../render/geo.js';
import { placeProp, Spots, Interactables, Anims } from './props.js';
import { building, neonSign, saloonDoors } from './buildings.js';
import { road, rectPatch, circlePatch, patch } from './ground.js';
import { Col } from './collide.js';
import { FX } from '../fx/particles.js';
import { spawnVehicle } from '../vehicles/vehicle.js';
import { makeRng, TAU } from '../core/util.js';

export const Zones = [];
export const Places = {}; // named points of interest for AI / events
const fxList = [];

export function zone(name, x, z, r, ambience) {
  Zones.push({ name, x, z, r, ambience });
}
export function zoneAt(x, z) {
  let best = null, bd = 1e9;
  for (const zn of Zones) {
    const d = Math.hypot(x - zn.x, z - zn.z) / zn.r;
    if (d < 1 && d < bd) {
      bd = d;
      best = zn;
    }
  }
  return best;
}

function P(name, x, z, ry = 0, o = {}, y = 0) {
  const r = placeProp(name, x, z, ry, o, y);
  if (r && r.fx) for (const f of r.fx) fxList.push(FX.emitter(f.type, f.x, f.y, f.z, f.s));
  return r;
}
export { P as prop };

export function interact(obj) {
  Interactables.push(obj);
  return obj;
}

// ------------------------------------------------------------------ roads
export const RoadPaths = [];
function R(pts, w = 9, o) {
  road(pts, w, o);
  RoadPaths.push({ pts, w });
}
function buildRoads() {
  // ring road around the plaza
  const ring = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU;
    ring.push([Math.cos(a) * 62, Math.sin(a) * 58]);
  }
  R(ring, 10);
  // spokes
  R([[62, 0], [100, 0]], 10);
  R([[0, -58], [0, -100]], 10);
  R([[-62, -6], [-80, -12], [-98, -20]], 10);
  R([[-44, 41], [-70, 70], [-95, 92]], 9);
  R([[44, 41], [68, 70], [88, 98]], 9);
  R([[0, 58], [0, 46]], 10, { lines: false });
  // outer loop linking the districts
  const outer = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * TAU;
    const rr = 200 + Math.sin(a * 3) * 12;
    outer.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.92]);
  }
  R(outer, 9);
  R([[100, 0], [200, 0]], 9);
  R([[0, -100], [0, -183]], 9);
  R([[-98, -20], [-198, -30]], 9);
  R([[88, 98], [140, 140]], 9);
  R([[-95, 92], [-140, 130]], 9);
}

// ------------------------------------------------------------------ the bar
function buildBar() {
  const bx = 0, bz = -30;
  const B = building({
    x: bx, z: bz, ry: 0, w: 26, d: 14, h: 5.2, wall: 'siding', wallTint: 0x8a5a3a, trim: 0x2a160c, roof: 'flat', open: true, floor: 'wood', ceiling: 0x2a1810,
    doors: [{ side: 'front', o: 0, w: 2.2, h: 2.6 }, { side: 'right', o: 3, w: 1.4, h: 2.3 }, { side: 'back', o: -9, w: 1.4, h: 2.3 }],
    windows: [{ side: 'front', o: -9, w: 3.2, h: 1.5, y0: 1.1 }, { side: 'front', o: -4.5, w: 2.6, h: 1.5, y0: 1.1 }, { side: 'front', o: 4.5, w: 2.6, h: 1.5, y0: 1.1 }, { side: 'front', o: 9, w: 3.2, h: 1.5, y0: 1.1 }, { side: 'left', o: -2, w: 2.5, h: 1.4, y0: 1.2 }, { side: 'left', o: 3, w: 2.5, h: 1.4, y0: 1.2 }],
    porch: { depth: 3.2 },
    glassLit: 0xffb060,
  });
  Places.barDoor = { x: bx, z: bz + 7 + 0.5 };
  Places.barInside = { x: bx, z: bz };
  const doors = saloonDoors(bx, bz + 7, 0, 2.0);
  Places.saloonDoors = doors;
  // false facade on top (western style) with the giant sign
  const fb = new Builder();
  fb.add(mat('siding', { tint: 0x7a4a2a }), geo.box(18, 3.2, 0.3, { y: 5.2 + 1.6, z: 7, uv: 2.5 }));
  fb.add(mat('vc'), geo.box(18.4, 0.3, 0.5, { y: 8.4, z: 7, color: 0x2a160c }));
  fb.toStatic(mtx(bx, 0, bz, 0));
  neonSign(['HELL YEAH', { t: 'SALOON', scale: 0.6, c: '#fff0c0' }], bx, 6.9, bz + 7.2, 0, 15, 3, '#ff3a1a', { light: 2.5, range: 18, size: 140 });
  // giant rooftop beer bottle
  const bb = new Builder();
  bb.add(mat('vcShiny'), geo.lathe([[0, 0], [1.1, 0], [1.15, 0.3], [1.15, 4.2], [1.0, 4.9], [0.45, 5.9], [0.4, 7.4], [0.48, 7.5], [0.48, 7.8], [0, 7.8]], 20, { color: 0x6a2c06 }));
  bb.add(mat('vc'), geo.cyl(1.17, 1.17, 2.2, 20, { y: 2.2, color: 0xf2c230 }));
  bb.add(mat('vc'), geo.cyl(1.18, 1.18, 0.4, 20, { y: 3.2, color: 0xc81e1e }));
  bb.add(mat('chrome'), geo.cyl(0.5, 0.5, 0.25, 14, { y: 7.85, color: 0xd8d8d8 }));
  bb.toStatic(mtx(bx - 8, 5.3, bz - 2, 0.3));
  const lbl = signTexture(['HELL', 'YEAH', { t: 'LAGER', scale: 0.6 }], { w: 512, h: 512, color: '#2a0a00', size: 130 });
  const lm = new THREE.Mesh(new THREE.CylinderGeometry(1.19, 1.19, 2.0, 24, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ map: lbl, transparent: true, roughness: 0.5 }));
  lm.position.set(bx - 8, 5.3 + 2.2, bz - 2);
  lm.rotation.y = 0.3;
  G.scene.add(lm);
  registerLight(new THREE.Vector3(bx - 8, 9, bz + 2), 0xffc060, 1.6, 14, 0, true);

  // -------- interior
  // bar counter along back wall
  const cb = new Builder();
  cb.add(mat('wood'), geo.box(14, 1.1, 0.8, { y: 0.55, z: 0, uv: 1.5 }));
  cb.add(mat('wood', { tint: 0x7a4a2a }), geo.box(14.4, 0.08, 1.1, { y: 1.14, z: 0.1, uv: 1.5 }));
  cb.add(mat('chrome'), geo.cyl(0.04, 0.04, 14, 8, { y: 0.2, z: 0.55, rz: Math.PI / 2, color: 0xc8a050 }));
  // back shelves with bottles
  cb.add(mat('wood'), geo.box(14, 3, 0.4, { y: 1.6, z: -2.2, color: 0x6a4a2a, uv: 1.5 }));
  const r = makeRng(77);
  for (let sh = 0; sh < 3; sh++) {
    cb.add(mat('wood'), geo.box(13.6, 0.06, 0.45, { y: 1.3 + sh * 0.7, z: -1.95 }));
    for (let i = 0; i < 34; i++) {
      const c = r.pick([0x5a2a08, 0x1a4a1a, 0x8a6a2a, 0xc8c8c8, 0x7a1a1a, 0xd8a040]);
      cb.add(mat('vcShiny'), geo.cyl(0.05, 0.06, r.range(0.25, 0.38), 8, { x: -6.6 + i * 0.4 + r.range(-0.05, 0.05), y: 1.47 + sh * 0.7, z: -1.95, color: c }));
    }
  }
  // beer taps
  for (let i = 0; i < 6; i++) {
    cb.add(mat('chrome'), geo.cyl(0.03, 0.03, 0.35, 8, { x: -2 + i * 0.6, y: 1.35, z: -0.15, color: 0xdddddd }));
    cb.add(mat('vc'), geo.cyl(0.035, 0.03, 0.25, 8, { x: -2 + i * 0.6, y: 1.65, z: -0.15, color: [0xd02020, 0xf0c020, 0x111111, 0x2040d0, 0x20a040, 0xf07020][i] }));
  }
  // mirror + neon inside
  cb.add(mat('chrome'), geo.box(6, 1.2, 0.05, { y: 3.6, z: -2.0, color: 0x8899aa }));
  cb.toStatic(mtx(bx, 0, bz - 3.6, 0));
  Col.box(bx, bz - 3.6, 7, 0.45, 0, 0, 1.2);
  Col.box(bx, bz - 5.8, 7, 0.3, 0, 0, 3.2);
  Places.barCounter = { x: bx, z: bz - 2.6 };
  Places.bartender = { x: bx, z: bz - 4.6 };
  neonSign(['COLD BEER'], bx + 4.5, 3.6, bz - 6.6, 0, 3.6, 0.9, '#3ff3ff', { backing: false, light: 0.8, range: 8 });
  neonSign(['OPEN'], bx - 4.5, 3.6, bz - 6.6, 0, 2.2, 0.8, '#ff3aa0', { backing: false, light: 0.8, range: 8 });
  // stools along counter
  for (let i = 0; i < 9; i++) {
    const x = bx - 6 + i * 1.5;
    P('barStool', x, bz - 2.5, 0, { zone: 'bar' });
    Spots.push({ x, z: bz - 2.35, y: 0.82, face: Math.PI, type: 'seat', anim: 'sitDrink', hold: 'mug', zone: 'bar', prop: 'stool', owner: null });
  }
  // tables inside
  for (const [x, z] of [[-9, -1], [-9, 3.5], [-4.5, 3.8]]) {
    P('roundTable', bx + x, bz + z);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.5;
      P('chair', bx + x + Math.cos(a) * 1.0, bz + z + Math.sin(a) * 1.0, -a - Math.PI / 2, { zone: 'bar' });
    }
  }
  P('poolTable', bx + 7.5, bz + 1.5, 0, { zone: 'bar' });
  P('poolTable', bx + 7.5, bz + 4.6, 0, { zone: 'bar' });
  P('jukebox', bx - 12.2, bz - 4.5, Math.PI / 2, { zone: 'bar' });
  P('dartBoard', bx + 12.85, bz - 3, -Math.PI / 2);
  Spots.push({ x: bx + 10.4, z: bz - 3, y: 0, face: Math.PI / 2, type: 'play', anim: 'idle', hold: 'dart', zone: 'bar', owner: null });
  P('arcade', bx + 12.3, bz - 5.6, -Math.PI / 2, { color: 0x2a1a6a, marquee: 0xff40a0 });
  P('arcade', bx + 12.3, bz + 5.4, -Math.PI / 2, { color: 0x6a1a1a, marquee: 0x40ffa0 });
  Places.arcade1 = { x: bx + 11.4, z: bz - 5.6, face: Math.PI / 2 };
  Places.arcade2 = { x: bx + 11.4, z: bz + 5.4, face: Math.PI / 2 };
  Places.jukebox = { x: bx - 11.4, z: bz - 4.5 };
  Places.dartboard = { x: bx + 10.4, z: bz - 3 };
  // interior lights (always on)
  for (const x of [-8, 0, 8]) {
    registerLight(new THREE.Vector3(bx + x, 4.4, bz), 0xffb060, 2.2, 12, 0.03, false);
    const lb = new Builder();
    lb.add(mat('emissive', { color: 0xffc070, intensity: 3 }), geo.sphere(0.18, 8, 6, { y: 0 }));
    lb.add(mat('vc'), geo.cone(0.45, 0.35, 10, { y: 0.15, color: 0x1a3a1a }));
    lb.add(mat('vc'), geo.cyl(0.01, 0.01, 0.8, 4, { y: 0.7, color: 0x111111 }));
    lb.toStatic(mtx(bx + x, 4.1, bz, 0), { cast: false });
  }
  registerLight(new THREE.Vector3(bx + 7.5, 3.5, bz + 3), 0x80ff90, 1.0, 8, 0, false);
  // porch stuff
  for (const x of [-11, -7, 7, 11]) P('woodBarrel', bx + x, bz + 9.6);
  P('bench', bx - 3.6, bz + 8.0, 0);
  P('bench', bx + 3.6, bz + 8.0, 0);
  P('vending', bx + 14.2, bz + 8, -Math.PI / 2, { color: 0xc81e1e });
  P('vending', bx + 14.2, bz + 6.6, -Math.PI / 2, { color: 0x1a4ab0 });
  Places.vending1 = { x: bx + 13.4, z: bz + 8, face: -Math.PI / 2 };
  Places.vending2 = { x: bx + 13.4, z: bz + 6.6, face: -Math.PI / 2 };
  P('dumpster', bx - 10, bz - 9.5, 0);
  for (let i = 0; i < 6; i++) P('keg', bx - 4 + (i % 3) * 0.5, bz - 8.4 - Math.floor(i / 3) * 0.5);
  P('crate', bx + 2, bz - 8.6, 0.3);
  P('crate', bx + 2.9, bz - 8.4, 0.1, { s: 0.6 });
  // lean spots on porch posts
  for (const x of [-10, -5, 5, 10]) Spots.push({ x: bx + x, z: bz + 10.4, y: 0, face: 0, type: 'stand', anim: 'lean', zone: 'porch', owner: null });
}

// ------------------------------------------------------------------ stage
function buildStage() {
  const sx = 28, sz = 0;
  const b = new Builder();
  const w = 9, d = 14, h = 1.3;
  b.add(mat('wood'), geo.box(w, 0.15, d, { y: h, uv: 2 }));
  b.add(mat('vc'), geo.box(w, h, d, { y: h / 2 - 0.08, color: 0x111111 }));
  // back wall with banner
  b.add(mat('vc'), geo.box(0.3, 6, d, { x: w / 2 - 0.2, y: h + 3, color: 0x141414 }));
  // steps
  for (let i = 0; i < 4; i++) b.add(mat('wood'), geo.box(1.0, 0.32 * (i + 1), 2, { x: -w / 2 - 0.5, y: (0.32 * (i + 1)) / 2, z: -d / 2 + 1 + i * 0, color: 0xffffff, sx: 1 }) && geo.box(0.45, 0.33 * (i + 1), 2.2, { x: -w / 2 - 1.8 + i * 0.45, y: (0.33 * (i + 1)) / 2, z: d / 2 + 1.1 }));
  b.toStatic(mtx(sx, 0, sz, 0));
  P('stageTruss', sx, sz, 0, { w: w + 0.4, d: d + 0.4, h: 7.5 });
  Col.box(sx, sz, w / 2, d / 2, 0, 0, h - 0.4);
  Col.floor(sx, sz, w / 2, d / 2, 0, h + 0.07);
  for (let i = 0; i < 4; i++) Col.floor(sx - w / 2 - 1.8 + i * 0.45 + 0.225, sz + d / 2 + 1.1, 0.225, 1.1, 0, 0.33 * (i + 1));
  const banner = signTexture(['HELL YEAH', { t: '★ LIVE TONIGHT ★', scale: 0.45, c: '#ffd040' }], { w: 1024, h: 512, bg: '#120806', color: '#ff3a1a', stroke: '#000', size: 190, border: '#ffd040' });
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(13, 5.5), new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.3 }));
  bm.position.set(sx + w / 2 - 0.38, h + 3.1, sz);
  bm.rotation.y = -Math.PI / 2;
  G.scene.add(bm);
  // speakers stacks + amps
  for (const z of [-8.2, 8.2]) {
    P('speaker', sx - 2, sz + z, -Math.PI / 2, { h: 2.6 });
    P('speaker', sx - 2, sz + z, -Math.PI / 2, { h: 1.6 }, 2.6);
  }
  for (const z of [-3, 3]) P('speaker', sx + 2.8, sz + z, -Math.PI / 2, { h: 1.2 }, h + 0.08);
  // drum kit
  const dk = new Builder();
  dk.add(mat('vcShiny'), geo.cyl(0.45, 0.45, 0.5, 16, { rz: Math.PI / 2, y: 0.45, color: 0xb01818 }));
  dk.add(mat('vc'), geo.cyl(0.42, 0.42, 0.52, 16, { rz: Math.PI / 2, y: 0.45, color: 0xf0f0f0, sx: 0.9 }));
  for (const [x, z, r] of [[-0.6, 0.5, 0.25], [-0.6, -0.5, 0.25], [0.2, 0.8, 0.3]]) dk.add(mat('vcShiny'), geo.cyl(r, r, 0.3, 14, { x, z, y: 0.8, color: 0xb01818 }));
  for (const [x, z] of [[-0.8, 1.0], [-0.8, -1.0], [0.3, -1.1]]) {
    dk.add(mat('chrome'), geo.cyl(0.02, 0.02, 1.2, 6, { x, z, y: 0.6 }));
    dk.add(mat('chrome'), geo.cyl(0.35, 0.35, 0.02, 16, { x, z, y: 1.2, color: 0xd8b040 }));
  }
  dk.toStatic(mtx(sx + 2.2, h + 0.08, sz, -Math.PI / 2));
  // mic stands
  for (const z of [-2.5, 0, 2.5]) {
    const ms = new Builder();
    ms.add(mat('chrome'), geo.cyl(0.015, 0.015, 1.5, 6, { y: 0.75 }));
    ms.add(mat('vc'), geo.cyl(0.18, 0.18, 0.03, 10, { y: 0.02, color: 0x111111 }));
    ms.add(mat('vc'), geo.sphere(0.04, 8, 6, { y: 1.52, color: 0x777777 }));
    ms.toStatic(mtx(sx - 2.8, h + 0.08, sz + z, 0), { cast: true });
  }
  Places.stage = { x: sx, z: sz, y: h + 0.08, face: -Math.PI / 2, front: { x: sx - 9, z: sz } };
  Places.stagePos = [
    { x: sx - 2.3, z: sz, anim: 'sing', hold: 'mic' },
    { x: sx - 1.6, z: sz - 3.3, anim: 'guitar', hold: 'guitar' },
    { x: sx - 1.6, z: sz + 3.3, anim: 'guitar', hold: 'guitar' },
    { x: sx + 2.6, z: sz, anim: 'drums', seat: true },
  ];
  // stage lights (colored, always registered; director toggles)
  Places.stageLights = [];
  for (const [z, c] of [[-5, 0xff2a6a], [0, 0x3a8aff], [5, 0xffd040]]) Places.stageLights.push(registerLight(new THREE.Vector3(sx - 2, 7, sz + z), c, 2.5, 18, 0, false));
  for (const l of Places.stageLights) l.on = false;
  // crowd zone in front
  Places.crowd = { x: sx - 12, z: sz, r: 7 };
}

// ------------------------------------------------------------------ plaza
function buildPlaza() {
  // ground surfaces
  rectPatch(-38, -42, 40, 22, mat('concrete'), 0.03, 8);
  circlePatch(0, 3, 11, 11, mat('dirt'), 0.045, 5);
  circlePatch(0, 3, 6, 6, mat('gravel'), 0.055, 3);
  rectPatch(-36, 22, 36, 44, mat('asphalt'), 0.04, 6);
  // parking lines
  const paint = mat('color', { color: 0xf2f0e6, rough: 0.6 });
  for (let i = 0; i <= 14; i++) {
    rectPatch(-32 + i * 4.6 - 0.07, 27, -32 + i * 4.6 + 0.07, 33, paint, 0.06, 1);
    rectPatch(-32 + i * 4.6 - 0.07, 36, -32 + i * 4.6 + 0.07, 42, paint, 0.06, 1);
  }
  buildBar();
  buildStage();
  // bonfire
  P('bonfire', 0, 3);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.25;
    const x = Math.cos(a) * 6.5, z = 3 + Math.sin(a) * 6.5;
    const lg = new Builder();
    lg.add(mat('vc'), geo.cyl(0.25, 0.28, 2.4, 9, { rz: Math.PI / 2, y: 0.28, color: 0x5a3a22 }));
    lg.toStatic(mtx(x, 0, z, -a + Math.PI / 2));
    Col.box(x, z, 1.2, 0.3, a - Math.PI / 2, 0, 0.5);
    for (const o of [-0.6, 0.6]) {
      const ox = Math.cos(a + Math.PI / 2) * o, oz = Math.sin(a + Math.PI / 2) * o;
      Spots.push({ x: x + ox + Math.cos(a) * 0.5, z: z + oz + Math.sin(a) * 0.5, y: 0.5, face: Math.atan2(-Math.cos(a), -Math.sin(a)), type: 'seat', anim: 'sitDrink', zone: 'bonfire', owner: null });
    }
  }
  Places.bonfire = { x: 0, z: 3, r: 4 };
  // food trucks
  const trucks = [['BURGER BEAST', 0xe8a020, 0xd02020], ['DOGZILLA HOT DOGS', 0x2a8ad0, 0xf0c020], ['RIB SHACK BBQ', 0x6a2a1a, 0x2a2a2a]];
  Places.foodTrucks = [];
  trucks.forEach(([n, c, a], i) => {
    const z = -12 + i * 11;
    const t = P('foodTruck', -29, z, Math.PI / 2, { color: c, awning: a, sign: n, signBg: '#1a0d06' });
    Places.foodTrucks.push({ name: n, x: -26.6, z: z + 0.4, face: -Math.PI / 2, item: i === 0 ? 'burger' : i === 1 ? 'hotdog' : 'meat' });
  });
  // picnic area
  for (let i = 0; i < 6; i++) {
    const x = -17 + (i % 2) * 5, z = -9 + Math.floor(i / 2) * 7.5;
    P('picnicTable', x, z, 0.1 * (i % 3), { zone: 'picnic' });
  }
  // umbrella tables in front of bar
  for (let i = 0; i < 4; i++) P('umbrellaTable', -15 + i * 10, -12.5 + (i % 2) * 1.5, 0, { color: [0xd02020, 0xf0c020, 0x2060d0, 0xd02020][i] });
  // arm wrestling corner
  P('armTable', 21, -14, 0.2);
  Places.armWrestle = { x: 21, z: -14, ry: 0.2 };
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI + Math.PI * 0.5 + 0.2;
    Spots.push({ x: 21 + Math.cos(a) * 2.6, z: -14 + Math.sin(a) * 2.6 + 0.6, y: 0, face: Math.atan2(-Math.cos(a), -Math.sin(a)), type: 'stand', anim: 'cheer', zone: 'arm', spect: true, owner: null });
  }
  // mechanical bull
  P('mechBull', -24, -24, 0);
  Places.bull = { x: -24, z: -24 };
  // iron pit (weights)
  rectPatch(16, 12, 26, 20, mat('fabric', { tint: 0x2a2a2a }), 0.06, 2);
  P('weights', 19, 15, 0);
  P('weights', 23.5, 15, 0);
  P('tires', 17, 18.6, 0, { n: 3 });
  P('tires', 25, 18.6, 0, { n: 5 });
  Spots.push({ x: 21, z: 18, y: 0, face: Math.PI, type: 'work', anim: 'pushups', zone: 'gym', owner: null });
  Spots.push({ x: 18, z: 12.8, y: 0, face: 0, type: 'stand', anim: 'flex', zone: 'gym', owner: null });
  Places.gym = { x: 21, z: 16 };
  // string lights criss-crossing
  const poles = [[-26, -16], [26, -16], [-26, 20], [26, 20], [0, -17]];
  P('stringLights', -26, -16, 0, { dx: 52, dz: 0, h: 5 });
  P('stringLights', -26, 20, 0, { dx: 52, dz: 0, h: 5 });
  P('stringLights', -26, -16, 0, { dx: 52, dz: 36, h: 5, noPoles: true, sag: 1.2 });
  P('stringLights', 26, -16, 0, { dx: -52, dz: 36, h: 5, noPoles: true, sag: 1.2 });
  // lamps around
  for (const [x, z, r] of [[-40, -20, 0], [-40, 10, 0], [42, -20, Math.PI], [42, 14, Math.PI], [-20, 45, -Math.PI / 2], [20, 45, -Math.PI / 2], [-30, 24, 0], [30, 24, Math.PI]]) P('lamp', x, z, r);
  // flags
  P('flag', -38, -40, 0, { text: 'HELL YEAH', bg: '#c81e1e' });
  P('flag', 38, -40, 0, { text: 'BEER!', bg: '#1a3a8a' });
  P('flag', 42, 30, 0, { text: '★ ★ ★', bg: '#111' });
  // trash, barrels, coolers, hay around
  for (const [x, z] of [[-14, -17], [16, -17], [-28, 20], [28, 20], [-10, 20], [10, 20]]) P('trash', x, z);
  P('barrel', -12, 14, 0, { fire: true });
  P('barrel', 12, 14, 0, { fire: true });
  P('barrel', -38, -30, 0, { color: 0xd02020 });
  P('barrel', -37.2, -30.6, 0, { color: 0x2a5a8a });
  for (let i = 0; i < 5; i++) P('hay', 8 + i * 1.3, 18 + (i % 2) * 0.7, 0.3 * i);
  P('cooler', -4, 12, 0.4);
  P('cooler', 5, -5, 1.1);
  P('grill', -22, 15, 0.3);
  P('grill', -14, 17, -0.4);
  // welcome arch over south entrance
  const ab = new Builder();
  for (const x of [-7, 7]) ab.add(mat('wood'), geo.box(0.8, 8, 0.8, { x, y: 4, uv: 1.5 }));
  ab.add(mat('wood'), geo.box(16, 1.2, 0.8, { y: 8.2, uv: 1.5 }));
  ab.add(mat('vc'), geo.sphere(0.5, 8, 6, { x: -7, y: 8.4, color: 0x7a7a7a }));
  ab.toStatic(mtx(0, 0, 50, 0));
  Col.circle(-7, 50, 0.5, 0, 8);
  Col.circle(7, 50, 0.5, 0, 8);
  neonSign(['WELCOME TO HELL YEAH'], 0, 8.2, 50.45, 0, 14, 1.1, '#ffd040', { light: 1.6, range: 14 });
  neonSign(['WELCOME TO HELL YEAH'], 0, 8.2, 49.55, Math.PI, 14, 1.1, '#ffd040', { light: 0.1, range: 2 });
  // bikers' row: spots near the bikes
  Places.bikeRow = [];
  for (let i = 0; i < 6; i++) Places.bikeRow.push({ x: -26 + i * 2.2, z: 24.5 });
  // decorative trees on the corners
  for (const [x, z, s] of [[-44, -44, 1], [46, -44, 2], [-46, 22, 3], [48, 22, 4], [-40, 34, 5], [40, 36, 6]]) P('palm', x, z, 0, { seed: s });
  // billboard
  P('billboard', 52, -30, -Math.PI / 2 - 0.4, { text: ['DINO WORLD', { t: 'SEE A REAL T-REX!  →  NORTH', scale: 0.4, c: '#fff' }], w: 9, h: 4 });
  P('billboard', -52, 26, Math.PI / 2 + 0.3, { text: ['BEAST ARENA', { t: 'MONSTER TRUCKS EVERY NIGHT', scale: 0.4, c: '#fff' }], w: 9, h: 4 });
  zone('HELL YEAH PLAZA', 0, 0, 55, 'plaza');
  zone('HELL YEAH SALOON', 0, -30, 11, 'bar');
}

// ------------------------------------------------------------------ parked vehicles in the plaza
export function spawnPlazaVehicles() {
  const list = [];
  for (let i = 0; i < 6; i++) list.push(spawnVehicle('moto', -26 + i * 2.2, 25.8 + 0.6, Math.PI + (i % 2 ? 0.25 : -0.2), 100 + i));
  const cars = ['pickup', 'muscle', 'pickup', 'jeep', 'pickup', 'muscle', 'buggy', 'pickup'];
  cars.forEach((t, i) => list.push(spawnVehicle(t, -17 + i * 4.6 + 2.3, 39, Math.PI, 200 + i)));
  list.push(spawnVehicle('quad', 3.5, 30, Math.PI * 0.9, 300));
  list.push(spawnVehicle('quad', 6, 30.4, Math.PI * 1.1, 301));
  return list;
}

export function buildWorld() {
  buildRoads();
  buildPlaza();
}
