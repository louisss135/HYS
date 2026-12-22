// The districts around the plaza: Beast Arena, Dino World, Beer Lake, Garage District, Backyard District.
import * as THREE from 'three';
import { G, registerLight } from '../render/renderer.js';
import { mat } from '../render/textures.js';
import { geo, Builder, mtx } from '../render/geo.js';
import { PROPS, Spots, Anims } from './props.js';
import { building, neonSign } from './buildings.js';
import { rectPatch, circlePatch, patch, water } from './ground.js';
import { Col } from './collide.js';
import { FX } from '../fx/particles.js';
import { Bus } from '../core/bus.js';
import { spawnVehicle } from '../vehicles/vehicle.js';
import { NPC, spawnCrowd } from '../chars/npc.js';
import { Zones, zone, Places, prop as P, interact } from './map.js';
import { makeRng, TAU } from '../core/util.js';

export const DistrictPop = [];
const r = makeRng(4242);

// place a run of segment props (fences) along a polyline; gaps = list of segment indices to skip
function run(name, pts, o = {}, gaps = []) {
  for (let i = 0; i < pts.length - 1; i++) {
    if (gaps.includes(i)) continue;
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
    const dx = x1 - x0, dz = z1 - z0;
    P(name, x0, z0, Math.atan2(-dz, dx), { ...o, len: Math.hypot(dx, dz) });
  }
}
function ellipse(cx, cz, rx, rz, n, rot = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    const lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
    out.push([cx + lx * Math.cos(rot) - lz * Math.sin(rot), cz + lx * Math.sin(rot) + lz * Math.cos(rot)]);
  }
  return out;
}
function spot(x, z, face, anim, zoneName, extra = {}) {
  const s = { x, z, y: 0, face, type: 'stand', anim, zone: zoneName, owner: null, ...extra };
  Spots.push(s);
  return s;
}
// local frame helper: origin (ox,oz), yaw ry (local +z -> world (sin ry, cos ry))
function frame(ox, oz, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return {
    ry,
    p: (lx, lz) => [ox + lx * c + lz * s, oz - lx * s + lz * c],
    P(name, lx, lz, lry = 0, o = {}, y = 0) {
      const [x, z] = this.p(lx, lz);
      return P(name, x, z, ry + lry, o, y);
    },
  };
}
function floodlight(x, z, h = 12, color = 0xfff2d8) {
  const b = new Builder();
  b.add(mat('metal'), geo.cyl(0.18, 0.28, h, 8, { y: h / 2, color: 0x666666 }));
  b.add(mat('metal'), geo.box(2.4, 1.2, 0.3, { y: h + 0.4, color: 0x333333 }));
  b.add(mat('emissive', { color: 0xfff6e0, intensity: 3 }), geo.box(2.1, 0.9, 0.05, { y: h + 0.4, z: 0.17 }));
  const dx = -x, dz = -z;
  b.toStatic(mtx(x, 0, z, Math.atan2(dx, dz)));
  Col.circle(x, z, 0.3, 0, h);
  return registerLight(new THREE.Vector3(x, h - 1, z), color, 3, 38, 0, true);
}

