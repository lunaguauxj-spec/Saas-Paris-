// Objets 3D des histoires : les articles ODELE modélisés d'après les vraies photos (img/photos/…),
// et les accessoires génériques (sans marque). Unité : mètre.
import { THREE, RoundedBoxGeometry, V, mix, clamp, TAU, logoTex, canvasTex, grainTex, crocoTex, taperTube, mesh, capsule, sphere, srnd } from './moteur.js';

export const OR = () => new THREE.MeshStandardMaterial({ color: '#d8ad5a', metalness: 1, roughness: .22 });

/* ---------------------------------------------------------------- matières */
const _cache = {};
export function croco(base, { seed = 4, rows = 9, gloss = .35, rough = .42, clear = .35, rep = [1, 1], bump = .8, groove = null, doux = null, env = 1, reg = 0 } = {}) {
  const k = [base, seed, rows, gloss, rep.join(), groove, doux, env, reg].join('|');
  if (!_cache[k]) {
    // sur les teintes claires, sillons brun léger (sinon ça fait « mur de pierres »)
    const L = new THREE.Color(base).getHSL({}, THREE.SRGBColorSpace).l, clair = L > .5;
    const T = crocoTex(base, { seed, rows: clair ? Math.round(rows * 1.5) : rows, gloss, dark: clair ? .25 : .55, doux: doux ?? (clair ? .5 : 1), groove: groove ?? (clair ? 'rgba(105,75,40,.32)' : 'rgba(0,0,0,.55)'), reg });
    T.map.repeat.set(...rep); T.bump.repeat.set(...rep);
    _cache[k] = new THREE.MeshPhysicalMaterial({ map: T.map, bumpMap: T.bump, bumpScale: bump, roughness: rough, clearcoat: clear, clearcoatRoughness: .35, sheen: .3, sheenColor: '#ffffff', sheenRoughness: .5, envMapIntensity: env });
  }
  return _cache[k];
}
export function marbreTex(seed = 7) {
  const r = srnd(seed);
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#f4f2ee'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      x.strokeStyle = `rgba(${150 + r() * 40},${150 + r() * 40},${160 + r() * 40},${.15 + r() * .35})`; x.lineWidth = .6 + r() * 3;
      x.beginPath(); let px = r() * w, py = r() * h; x.moveTo(px, py);
      for (let s = 0; s < 14; s++) { px += (r() - .5) * 90; py += (r() - .3) * 60; x.lineTo(px, py); }
      x.stroke();
    }
    x.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 40; i++) { x.beginPath(); x.arc(r() * w, r() * h, 6 + r() * 30, 0, TAU); x.fill(); }
  });
}
const suede = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, bumpMap: grainTex(9, 40000, 256, .8), bumpScale: .6 });

/* ---------------------------------------------------------------- chaîne en maillons acryliques marbrés */
export function makeChaine(n = 22, linkL = .03) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ map: marbreTex(), color: '#d6d3cd', roughness: .18, clearcoat: 1, clearcoatRoughness: .05, sheen: .4, sheenColor: '#ffffff' });
  const geo = new THREE.TorusGeometry(linkL * .36, linkL * .16, 12, 28); geo.scale(1.22, .82, 1);
  const links = []; for (let i = 0; i < n; i++) { const m = mesh(geo, mat); g.add(m); links.push(m); }
  const up = V(0, 0, 1);
  // pose les maillons le long d'une courbe (A, B en coordonnées du groupe)
  g.poser = (curve) => {
    const L = curve.getLength(), nv = Math.min(n, Math.max(2, Math.round(L / (linkL * .78))));
    for (let i = 0; i < n; i++) {
      links[i].visible = i < nv; if (i >= nv) continue;
      const u = (i + .5) / nv, p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const m = links[i]; m.position.copy(p);
      m.quaternion.setFromUnitVectors(V(1, 0, 0), t);
      if (i % 2) m.rotateX(Math.PI / 2);
    }
  };
  g.links = links; return g;
}
// courbe d'une chaîne qui pend entre A et B (flèche « sag » vers le bas, décalage « out » vers l'avant)
export const chainette = (A, B, sag = .12, out = V(0, 0, 0)) => {
  const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; const p = A.clone().lerp(B, u); p.y -= Math.sin(u * Math.PI) * sag; p.add(out.clone().multiplyScalar(Math.sin(u * Math.PI))); pts.push(p); }
  return new THREE.CatmullRomCurve3(pts);
};

