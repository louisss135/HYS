// Player interactions: contextual prompts, inventory & item use, buying, sitting, NPC talk/fight, vehicles, pickups & throwing.
import * as THREE from 'three';
import { G } from '../render/renderer.js';
import { Input } from '../core/input.js';
import { Progress, saveProgress } from '../core/settings.js';
import { Player } from './player.js';
import { Hands } from './hands.js';
import { UI } from '../ui/ui.js';
import { Interactables, Spots } from '../world/props.js';
import { Places } from '../world/map.js';
import { Vehicles } from '../vehicles/vehicle.js';
import { NPCs, NPCSys } from '../chars/npc.js';
import { bark } from '../chars/dialogue.js';
import { ITEM_INFO, itemMesh } from '../chars/items.js';
import { FX } from '../fx/particles.js';
import { Col } from '../world/collide.js';
import { Nav } from '../world/nav.js';
import { Bus } from '../core/bus.js';
import { Audio } from '../audio/audio.js';
import { clamp, rng, dampAngle } from '../core/util.js';
import { inWater } from '../world/ground.js';

const _v = new THREE.Vector3();
const Pickups = [];

function addItem(id, n = 1) {
  const inv = Interact.inv;
  for (const s of inv) if (s && s.id === id) {
    s.n += n;
    return true;
  }
  const i = inv.findIndex((s) => !s);
  if (i < 0) {
    UI.feed('Inventory full! Drop something (G).');
    return false;
  }
  inv[i] = { id, n };
  return true;
}
function takeItem(i) {
  const s = Interact.inv[i];
  if (!s) return null;
  s.n--;
  if (s.n <= 0) Interact.inv[i] = null;
  return s.id;
}
export function pay(amount, what) {
  if (Progress.cash < amount) {
    UI.feed(`Not enough cash for ${what} ($${amount}). Win some contests!`);
    Audio.ui('deny');
    return false;
  }
  Progress.cash -= amount;
  Audio.ui('cash');
  return true;
}
export function reward(cash, rep, why) {
  Progress.cash += cash;
  Progress.hellYeah += rep;
  if (why) UI.feed(`<b style="color:#ffc533">+$${cash}</b>${rep ? ` · +${rep} rep` : ''} — ${why}`);
  saveProgress();
}