// ================================================================== BEAST ARENA
const Wrecks = [];
function crushableWreck(x, z, ry, seed, y = 0) {
  const def = PROPS.carWreck({ seed, crush: 0.15 });
  const g = def.b.toGroup();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  G.scene.add(g);
  const w = { g, x, z, ry, y, crushed: false, t: 0 };
  w.col = Col.box(x, z, 2.1, 0.95, -ry, y, y + 1.3, 'crush');
  w.col.wreck = w;
  Wrecks.push(w);
  return w;
}
function crushWreck(w, v) {
  if (w.crushed) return;
  w.crushed = true;
  w.t = 45;
  Col.remove(w.col);
  w.target = 0.32;
  FX.spark(w.x, w.y + 1, w.z, 30, 1.4);
  FX.dust(w.x, 0.3, w.z, 2.5);
  Bus.emit('crushed', { x: w.x, z: w.z, v });
  if (v) v.vel && (v.vel.y = Math.max(v.vel.y || 0, 3.2));
}
function buildArena() {
  const A = { x: 145, z: -38, rx: 30, rz: 20 };
  Places.arena = A;
  circlePatch(A.x, A.z, A.rx + 1, A.rz + 1, 'dirt', 0.04, 7, 48);
  circlePatch(A.x, A.z, A.rx + 12, A.rz + 12, 'gravel', 0.025, 8, 48);
  rectPatch(A.x - 6, A.z + A.rz, A.x + 6, -4, 'gravel', 0.03, 6);
  // mud pit
  circlePatch(A.x - 14, A.z + 8, 5, 3.5, 'dirt', 0.045, 3, 24, { tint: 0x9a7a58 });
  // barrier ring (tyre-wall style concrete with metal fence on top) with a gate gap facing south
  const ring = ellipse(A.x, A.z, A.rx, A.rz, 28);
  run('barrier', ring, {}, [6, 7]);
  const ring2 = ellipse(A.x, A.z, A.rx + 0.35, A.rz + 0.35, 28);
  run('metalFence', ring2, { h: 2.6 }, [6, 7]);
  // tyre stacks along inside
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.1;
    if (a > 1.2 && a < 2.0) continue;
    P('tires', A.x + Math.cos(a) * (A.rx - 2.2), A.z + Math.sin(a) * (A.rz - 2.2), a);
  }
  // stands: north (long), east and west
  P('stand', A.x, A.z - A.rz - 3, 0, { len: 40, rows: 8, zone: 'arena' });
  P('stand', A.x + A.rx + 3, A.z, -Math.PI / 2, { len: 24, rows: 6, zone: 'arena' });
  P('stand', A.x - A.rx - 3, A.z, Math.PI / 2, { len: 24, rows: 6, zone: 'arena' });
  // ramps: launch ramp + tabletop (drop-off jump), a kicker, and a side ramp
  P('ramp', A.x - 17, A.z - 2, 0, { len: 10, h: 3.4, w: 5 });
  const tt = new Builder();
  tt.add(mat('wood', { tint: 0x8a6a4a }), geo.box(8, 3.4, 5, { x: 4, y: 1.7, uv: 2 }));
  tt.add(mat('metal'), geo.box(8, 0.06, 5, { x: 4, y: 3.43, color: 0x8a8a8a }));
  for (let i = 0; i < 4; i++) tt.add(mat('vc'), geo.box(0.3, 0.07, 5, { x: 1 + i * 2, y: 3.46, color: i % 2 ? 0xf0c020 : 0x111111 }));
  tt.add(mat('vc'), geo.box(0.1, 0.5, 5.02, { x: 8, y: 3.0, color: 0xd02020 }));
  tt.toStatic(mtx(A.x - 7, 0, A.z - 2, 0));
  Col.box(A.x - 3, A.z - 2, 4, 2.5, 0, 0, 3.4);
  Col.floor(A.x - 3, A.z - 2, 4, 2.5, 0, 3.4, 'box', 0);
  P('ramp', A.x + 4, A.z - 15, 0, { len: 6, h: 1.8, w: 4 });
  P('ramp', A.x - 22, A.z - 12, -0.6, { len: 6, h: 1.6, w: 4 });
  // crushable wreck rows (on the show lap) + scattered ones
  for (let i = 0; i < 3; i++) crushableWreck(A.x - 2.4 + i * 2.4, A.z + 15, Math.PI / 2, 900 + i);
  crushableWreck(A.x + 12, A.z - 2, Math.PI / 2, 950);
  crushableWreck(A.x + 14.5, A.z - 2, Math.PI / 2, 951);
  crushableWreck(A.x - 8, A.z - 13, 1.2, 952);
  // big screen + announcer tower
  P('billboard', A.x, A.z - A.rz - 12.5, 0, { text: ['BEAST', 'ARENA'], w: 14, h: 6, y: 8 });
  const tb = new Builder();
  tb.add(mat('metal'), geo.box(4, 0.3, 4, { y: 6, color: 0x444444 }));
  for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) tb.add(mat('metal'), geo.box(0.25, 6, 0.25, { x, y: 3, z, color: 0x555555 }));
  tb.add(mat('siding', { tint: 0x2a2a2a }), geo.box(4, 2.4, 4, { y: 7.4 }));
  tb.add(mat('glass'), geo.box(4.05, 1, 3.6, { y: 7.7 }));
  tb.add(mat('vc'), geo.box(4.4, 0.25, 4.4, { y: 8.7, color: 0xc81e1e }));
  tb.toStatic(mtx(A.x + A.rx + 6, 0, A.z - A.rz - 2, -0.8));
  Col.box(A.x + A.rx + 6, A.z - A.rz - 2, 2.1, 2.1, 0.8, 0, 9);
  registerLight(new THREE.Vector3(A.x + A.rx + 6, 7.5, A.z - A.rz - 2), 0xffd080, 1.2, 8, 0, true);
  // entrance arch
  const ax = A.x, az = A.z + A.rz + 3;
  const ab = new Builder();
  for (const x of [-6, 6]) ab.add(mat('metal'), geo.box(0.8, 7, 0.8, { x, y: 3.5, color: 0x2a2a2a }));
  ab.add(mat('metal'), geo.box(13, 1.4, 0.6, { y: 7.2, color: 0x1a1a1a }));
  for (const x of [-6, 6]) ab.add(mat('vc'), geo.cone(0.5, 1.2, 6, { x, y: 7.6, color: 0xd8d0c0 }));
  ab.toStatic(mtx(ax, 0, az, 0));
  Col.circle(ax - 6, az, 0.5, 0, 7);
  Col.circle(ax + 6, az, 0.5, 0, 7);
  neonSign(['BEAST ARENA'], ax, 7.2, az + 0.35, 0, 12, 1.3, '#ff6a00', { light: 2, range: 16 });
  // floodlights
  for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) floodlight(A.x + fx * (A.rx + 6), A.z + fz * (A.rz + 5));
  // pennant bunting from the floodlight masts to the entrance arch, and across the pits
  for (const s of [-1, 1]) {
    const fx = A.x + s * (A.rx + 6), fz = A.z + A.rz + 5;
    P('bunting', fx, fz, 0, { dx: ax + s * 6 - fx, dz: az - fz, h: 9, sag: 1.6 });
  }
  P('bunting', A.x - A.rx - 6, A.z - A.rz - 5, 0, { dx: 2 * (A.rx + 6), dz: 0, h: 11, sag: 2.5, colors: [0xff6a00, 0x111111, 0xf0f0f0] });
  // fire barrels, flags, food truck, kegs at the pit area
  for (const [x, z] of [[-8, 4], [8, 4], [-18, -4], [18, -6]]) P('barrel', A.x + x, A.z + A.rz + z + 6, 0, { fire: true });
  P('foodTruck', A.x - 18, A.z + A.rz + 11, 0, { color: 0x2a1a6a, text: 'MONSTER MEAT' });
  for (let i = 0; i < 4; i++) P('picnicTable', A.x - 10 + i * 5, A.z + A.rz + 15, 0, { zone: 'arena' });
  for (const x of [-11, 11]) P('flag', A.x + x, A.z + A.rz + 3, 0, { color: x < 0 ? 0xc81e1e : 0xf0c020 });
  P('tires', A.x + 14, A.z + A.rz + 9, 0);
  P('crate', A.x + 16, A.z + A.rz + 10, 0.4);
  // pit spots
  for (let i = 0; i < 6; i++) spot(A.x - 6 + i * 2.4, A.z + A.rz + 8, Math.PI, ['talk', 'drink', 'smoke', 'point', 'laugh', 'idle'][i], 'arena', { hold: i === 1 ? 'beer' : null });
  // crush handling
  Bus.on('crush', (e) => e.col.wreck && crushWreck(e.col.wreck, e.v));
  Anims.push({
    update(dt) {
      for (const w of Wrecks) {
        if (w.crushed) {
          w.g.scale.y += ((w.target || 1) - w.g.scale.y) * Math.min(1, dt * 18);
          w.t -= dt;
          if (w.t < 0) {
            // tow-truck magic: respawn fresh wreck when nobody is near
            const cam = G.camera.position;
            if (Math.hypot(cam.x - w.x, cam.z - w.z) > 25) {
              w.crushed = false;
              w.g.scale.y = 1;
              w.col = Col.box(w.x, w.z, 2.1, 0.95, -w.ry, w.y, w.y + 1.3, 'crush');
              w.col.wreck = w;
            }
          }
        }
      }
    },
  });
  zone('BEAST ARENA', A.x, A.z, 42, 'arena');
  DistrictPop.push(() => {
    spawnCrowd([['stunt', 6], ['biker', 5], ['racer', 4], ['regular', 4], ['party', 3], ['wrestler', 2]], { x: A.x, z: A.z + A.rz + 8, r: 22 }, 'arena');
  });
}

