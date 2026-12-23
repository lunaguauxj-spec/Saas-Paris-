// Rendu des vidéos fiches en 3D (fiche3d.html) : node fiche3d.cjs spec.json sortie.mp4 [t1,t2,... pour une planche]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const FPS = 30;

(async () => {
  const [specf, out, temps] = process.argv.slice(2);
  const spec = JSON.parse(fs.readFileSync(specf, 'utf8'));
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('page:', e.message));
  await page.addInitScript(s => { window.SPEC = s; }, spec);
  await page.goto(`file://${__dirname}/fiche3d.html`);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 120000 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f3d-'));
  if (temps) {
    const ts = temps.split(',').map(Number);
    for (const [i, t] of ts.entries()) {
      await page.evaluate(x => window.renderAt(x), t);
      await page.screenshot({ path: path.join(dir, `${String(i).padStart(3, '0')}.png`) });
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-pattern_type', 'glob', '-i', path.join(dir, '*.png'),
      '-vf', `scale=270:480,tile=${Math.min(ts.length, 7)}x${Math.ceil(ts.length / 7)}`, '-frames:v', '1', out]);
  } else {
    const n = 15 * FPS;
    for (let f = 0; f < n; f++) {
      await page.evaluate(x => window.renderAt(x), f / FPS);
      await page.screenshot({ path: path.join(dir, `${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', out]);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  await browser.close();
  console.log(out);
})();
