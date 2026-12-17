// Procedural vehicle models. Each returns { group, body, wheels:[{obj, x, z, r, steer, drive}], seat:{x,y,z}, lights:{head:[], tail:[]}, spec }.
import * as THREE from 'three';
import { geo, Builder } from '../render/geo.js';
import { mat } from '../render/textures.js';
import { makeRng } from '../core/util.js';

const PAINTS = [0xb01818, 0x1a3a7a, 0x101010, 0xe8e8e8, 0x2a5a2a, 0xd8a020, 0x6a2a8a, 0xe05a10, 0x3a8ab0, 0x5a3a22];

function wheel(r, w, opts = {}) {
  const b = new Builder();
  const tire = geo.cyl(r, r, w, 20, { rz: Math.PI / 2, color: 0x161616 });
  b.add(mat('rubber'), tire);
  // tread blocks
  const n = opts.knobby ? 16 : 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.add(mat('rubber'), geo.box(w * 0.95, r * 0.12, r * 0.22, { y: Math.cos(a) * r, z: Math.sin(a) * r, rx: -a, color: 0x101010 }));
  }
  b.add(mat('vcShiny'), geo.cyl(r * 0.55, r * 0.55, w + 0.02, 14, { rz: Math.PI / 2, color: opts.rim ?? 0xcccccc }));
  b.add(mat('vcShiny'), geo.cyl(r * 0.2, r * 0.2, w + 0.04, 8, { rz: Math.PI / 2, color: 0x333333 }));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.add(mat('vcShiny'), geo.box(w + 0.03, r * 0.08, r * 0.5, { y: Math.cos(a) * r * 0.3, z: Math.sin(a) * r * 0.3, rx: -a, color: opts.rim ?? 0xbbbbbb }));
  }
  const g = b.toGroup();
  const spin = new THREE.Group();
  spin.add(g);
  const steer = new THREE.Group();
  steer.add(spin);
  return { steer, spin };
}

function lightsEmissive(color, int = 2) {
  return mat('emissive', { color, intensity: int });
}