// ================================================================== DINO WORLD
function pen(cx, cz, rad, fence, h, gateAngle, zoneName, n = 20) {
  const pts = ellipse(cx, cz, rad, rad, n);
  const gi = Math.round(((((gateAngle % TAU) + TAU) % TAU) / TAU) * n) % n;
  if (fence === 'metalFence') {
    run('metalFence', pts, { h }, [gi]);
    // concrete moat wall inside
    run('barrier', ellipse(cx, cz, rad - 0.9, rad - 0.9, n), {}, [gi]);
  } else run('fence', pts, {}, [gi]);
  // gate: dynamic panel + collider that can be broken open
  const [x0, z0] = pts[gi], [x1, z1] = pts[gi + 1];
  const len = Math.hypot(x1 - x0, z1 - z0);
  const gb = new Builder();
  gb.add(mat('metal'), geo.box(len, h, 0.2, { x: len / 2, y: h / 2, color: 0x6a6a5a }));
  for (let i = 0; i < 4; i++) gb.add(mat('vc'), geo.box(len, 0.25, 0.25, { x: len / 2, y: 0.5 + i * (h / 4), z: 0.05, color: i % 2 ? 0xf0c020 : 0x222222 }));
  const g = gb.toGroup();
  const ry = Math.atan2(-(z1 - z0), x1 - x0);
  g.position.set(x0, 0, z0);
  g.rotation.y = ry;
  G.scene.add(g);
  const gate = { g, x: (x0 + x1) / 2, z: (z0 + z1) / 2, x0, z0, ry, len, h, open: false, t: 0 };
  gate.col = Col.box(gate.x, gate.z, len / 2, 0.2, -ry, 0, h);
  gate.smash = () => {
    if (gate.open) return;
    gate.open = true;
    Col.remove(gate.col);
    gate.t = 0;
    FX.spark(gate.x, 2, gate.z, 40, 1.6);
    FX.dust(gate.x, 0.5, gate.z, 3);
  };
  gate.repair = () => {
    gate.open = false;
    g.rotation.set(0, ry, 0);
    g.position.set(x0, 0, z0);
    gate.col = Col.box(gate.x, gate.z, len / 2, 0.2, -ry, 0, h);
  };
  Anims.push({
    update(dt) {
      if (gate.open && gate.t < 1) {
        gate.t = Math.min(1, gate.t + dt * 2.5);
        g.rotation.x = -gate.t * 1.45; // falls flat outward
      }
    },
  });
  // jungle inside
  for (let i = 0; i < Math.round(rad * 0.6); i++) {
    const a = r() * TAU, d = r.range(0.25, 0.82) * rad;
    P(r.pick(['palm', 'palm', 'bush', 'pine', 'rock', 'bush']), cx + Math.cos(a) * d, cz + Math.sin(a) * d, r() * TAU, { seed: (r() * 1e6) | 0 });
  }
  circlePatch(cx, cz, rad - 0.5, rad - 0.5, 'grass', 0.035, 5, 32, { tint: 0x5a8a3a });
  // viewing spots around the outside
  for (let i = 0; i < 7; i++) {
    const a = gateAngle + Math.PI + (i - 3) * 0.32;
    const x = cx + Math.cos(a) * (rad + 1.6), z = cz + Math.sin(a) * (rad + 1.6);
    spot(x, z, Math.atan2(cx - x, cz - z), i % 3 === 0 ? 'photo' : i % 3 === 1 ? 'point' : 'idle', zoneName, { hold: i % 3 === 0 ? 'phone' : null });
  }
  return { x: cx, z: cz, r: rad, gate, gateAngle };
}
function buildDino() {
  const D = { x: 0, z: -150 };
  Places.dino = D;
  // visitor paths
  rectPatch(-58, -132, 62, -114, 'concrete', 0.03, 8);
  rectPatch(-10, -186, 10, -110, 'concrete', 0.028, 8);
  circlePatch(0, -150, 75, 48, 'grass', 0.02, 9, 40, { tint: 0x4a7a32 });
  // gate arch over the road
  const gz = -110;
  const gb = new Builder();
  for (const x of [-7.5, 7.5]) {
    gb.add(mat('wood'), geo.cyl(0.9, 1.1, 9, 10, { x, y: 4.5, color: 0x6a4a2a }));
    for (let i = 0; i < 3; i++) gb.add(mat('vc'), geo.cyl(1.15, 1.15, 0.3, 10, { x, y: 2 + i * 2.6, color: 0x3a2a18 }));
    gb.add(mat('vc'), geo.cone(1.2, 2.2, 8, { x, y: 10.1, color: 0xc83a1a }));
  }
  gb.add(mat('wood'), geo.box(17, 2.4, 0.7, { y: 8.3, color: 0x5a3a20 }));
  gb.toStatic(mtx(0, 0, gz, 0));
  Col.circle(-7.5, gz, 1.1, 0, 9);
  Col.circle(7.5, gz, 1.1, 0, 9);
  neonSign(['DINO WORLD', { t: 'THEY ARE REAL. PROBABLY.', scale: 0.35, c: '#fff' }], 0, 8.3, gz + 0.4, 0, 15, 2.2, '#40ff60', { light: 2.2, range: 18 });
  P('dinoStatue', 13, gz + 4, -0.6, { s: 1.1, color: 0x3f7a38 });
  P('dinoStatue', -13, gz + 4, Math.PI + 0.6, { s: 0.8, color: 0x8a5a2a });
  // pens
  Places.rexPen = pen(40, -152, 21, 'metalFence', 4.6, Math.PI, 'dino', 24);
  Places.trikePen = pen(-38, -146, 17, 'fence', 1.3, 0, 'dino', 18);
  Places.raptorPen = pen(-30, -177, 8.5, 'metalFence', 4.2, 0.2, 'dino', 14);
  // jungle undergrowth inside and around the pens
  for (const [pp, rad, n] of [[[40, -152], 21, 22], [[-38, -146], 17, 14], [[-30, -177], 8.5, 8]]) {
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = rad * (i % 2 ? r.range(0.55, 0.88) : r.range(1.12, 1.4));
      P(i % 4 === 3 ? 'bush' : 'fern', pp[0] + Math.cos(a) * d, pp[1] + Math.sin(a) * d, r() * TAU, { seed: 300 + i, s: r.range(0.9, 1.6) });
    }
  }
  // gift shop & cafe
  building({ x: 18, z: -124, ry: -Math.PI / 2, w: 12, d: 7, h: 4, wall: 'plaster', wallTint: 0xe0c890, trim: 0x2a5a2a, roof: 'gable', open: true, floor: 'tile', doors: [{ side: 'front', o: 0, w: 2.4, h: 2.6 }], windows: [{ side: 'front', o: -4, w: 2.4, h: 1.4, y0: 1 }, { side: 'front', o: 4, w: 2.4, h: 1.4, y0: 1 }], glassLit: 0xffe0a0 });
  neonSign(['GIFT SHOP'], 14.3, 3.6, -124, -Math.PI / 2, 5, 0.9, '#ffd040', { light: 1, range: 8 });
  const gs = new Builder();
  for (let i = 0; i < 3; i++) gs.add(mat('wood'), geo.box(0.6, 1.6, 5, { x: 1 - i * 2.5, y: 0.8 }));
  for (let i = 0; i < 30; i++) gs.add(mat('vc'), geo.sphere(0.18, 6, 5, { x: 1 - (i % 3) * 2.5, y: 1.7, z: -2.2 + Math.floor(i / 3) * 0.48, color: r.pick([0x3a8a3a, 0x8a3a8a, 0xd0a020, 0x2a6ad0]) }));
  gs.toStatic(mtx(18, 0, -124, 0));
  P('umbrellaTable', 8, -120, 0, { zone: 'dino', color: 0x2a8a3a });
  P('umbrellaTable', 8, -128, 0, { zone: 'dino', color: 0xf0c020 });
  P('vending', 12.5, -129.5, -Math.PI / 2);
  // observation tower
  const tw = new Builder();
  for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) tw.add(mat('wood'), geo.cyl(0.18, 0.22, 9, 6, { x, y: 4.5, z, color: 0x5a3a20 }));
  tw.add(mat('wood'), geo.box(4.2, 0.3, 4.2, { y: 8.5 }));
  tw.add(mat('wood'), geo.box(4.2, 1, 0.1, { y: 9.1, z: 2.05 }));
  tw.add(mat('shingle', { tint: 0x5a3a20 }), geo.cone(3.4, 2, 4, { y: 11, ry: Math.PI / 4 }));
  tw.toStatic(mtx(-16, 0, -122, 0));
  Col.box(-16, -122, 1.8, 1.8, 0, 0, 9);
  registerLight(new THREE.Vector3(-16, 9.5, -122), 0xffe0a0, 1.4, 12, 0, true);
  // jungle decor around the park
  for (let i = 0; i < 50; i++) {
    const x = r.range(-70, 70), z = r.range(-195, -112);
    if (Math.abs(x) < 14) continue;
    if (Math.hypot(x - 40, z + 152) < 25 || Math.hypot(x + 38, z + 146) < 21 || Math.hypot(x + 30, z + 177) < 12) continue;
    if (z > -134 && Math.abs(x) < 62) continue;
    P(r.pick(['palm', 'palm', 'pine', 'bush', 'rock', 'tree']), x, z, r() * TAU, { seed: i * 31 });
  }
  for (const [x, z] of [[-4.5, -116], [4.5, -116], [-4.5, -140], [4.5, -140], [-4.5, -165], [4.5, -165]]) P('lamp', x, z, 0);
  P('bench', -12, -129, 0, { zone: 'dino' });
  P('bench', 28, -129, 0, { zone: 'dino' });
  // feeding platform near the rex pen (west side, facing the gate)
  const fp = Places.rexPen;
  Places.rexFeed = { x: fp.x - fp.r - 2.5, z: fp.z - 4 };
  P('crate', Places.rexFeed.x - 1, Places.rexFeed.z - 1.5, 0.3);
  P('crate', Places.rexFeed.x - 1, Places.rexFeed.z - 1.5, 0.1, {}, 0.9);
  P('billboard', 0, -190, 0, { text: ['DO NOT FEED', 'THE RAPTORS'], w: 8, h: 3, y: 3 });
  zone('DINO WORLD', 0, -150, 72, 'dino');
  DistrictPop.push(() => {
    spawnCrowd([['tourist', 14], ['party', 3], ['regular', 3], ['cowboy', 2]], { x: 0, z: -132, r: 36 }, 'dino');
    const staff = spawnCrowd([['staff', 5]], { x: 0, z: -150, r: 40 }, 'dino');
    Places.dinoStaff = staff;
  });
}