/* ---------------------------------------------------------------- sac boîte effet croco (noir / beige) */
export const SAC_BOITE = { noir: { c: '#1d1b19', lin: '#b9a283', gloss: .45, rough: .3, clear: .85, bump: .8 }, beige: { c: '#cfb995', lin: '#bba585', gloss: .2, rough: .45, clear: .4, bump: .35 } };
export function makeSacBoite(coloris = 'noir', { chaine = true } = {}) {
  const C = SAC_BOITE[coloris];
  const Wd = .2, Hd = .125, Dd = .072;
  const g = new THREE.Group(); g.name = 'sac-boite-' + coloris;
  const ph = _photos.boite, phO = { rough: coloris === 'noir' ? .32 : C.rough, clear: C.clear, k: coloris === 'noir' ? 1.6 : 1.5, bump: coloris === 'noir' ? 2.2 : .9, env: coloris === 'noir' ? 1.8 : 1.1 };
  const cr = ph ? crocoPhoto('boite', C.c, [1.35, 4.2], phO) : croco(C.c, { seed: coloris === 'noir' ? 11 : 12, rows: 12, gloss: C.gloss, rough: C.rough, clear: C.clear, bump: C.bump, rep: [1, .7] });
  const crS = ph ? crocoPhoto('boite', C.c, [.5, 4.2], phO) : croco(C.c, { seed: coloris === 'noir' ? 13 : 14, rows: 12, gloss: C.gloss, rough: C.rough, clear: C.clear, bump: C.bump, rep: [.36, .7] });
  const edge = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.c).multiplyScalar(.72), roughness: .5, clearcoat: .3 });
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  // corps (ouvert en haut) : faces px, nx, py, ny, pz, nz
  const body = mesh(new RoundedBoxGeometry(Wd, Hd, Dd, 4, .007), [crS, crS, hidden, cr, cr, cr]); body.position.y = Hd / 2; g.add(body);
  const lining = new THREE.Mesh(new THREE.BoxGeometry(Wd - .006, Hd - .004, Dd - .006), suede(C.lin)); lining.material.side = THREE.BackSide; lining.position.y = Hd / 2 + .001; g.add(lining);
  // rebord en haut (épaisseur du cuir)
  const rim = new THREE.Group(); g.add(rim);
  [[Wd, .004, .0035, 0, Dd / 2 - .002], [Wd, .004, .0035, 0, -Dd / 2 + .002], [.0035, .004, Dd, Wd / 2 - .002, 0], [.0035, .004, Dd, -Wd / 2 + .002, 0]].forEach(([w, h, d, x, z]) => { const b = mesh(new THREE.BoxGeometry(w, h, d), edge); b.position.set(x, Hd - .002, z); rim.add(b); });
  // couture verticale au centre de la face avant
  const seam = mesh(new THREE.BoxGeometry(.0016, Hd * .9, .0016), edge, false); seam.position.set(0, Hd / 2, Dd / 2 + .0005); g.add(seam);
  // étiquette dorée à l'intérieur
  const lab = mesh(new THREE.BoxGeometry(.024, .014, .001), OR(), false); lab.position.set(0, Hd - .03, -Dd / 2 + .0045); g.add(lab);
  // rabat : charnière au bord arrière du dessus ; dessus + face avant (charnière avant)
  const flap = new THREE.Group(); flap.position.set(0, Hd + .002, -Dd / 2); g.add(flap);
  const fT = mesh(new RoundedBoxGeometry(Wd + .006, .005, Dd + .004, 3, .002), cr); fT.position.set(0, 0, Dd / 2 + .002); flap.add(fT);
  const fh = new THREE.Group(); fh.position.set(0, 0, Dd + .004); flap.add(fh);
  const fFh = Hd * .78;
  const fF = mesh(new RoundedBoxGeometry(Wd + .006, fFh, .005, 3, .0022), (ph ? crocoPhoto('boite', C.c, [1.35, 3.0], phO) : croco(C.c, { seed: coloris === 'noir' ? 15 : 16, rows: 12, gloss: C.gloss, rough: C.rough, clear: C.clear, bump: C.bump, rep: [1, .55] }))); fF.position.set(0, -fFh / 2, 0); fh.add(fF);
  // pli marqué du rabat
  const pli = mesh(new THREE.CylinderGeometry(.0034, .0034, Wd + .006, 12), cr); pli.rotation.z = Math.PI / 2; fh.add(pli);
  // anse : arc plat fixé en haut des côtés
  const hc = new THREE.CatmullRomCurve3([V(-Wd / 2 + .006, Hd - .01, 0), V(-Wd / 2 + .002, Hd + .055, 0), V(-Wd * .3, Hd + .115, 0), V(0, Hd + .13, 0), V(Wd * .3, Hd + .115, 0), V(Wd / 2 - .002, Hd + .055, 0), V(Wd / 2 - .006, Hd - .01, 0)]);
  const handle = mesh(taperTube(hc, .002, .002, 80, 12, 5.2), (ph ? crocoPhoto('boite', C.c, [2.4, .4], { ...phO, bump: phO.bump * .35 }) : croco(C.c, { seed: 17, rows: 12, gloss: C.gloss, rough: C.rough, clear: C.clear, bump: C.bump, rep: [2.2, .12] }))); g.add(handle);
  // pattes latérales qui tiennent l'anse
  [-1, 1].forEach(s => { const p = mesh(new RoundedBoxGeometry(.006, .034, .026, 2, .002), cr); p.position.set(s * (Wd / 2 + .001), Hd - .01, 0); g.add(p); });
  // anneaux dorés + mousquetons en bas des côtés
  const ors = OR(); const anchors = [];
  [-1, 1].forEach(s => {
    const ring = mesh(new THREE.TorusGeometry(.007, .0018, 10, 24), ors); ring.rotation.y = Math.PI / 2; ring.position.set(s * (Wd / 2 + .003), Hd * .3, Dd * .25); g.add(ring);
    const clip = new THREE.Group(); clip.position.set(s * (Wd / 2 + .006), Hd * .3 - .012, Dd * .25); g.add(clip);
    const cb = capsule(.0032, .014, ors, 10); clip.add(cb);
    const ce = mesh(new THREE.TorusGeometry(.006, .0016, 8, 20), ors); ce.position.y = -.012; ce.rotation.y = Math.PI / 2; clip.add(ce);
    anchors.push(V(s * (Wd / 2 + .006), Hd * .3 - .02, Dd * .25));
  });
  let ch = null;
  if (chaine) { ch = makeChaine(40, .036); g.add(ch); }
  const S = { g, flap, fh, handle, chain: ch, anchors, W: Wd, H: Hd, D: Dd, prise: V(0, Hd + .128, 0) };
  // ouverture 0 (fermé) → 1 (rabat basculé en arrière)
  S.ouvrir = (k) => { flap.rotation.x = -k * 2.2; fh.rotation.x = k * .9; };
  S.ouvrir(0);
  // chaîne : 'table' (posée devant le sac), 'pend' (sac porté à la main), ou une courbe donnée
  S.chaine = (mode = 'table', k = 0) => {
    if (!ch) return; const [A, B] = anchors;
    if (mode === 'table') { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; const p = A.clone().lerp(B, u); p.y = Math.max(.008, p.y * (1 - Math.sin(u * Math.PI) * 1.4)); p.z += Math.sin(u * Math.PI) * .075 + .01; pts.push(p); } ch.poser(new THREE.CatmullRomCurve3(pts)); }
    else if (mode === 'pend') ch.poser(chainette(A, B, .13, V(0, 0, .02 + Math.sin(k) * .01)));
    else ch.poser(mode);
  };
  S.chaine('table');
  return S;
}