export const MODELS = {
  pickup(seed = 1) {
    const r = makeRng(seed);
    const paint = r.pick(PAINTS);
    const b = new Builder();
    const P = mat('vcShiny');
    // chassis/frame
    b.add(mat('vc'), geo.box(1.7, 0.25, 5.2, { y: 0.62, color: 0x1a1a1a }));
    // hood + front
    b.add(P, geo.rbox(1.95, 0.75, 1.8, 0.12, { y: 1.1, z: 1.65, color: paint }));
    // cab
    b.add(P, geo.rbox(1.95, 1.15, 1.7, 0.15, { y: 1.35, z: 0.05, color: paint }));
    b.add(P, geo.rbox(1.85, 0.12, 1.5, 0.05, { y: 1.97, z: 0.0, color: paint }));
    // windows
    b.add(mat('glass'), geo.box(1.7, 0.55, 0.05, { y: 1.62, z: 0.85, rx: -0.3 }));
    b.add(mat('glass'), geo.box(1.97, 0.5, 1.3, { y: 1.62, z: 0.02 }));
    b.add(mat('glass'), geo.box(1.6, 0.45, 0.05, { y: 1.62, z: -0.82 }));
    // bed
    b.add(P, geo.box(1.95, 0.7, 0.1, { y: 1.05, z: -2.55, color: paint }));
    for (const sx of [-1, 1]) b.add(P, geo.box(0.1, 0.7, 1.75, { x: sx * 0.93, y: 1.05, z: -1.7, color: paint }));
    b.add(mat('vc'), geo.box(1.8, 0.08, 1.75, { y: 0.75, z: -1.7, color: 0x222222 }));
    // grille + bumpers
    b.add(mat('chrome'), geo.box(1.6, 0.45, 0.06, { y: 1.05, z: 2.56, color: 0xbbbbbb }));
    for (let i = 0; i < 5; i++) b.add(mat('vc'), geo.box(1.5, 0.03, 0.07, { y: 0.88 + i * 0.08, z: 2.57, color: 0x222222 }));
    b.add(mat('chrome'), geo.rbox(2.1, 0.22, 0.25, 0.08, { y: 0.68, z: 2.62, color: 0xcccccc }));
    b.add(mat('chrome'), geo.rbox(2.0, 0.2, 0.22, 0.08, { y: 0.68, z: -2.62, color: 0xaaaaaa }));
    // fenders
    for (const sx of [-1, 1]) for (const z of [1.55, -1.55]) b.add(mat('vc'), geo.box(0.25, 0.18, 1.2, { x: sx * 1.0, y: 1.15, z, color: 0x151515 }));
    // roll bar / light bar on cab roof
    if (r() < 0.6) {
      b.add(mat('vc'), geo.box(1.6, 0.12, 0.12, { y: 2.15, z: 0.1, color: 0x111111 }));
      for (let i = 0; i < 4; i++) b.add(lightsEmissive(0xffffff, 0.5), geo.cyl(0.07, 0.07, 0.06, 10, { x: -0.6 + i * 0.4, y: 2.2, z: 0.18, rx: Math.PI / 2 }));
    }
    // flag sticker stripe
    b.add(mat('vc'), geo.box(0.02, 0.12, 3.2, { x: 0.99, y: 1.0, z: 0.2, color: r.pick([0xf0f0f0, 0x111111, 0xf0c020]) }));
    b.add(mat('vc'), geo.box(0.02, 0.12, 3.2, { x: -0.99, y: 1.0, z: 0.2, color: r.pick([0xf0f0f0, 0x111111, 0xf0c020]) }));
    // head / tail lights
    b.add(lightsEmissive(0xfff4d8, 1.2), geo.box(0.32, 0.16, 0.05, { x: 0.72, y: 1.18, z: 2.57 }));
    b.add(lightsEmissive(0xfff4d8, 1.2), geo.box(0.32, 0.16, 0.05, { x: -0.72, y: 1.18, z: 2.57 }));
    b.add(lightsEmissive(0xff1a10, 1.0), geo.box(0.1, 0.35, 0.05, { x: 0.92, y: 1.15, z: -2.61 }));
    b.add(lightsEmissive(0xff1a10, 1.0), geo.box(0.1, 0.35, 0.05, { x: -0.92, y: 1.15, z: -2.61 }));
    // exhaust stacks
    b.add(mat('chrome'), geo.cyl(0.06, 0.06, 1.2, 8, { x: 0.9, y: 2.0, z: -0.9, color: 0xcccccc }));
    return {
      body: b.toGroup(),
      wheels: [[0.88, 1.6, true], [-0.88, 1.6, true], [0.88, -1.6, false], [-0.88, -1.6, false]].map(([x, z, st]) => ({ ...wheel(0.48, 0.34, { knobby: true }), x, z, r: 0.48, st })),
      seat: { x: 0.42, y: 1.05, z: 0.1 },
      spec: { type: 'pickup', name: 'Pickup', mass: 2200, power: 26, top: 38, grip: 7.5, steer: 0.6, len: 5.2, wid: 2.0, hgt: 2.0, susp: 0.08, engine: 'v8', cam: [0, 3.2, -8] },
      head: [[0.72, 1.18, 2.6], [-0.72, 1.18, 2.6]],
    };
  },

  monster(seed = 2) {
    const r = makeRng(seed);
    const paint = r.pick([0x18a020, 0xd02020, 0x2040d0, 0xf0a020, 0x8a20b0, 0x111111]);
    const b = new Builder();
    const P = mat('vcShiny');
    // frame & suspension
    b.add(mat('vc'), geo.box(1.8, 0.4, 4.6, { y: 1.55, color: 0x1a1a1a }));
    for (const z of [1.6, -1.6]) {
      b.add(mat('chrome'), geo.cyl(0.14, 0.14, 2.8, 10, { y: 1.15, z, rz: Math.PI / 2, color: 0xaaaaaa }));
      for (const sx of [-1, 1]) {
        b.add(mat('vc'), geo.cyl(0.1, 0.1, 1.2, 8, { x: sx * 0.7, y: 1.7, z: z * 0.95, rz: sx * 0.4, color: 0xf0c020 }));
        b.add(mat('chrome'), geo.cyl(0.05, 0.05, 1.3, 6, { x: sx * 0.75, y: 1.7, z: z * 0.95, rz: sx * 0.4, color: 0xdddddd }));
      }
    }
    // body: exaggerated pickup shell with flames
    b.add(P, geo.rbox(2.3, 0.9, 2.0, 0.2, { y: 2.45, z: 1.55, color: paint }));
    b.add(P, geo.rbox(2.3, 1.3, 1.9, 0.2, { y: 2.7, z: -0.1, color: paint }));
    b.add(P, geo.rbox(2.3, 0.7, 2.0, 0.15, { y: 2.3, z: -1.9, color: paint }));
    b.add(mat('glass'), geo.box(2.0, 0.6, 0.06, { y: 3.05, z: 0.86, rx: -0.35 }));
    b.add(mat('glass'), geo.box(2.32, 0.55, 1.4, { y: 3.0, z: -0.1 }));
    // flames decal
    for (let i = 0; i < 6; i++) {
      const fc = i % 2 ? 0xf0c020 : 0xff5010;
      for (const sx of [-1, 1]) b.add(mat('vc'), geo.box(0.02, 0.18, 0.9 - i * 0.08, { x: sx * 1.16, y: 2.3 + (i - 2.5) * 0.08, z: 1.7 - i * 0.25, ry: 0, rx: 0.3 - i * 0.05, color: fc }));
    }
    // big rear wing/roll cage
    b.add(mat('vc'), geo.box(2.4, 0.08, 0.6, { y: 3.55, z: -1.9, color: 0x111111 }));
    for (const sx of [-1, 1]) b.add(mat('vc'), geo.box(0.08, 0.7, 0.08, { x: sx * 1.0, y: 3.2, z: -1.9, color: 0x111111 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.box(0.35, 0.2, 0.05, { x: 0.8, y: 2.55, z: 2.56 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.box(0.35, 0.2, 0.05, { x: -0.8, y: 2.55, z: 2.56 }));
    for (let i = 0; i < 6; i++) b.add(lightsEmissive(0xfff0c0, 0.6), geo.cyl(0.08, 0.08, 0.06, 10, { x: -0.9 + i * 0.36, y: 3.45, z: 0.75, rx: Math.PI / 2 }));
    b.add(mat('chrome'), geo.cyl(0.09, 0.09, 1.5, 8, { x: 0.95, y: 3.4, z: -0.8, color: 0xcccccc }));
    b.add(mat('chrome'), geo.cyl(0.09, 0.09, 1.5, 8, { x: -0.95, y: 3.4, z: -0.8, color: 0xcccccc }));
    return {
      body: b.toGroup(),
      wheels: [[1.45, 1.6, true], [-1.45, 1.6, true], [1.45, -1.6, true], [-1.45, -1.6, true]].map(([x, z, st]) => ({ ...wheel(1.05, 0.9, { knobby: true, rim: 0xd8d8d8 }), x, z, r: 1.05, st })),
      seat: { x: 0.45, y: 2.35, z: 0.0 },
      spec: { type: 'monster', name: 'Monster Truck', mass: 4500, power: 30, top: 34, grip: 8, steer: 0.55, len: 5.2, wid: 3.6, hgt: 3.6, susp: 0.35, engine: 'monster', crush: true, cam: [0, 5.5, -11], fourWS: true },
      head: [[0.8, 2.55, 2.6], [-0.8, 2.55, 2.6]],
    };
  },

  moto(seed = 3) {
    const r = makeRng(seed);
    const paint = r.pick([0x111111, 0xb01818, 0x1a3a7a, 0xd8a020, 0x5a1a6a, 0xe8e8e8]);
    const b = new Builder();
    const P = mat('vcShiny');
    const C = mat('chrome');
    // chopper: long fork, teardrop tank, V-twin engine
    b.add(P, geo.sphere(0.32, 12, 8, { y: 0.98, z: 0.15, sx: 0.75, sy: 0.6, sz: 1.5, color: paint }));
    b.add(mat('vc'), geo.rbox(0.36, 0.12, 0.7, 0.05, { y: 0.88, z: -0.45, color: 0x1a1210 }));
    b.add(mat('vc'), geo.rbox(0.3, 0.3, 0.12, 0.05, { y: 1.02, z: -0.8, color: 0x1a1210 }));
    // engine
    b.add(C, geo.box(0.32, 0.32, 0.45, { y: 0.55, z: 0.0, color: 0x999999 }));
    for (const s of [-1, 1]) b.add(C, geo.cyl(0.11, 0.13, 0.35, 10, { y: 0.78, z: s * 0.13, rx: s * 0.5, color: 0xcccccc }));
    // frame
    b.add(mat('vc'), geo.cyl(0.035, 0.035, 1.5, 6, { y: 0.6, z: -0.1, rx: Math.PI / 2, color: paint }));
    b.add(mat('vc'), geo.cyl(0.035, 0.035, 0.9, 6, { y: 0.8, z: 0.55, rx: 0.6, color: paint }));
    // fork + bars
    b.add(C, geo.cyl(0.03, 0.03, 1.5, 6, { x: 0.1, y: 0.78, z: 1.15, rx: 0.75 }));
    b.add(C, geo.cyl(0.03, 0.03, 1.5, 6, { x: -0.1, y: 0.78, z: 1.15, rx: 0.75 }));
    b.add(C, geo.cyl(0.02, 0.02, 0.9, 6, { y: 1.5, z: 0.65, rz: Math.PI / 2 }));
    for (const s of [-1, 1]) b.add(C, geo.cyl(0.02, 0.02, 0.4, 6, { x: s * 0.42, y: 1.33, z: 0.65 }));
    b.add(lightsEmissive(0xfff4d8, 1.6), geo.sphere(0.1, 10, 8, { y: 1.1, z: 1.05 }));
    b.add(lightsEmissive(0xff1a10, 1.0), geo.box(0.12, 0.06, 0.04, { y: 0.8, z: -1.05 }));
    // exhausts
    for (const s of [-1, 1]) b.add(C, geo.cyl(0.04, 0.05, 1.2, 8, { x: s * 0.2, y: 0.45, z: -0.5, rx: Math.PI / 2 + 0.1 }));
    b.add(mat('vc'), geo.box(0.32, 0.04, 0.5, { y: 0.8, z: -1.0, color: paint }));
    return {
      body: b.toGroup(),
      wheels: [[0, 1.45, true], [0, -0.85, false]].map(([x, z, st], i) => ({ ...wheel(i === 0 ? 0.34 : 0.38, i === 0 ? 0.12 : 0.22, { rim: 0xdddddd }), x, z, r: i === 0 ? 0.34 : 0.38, st })),
      seat: { x: 0, y: 0.92, z: -0.4 },
      spec: { type: 'moto', name: 'Chopper', mass: 320, power: 32, top: 46, grip: 7, steer: 0.5, len: 2.4, wid: 0.9, hgt: 1.4, susp: 0.04, engine: 'twin', bike: true, ride: true, cam: [0, 2.2, -5] },
      head: [[0, 1.1, 1.1]],
    };
  },

  quad(seed = 4) {
    const r = makeRng(seed);
    const paint = r.pick([0xe05a10, 0x20a020, 0xd02020, 0xf0c020, 0x1a6ad0]);
    const b = new Builder();
    const P = mat('vcShiny');
    b.add(mat('vc'), geo.box(0.7, 0.25, 1.6, { y: 0.55, color: 0x1a1a1a }));
    b.add(P, geo.rbox(1.2, 0.3, 0.7, 0.1, { y: 0.85, z: 0.65, color: paint }));
    b.add(P, geo.rbox(1.2, 0.3, 0.6, 0.1, { y: 0.85, z: -0.7, color: paint }));
    b.add(P, geo.rbox(0.5, 0.35, 0.5, 0.1, { y: 0.95, z: 0.15, color: paint }));
    b.add(mat('vc'), geo.rbox(0.45, 0.12, 0.7, 0.05, { y: 1.0, z: -0.3, color: 0x111111 }));
    b.add(mat('chrome'), geo.cyl(0.025, 0.025, 0.8, 6, { y: 1.25, z: 0.45, rz: Math.PI / 2 }));
    b.add(mat('vc'), geo.box(0.9, 0.05, 0.05, { y: 1.02, z: 0.95, color: 0x111111 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.box(0.2, 0.1, 0.05, { x: 0.25, y: 0.9, z: 1.01 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.box(0.2, 0.1, 0.05, { x: -0.25, y: 0.9, z: 1.01 }));
    return {
      body: b.toGroup(),
      wheels: [[0.6, 0.6, true], [-0.6, 0.6, true], [0.6, -0.6, false], [-0.6, -0.6, false]].map(([x, z, st]) => ({ ...wheel(0.34, 0.3, { knobby: true, rim: 0x333333 }), x, z, r: 0.34, st })),
      seat: { x: 0, y: 0.98, z: -0.3 },
      spec: { type: 'quad', name: 'Quad', mass: 350, power: 24, top: 30, grip: 7.5, steer: 0.65, len: 2.0, wid: 1.3, hgt: 1.3, susp: 0.12, engine: 'quad', ride: true, cam: [0, 2.4, -5] },
      head: [[0.25, 0.9, 1.05], [-0.25, 0.9, 1.05]],
    };
  },

  buggy(seed = 5) {
    const r = makeRng(seed);
    const paint = r.pick([0xf0c020, 0xe05a10, 0x20c0d0, 0xd02020]);
    const b = new Builder();
    const P = mat('vcShiny');
    b.add(P, geo.rbox(1.6, 0.35, 3.2, 0.12, { y: 0.65, color: paint }));
    b.add(mat('vc'), geo.rbox(1.2, 0.5, 0.8, 0.1, { y: 0.95, z: -1.0, color: 0x222222 }));
    // roll cage
    const cage = 0x111111;
    for (const sx of [-1, 1]) {
      b.add(mat('vc'), geo.cyl(0.04, 0.04, 1.4, 6, { x: sx * 0.7, y: 1.4, z: 0.4, rx: -0.3, color: cage }));
      b.add(mat('vc'), geo.cyl(0.04, 0.04, 1.2, 6, { x: sx * 0.7, y: 1.4, z: -0.6, color: cage }));
      b.add(mat('vc'), geo.cyl(0.04, 0.04, 1.1, 6, { x: sx * 0.7, y: 2.0, z: -0.1, rx: Math.PI / 2, color: cage }));
    }
    b.add(mat('vc'), geo.cyl(0.04, 0.04, 1.4, 6, { y: 2.0, z: 0.45, rz: Math.PI / 2, color: cage }));
    b.add(mat('vc'), geo.cyl(0.04, 0.04, 1.4, 6, { y: 2.0, z: -0.6, rz: Math.PI / 2, color: cage }));
    b.add(mat('vc'), geo.rbox(0.5, 0.6, 0.5, 0.08, { x: 0.35, y: 1.0, z: -0.2, color: 0x111111 }));
    b.add(mat('vc'), geo.rbox(0.5, 0.6, 0.5, 0.08, { x: -0.35, y: 1.0, z: -0.2, color: 0x111111 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.cyl(0.1, 0.1, 0.06, 10, { x: 0.5, y: 2.05, z: 0.5, rx: Math.PI / 2 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.cyl(0.1, 0.1, 0.06, 10, { x: -0.5, y: 2.05, z: 0.5, rx: Math.PI / 2 }));
    return {
      body: b.toGroup(),
      wheels: [[0.95, 1.15, true], [-0.95, 1.15, true], [0.95, -1.15, false], [-0.95, -1.15, false]].map(([x, z, st]) => ({ ...wheel(0.45, 0.35, { knobby: true, rim: 0x222222 }), x, z, r: 0.45, st })),
      seat: { x: 0.35, y: 0.95, z: -0.2 },
      spec: { type: 'buggy', name: 'Dune Buggy', mass: 700, power: 30, top: 42, grip: 8, steer: 0.62, len: 3.3, wid: 2.0, hgt: 2.0, susp: 0.15, engine: 'v8', cam: [0, 3, -7] },
      head: [[0.5, 2.05, 0.55], [-0.5, 2.05, 0.55]],
    };
  },

  jeep(seed = 6) {
    const b = new Builder();
    const P = mat('vcShiny');
    const paint = 0x3a5a2a;
    b.add(P, geo.rbox(2.0, 0.9, 4.4, 0.12, { y: 1.05, color: paint }));
    b.add(mat('vc'), geo.box(2.02, 0.08, 4.42, { y: 1.3, color: 0xf0c020 }));
    for (const sx of [-1, 1]) for (const z of [1.2, -0.2, -1.6]) b.add(mat('vc'), geo.cyl(0.05, 0.05, 1.2, 6, { x: sx * 0.95, y: 2.1, z, color: 0x111111 }));
    b.add(mat('fabric'), geo.box(2.05, 0.08, 3.2, { y: 2.7, z: -0.2, color: 0xd8c890 }));
    b.add(mat('glass'), geo.box(1.8, 0.6, 0.05, { y: 1.85, z: 1.5 }));
    for (const z of [0.4, -1.0]) b.add(mat('vc'), geo.box(1.8, 0.5, 0.5, { y: 1.5, z, color: 0x5a3a22 }));
    b.add(mat('vc'), geo.box(1.6, 0.6, 0.5, { y: 1.1, z: 2.3, color: 0x222222 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.cyl(0.13, 0.13, 0.06, 10, { x: 0.65, y: 1.25, z: 2.22, rx: Math.PI / 2 }));
    b.add(lightsEmissive(0xfff4d8, 1.4), geo.cyl(0.13, 0.13, 0.06, 10, { x: -0.65, y: 1.25, z: 2.22, rx: Math.PI / 2 }));
    return {
      body: b.toGroup(),
      wheels: [[0.95, 1.45, true], [-0.95, 1.45, true], [0.95, -1.45, false], [-0.95, -1.45, false]].map(([x, z, st]) => ({ ...wheel(0.46, 0.32, { knobby: true, rim: 0x2a2a2a }), x, z, r: 0.46, st })),
      seat: { x: 0.45, y: 1.1, z: 0.4 },
      spec: { type: 'jeep', name: 'Safari Jeep', mass: 1800, power: 20, top: 32, grip: 7.5, steer: 0.6, len: 4.4, wid: 2.1, hgt: 2.8, susp: 0.1, engine: 'v8', cam: [0, 3.2, -8] },
      head: [[0.65, 1.25, 2.3], [-0.65, 1.25, 2.3]],
    };
  },

  muscle(seed = 7) {
    const r = makeRng(seed);
    const paint = r.pick([0xb01818, 0x101010, 0xf0a020, 0x1a3a9a, 0x2a7a2a]);
    const b = new Builder();
    const P = mat('vcShiny');
    b.add(P, geo.rbox(1.9, 0.6, 4.8, 0.15, { y: 0.75, color: paint }));
    b.add(P, geo.rbox(1.7, 0.55, 2.0, 0.2, { y: 1.25, z: -0.35, color: paint }));
    b.add(mat('glass'), geo.box(1.72, 0.42, 1.7, { y: 1.28, z: -0.35 }));
    b.add(mat('glass'), geo.box(1.5, 0.5, 0.05, { y: 1.28, z: 0.72, rx: -0.6 }));
    b.add(mat('vc'), geo.box(0.6, 0.25, 1.0, { y: 1.12, z: 1.2, color: 0x111111 }));
    b.add(mat('chrome'), geo.box(0.4, 0.2, 0.6, { y: 1.3, z: 1.2, color: 0xcccccc }));
    for (const sx of [-0.25, 0.25]) b.add(mat('vc'), geo.box(0.15, 0.02, 4.7, { x: sx, y: 1.06, color: 0xf0f0f0 }));
    b.add(mat('vc'), geo.box(1.8, 0.08, 0.4, { y: 1.15, z: -2.3, color: 0x111111 }));
    b.add(mat('chrome'), geo.rbox(1.95, 0.15, 0.2, 0.05, { y: 0.55, z: 2.45, color: 0xcccccc }));
    b.add(lightsEmissive(0xfff4d8, 1.2), geo.cyl(0.12, 0.12, 0.05, 10, { x: 0.65, y: 0.85, z: 2.41, rx: Math.PI / 2 }));
    b.add(lightsEmissive(0xfff4d8, 1.2), geo.cyl(0.12, 0.12, 0.05, 10, { x: -0.65, y: 0.85, z: 2.41, rx: Math.PI / 2 }));
    b.add(lightsEmissive(0xff1a10, 1.0), geo.box(1.4, 0.1, 0.05, { y: 0.88, z: -2.41 }));
    return {
      body: b.toGroup(),
      wheels: [[0.85, 1.5, true], [-0.85, 1.5, true], [0.85, -1.5, false], [-0.85, -1.5, false]].map(([x, z, st]) => ({ ...wheel(0.38, 0.3, { rim: 0xcccccc }), x, z, r: 0.38, st })),
      seat: { x: 0.4, y: 0.75, z: -0.3 },
      spec: { type: 'muscle', name: 'Muscle Car', mass: 1500, power: 36, top: 52, grip: 7, steer: 0.55, len: 4.8, wid: 1.9, hgt: 1.5, susp: 0.06, engine: 'v8', cam: [0, 2.6, -7] },
      head: [[0.65, 0.85, 2.45], [-0.65, 0.85, 2.45]],
    };
  },

  boat(seed = 8) {
    const r = makeRng(seed);
    const paint = r.pick([0xe8e8e8, 0xd02020, 0x1a4a8a]);
    const b = new Builder();
    const P = mat('vcShiny');
    const hull = geo.lathe([[0, 0], [0.9, 0.1], [1.1, 0.6], [1.15, 0.9]], 14, { color: paint });
    hull.scale(1, 1, 2.6);
    b.add(P, hull);
    b.add(mat('wood'), geo.box(1.9, 0.06, 4.0, { y: 0.7 }));
    b.add(mat('vc'), geo.box(0.6, 0.5, 0.5, { y: 0.95, z: 0.2, color: 0xf0f0f0 }));
    b.add(mat('glass'), geo.box(1.2, 0.4, 0.05, { y: 1.2, z: 0.6, rx: -0.4 }));
    b.add(mat('vc'), geo.box(0.5, 0.7, 0.5, { y: 0.9, z: -2.6, color: 0x222222 }));
    return {
      body: b.toGroup(),
      wheels: [],
      seat: { x: 0, y: 0.75, z: -0.4 },
      spec: { type: 'boat', name: 'Speedboat', mass: 900, power: 26, top: 34, grip: 2.2, steer: 0.5, len: 5.4, wid: 2.3, hgt: 1.5, susp: 0, engine: 'boat', boat: true, cam: [0, 3, -8] },
      head: [],
    };
  },

  jetski(seed = 9) {
    const b = new Builder();
    const P = mat('vcShiny');
    const r = makeRng(seed);
    const paint = r.pick([0xf0c020, 0x20c0d0, 0xf02090]);
    b.add(P, geo.rbox(0.9, 0.45, 2.6, 0.2, { y: 0.3, color: paint }));
    b.add(P, geo.rbox(0.8, 0.3, 1.0, 0.12, { y: 0.6, z: 0.6, color: 0xf0f0f0 }));
    b.add(mat('vc'), geo.rbox(0.5, 0.15, 1.0, 0.06, { y: 0.65, z: -0.3, color: 0x111111 }));
    b.add(mat('chrome'), geo.cyl(0.02, 0.02, 0.7, 6, { y: 0.95, z: 0.6, rz: Math.PI / 2 }));
    return {
      body: b.toGroup(),
      wheels: [],
      seat: { x: 0, y: 0.7, z: -0.3 },
      spec: { type: 'jetski', name: 'Jet Ski', mass: 300, power: 30, top: 30, grip: 2.6, steer: 0.7, len: 2.7, wid: 1.0, hgt: 1.0, susp: 0, engine: 'jetski', boat: true, ride: true, cam: [0, 2.2, -5] },
      head: [],
    };
  },
};

export function buildVehicleModel(type, seed) {
  const m = MODELS[type](seed);
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(m.body);
  group.add(body);
  for (const w of m.wheels) {
    w.steer.position.set(w.x, w.r, w.z);
    group.add(w.steer);
  }
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { ...m, group, bodyGroup: body };
}