// ================================================================== BEER LAKE
function buildLake() {
  const L = { x: -150, z: 80, rx: 25, rz: 16, rot: -0.7 };
  Places.lake = L;
  const lp = (a, k = 1) => {
    const lx = Math.cos(a) * L.rx * k, lz = Math.sin(a) * L.rz * k;
    return [L.x + lx * Math.cos(L.rot) - lz * Math.sin(L.rot), L.z + lx * Math.sin(L.rot) + lz * Math.cos(L.rot)];
  };
  L.pt = lp;
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU;
    pts.push(lp(a, 1 + Math.sin(a * 3 + 1) * 0.06 + Math.sin(a * 5) * 0.04));
  }
  // sand beach + shallow ring
  const sand = [], shore = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU;
    const beachSide = Math.cos(a - 0.3) > 0.2 ? 1 : 0; // wider beach towards the NE (plaza side)
    sand.push(lp(a, 1.25 + beachSide * 0.35));
    shore.push(lp(a, 1.07));
  }
  patch(sand, 'sand', 0.035, 6);
  patch(shore, 'sand', 0.04, 4, { tint: 0x9a8a6a });
  water(pts, 0.06);
  // docks pointing into the lake
  const dockAt = (a, len) => {
    const [x, z] = lp(a, 1.08);
    const dx = L.x - x, dz = L.z - z;
    P('dock', x, z, Math.atan2(dx, dz), { len });
    return { x, z, dir: Math.atan2(dx, dz) };
  };
  const d1 = dockAt(0.35, 13), d2 = dockAt(-0.6, 10), d3 = dockAt(2.6, 9);
  Places.docks = [d1, d2, d3];
  for (const d of [d1, d2]) {
    for (let i = 0; i < 3; i++) {
      const k = 5 + i * 3;
      const x = d.x + Math.sin(d.dir) * k + Math.cos(d.dir) * 0.9, z = d.z + Math.cos(d.dir) * k - Math.sin(d.dir) * 0.9;
      const s = spot(x, z, d.dir - Math.PI / 2, 'fish', 'beach', { hold: 'rod', y: 0.68 });
      s.y = 0.68;
    }
  }
  // beach furniture on the NE side
  for (let i = 0; i < 8; i++) {
    const a = -0.4 + i * 0.16;
    const [x, z] = lp(a, 1.32);
    const [cx, cz] = lp(a, 0);
    const face = Math.atan2(cx - x, cz - z);
    P('lounger', x, z, face + Math.PI, { zone: 'beach' });
    spot(x, z, face, 'sunbathe', 'beach', { y: 0.35 });
    if (i % 2 === 0) P('parasol', x + Math.cos(face) * 1.2, z - Math.sin(face) * 1.2, 0, { color: r.pick([0xf0c020, 0xd02020, 0x2090d0, 0xf06090]) });
  }
  // swim spots (people treading water)
  for (let i = 0; i < 5; i++) {
    const [x, z] = lp(-0.2 + i * 0.25, 0.75);
    spot(x, z, r() * TAU, 'tread', 'beach', { swim: true });
  }
  // tiki beer shack
  const [tx, tz] = lp(0.15, 1.75);
  const tf = frame(tx, tz, Math.atan2(L.x - tx, L.z - tz));
  const tb = new Builder();
  tb.add(mat('wood'), geo.box(5, 1.1, 0.8, { y: 0.55 }));
  tb.add(mat('wood', { tint: 0x8a5a2a }), geo.box(5.4, 0.08, 1.1, { y: 1.13 }));
  for (const x of [-2.6, 2.6]) for (const z of [-2.5, 0.6]) tb.add(mat('wood'), geo.cyl(0.12, 0.14, 3.2, 6, { x, y: 1.6, z, color: 0x6a4a2a }));
  tb.add(mat('fabric'), geo.cone(4.3, 1.6, 4, { y: 3.9, z: -0.9, ry: Math.PI / 4, sz: 0.75, color: 0xb89a50 }));
  tb.add(mat('wood'), geo.box(5, 2.2, 0.2, { y: 1.1, z: -2.5, color: 0x5a3a20 }));
  for (let i = 0; i < 14; i++) tb.add(mat('vcShiny'), geo.cyl(0.05, 0.06, 0.3, 6, { x: -2.2 + i * 0.33, y: 1.7, z: -2.35, color: r.pick([0x5a2a08, 0x1a4a1a, 0xd8a040]) }));
  const [bx, bz] = tf.p(0, 0);
  tb.toStatic(mtx(bx, 0, bz, tf.ry));
  Col.box(bx, bz, 2.6, 0.5, -tf.ry, 0, 1.2);
  const [bk, bkz] = tf.p(0, -2.5);
  Col.box(bk, bkz, 2.6, 0.2, -tf.ry, 0, 2.2);
  const [nx2, nz2] = tf.p(0, -2.38);
  neonSign(['BEER LAKE'], nx2, 2.9, nz2, tf.ry, 4, 0.8, '#40d0ff', { light: 1.2, range: 10 });
  registerLight(new THREE.Vector3(bx, 3, bz), 0xffb060, 1.2, 9, 0, true);
  for (let i = 0; i < 4; i++) {
    const [sx, sz] = tf.p(-1.8 + i * 1.2, 1.15);
    P('barStool', sx, sz, tf.ry, { zone: 'beach' });
  }
  const [btx, btz] = tf.p(0, -1.2);
  Places.lakeBartender = { x: btx, z: btz, ry: tf.ry };
  const [ix, iz] = tf.p(0, 0.9);
  Places.lakeBar = { x: ix, z: iz };
  // beach bonfire & volleyball-ish net poles & coolers
  const [bfx, bfz] = lp(-0.75, 1.45);
  P('bonfire', bfx, bfz, 0, { zone: 'beach' });
  Places.lakeFire = { x: bfx, z: bfz };
  for (let i = 0; i < 4; i++) {
    const [cx, cz] = lp(-0.1 + i * 0.3, 1.5);
    P('cooler', cx, cz, r() * TAU);
  }
  for (let i = 0; i < 10; i++) {
    const a = 1.6 + i * 0.42;
    const [px, pz] = lp(a, 1.55 + r() * 0.3);
    P(r.pick(['palm', 'palm', 'pine', 'bush', 'rock']), px, pz, r() * TAU, { seed: 700 + i });
  }
  const [stx, stz] = lp(0.7, 1.6);
  P('speaker', stx, stz, Math.atan2(L.x - stx, L.z - stz));
  Places.lakeSpeaker = { x: stx, z: stz };
  // festoon lights strung along the beach
  const festoon = [[-0.75, 1.62], [-0.3, 1.58], [0.15, 1.9], [0.7, 1.72], [1.1, 1.6]];
  for (let i = 0; i < festoon.length - 1; i++) {
    const [x1, z1] = lp(...festoon[i]), [x2, z2] = lp(...festoon[i + 1]);
    P('stringLights', x1, z1, 0, { dx: x2 - x1, dz: z2 - z1, h: 4.2, sag: 0.9 });
  }
  // tiki torches at the dock heads
  for (const d of [d1, d2, d3]) for (const s of [-1, 1]) P('torch', d.x + Math.cos(d.dir) * 1.1 * s, d.z - Math.sin(d.dir) * 1.1 * s, 0);
  for (let i = 0; i < 6; i++) {
    const [dx, dz] = lp(0.55 + (i % 3) * 0.12, 1.38 + Math.floor(i / 3) * 0.1);
    spot(dx, dz, Math.atan2(stx - dx, stz - dz), 'dance', 'beach');
  }
  zone('BEER LAKE', L.x, L.z, 45, 'lake');
  DistrictPop.push(() => {
    spawnCrowd([['party', 10], ['bodybuilder', 3], ['regular', 4], ['tourist', 3], ['cowboy', 2], ['biker', 2]], { x: L.x + 18, z: L.z + 4, r: 24 }, 'beach');
    const b = new NPC('party', Places.lakeBartender.x, Places.lakeBartender.z, { fixed: true, role: 'bartender', name: 'Sandy' });
    b.yaw = Places.lakeBartender.ry;
    b.task = { type: 'post', anim: 'talk', started: true, t: 0, dur: 1e9 };
    b.char.hold('mug');
  });
}

