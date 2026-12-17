// Static collision (boxes, oriented boxes, circles) + walkable floors/ramps, in a uniform grid.
import { clamp } from '../core/util.js';

const CELL = 8;
const grid = new Map();
const floors = [];
const key = (x, z) => x * 73856093 ^ z * 19349663;

export const Col = {
  list: [],
  floors,
  // Axis-aligned or rotated box collider. cx,cz centre; hw,hd half sizes; rot yaw; y0..y1 vertical extent
  box(cx, cz, hw, hd, rot = 0, y0 = 0, y1 = 3, tag = null) {
    const c = { t: 'b', cx, cz, hw, hd, rot, cos: Math.cos(rot), sin: Math.sin(rot), y0, y1, tag, on: true };
    const r = Math.hypot(hw, hd);
    this._insert(c, cx - r, cz - r, cx + r, cz + r);
    return c;
  },
  circle(cx, cz, r, y0 = 0, y1 = 3, tag = null) {
    const c = { t: 'c', cx, cz, r, y0, y1, tag, on: true };
    this._insert(c, cx - r, cz - r, cx + r, cz + r);
    return c;
  },
  // segment wall from (ax,az) to (bx,bz) with thickness
  wall(ax, az, bx, bz, th = 0.3, y0 = 0, y1 = 3, tag = null) {
    const cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, bz - az);
    const rot = Math.atan2(bz - az, bx - ax);
    return this.box(cx, cz, len / 2, th / 2, rot, y0, y1, tag);
  },
  _insert(c, x0, z0, x1, z1) {
    this.list.push(c);
    c.cells = [];
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const k = key(gx, gz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(c);
        c.cells.push(k);
      }
  },
  remove(c) {
    for (const k of c.cells || []) {
      const a = grid.get(k);
      if (a) {
        const i = a.indexOf(c);
        if (i >= 0) a.splice(i, 1);
      }
    }
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
  },
  near(x, z, r, out = []) {
    out.length = 0;
    const seen = new Set();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        const a = grid.get(key(gx, gz));
        if (!a) continue;
        for (const c of a)
          if (!seen.has(c)) {
            seen.add(c);
            out.push(c);
          }
      }
    return out;
  },
  // Push a circle (x,z,r) at feet height y out of colliders. Returns {x,z,hit}
  resolve(x, z, r, y = 0, height = 1.8, ignoreTag = null) {
    let hit = null;
    const arr = this.near(x, z, r + 1, _tmp);
    for (let iter = 0; iter < 2; iter++)
      for (const c of arr) {
        if (!c.on || (ignoreTag && c.tag === ignoreTag)) continue;
        if (y + height < c.y0 || y >= c.y1 - 0.05) continue;
        if (c.t === 'c') {
          const dx = x - c.cx, dz = z - c.cz;
          const d = Math.hypot(dx, dz), m = c.r + r;
          if (d < m && d > 1e-6) {
            x = c.cx + (dx / d) * m;
            z = c.cz + (dz / d) * m;
            hit = c;
          }
        } else {
          // to local
          const dx = x - c.cx, dz = z - c.cz;
          const lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
          const px = clamp(lx, -c.hw, c.hw), pz = clamp(lz, -c.hd, c.hd);
          let ex = lx - px, ez = lz - pz;
          const d = Math.hypot(ex, ez);
          if (d < r) {
            let nx, nz, pen;
            if (d > 1e-6) {
              nx = ex / d; nz = ez / d; pen = r - d;
            } else {
              // inside: push out along smallest axis
              const ox = c.hw - Math.abs(lx), oz = c.hd - Math.abs(lz);
              if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; pen = ox + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = oz + r; }
            }
            const nlx = lx + nx * pen, nlz = lz + nz * pen;
            x = c.cx + nlx * c.cos - nlz * c.sin;
            z = c.cz + nlx * c.sin + nlz * c.cos;
            hit = c;
          }
        }
      }
    return { x, z, hit };
  },
  // Floors: raised walkable surfaces. type 'box' (flat top) or 'ramp' (rises along local +x)
  floor(cx, cz, hw, hd, rot, h, type = 'box', h0 = 0) {
    const f = { cx, cz, hw, hd, rot, cos: Math.cos(rot), sin: Math.sin(rot), h, h0, type };
    floors.push(f);
    return f;
  },
  heightAt(x, z, maxStep = 1e9, fromY = 0) {
    let best = 0;
    for (const f of floors) {
      const dx = x - f.cx, dz = z - f.cz;
      const lx = dx * f.cos + dz * f.sin, lz = -dx * f.sin + dz * f.cos;
      if (Math.abs(lx) > f.hw || Math.abs(lz) > f.hd) continue;
      let h = f.h;
      if (f.type === 'ramp') h = f.h0 + (f.h - f.h0) * ((lx + f.hw) / (2 * f.hw));
      if (h > best && h <= fromY + maxStep) best = h;
    }
    return best;
  },
};
const _tmp = [];
