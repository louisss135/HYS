// node tools/tour.js -> screenshots of each district from above
const { chromium } = require('playwright');
const shots = JSON.parse(process.argv[2]);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await p.goto('file://' + process.cwd() + '/index.html');
  await p.waitForTimeout(18000);
  await p.evaluate(() => { window.__noPause = 1; HY.Game.play(); });
  await p.waitForTimeout(3000);
  for (const s of shots) {
    await p.evaluate((s) => { if (s.time) HY.G.time = s.time; if (s.js) eval(s.js); if (s.cam !== undefined && s.cam !== null) HY.cam = s.cam; if (s.player) HY.Player.pos.set(...s.player); }, s);
    await p.waitForTimeout(s.wait || 3500);
    await p.screenshot({ path: 'tools/shots/' + s.name + '.png' });
  }
  console.log('errors:', errs.slice(0, 10).join('\n'));
  await b.close();
})();