// ================================================================== GARAGE DISTRICT
function buildGarage() {
  const Gd = { x: -140, z: -30 };
  Places.garage = Gd;
  rectPatch(-172, -58, -100, -30, 'concrete', 0.03, 7, { tint: 0x8a8a8a });
  rectPatch(-175, -18, -102, 18, 'gravel', 0.03, 8);
  const garages = [];
  for (let i = 0; i < 3; i++) {
    const x = -114 - i * 19, z = -46;
    building({ x, z, ry: 0, w: 15, d: 11, h: 5.5, wall: i === 1 ? 'brick' : 'siding', wallTint: [0x6a7a8a, 0x9a5a3a, 0x7a6a4a][i], trim: 0x1a1a1a, roof: 'metal', open: true, floor: 'concrete', doors: [{ side: 'front', o: 0, w: 8, h: 4.4 }, { side: 'left', o: 2, w: 1.2, h: 2.2 }], windows: [{ side: 'back', o: 0, w: 6, h: 1, y0: 3 }], glassLit: 0xc0e0ff });
    neonSign([['TURBO TONY\'S', 'DIESEL & DREAMS', 'RUST BUCKET CUSTOMS'][i]], x, 5.0, z + 5.65, 0, 9, 1, ['#ff3a1a', '#40c0ff', '#ffd040'][i], { light: 1.4, range: 12 });
    const gf = frame(x, z, 0);
    gf.P('liftPost', -3, -1.5, 0);
    gf.P('toolbench', 5.5, -4.6, 0, { zone: 'garage' });
    gf.P('toolbench', -6, -4.6, 0, { zone: 'garage' });
    gf.P('tires', 6.3, 2.5, 0);
    gf.P('crate', -6.5, 3.6, 0.2);
    gf.P('woodBarrel', 6.5, 4.2, 0);
    registerLight(new THREE.Vector3(x, 4.8, z), 0xd8e8ff, 1.6, 14, 0, false);
    for (const lx of [-5.5, 5.5]) spot(x + lx, z - 3.6, Math.PI, 'work', 'garage', { type: 'work' });
    spot(x - 3, z + 0.5, 0, 'crouchWork', 'garage', { type: 'work' });
    spot(x + 2, z + 3.8, 0, 'talk', 'garage');
    spot(x + 3.2, z + 4.5, -2.5, 'smoke', 'garage');
    garages.push({ x, z });
  }
  Places.garages = garages;
  // forecourt clutter: oil drums, burn barrel, tire stacks, a project car, flags and festoons
  const oil = [0x2a5a8a, 0xb02a1a, 0x2a6a2a, 0x3a3a3a];
  for (const [i, g] of garages.entries()) {
    const gf = frame(g.x, g.z, 0);
    for (let k = 0; k < 3; k++) gf.P('barrel', 7.6 + (k % 2) * 0.7, 7 + k * 0.65, 0, { color: oil[(i + k) % 4] });
    gf.P('tires', -7.6, 7.4, 0.4);
    if (i === 1) gf.P('barrel', 0, 10.5, 0, { fire: true });
    else gf.P('carWreck', i === 0 ? 3.5 : -3.5, 11, i === 0 ? 0.25 : -0.3, { seed: 40 + i, crush: 0.05 });
  }
  P('flag', -104.5, -38.5, 0, { text: 'OPEN 24/7', bg: '#1a1a1a', h: 7 });
  P('flag', -161.5, -38.5, 0, { text: 'V8 OR DIE', bg: '#c84a10', h: 7 });
  P('bunting', -104.5, -38.5, 0, { dx: -57, dz: 0, h: 6.6, sag: 1.4, colors: [0xd02020, 0xf0f0f0, 0x2050c0] });
  // gas station south of the road
  const gx = -118, gz = -2;
  const cb = new Builder();
  for (const x of [-5, 5]) for (const z of [-3, 3]) cb.add(mat('metal'), geo.box(0.35, 5, 0.35, { x, y: 2.5, z, color: 0xdddddd }));
  cb.add(mat('vc'), geo.box(12, 0.7, 8, { y: 5.2, color: 0xf0f0f0 }));
  cb.add(mat('vc'), geo.box(12.1, 0.35, 8.1, { y: 5.0, color: 0xc81e1e }));
  cb.add(mat('emissive', { color: 0xfff6e0, intensity: 2 }), geo.box(10, 0.05, 0.4, { y: 4.82 }));
  cb.toStatic(mtx(gx, 0, gz, 0));
  for (const x of [-5, 5]) for (const z of [-3, 3]) Col.circle(gx + x, gz + z, 0.25, 0, 5);
  registerLight(new THREE.Vector3(gx, 4.5, gz), 0xfff0e0, 2, 14, 0, true);
  for (const x of [-2.2, 2.2]) P('gasPump', gx + x, gz, 0);
  building({ x: gx, z: gz + 10, ry: Math.PI, w: 10, d: 6, h: 3.6, wall: 'plaster', wallTint: 0xd8d0c0, trim: 0xc81e1e, roof: 'flat', box: true, windows: [{ side: 'front', o: -2, w: 4, h: 1.5, y0: 0.9 }], glassLit: 0xfff0c0 });
  neonSign(['GAS · BEER · BAIT'], gx, 3.4, gz + 6.9, Math.PI, 7, 0.9, '#40ff80', { light: 1, range: 8 });
  P('vending', gx + 4, gz + 6.2, Math.PI);
  P('trash', gx - 4.5, gz + 6.4, 0);
  // scrapyard
  const sx = -152, sz = 2;
  run('metalFence', [[sx - 14, sz - 12], [sx + 14, sz - 12], [sx + 14, sz + 12], [sx - 14, sz + 12], [sx - 14, sz - 12]].reduce((a, p, i, arr) => {
    if (i === 0) return [p];
    const prev = arr[i - 1];
    const n = Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 7);
    for (let k = 1; k <= n; k++) a.push([prev[0] + ((p[0] - prev[0]) * k) / n, prev[1] + ((p[1] - prev[1]) * k) / n]);
    return a;
  }, []), { h: 3 }, [1, 2]);
  for (let i = 0; i < 9; i++) {
    const x = sx - 10 + (i % 3) * 8, z = sz - 6 + Math.floor(i / 3) * 6;
    P('carWreck', x, z, r() * 0.6 - 0.3, { seed: 300 + i, crush: r.range(0.3, 0.9) });
    if (i % 2 === 0) P('carWreck', x + 0.3, z, r() * 0.6 - 0.3, { seed: 400 + i, crush: r.range(0.5, 0.95) }, 1.15);
  }
  for (let i = 0; i < 6; i++) P('tires', sx + 11, sz - 9 + i * 3, r() * 3);
  // crusher crane silhouette
  const kb = new Builder();
  kb.add(mat('metal'), geo.box(1, 14, 1, { y: 7, color: 0xd0a020 }));
  kb.add(mat('metal'), geo.box(16, 0.8, 0.8, { x: 5, y: 14, color: 0xd0a020 }));
  kb.add(mat('metal'), geo.cyl(0.04, 0.04, 6, 4, { x: 12, y: 11, color: 0x222222 }));
  kb.add(mat('metal'), geo.cyl(1.6, 1.6, 0.4, 12, { x: 12, y: 7.8, color: 0x333333 }));
  kb.toStatic(mtx(sx - 12, 0, sz + 9, 0.4));
  Col.box(sx - 12, sz + 9, 0.6, 0.6, 0, 0, 14);
  neonSign(['SCRAP KING'], sx, 3.6, sz + 12.3, 0, 6, 1, '#ff8a20', { light: 1, range: 9 });
  // car wash arch
  const wb = new Builder();
  for (const x of [-3, 3]) wb.add(mat('metal'), geo.box(0.5, 4.2, 8, { x, y: 2.1, color: 0x2a7ad0 }));
  wb.add(mat('metal'), geo.box(6.5, 0.6, 8, { y: 4.4, color: 0x2a7ad0 }));
  for (const x of [-2.2, 2.2]) for (const z of [-2, 1.5]) wb.add(mat('fabric'), geo.cyl(0.6, 0.6, 3.4, 10, { x, y: 2, z, color: x < 0 ? 0xf03060 : 0x30c0f0 }));
  wb.toStatic(mtx(-172, 0, -14, 0));
  for (const x of [-3, 3]) Col.box(-172 + x, -14, 0.25, 4, 0, 0, 4.2);
  neonSign(['SUDS'], -172, 5, -9.9, 0, 3, 0.8, '#40e0ff', { light: 1, range: 8 });
  Places.carWash = { x: -172, z: -14 };
  // hangout: grill, picnic, chairs
  P('grill', -128, -26 + 34, 0);
  P('picnicTable', -134, 10, 0.2, { zone: 'garage' });
  for (let i = 0; i < 4; i++) P('lamp', -105 - i * 22, -33, 0);
  P('billboard', -150, -64, 0, { text: ['HORSEPOWER', 'IS A LIFESTYLE'], w: 10, h: 4, y: 5 });
  zone('GARAGE DISTRICT', -140, -25, 45, 'garage');
  DistrictPop.push(() => {
    spawnCrowd([['mechanic', 8], ['racer', 4], ['biker', 4], ['regular', 2]], { x: -134, z: -34, r: 26 }, 'garage');
  });
}

