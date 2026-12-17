// node tools/simtest.js "<setup js>" seconds step "<probe js>"
const { chromium } = require('playwright');
(async () => {
  const [setup, secs, step, probe] = [process.argv[2] || '', +(process.argv[3] || 60), +(process.argv[4] || 2), process.argv[5] || '""'];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', (e) => console.log('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console: ' + m.text()); });
  await p.goto('file://' + process.cwd() + '/index.html');
  await p.waitForTimeout(15000);
  await p.evaluate(() => { window.__noPause = 1; HY.Game.play(); });
  await p.waitForTimeout(2000);
  if (setup) await p.evaluate(setup);
  for (let t = 0; t < secs; t += step) {
    const t0 = Date.now();
    const r = await Promise.race([p.evaluate(`HY.sim(${step}); (${probe})`), new Promise((res) => setTimeout(() => res('HANG'), 20000))]);
    console.log(t + step, 's', Date.now() - t0, 'ms', r);
    if (r === 'HANG') { console.log('running:', 'n/a'); break; }
  }
  await b.close();
  process.exit(0);
})();
