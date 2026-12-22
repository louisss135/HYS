// Game state machine (menu / play / pause), population, per-frame orchestration.
import * as THREE from 'three';
import { G, updateWorldLighting, renderFrame } from './render/renderer.js';
import { updateWater } from './world/ground.js';
import { Anims } from './world/props.js';
import { updateNeons } from './world/buildings.js';
import { Places, zoneAt } from './world/map.js';
import { DistrictPop } from './world/districts.js';
import { FX } from './fx/particles.js';
import { Input } from './core/input.js';
import { Settings, Progress, saveProgress } from './core/settings.js';
import { Player } from './player/player.js';
import { Vehicles, updateHeadlights } from './vehicles/vehicle.js';
import { NPC, NPCs, NPCSys, spawnCrowd } from './chars/npc.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio/audio.js';
import { Director } from './director/director.js';
import { Interact } from './player/interact.js';
import { Hands } from './player/hands.js';
import { Achievements } from './player/achievements.js';
import { Traffic } from './vehicles/traffic.js';
import { Dinos } from './creatures/dino.js';
import { Sports } from './activities/sports.js';
import { Foliage } from './world/foliage.js';
import { Activities } from './activities/activities.js';
import { clamp, lerp, damp } from './core/util.js';

const _v = new THREE.Vector3();
let lastZone = null;
let saveT = 0;
const keep = new Set();