// ================================================================== BACKYARD DISTRICT
function buildBackyards() {
  const a = [88, 98], b = [140, 140];
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
  Places.yard = { x: 116, z: 120 };
  const lots = [];
  const colors = [0xe8dcc0, 0xa8c8d8, 0xd8a888, 0xc8d8a8, 0xe0c0d0, 0xb0b8c8];
  let k = 0;
  for (const t of [8, 30, 52]) {
    for (const side of [1, -1]) {
      const cx = a[0] + ux * t + nx * side * 22, cz = a[1] + uz * t + nz * side * 22;
      if (Math.abs(Math.hypot(cx, cz / 0.92) - 205) < 26 || Math.hypot(cx, cz) < 118) continue;
      // local +z faces the road
      const f = frame(cx, cz, Math.atan2(-nx * side, -nz * side));
      lots.push({ x: cx, z: cz, f, i: k });
      const party = k === 1 || k === 4;
      // lawn
      const lawn = [f.p(-10, -14), f.p(10, -14), f.p(10, 12), f.p(-10, 12)];
      patch(lawn, 'grass', 0.035, 5, { tint: 0x6aa040 });
      // driveway
      patch([f.p(5, 4), f.p(9, 4), f.p(9, 16), f.p(5, 16)], 'concrete', 0.04, 4);
      // house
      const [hx, hz] = f.p(-2, 5);
      building({ x: hx, z: hz, ry: f.ry, w: 11, d: 8, h: 3.4, wall: 'siding', wallTint: colors[k % colors.length], trim: 0xf6f0e0, roof: 'gable', box: true, porch: { depth: 2.2 }, doors: [{ side: 'front', o: 0, w: 1.2, h: 2.2 }], windows: [{ side: 'front', o: -3.4, w: 1.8, h: 1.2, y0: 1 }, { side: 'front', o: 3.4, w: 1.8, h: 1.2, y0: 1 }, { side: 'back', o: 2, w: 1.8, h: 1.2, y0: 1 }], glassLit: 0xffd080 });
      // back fence with gap
      run('fence', [f.p(-10, -14), f.p(10, -14)]);
      run('fence', [f.p(-10, -14), f.p(-10, 0)]);
      run('fence', [f.p(10, 0), f.p(10, -14)]);
      // pool in the back yard (odd lots) or trampoline-ish trailer (even)
      if (k % 2 === 0) {
        const pool = [f.p(-6.5, -6), f.p(1.5, -6), f.p(1.5, -11), f.p(-6.5, -11)];
        patch([f.p(-7.5, -5), f.p(2.5, -5), f.p(2.5, -12), f.p(-7.5, -12)], 'tile', 0.045, 2, { tint: 0xe8e8e8 });
        water(pool, 0.07);
        const [px, pz] = f.p(-2.5, -8.5);
        Places.pools = Places.pools || [];
        Places.pools.push({ x: px, z: pz });
        for (let i = 0; i < 2; i++) {
          const [sx, sz] = f.p(-5 + i * 3, -8.5);
          spot(sx, sz, r() * TAU, 'tread', 'yard', { swim: true });
        }
        f.P('lounger', 4.5, -8, Math.PI / 2, { zone: 'yard' });
        f.P('lounger', 4.5, -10, Math.PI / 2, { zone: 'yard' });
        const [lx, lz] = f.p(4.5, -8);
        spot(lx, lz, f.ry - Math.PI / 2, 'sunbathe', 'yard', { y: 0.35 });
      } else {
        // trailer
        const tb = new Builder();
        tb.add(mat('vcShiny'), geo.rbox(7, 2.6, 2.5, 0.5, { y: 1.7, color: 0xd8d8d0 }));
        tb.add(mat('vc'), geo.box(7.05, 0.35, 2.55, { y: 1.5, color: 0x3a6ab0 }));
        tb.add(mat('glass'), geo.box(1.4, 0.7, 2.56, { x: -1.5, y: 2.2 }));
        tb.add(mat('rubber'), geo.cyl(0.4, 0.4, 2.6, 10, { y: 0.4, rx: Math.PI / 2 }));
        const [tx, tz] = f.p(-4, -9);
        tb.toStatic(mtx(tx, 0, tz, f.ry));
        Col.box(tx, tz, 3.5, 1.25, -f.ry, 0, 3);
        f.P('campfire', 2, -8, 0);
        for (let i = 0; i < 3; i++) f.P('chair', 2 + Math.cos(i * 2.1) * 2, -8 + Math.sin(i * 2.1) * 2, -i * 2.1 + Math.PI / 2, { zone: 'yard' });
      }
      f.P('grill', -8, -2, Math.PI / 2);
      const [gx, gz] = f.p(-7.2, -2);
      spot(gx, gz, f.ry - Math.PI / 2, 'grill', 'yard', { hold: 'spatula' });
      f.P('picnicTable', 4, -2.5, 0, { zone: 'yard' });
      f.P('cooler', 1.5, -2.5, 0.3);
      if (party) {
        f.P('stringLights', -9, -1, 0, { dx: 18, dz: -12 });
        f.P('speaker', -9, -12, 0.6);
        for (let i = 0; i < 6; i++) {
          const [sx, sz] = f.p(-3 + (i % 3) * 2, -2 - Math.floor(i / 3) * 2.2);
          spot(sx, sz, r() * TAU, 'dance', 'yard');
        }
        f.P('flag', 8, 2, 0, { color: 0xc81e1e });
      }
      f.P('mailbox', 4.2, 13.5, Math.PI, { color: [0x2a3a5a, 0xb02a1a, 0x2a2a2a, 0x3a6a3a][k % 4] });
      for (let i = 0; i < 2 + (k % 2); i++) f.P('flamingo', -6.5 + i * 0.8, 13 + (i % 2) * 0.6, 0.4 - i * 0.6);
      if (k % 3 === 0) f.P('gnome', -3.4, 12.8, 0.3);
      f.P('tree', -8, 9, 0, { seed: k * 13 });
      f.P('bush', -5, 9.5, 0, { seed: k * 17 });
      k++;
    }
  }
  Places.lots = lots;
  for (let i = 0; i < 4; i++) P('lamp', a[0] + ux * (8 + i * 16) + nx * 6, a[1] + uz * (8 + i * 16) + nz * 6, 0);
  zone('BACKYARD DISTRICT', 116, 120, 48, 'yard');
  DistrictPop.push(() => {
    spawnCrowd([['regular', 7], ['party', 8], ['cowboy', 3], ['biker', 2], ['bodybuilder', 2]], { x: 116, z: 120, r: 34 }, 'yard');
  });
}

