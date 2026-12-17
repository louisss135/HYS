// Instanced grass tufts & wildflowers across the open land (2 draw calls total), wind-animated in the vertex shader.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { RoadPaths, Zones } from './map.js';
import { inWater } from './ground.js';
import { Col } from './collide.js';
import { makeRng, TAU, fbm } from '../core/util.js';
import { Settings } from '../core/settings.js';

function tuftTexture(flower) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const x = c.getContext('2d');
  const r = makeRng(flower ? 5 : 3);
  for (let i = 0; i < (flower ? 14 : 34); i++) {
    const bx = 64 + (r() - 0.5) * 90, h = 50 + r() * 70, lean = (r() - 0.5) * 40;
    const g = 170 + r() * 85;
    x.strokeStyle = flower ? `rgb(${g * 0.55 | 0},${g | 0},${g * 0.3 | 0})` : `rgb(${g * 0.92 | 0},${g | 0},${g * 0.7 | 0})`;
    x.lineWidth = 2 + r() * 3;
    x.beginPath();
    x.moveTo(bx, 128);
    x.quadraticCurveTo(bx + lean * 0.3, 128 - h * 0.6, bx + lean, 128 - h);
    x.stroke();
    if (flower && i % 2 === 0) {
      x.fillStyle = r.pick(['#ffe040', '#ff5a8a', '#ffffff', '#b070ff', '#ff8a20']);
      x.beginPath();
      x.arc(bx + lean, 128 - h, 5 + r() * 4, 0, TAU);
      x.fill();
    }
  }
  // bleed blade colour into transparent pixels so mipmaps don't fringe to black
  const img = x.getImageData(0, 0, 128, 128).data;
  const data = new Uint8Array(img.length);
  for (let i = 0; i < img.length; i += 4) {
    const a = img[i + 3];
    if (a < 8) {
      data[i] = flower ? 110 : 200;
      data[i + 1] = flower ? 170 : 215;
      data[i + 2] = flower ? 70 : 150;
      data[i + 3] = 0;
    } else {
      data[i] = img[i];
      data[i + 1] = img[i + 1];
      data[i + 2] = img[i + 2];
      data[i + 3] = a;
    }
  }
  const t = new THREE.DataTexture(data, 128, 128);
  t.flipY = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function tuftGeometry() {
  // two crossed quads
  const g1 = new THREE.PlaneGeometry(1, 1);
  g1.translate(0, 0.5, 0);
  const g2 = g1.clone();
  g2.rotateY(Math.PI / 2);
  const pos = [...g1.attributes.position.array, ...g2.attributes.position.array];
  const uv = [...g1.attributes.uv.array, ...g2.attributes.uv.array];
  const idx = [...g1.index.array, ...Array.from(g2.index.array).map((i) => i + 4)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}
const uniforms = { uTime: { value: 0 } };
function windMat(map) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    // light the blades like the ground beneath them (no dark back faces)
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.21) * 0.12 + sin(uTime * 3.1 + wp.x) * 0.04;
      transformed.x += sway * position.y;
      transformed.z += sway * 0.6 * position.y;`
    );
  };
  return m;
}
function nearRoad(x, z) {
  for (const r of RoadPaths) {
    const pts = r.pts, hw = r.w / 2 + 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      if (Math.min(ax, bx) - hw > x || Math.max(ax, bx) + hw < x || Math.min(az, bz) - hw > z || Math.max(az, bz) + hw < z) continue;
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < hw) return true;
    }
  }
  return false;
}
export const Foliage = {
  build() {
    const r = makeRng(77);
    // keep-out areas: built-up district cores
    const keep = [[0, -8, 50], [145, -38, 42], [-150, 80, 46], [-136, -22, 44], [0, -122, 16]];
    const place = (count, flower) => {
      const geom = tuftGeometry();
      const mesh = new THREE.InstancedMesh(geom, windMat(tuftTexture(flower)), count);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const col = new THREE.Color();
      let n = 0, tries = 0;
      while (n < count && tries < count * 6) {
        tries++;
        const a = r() * TAU, d = Math.sqrt(r()) * 250;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) continue;
        // clump in meadows using noise
        if (fbm(x * 0.03 + 3, z * 0.03, 2) < (flower ? 0.55 : 0.38)) continue;
        if (inWater(x, z) || nearRoad(x, z)) continue;
        if (Col.heightAt(x, z, 0.3, 0) > 0.05) continue;
        const sc = (flower ? 0.5 : 0.6) + r() * 0.6;
        p.set(x, 0, z);
        q.setFromAxisAngle(up, r() * TAU);
        s.set(sc * (1.1 + r() * 0.5), sc, sc * (1.1 + r() * 0.5));
        m4.compose(p, q, s);
        mesh.setMatrixAt(n, m4);
        col.setHSL(0.21 + r() * 0.06, 0.42, 0.36 + r() * 0.14);
        mesh.setColorAt(n, flower ? col.setRGB(1, 1, 1) : col);
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      G.scene.add(mesh);
      return mesh;
    };
    const low = Settings.quality === 'low';
    this.grass = place(low ? 6000 : 18000, false);
    this.flowers = place(low ? 1000 : 3000, true);
  },
  update(t) {
    uniforms.uTime.value = t;
  },
};