/* ---------------------------------------------------------------- accessoires génériques */
export function makeCles() {
  const g = new THREE.Group(); const steel = new THREE.MeshStandardMaterial({ color: '#c8c8cc', metalness: 1, roughness: .28 }); const brass = new THREE.MeshStandardMaterial({ color: '#c9a050', metalness: 1, roughness: .3 });
  const ring = mesh(new THREE.TorusGeometry(.014, .0016, 8, 32), steel); g.add(ring);
  [[steel, .3], [brass, -.4]].forEach(([m, a], i) => {
    const k = new THREE.Group(); k.position.set(Math.sin(a) * .014, -Math.cos(a) * .014, i * .002); k.rotation.z = a; g.add(k);
    const head = mesh(new THREE.CylinderGeometry(.012, .012, .0025, 24), m); head.rotation.x = Math.PI / 2; head.position.y = -.014; k.add(head);
    const hole = mesh(new THREE.TorusGeometry(.003, .001, 6, 12), m); hole.position.y = -.006; k.add(hole);
    const blade = mesh(new THREE.BoxGeometry(.006, .04, .002), m); blade.position.y = -.045; k.add(blade);
    for (let j = 0; j < 4; j++) { const tooth = mesh(new THREE.BoxGeometry(.003, .004, .002), m); tooth.position.set(.004, -.035 - j * .006, 0); k.add(tooth); }
  });
  // porte-clés pompon
  const pom = sphere(.011, new THREE.MeshStandardMaterial({ color: '#d98c7a', roughness: 1, bumpMap: grainTex(5, 20000, 128, 1), bumpScale: 2 }), 16, 12); pom.position.set(-.012, -.03, 0); g.add(pom);
  return g;
}
export function makeRougeALevres() {
  const g = new THREE.Group();
  const tube = mesh(new THREE.CylinderGeometry(.0085, .0085, .05, 24), new THREE.MeshStandardMaterial({ color: '#1a1716', metalness: .6, roughness: .25 })); tube.position.y = .025; g.add(tube);
  const band = mesh(new THREE.CylinderGeometry(.0088, .0088, .006, 24), OR()); band.position.y = .05; g.add(band);
  const stick = mesh(new THREE.CylinderGeometry(.006, .006, .016, 20), new THREE.MeshPhysicalMaterial({ color: '#a3212e', roughness: .3, clearcoat: .6 })); stick.position.y = .06; g.add(stick);
  return g;
}
export function makeTel(col = '#262a30') {
  // téléphone générique (5,5 pouces), sans marque
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(.07, .142, .008, 4, .007), new THREE.MeshPhysicalMaterial({ color: col, roughness: .25, clearcoat: .8 })); g.add(b);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.064, .134), new THREE.MeshBasicMaterial({ color: '#0d1420' })); scr.position.z = .0041; g.add(scr);
  g.screen = scr; return g;
}
export function makeEcran(lines = ['19:52'], sub = '') {
  return canvasTex(320, 680, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#2a3550'); gr.addColorStop(1, '#5a3a58'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '200 92px sans-serif'; x.fillText(lines[0], w / 2, 190);
    if (sub) { x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.roundRect(22, 260, w - 44, 92, 18); x.fill(); x.fillStyle = '#1a1a1a'; x.font = '600 26px sans-serif'; x.fillText(sub, w / 2, 316); }
  });
}
// grand cabas en toile, générique, déformé, rempli de bazar
export function makeCabas(col = '#b9a589') {
  const g = new THREE.Group();
  const prof = [[.0, 0], [.17, .002], [.19, .03], [.2, .15], [.205, .3], [.215, .36]];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); pa.setXYZ(i, x * 1.0 + Math.sin(y * 30 + z * 20) * .004, y + Math.sin(x * 25) * .006, z * .42); }
  geo.computeVertexNormals();
  const toile = new THREE.MeshStandardMaterial({ color: col, roughness: .95, side: THREE.DoubleSide, bumpMap: (() => { const t = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#808080'; x.fillRect(0, 0, w, h); x.fillStyle = '#999'; for (let i = 0; i < w; i += 4) { x.fillRect(i, 0, 2, h); x.fillRect(0, i, w, 2); } }, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 16); return t; })(), bumpScale: 1 });
  const sac = mesh(geo, toile); g.add(sac);
  [-1, 1].forEach(s => { const c = new THREE.CatmullRomCurve3([V(-.1, .34, s * .08), V(-.08, .52, s * .08), V(0, .58, s * .08), V(.08, .52, s * .08), V(.1, .34, s * .08)]); g.add(mesh(taperTube(c, .004, .004, 40, 8, 4), toile)); });
  // le bazar qui dépasse
  const r = srnd(21), bazar = new THREE.Group(); g.add(bazar);
  const cols = ['#3b6aa0', '#e0c04a', '#c24a3a', '#f0ede6', '#2f6a4a', '#7a5ac0', '#e89a6a'];
  for (let i = 0; i < 14; i++) {
    const k = i % 4; let m;
    if (k === 0) m = mesh(new RoundedBoxGeometry(.06 + r() * .1, .1 + r() * .1, .02, 2, .006), new THREE.MeshStandardMaterial({ color: cols[i % 7], roughness: .7 }));
    else if (k === 1) m = mesh(new THREE.CylinderGeometry(.025, .028, .17, 20), new THREE.MeshPhysicalMaterial({ color: cols[(i + 2) % 7], roughness: .2, clearcoat: .6 }));
    else if (k === 2) m = sphere(.04 + r() * .03, new THREE.MeshStandardMaterial({ color: cols[(i + 4) % 7], roughness: 1 }), 16, 12);
    else m = mesh(new THREE.BoxGeometry(.14, .2, .012), new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: .9 }));
    m.position.set((r() - .5) * .26, .2 + r() * .14, (r() - .5) * .08); m.rotation.set((r() - .5) * .8, r() * 3, (r() - .5) * .9); bazar.add(m);
  }
  g.bazar = bazar; return g;
}

/* ---------------------------------------------------------------- coque téléphone portefeuille à bandoulière (5 coloris) */
export const COQUE = { bordeaux: '#8a1a22', noir: '#24211d', violet: '#c3add6', rose: '#e3b4ba', vert: '#a9bba2' };
export function makeCoque(coloris = 'bordeaux') {
  const c = COQUE[coloris];
  const g = new THREE.Group(); g.name = 'coque-' + coloris;
  const Wd = .078, Hd = .16, Dd = .0105;
  const noirM = new THREE.MeshPhysicalMaterial({ color: '#141312', roughness: .45, clearcoat: .3 });
  const bump = mesh(new RoundedBoxGeometry(Wd, Hd, Dd, 4, .009), noirM); g.add(bump);
  // écran (face +z)
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(Wd - .008, Hd - .008), new THREE.MeshPhysicalMaterial({ color: '#07090c', roughness: .05, clearcoat: 1 })); scr.position.z = Dd / 2 + .0002; g.add(scr); g.screen = scr;
  // dos croco (face -z)
  const cr = croco(c, { seed: 31, rows: 12, gloss: .4, rough: .32, clear: .7, rep: [1.5, 2.6], bump: .5 });
  const dos = mesh(new RoundedBoxGeometry(Wd - .004, Hd - .004, .002, 3, .0008), cr); dos.position.z = -Dd / 2 - .0004; g.add(dos);
  // module photo (en haut à gauche vu de dos)
  const cam = new THREE.Group(); cam.position.set(.018, Hd / 2 - .024, -Dd / 2 - .0015); g.add(cam);
  const plate = mesh(new RoundedBoxGeometry(.034, .034, .003, 3, .007), new THREE.MeshPhysicalMaterial({ color: '#d9d9de', metalness: .9, roughness: .2 })); cam.add(plate);
  [[-.0075, .0075], [-.0075, -.0075], [.0085, 0]].forEach(([x, y]) => { const l = mesh(new THREE.CylinderGeometry(.0062, .0062, .004, 28), new THREE.MeshPhysicalMaterial({ color: '#0a0a0c', roughness: .05, clearcoat: 1 })); l.rotation.x = Math.PI / 2; l.position.set(x, y, -.0015); cam.add(l); const rg = mesh(new THREE.TorusGeometry(.0062, .0008, 8, 24), new THREE.MeshStandardMaterial({ color: '#b8b8bd', metalness: 1, roughness: .25 })); rg.position.set(x, y, -.0035); cam.add(rg); });
  // poche zippée (bas du dos)
  const pocket = new THREE.Group(); pocket.position.set(0, -.026, -Dd / 2 - .0014); g.add(pocket);
  const pk = mesh(new RoundedBoxGeometry(Wd - .008, .098, .006, 3, .002), croco(c, { seed: 32, rows: 12, gloss: .4, rough: .32, clear: .7, rep: [1.5, 1.6], bump: .5 })); pk.position.z = -.003; pocket.add(pk);
  const zipM = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(.55), roughness: .6 });
  const zipTop = mesh(new THREE.BoxGeometry(Wd - .012, .003, .0015), zipM); zipTop.position.set(0, .047, -.0062); pocket.add(zipTop);
  const zipR = mesh(new THREE.BoxGeometry(.003, .09, .0015), zipM); zipR.position.set(-(Wd / 2 - .006), .0, -.0062); pocket.add(zipR);
  const pull = new THREE.Group(); pocket.add(pull);
  const ors = OR();
  const sl = mesh(new RoundedBoxGeometry(.006, .005, .003, 2, .001), ors); pull.add(sl);
  const tab = mesh(new RoundedBoxGeometry(.004, .011, .0012, 2, .0005), ors); tab.position.set(0, -.008, -.002); pull.add(tab);
  // anneaux + mousquetons en bas
  const anchors = [];
  [-1, 1].forEach(s => { const r2 = mesh(new THREE.TorusGeometry(.0045, .0012, 8, 20), ors); r2.position.set(s * .026, -Hd / 2 - .003, 0); g.add(r2); const cl = capsule(.0022, .011, ors, 10); cl.position.set(s * .026, -Hd / 2 - .013, 0); g.add(cl); anchors.push(V(s * .026, -Hd / 2 - .02, 0)); });
  const strapM = croco(c, { seed: 33, rows: 12, gloss: .4, rough: .35, clear: .6, rep: [8, .1] });
  const strap = new THREE.Mesh(new THREE.BufferGeometry(), strapM); strap.castShadow = true; g.add(strap);
  const S = { g, pocket, pull, anchors, strap, W: Wd, H: Hd, D: Dd };
  // fermeture éclair : k = 0 fermée (curseur en haut à droite vu de dos), 1 ouverte
  S.zip = (k) => { const L = Wd - .016; pull.position.set(-(Wd / 2 - .008) + L * clamp(k), .047, -.0075); };
  S.zip(0);
  // sangle : courbe en coordonnées du groupe (part d'un mousqueton, revient à l'autre)
  S.sangle = (curve) => { if (!curve) { strap.visible = false; return; } strap.visible = true; strap.geometry.dispose(); strap.geometry = taperTube(curve, .0016, .0016, 120, 8, 4.2); };
  S.sangle(null);
  return S;
}
// carte bancaire générique (sans marque)
export function makeCarte(c1 = '#24497a', c2 = '#4f86c6') {
  const tex = canvasTex(512, 324, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, c1); gr.addColorStop(1, c2); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = '#d9b867'; x.beginPath(); x.roundRect(48, 118, 70, 54, 9); x.fill();
    x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '500 30px monospace'; x.fillText('•••• •••• •••• 2048', 48, 240);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.arc(w - 60, 60, 120, 0, TAU); x.fill();
  });
  const g = new THREE.Group();
  const m = mesh(new RoundedBoxGeometry(.0856, .054, .0008, 2, .0003), [new THREE.MeshPhysicalMaterial({ color: c1 }), new THREE.MeshPhysicalMaterial({ color: c1 }), new THREE.MeshPhysicalMaterial({ color: c1 }), new THREE.MeshPhysicalMaterial({ color: c1 }), new THREE.MeshPhysicalMaterial({ map: tex, roughness: .3, clearcoat: .8 }), new THREE.MeshPhysicalMaterial({ color: c2, roughness: .4 })]);
  g.add(m); return g;
}
export function makeTerminal() {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(.078, .17, .03, 4, .01), new THREE.MeshPhysicalMaterial({ color: '#2a2c30', roughness: .4, clearcoat: .4 })); g.add(body);
  const mk = (ok) => canvasTex(256, 300, (x, w, h) => { x.fillStyle = ok ? '#0f7a4a' : '#101820'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; if (ok) { x.font = '700 110px sans-serif'; x.fillText('✓', w / 2, 150); x.font = '600 30px sans-serif'; x.fillText('Paiement', w / 2, 215); x.fillText('accepté', w / 2, 252); } else { x.font = '600 54px sans-serif'; x.fillText('6,50 €', w / 2, 120); x.font = '400 26px sans-serif'; x.fillText('Approchez', w / 2, 200); x.fillText('votre carte', w / 2, 235); } });
  const T0 = mk(false), T1 = mk(true);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.062, .072), new THREE.MeshBasicMaterial({ map: T0, toneMapped: false })); scr.position.set(0, .04, .0152); g.add(scr);
  for (let i = 0; i < 12; i++) { const k = mesh(new RoundedBoxGeometry(.016, .01, .004, 2, .002), new THREE.MeshStandardMaterial({ color: '#4a4d52', roughness: .5 })); k.position.set(-.02 + (i % 3) * .02, -.012 - Math.floor(i / 3) * .016, .016); g.add(k); }
  g.ok = (b) => { scr.material.map = b ? T1 : T0; };
  return g;
}
export function makeGobelet() {
  const g = new THREE.Group();
  const cup = mesh(new THREE.CylinderGeometry(.04, .03, .11, 32), new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: .8 })); cup.position.y = .055; g.add(cup);
  const sleeve = mesh(new THREE.CylinderGeometry(.0385, .034, .045, 32), new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: .9 })); sleeve.position.y = .05; g.add(sleeve);
  const lid = mesh(new THREE.CylinderGeometry(.042, .042, .012, 32), new THREE.MeshStandardMaterial({ color: '#f6f2ea', roughness: .5 })); lid.position.y = .115; g.add(lid);
  return g;
}
export function makeCornet() {
  const g = new THREE.Group();
  const cone = mesh(new THREE.ConeGeometry(.05, .15, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#d9c7a0', roughness: .9, side: THREE.DoubleSide })); cone.rotation.x = Math.PI; cone.position.y = .075; g.add(cone);
  const r = srnd(4); const mm = new THREE.MeshPhysicalMaterial({ color: '#5a2e16', roughness: .4, clearcoat: .4 });
  for (let i = 0; i < 9; i++) { const n = sphere(.016, mm, 14, 10); n.scale.set(1, .85, 1); n.position.set((r() - .5) * .06, .14 + r() * .03, (r() - .5) * .06); g.add(n); }
  return g;
}

/* ---------------------------------------------------------------- petit portefeuille trois volets à fermoir tourniquet (4 coloris) */
export const PETIT = { orange: '#a6603a', noir: '#1e1d1f', gris: '#8b8682', blanc: '#e9e4dc' };
function grainMat(c, rough = .55) {
  const k = 'grain|' + c;
  if (!_cache[k]) _cache[k] = new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, clearcoat: .25, clearcoatRoughness: .5, bumpMap: (() => { const t = grainTex(41, 60000, 512, 2.2); t.repeat.set(3, 3); return t; })(), bumpScale: 1.2, sheen: .4, sheenColor: '#ffffff', sheenRoughness: .6 });
  return _cache[k];
}
export function makePetitPortefeuille(coloris = 'orange') {
  const c = PETIT[coloris];
  const Wd = .12, Hd = .092, T = .0055;
  const cuir = grainMat(c), inter = grainMat(new THREE.Color(c).multiplyScalar(.82).getStyle(), .7);
  const tranche = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(.6), roughness: .6 });
  const argent = new THREE.MeshStandardMaterial({ color: '#e8eaee', metalness: .55, roughness: .22 });
  const g = new THREE.Group(); g.name = 'petit-' + coloris;
  // panneau central (dos), volet gauche (charnière sur le bord gauche), rabat du haut (charnière en haut)
  const P0 = mesh(new RoundedBoxGeometry(Wd, Hd, T, 3, .0025), [cuir, cuir, tranche, tranche, inter, cuir]); g.add(P0);
  const hingeL = new THREE.Group(); hingeL.position.set(-Wd / 2, 0, T / 2); g.add(hingeL);
  const P1 = mesh(new RoundedBoxGeometry(Wd, Hd, T, 3, .0025), [cuir, cuir, tranche, tranche, inter, cuir]); P1.position.set(-Wd / 2, 0, -T / 2); hingeL.add(P1);
  // fentes à cartes sur le volet gauche (côté intérieur = +z du panneau) + cartes qui dépassent
  const slots = new THREE.Group(); slots.position.set(-Wd / 2, 0, 0); hingeL.add(slots);
  const cardCols = ['#2b4f84', '#c9a04a', '#7a2b3a', '#2f6a55'];
  for (let i = 0; i < 4; i++) {
    const y = .03 - i * .014;
    const card = mesh(new THREE.BoxGeometry(.085, .036, .0008), new THREE.MeshPhysicalMaterial({ color: cardCols[i], roughness: .3, clearcoat: .6 })); card.position.set(0, y - .006, .0015 + i * .0004); slots.add(card);
    const sl = mesh(new RoundedBoxGeometry(.1, .026, .0016, 2, .0006), inter); sl.position.set(0, y - .022, .0028 + i * .0004); slots.add(sl);
  }
  // rabat du haut (au dos du panneau central quand ouvert : il se rabat sur l'avant)
  const hingeT = new THREE.Group(); hingeT.position.set(0, Hd / 2, 2 * T + .001); g.add(hingeT);
  const flapH = Hd * .72;
  const P2 = mesh(new RoundedBoxGeometry(Wd, flapH, T * .9, 3, .0025), [cuir, cuir, tranche, tranche, cuir, inter]); P2.position.set(0, flapH / 2, 0); hingeT.add(P2);
  // bande horizontale + fermoir tourniquet sur la face extérieure du rabat
  const band = mesh(new RoundedBoxGeometry(Wd + .002, .022, .003, 2, .001), cuir); band.position.set(0, flapH - .02, -T * .45 - .0012); hingeT.add(band);
  const lock = new THREE.Group(); lock.position.set(0, flapH - .02, -T * .45 - .0035); lock.rotation.y = Math.PI; hingeT.add(lock);
  const plate = mesh(new RoundedBoxGeometry(.024, .014, .002, 2, .0025), argent); lock.add(plate);
  const knob = new THREE.Group(); knob.position.z = -.0018; lock.add(knob);
  const kb = mesh(new RoundedBoxGeometry(.006, .012, .004, 2, .0018), argent); knob.add(kb);
  const kd = mesh(new THREE.CylinderGeometry(.004, .004, .003, 20), argent); kd.rotation.x = Math.PI / 2; knob.add(kd);
  const S = { g, hingeL, hingeT, knob, W: Wd, H: Hd };
  // ouverture : 0 fermé (volet gauche replié, rabat rabattu), 1 grand ouvert
  S.ouvrir = (k) => {
    const a = clamp(k * 2), b = clamp(k * 2 - 1);
    hingeT.rotation.x = mix(Math.PI, 0, E_out(a));
    hingeL.rotation.y = mix(Math.PI - .03, 0, E_out(b));
  };
  S.tourner = (k) => { knob.rotation.z = k * Math.PI / 2; };
  S.ouvrir(0); S.tourner(0);
  return S;
}
const E_out = k => 1 - Math.pow(1 - k, 3);
// pochette de soirée générique (satin), qui « ne ferme pas »
export function makePochette(col = '#1c1a22') {
  const g = new THREE.Group();
  const sat = new THREE.MeshPhysicalMaterial({ color: col, roughness: .35, sheen: 1, sheenColor: '#8a8aa8', sheenRoughness: .3 });
  const body = mesh(new RoundedBoxGeometry(.2, .11, .03, 4, .012), sat); body.position.y = .055; g.add(body);
  const hinge = new THREE.Group(); hinge.position.set(0, .11, -.012); g.add(hinge);
  const flap = mesh(new RoundedBoxGeometry(.2, .075, .006, 3, .003), sat); flap.position.set(0, -.037, .03); hinge.add(flap);
  const fermoir = mesh(new THREE.TorusGeometry(.008, .0022, 10, 24), OR()); fermoir.position.set(0, -.065, .035); hinge.add(fermoir);
  g.hinge = hinge; g.ouvrir = (k) => { hinge.rotation.x = -k * 1.4; }; g.ouvrir(0);
  return g;
}
// gros portefeuille générique, bombé, cartes et tickets qui dépassent
export function makeGrosPortefeuille() {
  const g = new THREE.Group();
  const geo = new RoundedBoxGeometry(.2, .1, .045, 5, .018); const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); pa.setZ(i, z * (1 + .5 * Math.cos(x * 15) * Math.cos(y * 25))); }
  geo.computeVertexNormals();
  const m = mesh(geo, new THREE.MeshStandardMaterial({ color: '#5a3a28', roughness: .75, bumpMap: grainTex(17, 20000, 256, 1.5), bumpScale: 1 })); m.position.y = .05; g.add(m);
  const r = srnd(5); const cols = ['#e8e2d6', '#3a6aa8', '#d8c068', '#f2efe9', '#b84a3a', '#2a8a5a'];
  for (let i = 0; i < 8; i++) { const c = mesh(new THREE.BoxGeometry(.07 + r() * .03, .045 + r() * .03, .001), new THREE.MeshStandardMaterial({ color: cols[i % 6], roughness: .6 })); c.position.set((r() - .5) * .16, .095 + r() * .03, (r() - .5) * .03); c.rotation.set(0, 0, (r() - .5) * .8); g.add(c); }
  return g;
}

