// Fully synthesized audio (Web Audio API): procedural rock/metal music, positional SFX, engines, ambience layers.
import * as THREE from 'three';
import { Settings } from '../core/settings.js';
import { G } from '../render/renderer.js';
import { rng, clamp } from '../core/util.js';

let ctx = null, master, musicBus, sfxBus, ambBus, comp, noiseBuf, distCurve;
const _f = new THREE.Vector3(), _u = new THREE.Vector3();

function mkNoise() {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function mkDist(k = 40) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}
function noiseSrc(loop = true) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = loop;
  s.loopStart = Math.random();
  return s;
}
function env(g, t, a, peak, d, sus = 0, r = 0.1) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + d);
  if (sus) g.gain.exponentialRampToValueAtTime(0.0001, t + a + d + r);
}
function panner(pos, ref = 4, max = 120) {
  const p = ctx.createPanner();
  p.panningModel = 'equalpower';
  p.distanceModel = 'inverse';
  p.refDistance = ref;
  p.maxDistance = max;
  p.rolloffFactor = 1.1;
  if (pos) setPos(p, pos);
  return p;
}
function near(x, z, r) {
  return () => {
    const c = G.camera.position;
    return (c.x - x) ** 2 + (c.z - z) ** 2 < r * r;
  };
}
function setPos(p, pos) {
  if (p.positionX) {
    p.positionX.value = pos.x;
    p.positionY.value = pos.y || 1;
    p.positionZ.value = pos.z;
  } else p.setPosition(pos.x, pos.y || 1, pos.z);
}

