// HELL YEAH Simulator — entry point: boot, menu, game loop.
import * as THREE from 'three';
import { initRenderer, G, updateWorldLighting, renderFrame, applyQuality, adaptResolution } from './render/renderer.js';
import { buildTerrain, updateWater } from './world/ground.js';
import { Static } from './render/geo.js';
import { buildWorld, spawnPlazaVehicles, Places, zoneAt } from './world/map.js';
import { buildDistricts, spawnDistrictVehicles } from './world/districts.js';
import { Anims } from './world/props.js';
import { updateNeons } from './world/buildings.js';
import { Nav } from './world/nav.js';
import { Col } from './world/collide.js';
import { Sports } from './activities/sports.js';
import { Foliage } from './world/foliage.js';
import { FX } from './fx/particles.js';
import { Input } from './core/input.js';
import { Settings, Progress, saveProgress } from './core/settings.js';
import { Player } from './player/player.js';
import { Vehicles } from './vehicles/vehicle.js';
import { NPC, NPCs, NPCSys, spawnCrowd } from './chars/npc.js';
import { UI } from './ui/ui.js';
import { Game } from './game.js';
import { Audio } from './audio/audio.js';
import { Director } from './director/director.js';
import './director/districtEvents.js';
import { Interact } from './player/interact.js';
import { Interactables } from './world/props.js';
import { Hands } from './player/hands.js';
import { Achievements } from './player/achievements.js';
import { Traffic } from './vehicles/traffic.js';
import { Dinos } from './creatures/dino.js';
import { Activities } from './activities/activities.js';

const canvas = document.getElementById('gl');
const ui = document.getElementById('ui');
ui.innerHTML = '<div class="loading"><div class="display" style="font-size:54px;color:#ffc533">HELL YEAH</div><div class="lmsg">Firing up the grills...</div><div class="bar" style="margin:16px auto"><i style="width:5%"></i></div></div>';
const step = (msg, p) =>
  new Promise((res) => {
    const m = ui.querySelector('.lmsg'), b = ui.querySelector('.loading .bar i');
    if (m) m.textContent = msg;
    if (b) b.style.width = p + '%';
    setTimeout(res, 16);
  });

async function boot() {
  initRenderer(canvas);
  Input.init(canvas);
  FX.init();
  await step('Pouring the asphalt...', 12);
  buildTerrain();
  buildWorld();
  await step('Building the districts...', 30);
  buildDistricts();
  Sports.buildWorld();
  await step('Welding everything together...', 50);
  Static.build(G.scene);
  await step('Teaching people to walk...', 60);
  Nav.build();
  Foliage.build();
  await step('Parking the trucks...', 68);
  spawnPlazaVehicles();
  spawnDistrictVehicles();
  await step('Inviting the regulars...', 78);
  Game.populate();
  await step('Feeding the dinosaurs...', 88);
  Dinos.init();
  Traffic.init();
  Hands.init();
  Director.init();
  Activities.init();
  Sports.init();
  await step('Tuning the guitars...', 96);
  ui.innerHTML = '';
  UI.init({
    play: () => Game.play(),
    resume: () => Game.resume(),
    toMenu: () => Game.toMenu(),
    click: () => Audio.ui('click'),
    hover: () => Audio.ui('hover'),
    achievements: () => Achievements.list(),
    settingsChanged: (k) => {
      if (['quality', 'shadows', 'bloom', 'fov'].includes(k)) applyQuality();
      Audio.applyVolumes();
    },
  });
  G.time = 19.25;
  Game.toMenu(true);
  window.HY = { G, Player, Vehicles, NPCs, FX, Game, Director, Places, Dinos, Traffic, Col, Nav, Sports, Interact, Interactables };
  // debug: fast-forward the simulation without rendering
  window.HY.sim = (sec) => {
    G.noRender = true;
    let tt = performance.now() / 1000;
    try {
      for (let i = 0; i < sec / 0.05; i++) Game.update(0.05, (tt += 0.05), 60);
    } finally {
      G.noRender = false;
    }
  };
  // warm up simulation so the world is already busy
  for (let i = 0; i < 40; i++) NPCSys.update(0.25, i * 0.25, Player);
  // pre-compile every shader now (behind the loading screen) instead of hitching mid-game
  try {
    const hidden = [];
    G.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    G.renderer.compile(G.scene, G.camera);
    for (const o of hidden) o.visible = false;
    // upload textures up front too
    const seen = new Set();
    G.scene.traverse((o) => {
      for (const m of [].concat(o.material || [])) for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (m[k] && m[k].image && !seen.has(m[k])) {
        seen.add(m[k]);
        G.renderer.initTexture(m[k]);
      }
    });
  } catch (e) {}
  requestAnimationFrame(loop);
}

let last = performance.now();
let fpsAcc = 0, fpsN = 0, fps = 60;
window.__frames = 0;
function loop(now) {
  const rdt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, rdt);
  const t = now / 1000;
  fpsAcc += rdt;
  fpsN++;
  if (fpsAcc > 0.5) {
    fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0;
    fpsN = 0;
  }
  if (Game.state === 'play') adaptResolution(rdt);
  Game.update(dt, t, fps);
  Input.endFrame();
  window.__frames++;
  requestAnimationFrame(loop);
}

addEventListener('error', (e) => console.error('[HY] error', e.message));
boot();
