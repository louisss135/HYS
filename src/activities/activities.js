// Player activities & minigames: bar, food trucks, vending, jukebox, arm wrestling, mechanical bull, darts,
// arcade, bench press, pool, drinking contest, bonfire, grill.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { Input } from '../core/input.js';
import { Progress } from '../core/settings.js';
import { Player } from '../player/player.js';
import { Hands } from '../player/hands.js';
import { Interact, pay, reward } from '../player/interact.js';
import { Interactables } from '../world/props.js';
import { Places } from '../world/map.js';
import { NPCs } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { recruit, release, act, spectators, Director } from '../director/director.js';
import { UI } from '../ui/ui.js';
import { Audio } from '../audio/audio.js';
import { FX } from '../fx/particles.js';
import { geo, Builder } from '../render/geo.js';
import { mat } from '../render/textures.js';
import { itemMesh, ITEM_INFO } from '../chars/items.js';
import { Bus } from '../core/bus.js';
import { clamp, lerp, rng, damp, dampAngle } from '../core/util.js';

const I = (o) => Interactables.push(o);
let cur = null;

function begin(mg) {
  if (cur) return;
  cur = mg;
  Player.frozen = true;
  mg.t = 0;
  mg.init && mg.init();
}
function finish() {
  if (!cur) return;
  const c = cur;
  cur = null;
  Player.frozen = false;
  Player.lookLock = false;
  Player.sit = null;
  UI.minigame(null);
  c.end && c.end();
}
function meter(val, zone) {
  // val 0..1, zone [a,b]
  return `<div class="meter">${zone ? `<em style="left:${zone[0] * 100}%;width:${(zone[1] - zone[0]) * 100}%"></em>` : ''}<i style="width:${clamp(val, 0, 1) * 100}%"></i></div>`;
}
function lookAt(x, y, z, k = 6, dt = 0.016) {
  const cam = G.camera.position;
  const yaw = Math.atan2(-(x - cam.x), -(z - cam.z));
  const pitch = Math.atan2(y - cam.y, Math.hypot(x - cam.x, z - cam.z));
  Player.yaw = dampAngle(Player.yaw, yaw, k, dt);
  Player.pitch = lerp(Player.pitch, pitch, 1 - Math.exp(-k * dt));
}