export const Interact = {
  inv: [{ id: 'beer', n: 2 }, { id: 'cigar', n: 1 }, null, null, null],
  sel: 0,
  focus: null,
  punchSide: 0,
  fightT: 0,
  init() {},
  preUpdate(dt, t) {
    // vehicle driving controls happen before player update
    const v = Player.vehicle;
    if (v) {
      const th = (Input.down('KeyW') ? 1 : 0) - (Input.down('KeyS') ? 1 : 0);
      const st = (Input.down('KeyA') ? 1 : 0) - (Input.down('KeyD') ? 1 : 0);
      v.control(th, Input.down('KeyS') && v.fwdSpeed > 1 ? 1 : 0, st, Input.down('Space'));
      if (Input.hit('KeyC')) {
        Player.chase = !Player.chase;
        Player._chaseInit = false;
        Player.yaw = 0;
        Player.pitch = Player.chase ? 0.1 : -0.05;
      }
      if (Input.hit('KeyH')) Audio.horn(v);
    }
  },
  update(dt, t) {
    // item selection
    for (let i = 0; i < 5; i++) if (Input.hit('Digit' + (i + 1))) this.sel = i;
    if (Input.wheel) this.sel = (this.sel + (Input.wheel > 0 ? 1 : 4)) % 5;
    const cur = this.inv[this.sel];
    Hands.hold(Hands.override || (Player.vehicle ? null : cur ? cur.id : null));
    this.updatePickups(dt);
    if (Player.vehicle) {
      UI.prompt('E', 'Exit ' + Player.vehicle.spec.name, 'C: camera · H: horn · SPACE: handbrake');
      if (Input.hit('KeyE')) this.exitVehicle();
      else this.vehicleNPCHits(Player.vehicle);
      return;
    }
    if (Player.sit) {
      UI.prompt('E', 'Stand up', cur && ITEM_INFO[cur.id] ? `F: ${ITEM_INFO[cur.id].use} ${ITEM_INFO[cur.id].name}` : '');
      if (Input.hit('KeyE')) this.standUp();
      if (Input.hit('KeyF')) this.useItem();
      return;
    }
    if (Player.frozen) return;
    // find focus
    const f = this.findFocus();
    this.focus = f;
    if (f) UI.prompt(f.key || 'E', f.label, f.sub);
    else if (cur && ITEM_INFO[cur.id]) UI.prompt('F', `${cap(ITEM_INFO[cur.id].use)} ${ITEM_INFO[cur.id].name}`, 'Right-click: throw · G: drop');
    else UI.prompt(null);
    if (f && Input.hit('KeyE')) f.act();
    if (Input.hit('KeyF') || (Input.clicked[0] && Input.locked)) this.useItem();
    if (Input.clicked[2] && Input.locked) this.throwItem();
    if (Input.hit('KeyG')) this.dropItem();
    if (Input.hit('KeyH')) this.shout();
  },
  findFocus() {
    const cam = G.camera;
    const fwd = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bs = 1e9;
    const consider = (x, y, z, reach, mk) => {
      const dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > reach) return;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / (d || 1);
      if (dot < 0.8 && d > 1.0) return;
      const s = d * (2 - dot);
      if (s < bs) {
        bs = s;
        best = mk;
      }
    };
    for (const it of Interactables) {
      if (it.cond && !it.cond()) continue;
      consider(it.x, it.y ?? 1.1, it.z, it.r || 2.6, it);
    }
    for (const p of Pickups) if (p.rest) consider(p.pos.x, p.pos.y, p.pos.z, 2.4, { label: 'Pick up ' + ITEM_INFO[p.id].name, act: () => this.pickup(p) });
    for (const v of Vehicles) {
      if (v.driver && v.driver !== Player && (!v.driver.isNPCDriver || v.speed > 3)) continue;
      if (v.locked) continue;
      consider(v.pos.x, v.pos.y + 1, v.pos.z, v.radius + 1.6, { label: (v.driver ? 'Steal ' : 'Drive ') + v.spec.name, sub: v.driver ? 'Kick the driver out. Rude.' : '', act: () => this.enterVehicle(v) });
    }
    for (const n of NPCs) {
      if (n.role === 'cook' || n.knockT > 0) continue;
      consider(n.pos.x, n.pos.y + (n.seatY || 0) + 1.5 * n.char.s, n.pos.z, 2.4, { label: 'Talk to ' + n.name, sub: n.traits.competitive > 0.65 ? 'F: punch · looks competitive' : 'F: punch', act: () => this.talk(n) });
    }
    for (const s of Spots) {
      if (s.type !== 'seat' || s.owner || s.lie === undefined && s.anim === 'sunbathe') continue;
      consider(s.x, (s.y || 0.45) + 0.3, s.z, 1.9, { label: 'Sit down', act: () => this.sitDown(s) });
    }
    return best;
  },
  // ------------------------------------------------ items
  useItem() {
    const i = this.sel;
    const cur = this.inv[i];
    if (Hands.busy()) return;
    if (!cur) return this.punch();
    const info = ITEM_INFO[cur.id];
    if (!info) return;
    if (info.use === 'drink') {
      Hands.play('drink', () => {
        takeItem(i);
        Player.drunk = Math.min(1.2, Player.drunk + 0.13);
        Progress.stats.beers++;
        Bus.emit('playerDrink', {});
        if (Progress.stats.beers % 5 === 0) UI.feed(`${Progress.stats.beers} beers down. Legend status approaching.`);
      });
      Audio.sfx('gulp', G.camera.position, 0.8, 0.4);
    } else if (info.use === 'smoke') {
      Hands.play('smoke', () => {
        if (cur.id === 'cig' || rng() < 0.34) takeItem(i);
      });
      Audio.sfx('puff', G.camera.position, 0.5, 0.6);
    } else if (info.use === 'eat') {
      Hands.play('eat', () => {
        takeItem(i);
        Progress.stats.burgers++;
        Player.drunk = Math.max(0, Player.drunk - 0.15);
        Player.health = Math.min(100, Player.health + 25);
        Bus.emit('playerEat', {});
      });
      Audio.sfx('munch', G.camera.position, 0.7, 0.5);
    } else if (info.use === 'launch') {
      Hands.play('use', () => {
        takeItem(i);
        const f = _v.set(0, 0, -1).applyQuaternion(G.camera.quaternion);
        Bus.emit('launchFirework', { x: Player.pos.x + f.x * 1.5, z: Player.pos.z + f.z * 1.5 });
      });
    } else if (info.use === 'swing') {
      Hands.play('swing');
      setTimeout(() => this.meleeHit(30, 2.2), 180);
    }
  },
  punch() {
    if (Hands.busy()) return;
    this.punchSide ^= 1;
    Hands.play(this.punchSide ? 'punchR' : 'punchL');
    setTimeout(() => this.meleeHit(18, 1.9), 120);
  },
  meleeHit(dmg, reach) {
    const cam = G.camera;
    const fwd = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bd = reach;
    for (const n of NPCs) {
      const dx = n.pos.x - Player.pos.x, dz = n.pos.z - Player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bd) continue;
      if ((dx * fwd.x + dz * fwd.z) / (d || 1) < 0.7) continue;
      best = n;
      bd = d;
    }
    Audio.sfx('swoosh', cam.position, 0.4, 0.5);
    if (!best) return;
    this.hitNPC(best, dmg);
  },
  hitNPC(n, dmg) {
    const cam = G.camera;
    Audio.sfx('punch', n.pos, 1, 0.4);
    FX.spark(n.pos.x, n.pos.y + 1.5, n.pos.z, 4, 0.3);
    n.hp -= dmg;
    n.anger = Math.min(1, n.anger + 0.5);
    Progress.stats.fights++;
    Bus.emit('noise', { type: 'fight', x: n.pos.x, z: n.pos.z, r: 18 });
    NPCSys.broadcast({ type: 'fight', x: n.pos.x, z: n.pos.z, r: 16 });
    if (n.hp <= 0) {
      n.knockT = 6;
      n.hp = 100;
      n.scripted = null;
      n.fightPlayer = false;
      UI.feed(`You knocked out <b>${n.name}</b>.`);
      Bus.emit('knockout', { npc: n });
      reward(0, 2);
      return;
    }
    n.char.play('hit', 0.05);
    n.char.actT = 0;
    if (n.fixed) {
      n.say(bark('annoyed'));
      return;
    }
    // fight back or flee depending on personality
    if (n.traits.aggressive + n.traits.confident * 0.5 > 0.7 || n.arch === 'wrestler' || n.arch === 'biker') this.startNPCFight(n);
    else n.startFlee(Player.pos.x, Player.pos.z, 20);
  },
  startNPCFight(n) {
    if (n.fightPlayer) return;
    n.fightPlayer = true;
    if (n.task) n.setTask(null);
    if (n.group) n.group.leave(n);
    n.say(bark('fightStart'));
    let cd = 0.8;
    n.scripted = {
      t: 0,
      update(npc, dt) {
        this.t += dt;
        const dx = Player.pos.x - npc.pos.x, dz = Player.pos.z - npc.pos.z;
        const d = Math.hypot(dx, dz);
        npc.yaw = dampAngle(npc.yaw, Math.atan2(dx, dz), 8, dt);
        npc.lookAt = Player.pos;
        if (d > 1.4 && d < 25) {
          npc.path = [{ x: Player.pos.x - (dx / d) * 1.1, z: Player.pos.z - (dz / d) * 1.1 }];
          npc.pathI = 0;
          npc.running = d > 4;
        } else {
          npc.path = null;
          npc.char.play(npc.char.anim === 'punch' && npc.char.actT < 0.35 ? 'punch' : 'fight', 0.1);
          cd -= dt;
          if (cd <= 0 && d < 1.6) {
            cd = 0.9 + npc.rnd() * 0.8;
            npc.char.play('punch', 0.05);
            npc.char.actT = 0;
            setTimeout(() => {
              if (Math.hypot(Player.pos.x - npc.pos.x, Player.pos.z - npc.pos.z) < 1.9 && !Player.vehicle) Interact.hurtPlayer(8 + npc.look.bulk * 6, npc);
            }, 200);
          }
        }
        if (d > 25 || this.t > 40 || Player.vehicle) {
          npc.scripted = null;
          npc.fightPlayer = false;
          npc.lookAt = null;
          npc.running = false;
          npc.say(bark('win'));
        }
      },
    };
  },
  hurtPlayer(dmg, from) {
    Player.health -= dmg;
    Player.shake = Math.min(1, Player.shake + 0.5);
    G.grade.uniforms.hurt.value = 1;
    Audio.sfx('punch', G.camera.position, 1, 0.5);
    if (from) {
      const dx = Player.pos.x - from.pos.x, dz = Player.pos.z - from.pos.z, d = Math.hypot(dx, dz) || 1;
      Player.vel.x += (dx / d) * 3;
      Player.vel.z += (dz / d) * 3;
    }
    if (Player.health <= 0) {
      Player.health = 100;
      Bus.emit('playerKO', { by: from });
      UI.toast('KNOCKED OUT', 'You wake up by the bonfire with a headache and a story.', 3500);
      UI.fade(1);
      setTimeout(() => {
        Player.pos.set(3, 0, 10);
        Player.vel.set(0, 0, 0);
        Progress.cash = Math.max(0, Progress.cash - 10);
        UI.fade(0);
      }, 700);
      for (const n of NPCs) if (n.fightPlayer) {
        n.scripted = null;
        n.fightPlayer = false;
        n.say(bark('win'));
      }
    }
  },
  shout() {
    if (Hands.busy()) return;
    Hands.play('cheer');
    Audio.shout();
    UI.feed('<b>YOU:</b> HELL YEAH!');
    for (const n of NPCSys.near(Player.pos.x, Player.pos.z, 14)) {
      if (n.fixed || n.scripted) continue;
      if (n.traits.loud + n.traits.friendly > 0.9 && n.rnd() < 0.8) setTimeout(() => {
        n.say('HELL YEAH!', 2);
        n.reactAnim('cheer', 2);
      }, 200 + n.rnd() * 600);
    }
  },
  talk(n) {
    n.lookAt = Player.pos;
    setTimeout(() => (n.lookAt = null), 4000);
    if (n.fightPlayer) return;
    if (n.anger > 0.6) {
      n.say(bark('annoyed'));
      return;
    }
    const tr = n.traits;
    let line;
    if (n.role === 'bartender') line = bark('bartender');
    else if (n.role === 'mechanic') line = bark('mechanic');
    else if (tr.competitive > 0.65 && rng() < 0.5) {
      line = bark('challenge');
      Bus.emit('challengeOffer', { npc: n });
    } else line = rng() < 0.5 ? bark('chatter') : bark('greet');
    n.say(line, 3.5);
    if (!n.task || n.task.type !== 'spot') n.char.play('talk');
    Progress.hellYeah += 0;
    if (Hands.itemId === 'beer' || Hands.itemId === 'can' || Hands.itemId === 'mug') {
      setTimeout(() => n.say('Cheers to that!', 2), 1800);
    }
  },
  sitDown(s) {
    s.owner = Player;
    Player.sit = { x: s.x, y: (s.y || 0.45) - 0.37, z: s.z, spot: s };
    Player.yaw = s.face + Math.PI;
    Player.pitch = -0.1;
  },
  standUp() {
    const s = Player.sit;
    if (s.spot) s.spot.owner = null;
    Player.sit = null;
    const p = Nav.free(s.x + Math.sin(s.spot.face) * 0.8, s.z + Math.cos(s.spot.face) * 0.8, 3) || { x: s.x, z: s.z + 1 };
    Player.pos.set(p.x, 0, p.z);
  },
  // ------------------------------------------------ pickups & throwing
  spawnPickup(id, pos, vel) {
    const m = itemMesh(id);
    if (!m) return;
    G.scene.add(m);
    const p = { id, mesh: m, pos: pos.clone(), vel: vel.clone(), rot: new THREE.Vector3(rng() * 5, rng() * 5, rng() * 5), rest: false, t: 0 };
    Pickups.push(p);
    return p;
  },
  throwItem() {
    const cur = this.inv[this.sel];
    if (!cur || Hands.busy()) return;
    Hands.play('throw');
    setTimeout(() => {
      const id = takeItem(this.sel);
      if (!id) return;
      const cam = G.camera;
      const f = new THREE.Vector3(0, 0.1, -1).applyQuaternion(cam.quaternion).normalize();
      const p = this.spawnPickup(id, cam.position.clone().addScaledVector(f, 0.5), f.multiplyScalar(14).add(Player.vel));
      if (p) p.thrown = true;
    }, 220);
  },
  dropItem() {
    const cur = this.inv[this.sel];
    if (!cur) return;
    const id = takeItem(this.sel);
    const cam = G.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.spawnPickup(id, cam.position.clone().addScaledVector(f, 0.4), new THREE.Vector3(f.x * 1.5, 0.5, f.z * 1.5));
  },
  pickup(p) {
    if (!addItem(p.id)) return;
    G.scene.remove(p.mesh);
    Pickups.splice(Pickups.indexOf(p), 1);
    Hands.play('grab');
    Audio.ui('pick');
  },
  updatePickups(dt) {
    for (let i = Pickups.length - 1; i >= 0; i--) {
      const p = Pickups[i];
      p.t += dt;
      if (!p.rest) {
        p.vel.y -= 18 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.rot.x * dt;
        p.mesh.rotation.z += p.rot.z * dt;
        // NPC hit
        if (p.thrown)
          for (const n of NPCs) {
            if (Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) < 0.5 && p.pos.y > n.pos.y && p.pos.y < n.pos.y + 2) {
              n.react({ type: 'bump', x: Player.pos.x, z: Player.pos.z });
              n.anger += 0.4;
              n.say(bark('hit'));
              if (n.anger > 0.8 && !n.fixed && (n.traits.aggressive > 0.5)) this.startNPCFight(n);
              p.vel.multiplyScalar(-0.2);
              p.thrown = false;
              Audio.sfx('bonk', n.pos, 0.8, 0.5);
            }
          }
        const g = Col.heightAt(p.pos.x, p.pos.z, 0.5, p.pos.y);
        const r = Col.resolve(p.pos.x, p.pos.z, 0.05, p.pos.y, 0.1);
        if (r.hit) {
          p.pos.x = r.x;
          p.pos.z = r.z;
          p.vel.x *= -0.4;
          p.vel.z *= -0.4;
        }
        if (p.pos.y < g + 0.05) {
          p.pos.y = g + 0.05;
          const glass = p.id === 'beer' || p.id === 'mug';
          if (glass && p.thrown && Math.abs(p.vel.y) > 5) {
            // smash!
            FX.spark(p.pos.x, p.pos.y, p.pos.z, 12, 0.4);
            FX.splash(p.pos.x, p.pos.y, p.pos.z, 0.4);
            Audio.sfx('smash', p.pos, 1, 0.5);
            Bus.emit('noise', { type: 'smash', x: p.pos.x, z: p.pos.z, r: 10 });
            G.scene.remove(p.mesh);
            Pickups.splice(i, 1);
            continue;
          }
          if (Math.abs(p.vel.y) > 1.5) {
            p.vel.y *= -0.35;
            p.vel.x *= 0.6;
            p.vel.z *= 0.6;
            Audio.sfx('clink', p.pos, 0.4, 0.5);
          } else {
            p.rest = true;
            p.mesh.rotation.set(Math.PI / 2, rng() * 6, 0);
            p.pos.y = g + 0.04;
          }
        }
        if (inWater(p.pos.x, p.pos.z) && p.pos.y < 0.1) {
          FX.splash(p.pos.x, 0.1, p.pos.z, 0.5);
          G.scene.remove(p.mesh);
          Pickups.splice(i, 1);
          continue;
        }
      }
      p.mesh.position.copy(p.pos);
      if (p.t > 180) {
        G.scene.remove(p.mesh);
        Pickups.splice(i, 1);
      }
    }
  },
  // ------------------------------------------------ vehicles
  enterVehicle(v) {
    if (v.driver && v.driver.isNPCDriver) {
      const npc = v.driver.npc;
      v.driver.eject && v.driver.eject();
      if (npc) npc.say(bark('annoyed'));
    }
    if (Player.sit) this.standUp();
    Player.vehicle = v;
    v.driver = Player;
    Player.chase = false;
    Player.yaw = 0;
    Player.pitch = -0.05;
    Audio.engineStart(v);
    UI.feed(`You hop into the <b>${v.spec.name}</b>. W/S throttle, A/D steer.`);
    Bus.emit('enterVehicle', { v });
  },
  exitVehicle(silent) {
    const v = Player.vehicle;
    if (!v) return;
    v.driver = null;
    v.control(0, 1, 0, false);
    Player.vehicle = null;
    Player.resetFov();
    const side = v.spec.ride ? 1.2 : v.spec.wid / 2 + 0.8;
    const s = Math.sin(v.heading + Math.PI / 2), c = Math.cos(v.heading + Math.PI / 2);
    let p = Nav.free(v.pos.x + s * side, v.pos.z + c * side, 6) || { x: v.pos.x + s * side, z: v.pos.z + c * side };
    if (inWater(p.x, p.z)) p = Nav.free(p.x, p.z, 20) || p;
    Player.pos.set(p.x, Math.max(0, v.pos.y), p.z);
    Player.vel.set(0, 0, 0);
    Player.yaw = v.heading + Math.PI;
    Player.pitch = 0;
    if (!silent) Audio.ui('door');
  },
  vehicleNPCHits(v) {
    const sp = v.speed;
    if (sp < 3) return;
    for (const n of NPCs) {
      if (n.knockT > 0 || n.inVehicle) continue;
      const dx = n.pos.x - v.pos.x, dz = n.pos.z - v.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < v.spec.wid * 0.55 + 0.4 && n.pos.y < v.pos.y + 2) {
        n.react({ type: 'carhit', x: v.pos.x, z: v.pos.z });
        const nd = d || 1;
        n.pos.x += (dx / nd) * 1.5;
        n.pos.z += (dz / nd) * 1.5;
        Audio.sfx('thud', n.pos, 1, 0.4);
        v.vel.multiplyScalar(0.85);
        Player.shake = 0.4;
        Bus.emit('noise', { type: 'crash', x: n.pos.x, z: n.pos.z, r: 15 });
      } else if (d < 9 && sp > 6 && !n.scripted && !n.fixed) {
        // dodge!
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
        if ((dx * fx + dz * fz) > 0 && Math.abs(dx * fz - dz * fx) < 2.5) n.startFlee(v.pos.x, v.pos.z, 8);
      }
    }
  },
};
function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
Interact.addItem = addItem;