/* ---------------------------------------------------------------- sac à main effet croco verni + portefeuille zippé assorti (3 coloris) */
export const LOT = { noir: '#1a1716', marron: '#4a2422', rouge: '#86121c' };
// Grain croco verni tiré de la vraie photo produit (img/photos/lot-croco/03.png, face avant du sac rouge) :
// on en garde la luminance (écailles + reflets), en miroir pour un raccord invisible, puis teinté par coloris.
let _photoCroco = null; const _photos = {};
// texture de grain tirée d'une vraie photo produit : zone (cx, cy, cw, ch), en miroir, luminance normalisée
async function grainPhoto(src, cx, cy, cw, ch, contraste = 260, fondu = 0) {
  const img = new Image(); img.src = src; await img.decode();
  let c, x, W, H;
  if (fondu) {
    // raccord sans miroir : les bords se fondent dans le côté opposé (pas de motif symétrique)
    const s0 = document.createElement('canvas'); s0.width = cw; s0.height = ch; const x0 = s0.getContext('2d'); x0.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch);
    const S = x0.getImageData(0, 0, cw, ch).data, m = fondu; W = cw - m; H = ch - m;
    c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d');
    const o = x.createImageData(W, H), O = o.data, px = (X, Y, k) => S[(Y * cw + X) * 4 + k];
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) for (let k = 0; k < 3; k++) {
      const a = X < m ? X / m : 1, b = Y < m ? Y / m : 1;
      const v00 = px(X, Y, k), v10 = a < 1 ? px(X + W, Y, k) : 0, v01 = b < 1 ? px(X, Y + H, k) : 0, v11 = a < 1 && b < 1 ? px(X + W, Y + H, k) : 0;
      O[(Y * W + X) * 4 + k] = (v00 * a + v10 * (1 - a)) * b + (b < 1 ? (v01 * a + v11 * (1 - a)) * (1 - b) : 0);
      O[(Y * W + X) * 4 + 3] = 255;
    }
    x.putImageData(o, 0, 0);
  } else {
    W = cw * 2; H = ch * 2;
    c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d');
    for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.save(); x.translate(fx < 0 ? W : 0, fy < 0 ? H : 0); x.scale(fx, fy); x.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch); x.restore(); }
  }
  const d = x.getImageData(0, 0, W, H), p = d.data; let sum = 0;
  for (let i = 0; i < p.length; i += 4) { const l = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; p[i] = l; sum += l; }
  const mean = sum / (p.length / 4);
  for (let i = 0; i < p.length; i += 4) { const v = Math.max(0, Math.min(255, 150 + (p[i] / mean - 1) * contraste)); p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return c;
}
// sac boîte : panneau avant du vrai sac beige (photo 04, zone sans étiquette)
export async function prepSacBoitePhoto() { _photos.boite ??= await grainPhoto('img/photos/sac-boite/03.png', 300, 545, 400, 95, 420, 30); }
const texPhoto = (cv, rep) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return t; };
const crocoPhoto = (cle, c, rep, { rough = .35, clear = .6, bump = .35, env = 1.2, k = 1.25 } = {}) => {
  const id = 'ph|' + cle + '|' + c + '|' + rep.join();
  if (!_cache[id]) _cache[id] = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c).multiplyScalar(k), map: texPhoto(_photos[cle], rep), bumpMap: texPhoto(_photos[cle], rep), bumpScale: bump, roughness: rough, clearcoat: clear, clearcoatRoughness: .25, envMapIntensity: env });
  return _cache[id];
};
export async function prepCrocoPhoto() {
  if (_photoCroco) return;
  const img = new Image(); img.src = 'img/photos/lot-croco/03.png'; await img.decode();
  const cx = 300, cy = 500, cw = 240, ch = 170, W = cw * 2, H = ch * 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.save(); x.translate(fx < 0 ? W : 0, fy < 0 ? H : 0); x.scale(fx, fy); x.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch); x.restore(); }
  const d = x.getImageData(0, 0, W, H), p = d.data; let sum = 0;
  for (let i = 0; i < p.length; i += 4) { const l = p[i] * .7 + p[i + 1] * .15 + p[i + 2] * .15; p[i] = l; sum += l; }
  const mean = sum / (p.length / 4);
  for (let i = 0; i < p.length; i += 4) { const v = Math.max(0, Math.min(255, 150 + (p[i] / mean - 1) * 260)); p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  _photoCroco = c;
}
function photoTex(rep) {
  const t = new THREE.CanvasTexture(_photoCroco); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return t;
}
const vernisPhoto = (c, rep) => {
  const k = 'photo|' + c + '|' + rep.join();
  if (!_cache[k]) _cache[k] = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c).multiplyScalar(1.25), map: photoTex(rep), bumpMap: photoTex(rep), bumpScale: .25, roughness: .12, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.6 });
  return _cache[k];
};
const vernis = (c, rep, seed = 51, prep = rep) => _photoCroco ? vernisPhoto(c, prep) : croco(c, { seed, rows: 12, gloss: .9, rough: .1, clear: 1, rep, bump: .45, groove: 'rgba(0,0,0,.32)', doux: .6, env: 1.8, reg: 1 });
export function makeSacCroco(coloris = 'rouge') {
  const c = LOT[coloris];
  const g = new THREE.Group(); g.name = 'sac-croco-' + coloris;
  const Wb = .3, Wt = .25, Hd = .22, Dd = .12, T = .004;
  const m = vernis(c, [1.4, 1], 51, [1, 1]), mS = vernis(c, [.4, .75], 52, [.4, .95]);
  const doublure = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).lerp(new THREE.Color('#3a2a22'), .4), roughness: .95, side: THREE.DoubleSide });
  const tr = s => { const sh = new THREE.Shape(); sh.moveTo(-Wb / 2 + .012, 0); sh.lineTo(Wb / 2 - .012, 0); sh.quadraticCurveTo(Wb / 2, 0, Wb / 2 - .001, .012); sh.lineTo(Wt / 2, Hd); sh.lineTo(-Wt / 2, Hd); sh.lineTo(-Wb / 2 + .001, .012); sh.quadraticCurveTo(-Wb / 2, 0, -Wb / 2 + .012, 0); return sh; };
  const panel = (z) => { const geo = new THREE.ExtrudeGeometry(tr(), { depth: T, bevelEnabled: true, bevelThickness: .0015, bevelSize: .0015, bevelSegments: 2, curveSegments: 6 }); geo.translate(0, 0, -T / 2); const me = mesh(geo, [m, m]); me.position.z = z; return me; };
  // UV des faces extrudées = (x, y) en mètres : on remet à l'échelle
  if (_photoCroco) { m.map.repeat.set(3.1, 4.4); m.bumpMap.repeat.set(3.1, 4.4); } else { m.map.repeat.set(3.2, 3.2); m.bumpMap.repeat.set(3.2, 3.2); }
  g.add(panel(Dd / 2), panel(-Dd / 2));
  // côtés (soufflets) inclinés + fond
  const sideL = Math.hypot((Wb - Wt) / 2, Hd), ang = Math.atan2((Wb - Wt) / 2, Hd);
  [-1, 1].forEach(s => { const sd = mesh(new RoundedBoxGeometry(T * 1.5, sideL, Dd, 2, .0015), mS); sd.position.set(s * (Wb + Wt) / 4, Hd / 2, 0); sd.rotation.z = s * ang; g.add(sd); });
  const bot = mesh(new RoundedBoxGeometry(Wb - .004, T * 1.5, Dd, 2, .0015), mS); bot.position.y = T * .75; g.add(bot);
  // intérieur : doublure + 2 séparations (3 compartiments) + poche zippée centrale
  const lin = new THREE.Mesh(new THREE.BoxGeometry(Wt - .01, Hd - .01, Dd - .01), doublure); lin.material.side = THREE.BackSide; lin.position.y = Hd / 2; g.add(lin);
  const linM = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).lerp(new THREE.Color('#3a2a22'), .4), roughness: .95 });
  [-.022, .022].forEach(z => { const dv = mesh(new THREE.BoxGeometry(Wt - .016, Hd - .03, .003), linM); dv.position.set(0, Hd / 2 - .012, z); g.add(dv); });
  const zipc = mesh(new THREE.BoxGeometry(Wt - .03, .002, .004), new THREE.MeshStandardMaterial({ color: '#c8c8cc', metalness: .8, roughness: .3 })); zipc.position.set(0, Hd - .028, 0); g.add(zipc);
  // anses roulées
  const anse = (z) => { const cu = new THREE.CatmullRomCurve3([V(-.065, Hd - .02, z), V(-.07, Hd + .06, z), V(-.04, Hd + .11, z), V(0, Hd + .122, z), V(.04, Hd + .11, z), V(.07, Hd + .06, z), V(.065, Hd - .02, z)]); return mesh(new THREE.TubeGeometry(cu, 60, .0065, 14), vernis(c, [3, .3], 53, [1, .2])); };
  g.add(anse(Dd / 2 + .004), anse(-Dd / 2 - .004));
  const argent = new THREE.MeshStandardMaterial({ color: '#e4e6ea', metalness: .6, roughness: .2 });
  [-1, 1].forEach(s => [Dd / 2 + .004, -Dd / 2 - .004].forEach(z => { const tab = mesh(new RoundedBoxGeometry(.018, .03, .004, 2, .002), m); tab.position.set(s * .065, Hd - .025, z); g.add(tab); const rv = mesh(new THREE.CylinderGeometry(.003, .003, .006, 12), argent); rv.rotation.x = Math.PI / 2; rv.position.set(s * .065, Hd - .03, z + Math.sign(z) * .002); g.add(rv); }));
  // sangle horizontale + fermoir tourniquet à l'avant
  const belt = mesh(new RoundedBoxGeometry(Wt * .96, .022, .004, 2, .0015), vernis(c, [3, .3], 54, [.8, .1])); belt.position.set(0, Hd - .055, Dd / 2 + .005); g.add(belt);
  const cl = new THREE.Group(); cl.position.set(0, Hd - .055, Dd / 2 + .009); g.add(cl);
  cl.add(mesh(new RoundedBoxGeometry(.034, .022, .003, 2, .003), argent));
  const tb = mesh(new RoundedBoxGeometry(.008, .016, .005, 2, .002), argent); tb.position.z = .003; tb.rotation.z = Math.PI / 2; cl.add(tb);
  // pieds métal
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const f = mesh(new THREE.SphereGeometry(.005, 12, 8), argent); f.scale.y = .6; f.position.set(a * (Wb / 2 - .025), -.002, b * (Dd / 2 - .02)); g.add(f); });
  return { g, W: Wb, H: Hd, D: Dd, prise: V(0, Hd + .122, 0) };
}
export function makePortefeuilleZip(coloris = 'rouge') {
  const c = LOT[coloris];
  const g = new THREE.Group();
  const m = vernis(c, [1.1, .75], 55, [1.2, .9]);
  const body = mesh(new RoundedBoxGeometry(.19, .1, .024, 6, .011), m); g.add(body);
  const zipM = new THREE.MeshStandardMaterial({ color: '#c9cbd0', metalness: .85, roughness: .25 });
  const zp = new THREE.CatmullRomCurve3([V(-.085, -.05, 0), V(-.095, -.03, 0), V(-.095, .04, 0), V(-.08, .05, 0), V(.08, .05, 0), V(.095, .04, 0), V(.095, -.03, 0), V(.085, -.05, 0)]);
  const zip = new THREE.Mesh(new THREE.TubeGeometry(zp, 80, .0022, 6), zipM); zip.scale.set(1.02, 1.02, 1); g.add(zip);
  const pull = new THREE.Group(); pull.position.set(.098, -.043, 0); g.add(pull);
  const pt = mesh(new RoundedBoxGeometry(.008, .026, .003, 2, .0015), zipM); pt.position.y = -.012; pt.rotation.z = .5; pull.add(pt);
  return { g };
}

