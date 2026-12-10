// Rendu des pubs ODELE image par image, puis encodage MP4 (H.264, 1080x1920, 30 i/s).
// node render.cjs sheet <ad> <t1,t2,...>   -> planche d'aperçu
// node render.cjs video <ad> [<ad> ...]    -> out/odele-pub-<ad>.mp4
// node render.cjs spec <fichier.json> [<t1,t2,...>] -> out/<nom>.mp4 (+ planche si des temps sont donnés)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DIR = __dirname;
const FPS = 30;

async function open(browser, ad, guides, spec) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  if (spec) await page.addInitScript(s => { window.SPEC = s; }, spec);
  await page.goto(`file://${DIR}/ads.html?ad=${ad}${guides ? '&guides=1' : ''}`);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
  return page;
}


async function sheet(browser, ad, times, guides, spec, name) {
  const page = await open(browser, ad, guides, spec);
  const tmp = path.join(DIR, `sheet-tmp-${name || ad}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp);
  for (const [n, t] of times.entries()) {
    await page.evaluate(x => window.renderAt(x), t);
    await page.screenshot({ path: path.join(tmp, `${String(n).padStart(2, '0')}.png`) });
  }
  const out = path.join(DIR, spec ? `sheet-${name}.jpg` : `sheet-${ad}.jpg`);
  const cols = Math.min(times.length, 6);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-pattern_type', 'glob', '-i', path.join(tmp, '*.png'),
    '-vf', `scale=360:640,tile=${cols}x${Math.ceil(times.length / cols)}:padding=8:color=white`, '-frames:v', '1', out]);
  console.log(out);
  await page.close();
}

async function video(browser, ad, name, spec) {
  fs.mkdirSync(path.join(DIR, 'out'), { recursive: true });
  const page = await open(browser, ad, false, spec);
  const dur = await page.evaluate(() => window.DUR);
  const fdir = path.join(DIR, `frames-${name}`);
  fs.rmSync(fdir, { recursive: true, force: true });
  fs.mkdirSync(fdir);
  const n = Math.round(dur * FPS);
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    await page.evaluate(x => window.renderAt(x), f / FPS);
    await page.screenshot({ path: path.join(fdir, `${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
  }
  const out = path.join(DIR, 'out', `${name}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'),
    '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow',
    '-movflags', '+faststart', out]);
  // Image de couverture (fin de la pub)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(fdir, `${String(n - 15).padStart(5, '0')}.jpg`), '-q:v', '2',
    path.join(DIR, 'out', `${name}-couverture.jpg`)]);
  fs.rmSync(fdir, { recursive: true, force: true });
  console.log(`${name}: ${n} images en ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${out}`);
  await page.close();
}

(async () => {
  const [mode, ...args] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  if (mode === 'sheet') {
    await sheet(browser, +args[0], args[1].split(',').map(Number), args[2] === 'guides');
  } else if (mode === 'spec') {
    const spec = JSON.parse(fs.readFileSync(args[0], 'utf8'));
    const name = path.basename(args[0], '.json');
    if (args[1]) await sheet(browser, null, args[1].split(',').map(Number), true, spec, name);
    await video(browser, null, name, spec);
  } else {
    for (const ad of args.map(Number)) await video(browser, ad, `odele-pub-${ad}`);
  }
  await browser.close();
})();