// ---------------------------------------------------------------- music generator
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const SONGS = [
  { name: 'Highway to Hell Yeah', bpm: 132, root: 40, riff: [0, 0, 3, 0, 5, 0, 3, 7, 0, 0, 3, 0, 10, 8, 7, 5], drum: 'rock' },
  { name: 'Dino Stomp', bpm: 104, root: 38, riff: [0, -1, 0, -1, 3, 3, 5, 3, 0, -1, 0, -1, 7, 6, 5, 3], drum: 'heavy' },
  { name: 'Burnout Boogie', bpm: 150, root: 45, riff: [0, 0, 4, 4, 7, 7, 9, 7, 0, 0, 4, 4, 7, 7, 9, 10], drum: 'boogie' },
  { name: 'Brisket Thunder', bpm: 92, root: 40, riff: [0, -1, -1, 0, -1, -1, 3, 1, 0, -1, -1, 0, 6, 5, 3, 1], drum: 'doom' },
  { name: 'Beer Lake Blues', bpm: 118, root: 45, riff: [0, -1, 3, 4, 7, -1, 9, 7, 0, -1, 3, 4, 7, 10, 9, 7], drum: 'shuffle' },
];
class Band {
  constructor(out, opts = {}) {
    this.out = ctx.createGain();
    this.out.gain.value = opts.gain ?? 1;
    this.out.connect(out);
    this.song = opts.song ?? Math.floor(rng() * SONGS.length);
    this.next = 0;
    this.step = 0;
    this.on = false;
    this.lofi = opts.lofi;
    this.audible = opts.audible || null; // () => bool: skip creating notes nobody can hear
    if (opts.lofi) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1400;
      f.Q.value = 0.6;
      this.out.disconnect();
      this.out.connect(f);
      f.connect(out);
    }
    // guitar chain
    this.gIn = ctx.createGain();
    const ws = ctx.createWaveShaper();
    ws.curve = distCurve;
    ws.oversample = '2x';
    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = 3200;
    const cab2 = ctx.createBiquadFilter();
    cab2.type = 'peaking';
    cab2.frequency.value = 900;
    cab2.gain.value = 4;
    const gOut = ctx.createGain();
    gOut.gain.value = 0.22;
    this.gIn.connect(ws).connect(cab).connect(cab2).connect(gOut).connect(this.out);
  }
  start(song) {
    if (song !== undefined) this.song = song;
    this.on = true;
    this.next = ctx.currentTime + 0.1;
    this.step = 0;
  }
  stop() {
    this.on = false;
  }
  nextSong() {
    this.song = (this.song + 1) % SONGS.length;
    this.step = 0;
    return SONGS[this.song].name;
  }
  tick() {
    if (!this.on) return;
    const S = SONGS[this.song];
    const sp = 60 / S.bpm / 4; // 16th note
    // after a stall, skip the missed notes instead of firing them all at once
    if (this.next < ctx.currentTime - 0.05) this.next = ctx.currentTime + 0.05;
    const hear = !this.audible || this.audible();
    while (this.next < ctx.currentTime + 0.3) {
      if (hear) this.play16(this.step, this.next, S, sp);
      this.next += sp * (S.drum === 'shuffle' && this.step % 2 === 0 ? 1.25 : S.drum === 'shuffle' ? 0.75 : 1);
      this.step = (this.step + 1) % 128;
    }
  }
  play16(st, t, S, sp) {
    const bar = Math.floor(st / 16), s16 = st % 16;
    const section = Math.floor(bar / 2) % 4; // 0 verse,1 verse,2 chorus,3 break
    const d = S.drum;
    // drums
    const kick = d === 'doom' ? s16 % 8 === 0 || s16 === 11 : d === 'heavy' ? s16 % 4 === 0 || s16 === 6 || s16 === 14 : d === 'boogie' ? s16 % 4 === 0 : s16 === 0 || s16 === 8 || s16 === 10;
    if (kick) this.kick(t);
    if (s16 === 4 || s16 === 12) this.snare(t);
    if (section === 3 && s16 >= 12) this.snare(t, 0.5);
    if (d !== 'doom' ? s16 % 2 === 0 : s16 % 4 === 2) this.hat(t, s16 % 4 === 2 ? 0.6 : 0.35, section === 2);
    if (s16 === 0 && bar % 4 === 0) this.crash(t);
    // riff
    let n = S.riff[s16];
    if (section === 2) n = S.riff[(s16 + 8) % 16];
    if (n >= 0 && (section !== 3 || s16 < 8)) {
      const f = NOTE(S.root + 12 + n + (section === 2 && s16 % 8 === 0 ? 5 : 0));
      const len = sp * (S.riff[(s16 + 1) % 16] === -1 ? 2 : 0.9);
      this.chord(t, f, len, section === 2);
      this.bass(t, f / 2, len);
    }
  }
  kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    env(g, t, 0.002, 0.9, 0.3);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.35);
  }
  snare(t, k = 1) {
    const n = noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass';
    f.frequency.value = 1200;
    env(g, t, 0.001, 0.45 * k, 0.16);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random());
    n.stop(t + 0.2);
    const o = ctx.createOscillator(), g2 = ctx.createGain();
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    env(g2, t, 0.001, 0.3 * k, 0.09);
    o.connect(g2).connect(this.out);
    o.start(t);
    o.stop(t + 0.12);
  }
  hat(t, k, open) {
    const n = noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass';
    f.frequency.value = 7000;
    env(g, t, 0.001, 0.12 * k, open ? 0.12 : 0.04);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random());
    n.stop(t + 0.15);
  }
  crash(t) {
    const n = noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass';
    f.frequency.value = 4000;
    env(g, t, 0.002, 0.18, 1.4);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random());
    n.stop(t + 1.5);
  }
  chord(t, f, len, big) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.005);
    g.gain.setValueAtTime(0.45, t + len * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
    g.connect(this.gIn);
    const fr = big ? [f, f * 1.5, f * 2] : [f, f * 1.498];
    for (const x of fr)
      for (const det of [-6, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = x;
        o.detune.value = det;
        o.connect(g);
        o.start(t);
        o.stop(t + len + 0.08);
      }
  }
  bass(t, f, len) {
    const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.value = f;
    fl.type = 'lowpass';
    fl.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
    o.connect(fl).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.08);
  }
}