// ================================================================== scenery between districts
function buildScenery() {
  // scattered trees & rocks in the wilds (avoiding roads/districts roughly)
  const avoid = [[0, 0, 70], [145, -38, 50], [0, -150, 80], [-150, 80, 50], [-140, -25, 50], [116, 120, 50]];
  for (let i = 0; i < 260; i++) {
    const a = r() * TAU, d = r.range(70, 245);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    const rr = Math.hypot(x, z / 0.92);
    if (Math.abs(rr - 200) < 14) continue; // outer loop road
    if (Math.abs(z) < 9 && x > 55) continue;
    if (Math.abs(x) < 9 && z < -50) continue;
    if (Math.abs(z + 0.1 * x) < 12 && x < -55) continue;
    if (Math.abs(Math.atan2(z, x) - Math.atan2(-41, -44) * 0) < 0) continue;
    P(r.pick(['pine', 'pine', 'tree', 'tree', 'rock', 'bush', 'pine']), x, z, r() * TAU, { seed: 5000 + i, cast: d < 160 });
  }
  // roadside billboards
  P('billboard', 60, -95, -0.6, { text: ['DINO WORLD', '→ NORTH'], w: 9, h: 4, y: 5 });
  P('billboard', 95, 30, Math.PI / 2 - 0.2, { text: ['MONSTER TRUCKS', 'EVERY NIGHT'], w: 9, h: 4, y: 5 });
  P('billboard', -80, 105, 0.5, { text: ['BEER LAKE', 'SWIM AT YOUR OWN RISK'], w: 9, h: 4, y: 5 });
}