/* ---------------------------------------------------------------- sac shopping ODELE (papier épais, poignées cordelette) */
export function makeSacShopping(fond = '#efe6d6', encre = '#2a1c12') {
  const g = new THREE.Group();
  const pap = new THREE.MeshStandardMaterial({ color: fond, roughness: .85 });
  const face = new THREE.MeshStandardMaterial({ roughness: .85, map: canvasTex(880, 1000, (x, w, h) => {
    x.fillStyle = fond; x.fillRect(0, 0, w, h); x.fillStyle = encre; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = "500 190px 'Bodoni Moda', Didot, Georgia, serif"; if ('letterSpacing' in x) x.letterSpacing = '22px'; x.fillText('ODELE', w / 2 + 11, h * .46);
    x.font = "600 34px Inter, Helvetica, sans-serif"; if ('letterSpacing' in x) x.letterSpacing = '16px'; x.fillText('MAROQUINERIE', w / 2 + 8, h * .6);
  }) });
  const W2 = .3, H2 = .34, D2 = .12;
  const b = mesh(new THREE.BoxGeometry(W2, H2, D2), [pap, pap, pap, pap, face, face]); b.position.y = H2 / 2; g.add(b);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W2 - .004, D2 - .004), new THREE.MeshStandardMaterial({ color: new THREE.Color(fond).multiplyScalar(.55), roughness: 1 })); top.rotation.x = -Math.PI / 2; top.position.y = H2 - .002; g.add(top);
  const corde = new THREE.MeshStandardMaterial({ color: encre, roughness: .7 });
  [D2 / 2 - .01, -D2 / 2 + .01].forEach(z => { const c = new THREE.CatmullRomCurve3([V(-.06, H2 - .01, z), V(-.055, H2 + .08, z), V(0, H2 + .11, z), V(.055, H2 + .08, z), V(.06, H2 - .01, z)]); g.add(mesh(new THREE.TubeGeometry(c, 30, .004, 8), corde)); });
  return g;
}