// ---------------------------------------------------------------- engines
const engines = new Map();
const engNear = [], engOn = new Set();
function engineFor(v) {
  let e = engines.get(v);
  if (e) return e;
  const type = v.spec.engine;
  const base = { v8: 38, monster: 30, twin: 34, quad: 55, boat: 45, jetski: 70 }[type] || 40;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), n = noiseSrc(), nf = ctx.createBiquadFilter();
  o1.type = 'sawtooth';
  o2.type = 'square';
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 600;
  lp.Q.value = 3;
  const ws = ctx.createWaveShaper();
  ws.curve = mkDist(type === 'monster' ? 25 : 10);
  const g = ctx.createGain();
  g.gain.value = 0;
  nf.type = 'bandpass';
  nf.frequency.value = 300;
  const ng = ctx.createGain();
  ng.gain.value = 0.25;
  // amplitude "chug" LFO for twins/v8
  const lfo = ctx.createOscillator(), lfoG = ctx.createGain(), am = ctx.createGain();
  lfo.type = 'square';
  lfoG.gain.value = type === 'twin' ? 0.5 : 0.25;
  am.gain.value = 0.7;
  lfo.connect(lfoG).connect(am.gain);
  const p = panner(v.pos, 6, 160);
  o1.connect(ws);
  o2.connect(ws);
  n.connect(nf).connect(ng).connect(ws);
  ws.connect(lp).connect(am).connect(g).connect(p).connect(sfxBus);
  o1.start();
  o2.start();
  n.start();
  lfo.start();
  e = { o1, o2, lp, g, p, lfo, base, type, nodes: [o1, o2, n, lfo] };
  engines.set(v, e);
  return e;
}
function killEngine(v) {
  const e = engines.get(v);
  if (!e) return;
  e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  setTimeout(() => {
    for (const n of e.nodes) try { n.stop(); } catch (x) {}
    e.p.disconnect();
  }, 800);
  engines.delete(v);
}

// ---------------------------------------------------------------- ambience
const amb = {};
function ambienceLayer(kind) {
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(ambBus);
  if (kind === 'crowd') {
    // babble: several bandpassed noise streams with random amplitude modulation
    for (let i = 0; i < 4; i++) {
      const n = noiseSrc(), f = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), gg = ctx.createGain();
      f.type = 'bandpass';
      f.frequency.value = 350 + i * 180;
      f.Q.value = 4;
      f2.type = 'bandpass';
      f2.frequency.value = 1100 + i * 300;
      f2.Q.value = 6;
      gg.gain.value = 0.2;
      n.connect(f).connect(gg).connect(g);
      n.connect(f2).connect(gg);
      n.start();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 2 + i * 1.3;
      lg.gain.value = 0.18;
      lfo.connect(lg).connect(gg.gain);
      lfo.start();
    }
  } else if (kind === 'wind') {
    const n = noiseSrc(), f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    n.connect(f).connect(g);
    n.start();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.1;
    lg.gain.value = 250;
    lfo.connect(lg).connect(f.frequency);
    lfo.start();
  } else if (kind === 'crickets') {
    const o = ctx.createOscillator(), am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.frequency.value = 4600;
    lfo.type = 'square';
    lfo.frequency.value = 14;
    lg.gain.value = 0.5;
    am.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain);
    const g2 = ctx.createGain();
    g2.gain.value = 0.04;
    o.connect(am).connect(g2).connect(g);
    o.start();
    lfo.start();
    const slow = ctx.createOscillator(), sg = ctx.createGain();
    slow.frequency.value = 0.4;
    sg.gain.value = 0.03;
    slow.connect(sg).connect(g2.gain);
    slow.start();
  } else if (kind === 'water') {
    const n = noiseSrc(), f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const gg = ctx.createGain();
    gg.gain.value = 0.4;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.18;
    lg.gain.value = 0.3;
    lfo.connect(lg).connect(gg.gain);
    lfo.start();
    n.connect(f).connect(gg).connect(g);
    n.start();
  }
  return g;
}

