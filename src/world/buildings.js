// Building generator: walls with door/window openings, interiors, roofs, porches, neon signs.
import * as THREE from 'three';
import { geo, Builder, mtx, Static } from '../render/geo.js';
import { mat, signTexture } from '../render/textures.js';
import { G, registerLight } from '../render/renderer.js';
import { Col } from './collide.js';
import { patch } from './ground.js';
import { Anims } from './props.js';

export const Neons = [];

// Neon sign: glowing text on transparent plane (bloom does the glow)
export function neonSign(lines, x, y, z, ry, w, h, color = '#ff3aa0', o = {}) {
  const tex = signTexture(lines, { w: 1024, h: Math.round((1024 * h) / w), color: o.core || '#fff6fa', glow: color, stroke: color, size: o.size, font: o.font });
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const base = new THREE.Color(color);
  m.color.setRGB(1, 1, 1);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.renderOrder = 2;
  G.scene.add(mesh);
  if (o.backing !== false) {
    const bk = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.04, h * 1.08), new THREE.MeshStandardMaterial({ color: 0x0a0808, roughness: 0.6 }));
    bk.position.copy(mesh.position);
    bk.rotation.y = ry;
    bk.translateZ(-0.04);
    G.scene.add(bk);
  }
  const lp = new THREE.Vector3(0, 0, 1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(mesh.position);
  const light = registerLight(lp, color, o.light ?? 1.4, o.range ?? 12, 0, true);
  const n = { mesh, mat: m, light, flick: o.flicker ?? 0.04, seed: Math.random() * 100, base, on: 1 };
  Neons.push(n);
  return n;
}
export function updateNeons(t, night) {
  for (const n of Neons) {
    let k = 0.55 + night * 1.6;
    if (n.flick && Math.sin(t * 2.3 + n.seed) > 0.97 - n.flick) k *= Math.random() < 0.5 ? 0.15 : 1;
    n.mat.color.setRGB(k, k, k);
    n.light.on = k > 0.3;
  }
}

