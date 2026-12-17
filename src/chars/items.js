// Hand-held item models shared by NPCs and the first-person view.
import * as THREE from 'three';
import { geo, merge } from '../render/geo.js';
import { mat } from '../render/textures.js';

const cache = {};
// Item meshes are built around a grip point at origin, item "up" along +Y.
const builders = {
  beer() {
    // brown glass bottle with label
    const g = [
      geo.lathe([[0, 0], [0.033, 0], [0.034, 0.01], [0.034, 0.13], [0.03, 0.155], [0.013, 0.19], [0.012, 0.235], [0.014, 0.24], [0, 0.24]], 14, { color: 0x5a2a08 }),
      geo.cyl(0.0345, 0.0345, 0.07, 14, { y: 0.07, color: 0xf2c230 }),
      geo.cyl(0.0346, 0.0346, 0.018, 14, { y: 0.1, color: 0xc0201a }),
      geo.cyl(0.0145, 0.0145, 0.012, 10, { y: 0.24, color: 0xd8d8d8 }),
    ];
    return { g: merge(g), m: mat('vcShiny'), y: -0.07 };
  },
  can() {
    const g = [
      geo.cyl(0.033, 0.033, 0.12, 14, { y: 0.06, color: 0xc81e1e }),
      geo.cyl(0.0335, 0.0335, 0.03, 14, { y: 0.07, color: 0xf6f0e0 }),
      geo.cyl(0.028, 0.033, 0.01, 14, { y: 0.125, color: 0xbbbbbb }),
    ];
    return { g: merge(g), m: mat('vcShiny'), y: -0.05 };
  },
  mug() {
    const g = [
      geo.cyl(0.05, 0.045, 0.15, 14, { y: 0.075, color: 0xd9a227 }),
      geo.cyl(0.051, 0.051, 0.03, 14, { y: 0.16, color: 0xfff6e0 }),
      geo.torus(0.035, 0.01, 6, 10, Math.PI, { x: 0.05, y: 0.08, rz: -Math.PI / 2, color: 0xe8e0c8 }),
    ];
    return { g: merge(g), m: mat('vcShiny'), y: -0.06 };
  },
  cigar() {
    const g = [
      geo.cyl(0.009, 0.01, 0.14, 8, { color: 0x6b3d1e, rz: Math.PI / 2, x: 0.05 }),
      geo.cyl(0.0102, 0.0102, 0.015, 8, { color: 0xc8202a, rz: Math.PI / 2, x: 0.02 }),
      geo.cyl(0.0095, 0.0095, 0.01, 8, { color: 0x999999, rz: Math.PI / 2, x: 0.125 }),
    ];
    return { g: merge(g), m: mat('vc'), y: 0, tip: new THREE.Vector3(0.13, 0, 0) };
  },
  cig() {
    const g = [
      geo.cyl(0.0045, 0.0045, 0.07, 6, { color: 0xf4f0ea, rz: Math.PI / 2, x: 0.035 }),
      geo.cyl(0.0047, 0.0047, 0.022, 6, { color: 0xd08a40, rz: Math.PI / 2, x: 0.005 }),
      geo.cyl(0.0046, 0.0046, 0.006, 6, { color: 0x555555, rz: Math.PI / 2, x: 0.072 }),
    ];
    return { g: merge(g), m: mat('vc'), y: 0, tip: new THREE.Vector3(0.075, 0, 0) };
  },
  burger() {
    const g = [
      geo.sphere(0.065, 14, 8, { sy: 0.55, y: 0.06, color: 0xd88a2e }),
      geo.cyl(0.067, 0.067, 0.008, 14, { y: 0.045, color: 0x5ca832 }),
      geo.cyl(0.066, 0.066, 0.006, 14, { y: 0.038, color: 0xf2c32c }),
      geo.cyl(0.064, 0.064, 0.025, 14, { y: 0.022, color: 0x5a2e18 }),
      geo.cyl(0.067, 0.067, 0.006, 14, { y: 0.008, color: 0xd02a1a }),
      geo.cyl(0.062, 0.062, 0.018, 14, { y: -0.006, color: 0xd88a2e }),
    ];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  hotdog() {
    const g = [
      geo.cyl(0.025, 0.025, 0.17, 10, { rz: Math.PI / 2, sz: 1.4, color: 0xe0a050 }),
      geo.cyl(0.016, 0.016, 0.2, 10, { rz: Math.PI / 2, y: 0.018, color: 0xa8381c }),
      geo.box(0.16, 0.006, 0.01, { y: 0.034, color: 0xf2d020 }),
    ];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  wrench() {
    const g = [
      geo.box(0.025, 0.22, 0.008, { y: 0.06, color: 0xb8bcc2 }),
      geo.torus(0.022, 0.008, 6, 10, Math.PI * 1.5, { y: 0.18, color: 0xb8bcc2 }),
    ];
    return { g: merge(g), m: mat('chrome', { noVC: false }), y: -0.04 };
  },
  mic() {
    const g = [
      geo.cyl(0.013, 0.01, 0.16, 10, { y: 0.03, color: 0x222222 }),
      geo.sphere(0.026, 10, 8, { y: 0.13, color: 0x999999 }),
    ];
    return { g: merge(g), m: mat('vcShiny'), y: -0.02 };
  },
  guitar() {
    // flying-V style electric guitar, held across body
    const body = geo.extrude([[0, 0], [0.28, -0.14], [0.3, -0.06], [0.1, 0.02], [0.3, 0.1], [0.28, 0.18], [0, 0.05]], 0.04, { color: 0xb3121a });
    const g = [
      body,
      geo.box(0.55, 0.045, 0.025, { x: -0.25, y: 0.03, color: 0x3a2210 }),
      geo.box(0.12, 0.07, 0.03, { x: -0.56, y: 0.03, color: 0x111111 }),
      geo.box(0.06, 0.1, 0.045, { x: 0.12, y: 0.03, color: 0x111111 }),
    ];
    return { g: merge(g), m: mat('vcShiny'), y: 0 };
  },
  rod() {
    const g = [
      geo.cyl(0.006, 0.015, 1.9, 6, { y: 0.8, color: 0x1a1a1a }),
      geo.cyl(0.02, 0.02, 0.05, 10, { y: 0.05, rz: Math.PI / 2, z: 0.03, color: 0xb0b0b0 }),
      geo.cyl(0.018, 0.018, 0.25, 8, { y: -0.05, color: 0x6a3a1a }),
    ];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  dart() {
    const g = [geo.cyl(0.004, 0.004, 0.12, 6, { rx: Math.PI / 2, color: 0xcc2222 }), geo.cone(0.003, 0.03, 6, { rx: Math.PI / 2, z: 0.075, color: 0xdddddd }), geo.box(0.03, 0.001, 0.03, { z: -0.06, color: 0x22aa44 })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  cue() {
    const g = [geo.cyl(0.006, 0.014, 1.45, 8, { y: 0.4, color: 0xc89a5a })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  spatula() {
    const g = [geo.cyl(0.008, 0.008, 0.3, 6, { y: 0.1, color: 0x222222 }), geo.box(0.08, 0.1, 0.004, { y: 0.29, color: 0xcccccc })];
    return { g: merge(g), m: mat('vc'), y: -0.05 };
  },
  meat() {
    const g = [geo.sphere(0.07, 10, 8, { sx: 1.4, sy: 0.6, color: 0x7a2e14 }), geo.cyl(0.012, 0.012, 0.12, 6, { rz: Math.PI / 2, x: 0.11, color: 0xf0e6d0 })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  firework() {
    const g = [geo.cyl(0.03, 0.03, 0.25, 10, { y: 0.1, color: 0xd02020 }), geo.cone(0.035, 0.08, 10, { y: 0.26, color: 0xf2c030 }), geo.cyl(0.004, 0.004, 0.4, 4, { y: -0.15, color: 0x8a6a3a })];
    return { g: merge(g), m: mat('vc'), y: -0.05 };
  },
  bat() {
    const g = [geo.cyl(0.035, 0.014, 0.85, 10, { y: 0.35, color: 0xc89a5a })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  sign() {
    const g = [geo.cyl(0.012, 0.012, 0.9, 6, { y: 0.3, color: 0x8a6a3a }), geo.box(0.5, 0.32, 0.015, { y: 0.8, color: 0xf6efe0 })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
  phone() {
    return { g: merge([geo.box(0.07, 0.14, 0.01, { color: 0x111111 })]), m: mat('vcShiny'), y: 0 };
  },
  flag() {
    const g = [geo.cyl(0.01, 0.01, 1.2, 6, { y: 0.5, color: 0x999999 }), geo.box(0.6, 0.38, 0.01, { x: 0.3, y: 0.92, color: 0xd02020 })];
    return { g: merge(g), m: mat('vc'), y: 0 };
  },
};

export const ITEM_INFO = {
  beer: { name: 'Beer', icon: '🍺', use: 'drink', price: 4 },
  can: { name: 'HELL YEAH Lager', icon: '🥫', use: 'drink', price: 3 },
  mug: { name: 'Mug of Ale', icon: '🍻', use: 'drink', price: 6 },
  cigar: { name: 'Cigar', icon: '🚬', use: 'smoke', price: 8 },
  cig: { name: 'Cigarette', icon: '🚬', use: 'smoke', price: 2 },
  burger: { name: 'Triple Burger', icon: '🍔', use: 'eat', price: 9 },
  hotdog: { name: 'Chili Dog', icon: '🌭', use: 'eat', price: 5 },
  meat: { name: 'BBQ Rib', icon: '🍖', use: 'eat', price: 7 },
  firework: { name: 'Firework Rocket', icon: '🎆', use: 'launch', price: 12 },
  wrench: { name: 'Wrench', icon: '🔧', use: 'swing', price: 0 },
  bat: { name: 'Baseball Bat', icon: '🏏', use: 'swing', price: 0 },
};

export function itemMesh(name) {
  if (!builders[name]) return null;
  if (!cache[name]) cache[name] = builders[name]();
  const c = cache[name];
  const m = new THREE.Mesh(c.g, c.m);
  m.castShadow = true;
  m.userData.tip = c.tip;
  const grp = new THREE.Group();
  m.position.y = c.y;
  grp.add(m);
  grp.userData.item = name;
  grp.userData.tip = c.tip;
  grp.userData.mesh = m;
  return grp;
}
