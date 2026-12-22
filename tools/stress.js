// node tools/stress.js [file] -> real loop with every event forced + audio on: long update frames, spawn costs,
// new shader programs, audio peak level and node creation rate, ESC/resume with real pointer lock
const { chromium } = require('playwright');
(async () => {
  const file = process.argv[2] || process.cwd() + '/index.html';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', (e) => console.log('pageerror: ' + e.stack.slice(0, 500)));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console: ' + m.text()); });
  await p.addInitScript(() => {
    window.__nodes = 0;
    for (const k of ['createOscillator', 'createBufferSource', 'createPanner']) {
      const o = BaseAudioContext.prototype[k];
      BaseAudioContext.prototype[k] = function () { window.__nodes++; return o.call(this); };
    }
    const c = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (d, ...a) {
      if (d === this.context.destination && !window.__an) {
        const an = (window.__an = this.context.createAnalyser());
        an.fftSize = 32768;
        c.call(this, an);
      }
      return c.call(this, d, ...a);
    };
  });
  await p.goto('file://' + file);
  await p.waitForFunction(() => window.HY && HY.Game.state === 'menu', null, { timeout: 90000 });
  await p.waitForTimeout(3000);
  await p.evaluate(() => {
    window.__noPause = 1;
    HY.Game.play();
    const R = HY.G.composer, r0 = R.render.bind(R), u0 = HY.Game.update.bind(HY.Game);
    let rt = 0;
    window.__long = [];
    R.render = (...a) => { const t = performance.now(); r0(...a); rt += performance.now() - t; };
    HY.Game.update = (...a) => {
      rt = 0;
      const t = performance.now();
      window.__prof = {};
      u0(...a);
      const cpu = performance.now() - t - rt;
      if (cpu > 30) {
        const top = Object.entries(window.__prof).sort((x, y) => y[1] - x[1])[0];
        window.__long.push(Math.round(cpu) + 'ms ' + top[0] + ':' + Math.round(top[1]) + ' [' + HY.Director.running.map((e) => e.def.name) + ']');
      }
    };
  });
  await p.waitForTimeout(3000);
  const spots = [[0, 26], [145, 5], [40, -122], [-140, 60], [-130, -30], [110, 118]];
  for (let i = 0; i < 12; i++) {
    await p.evaluate(([x, z]) => {
      HY.Player.pos.set(x, 0, z);
      window.__n0 = window.__nodes; window.__t0 = window.__an ? window.__an.context.currentTime : 0;
      HY.sim(12); // advance the director quickly, then watch the real loop
      window.__peak = 0; window.__clip = 0;
      clearInterval(window.__iv);
      const buf = new Float32Array(32768);
      window.__iv = setInterval(() => { if (!window.__an) return; window.__an.getFloatTimeDomainData(buf); for (const v of buf) { const q = Math.abs(v); if (q > window.__peak) window.__peak = q; if (q >= 1) window.__clip++; } }, 700);
    }, spots[i % spots.length]);
    await p.waitForTimeout(6000);
    console.log(JSON.stringify(await p.evaluate(() => {
      const l = window.__long; window.__long = [];
      const now = window.__an ? window.__an.context.currentTime : 0;
      return { ev: HY.Director.running.map((e) => e.def.name).join(), prog: HY.G.renderer.info.programs.length, geos: HY.G.renderer.info.memory.geometries, tex: HY.G.renderer.info.memory.textures, npc: HY.NPCs.length, veh: HY.Vehicles.length, peak: +window.__peak.toFixed(2), clip: window.__clip, nodesPerSec: Math.round((window.__nodes - window.__n0) / (now - window.__t0)), long: l.length, worst: l.sort((a, b) => parseInt(b) - parseInt(a)).slice(0, 3) };
    })));
  }
  // real pointer lock: ESC-style exit pauses, resume right away must stay in play
  await p.evaluate(() => { window.__noPause = 0; HY.Player.pos.set(2, 0, 26); });
  const st = () => p.evaluate(() => HY.Game.state + ' locked=' + !!document.pointerLockElement);
  await p.mouse.click(160, 90); await p.waitForTimeout(1500); console.log('click', await st());
  await p.evaluate(() => document.exitPointerLock()); await p.waitForTimeout(1500); console.log('lock lost', await st());
  await p.evaluate(() => { HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error('cooldown')); HY.Game.resume(); });
  await p.waitForTimeout(2500); console.log('resume with refused lock', await st());
  await b.close();
})();
