// Vérifie la section « Le portant » dans un vrai navigateur (Playwright).
// Usage : node verifier-portant.cjs "<adresse d'aperçu>" [n° de l'article à ouvrir, 1 par défaut]
//   ex. node verifier-portant.cjs "https://boutique.myshopify.com/?preview_theme_id=123" 3
// Pour chaque largeur (ordinateur 1440, mobile 390) : fait glisser le portant (les articles doivent
// tourner), ouvre l'article, clique une autre étiquette (le fond du body doit changer), passe à
// l'article suivant, puis Échap (retour au portant et à la couleur de départ). Captures PNG à côté.
const { chromium } = require('playwright');

const url = process.argv[2];
const n = Math.max(1, Number(process.argv[3] || 1));
if (!url) { console.error('Usage : node verifier-portant.cjs <url> [n]'); process.exit(1); }

(async () => {
  const browser = await chromium.launch();
  for (const vp of [{ name: 'ordinateur', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    const mobile = vp.name === 'mobile';
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: mobile, hasTouch: mobile, locale: 'fr-FR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log('chargement :', e.message));
    await page.waitForTimeout(2500);
    await page.evaluate(() => document.documentElement.classList.remove('odi-on')); // intro 3D éventuelle
    const etat = () => page.evaluate(() => ({
      fond: getComputedStyle(document.body).backgroundColor,
      vue: document.querySelector('.opt')?.classList.contains('is-view'),
      article: document.querySelector('[data-opt-name]')?.textContent || '',
      coloris: document.querySelector('[data-opt-sub]')?.textContent || '',
      etiquettes: document.querySelectorAll('.opt__tag').length,
      note: document.querySelector('[data-opt-note]:not([hidden])')?.textContent || '',
    }));
    const log = async (quoi) => console.log(vp.name.padEnd(10), quoi.padEnd(16), JSON.stringify(await etat()));
    await log('départ');

    const track = page.locator('[data-opt-track]');
    if (mobile) await track.evaluate((el) => el.scrollBy({ left: 500, behavior: 'smooth' }));
    else {
      const b = await track.boundingBox();
      await page.mouse.move(b.x + b.width * 0.7, b.y + 150); await page.mouse.down();
      for (let i = 0; i < 12; i++) { await page.mouse.move(b.x + b.width * 0.7 - i * 40, b.y + 150); await page.waitForTimeout(16); }
      await page.mouse.up();
    }
    await page.waitForTimeout(120);
    const rot = await page.evaluate(() => [...document.querySelectorAll('[data-opt-swing]')].slice(0, 4).map((e) => e.style.transform).join(' '));
    console.log(vp.name.padEnd(10), 'balancement'.padEnd(16), rot || '(aucun : prefers-reduced-motion ?)');
    await page.screenshot({ path: `portant-${vp.name}-1-portant.png` });

    await track.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
    await page.waitForTimeout(1500);
    // Les articles se balancent : Playwright ne les trouve jamais « stables », d'où force: true
    await page.locator('.opt__hang').nth(n - 1).click({ force: true });
    await page.waitForTimeout(1200);
    await log('ouvert');
    await page.screenshot({ path: `portant-${vp.name}-2-article.png` });
    if (await page.locator('.opt__tag').count() > 1) {
      await page.locator('.opt__tag').nth(1).click({ force: true });
      await page.waitForTimeout(900);
      await log('2e coloris');
      await page.screenshot({ path: `portant-${vp.name}-3-coloris.png` });
    }
    await page.locator('[data-opt-step="1"]').click({ force: true });
    await page.waitForTimeout(1200);
    await log('suivant');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    await log('Échap');
    console.log(vp.name.padEnd(10), 'erreurs JS'.padEnd(16), errors.length ? errors.join(' | ') : 'aucune');
    await ctx.close();
  }
  await browser.close();
})();