/*
 opts: { x, z, ry, w, d, h, wall:'brick'|'siding'|'plaster'|'metal', wallTint, roof:'flat'|'gable'|'metal'|'none',
   roofColor, open: bool(interior walkable), floor:'wood'|'concrete'|'tile',
   doors: [{side:'front'|'back'|'left'|'right', o, w, h, garage}], windows: [{side, o, w, h, y0}], porch: {depth, color}, trim }
*/
export function building(o) {
  const b = new Builder();
  const H = o.h || 4;
  const T = 0.25;
  const wm = mat(o.wall || 'brick', o.wallTint ? { tint: o.wallTint } : {});
  const trimC = o.trim ?? 0x2a1a10;
  const sides = {
    front: { len: o.w, cx: 0, cz: o.d / 2, axis: 'x', out: [0, 1] },
    back: { len: o.w, cx: 0, cz: -o.d / 2, axis: 'x', out: [0, -1] },
    left: { len: o.d, cx: -o.w / 2, cz: 0, axis: 'z', out: [-1, 0] },
    right: { len: o.d, cx: o.w / 2, cz: 0, axis: 'z', out: [1, 0] },
  };
  const ops = [...(o.doors || []).map((d) => ({ ...d, door: true, y0: 0, h: d.h || 2.4 })), ...(o.windows || []).map((w) => ({ ...w, y0: w.y0 ?? 1.0, h: w.h || 1.2 }))];
  const cols = [];
  for (const [name, sd] of Object.entries(sides)) {
    const list = ops.filter((p) => p.side === name).sort((a, b) => a.o - b.o);
    let cur = -sd.len / 2 - (sd.axis === 'z' ? 0 : 0);
    const segs = [];
    for (const op of list) {
      const a = op.o - op.w / 2, e = op.o + op.w / 2;
      if (a > cur) segs.push({ a: cur, e: a, y0: 0, y1: H, solid: true });
      if (op.y0 > 0) segs.push({ a, e, y0: 0, y1: op.y0, solid: true });
      segs.push({ a, e, y0: op.y0 + op.h, y1: H, solid: false });
      // frame + glass
      const fx = (u) => (sd.axis === 'x' ? [sd.cx + u, sd.cz] : [sd.cx, sd.cz + u]);
      const [mx, mz] = fx(op.o);
      const ry = sd.axis === 'x' ? 0 : Math.PI / 2;
      const ox = sd.out[0] * (T / 2 + 0.03), oz = sd.out[1] * (T / 2 + 0.03);
      b.add(mat('vc'), geo.box(op.w + 0.16, 0.12, T + 0.1, { x: mx, y: op.y0 + op.h + 0.06, z: mz, ry, color: trimC }));
      for (const sg of [-1, 1]) b.add(mat('vc'), geo.box(0.1, op.h, T + 0.1, { x: mx + (sd.axis === 'x' ? sg * (op.w / 2 + 0.03) : 0), y: op.y0 + op.h / 2, z: mz + (sd.axis === 'z' ? sg * (op.w / 2 + 0.03) : 0), ry, color: trimC }));
      if (!op.door) {
        b.add(mat('vc'), geo.box(op.w + 0.2, 0.08, T + 0.2, { x: mx, y: op.y0 - 0.04, z: mz, ry, color: trimC }));
        b.add(o.glassLit ? mat('emissive', { color: o.glassLit, intensity: 0.6 }) : mat('glass'), geo.box(op.w, op.h, 0.04, { x: mx, y: op.y0 + op.h / 2, z: mz, ry }));
        b.add(mat('vc'), geo.box(op.w, 0.05, 0.07, { x: mx, y: op.y0 + op.h / 2, z: mz, ry, color: trimC }));
        cols.push({ side: name, a, e, y0: 0, y1: H });
      } else if (op.garage) {
        // roll-up door half open
        b.add(mat('metal'), geo.box(op.w, op.h * 0.35, 0.08, { x: mx - ox * 0.5, y: op.y0 + op.h * 0.82, z: mz - oz * 0.5, ry, color: 0xb0b8c0 }));
      }
      cur = e;
    }
    if (cur < sd.len / 2) segs.push({ a: cur, e: sd.len / 2, y0: 0, y1: H, solid: true });
    for (const sg of segs) {
      const L = sg.e - sg.a;
      if (L <= 0.01 || sg.y1 - sg.y0 <= 0.01) continue;
      const mid = (sg.a + sg.e) / 2;
      const ext = sd.axis === 'z' ? T : 0; // corners
      if (sd.axis === 'x') b.add(wm, geo.box(L + (Math.abs(sg.a + sd.len / 2) < 0.01 || Math.abs(sg.e - sd.len / 2) < 0.01 ? T : 0), sg.y1 - sg.y0, T, { x: sd.cx + mid, y: (sg.y0 + sg.y1) / 2, z: sd.cz, uv: 2.5 }));
      else b.add(wm, geo.box(T, sg.y1 - sg.y0, L, { x: sd.cx, y: (sg.y0 + sg.y1) / 2, z: sd.cz + mid, uv: 2.5 }));
      if (sg.solid || sg.y0 === 0) cols.push({ side: name, a: sg.a, e: sg.e, y0: sg.y0, y1: sg.y1 });
    }
    // baseboard trim
    if (sd.axis === 'x') b.add(mat('vc'), geo.box(sd.len + T + 0.04, 0.25, T + 0.06, { x: 0, y: 0.12, z: sd.cz, color: trimC }));
  }
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(mat('vc'), geo.box(T + 0.12, H + 0.1, T + 0.12, { x: (sx * o.w) / 2, y: H / 2, z: (sz * o.d) / 2, color: trimC }));
  // top cornice
  b.add(mat('vc'), geo.box(o.w + 0.5, 0.3, 0.35, { y: H + 0.05, z: o.d / 2, color: trimC }));
  b.add(mat('vc'), geo.box(o.w + 0.5, 0.3, 0.35, { y: H + 0.05, z: -o.d / 2, color: trimC }));
  b.add(mat('vc'), geo.box(0.35, 0.3, o.d + 0.5, { x: -o.w / 2, y: H + 0.05, color: trimC }));
  b.add(mat('vc'), geo.box(0.35, 0.3, o.d + 0.5, { x: o.w / 2, y: H + 0.05, color: trimC }));

  // roof
  const rc = o.roofColor ?? 0x6a3a2a;
  if (o.roof === 'gable') {
    const rh = o.roofH || o.w * 0.25;
    const ov = 0.6;
    const slope = Math.atan2(rh, o.w / 2);
    const len = Math.hypot(o.w / 2 + ov, rh + ov * Math.tan(slope));
    for (const sx of [-1, 1]) b.add(mat('shingle', { tint: rc }), geo.box(len, 0.15, o.d + ov * 2, { x: (sx * (o.w / 2 + ov)) / 2 - sx * 0.1, y: H + 0.2 + rh / 2 - 0.05, rz: -sx * slope, uv: 3 }));
    b.add(wm, geo.extrude([[-o.w / 2, 0], [o.w / 2, 0], [0, rh]], o.d - 0.1, { y: H + 0.2, uv: 2 }));
    b.add(mat('vc'), geo.box(0.25, 0.25, o.d + ov * 2 + 0.1, { y: H + 0.25 + rh, color: trimC }));
  } else if (o.roof === 'metal') {
    const rh = o.roofH || 1.2;
    const slope = Math.atan2(rh, o.d);
    b.add(mat('metal', { tint: rc }), geo.box(o.w + 0.8, 0.1, Math.hypot(o.d + 1, rh), { y: H + rh / 2 + 0.2, rx: slope, uv: 2 }));
    b.add(wm, geo.extrude([[-o.d / 2, 0], [o.d / 2, 0], [-o.d / 2, rh]], o.w - 0.1, { y: H + 0.2, ry: Math.PI / 2, uv: 2 }));
  } else if (o.roof !== 'none') {
    b.add(mat('concrete', { tint: 0x8a8580 }), geo.box(o.w, 0.25, o.d, { y: H + 0.05, uv: 3 }));
    // rooftop clutter: AC units, vents
    if (o.clutter !== false) {
      b.add(mat('metal'), geo.box(1.4, 0.9, 1.0, { x: o.w * 0.25, y: H + 0.65, z: -o.d * 0.2, color: 0xa0a8b0 }));
      b.add(mat('metal'), geo.cyl(0.25, 0.25, 0.8, 10, { x: -o.w * 0.3, y: H + 0.6, z: -o.d * 0.25, color: 0x8a8a8a }));
    }
  }
  // interior floor
  if (o.open) {
    const fm = o.floor === 'tile' ? mat('tile') : o.floor === 'concrete' ? mat('concrete') : mat('wood');
    b.add(fm, geo.box(o.w - T, 0.06, o.d - T, { y: 0.03, uv: o.floor === 'tile' ? 2 : 3 }));
    // ceiling
    if (o.roof !== 'none') b.add(mat('vc'), geo.box(o.w - T, 0.05, o.d - T, { y: H - 0.03, color: o.ceiling ?? 0x3a2418 }));
  }
  // porch: roof on posts along front
  if (o.porch) {
    const pd = o.porch.depth || 2.5;
    const pc = o.porch.color ?? 0x5a3a22;
    b.add(mat('wood'), geo.box(o.w + 0.6, 0.15, pd, { y: 0.08, z: o.d / 2 + pd / 2, uv: 2 }));
    b.add(mat('wood', { tint: pc }), geo.box(o.w + 0.8, 0.12, pd + 0.4, { y: H - 0.6, z: o.d / 2 + pd / 2, rx: 0.12, uv: 2 }));
    const n = Math.max(2, Math.round(o.w / 3.5));
    for (let i = 0; i <= n; i++) b.add(mat('wood'), geo.box(0.18, H - 0.6, 0.18, { x: -o.w / 2 + (i / n) * o.w, y: (H - 0.6) / 2, z: o.d / 2 + pd - 0.1 }));
    o.porchPosts = n;
  }
  // awning
  if (o.awning) {
    const aw = o.awning;
    const stripes = Math.round((aw.w || o.w) / 0.6);
    for (let i = 0; i < stripes; i++) b.add(mat('fabric'), geo.box(0.6, 0.05, aw.d || 1.6, { x: -(aw.w || o.w) / 2 + 0.3 + i * 0.6 + (aw.o || 0), y: aw.y || 3.0, z: o.d / 2 + (aw.d || 1.6) / 2, rx: 0.35, color: i % 2 ? 0xf6f0e0 : aw.color ?? 0xd02020 }));
  }

  // place
  const m = mtx(o.x, o.y || 0, o.z, o.ry || 0);
  b.toStatic(m);
  const c = Math.cos(o.ry || 0), s = Math.sin(o.ry || 0);
  const W2 = (lx, lz) => [o.x + lx * c + lz * s, o.z - lx * s + lz * c];
  for (const cl of cols) {
    const sd = sides[cl.side];
    const mid = (cl.a + cl.e) / 2, half = (cl.e - cl.a) / 2;
    if (cl.y1 - cl.y0 < 0.3 && cl.y0 > 0) continue;
    const [lx, lz] = sd.axis === 'x' ? [mid, sd.cz] : [sd.cx, mid];
    const [wx, wz] = W2(lx, lz);
    const hw = sd.axis === 'x' ? half : T / 2 + 0.05, hd = sd.axis === 'x' ? T / 2 + 0.05 : half;
    Col.box(wx, wz, hw, hd, -(o.ry || 0), cl.y0, cl.y1);
  }
  if (!o.open) {
    // solid block collider (non-enterable)
    const [wx, wz] = W2(0, 0);
    Col.box(wx, wz, o.w / 2, o.d / 2, -(o.ry || 0), 0, H + 3);
  }
  if (o.porch) {
    const pd = o.porch.depth || 2.5;
    for (let i = 0; i <= o.porchPosts; i++) {
      const [wx, wz] = W2(-o.w / 2 + (i / o.porchPosts) * o.w, o.d / 2 + pd - 0.1);
      Col.circle(wx, wz, 0.15, 0, H);
    }
  }
  return { W2, H, o };
}

