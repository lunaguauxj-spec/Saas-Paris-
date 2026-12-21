// node planches3d.cjs histoire prefix '[[plan,lt,d],...]' [jsEval]
const { chromium } = require('playwright');
(async () => { const [h, pre, list, ev] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] }); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
  await p.goto('file:///home/user/Saas-Paris-/odele-pubs/test3d.html?h=' + h + (process.env.Q || '')); await p.waitForFunction(() => window.OK || window.ERR, null, { timeout: 240000 });
  const e = await p.evaluate(() => window.ERR); if (e) { console.log('ERR', e); process.exit(1); }
  if (ev) await p.evaluate(ev);
  let i = 0; for (const [pl, lt, d] of JSON.parse(list)) { await p.evaluate(([a, b2, c]) => window.shot(a, b2, c), [pl, lt, d]); await p.screenshot({ path: `${pre}-${String(i++).padStart(2, '0')}.png` }); }
  await b.close(); })();