export const Activities = {
  begin,
  finish,
  get active() {
    return cur;
  },
  init() {
    const P = Places;
    // ---------------- bar: buy beer + drinking contest
    I({ x: P.barCounter.x, y: 1.2, z: P.barCounter.z, r: 3.2, label: 'Buy a beer — $4', sub: 'HOLD Q at the bar: drinking contest ($10)', act: () => {
      if (Input.down('KeyQ')) return this.drinkingContest();
      if (pay(4, 'a beer') && Interact.addItem('mug')) {
        Hands.play('grab');
        P.bartenderNPC && P.bartenderNPC.say(rng.pick(['Here ya go, champ.', 'Ice cold.', 'Don\'t spill it.', 'That one\'s got hair on it.']), 2.5);
        Audio.sfx('clink', P.barCounter, 0.6, 3);
      }
    } });
    I({ x: P.barCounter.x + 3, y: 1.2, z: P.barCounter.z, r: 3.2, label: 'Buy a cigar — $8', act: () => {
      if (pay(8, 'a cigar') && Interact.addItem('cigar')) P.bartenderNPC && P.bartenderNPC.say('Cuban. Probably.', 2);
    } });
    I({ x: P.barCounter.x - 3, y: 1.2, z: P.barCounter.z, r: 3.2, label: 'Buy fireworks — $12', sub: 'Use outside. Seriously.', act: () => {
      if (pay(12, 'a firework') && Interact.addItem('firework')) P.bartenderNPC && P.bartenderNPC.say('Point it AWAY from the bar.', 2.5);
    } });
    // ---------------- food trucks
    for (const ft of P.foodTrucks) {
      const info = ITEM_INFO[ft.item];
      I({ x: ft.x, y: 1.4, z: ft.z, r: 3.0, label: `Buy ${info.name} — $${info.price}`, sub: ft.name, act: () => {
        if (pay(info.price, info.name) && Interact.addItem(ft.item)) {
          const cook = P.cooks.find((c) => Math.abs(c.pos.z - ft.z) < 2);
          cook && cook.say(bark('cook'), 2.5);
          Hands.play('grab');
        }
      } });
    }
    // ---------------- vending machines
    for (const vm of [P.vending1, P.vending2]) {
      I({ x: vm.x, y: 1.2, z: vm.z, r: 2.4, label: 'Vending machine — $3', sub: 'HELL YEAH Lager, in a can', act: () => {
        if (!pay(3, 'a can')) return;
        Hands.play('use');
        Audio.sfx('can', vm, 1, 2);
        setTimeout(() => {
          Interact.addItem('can');
          UI.feed('*CLUNK* A can drops out. Ice cold.');
        }, 600);
        if (rng() < 0.08) setTimeout(() => {
          Interact.addItem('can');
          UI.feed('Two cans! The machine likes you.');
        }, 1100);
      } });
    }
    // ---------------- jukebox
    I({ x: P.jukebox.x, y: 1.2, z: P.jukebox.z, r: 2.4, label: 'Jukebox — next song', act: () => {
      Hands.play('use');
      const s = Audio.jukeboxNext();
      UI.feed(`🎵 Jukebox: <b>${s}</b>`);
      for (const n of NPCs) if (Math.hypot(n.pos.x - P.jukebox.x, n.pos.z - P.jukebox.z) < 12 && n.rnd() < 0.3) n.say(bark('music'), 2);
    } });
    // ---------------- arm wrestling vs NPC
    I({ x: P.armWrestle.x, y: 1.1, z: P.armWrestle.z, r: 2.6, label: 'Arm wrestle — $10 bet', sub: 'Mash F to win', cond: () => !P.armWrestle.busy, act: () => this.armWrestle() });
    // ---------------- mechanical bull
    this.buildBull();
    I({ x: P.bull.x, y: 1.2, z: P.bull.z, r: 4.6, label: 'Ride the mechanical bull — $5', sub: 'Use the mouse to keep your balance', act: () => this.rideBull() });
    // ---------------- darts
    I({ x: P.dartboard.x, y: 1.5, z: P.dartboard.z, r: 2.8, label: 'Throw darts', sub: '3 darts · bullseye pays', act: () => this.darts() });
    // ---------------- arcade
    for (const a of [P.arcade1, P.arcade2]) I({ x: a.x, y: 1.3, z: a.z, r: 2.4, label: 'Play DINO DASH — $1', act: () => this.arcade(a) });
    // ---------------- gym
    I({ x: P.gym.x - 2, y: 0.9, z: P.gym.z - 1, r: 2.6, label: 'Bench press', sub: 'Mash F in rhythm', act: () => this.bench() });
    I({ x: P.gym.x + 2.5, y: 0.9, z: P.gym.z - 1, r: 2.6, label: 'Bench press', sub: 'Mash F in rhythm', act: () => this.bench() });
    // ---------------- bonfire
    I({ x: P.bonfire.x, y: 0.8, z: P.bonfire.z, r: 3.6, label: 'Toss a log on the fire', act: () => {
      Hands.play('throw');
      setTimeout(() => {
        for (let i = 0; i < 40; i++) FX.fire(P.bonfire.x, 0.6, P.bonfire.z, 2.4);
        Audio.sfx('explosion', { x: P.bonfire.x, y: 1, z: P.bonfire.z }, 0.3, 3);
        Director.noise({ type: 'spectacle', x: P.bonfire.x, z: P.bonfire.z, r: 14 });
        reward(0, 1);
      }, 350);
    } });
    // ---------------- grills
    for (const gp of [{ x: -22, z: 15 }, { x: -14, z: 17 }]) I({ x: gp.x, y: 1, z: gp.z, r: 2.4, label: 'Grill a rib', sub: 'Free food, if you cook it yourself', act: () => {
      Hands.play('use');
      Audio.sfx('puff', gp, 0.6, 3);
      FX.smoke(gp.x, 1.1, gp.z, 0.8);
      UI.feed('Sizzling...');
      setTimeout(() => {
        Interact.addItem('meat');
        UI.feed('🍖 Perfectly charred rib acquired.');
      }, 2500);
    } });
    // ---------------- pool
    I({ x: Places.barInside.x + 7.5, y: 1, z: Places.barInside.z + 1.5, r: 2.4, label: 'Play pool', sub: 'Time your shot power', act: () => this.pool() });
  },
  update(dt, t) {
    if (!cur) return;
    cur.t += dt;
    if (Input.hit('KeyQ') && cur.t > 0.5 && cur.quit !== false) {
      UI.feed('You walked away.');
      finish();
      return;
    }
    const done = cur.update(dt, cur.t);
    if (done) finish();
  },

  // ============================================================ ARM WRESTLING
  armWrestle() {
    const P = Places.armWrestle;
    if (Progress.cash < 10) return pay(10, 'the bet');
    const opp = recruit(P.x, P.z, 40, 1, (q) => q.traits.competitive > 0.3 || q.arch === 'biker' || q.arch === 'wrestler')[0];
    if (!opp) return UI.feed('Nobody wants to arm wrestle right now.');
    pay(10, 'the bet');
    P.busy = true;
    const ax = Math.cos(-P.ry), az = Math.sin(-P.ry);
    const pp = { x: P.x - ax * 0.85, z: P.z - az * 0.85 }, po = { x: P.x + ax * 0.75, z: P.z + az * 0.75 };
    Player.pos.set(pp.x, 0, pp.z);
    act(opp, po.x, po.z, { face: P, look: Player.pos, anim: 'armwrestle', hold: null });
    opp.say(bark('challenge'), 3);
    const str = 0.6 + opp.look.muscle * 0.6 + (opp.look.bulk - 1) * 0.6 + (opp.arch === 'wrestler' ? 0.3 : 0);
    const sp = spectators(P.x, P.z, 5, 2.4, 4, 'cheer');
    let bal = 0, stage = 0, mash = 0;
    begin({
      update(dt, t) {
        lookAt(opp.pos.x, 1.3, opp.pos.z, 8, dt);
        if (stage === 0) {
          UI.minigame(`<div class="display" style="font-size:34px">ARM WRESTLING</div>vs <b>${opp.name}</b><br>${t < 1 ? 'READY...' : t < 2 ? 'SET...' : 'GO!'}`);
          if (t > 2.2 && opp.arrived()) stage = 1;
          return;
        }
        if (stage === 1) {
          if (Input.hit('KeyF') || Input.clicked[0]) mash += 1;
          mash = Math.max(0, mash - dt * 3);
          bal += (mash * 0.06 - str * 0.035 * (1 + Math.sin(t * 2) * 0.3)) * dt * 9 - Player.drunk * dt * 0.05;
          opp.char.strain = -bal * 0.6;
          Player.shake = 0.08;
          UI.minigame(`<div class="display" style="font-size:28px">MASH <span class="kbd">F</span>!</div>${meter(0.5 + bal * 0.5, [0.48, 0.52])}<div style="font-size:14px;opacity:.8">${opp.name} ${bal < -0.5 ? 'is crushing you!' : bal > 0.5 ? 'is sweating!' : 'is grunting...'}</div>`);
          if (bal >= 1 || bal <= -1) {
            stage = 2;
            this.won = bal >= 1;
            this.endT = t + 3;
            Audio.sfx('thud', P, 1, 3);
            if (this.won) {
              opp.say(bark('lose'), 3);
              act(opp, opp.pos.x, opp.pos.z, { anim: 'shrug' });
              reward(25, 5, `beat ${opp.name} at arm wrestling`);
              Progress.stats.wins++;
              UI.toast('VICTORY!', `${opp.name} is crying into his beer.`);
              Audio.sfx('cheer', P, 1, 5);
              Hands.play('cheer');
            } else {
              opp.say(bark('win'), 3);
              act(opp, opp.pos.x, opp.pos.z, { anim: 'flex' });
              UI.toast('DEFEAT', 'Your arm is now a noodle.');
              Audio.sfx('boo', P, 0.6, 5);
            }
            Bus.emit('armwrestle', { won: this.won });
          }
          return;
        }
        UI.minigame(this.won ? '<div class="display" style="font-size:34px;color:#ffc533">YOU WIN!</div>' : '<div class="display" style="font-size:34px">YOU LOSE</div>');
        return t > this.endT;
      },
      end() {
        P.busy = false;
        opp.char.strain = 0;
        release(opp);
        sp.forEach(release);
      },
    });
  },

  // ============================================================ MECHANICAL BULL
  buildBull() {
    const b = new Builder();
    const c = 0x5a3220;
    b.add(mat('vcShiny'), geo.sphere(0.5, 12, 10, { sx: 1.5, sy: 0.85, sz: 0.85, color: c }));
    b.add(mat('vcShiny'), geo.sphere(0.32, 10, 8, { x: 0.8, y: 0.25, sx: 1.2, color: c }));
    b.add(mat('vc'), geo.cone(0.06, 0.45, 6, { x: 0.85, y: 0.55, z: 0.25, rx: -0.9, color: 0xf0e6d0 }));
    b.add(mat('vc'), geo.cone(0.06, 0.45, 6, { x: 0.85, y: 0.55, z: -0.25, rx: 0.9, color: 0xf0e6d0 }));
    b.add(mat('vc'), geo.box(0.5, 0.06, 0.9, { y: 0.42, color: 0x1a1210 }));
    b.add(mat('vc'), geo.cyl(0.03, 0.03, 0.4, 6, { x: 0.35, y: 0.5, color: 0xd8b040 }));
    const bull = b.toGroup();
    const piv = new THREE.Group();
    piv.add(bull);
    piv.position.set(Places.bull.x, 1.25, Places.bull.z);
    G.scene.add(piv);
    this.bull = piv;
    this.bullAnim = { t: 0, on: false, int: 0 };
    // idle bull motion
    const self = this;
    window.__bull = piv;
  },
  rideBull() {
    if (!pay(5, 'a bull ride')) return;
    const B = Places.bull;
    let bal = 0, vel = 0, push = 0, nextPush = 1;
    let stage = 0;
    const sp = spectators(B.x, B.z, 7, 4.5, 6.5, 'cheer', 'cheer');
    const piv = this.bull;
    let lastT = 0;
    UI.feed('Hold on to your hat!');
    begin({
      init() {
        Player.sit = { x: B.x, y: 1.25, z: B.z };
      },
      update(dt, t) {
        const sp2 = 1 + t * 0.06;
        if (stage === 0) {
          UI.minigame(`<div class="display" style="font-size:32px">MECHANICAL BULL</div>Move the mouse against the bull to stay centered!`);
          if (t > 2) stage = 1;
          return;
        }
        if (stage === 1) {
          nextPush -= dt;
          if (nextPush <= 0) {
            nextPush = rng.range(0.5, 1.4) / sp2;
            push = rng.range(-1, 1) * (1.6 + t * 0.08);
            Audio.sfx('thud', B, 0.3, 3);
          }
          vel += push * dt * 3.2 + (Input.mouseDX || 0) * 0.004 + bal * dt * 1.2 + Player.drunk * Math.sin(t * 3) * dt;
          vel *= Math.exp(-2.2 * dt);
          bal += vel * dt;
          piv.rotation.set(Math.sin(t * 9 * sp2) * 0.18, piv.rotation.y + push * dt * 1.2, bal * 0.5 + Math.sin(t * 7 * sp2) * 0.1);
          Player.sit.y = 1.25 + Math.abs(Math.sin(t * 9 * sp2)) * 0.18;
          Player.roll = bal * 0.35;
          Player.yaw += push * dt * 1.2;
          Player.shake = 0.12;
          UI.minigame(`<div class="display" style="font-size:30px">${t.toFixed(1)}s</div>${meter(0.5 + bal * 0.5, [0.35, 0.65])}<div style="font-size:13px;opacity:.75">Mouse left/right to balance · 8 seconds = HELL YEAH</div>`);
          if (Math.abs(bal) > 1) {
            stage = 2;
            this.time = t;
            this.endT = t + 2.5;
            Player.sit = null;
            const away = { x: B.x + Math.cos(piv.rotation.y) * 3, z: B.z + Math.sin(piv.rotation.y) * 3 };
            Player.pos.set(away.x, 0, away.z);
            Player.land = 0.5;
            Player.shake = 1;
            Audio.sfx('thud', B, 1, 3);
            const secs = this.time - 2;
            if (secs >= 8) {
              reward(40, 8, `rode the bull for ${secs.toFixed(1)}s`);
              UI.toast('BULL TAMER!', `${secs.toFixed(1)} seconds of pure glory.`);
              Audio.sfx('cheer', B, 1.2, 6);
              Bus.emit('bullRide', { t: secs });
            } else {
              UI.toast('THROWN!', `${secs.toFixed(1)} seconds. The bull wins.`);
              reward(secs > 5 ? 8 : 0, secs > 5 ? 2 : 0);
              Audio.sfx('boo', B, 0.5, 6);
              Bus.emit('bullRide', { t: secs });
            }
            for (const s of sp) s.say(secs >= 8 ? bark('impressed') : rng.pick(['HAHAHA!', 'Ooooh!', 'Get back on, cowboy!']), 2);
          }
          return;
        }
        piv.rotation.x = damp(piv.rotation.x, 0, 3, dt);
        piv.rotation.z = damp(piv.rotation.z, 0, 3, dt);
        Player.roll = 0;
        return t > this.endT;
      },
      end() {
        sp.forEach(release);
        Player.roll = 0;
        piv.rotation.set(0, piv.rotation.y, 0);
      },
    });
  },

  // ============================================================ DARTS
  darts() {
    const D = Places.dartboard;
    const board = new THREE.Vector3(D.x + 2.43, 1.73, D.z);
    Player.pos.set(D.x, 0, D.z);
    let thrown = 0, score = 0, cool = 0;
    const darts = [];
    const aim = { x: 0, y: 0 };
    begin({
      init() {
        Player.lookLock = true;
        Hands.hold('dart');
      },
      update(dt, t) {
        lookAt(board.x, board.y, board.z, 10, dt);
        // aim reticle wobble (more when drunk)
        const wob = 0.05 + Player.drunk * 0.12;
        aim.x = clamp(aim.x + (Input.mouseDX || 0) * 0.0015 + Math.sin(t * 2.1) * wob * dt * 3, -0.35, 0.35);
        aim.y = clamp(aim.y - (Input.mouseDY || 0) * 0.0015 + Math.cos(t * 1.7) * wob * dt * 3, -0.35, 0.35);
        cool -= dt;
        if ((Input.clicked[0] || Input.hit('KeyF')) && cool <= 0 && thrown < 3) {
          cool = 0.7;
          thrown++;
          Hands.play('throw');
          const off = Math.hypot(aim.x, aim.y) + rng() * 0.03;
          const pts = off < 0.025 ? 50 : off < 0.06 ? 25 : off < 0.11 ? 15 : off < 0.16 ? 10 : off < 0.23 ? 5 : 0;
          score += pts;
          const d = itemMesh('dart');
          d.position.set(board.x - 0.06, board.y + aim.y, board.z - aim.x);
          d.rotation.y = -Math.PI / 2;
          G.scene.add(d);
          darts.push(d);
          setTimeout(() => {
            Audio.sfx('bonk', board, 0.4, 2);
            UI.feed(pts === 50 ? '🎯 <b>BULLSEYE!</b>' : pts ? `Dart: ${pts} points` : 'Missed the board. Embarrassing.');
          }, 250);
        }
        UI.minigame(`<div class="display" style="font-size:28px">DARTS · ${score} pts</div>Darts left: ${3 - thrown} · Mouse to aim · Click to throw<div class="meter" style="width:120px;height:120px;border-radius:50%;margin:8px auto;background:radial-gradient(circle,#d02020 0 6%,#20a040 6% 12%,#f0e8d0 12% 30%,#111 30% 50%,#f0e8d0 50% 70%,#111 70% 100%)"><u style="left:${50 + aim.x * 140}%;top:${50 - aim.y * 140}%;width:8px;height:8px;margin:-4px;border-radius:50%;background:#3ff3ff;bottom:auto"></u></div>`);
        if (thrown >= 3 && cool <= -1.2) {
          if (score >= 60) {
            reward(Math.floor(score / 3), 3, `darts: ${score} points`);
            Bus.emit('darts', { score });
          } else UI.feed(`Darts: ${score} points. Keep practicing.`);
          return true;
        }
      },
      end() {
        for (const d of darts) setTimeout(() => G.scene.remove(d), 8000);
        Player.lookLock = false;
      },
    });
  },

  // ============================================================ ARCADE (DINO DASH)
  arcade(a) {
    if (!pay(1, 'a game')) return;
    Player.pos.set(a.x, 0, a.z);
    const cvs = document.createElement('canvas');
    cvs.width = 640;
    cvs.height = 300;
    cvs.style.cssText = 'display:block;margin:6px auto;border:4px solid #ff40a0;box-shadow:0 0 30px #ff40a0;image-rendering:pixelated;background:#120820';
    const x = cvs.getContext('2d');
    let dy = 0, vy = 0, obs = [], spd = 260, score = 0, dead = false, spawn = 1;
    begin({
      init() {
        UI.minigame(' ');
        UI.hud.mg.innerHTML = '<div class="display" style="font-size:26px;color:#ff40a0">DINO DASH</div>';
        UI.hud.mg.appendChild(cvs);
        UI.hud.mg.appendChild(Object.assign(document.createElement('div'), { innerHTML: 'SPACE / click to jump · Q to quit' }));
        UI.hud.mg.style.bottom = '18%';
      },
      update(dt, t) {
        lookAt(a.x + 1.0, 1.35, a.z, 8, dt);
        if (!dead) {
          if ((Input.hit('Space') || Input.clicked[0]) && dy === 0) vy = 560;
          vy -= 1500 * dt;
          dy = Math.max(0, dy + vy * dt);
          if (dy === 0) vy = 0;
          spd += dt * 12;
          spawn -= dt;
          if (spawn <= 0) {
            spawn = rng.range(0.7, 1.6) * (300 / spd);
            obs.push({ x: 660, w: rng.range(18, 34), h: rng.range(28, 60), bird: rng() < 0.2 });
          }
          for (const o of obs) o.x -= spd * dt;
          obs = obs.filter((o) => o.x > -50);
          score += dt * 10;
          for (const o of obs) {
            const oy = o.bird ? 70 : 0;
            if (o.x < 110 && o.x + o.w > 70 && dy < o.h + oy && dy + 50 > oy) dead = true;
          }
          if (dead) {
            this.endT = t + 2;
            Audio.sfx('buzzer', null, 0.5);
          }
        }
        // draw
        x.fillStyle = '#120820';
        x.fillRect(0, 0, 640, 300);
        x.fillStyle = '#2a1050';
        for (let i = 0; i < 8; i++) x.fillRect(((i * 97 - t * 30) % 700 + 700) % 700 - 30, 150 - (i % 3) * 20, 60, 100);
        x.fillStyle = '#ff40a0';
        x.fillRect(0, 250, 640, 4);
        // dino
        const by = 250 - 50 - dy;
        x.fillStyle = dead ? '#ff3030' : '#40ffa0';
        x.fillRect(70, by + 10, 34, 30);
        x.fillRect(90, by, 26, 18);
        x.fillRect(74, by + 40, 8, 10 - (Math.floor(t * 12) % 2) * 4);
        x.fillRect(92, by + 40, 8, 6 + (Math.floor(t * 12) % 2) * 4);
        x.fillRect(58, by + 16, 14, 8);
        x.fillStyle = '#120820';
        x.fillRect(106, by + 4, 4, 4);
        for (const o of obs) {
          x.fillStyle = o.bird ? '#ffd040' : '#ff8a20';
          if (o.bird) x.fillRect(o.x, 250 - 70 - 20, o.w + 10, 14);
          else x.fillRect(o.x, 250 - o.h, o.w, o.h);
        }
        x.fillStyle = '#fff';
        x.font = 'bold 22px monospace';
        x.fillText('SCORE ' + Math.floor(score), 460, 34);
        if (dead) {
          x.font = 'bold 40px Impact, sans-serif';
          x.fillText('GAME OVER', 220, 140);
        }
        if (dead && t > this.endT) {
          const s = Math.floor(score);
          if (s > 150) reward(Math.floor(s / 50), 1, `DINO DASH high score ${s}`);
          Bus.emit('arcade', { score: s });
          return true;
        }
      },
      end() {
        UI.hud.mg.style.bottom = '';
      },
    });
  },

  // ============================================================ BENCH PRESS
  bench() {
    let reps = 0, bar = 0, phase = 0, fatigue = 0;
    begin({
      update(dt, t) {
        Player.pitch = damp(Player.pitch, 0.9, 4, dt);
        const target = 0.5 + Math.sin(t * 2.2) * 0.35;
        if (Input.hit('KeyF') || Input.clicked[0]) {
          const ok = Math.abs(bar - target) < 0.2;
          bar += ok ? 0.32 - fatigue * 0.1 : 0.08;
          fatigue += 0.04;
        }
        bar = Math.max(0, bar - dt * (0.35 + fatigue * 0.3));
        if (bar >= 1) {
          bar = 0;
          reps++;
          Audio.sfx('grunt', null, 0.6);
          Player.shake = 0.3;
          if (reps % 3 === 0) UI.feed(`${reps} reps! Feel the burn.`);
        }
        UI.minigame(`<div class="display" style="font-size:28px">BENCH PRESS · ${reps} reps</div>${meter(bar, [target - 0.1, target + 0.1])}<div style="font-size:13px;opacity:.8">Hit F when the bar is in the blue zone · Q to stop</div>`);
        if (t > 25 || fatigue > 2.2) {
          reward(reps * 2, Math.floor(reps / 3), `${reps} bench reps`);
          Bus.emit('bench', { reps });
          return true;
        }
      },
      end() {
        Player.pitch = 0;
      },
    });
  },

  // ============================================================ POOL
  pool() {
    let shots = 0, potted = 0, pow = 0, dir = 1, cool = 0;
    begin({
      update(dt, t) {
        lookAt(Places.barInside.x + 7.5, 0.9, Places.barInside.z + 1.5, 6, dt);
        pow += dir * dt * 1.4;
        if (pow > 1) (pow = 1), (dir = -1);
        if (pow < 0) (pow = 0), (dir = 1);
        cool -= dt;
        if ((Input.hit('KeyF') || Input.clicked[0]) && cool <= 0 && shots < 5) {
          cool = 0.8;
          shots++;
          Hands.play('use');
          Audio.sfx('clink', Places.barInside, 0.8, 2);
          const ok = Math.abs(pow - 0.62) < 0.12 - Player.drunk * 0.05;
          if (ok || rng() < 0.15) {
            potted++;
            setTimeout(() => {
              Audio.sfx('bonk', Places.barInside, 0.5, 2);
              UI.feed('🎱 Potted!');
            }, 400);
          } else setTimeout(() => UI.feed(pow > 0.75 ? 'Way too hard. Ball jumped the table.' : 'Miss.'), 400);
        }
        UI.minigame(`<div class="display" style="font-size:28px">POOL · ${potted}/${shots}</div>${meter(pow, [0.5, 0.74])}<div style="font-size:13px;opacity:.8">Shoot (F) in the blue zone · 5 shots</div>`);
        if (shots >= 5 && cool < -0.5) {
          if (potted >= 3) reward(potted * 4, 2, `potted ${potted} balls`);
          Bus.emit('pool', { potted });
          return true;
        }
      },
    });
  },

  // ============================================================ DRINKING CONTEST
  drinkingContest() {
    if (!pay(10, 'the drinking contest')) return;
    const B = Places.barCounter;
    const opp = recruit(B.x, B.z, 30, 1, (q) => q.traits.drunk > 0.4)[0];
    if (!opp) {
      Progress.cash += 10;
      return UI.feed('Nobody brave enough to drink against you. Yet.');
    }
    act(opp, B.x + 1.2, B.z + 0.4, { face: { x: B.x, z: B.z - 3 }, anim: 'drink', hold: 'mug' });
    opp.say('Three mugs. Go!', 3);
    const sp = spectators(B.x, B.z + 1, 5, 2, 3.5, 'cheer');
    let mine = 0, theirs = 0, gulp = 0, oppT = 0, stage = 0;
    const oppRate = 0.22 + opp.traits.drunk * 0.18;
    begin({
      init() {
        Hands.hold('mug');
      },
      update(dt, t) {
        if (stage === 0) {
          UI.minigame(`<div class="display" style="font-size:32px">DRINKING CONTEST</div>vs ${opp.name} · ${t < 2 ? 'GET READY' : 'CHUG!'}`);
          if (t > 2) stage = 1;
          return;
        }
        if (stage === 1) {
          if (Input.hit('KeyF') || Input.clicked[0]) {
            gulp += 0.07 - Player.drunk * 0.02;
            Audio.sfx('clink', null, 0.15);
          }
          gulp = Math.max(0, gulp - dt * 0.03);
          if (gulp >= 1) {
            gulp = 0;
            mine++;
            Player.drunk = Math.min(1.2, Player.drunk + 0.15);
            Progress.stats.beers++;
            Audio.sfx('gulp', null, 0.6);
          }
          oppT += dt * oppRate * (0.8 + rng() * 0.4);
          if (oppT >= 1) {
            oppT = 0;
            theirs++;
            opp.say('*GULP*', 1);
          }
          Player.pitch = damp(Player.pitch, 0.5 * gulp - 0.3, 6, dt);
          UI.minigame(`<div class="display" style="font-size:26px">YOU ${mine}/3 — ${theirs}/3 ${opp.name}</div>${meter(gulp)}<div style="font-size:13px;opacity:.8">Mash F to chug</div>`);
          if (mine >= 3 || theirs >= 3) {
            stage = 2;
            this.won = mine >= 3;
            this.endT = t + 3;
            if (this.won) {
              reward(30, 6, `out-drank ${opp.name}`);
              UI.toast('CHAMPION OF THE CHUG!', 'Your liver files a complaint.');
              opp.say(bark('lose'), 3);
              Progress.stats.wins++;
            } else {
              UI.toast('OUT-DRUNK', `${opp.name} wipes his beard and laughs at you.`);
              opp.say(bark('win'), 3);
            }
            Audio.sfx(this.won ? 'cheer' : 'boo', B, 1, 5);
            Bus.emit('drinkContest', { won: this.won });
          }
          return;
        }
        return t > this.endT;
      },
      end() {
        release(opp);
        sp.forEach(release);
        Player.pitch = 0;
      },
    });
  },
};
