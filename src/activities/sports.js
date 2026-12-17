// Extra player activities: fishing at Beer Lake, checkpoint races (street race vs a rival, jet ski time trial,
// arena monster-truck time trial), and the boxing ring challenge.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { Input } from '../core/input.js';
import { Progress, saveProgress } from '../core/settings.js';
import { Player } from '../player/player.js';
import { Hands } from '../player/hands.js';
import { Interact, pay, reward } from '../player/interact.js';
import { Interactables } from '../world/props.js';
import { Places } from '../world/map.js';
import { NPC } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { spawnVehicle, Vehicles } from '../vehicles/vehicle.js';
import { Driver, ROUTES } from '../vehicles/traffic.js';
import { UI } from '../ui/ui.js';
import { Audio } from '../audio/audio.js';
import { FX } from '../fx/particles.js';
import { Activities } from './activities.js';
import { inWater } from '../world/ground.js';
import { clamp, rng, TAU } from '../core/util.js';
import { geo, Builder, mtx } from '../render/geo.js';
import { mat } from '../render/textures.js';
import { Col } from '../world/collide.js';
import { registerLight } from '../render/renderer.js';
import { neonSign } from '../world/buildings.js';
import { Bus } from '../core/bus.js';
import { recruit, release, spectators } from '../director/director.js';
import { Nav } from '../world/nav.js';

const glow = (color, op = 0.55) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, fog: false });
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

