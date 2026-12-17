// Navigation grid (1m cells) built from static colliders, A* with binary heap + line-of-sight smoothing.
import { Col } from './collide.js';
import { inWater } from './ground.js';

const N = 520, HALF = 260, CELL = 1;
const grid = new Uint8Array(N * N); // 0 free, 1 blocked, 2 water
export const Nav = {
  ready: false,
  build() {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i - HALF + 0.5, z = j - HALF + 0.5;
        if (Math.hypot(x, z) > 250) {
          grid[j * N + i] = 1;
          continue;
        }
        grid[j * N + i] = inWater(x, z) ? 2 : 0;
      }
    for (const c of Col.list) {
      if (c.y0 > 1.2 || c.y1 < 0.3) continue;
      const pad = 0.35;
      let r;
      if (c.t === 'c') r = c.r + pad;
      else r = Math.hypot(c.hw, c.hd) + pad;
      const i0 = Math.floor(c.cx - r + HALF), i1 = Math.ceil(c.cx + r + HALF);
      const j0 = Math.floor(c.cz - r + HALF), j1 = Math.ceil(c.cz + r + HALF);
      for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) {
          const x = i - HALF + 0.5, z = j - HALF + 0.5;
          let inside;
          if (c.t === 'c') inside = Math.hypot(x - c.cx, z - c.cz) < c.r + pad;
          else {
            const dx = x - c.cx, dz = z - c.cz;
            const lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
            inside = Math.abs(lx) < c.hw + pad && Math.abs(lz) < c.hd + pad;
          }
          if (inside) grid[j * N + i] = 1;
        }
    }
    this.ready = true;
  },
  blocked(x, z, allowWater = false) {
    const i = Math.floor(x + HALF), j = Math.floor(z + HALF);
    if (i < 0 || j < 0 || i >= N || j >= N) return true;
    const g = grid[j * N + i];
    return g === 1 || (g === 2 && !allowWater);
  },
  // nearest free cell around a point
  free(x, z, maxR = 6) {
    if (!this.blocked(x, z)) return { x, z };
    for (let r = 1; r <= maxR; r++)
      for (let a = 0; a < 16; a++) {
        const xx = x + Math.cos((a / 16) * Math.PI * 2) * r, zz = z + Math.sin((a / 16) * Math.PI * 2) * r;
        if (!this.blocked(xx, zz)) return { x: xx, z: zz };
      }
    return null;
  },
  los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / 0.5);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (this.blocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  },
  path(ax, az, bx, bz, maxExpand = 12000) {
    if (this.los(ax, az, bx, bz)) return [{ x: bx, z: bz }];
    const s = this.free(ax, az, 3), e = this.free(bx, bz, 4);
    if (!s || !e) return null;
    const si = Math.floor(s.x + HALF) + Math.floor(s.z + HALF) * N;
    const ei = Math.floor(e.x + HALF) + Math.floor(e.z + HALF) * N;
    const g = new Map(), from = new Map();
    const heap = [];
    const ex = ei % N, ez = (ei / N) | 0;
    const h = (i) => {
      const x = i % N, z = (i / N) | 0;
      const dx = Math.abs(x - ex), dz = Math.abs(z - ez);
      return dx + dz - 0.59 * Math.min(dx, dz);
    };
    const push = (i, f) => {
      heap.push([f, i]);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    g.set(si, 0);
    push(si, h(si));
    let found = false, n = 0;
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]];
    while (heap.length && n++ < maxExpand) {
      const [, cur] = pop();
      if (cur === ei) {
        found = true;
        break;
      }
      const cx = cur % N, cz = (cur / N) | 0;
      const gc = g.get(cur);
      for (const [dx, dz, c] of DIRS) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (grid[ni] !== 0) continue;
        if (dx && dz && (grid[cz * N + nx] !== 0 || grid[nz * N + cx] !== 0)) continue;
        const ng = gc + c;
        if (ng < (g.get(ni) ?? 1e9)) {
          g.set(ni, ng);
          from.set(ni, cur);
          push(ni, ng + h(ni));
        }
      }
    }
    if (!found) return null;
    const pts = [];
    let c = ei;
    while (c !== undefined && c !== si) {
      pts.push({ x: (c % N) - HALF + 0.5, z: ((c / N) | 0) - HALF + 0.5 });
      c = from.get(c);
    }
    pts.reverse();
    pts.push({ x: bx, z: bz });
    // string pulling
    const out = [];
    let ax0 = ax, az0 = az, k = 0;
    while (k < pts.length) {
      let far = k;
      for (let m = pts.length - 1; m > k; m--)
        if (this.los(ax0, az0, pts[m].x, pts[m].z)) {
          far = m;
          break;
        }
      out.push(pts[far]);
      ax0 = pts[far].x;
      az0 = pts[far].z;
      k = far + 1;
    }
    return out;
  },
  randomFreeNear(x, z, r, rnd = Math.random) {
    for (let k = 0; k < 20; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
      const xx = x + Math.cos(a) * d, zz = z + Math.sin(a) * d;
      if (!this.blocked(xx, zz)) return { x: xx, z: zz };
    }
    return null;
  },
};