// Swinging saloon doors (animated, pushed by whoever passes)
export function saloonDoors(x, z, ry, width = 1.8) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = ry;
  G.scene.add(grp);
  const wing = (sx) => {
    const piv = new THREE.Group();
    piv.position.set((sx * width) / 2, 0, 0);
    const g = new THREE.Group();
    const w = width / 2 - 0.04;
    const b = new Builder();
    b.add(mat('wood'), geo.box(w, 1.1, 0.05, { x: (-sx * w) / 2, y: 1.25 }));
    for (let i = 0; i < 4; i++) b.add(mat('vc'), geo.box(0.06, 0.8, 0.06, { x: -sx * (0.12 + i * 0.2), y: 1.25, color: 0x3a2010 }));
    const gg = b.toGroup();
    g.add(gg);
    piv.add(g);
    grp.add(piv);
    return piv;
  };
  const L = wing(1), R = wing(-1);
  const d = { x, z, ry, L, R, ang: 0, vel: 0 };
  Anims.push({
    update(dt) {
      d.vel += -d.ang * 40 * dt - d.vel * 3 * dt;
      d.ang += d.vel * dt;
      L.rotation.y = d.ang;
      R.rotation.y = -d.ang;
    },
  });
  d.push = (dir) => {
    if (Math.abs(d.ang) < 0.5) d.vel += dir * 6;
  };
  return d;
}