// ================================================================== FISHING
const FISH = [
  { name: 'Largemouth Bass', w: [1, 4], val: 12, p: 30 },
  { name: 'Channel Catfish', w: [2, 9], val: 18, p: 22 },
  { name: 'Rainbow Trout', w: [0.5, 3], val: 10, p: 22 },
  { name: 'Old Boot', w: [0.8, 1.2], val: 1, p: 9, junk: true },
  { name: 'Unopened Beer Can', w: [0.4, 0.4], val: 0, p: 8, beer: true },
  { name: 'Mutant Pike', w: [6, 14], val: 45, p: 6 },
  { name: 'LEGENDARY Beer Lake Monster Carp', w: [25, 60], val: 250, p: 1.5, legend: true },
];
function rollFish() {
  let s = 0;
  for (const f of FISH) s += f.p;
  let r = rng() * s;
  for (const f of FISH) if ((r -= f.p) < 0) return f;
  return FISH[0];
}
let bobber = null, line = null;
function fishingGear() {
  if (bobber) return;
  const b = new THREE.Group();
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff2a1a, roughness: 0.4 }));
  const bot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8, 0, TAU, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  b.add(top, bot);
  bobber = b;
  line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.6 }));
  line.frustumCulled = false;
}
const _f = new THREE.Vector3(), _r = new THREE.Vector3();
function rodTip() {
  const cam = G.camera;
  _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
  _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
  return cam.position.clone().addScaledVector(_f, 1.1).addScaledVector(_r, 0.35).add(new THREE.Vector3(0, 0.45, 0));
}
function goFishing(dock) {
  fishingGear();
  Hands.override = 'rod';
  let stage = 'aim', power = 0, wait = 0, bite = 0, fish = null, dist = 0, tension = 0, land = null, biteWin = 0, endT = 0, msg = '';
  const yaw0 = dock.dir;
  const begin = Activities.begin;
  begin({
    init() {
      UI.feed('🎣 Fishing! Hold <b>F</b> to cast, press <b>F</b> when the bobber dives, then hold <b>F</b> to reel (watch the tension!). <b>Q</b> to stop.');
    },
    update(dt, t) {
      const cam = G.camera.position;
      if (stage === 'aim') {
        UI.minigame(`<div class="display" style="font-size:28px">FISHING</div>Hold <span class="kbd">F</span> to cast ${meter(power)}`);
        if (Input.down('KeyF')) power = Math.min(1, power + dt * 0.9);
        else if (power > 0.05) {
          stage = 'cast';
          const d = 5 + power * 16;
          _f.set(-Math.sin(Player.yaw), 0, -Math.cos(Player.yaw));
          land = { x: cam.x + _f.x * d, z: cam.z + _f.z * d };
          if (!inWater(land.x, land.z)) {
            land = null;
          }
          this.ct = 0;
          Audio.sfx('swoosh', cam, 0.8, 3);
          Hands.play('throw');
        }
      } else if (stage === 'cast') {
        this.ct += dt;
        const k = Math.min(1, this.ct / 0.8);
        if (!land) {
          msg = 'Cast landed on dry land. Aim at the water!';
          stage = 'aim';
          power = 0;
          UI.feed(msg);
          return;
        }
        const tip = rodTip();
        bobber.position.set(tip.x + (land.x - tip.x) * k, tip.y + (0.08 - tip.y) * k + Math.sin(k * Math.PI) * 3, tip.z + (land.z - tip.z) * k);
        if (!bobber.parent) G.scene.add(bobber, line);
        if (k >= 1) {
          stage = 'wait';
          wait = 3 + rng() * 9 - (G.night > 0.5 ? 2 : 0);
          FX.splash(land.x, 0.1, land.z, 0.3);
          Audio.sfx('splash', bobber.position, 0.4, 4);
        }
      } else if (stage === 'wait') {
        UI.minigame(`<div style="opacity:.85">Waiting for a bite...</div>`);
        bobber.position.y = 0.08 + Math.sin(t * 2) * 0.02;
        wait -= dt;
        if (wait < 1.2 && wait > 0 && rng() < dt * 2) bobber.position.y -= 0.04; // nibbles
        if (Input.hit('KeyF')) {
          UI.feed('Too early, you spooked it.');
          stage = 'wait';
          wait = 3 + rng() * 6;
        }
        if (wait <= 0) {
          stage = 'bite';
          biteWin = 0.9;
          fish = rollFish();
          Audio.sfx('splash', bobber.position, 0.7, 4);
          Audio.ui('pick');
        }
      } else if (stage === 'bite') {
        bobber.position.y = -0.12;
        UI.minigame(`<div class="display" style="font-size:44px;color:#ffc533">! BITE !</div>Press <span class="kbd">F</span>!`);
        biteWin -= dt;
        if (Input.hit('KeyF')) {
          stage = 'reel';
          dist = 1;
          tension = 0.3;
          this.str = clamp(((fish.w[0] + fish.w[1]) / 2) / 12, 0.15, 1.6);
        } else if (biteWin <= 0) {
          UI.feed('It got away. Fish are smarter than they look.');
          stage = 'wait';
          wait = 3 + rng() * 7;
        }
      } else if (stage === 'reel') {
        const pull = (0.5 + Math.sin(t * 3.1) * 0.35 + Math.sin(t * 7.3) * 0.2) * this.str;
        if (Input.down('KeyF')) {
          tension += (0.55 + pull * 0.45) * dt;
          dist -= (0.13 / (0.6 + this.str * 0.4)) * dt;
        } else tension -= 0.6 * dt;
        tension += pull * 0.12 * dt;
        dist += pull * 0.025 * dt;
        tension = Math.max(0, tension);
        const tip = rodTip();
        bobber.position.set(tip.x + (land.x - tip.x) * dist, -0.05 + Math.sin(t * 9) * 0.04, tip.z + (land.z - tip.z) * dist);
        if (rng() < dt * 6) FX.splash(bobber.position.x, 0.1, bobber.position.z, 0.15);
        Player.shake = 0.05 + tension * 0.1;
        UI.minigame(`<div class="display" style="font-size:24px">REEL IT IN</div>Tension ${meter(tension, [0.8, 1])}Distance ${meter(1 - dist)}`);
        if (tension > 1) {
          stage = 'done';
          endT = t + 2.5;
          msg = '<div class="display" style="font-size:30px">SNAP!</div>The line broke. Something big is laughing at you.';
          Audio.sfx('smash', cam, 0.4, 2);
        } else if (dist <= 0.04) {
          stage = 'done';
          endT = t + 3.5;
          const w = fish.w[0] + rng() * (fish.w[1] - fish.w[0]);
          const val = Math.round(fish.val * (0.6 + (w / fish.w[1]) * 0.6));
          Progress.ext = Progress.ext || {};
          Progress.ext.fish = (Progress.ext.fish || 0) + (fish.junk || fish.beer ? 0 : 1);
          Progress.ext.bestFish = Math.max(Progress.ext.bestFish || 0, fish.junk || fish.beer ? 0 : w);
          if (fish.legend) Progress.ext.legendFish = 1;
          msg = `<div class="display" style="font-size:32px;color:#ffc533">${fish.legend ? '🐉 ' : '🐟 '}${fish.name}</div>${fish.junk || fish.beer ? '' : w.toFixed(1) + ' lbs · '}${val ? '+$' + val : fish.beer ? 'Still cold. Somehow.' : 'Worthless. Classic.'}`;
          if (fish.beer) Interact.addItem('can');
          if (val) reward(val, fish.legend ? 50 : 2, fish.legend ? 'CAUGHT THE LEGEND OF BEER LAKE' : `Caught a ${fish.name}`);
          Audio.sfx(fish.legend ? 'cheer' : 'ding', cam, 1, 3);
          Hands.play('cheer');
          saveProgress();
        }
      } else if (stage === 'done') {
        UI.minigame(msg);
        if (t > endT) {
          stage = 'aim';
          power = 0;
          if (bobber.parent) G.scene.remove(bobber, line);
        }
      }
      // line
      if (bobber.parent) {
        const tip = rodTip();
        const pa = line.geometry.attributes.position;
        pa.setXYZ(0, tip.x, tip.y, tip.z);
        pa.setXYZ(1, bobber.position.x, bobber.position.y + 0.07, bobber.position.z);
        pa.needsUpdate = true;
      }
      return false;
    },
    end() {
      Hands.override = null;
      if (bobber && bobber.parent) G.scene.remove(bobber, line);
    },
  });
}
function meter(val, zone) {
  return `<div class="meter">${zone ? `<em style="left:${zone[0] * 100}%;width:${(zone[1] - zone[0]) * 100}%"></em>` : ''}<i style="width:${clamp(val, 0, 1) * 100}%"></i></div>`;
}