export function buildDistricts() {
  buildArena();
  buildDino();
  buildLake();
  buildGarage();
  buildBackyards();
  buildScenery();
}

export function spawnDistrictVehicles() {
  const A = Places.arena;
  spawnVehicle('monster', A.x - 20, A.z + 6, Math.PI / 2, 500);
  spawnVehicle('monster', A.x + 20, A.z + 6, -Math.PI / 2, 501);
  spawnVehicle('buggy', A.x - 4, A.z + A.rz + 10, Math.PI, 502);
  spawnVehicle('pickup', A.x + 6, A.z + A.rz + 11, Math.PI, 503);
  spawnVehicle('monster', A.x + 18, A.z + A.rz + 12, Math.PI, 504);
  spawnVehicle('jeep', 8, -118, Math.PI, 510);
  spawnVehicle('jeep', -8, -126, 0, 511);
  const L = Places.lake;
  for (let i = 0; i < 4; i++) {
    const [x, z] = L.pt(0.2 + i * 0.35, 0.55);
    spawnVehicle(i % 2 ? 'boat' : 'jetski', x, z, r() * TAU, 520 + i);
  }
  spawnVehicle('quad', L.x + 26, L.z + 10, 1, 530);
  for (let i = 0; i < 3; i++) {
    const gg = Places.garages[i];
    spawnVehicle(['muscle', 'pickup', 'moto'][i], gg.x - 3, gg.z - 1.5, Math.PI, 540 + i);
  }
  spawnVehicle('muscle', -118, -2, 0, 545);
  spawnVehicle('buggy', -110, 8, 0.4, 546);
  for (const lot of Places.lots) {
    if (lot.i % 2) continue;
    const [x, z] = lot.f.p(7, 10);
    spawnVehicle(lot.i % 4 ? 'pickup' : 'muscle', x, z, lot.f.ry, 560 + lot.i);
  }
}
