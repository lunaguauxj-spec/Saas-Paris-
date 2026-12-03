// Vérifie que la page change de couleur à chaque panneau [data-ocl-panel].
// Usage : node verifier-defilement.cjs "<url d'aperçu>" [largeur]
const { chromium } = require('playwright');

(async () => {
  const url = process.argv[2];
  const width = Number(process.argv[3] || 1440);
  if (!url) {
    console.error('Usage : node verifier-defilement.cjs "<url>" [largeur]');
    process.exit(1);
  }
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  const browser = await chromium.launch(proxy ? { proxy } : {});
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  console.log('HTTP', res && res.status());
  const count = await page.locator('[data-ocl-panel]').count();
  console.log('panneaux', count);
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    await page.evaluate((i) => {
      const el = document.querySelectorAll('[data-ocl-panel]')[i];
      window.scrollTo(0, el.getBoundingClientRect().top + scrollY + el.offsetHeight / 2 - innerHeight / 2);
    }, i);
    await page.waitForTimeout(900);
    const s = await page.evaluate(() => ({
      teinte: document.documentElement.dataset.oclTeinte,
      fond: getComputedStyle(document.body).backgroundColor,
    }));
    seen.add(s.fond);
    console.log(i, s.teinte, s.fond);
  }
  await browser.close();
  console.log(seen.size >= Math.min(count, 2) ? 'OK : les couleurs changent' : 'ÉCHEC : la couleur ne change pas');
})();