// ================================================================== CHECKPOINT RACES
const Race = { cur: null, zones: [] };
function beam(color) {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 16, 24, 1, true), glow(color, 0.18));
  c.position.y = 8;
  const r = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.12, 6, 40), glow(color, 0.9));
  r.rotation.x = Math.PI / 2;
  r.position.y = 0.25;
  g.add(c, r);
  return g;
}
function startZone(def) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(def.r || 4, 0.15, 6, 48), glow(def.color, 0.95));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = def.y ?? 0.2;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(def.r || 4, 40), glow(def.color, 0.15));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = (def.y ?? 0.2) - 0.1;
  g.add(ring, disc);
  // floating sign
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#000a';
  x.fillRect(0, 0, 512, 160);
  x.font = 'bold 58px Impact, sans-serif';
  x.textAlign = 'center';
  x.fillStyle = '#' + new THREE.Color(def.color).getHexString();
  x.fillText(def.title, 256, 72);
  x.font = 'bold 32px sans-serif';
  x.fillStyle = '#fff';
  x.fillText(def.sub, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, depthWrite: false }));
  sp.scale.set(6, 1.9, 1);
  sp.position.y = 4.2;
  g.add(sp);
  g.position.set(def.x, 0, def.z);
  G.scene.add(g);
  def.g = g;
  def.ring = ring;
  def.hold = 0;
  Race.zones.push(def);
}
function startRace(def) {
  const v = Player.vehicle;
  if (def.entry && !pay(def.entry, 'the race entry')) return;
  const cps = def.points().map((p) => ({ x: p[0], z: p[1] }));
  const marks = cps.map((p, i) => {
    const b = beam(i === cps.length - 1 ? 0xffd040 : def.color);
    b.position.set(p.x, 0, p.z);
    b.visible = false;
    G.scene.add(b);
    return b;
  });
  let rival = null;
  if (def.rival) {
    const R = def.rival;
    const route = cps.map((p) => [p.x, p.z]);
    const off = 4;
    const h = v.heading;
    const rx = v.pos.x + Math.cos(h) * off, rz = v.pos.z - Math.sin(h) * off;
    const rv = spawnVehicle(R.kind, rx, rz, h, 3000 + Math.floor(rng() * 999));
    const npc = new NPC(R.arch, rx, rz);
    rival = new Driver(rv, npc, route, 0, 0);
    rival.aggressive = true;
    rival.mode = 'park';
    rival.laps = 0;
    rival.onLoop = () => {
      rival.done = true;
      rival.mode = 'park';
      return true;
    };
    npc.say(bark('race'), 3);
  }
  Race.cur = { def, cps, marks, i: 0, t: -3.5, rival, best: Progress.ext?.['best_' + def.id], lapsLeft: def.laps || 1 };
  UI.feed(`🏁 <b>${def.title}</b> — ${def.desc}`);
}
function endRace(won, why) {
  const R = Race.cur;
  if (!R) return;
  for (const m of R.marks) G.scene.remove(m);
  if (R.rival) {
    const rv = R.rival;
    setTimeout(() => {
      if (!rv.dead) rv.eject();
      setTimeout(() => !rv.v.driver && Math.hypot(rv.v.pos.x - Player.pos.x, rv.v.pos.z - Player.pos.z) > 30 && rv.v.remove(), 25000);
    }, 2500);
  }
  Race.cur = null;
  UI.minigame(why ? `<div class="display" style="font-size:34px;color:${won ? '#ffc533' : '#fff'}">${why}</div>` : null);
  setTimeout(() => !Race.cur && UI.minigame(null), 3500);
}
function updateRace(dt, t) {
  const R = Race.cur;
  // start zones: stop inside with the right vehicle to start
  if (!R) {
    for (const z of Race.zones) {
      z.ring.rotation.z += dt * 0.8;
      const v = Player.vehicle;
      const d = Math.hypot(Player.pos.x - z.x, Player.pos.z - z.z);
      const ok = v && (!z.types || z.types.includes(v.type)) && d < (z.r || 4) + 1;
      if (ok && Math.abs(v.fwdSpeed) < 2.5) {
        z.hold += dt;
        UI.minigame(`<div class="display" style="font-size:28px">${z.title}</div>${z.desc}<br>${z.entry ? `Entry $${z.entry} · ` : ''}Hold still to start... ${meter(z.hold / 1.5)}`);
        if (z.hold > 1.5) {
          z.hold = 0;
          startRace(z);
        }
        return;
      } else if (d < (z.r || 4) + 1 && !Activities.active) {
        if (z.hold > 0 || !v) UI.minigame(`<div class="display" style="font-size:24px">${z.title}</div>${v ? 'Wrong ride for this one.' : 'Bring a ' + (z.need || 'vehicle') + ' and stop here.'}`);
        z.hold = 0;
        z.shown = true;
      } else if (z.shown) {
        z.shown = false;
        z.hold = 0;
        if (!Activities.active) UI.minigame(null);
      }
    }
    return;
  }
  R.t += dt;
  const v = Player.vehicle;
  if (!v) return endRace(false, 'You left your ride. DISQUALIFIED.');
  if (R.t < 0) {
    v.control(0, 1, 0);
    UI.minigame(`<div class="display" style="font-size:72px;color:#ffc533">${Math.ceil(-R.t)}</div>`);
    if (Math.ceil(-R.t) !== R.lastCount) {
      R.lastCount = Math.ceil(-R.t);
      Audio.sfx('ding', Player.pos, 0.8, 3);
    }
    return;
  }
  if (!R.go) {
    R.go = true;
    Audio.sfx('buzzer', Player.pos, 0.9, 3);
    if (R.rival) {
      R.rival.mode = 'cruise';
      R.rival.speed = R.def.rival.speed;
    }
  }
  R.marks.forEach((m, i) => {
    m.visible = i === R.i || i === R.i + 1;
    m.scale.setScalar(i === R.i ? 1 : 0.6);
    m.children[1].rotation.z += dt;
  });
  const c = R.cps[R.i];
  if (Math.hypot(v.pos.x - c.x, v.pos.z - c.z) < (R.def.cpR || 7)) {
    R.i++;
    Audio.sfx('ding', Player.pos, 0.7, 3);
    if (R.i >= R.cps.length) {
      const time = R.t;
      const rivalDone = R.rival && R.rival.done;
      const won = R.rival ? !rivalDone : !R.def.par || time < R.def.par;
      Progress.ext = Progress.ext || {};
      const key = 'best_' + R.def.id;
      const nb = !Progress.ext[key] || time < Progress.ext[key];
      if (nb) Progress.ext[key] = time;
      if (won) {
        reward(R.def.prize, 10, `${R.def.title}: ${fmt(time)}${nb ? ' (new best!)' : ''}`);
        Progress.stats.wins++;
        Audio.sfx('cheer', Player.pos, 1, 6);
        endRace(true, `YOU WIN! ${fmt(time)}`);
      } else {
        endRace(false, R.rival ? `${R.rival.npc.name} beat you. ${fmt(time)}` : `Too slow: ${fmt(time)} (par ${fmt(R.def.par)})`);
        if (R.rival) R.rival.npc.say(bark('win'), 3);
      }
      saveProgress();
      return;
    }
  }
  const rv = R.rival ? ` · ${R.rival.npc.name} ${R.rival.done ? 'FINISHED' : 'checkpoint ' + Math.min(R.cps.length, R.rival.idx) + '/' + R.cps.length}` : '';
  UI.minigame(`<div class="display" style="font-size:26px">${fmt(R.t)}</div>Checkpoint ${R.i + 1}/${R.cps.length}${rv}${R.def.par ? ` · par ${fmt(R.def.par)}` : ''}${R.best ? ` · best ${fmt(R.best)}` : ''}`);
  if (R.t > (R.def.limit || 240)) endRace(false, 'Out of time!');
}