// ---------------------------------------------------------------- public API
export const Audio = {
  ready: false,
  bands: {},
  zone: 'plaza',
  barkVoices: 0,
  start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      return;
    }
    noiseBuf = mkNoise();
    distCurve = mkDist(60);
    master = ctx.createGain();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    ambBus = ctx.createGain();
    musicBus.connect(master);
    sfxBus.connect(master);
    ambBus.connect(master);
    this.applyVolumes();
    // bar jukebox (positional), stage band (positional), menu/radio (direct)
    this.jukeP = panner({ x: -11.4, y: 2, z: -34.5 }, 3, 40);
    this.jukeP.connect(musicBus);
    this.bands.juke = new Band(this.jukeP, { gain: 0.55, lofi: true, audible: near(-11.4, -34.5, 45) });
    this.bands.juke.start(0);
    this.stageP = panner({ x: 28, y: 3, z: 0 }, 10, 220);
    this.stageP.connect(musicBus);
    this.bands.stage = new Band(this.stageP, { gain: 1.4, audible: near(28, 0, 200) });
    this.menuG = ctx.createGain();
    this.menuG.gain.value = 0;
    this.menuG.connect(musicBus);
    this.bands.menu = new Band(this.menuG, { gain: 0.8, audible: () => this.wantMenu !== false });
    this.bands.menu.start(0);
    for (const k of ['crowd', 'wind', 'crickets', 'water']) amb[k] = ambienceLayer(k);
    // bonfire crackle positional
    this.fireP = panner({ x: 0, y: 1, z: 3 }, 2, 30);
    this.fireP.connect(sfxBus);
    this.ready = true;
    // frames stop in a hidden tab: silence it too, or engines drone on forever
    document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
    this.menuMusic(this.wantMenu);
  },
  applyVolumes() {
    if (!ctx) return;
    master.gain.value = Settings.master;
    musicBus.gain.value = Settings.music;
    sfxBus.gain.value = Settings.sfx;
    ambBus.gain.value = Settings.sfx * 0.7;
  },
  menuMusic(on) {
    this.wantMenu = on;
    if (!ctx) return;
    this.menuG.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.4);
  },
  duck(on) {
    if (!ctx) return;
    master.gain.setTargetAtTime(on ? Settings.master * 0.3 : Settings.master, ctx.currentTime, 0.2);
  },
  setZone(z) {
    this.zone = z ? z.ambience || 'plaza' : 'open';
  },
  concert(on, song) {
    if (!ctx) return;
    if (on) this.bands.stage.start(song ?? Math.floor(rng() * SONGS.length));
    else this.bands.stage.stop();
  },
  boombox(id, pos, on, song) {
    if (!ctx) return;
    this.boxes = this.boxes || {};
    let b = this.boxes[id];
    if (!b) {
      // linear falloff so party boomboxes fade out fully before the next district
      const p = panner({ x: pos.x, y: 2, z: pos.z }, 5, 85);
      p.distanceModel = 'linear';
      p.rolloffFactor = 1;
      const g = ctx.createGain();
      g.gain.value = 1.6; // linear model is quieter near the source than inverse
      g.connect(p);
      p.connect(musicBus);
      b = this.boxes[id] = new Band(g, { gain: 0.8, lofi: true, audible: near(pos.x, pos.z, 88) });
      this.bands['box_' + id] = b;
    }
    if (on) b.start(song ?? Math.floor(rng() * SONGS.length));
    else b.stop();
  },
  jukeboxNext() {
    if (!ctx) return 'Silence';
    return this.bands.juke.nextSong();
  },
  update(dt, t) {
    if (!ctx) return;
    const cam = G.camera;
    const L = ctx.listener;
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX) {
      L.positionX.value = cam.position.x;
      L.positionY.value = cam.position.y;
      L.positionZ.value = cam.position.z;
      L.forwardX.value = _f.x;
      L.forwardY.value = _f.y;
      L.forwardZ.value = _f.z;
      L.upX.value = _u.x;
      L.upY.value = _u.y;
      L.upZ.value = _u.z;
    } else {
      L.setPosition(cam.position.x, cam.position.y, cam.position.z);
      L.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z);
    }
    for (const b of Object.values(this.bands)) b.tick();
    // ambience mix
    const night = G.night;
    const z = this.zone;
    const cx = cam.position.x, cz = cam.position.z;
    const plazaD = Math.hypot(cx, cz + 5);
    const crowd = clamp(1 - plazaD / 70, 0.08, 1) * (z === 'bar' ? 1.3 : 1);
    const lakeD = Math.hypot(cx + 150, cz - 80);
    amb.crowd.gain.setTargetAtTime(crowd * 0.25, ctx.currentTime, 0.5);
    amb.wind.gain.setTargetAtTime(0.06 + clamp((plazaD - 60) / 150, 0, 0.15), ctx.currentTime, 0.5);
    amb.crickets.gain.setTargetAtTime(night * 0.5, ctx.currentTime, 1);
    amb.water.gain.setTargetAtTime(clamp(1 - (lakeD - 50) / 40, 0, 1) * 0.3, ctx.currentTime, 0.5);
    // day birds
    if (night < 0.4 && Math.random() < dt * 0.25 * (1 - night)) this.bird();
    // district one-shots: workshop clanks, distant dino calls, arena crowd swells, lake splashes
    if (Math.random() < dt * 0.5) {
      const r = Math.random();
      const garageD = Math.hypot(cx + 133, cz + 40);
      const dinoD = Math.hypot(cx, cz + 150);
      const arenaD = Math.hypot(cx - 145, cz + 38);
      if (garageD < 60 && r < 0.6) this.sfx(r < 0.3 ? 'metal' : 'clink', { x: -133 + (Math.random() - 0.5) * 40, y: 1, z: -46 }, 0.5, 4);
      else if (dinoD < 150 && r < 0.25) this.sfx('roar', { x: (Math.random() - 0.5) * 80, y: 3, z: -150 - Math.random() * 30 }, 0.35, 20);
      else if (arenaD < 80 && r < 0.3) this.sfx('cheer', { x: 145, y: 3, z: -38 }, 0.25, 12);
      else if (lakeD < 50 && r < 0.4) this.sfx('splash', { x: -150 + (Math.random() - 0.5) * 30, y: 0, z: 80 + (Math.random() - 0.5) * 20 }, 0.3, 6);
    }
    // bonfire crackle
    if (Math.random() < dt * 6 && Math.hypot(cx, cz - 3) < 30) this.crackle(this.fireP);
    // engines: only the 5 nearest running ones make sound, every other voice is released
    const VS = window.HY ? window.HY.Vehicles : [];
    engNear.length = 0;
    for (const v of VS) {
      if (!v.driver && !(v.rpm > 0.05)) continue;
      const d = Math.hypot(v.pos.x - cx, v.pos.z - cz);
      // voices already playing get a small bonus so they don't flip-flop at the limit
      if (d < 120) engNear.push([engines.has(v) ? d - 6 : d, v]);
    }
    engNear.sort((a, b) => a[0] - b[0]);
    if (engNear.length > 5) engNear.length = 5;
    engOn.clear();
    for (const [, v] of engNear) engOn.add(v);
    for (const [v] of engines) if (!engOn.has(v)) killEngine(v);
    for (const v of engOn) {
      const e = engineFor(v);
      const f = e.base * (0.7 + v.rpm * 2.4);
      const now = ctx.currentTime;
      e.o1.frequency.setTargetAtTime(f, now, 0.05);
      e.o2.frequency.setTargetAtTime(f * 0.5, now, 0.05);
      e.lfo.frequency.setTargetAtTime(f / 4, now, 0.05);
      e.lp.frequency.setTargetAtTime(400 + v.rpm * 1800 + Math.abs(v.throttle || 0) * 600, now, 0.05);
      e.g.gain.setTargetAtTime((0.12 + v.rpm * 0.25) * (v.spec.engine === 'monster' ? 1.6 : 1), now, 0.08);
      setPos(e.p, v.pos);
    }
  },
  // ---------------------------------------------- one-shot sfx
  sfx(name, pos, vol = 1, ref = 3) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = vol;
    let dest = sfxBus;
    if (pos) {
      const p = panner(pos, ref * 4, 150);
      out.connect(p).connect(sfxBus);
      setTimeout(() => p.disconnect(), 4000);
    } else out.connect(sfxBus);
    const N = (dur, type, freq, q = 1, gain = 1, at = 0) => {
      const n = noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      env(g, t + at, 0.002, gain, dur);
      n.connect(f).connect(g).connect(out);
      n.start(t + at, Math.random());
      n.stop(t + at + dur + 0.05);
      return f;
    };
    const O = (type, f0, f1, dur, gain = 1, at = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + at);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + at + dur);
      env(g, t + at, 0.003, gain, dur);
      o.connect(g).connect(out);
      o.start(t + at);
      o.stop(t + at + dur + 0.05);
      return o;
    };
    switch (name) {
      case 'punch': N(0.12, 'lowpass', 900, 1, 1); O('sine', 160, 50, 0.15, 0.9); break;
      case 'swoosh': { const f = N(0.2, 'bandpass', 600, 2, 0.4); f.frequency.exponentialRampToValueAtTime(2400, t + 0.18); break; }
      case 'smash': N(0.3, 'highpass', 3000, 1, 0.8); for (let i = 0; i < 6; i++) O('sine', 2500 + Math.random() * 3000, 2000, 0.15, 0.15, i * 0.03); break;
      case 'clink': O('sine', 2400 + Math.random() * 600, 2300, 0.12, 0.2); break;
      case 'thud': N(0.2, 'lowpass', 300, 1, 1); O('sine', 90, 40, 0.25, 1); break;
      case 'bonk': O('triangle', 500, 200, 0.12, 0.5); break;
      case 'gulp': for (let i = 0; i < 3; i++) O('sine', 300, 140, 0.12, 0.3, 0.45 + i * 0.4); O('sine', 800, 1400, 0.1, 0.1, 1.9); break;
      case 'puff': N(0.8, 'bandpass', 900, 0.8, 0.15, 0.3); N(1.2, 'highpass', 2000, 0.5, 0.1, 1.6); break;
      case 'munch': for (let i = 0; i < 4; i++) N(0.09, 'bandpass', 1500, 1.5, 0.35, 0.45 + i * 0.3); break;
      case 'explosion': N(2.5, 'lowpass', 800, 0.7, 1.4); O('sine', 80, 25, 1.4, 1.4); N(0.5, 'highpass', 2000, 0.5, 0.5); break;
      case 'crash': N(0.8, 'lowpass', 1800, 0.8, 1.2); N(0.6, 'highpass', 3500, 0.5, 0.5, 0.05); O('square', 180, 60, 0.3, 0.3); break;
      case 'metal': N(0.5, 'bandpass', 1500, 3, 0.8); O('square', 300, 120, 0.4, 0.3); O('sawtooth', 900, 600, 0.6, 0.15); break;
      case 'whistle': O('sine', 800, 2400, 1.3, 0.25); N(1.3, 'bandpass', 3000, 6, 0.08); break;
      case 'firework': N(1.4, 'lowpass', 1200, 0.8, 1.0); for (let i = 0; i < 10; i++) N(0.05, 'highpass', 4000, 1, 0.3, 0.2 + Math.random() * 1.2); break;
      case 'splash': N(0.7, 'lowpass', 1600, 0.6, 0.8); N(0.4, 'highpass', 3000, 0.5, 0.2, 0.1); break;
      case 'roar': {
        const o = O('sawtooth', 150, 60, 2.2, 0.9);
        const o2 = O('sawtooth', 220, 80, 2.0, 0.6);
        const f = N(2.0, 'bandpass', 500, 1.2, 1.2);
        f.frequency.exponentialRampToValueAtTime(200, t + 2);
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 28;
        lg.gain.value = 30;
        lfo.connect(lg);
        lg.connect(o.frequency);
        lg.connect(o2.frequency);
        lfo.start(t);
        lfo.stop(t + 2.3);
        break;
      }
      case 'chirp': O('sine', 1800, 1400, 0.25, 0.4); O('sine', 1400, 2200, 0.2, 0.4, 0.25); break;
      case 'grunt': O('sawtooth', 140, 90, 0.4, 0.5); N(0.4, 'bandpass', 400, 2, 0.4); break;
      case 'cheer': { for (let i = 0; i < 3; i++) { const f = N(1.8, 'bandpass', 700 + i * 500, 1.5, 0.6); f.frequency.linearRampToValueAtTime(1100 + i * 600, t + 0.6); } break; }
      case 'boo': { for (let i = 0; i < 2; i++) N(1.5, 'bandpass', 300 + i * 150, 3, 0.5); break; }
      case 'bell': O('sine', 1200, 1190, 1.2, 0.4); O('sine', 2400, 2390, 0.8, 0.15); break;
      case 'buzzer': O('square', 120, 118, 0.6, 0.35); break;
      case 'ding': O('sine', 1500, 1500, 0.4, 0.3); O('sine', 2000, 2000, 0.4, 0.2, 0.12); break;
      case 'alarm': for (let i = 0; i < 6; i++) O('square', 700, 1100, 0.35, 0.25, i * 0.45); break;
      case 'bark': O('square', 500, 260, 0.12, 0.35); O('square', 480, 250, 0.12, 0.35, 0.2); break;
      case 'can': N(0.1, 'highpass', 3000, 1, 0.4); O('sine', 900, 300, 0.15, 0.2, 0.05); N(0.4, 'highpass', 5000, 0.5, 0.15, 0.1); break;
      case 'step': N(0.06, 'lowpass', 700 + Math.random() * 400, 1, 0.25); break;
      case 'skid': N(0.6, 'bandpass', 1800, 6, 0.4); break;
      case 'land': N(0.3, 'lowpass', 400, 1, 1.0); O('sine', 70, 35, 0.3, 1.0); break;
      case 'engineStart': O('sawtooth', 40, 90, 0.6, 0.3); N(0.6, 'lowpass', 300, 1, 0.5); break;
      case 'stomp': O('sine', 60, 30, 0.4, 1.2); N(0.2, 'lowpass', 200, 1, 0.8); break;
    }
  },
  ui(kind) {
    if (!ctx) return;
    const map = { click: 'ding', hover: 'clink', cash: 'bell', deny: 'buzzer', pick: 'clink', door: 'thud' };
    this.sfx(map[kind] || 'ding', null, kind === 'hover' ? 0.15 : 0.5);
  },
  horn(v) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    const p = panner(v.pos, 8, 150);
    g.connect(p).connect(sfxBus);
    env(g, t, 0.01, 0.5, 0.6, 0.4, 0.1);
    for (const f of [311, 392]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.frequency.value = 1800;
      o.connect(lp).connect(g);
      o.start(t);
      o.stop(t + 0.8);
    }
    window.HY && window.HY.Director && window.HY.Director.noise && window.HY.Director.noise({ type: 'horn', x: v.pos.x, z: v.pos.z, r: 20 });
  },
  shout() {
    if (!ctx) return;
    this.voice(null, 'HELL YEAH', 1.3, true);
  },
  engineStart(v) {
    this.sfx('engineStart', v.pos, 1, 4);
  },
  bird() {
    if (!ctx) return;
    const cam = G.camera.position;
    const p = { x: cam.x + (Math.random() - 0.5) * 60, y: 8, z: cam.z + (Math.random() - 0.5) * 60 };
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2200 + Math.random() * 1800;
    const t = ctx.currentTime;
    const pn = panner(p, 6, 80);
    pn.connect(ambBus);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(base, t + i * 0.13);
      o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.6), t + i * 0.13 + 0.09);
      env(g, t + i * 0.13, 0.005, 0.08, 0.09);
      o.connect(g).connect(pn);
      o.start(t + i * 0.13);
      o.stop(t + i * 0.13 + 0.12);
    }
    setTimeout(() => pn.disconnect(), 2000);
  },
  crackle(dest) {
    const t = ctx.currentTime;
    const n = noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass';
    f.frequency.value = 1500 + Math.random() * 3000;
    env(g, t, 0.001, 0.3 * Math.random(), 0.03);
    n.connect(f).connect(g).connect(dest);
    n.start(t, Math.random());
    n.stop(t + 0.05);
  },
  // gibberish voice for speech bubbles (formant-ish blips)
  voice(pos, text, pitch = 1, loud = false) {
    if (!ctx || this.barkVoices > 4) return;
    this.barkVoices++;
    setTimeout(() => this.barkVoices--, 1200);
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = loud ? 0.9 : 0.35;
    if (pos) {
      const p = panner(pos, 2, 30);
      out.connect(p).connect(sfxBus);
      setTimeout(() => p.disconnect(), 3000);
    } else out.connect(sfxBus);
    const syl = Math.min(10, Math.max(2, Math.round(text.length / 4)));
    const f0 = 110 * pitch;
    for (let i = 0; i < syl; i++) {
      const st = t + i * (loud ? 0.22 : 0.1);
      const o = ctx.createOscillator(), g = ctx.createGain(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * (0.9 + Math.random() * 0.35), st);
      o.frequency.linearRampToValueAtTime(f0 * (0.85 + Math.random() * 0.3) * (loud ? 1.3 : 1), st + 0.08);
      f1.type = 'bandpass';
      f1.frequency.value = 500 + Math.random() * 500;
      f1.Q.value = 5;
      f2.type = 'bandpass';
      f2.frequency.value = 1200 + Math.random() * 1200;
      f2.Q.value = 6;
      env(g, st, 0.01, 0.6, loud ? 0.2 : 0.08);
      o.connect(f1).connect(g);
      o.connect(f2).connect(g);
      g.connect(out);
      o.start(st);
      o.stop(st + 0.3);
    }
  },
};
