// Testing coque : 27 vidéos = 27 hooks (3 s) + 9 corps (6 s) + 1 fin (3 s).
// Chaque segment est rendu une seule fois : le corps est donc identique image par image dans un même angle.
// node testing-coque.cjs planche <dossier> [guides] [t1,t2,t3]  -> une vignette par instant pour chaque segment
// node testing-coque.cjs videos                                 -> out/testing-coque/COQUE_*.mp4
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const FPS = 30, DIR = __dirname, W = 4;
(async () => {
  const [mode, dir, g, ts] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const open = async seg => {
    const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
    p.on('pageerror', e => { console.error(seg, e.message); process.exitCode = 1; });
    await p.goto(`file://${DIR}/testing-coque.html?seg=${seg}${g === 'guides' ? '&guides=1' : ''}`);
    await p.waitForFunction(() => window.READY, null, { timeout: 10000 });
    return p;
  };
  const p0 = await open('FIN'), L = await p0.evaluate(() => window.LISTE); await p0.close();
  const segs = [...L.hooks, ...L.corps, 'FIN'].filter(s => !process.env.SEGS || new RegExp(process.env.SEGS).test(s)); // SEGS=motif pour n'en faire que certains
  const pool = async (list, fn) => { const q = [...list]; await Promise.all(Array.from({ length: W }, async () => { while (q.length) await fn(q.shift()); })); };
  if (mode === 'planche') {
    fs.mkdirSync(dir, { recursive: true });
    await pool(segs, async s => {
      const p = await open(s);
      const T = ts ? ts.split(',').map(Number) : L.corps.includes(s) ? [.5, 1.5, 4.8] : [0, 1, 2.5];
      for (const [i, t] of T.entries()) { await p.evaluate(x => window.renderAt(x), t); await p.screenshot({ path: path.join(dir, `${s}-${i}.jpg`), type: 'jpeg', quality: 85 }); }
      await p.close();
    });
  } else {
    const F = path.join(DIR, 'frames-coque'), O = path.join(DIR, 'out', 'testing-coque');
    fs.rmSync(F, { recursive: true, force: true }); fs.mkdirSync(O, { recursive: true });
    await pool(segs, async s => {
      const d = path.join(F, s); fs.mkdirSync(d, { recursive: true });
      const p = await open(s), n = Math.round(await p.evaluate(() => window.DUR) * FPS);
      for (let f = 0; f < n; f++) { await p.evaluate(x => window.renderAt(x), f / FPS); await p.screenshot({ path: path.join(d, `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 93 }); }
      await p.close(); console.log('segment', s);
    });
    for (const h of L.hooks) {
      const list = path.join(F, h + '.txt');
      fs.writeFileSync(list, [h, h.slice(0, -3), 'FIN'].flatMap(s => fs.readdirSync(path.join(F, s)).sort().map(f => `file '${path.join(F, s, f)}'\nduration ${1 / FPS}`)).join('\n'));
      const out = path.join(O, `COQUE_${h}.mp4`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
        '-vf', 'fps=30,scale=in_range=pc:in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:v', 'libx264', '-profile:v', 'high', '-crf', '18', '-preset', 'medium', '-c:a', 'aac', '-t', '12', '-movflags', '+faststart', out]);
      console.log(out);
    }
    fs.rmSync(F, { recursive: true, force: true });
  }
  await b.close();
})();
