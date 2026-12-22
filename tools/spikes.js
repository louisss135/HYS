// node tools/spikes.js [secs] -> logs CPU update spikes (excluding GPU render) and shader program count while touring
const { chromium } = require('playwright');
(async () => {
  const secs = +(process.argv[2] || 60);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 480, height: 270 } });
  p.on('pageerror', (e) => console.log('pageerror: ' + e.message));
  await p.goto('file://' + process.cwd() + '/index.html');
  await p.waitForTimeout(15000);
  await p.evaluate(() => {
    window.__noPause = 1;
    HY.Game.play();
    const G = HY.G;
    const R = G.composer;
    const orig = R.render.bind(R);
    window.__rt = 0;
    R.render = (...a) => { const t = performance.now(); orig(...a); window.__rt += performance.now() - t; };
    const ou = HY.Game.update.bind(HY.Game);
    window.__sp = [];
    HY.Game.update = (...a) => {
      window.__rt = 0;
      const t = performance.now();
      ou(...a);
      const cpu = performance.now() - t - window.__rt;
      if (cpu > 25) window.__sp.push([Math.round(HY.G.time * 10) / 10, Math.round(cpu), HY.G.renderer.info.programs.length]);
    };
    // drive the debug camera around the districts, through dusk
    G.time = 18.6;
    const pts = [[0, 30], [140, 10], [145, -60], [40, -120], [-40, -150], [-130, -30], [-150, 60], [-60, 60], [110, 120], [0, 30]];
    let k = 0, u = 0;
    setInterval(() => {
      u += 0.004;
      if (u > 1) { u = 0; k = (k + 1) % (pts.length - 1); }
      const a = pts[k], c = pts[k + 1];
      const x = a[0] + (c[0] - a[0]) * u, z = a[1] + (c[1] - a[1]) * u;
      HY.Player.pos.set(x, 0, z);
      HY.cam = { x, y: 3, z, pitch: -0.05, yaw: Math.atan2(-(c[0] - a[0]), -(c[1] - a[1])) };
    }, 50);
  });
  for (let t = 0; t < secs; t += 10) {
    await p.waitForTimeout(10000);
    const r = await p.evaluate(() => {
      const names = HY.G.renderer.info.programs.map((q) => q.name + '|' + (q.cacheKey || '').slice(0, 60));
      const seen = (window.__names = window.__names || new Set(names));
      const fresh = names.filter((n) => !seen.has(n)); fresh.forEach((n) => seen.add(n)); window.__fresh = fresh; const s = window.__sp; window.__sp = []; return { frames: window.__frames, programs: HY.G.renderer.info.programs.length, time: HY.G.time.toFixed(2), spikes: s.slice(0, 8), fresh: window.__fresh }; });
    console.log(t + 10, JSON.stringify(r));
  }
  await b.close();
})();
