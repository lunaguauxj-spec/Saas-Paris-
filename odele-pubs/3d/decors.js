// Décors des histoires : entrée d'appartement (soir), rue pavée de nuit avec guirlandes, studio produit.
// Chaque décor renvoie { scene, ... } et des repères utiles (console, porte, rue…).
import { THREE, RoundedBoxGeometry, V, mix, TAU, canvasTex, grainTex, woodTex, bokehTex, mesh, capsule, sphere, srnd, roundRect, logoTex } from './moteur.js';

const std = (c, r = .8, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o });

function parquetTex() {
  // parquet en points de Hongrie
  const r = srnd(5);
  const t = canvasTex(1024, 1024, (x, w, h) => {
    x.fillStyle = '#6b4a30'; x.fillRect(0, 0, w, h);
    const L = 256, B = 64;
    for (let j = -4; j < 20; j++) for (let i = -2; i < 10; i++) {
      for (const s of [0, 1]) {
        x.save(); x.translate(i * 2 * B + s * B, j * B + i * 0 + (s ? B : 0)); x.rotate(s ? -Math.PI / 4 : Math.PI / 4);
        const v = 85 + r() * 40; x.fillStyle = `rgb(${v + 40},${v + 8},${v - 25})`; x.fillRect(0, 0, L, B - 3);
        for (let k = 0; k < 7; k++) { x.strokeStyle = `rgba(40,20,5,${.05 + r() * .08})`; x.lineWidth = 1 + r() * 2; x.beginPath(); const yy = r() * B; x.moveTo(0, yy); x.bezierCurveTo(L * .3, yy + (r() - .5) * 8, L * .6, yy + (r() - .5) * 8, L, yy); x.stroke(); }
        x.restore();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function murTex(base) {
  return canvasTex(512, 512, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); const r = srnd(8); for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},.025)`; x.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4); } });
}

/* ---------------------------------------------------------------- entrée d'appartement, le soir */
export function makeEntree(R, o = {}) {
  const O = { mur: '#d9cbb6', porte: '#3e4f5a', moulure: '#e8dccb', ...o };
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#1a1412'); scene.environment = R.env; scene.environmentIntensity = .28;
  const sol = mesh(new THREE.PlaneGeometry(8, 8), std('#ffffff', .45, { map: (() => { const t = parquetTex(); t.repeat.set(5, 5); return t; })() })); sol.rotation.x = -Math.PI / 2; scene.add(sol);
  // murs (fond z = -1.2, côté gauche x = -1.6)
  const murM = std(O.mur, .9, { map: murTex(O.mur) });
  const fond = mesh(new THREE.PlaneGeometry(8, 3.2), murM); fond.position.set(0, 1.6, -1.2); scene.add(fond);
  const gauche = mesh(new THREE.PlaneGeometry(6, 3.2), murM); gauche.rotation.y = Math.PI / 2; gauche.position.set(-1.6, 1.6, 1.8); scene.add(gauche);
  const plinthe = std('#efe6d8', .6);
  const pl = mesh(new THREE.BoxGeometry(8, .12, .02), plinthe); pl.position.set(0, .06, -1.19); scene.add(pl);
  // moulures (cadres) sur le mur du fond
  const mould = std(O.moulure, .7);
  const cadre = (x, y, w, h, z = -1.19) => { const g = new THREE.Group(); [[w, .022, 0, h / 2], [w, .022, 0, -h / 2], [.022, h, w / 2, 0], [.022, h, -w / 2, 0]].forEach(([a, b, px, py]) => { const m = mesh(new RoundedBoxGeometry(a, b, .02, 2, .006), mould); m.position.set(px, py, 0); g.add(m); }); g.position.set(x, y, z); scene.add(g); };
  cadre(-.2, .55, .9, .62); cadre(1.1, .55, .9, .62); cadre(-.2, 1.85, .9, 1.4); cadre(2.4, 1.2, .9, 2.0);
  // porte d'entrée (à droite du fond)
  const porteG = new THREE.Group(); porteG.position.set(1.15, 0, -1.17); scene.add(porteG);
  const porteM = std(O.porte, .55, { bumpMap: grainTex(3, 9000, 256, 1), bumpScale: .3 });
  const porte = mesh(new RoundedBoxGeometry(.92, 2.2, .05, 3, .008), porteM); porte.position.y = 1.1; porteG.add(porte);
  [[.3, .75], [.3, 1.55]].forEach(([, y]) => [-1, 1].forEach(s => { const p = mesh(new RoundedBoxGeometry(.32, y > 1 ? .8 : .6, .02, 2, .005), porteM); p.position.set(s * .2, y, .03); porteG.add(p); }));
  const chamb = std('#efe6d8', .6); [[1.04, .06, 0, 2.23], [.06, 2.26, -.49, 1.12], [.06, 2.26, .49, 1.12]].forEach(([w, h, x, y]) => { const m = mesh(new THREE.BoxGeometry(w, h, .07), chamb); m.position.set(x, y, 0); porteG.add(m); });
  const laiton = new THREE.MeshStandardMaterial({ color: '#c9a050', metalness: 1, roughness: .25 });
  const poignee = sphere(.03, laiton); poignee.scale.set(1, 1, .7); poignee.position.set(-.36, 1.02, .06); porteG.add(poignee);
  // console + miroir rond + lampe
  const consoleG = new THREE.Group(); consoleG.position.set(-.35, 0, -1.0); scene.add(consoleG);
  const bois = std('#ffffff', .5, { map: (() => { const t = woodTex('#7a5232', 9); t.repeat.set(1, 1); return t; })() });
  const plateau = mesh(new RoundedBoxGeometry(1.1, .035, .36, 3, .01), bois); plateau.position.y = .82; consoleG.add(plateau);
  const metalN = new THREE.MeshStandardMaterial({ color: '#1c1916', metalness: .8, roughness: .35 });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const l = mesh(new THREE.CylinderGeometry(.012, .009, .8, 12), metalN); l.position.set(a * .5, .4, b * .14); consoleG.add(l); });
  const tab = mesh(new RoundedBoxGeometry(1.0, .02, .3, 2, .006), bois); tab.position.y = .2; consoleG.add(tab);
  const miroirG = new THREE.Group(); miroirG.position.set(0, 1.45, -.17); consoleG.add(miroirG);
  const cadreM = mesh(new THREE.TorusGeometry(.36, .018, 16, 96), laiton); miroirG.add(cadreM);
  const glace = new THREE.Mesh(new THREE.CircleGeometry(.36, 64), new THREE.MeshStandardMaterial({ color: '#9aa4a8', metalness: 1, roughness: .06, envMapIntensity: 1.4 })); glace.position.z = -.005; miroirG.add(glace);
  const lampe = new THREE.Group(); lampe.position.set(.38, .84, -.04); consoleG.add(lampe);
  const pied = mesh(new THREE.SphereGeometry(.09, 32, 24), std('#e9e0d0', .3, { })); pied.scale.set(1, 1.25, 1); pied.position.y = .1; lampe.add(pied);
  const tige = mesh(new THREE.CylinderGeometry(.006, .006, .14, 8), laiton); tige.position.y = .27; lampe.add(tige);
  const abatM = new THREE.MeshStandardMaterial({ color: '#f3e6cc', roughness: .9, side: THREE.DoubleSide, emissive: '#ffb860', emissiveIntensity: .9, transparent: true, opacity: .97 });
  const abat = mesh(new THREE.CylinderGeometry(.09, .15, .17, 40, 1, true), abatM, false); abat.position.y = .38; lampe.add(abat);
  const ampoule = new THREE.PointLight('#ffb26a', 3.2, 6, 2); ampoule.position.set(0, .36, 0); ampoule.castShadow = true; ampoule.shadow.mapSize.set(1024, 1024); ampoule.shadow.bias = -.002; ampoule.shadow.radius = 4; lampe.add(ampoule);
  if (O.flacons) {
    const verre = new THREE.MeshPhysicalMaterial({ color: '#f3e3c8', roughness: .05, transmission: .6, thickness: .02, clearcoat: 1, transparent: true, opacity: .85 });
    [[-.42, .07, .05, '#e8b860'], [-.3, .055, .045, '#d48a9a'], [.12, .06, .06, '#c9c2e0']].forEach(([x, h, w2, cap]) => { const b = mesh(new RoundedBoxGeometry(w2, h * 1.4, w2 * .7, 3, .01), verre); b.position.set(x, .837 + h * .7, -.05); consoleG.add(b); const c = mesh(new THREE.CylinderGeometry(.012, .012, .025, 16), new THREE.MeshStandardMaterial({ color: cap, metalness: .7, roughness: .25 })); c.position.set(x, .837 + h * 1.4 + .012, -.05); consoleG.add(c); });
  }
  // vide-poche + plante
  const coupe = mesh(new THREE.CylinderGeometry(.08, .05, .03, 32), std('#2a2522', .3)); coupe.position.set(-.3, .855, .02); coupe.name = 'vide-poche'; consoleG.add(coupe);
  const pot = mesh(new THREE.CylinderGeometry(.12, .09, .3, 32), std('#c9b9a4', .8)); pot.position.set(-1.25, .15, -.85); scene.add(pot);
  const feuilleM = std('#2f5a3a', .6, { side: THREE.DoubleSide }); const rr = srnd(3);
  for (let i = 0; i < 22; i++) { const f = mesh(new THREE.SphereGeometry(.09, 12, 8), feuilleM); f.scale.set(.35, 1, .06); const a = rr() * TAU, h = .45 + rr() * .7; f.position.set(-1.25 + Math.cos(a) * .15 * rr(), h, -.85 + Math.sin(a) * .15 * rr()); f.rotation.set((rr() - .5) * 1.4, a, (rr() - .5) * 1.2); scene.add(f); }
  // patères + manteaux
  const pat = new THREE.Group(); pat.position.set(-1.58, 1.7, .6); scene.add(pat);
  const planche = mesh(new RoundedBoxGeometry(.03, .08, .9, 2, .008), bois); pat.add(planche);
  [['#8a6a4a', -.25], ['#2e3a4a', .1]].forEach(([c, z]) => { const m = mesh(new THREE.CapsuleGeometry(.13, .7, 8, 16), std(c, .95)); m.scale.set(.6, 1, 1); m.position.set(.08, -.45, z); pat.add(m); });
  // lumières
  const amb = new THREE.HemisphereLight('#ffd9b0', '#2a1e16', .35); scene.add(amb);
  const cle = new THREE.SpotLight('#ffe7cc', 9, 9, .55, .8, 2); cle.position.set(1.6, 2.6, 2.2); cle.target.position.set(0, 1, -.3); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.bias = -.0004; cle.shadow.normalBias = .01; scene.add(cle, cle.target);
  const nuit = new THREE.SpotLight('#7f9ad8', 6, 8, .7, .9, 2); nuit.position.set(-1.2, 2.2, 2.8); nuit.target.position.set(0, 1.2, 0); scene.add(nuit, nuit.target);
  return { scene, console: consoleG, plateauY: .837, porte: porteG, lampe, cle, nuit };
}

/* ---------------------------------------------------------------- rue pavée de nuit, guirlandes */
function pavesTex() {
  const r = srnd(12);
  const draw = bump => (x, w, h) => {
    x.fillStyle = bump ? '#202020' : '#1b1a1c'; x.fillRect(0, 0, w, h);
    const n = 16, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const ox = (j % 2) * s / 2, X = i * s + ox + 3 + r() * 3, Y = j * s + 3 + r() * 3, S = s - 7;
      for (const dx of [0, -w]) {
        x.beginPath(); roundRect(x, X + dx, Y, S, S, S * .3);
        if (bump) { const g = x.createRadialGradient(X + dx + S / 2, Y + S / 2, 2, X + dx + S / 2, Y + S / 2, S * .7); g.addColorStop(0, '#fff'); g.addColorStop(1, '#888'); x.fillStyle = g; }
        else { const v = 55 + r() * 35; x.fillStyle = `rgb(${v},${v - 4},${v - 2})`; }
        x.fill();
      }
    }
  };
  const map = canvasTex(1024, 1024, draw(false)), bump = canvasTex(1024, 1024, draw(true), false);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 30); }
  return { map, bump };
}
function facadeTex(seed, base = '#b9a58a') {
  // façade haussmannienne simplifiée : pierre, fenêtres hautes (certaines allumées), balcons
  const r = srnd(seed);
  return canvasTex(1024, 2048, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(0, i * 52, w, 2); }
    const cols = 4, rows = 5;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const X = 70 + i * (w - 140) / cols + 30, Y = 220 + j * 360, Wd = 150, Hd = 250;
      const lit = r() < .45; const g = x.createLinearGradient(X, Y, X, Y + Hd);
      if (lit) { g.addColorStop(0, '#ffcf86'); g.addColorStop(1, '#e88f3a'); } else { g.addColorStop(0, '#1d2633'); g.addColorStop(1, '#0e1218'); }
      x.fillStyle = g; x.fillRect(X, Y, Wd, Hd);
      x.fillStyle = 'rgba(30,22,16,.9)'; x.fillRect(X + Wd / 2 - 3, Y, 6, Hd); x.fillRect(X, Y + Hd * .42, Wd, 5);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X - 10, Y - 14, Wd + 20, 12);
      if (j === 1 || j === 4) { x.strokeStyle = '#15110e'; x.lineWidth = 4; x.strokeRect(X - 16, Y + Hd - 70, Wd + 32, 70); for (let k = 0; k < 10; k++) { x.beginPath(); x.moveTo(X - 16 + k * (Wd + 32) / 9, Y + Hd - 70); x.lineTo(X - 16 + k * (Wd + 32) / 9, Y + Hd); x.stroke(); } }
    }
  });
}
export function makeRue(R) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0b0d14'); scene.environment = R.env; scene.environmentIntensity = .12;
  scene.fog = new THREE.FogExp2('#141220', .055);
  const P = pavesTex();
  const sol = mesh(new THREE.PlaneGeometry(7, 40), new THREE.MeshPhysicalMaterial({ map: P.map, bumpMap: P.bump, bumpScale: 2, roughness: .32, clearcoat: .6, clearcoatRoughness: .15 })); sol.rotation.x = -Math.PI / 2; sol.position.z = -12; scene.add(sol);
  // trottoirs
  const trot = std('#4a4642', .7); [-1, 1].forEach(s => { const t = mesh(new THREE.BoxGeometry(1.2, .12, 40), trot); t.position.set(s * 2.9, .06, -12); scene.add(t); });
  // façades de part et d'autre (rue qui fuit vers -z)
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const m = mesh(new THREE.PlaneGeometry(6, 14), new THREE.MeshStandardMaterial({ map: facadeTex(i * 7 + (s > 0 ? 3 : 0), i % 2 ? '#b5a183' : '#c2ae90'), roughness: .9, emissive: '#ffffff', emissiveMap: facadeTex(i * 7 + (s > 0 ? 3 : 0), '#000000'), emissiveIntensity: .9 }), false);
    m.rotation.y = -s * Math.PI / 2; m.position.set(s * 3.5, 7, 2 - i * 6); scene.add(m);
    // vitrine au rez-de-chaussée
    const vit = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.9), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffb46a' : '#f6d6a0' })); vit.rotation.y = -s * Math.PI / 2; vit.position.set(s * 3.48, 1.15, 2 - i * 6); scene.add(vit);
    const store = mesh(new THREE.BoxGeometry(.9, .06, 4.2), std(i % 3 ? '#5a1f22' : '#1f3a2c', .8)); store.position.set(s * 3.1, 2.4, 2 - i * 6); store.rotation.z = s * .35; scene.add(store);
  }
  // boutique ODELE : lettrage sur la vitrine (côté droit) + enseignes drapeaux le long de la rue
  const lettrage = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .86), new THREE.MeshBasicMaterial({ map: logoTex('#2a1c12', { sous: 'MAROQUINERIE' }), transparent: true, toneMapped: false }));
  lettrage.rotation.y = -Math.PI / 2; lettrage.position.set(3.45, 1.45, -1.2); scene.add(lettrage);
  const fondE = '#17261f';
  [[2.75, -3.6], [-2.75, -8.5], [2.75, -13]].forEach(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x, 3.0, z); scene.add(g);
    const bras = mesh(new THREE.BoxGeometry(.8, .03, .03), std('#141414', .4, { metalness: .7 })); bras.position.set(Math.sign(x) * .25, .24, 0); g.add(bras);
    const pl = mesh(new RoundedBoxGeometry(.95, .4, .04, 2, .01), std(fondE, .5)); g.add(pl);
    [1, -1].forEach(sz => { const f = new THREE.Mesh(new THREE.PlaneGeometry(.88, .34), new THREE.MeshBasicMaterial({ map: logoTex('#e8c27a', { fond: fondE, w: 1024, h: 400, glow: 18 }), toneMapped: false })); f.position.z = sz * .021; if (sz < 0) f.rotation.y = Math.PI; g.add(f); });
    const spot = new THREE.PointLight('#ffd9a0', 1.2, 2.2, 2); spot.position.set(0, .5, .4); g.add(spot);
  });
  // banderole ODELE suspendue au-dessus de la rue
  { const g = new THREE.Group(); g.position.set(0, 2.75, -7.5); scene.add(g);
    const tissu = mesh(new THREE.PlaneGeometry(1.7, .62), new THREE.MeshStandardMaterial({ map: logoTex('#e8c27a', { fond: fondE }), side: THREE.DoubleSide, roughness: .8, emissive: '#ffffff', emissiveIntensity: .25, emissiveMap: logoTex('#e8c27a', { fond: '#000000' }) })); g.add(tissu);
    [-1, 1].forEach(sx => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, 1.6, 6), std('#111', .8)); c.position.set(sx * 1.6, .55, 0); c.rotation.z = sx * -1.05; g.add(c); });
    const l = new THREE.SpotLight('#ffd9a0', 6, 5, .6, .8, 2); l.position.set(0, -1.2, 1.6); l.target = tissu; g.add(l); }
  // guirlandes d'ampoules en travers de la rue
  const bulbM = new THREE.MeshStandardMaterial({ color: '#fff2d0', emissive: '#ffbe6a', emissiveIntensity: 6 });
  const filM = std('#111', .8); const bulbs = [];
  for (let k = 0; k < 8; k++) {
    const z = 1 - k * 2.6, A = V(-3.4, 4.2, z), B = V(3.4, 4.2, z - .6);
    const pts = []; for (let i = 0; i <= 20; i++) { const u = i / 20; const p = A.clone().lerp(B, u); p.y -= Math.sin(u * Math.PI) * .7; pts.push(p); }
    const c = new THREE.CatmullRomCurve3(pts); scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, .006, 4), filM));
    for (let i = 1; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), bulbM); b.position.copy(c.getPointAt(i / 14)); b.position.y -= .05; scene.add(b); bulbs.push(b); }
  }
  // réverbères
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * 2.5, 0, -1 - i * 7 + (s > 0 ? 3 : 0)); scene.add(g);
    const mat = std('#141414', .5, { metalness: .6 });
    const m = mesh(new THREE.CylinderGeometry(.04, .06, 3.6, 12), mat); m.position.y = 1.8; g.add(m);
    const lan = mesh(new THREE.CylinderGeometry(.14, .08, .35, 6), new THREE.MeshStandardMaterial({ color: '#ffe4b0', emissive: '#ffc070', emissiveIntensity: 4 })); lan.position.y = 3.75; g.add(lan);
  }
  // halos de bokeh au fond
  const bt = bokehTex(); const r = srnd(31);
  for (let i = 0; i < 60; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, color: new THREE.Color().setHSL(.07 + r() * .06, .8, .55 + r() * .2), transparent: true, opacity: .5 + r() * .4, depthWrite: false, fog: false }));
    sp.position.set((r() - .5) * 7, .6 + r() * 4, -14 - r() * 14); sp.scale.setScalar(.3 + r() * .5); scene.add(sp);
  }
  // lumières
  scene.add(new THREE.HemisphereLight('#6a78b0', '#2a1a10', .5));
  const cle = new THREE.SpotLight('#ffcf98', 22, 12, .5, .7, 2); cle.position.set(1.8, 4, 2.5); cle.target.position.set(0, 1, -1); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.bias = -.0004; cle.shadow.normalBias = .01; scene.add(cle, cle.target);
  const rim = new THREE.SpotLight('#ff9a5a', 30, 14, .6, .8, 2); rim.position.set(-1.5, 3.2, -5); rim.target.position.set(0, 1.2, 0); scene.add(rim, rim.target);
  const bleu = new THREE.DirectionalLight('#5a70c0', .6); bleu.position.set(-3, 5, 3); scene.add(bleu);
  return { scene, cle, rim, bulbs };
}

/* ---------------------------------------------------------------- studio produit (fond couleur, socle, balayage de lumière) */
export function makeStudio(R, fond = '#e9dcc8') {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(fond); scene.environment = R.env; scene.environmentIntensity = .55;
  const cyc = mesh(new THREE.PlaneGeometry(20, 20), std(fond, .95)); cyc.rotation.x = -Math.PI / 2; scene.add(cyc);
  const murF = mesh(new THREE.PlaneGeometry(20, 10), std(fond, .95)); murF.position.set(0, 5, -3); scene.add(murF);
  const socle = mesh(new THREE.CylinderGeometry(.34, .34, .12, 96), std('#f6efe4', .5)); socle.position.y = .06; scene.add(socle);
  const socle2 = mesh(new THREE.CylinderGeometry(.24, .24, .2, 96), std('#efe5d6', .5)); socle2.position.set(.5, .1, -.3); scene.add(socle2);
  const fc = new THREE.Color(fond).multiplyScalar(.82).getStyle();
  const mur = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .58), new THREE.MeshStandardMaterial({ map: logoTex(fc, { sous: 'MAROQUINERIE' }), transparent: true, roughness: .9 })); mur.position.set(0, .72, -2.98); scene.add(mur);
  scene.add(new THREE.HemisphereLight('#fff6ea', '#c8b49a', .35));
  const cle = new THREE.SpotLight('#fff3e2', 5, 8, .45, .7, 2); cle.position.set(1.2, 1.9, 1.6); cle.target.position.set(0, .15, 0); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.bias = -.0003; cle.shadow.normalBias = .005; scene.add(cle, cle.target);
  const contre = new THREE.SpotLight('#ffffff', 6, 8, .5, .8, 2); contre.position.set(-1.2, 1.4, -1.4); contre.target.position.set(0, .15, 0); scene.add(contre, contre.target);
  return { scene, socle, socle2, cle, contre, murF, cyc };
}

/* ---------------------------------------------------------------- marché de Noël (la rue de nuit + chalets, sapins) */
export function makeMarche(R) {
  const M = makeRue(R); const scene = M.scene;
  const boisM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .8, map: (() => { const t = woodTex('#6a4428', 14); t.repeat.set(2, 3); return t; })() });
  const toitM = std('#f2efe9', .9);
  const bulbM = new THREE.MeshStandardMaterial({ color: '#fff2d0', emissive: '#ffbf70', emissiveIntensity: 5 });
  const chalets = [];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); g.position.set(s * 2.0, 0, .6 - i * 3.2 + (s > 0 ? 1.4 : 0)); g.rotation.y = -s * Math.PI / 2; scene.add(g); chalets.push(g);
    const back = mesh(new THREE.BoxGeometry(2.4, 2.2, .08), boisM); back.position.set(0, 1.1, -.9); g.add(back);
    [-1, 1].forEach(k => { const sd = mesh(new THREE.BoxGeometry(.08, 2.2, 1.0), boisM); sd.position.set(k * 1.2, 1.1, -.45); g.add(sd); });
    const comptoir = mesh(new THREE.BoxGeometry(2.4, .08, .5), boisM); comptoir.position.set(0, 1.05, .0); g.add(comptoir);
    const bas = mesh(new THREE.BoxGeometry(2.4, 1.0, .06), boisM); bas.position.set(0, .5, -.2); g.add(bas);
    [-1, 1].forEach(k => { const t = mesh(new THREE.BoxGeometry(1.45, .06, 1.5), toitM); t.position.set(k * .62, 2.45, -.3); t.rotation.z = k * -.5; g.add(t); });
    // intérieur chaud + marchandises
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffb15a' : '#ffcf8a' })); glow.position.set(0, 1.65, -.85); g.add(glow);
    for (let b = 0; b < 15; b++) { const bb = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), bulbM); bb.position.set(-1.15 + b * 2.3 / 14, 2.12 - Math.sin(b / 14 * Math.PI) * .12, .12); g.add(bb); }
    const pl = new THREE.PointLight('#ffb060', 2.5, 3.5, 2); pl.position.set(0, 1.7, -.2); g.add(pl);
  }
  // sapins illuminés
  const sapM = std('#1d3a26', .9); const r = srnd(9);
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group(); g.position.set((i % 2 ? 1 : -1) * (2.6 + r() * .3), 0, -3 - i * 3.5); scene.add(g);
    for (let k = 0; k < 4; k++) { const c = mesh(new THREE.ConeGeometry(.75 - k * .15, .9, 16), sapM); c.position.y = .9 + k * .5; g.add(c); }
    for (let k = 0; k < 18; k++) { const a = r() * TAU, h = .5 + r() * 2; const rad = (.75 - (h - .5) / 2 * .55); const b = new THREE.Mesh(new THREE.SphereGeometry(.025, 8, 6), bulbM); b.position.set(Math.cos(a) * rad, h, Math.sin(a) * rad); g.add(b); }
  }
  return { ...M, chalets };
}

/* ---------------------------------------------------------------- bureau lumineux (jour) */
export function makeBureau(R) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#dfe6ea'); scene.environment = R.env; scene.environmentIntensity = .7;
  const sol = mesh(new THREE.PlaneGeometry(10, 10), std('#c9bfb2', .7)); sol.rotation.x = -Math.PI / 2; scene.add(sol);
  const murM = std('#efebe4', .95, { map: murTex('#efebe4') });
  const fond = mesh(new THREE.PlaneGeometry(10, 4), murM); fond.position.set(0, 2, -1.4); scene.add(fond);
  // grande fenêtre (ciel + immeubles flous)
  const ciel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), new THREE.MeshBasicMaterial({ map: canvasTex(512, 340, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9ec3e6'); g.addColorStop(1, '#e8eef2'); x.fillStyle = g; x.fillRect(0, 0, w, h); const r = srnd(4); for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(${200 + r() * 30},${195 + r() * 30},${190 + r() * 30},1)`; const bw = 40 + r() * 60, bh = 80 + r() * 140; x.fillRect(i * 58 - 10, h - bh, bw, bh); } }), toneMapped: false })); ciel.position.set(.9, 1.75, -1.39); scene.add(ciel);
  const cadre = std('#2a2a2c', .5); [[2.7, .05, .9, 2.62], [2.7, .05, .9, .88], [.05, 1.8, -.42, 1.75], [.05, 1.8, 2.22, 1.75], [.04, 1.7, .9, 1.75]].forEach(([w, h, x, y]) => { const m = mesh(new THREE.BoxGeometry(w, h, .04), cadre); m.position.set(x, y, -1.37); scene.add(m); });
  // bureau
  const bois = std('#ffffff', .45, { map: (() => { const t = woodTex('#a07a52', 23); return t; })() });
  const plateau = mesh(new RoundedBoxGeometry(1.5, .04, .75, 3, .01), bois); plateau.position.set(0, .74, -.6); scene.add(plateau);
  const pied = std('#1e1e20', .4, { metalness: .6 });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const l = mesh(new THREE.BoxGeometry(.04, .72, .04), pied); l.position.set(a * .7, .36, -.6 + b * .33); scene.add(l); });
  // ordinateur portable générique
  const alu = new THREE.MeshPhysicalMaterial({ color: '#c9ccd2', metalness: .7, roughness: .3 });
  const base = mesh(new RoundedBoxGeometry(.32, .012, .22, 2, .004), alu); base.position.set(-.3, .766, -.62); scene.add(base);
  const ecr = new THREE.Group(); ecr.position.set(-.3, .772, -.73); ecr.rotation.x = -.25; scene.add(ecr);
  const lid = mesh(new RoundedBoxGeometry(.32, .21, .008, 2, .004), alu); lid.position.y = .105; ecr.add(lid);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(.3, .19), new THREE.MeshBasicMaterial({ map: canvasTex(480, 300, (x, w, h) => { x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, w, h); x.fillStyle = '#3b6aa0'; x.fillRect(0, 0, w, 26); const r = srnd(6); for (let i = 0; i < 9; i++) { x.fillStyle = '#c8d0d8'; x.fillRect(30, 50 + i * 26, 120 + r() * 280, 10); } }), toneMapped: false })); sc.position.set(0, .105, .0045); ecr.add(sc);
  // tasse, carnet, plante
  const tasse = mesh(new THREE.CylinderGeometry(.04, .035, .09, 24), std('#f4f1ec', .3)); tasse.position.set(.1, .805, -.82); scene.add(tasse);
  const carnet = mesh(new RoundedBoxGeometry(.15, .015, .21, 2, .003), std('#2f5a4a', .8)); carnet.position.set(.2, .768, -.5); carnet.rotation.y = .3; scene.add(carnet);
  const pot = mesh(new THREE.CylinderGeometry(.07, .055, .13, 24), std('#d8cfc2', .8)); pot.position.set(.6, .825, -.85); scene.add(pot);
  const fM = std('#3f6a45', .6, { side: THREE.DoubleSide }); const r = srnd(8);
  for (let i = 0; i < 14; i++) { const f = mesh(new THREE.SphereGeometry(.06, 10, 8), fM); f.scale.set(.3, 1, .06); const a = r() * TAU; f.position.set(.6 + Math.cos(a) * .05, .95 + r() * .2, -.85 + Math.sin(a) * .05); f.rotation.set((r() - .5) * 1.2, a, (r() - .5)); scene.add(f); }
  const chaise = new THREE.Group(); chaise.position.set(.1, 0, .05); scene.add(chaise);
  const ass = mesh(new RoundedBoxGeometry(.5, .07, .48, 3, .03), std('#3a3d44', .8)); ass.position.y = .48; chaise.add(ass);
  const dos = mesh(new RoundedBoxGeometry(.48, .55, .07, 3, .03), std('#3a3d44', .8)); dos.position.set(0, .8, .22); chaise.add(dos);
  // lumière du jour
  scene.add(new THREE.HemisphereLight('#eaf2ff', '#b8a890', .9));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6); sun.position.set(2.5, 3.5, -2.5); sun.target.position.set(0, .7, -.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -2; sun.shadow.camera.right = 2; sun.shadow.camera.top = 2; sun.shadow.camera.bottom = -2; sun.shadow.bias = -.0004; sun.shadow.normalBias = .01; scene.add(sun, sun.target);
  const fill = new THREE.SpotLight('#ffffff', 5, 8, .6, .9, 2); fill.position.set(-1, 2, 2); fill.target.position.set(0, .8, -.6); scene.add(fill, fill.target);
  return { scene, plateauY: .76, chaise };
}