export const Game = {
  state: 'loading',
  menuT: 0,
  populate() {
    // plaza crowd
    const plaza = { x: 0, z: -2, r: 38 };
    spawnCrowd([['biker', 11], ['regular', 9], ['cowboy', 6], ['party', 8], ['rocker', 4], ['wrestler', 2], ['bodybuilder', 2], ['tourist', 4], ['mechanic', 1], ['racer', 1]], plaza, 'plaza');
    const bar = { x: 0, z: -29, r: 9 };
    spawnCrowd([['regular', 5], ['biker', 3], ['cowboy', 2]], bar, 'bar');
    // fixed roles
    const bt = new NPC('regular', Places.bartender.x, Places.bartender.z, { fixed: true, role: 'bartender', name: 'Big Earl' });
    bt.yaw = 0;
    bt.char.play('talk');
    bt.task = { type: 'post', anim: 'talk', started: true, t: 0, dur: 1e9 };
    bt.char.hold('mug');
    Places.bartenderNPC = bt;
    Places.cooks = [];
    for (const ft of Places.foodTrucks) {
      const c = new NPC('regular', ft.x - 2.0, ft.z - 0.3, { fixed: true, role: 'cook' });
      c.pos.y = 0.75;
      c.yaw = Math.PI / 2;
      c.task = { type: 'post', anim: 'grill', started: true, t: 0, dur: 1e9 };
      c.char.hold('spatula');
      Places.cooks.push(c);
    }
    const sec = new NPC('security', Places.barDoor.x + 2.2, Places.barDoor.z + 3.0, { fixed: true, role: 'security', name: 'Tiny' });
    sec.yaw = 0;
    sec.task = { type: 'post', anim: 'idle', started: true, t: 0, dur: 1e9 };
    // districts
    for (const d of DistrictPop) d();
  },
  toMenu(first) {
    this.state = 'menu';
    Input.unlock();
    UI.closePanel();
    UI.showHud(false);
    UI.showMenu();
    if (Player.vehicle) Interact.exitVehicle(true);
    Hands.setVisible(false);
    Audio.menuMusic && Audio.menuMusic(true);
  },
  play() {
    if (this.state === 'play') return;
    Audio.start();
    UI.fade(1);
    setTimeout(() => {
      UI.hideMenu();
      UI.closePanel();
      UI.showHud(true);
      if (!this.started) {
        this.started = true;
        Player.pos.set(2, 0, 26);
        Player.yaw = 0.05;
        Player.pitch = -0.04;
        if (!Progress.seenIntro) {
          Progress.seenIntro = true;
          saveProgress();
          setTimeout(() => UI.intro('Tutorial is too high cortisol, so no tutorial, just go and you\'ll learn as you play', 6500), 500);
        } else setTimeout(() => UI.toast('HELL YEAH!', 'Welcome back to the most ridiculous place on Earth.', 4000), 600);
      }
      this.state = 'play';
      Hands.setVisible(true);
      Input.lock();
      UI.fade(0);
      Audio.menuMusic && Audio.menuMusic(false);
    }, 450);
  },
  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause';
    UI.lockHint(false);
    Input.unlock();
    UI.showPause();
    Audio.duck(true);
  },
  resume() {
    UI.closePanel();
    this.state = 'play';
    Input.lock();
    Audio.duck(false);
  },
  update(dt, t, fps) {
    const st = this.state;
    if (st === 'play') {
      // the player left the mouse capture -> pause (a capture the browser merely refused is not a pause)
      if (Input.lostLock && !window.__noPause) this.pause();
      UI.lockHint(Input.wantLock && !Input.locked && !window.__noPause);
      if (Input.hit('Escape')) this.pause();
      if (Input.hit('Tab')) {
        this.state = 'inv';
        UI.lockHint(false);
        Input.unlock();
        UI.showInventory(Interact.inv, (i) => {
          Interact.sel = i;
          this.resume();
        });
      }
    } else if (st === 'inv') {
      if (Input.hit('Tab')) this.resume();
    }
    const sim = st === 'play' || st === 'menu';
    if (sim) {
      if (st === 'play') {
        Interact.preUpdate(dt, t);
        Player.update(dt);
        Interact.update(dt, t);
        Hands.update(dt, t);
      } else this.menuCamera(dt, t);
      const dc = window.HY && window.HY.cam;
      if (dc) {
        G.camera.position.set(dc.x, dc.y, dc.z);
        G.camera.rotation.set(dc.pitch || -0.5, dc.yaw || 0, 0, 'YXZ');
      }
      const PF = window.__prof;
      let q0 = PF ? performance.now() : 0;
      const mark = (k) => {
        if (!PF) return;
        const q1 = performance.now();
        PF[k] = (PF[k] || 0) + q1 - q0;
        q0 = q1;
      };
      Activities.update(dt, t);
      if (st === 'play') Sports.update(dt, t);
      mark('act');
      for (const v of Vehicles) v.update(dt);
      updateHeadlights(Player.vehicle);
      mark('veh');
      Traffic.update(dt, t);
      mark('traffic');
      NPCSys.update(dt, t, Player);
      mark('npc');
      Dinos.update(dt, t);
      mark('dino');
      Director.update(dt, t);
      mark('director');
      for (const a of Anims) a.update(dt, t);
      mark('anims');
    }
    updateWorldLighting(sim ? dt : 0, t, st === 'menu' ? _v.set(0, 0, 0) : Player.pos);
    updateNeons(t, G.night);
    updateWater(t);
    Foliage.update(t);
    FX.update(sim ? dt : 0, G.camera.position);
    Audio.update(dt, t);
    if (st === 'play' || st === 'pause' || st === 'inv') {
      // bubbles
      keep.clear();
      const cam = G.camera.position;
      for (const n of NPCs) {
        if (!n.speech) continue;
        const d = Math.hypot(n.pos.x - cam.x, n.pos.z - cam.z);
        if (d > 22) continue;
        keep.add(n.id);
        _v.set(n.pos.x, n.pos.y + (n.seatY || 0) + 2.15 * n.char.s, n.pos.z);
        UI.bubble(n.id, n.speech.text, _v, d);
      }
      UI.clearBubbles(keep);
      UI.stats(Player, fps);
      UI.speedo(Player.vehicle);
      UI.hotbar(Interact.inv, Interact.sel);
      const z = zoneAt(Player.pos.x, Player.pos.z);
      const zn = z ? z.name : null;
      if (zn !== lastZone) {
        if (zn) UI.zoneName(zn);
        lastZone = zn;
        Audio.setZone(z);
      }
      G.drunk = damp(G.drunk, Player.drunk, 1, dt);
      Player.drunk = Math.max(0, Player.drunk - dt * 0.006);
      Progress.playTime += dt;
      saveT += dt;
      if (saveT > 10) {
        saveT = 0;
        saveProgress();
        Achievements.check();
      }
    } else {
      UI.clearBubbles(keep.clear() || keep);
    }
    renderFrame();
  },
  menuCamera(dt, t) {
    this.menuT += dt;
    const k = this.menuT * 0.035;
    const shots = [
      // [cx, cz, radius, height, lookX, lookZ]
      [0, 0, 34, 9, 0, -8],
      [26, 2, 22, 5, 28, 0],
      [0, -10, 24, 4, 0, -26],
      [-24, 0, 20, 6, -28, 0],
    ];
    const si = Math.floor(this.menuT / 14) % shots.length;
    const sh = shots[si];
    const lt = (this.menuT % 14) / 14;
    const a = lt * 0.9 + si * 1.7;
    const cam = G.camera;
    cam.position.set(sh[0] + Math.cos(a) * sh[2], sh[3] + Math.sin(this.menuT * 0.3) * 0.6, sh[1] + Math.sin(a) * sh[2]);
    cam.lookAt(sh[4], 2.2, sh[5]);
    Player.pos.set(cam.position.x, 0, cam.position.z);
    if (cam.fov !== Settings.fov) {
      cam.fov = Settings.fov;
      cam.updateProjectionMatrix();
    }
  },
};
