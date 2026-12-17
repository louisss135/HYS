// Usage: node tools/shot.js out.png [waitMs] [js-to-eval-before]
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'tools/shots/shot.png';
  const wait = +(process.argv[3] || 4000);
  const pre = process.argv[4] || '';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); else if (m.text().startsWith('[HY]')) console.log(m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await p.goto('file://' + process.cwd() + '/index.html');
  await p.waitForTimeout(wait);
  if (pre) { const r = await p.evaluate(pre); if (r !== undefined) console.log('eval:', JSON.stringify(r)); await p.waitForTimeout(+(process.argv[5] || 2500)); }
  const f = await p.evaluate(() => window.__frames || 0);
  await p.screenshot({ path: out });
  console.log('frames', f, 'errors:', errs.slice(0, 15).join('\n'));
  await b.close();
})();