// ================================================================== BOXING RING
const RING = { x: -122, z: 28, h: 0.9, hw: 3.6 };
function buildRing() {
  const { x, z, h, hw } = RING;
  const b = new Builder();
  b.add(mat('wood', { tint: 0x5a4a3a }), geo.box(hw * 2 + 0.6, h, hw * 2 + 0.6, { y: h / 2 }));
  b.add(mat('fabric'), geo.box(hw * 2 + 0.2, 0.06, hw * 2 + 0.2, { y: h + 0.03, color: 0x2050b0 }));
  b.add(mat('fabric'), geo.box(hw * 2 + 0.7, 0.3, hw * 2 + 0.7, { y: h - 0.12, color: 0xc81e1e }));
  for (const [cx, cz, c] of [[-1, -1, 0xd02020], [1, 1, 0x2040d0], [-1, 1, 0xeeeeee], [1, -1, 0xeeeeee]]) {
    b.add(mat('metal'), geo.cyl(0.09, 0.09, 1.5, 8, { x: cx * hw, z: cz * hw, y: h + 0.75, color: 0x888888 }));
    b.add(mat('vc'), geo.box(0.3, 1.1, 0.3, { x: cx * (hw - 0.15), z: cz * (hw - 0.15), y: h + 0.75, color: c }));
  }
  for (let i = 0; i < 3; i++) {
    const y = h + 0.45 + i * 0.38;
    const rc = [0xd02020, 0xffffff, 0x2040d0][i];
    b.add(mat('vc'), geo.cyl(0.035, 0.035, hw * 2, 6, { x: 0, z: -hw, y, rz: Math.PI / 2, color: rc }));
    b.add(mat('vc'), geo.cyl(0.035, 0.035, hw * 2, 6, { x: -hw, z: 0, y, rx: Math.PI / 2, color: rc }));
    b.add(mat('vc'), geo.cyl(0.035, 0.035, hw * 2, 6, { x: hw, z: 0, y, rx: Math.PI / 2, color: rc }));
    // front ropes split for the entrance gap
    b.add(mat('vc'), geo.cyl(0.035, 0.035, hw - 0.8, 6, { x: -(hw + 0.8) / 2, z: hw, y, rz: Math.PI / 2, color: rc }));
    b.add(mat('vc'), geo.cyl(0.035, 0.035, hw - 0.8, 6, { x: (hw + 0.8) / 2, z: hw, y, rz: Math.PI / 2, color: rc }));
  }
  // entry steps
  b.add(mat('wood'), geo.box(1.6, 0.45, 0.8, { z: hw + 0.7, y: 0.225 }));
  b.toStatic(mtx(x, 0, z, 0));
  Col.floor(x, z, hw + 0.3, hw + 0.3, 0, h, 'box', 0);
  Col.floor(x, z + hw + 0.7, 0.8, 0.4, 0, 0.45, 'box', 0);
  Col.box(x, z, hw + 0.3, hw + 0.3, 0, 0, 0.44);
  // rope walls (above the platform)
  Col.box(x, z - hw, hw, 0.1, 0, h, h + 1.5);
  Col.box(x - hw, z, 0.1, hw, 0, h, h + 1.5);
  Col.box(x + hw, z, 0.1, hw, 0, h, h + 1.5);
  Col.box(x - (hw + 0.8) / 2, z + hw, (hw - 0.8) / 2, 0.1, 0, h, h + 1.5);
  Col.box(x + (hw + 0.8) / 2, z + hw, (hw - 0.8) / 2, 0.1, 0, h, h + 1.5);
  // lights + sign
  for (const sx of [-1, 1]) registerLight(new THREE.Vector3(x + sx * 3, 5, z), 0xfff0d0, 2.2, 12, 0, true);
  const lb = new Builder();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lb.add(mat('metal'), geo.box(0.15, 5.5, 0.15, { x: sx * (hw + 1.2), z: sz * (hw + 1.2), y: 2.75, color: 0x333333 }));
  lb.add(mat('metal'), geo.box(hw * 2 + 2.6, 0.2, 0.2, { z: -(hw + 1.2), y: 5.5, color: 0x333333 }));
  lb.add(mat('metal'), geo.box(hw * 2 + 2.6, 0.2, 0.2, { z: hw + 1.2, y: 5.5, color: 0x333333 }));
  lb.toStatic(mtx(x, 0, z, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) Col.circle(x + sx * (hw + 1.2), z + sz * (hw + 1.2), 0.15, 0, 5.5);
  neonSign(['FIGHT NIGHT'], x, 5.9, z + hw + 1.25, 0, 6, 1, '#ff3030', { light: 1.2, range: 10 });
  Places.ring = RING;
}
let boxing = null;
function startBoxing() {
  if (boxing) return;
  if (Progress.cash < 15) return pay(15, 'the entry fee');
  const { x, z, h } = RING;
  const opp = recruit(x, z, 120, 1, (q) => ['wrestler', 'bodybuilder', 'biker', 'mechanic', 'racer', 'security'].includes(q.arch))[0];
  if (!opp) return UI.feed('No challengers around. Come back when the bikers are drunk enough.');
  pay(15, 'the entry fee');
  release(opp);
  const crowd = spectators(x, z, 12, 5.5, 8, 'fightWatch', 'cheer');
  opp.pos.set(x, h, z - 2);
  opp.path = null;
  opp.hp = 120 + opp.look.bulk * 40;
  Player.pos.set(x, h, z + 2);
  Player.vel.set(0, 0, 0);
  Player.yaw = 0;
  Player.health = 100;
  const empty = Interact.inv.findIndex((q) => !q);
  if (empty >= 0) Interact.sel = empty; // bare fists
  UI.feed(`🥊 <b>FIGHT NIGHT</b>: you vs <b>${opp.name}</b>! Punch with click / F. Win $60.`);
  Audio.sfx('bell', RING, 1.2, 10);
  boxing = { opp, crowd, t: 0, done: false };
  setTimeout(() => {
    if (boxing && boxing.opp === opp) Interact.startNPCFight(opp);
  }, 1500);
  boxing.onKO = (e) => {
    if (!boxing || e.npc !== opp) return;
    finishBoxing(true);
  };
  boxing.onPKO = () => boxing && finishBoxing(false);
  boxing.offs = [Bus.on('knockout', boxing.onKO), Bus.on('playerKO', boxing.onPKO)];
}
function finishBoxing(won) {
  const B = boxing;
  if (!B || B.done) return;
  B.done = true;
  boxing = null;
  Audio.sfx('bell', RING, 1.2, 10);
  if (won) {
    reward(60, 15, `Knocked out ${B.opp.name} in the ring`);
    Progress.stats.wins++;
    Bus.emit('boxingWin', {});
    UI.toast('🥊 KNOCKOUT!', `${B.opp.name} is counting stars.`, 3500);
    Audio.sfx('cheer', RING, 1.4, 20);
  } else UI.feed(`🥊 ${B.opp.name} wins the bout. The crowd will remember this. Unfortunately.`);
  for (const q of B.crowd) {
    q.char.play(won ? 'cheer' : 'laugh');
    release(q);
  }
  for (const off of B.offs || []) off();
}
function updateBoxing(dt) {
  if (!boxing) return;
  boxing.t += dt;
  const { opp } = boxing;
  const out = Math.abs(Player.pos.x - RING.x) > RING.hw + 1 || Math.abs(Player.pos.z - RING.z) > RING.hw + 1;
  if (out && boxing.t > 3) {
    UI.feed('🥊 You left the ring. Forfeit!');
    opp.scripted = null;
    opp.fightPlayer = false;
    finishBoxing(false);
    return;
  }
  // keep the opponent on the canvas
  opp.pos.y = RING.h;
  opp.pos.x = clamp(opp.pos.x, RING.x - RING.hw + 0.5, RING.x + RING.hw - 0.5);
  opp.pos.z = clamp(opp.pos.z, RING.z - RING.hw + 0.5, RING.z + RING.hw - 0.5);
  if (boxing.t > 2 && !opp.fightPlayer && opp.knockT <= 0) Interact.startNPCFight(opp);
  UI.minigame(`<div class="display" style="font-size:22px">🥊 vs ${opp.name}</div>${meter(Math.max(0, opp.hp) / (120 + opp.look.bulk * 40))}<span style="font-size:13px;opacity:.8">You: ${Math.round(Player.health)} HP</span>`);
}

// ================================================================== init
export const Sports = {
  buildWorld() {
    buildRing();
  },
  init() {
    Interactables.push({ x: RING.x, y: 1.2, z: RING.z + RING.hw + 1.6, r: 3, label: 'Enter the ring — $15', sub: 'Win by knockout: +$60', cond: () => !boxing && !Player.vehicle, act: () => startBoxing() });
    // fishing spots at the dock ends
    for (const d of Places.docks || []) {
      const k = 11;
      const x = d.x + Math.sin(d.dir) * Math.min(k, 8.5), z = d.z + Math.cos(d.dir) * Math.min(k, 8.5);
      Interactables.push({ x, y: 1.2, z, r: 3, label: 'Go fishing', sub: 'Free rod rental. The fish are not free.', cond: () => !Player.vehicle && !Activities.active, act: () => goFishing(d) });
    }
    // street race: start line on the plaza ring road, south side
    const ring = ROUTES.ring;
    if (ring) {
      let si = 0, bd = 1e9;
      ring.forEach((p, i) => {
        const dd = Math.hypot(p[0] - 30, p[1] - 52);
        if (dd < bd) {
          bd = dd;
          si = i;
        }
      });
      const s = ring[si];
      startZone({
        id: 'street', x: s[0], z: s[1], color: 0xff4020, title: 'STREET RACE', sub: '1 lap · beat the rival · $120', desc: 'One lap of the ring road against a local hotshot.', entry: 20, prize: 120,
        rival: { kind: 'muscle', arch: 'racer', speed: 22 },
        points: () => {
          const out = [];
          for (let k = 1; k <= ring.length; k += 4) out.push(ring[(si + k) % ring.length]);
          out.push(ring[si]);
          return out;
        },
        cpR: 8,
      });
    }
    // jet ski time trial around Beer Lake
    const L = Places.lake;
    if (L) {
      const pts = [];
      for (let i = 1; i <= 10; i++) pts.push(L.pt((i / 10) * TAU + 1.4, 0.62 + (i % 2) * 0.12));
      const s = L.pt(1.4, 0.62);
      startZone({ id: 'jetski', x: s[0], z: s[1], y: 0.15, color: 0x30d0ff, title: 'LAKE TIME TRIAL', sub: 'Jet ski or boat · par 0:45', desc: 'Hit every buoy beam around Beer Lake.', types: ['jetski', 'boat'], need: 'jet ski or boat', prize: 60, par: 45, points: () => pts, cpR: 6, r: 3.5 });
    }
    // monster truck time trial in the arena (jump + slalom)
    const A = Places.arena;
    if (A) {
      const P = (x, z) => [A.x + x, A.z + z];
      startZone({ id: 'arena', x: A.x - 24, z: A.z + 4, color: 0xffa020, title: 'ARENA RUN', sub: 'Monster truck · par 0:30', desc: 'Jump, crush, slalom. Go go go.', types: ['monster', 'buggy', 'quad'], need: 'monster truck', prize: 75, par: 30,
        points: () => [P(-24, -2), P(-4, -2), P(16, -2), P(21, 6), P(8, 15), P(-8, 15), P(-20, 8), P(-24, -2), P(-4, -2), P(16, -2)], cpR: 6, r: 3.5 });
    }
  },
  update(dt, t) {
    updateRace(dt, t);
    updateBoxing(dt);
  },
};
