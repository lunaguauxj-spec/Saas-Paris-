// Plans 3D des pubs ODELE (three.js, rendu image par image, déterministe).
// Un avatar de dessin animé (fictif) dans un bar, le porte-cartes modélisé d'après les vraies photos
// (forme, coutures, coloris noir / camel / jaune), un téléphone générique sans marque.
// Utilisé par ads.html : plan voix off {"type":"3d","plan":"<nom>"} ; voir PLANS en bas du fichier.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const W = 1080, H = 1920, TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const P = (t, a, b) => clamp((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const E = {
  out: k => 1 - Math.pow(1 - k, 3), in: k => k * k * k,
  inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  back: k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
  expo: k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k),
  elastic: k => k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - .75) * TAU / 3) + 1,
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let _s = 7; const rnd = () => (_s = (_s * 16807) % 2147483647) / 2147483647;
const srnd = s => { let x = s; return () => (x = (x * 16807) % 2147483647) / 2147483647; };

/* ------------------------------------------------------------------ textures */
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData.canvas = c; return t;
}
function grainTex(seed = 3, n = 9000, size = 512, rmax = 2.2) {
  const r = srnd(seed);
  const t = canvasTex(size, size, (x, w, h) => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const v = 100 + r() * 60; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.arc(r() * w, r() * h, .6 + r() * rmax, 0, TAU); x.fill(); }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function roundRect(c, x, y, w, h, r) {
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
}
const shapeOf = (fn, ...a) => { const s = new THREE.Shape(); fn(s, ...a); return s; };

/* ------------------------------------------------------------------ le porte-cartes (fidèle aux photos) */
// Dimensions réelles approx. : 64 x 98 mm ; panneau arrière + poche avant à « épaules », coutures ton sur ton.
const HW = .064, HH = .098, HR = .012, BEV = .0011;
const COLORIS = {
  noir: { c: '#1f1e1d', stitch: '#4a4642', edge: '#141312', rough: .62 },
  camel: { c: '#7f4a27', stitch: '#553013', edge: '#4f2c12', rough: .5 },
  jaune: { c: '#d99c1f', stitch: '#9c6a0c', edge: '#a46d0a', rough: .48 },
};
function backPath(c, i = 0) { roundRect(c, -HW / 2 + i, -HH / 2 + i, HW - 2 * i, HH - 2 * i, Math.max(.002, HR - i)); }
function pocketPath(c, i = 0) {
  const w = HW - .0016 - 2 * i, h = HH - .0016 - 2 * i, r = Math.max(.002, HR - .001 - i);
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2 + .0004, yE = h / 2 - .0045, yT = h / 2 - .0135;
  c.moveTo(x0 + r, y0); c.lineTo(x1 - r, y0); c.quadraticCurveTo(x1, y0, x1, y0 + r);
  c.lineTo(x1, yE - .007); c.quadraticCurveTo(x1, yE, x1 - .0065, yE);
  c.bezierCurveTo(x1 - .0115, yE, x1 - .0105, yT, x1 - .0175, yT);
  c.lineTo(x0 + .0175, yT); c.bezierCurveTo(x0 + .0105, yT, x0 + .0115, yE, x0 + .0065, yE);
  c.quadraticCurveTo(x0, yE, x0, yE - .007); c.lineTo(x0, y0 + r); c.quadraticCurveTo(x0, y0, x0 + r, y0);
}
function leatherFace(col, pathFn, inset) {
  const cw = 640, ch = Math.round(640 * HH / HW), r = srnd(11);
  return canvasTex(cw, ch, (x) => {
    x.fillStyle = col.c; x.fillRect(0, 0, cw, ch);
    // légères variations du similicuir
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${.003 + r() * .005})`; x.beginPath(); x.arc(r() * cw, r() * ch, 20 + r() * 60, 0, TAU); x.fill(); }
    x.setTransform(cw / HW, 0, 0, -ch / HH, cw / 2, ch / 2);
    // couture : creux sombre + fil
    x.beginPath(); pathFn(x, inset); x.lineWidth = .0009; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke();
    x.beginPath(); pathFn(x, inset); x.setLineDash([.0019, .0012]); x.lineWidth = .00062; x.lineCap = 'round'; x.strokeStyle = col.stitch; x.stroke();
  });
}
const GRAIN = { tex: null };
function makeHolder(name) {
  const col = COLORIS[name];
  if (!GRAIN.tex) { GRAIN.tex = grainTex(5, 26000, 512, 1.4); GRAIN.tex.repeat.set(1 / .03, 1 / .03); }
  const g = new THREE.Group(); g.name = 'holder-' + name;
  const side = new THREE.MeshPhysicalMaterial({ color: col.edge, roughness: .55, clearcoat: .3, clearcoatRoughness: .5 });
  const mk = (pathFn, inset, depth, z) => {
    const geo = new THREE.ExtrudeGeometry(shapeOf(pathFn, 0), { depth, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV * .95, bevelSegments: 4, curveSegments: 24 });
    const tex = leatherFace(col, pathFn, inset);
    tex.repeat.set(1 / HW, 1 / HH); tex.offset.set(.5, .5);
    const bump = GRAIN.tex;
    const face = new THREE.MeshPhysicalMaterial({ map: tex, roughness: col.rough, bumpMap: bump, bumpScale: name === 'noir' ? .9 : .45, clearcoat: .25, clearcoatRoughness: .45, sheen: .4, sheenRoughness: .6, sheenColor: new THREE.Color(col.c).multiplyScalar(1.4) });
    const m = new THREE.Mesh(geo, [face, side]); m.position.z = z; m.castShadow = true; m.receiveShadow = true; return m;
  };
  // panneau arrière (contre le téléphone, z = 0) puis la poche (vers +z)
  const back = mk((c, i) => backPath(c, i + BEV), .0028 - BEV, .0016, BEV);
  const pocket = mk((c, i) => pocketPath(c, i + BEV), .0026 - BEV, .0018, BEV * 2 + .0016 + .0007);
  g.add(back, pocket);
  // fond de la fente (ombre entre les deux panneaux, visible en haut)
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(HW * .78, .004), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .55 }));
  slot.position.set(0, HH / 2 - .0155, BEV * 2 + .0016 + .0004); g.add(slot);
  g.userData.thick = BEV * 4 + .0016 + .0018 + .0007;
  g.userData.top = V(0, HH / 2 - .015, BEV * 2 + .0016 + .0004);
  return g;
}

/* ------------------------------------------------------------------ objets */
function makeCard(seed = 1, colors = ['#1d3b6e', '#3f7fd0']) {
  const cw = 428, ch = 270;
  const tex = canvasTex(cw, ch, x => {
    const gr = x.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, colors[0]); gr.addColorStop(1, colors[1]);
    x.fillStyle = gr; x.fillRect(0, 0, cw, ch);
    x.globalAlpha = .12; x.fillStyle = '#fff'; x.beginPath(); x.arc(cw * .85, ch * .1, 160, 0, TAU); x.fill(); x.globalAlpha = 1;
    // puce + sans contact, aucune marque
    const cg = x.createLinearGradient(40, 100, 100, 150); cg.addColorStop(0, '#e9cf8a'); cg.addColorStop(1, '#b58f3e');
    x.fillStyle = cg; x.beginPath(); roundRect(x, 40, 96, 62, 48, 9); x.fill();
    x.strokeStyle = 'rgba(80,60,20,.6)'; x.lineWidth = 2; x.beginPath(); x.moveTo(40, 120); x.lineTo(102, 120); x.moveTo(71, 96); x.lineTo(71, 144); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 5; x.lineCap = 'round';
    for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(122, 120, 12 + i * 10, -.7, .7); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 26px monospace'; x.fillText('••••  ••••  ••••  4821', 40, 212);
  });
  const g = new THREE.Mesh(new RoundedBoxGeometry(.0856, .054, .0008, 1, .0003), [0, 1, 2, 3, 4, 5].map(i =>
    i === 4 ? new THREE.MeshPhysicalMaterial({ map: tex, roughness: .35, clearcoat: 1, clearcoatRoughness: .15 }) : new THREE.MeshStandardMaterial({ color: colors[0], roughness: .5 })));
  // RoundedBoxGeometry n'a qu'un groupe : on fixe une seule matière avec la texture
  g.material = new THREE.MeshPhysicalMaterial({ map: tex, roughness: .35, clearcoat: 1, clearcoatRoughness: .15 });
  g.castShadow = true; return g;
}

function makePhone() {
  const w = .0715, h = .1467, d = .0080, r = .0115, b = .0018;
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#5d6066', metalness: 1, roughness: .28 });
  const back = new THREE.MeshPhysicalMaterial({ color: '#2b2f36', roughness: .42, clearcoat: 1, clearcoatRoughness: .25 });
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf(roundRect, -w / 2 + b, -h / 2 + b, w - 2 * b, h - 2 * b, r - b),
    { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 24 }), [back, frame]);
  body.position.z = -d / 2 + b; body.castShadow = true; body.receiveShadow = true; g.add(body);
  // écran (face +z)
  const scr = canvasTex(360, 740, (x, cw, ch) => {
    const gr = x.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, '#2b3e6b'); gr.addColorStop(.55, '#7a4b78'); gr.addColorStop(1, '#e0896a');
    x.fillStyle = gr; x.fillRect(0, 0, cw, ch);
    x.fillStyle = 'rgba(255,255,255,.95)'; x.font = '300 120px sans-serif'; x.textAlign = 'center'; x.fillText('21:42', cw / 2, 230);
    x.font = '500 26px sans-serif'; x.fillText('vendredi 11 décembre', cw / 2, 120);
  });
  const screen = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(roundRect, -w / 2 + .0028, -h / 2 + .0028, w - .0056, h - .0056, r - .0028), 16),
    new THREE.MeshPhysicalMaterial({ color: '#000', emissive: '#fff', emissiveMap: scr, emissiveIntensity: .9, roughness: .08, clearcoat: 1 }));
  { const uv = screen.geometry.attributes.uv, p = screen.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); }
  screen.position.z = d / 2 + .0002; g.add(screen);
  // bloc photo (dos, -z), générique
  const bump = new THREE.Mesh(new RoundedBoxGeometry(.03, .03, .0024, 3, .0009), new THREE.MeshPhysicalMaterial({ color: '#3a3f47', roughness: .3, clearcoat: 1 }));
  bump.position.set(-w / 2 + .021, h / 2 - .021, -d / 2 - .0008); g.add(bump);
  const lensM = new THREE.MeshPhysicalMaterial({ color: '#05070a', roughness: .05, clearcoat: 1, metalness: .2 });
  const ringM = new THREE.MeshStandardMaterial({ color: '#9a9ea6', metalness: 1, roughness: .2 });
  [[-.0062, .0062], [.0062, -.0062]].forEach(([x, y]) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(.0052, .0052, .002, 32), lensM); l.rotation.x = Math.PI / 2; l.position.set(bump.position.x + x, bump.position.y + y, -d / 2 - .0026); g.add(l);
    const rg = new THREE.Mesh(new THREE.TorusGeometry(.0054, .0006, 8, 32), ringM); rg.position.copy(l.position); rg.position.z -= .001; g.add(rg);
  });
  const fl = new THREE.Mesh(new THREE.SphereGeometry(.0018, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#332a10' }));
  fl.position.set(bump.position.x + .0062, bump.position.y + .0062, -d / 2 - .0022); g.add(fl);
  g.userData = { w, h, d };
  return g;
}
// téléphone + porte-cartes fixé au dos
function makePhoneKit(col) {
  const g = new THREE.Group(), ph = makePhone(), ho = makeHolder(col);
  ho.rotation.y = Math.PI; ho.position.set(0, -.012, -ph.userData.d / 2);
  g.add(ph, ho); g.userData = { phone: ph, holder: ho }; return g;
}

function makeWallet() {
  // gros portefeuille générique usé (pas un produit ODELE), plein de cartes et de tickets
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: '#4a2c1a', roughness: .7, bumpMap: grainTex(9, 9000, 256, 2), bumpScale: 2, sheen: .3 });
  const halfA = new THREE.Group(), halfB = new THREE.Group();
  const geo = new RoundedBoxGeometry(.11, .09, .016, 3, .006);
  const a = new THREE.Mesh(geo, m); a.position.x = .055; halfA.add(a);
  const b = new THREE.Mesh(geo, m); b.position.x = -.055; halfB.add(b);
  a.castShadow = b.castShadow = true;
  g.add(halfA, halfB);
  // contenu qui dépasse
  const stuff = new THREE.Group(); g.add(stuff);
  const cols = [['#c23b3b', '#f08a5d'], ['#1f6f5c', '#77c9a5'], ['#33334d', '#8c8cbf'], ['#d9a400', '#f7d774'], ['#5b2a86', '#b07cd8']];
  cols.forEach((c, i) => { const k = makeCard(i, c); k.rotation.x = Math.PI / 2; k.position.set(.06 + (i - 2) * .004, .045 + i * .003, (i - 2) * .003); k.rotation.z = (i - 2) * .06; stuff.add(k); });
  const paper = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .9, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.06, .09, 1, 6), paper); const pa = p.geometry.attributes.position; for (let j = 0; j < pa.count; j++) pa.setZ(j, Math.sin(pa.getY(j) * 40 + i) * .004); p.position.set(-.04 + i * .02, .05 + i * .006, (i - 1.5) * .004); p.rotation.z = (i - 1.5) * .25; stuff.add(p); }
  g.userData = { halfA, halfB, stuff };
  return g;
}

function makeTerminal() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(.078, .165, .034, 4, .012), new THREE.MeshPhysicalMaterial({ color: '#202327', roughness: .45, clearcoat: .6 }));
  body.castShadow = true; g.add(body);
  const draw = ok => (x, cw, ch) => {
    if (!ok) {
      x.fillStyle = '#0d1116'; x.fillRect(0, 0, cw, ch);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 92px sans-serif'; x.fillText('8,50 €', cw / 2, 150);
      x.strokeStyle = '#fff'; x.lineWidth = 9; x.lineCap = 'round';
      for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(cw / 2 - 40, 290, 22 + i * 22, -.75, .75); x.stroke(); }
      x.font = '500 34px sans-serif'; x.fillStyle = '#9fb0c2'; x.fillText('Présentez votre carte', cw / 2, 410);
    } else {
      x.fillStyle = '#16a34a'; x.fillRect(0, 0, cw, ch);
      x.strokeStyle = '#fff'; x.lineWidth = 26; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(cw / 2 - 90, 230); x.lineTo(cw / 2 - 20, 300); x.lineTo(cw / 2 + 110, 150); x.stroke();
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 50px sans-serif'; x.fillText('Paiement accepté', cw / 2, 410);
    }
  };
  const tA = canvasTex(400, 460, draw(false)), tB = canvasTex(400, 460, draw(true));
  const scrM = new THREE.MeshBasicMaterial({ map: tA, toneMapped: false });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.064, .0736), scrM); scr.position.set(0, .036, .0172); g.add(scr);
  // touches
  const keyM = new THREE.MeshStandardMaterial({ color: '#2e3238', roughness: .5 });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    const k = new THREE.Mesh(new RoundedBoxGeometry(.016, .011, .004, 2, .0018), r === 3 && c === 2 ? new THREE.MeshStandardMaterial({ color: '#1f9d4c', roughness: .4 }) : keyM);
    k.position.set((c - 1) * .021, -.018 - r * .0155, .017); g.add(k);
  }
  // halo du paiement
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.05, .002, 8, 64), new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: 0, toneMapped: false }));
  ring.position.set(0, .036, .02); g.add(ring);
  g.userData = { scrM, tA, tB, ring };
  return g;
}

function makeGiftBox() {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: '#15171a', roughness: .55, clearcoat: .5, clearcoatRoughness: .4 });
  const rib = new THREE.MeshPhysicalMaterial({ color: '#b8862f', roughness: .35, metalness: .5, sheen: 1, sheenColor: '#ffd98a' });
  const base = new THREE.Mesh(new RoundedBoxGeometry(.14, .055, .17, 3, .004), m); base.position.y = .0275; base.castShadow = base.receiveShadow = true; g.add(base);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(.13, .16), new THREE.MeshStandardMaterial({ color: '#c9b89c', roughness: .9 })); inside.rotation.x = -Math.PI / 2; inside.position.y = .0555; g.add(inside);
  const lid = new THREE.Group(); lid.position.y = .055; g.add(lid);
  const lm = new THREE.Mesh(new RoundedBoxGeometry(.146, .026, .176, 3, .004), m); lm.position.y = .009; lm.castShadow = true; lid.add(lm);
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(.148, .027, .016), rib); r1.position.y = .009; lid.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(.016, .027, .178), rib); r2.position.y = .009; lid.add(r2);
  [-1, 1].forEach(s => { const loop = new THREE.Mesh(new THREE.TorusGeometry(.017, .0045, 10, 32), rib); loop.scale.set(1, .55, 1); loop.position.set(s * .016, .026, 0); loop.rotation.set(0, s * .4, s * .5); lid.add(loop); });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(.007, 16, 12), rib); knot.position.y = .025; lid.add(knot);
  const r3 = new THREE.Mesh(new THREE.BoxGeometry(.016, .055, .172), rib); r3.position.y = .0275; g.add(r3);
  g.userData = { lid };
  return g;
}

/* ------------------------------------------------------------------ personnage (avatar fictif, style dessin animé) */
const capsule = (r, len, m, rs = 16) => { const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, rs), m); x.castShadow = true; x.receiveShadow = true; return x; };
const sphere = (r, m, ws = 32, hs = 24) => { const x = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m); x.castShadow = true; x.receiveShadow = true; return x; };

function makeHand(skin, side) {
  // poignet à l'origine, doigts vers -y, paume vers +z, pouce du côté +x (main gauche, side=1) ou -x (droite, side=-1)
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new RoundedBoxGeometry(.074, .078, .03, 4, .013), skin); palm.position.y = -.043; palm.castShadow = true; g.add(palm);
  const fingers = [];
  [[-.027, .040], [-.009, .047], [.009, .045], [.027, .036]].forEach(([x, L], i) => {
    const k = new THREE.Group(); k.position.set(-x * side, -.078, 0); g.add(k);
    const s1 = capsule(.0088, L * .46, skin, 12); s1.position.y = -L * .27; k.add(s1);
    const j = new THREE.Group(); j.position.y = -L * .52; k.add(j);
    const s2 = capsule(.0083, L * .38, skin, 12); s2.position.y = -L * .21; j.add(s2);
    fingers.push({ k, j });
  });
  const tk = new THREE.Group(); tk.position.set(side * .033, -.022, .006); g.add(tk);
  const t1 = capsule(.0105, .024, skin, 12); t1.position.y = -.018; tk.add(t1);
  const tj = new THREE.Group(); tj.position.y = -.036; tk.add(tj);
  const t2 = capsule(.0095, .018, skin, 12); t2.position.y = -.014; tj.add(t2);
  const h = { g, fingers, thumb: { k: tk, j: tj }, side };
  poseHand(h, .2, .2);
  return h;
}
function poseHand(h, curl = .2, thumb = .2, spread = .1, curls) {
  h.fingers.forEach((f, i) => { const c = curls ? curls[i] : curl; f.k.rotation.set(-c * 1.25, 0, (i - 1.5) * spread * .14 * -h.side); f.j.rotation.x = -c * 1.45; });
  // pouce : écarté (0) -> replié devant la paume (1)
  h.thumb.k.rotation.set(-.35 - thumb * .5, 0, h.side * (.75 - thumb * .55));
  h.thumb.j.rotation.x = -thumb * .9;
}
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
// orientation de main : direction des doigts + normale de la paume (monde)
function handQuat(fingerDir, palmN) {
  const y = fingerDir.clone().normalize().negate();
  const z = palmN.clone().sub(y.clone().multiplyScalar(palmN.dot(y))).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

function makeArm(side, mats) {
  const sh = new THREE.Group(); sh.position.set(side * .205, 1.405, -.005);
  const up = capsule(.056, .2, mats.jacket); up.position.y = -.13; sh.add(up);
  const el = new THREE.Group(); el.position.y = -.275; sh.add(el);
  const fo = capsule(.049, .18, mats.jacket); fo.position.y = -.12; el.add(fo);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.052, .05, .03, 24), mats.jacketDark); cuff.position.y = -.225; cuff.castShadow = true; el.add(cuff);
  const wr = new THREE.Group(); wr.position.y = -.255; el.add(wr);
  const wristSkin = capsule(.03, .03, mats.skin, 12); wristSkin.position.y = -.005; wr.add(wristSkin);
  const hand = makeHand(mats.skin, side); hand.g.position.y = -.012; wr.add(hand.g);
  return { sh, el, wr, hand, la: .275, lb: .267, side };
}
// IK 2 os : place le poignet en `target` (monde) avec l'orientation `hq` ; `pole` = vers où plie le coude
function solveArm(arm, target, pole, hq) {
  const parent = arm.sh.parent; parent.updateMatrixWorld(true);
  const S = arm.sh.getWorldPosition(new THREE.Vector3());
  const a = arm.la, b = arm.lb + .012;
  const d = target.clone().sub(S); let dist = clamp(d.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3); const dir = d.normalize();
  const x = (a * a - b * b + dist * dist) / (2 * dist), hgt = Math.sqrt(Math.max(0, a * a - x * x));
  const pd = pole.clone().sub(S); pd.sub(dir.clone().multiplyScalar(pd.dot(dir))).normalize();
  const Ep = S.clone().add(dir.clone().multiplyScalar(x)).add(pd.clone().multiplyScalar(hgt));
  const T = S.clone().add(dir.clone().multiplyScalar(dist));
  const pq = parent.getWorldQuaternion(new THREE.Quaternion());
  const down = V(0, -1, 0);
  // os du bras : -y vers le coude, x (twist) aligné sur le pôle pour un coude propre
  const u = Ep.clone().sub(S).normalize(), f = T.clone().sub(Ep).normalize();
  const boneQ = (dirv, polev) => { const yv = dirv.clone().negate(); const zv = polev.clone().sub(yv.clone().multiplyScalar(polev.dot(yv))).normalize(); const xv = new THREE.Vector3().crossVectors(yv, zv); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xv, yv, zv)); };
  const qu = boneQ(u, pd.clone().negate()), qf = boneQ(f, pd.clone().negate());
  arm.sh.quaternion.copy(pq.clone().invert().multiply(qu));
  arm.sh.updateMatrixWorld(true);
  arm.el.quaternion.copy(qu.clone().invert().multiply(qf));
  arm.el.updateMatrixWorld(true);
  if (hq) arm.wr.quaternion.copy(qf.clone().invert().multiply(hq));
  arm.wr.updateMatrixWorld(true);
}

function makeGuy() {
  const skin = new THREE.MeshPhysicalMaterial({ color: '#e2a47c', roughness: .58, sheen: .7, sheenColor: '#ff9e7a', sheenRoughness: .5, clearcoat: .08 });
  const mats = {
    skin,
    hair: new THREE.MeshPhysicalMaterial({ color: '#2a1a12', roughness: .55, sheen: .6, sheenColor: '#7a5030' }),
    jacket: new THREE.MeshPhysicalMaterial({ color: '#2f4a3b', roughness: .85, sheen: .5, sheenColor: '#6f9a80', bumpMap: grainTex(21, 20000, 256, 1.2), bumpScale: .6 }),
    jacketDark: new THREE.MeshPhysicalMaterial({ color: '#263d31', roughness: .85 }),
    tee: new THREE.MeshPhysicalMaterial({ color: '#efe9df', roughness: .9, sheen: .4 }),
    jeans: new THREE.MeshPhysicalMaterial({ color: '#3b5a86', roughness: .92, sheen: .4, sheenColor: '#8fb0de', bumpMap: grainTex(33, 30000, 256, 1), bumpScale: .9 }),
    shoe: new THREE.MeshPhysicalMaterial({ color: '#f2efe9', roughness: .6 }),
    sole: new THREE.MeshPhysicalMaterial({ color: '#d8d0c2', roughness: .8 }),
    eyeW: new THREE.MeshPhysicalMaterial({ color: '#fbfaf7', roughness: .12, clearcoat: 1 }),
    iris: new THREE.MeshPhysicalMaterial({ color: '#4a2c17', roughness: .08, clearcoat: 1 }),
    pupil: new THREE.MeshPhysicalMaterial({ color: '#050302', roughness: .05, clearcoat: 1 }),
    mouth: new THREE.MeshPhysicalMaterial({ color: '#6b2a26', roughness: .5 }),
    lips: new THREE.MeshPhysicalMaterial({ color: '#c97b66', roughness: .5 }),
  };
  const root = new THREE.Group(); root.name = 'guy';
  const body = new THREE.Group(); root.add(body);
  // jambes + bassin
  const pelvis = new THREE.Mesh(new RoundedBoxGeometry(.34, .22, .22, 5, .085), mats.jeans); pelvis.position.y = .9; pelvis.castShadow = pelvis.receiveShadow = true; body.add(pelvis);
  [-1, 1].forEach(s => {
    const leg = capsule(.074, .7, mats.jeans); leg.position.set(s * .088, .47, 0); body.add(leg);
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(.11, .075, .27, 4, .035), mats.shoe); shoe.position.set(s * .09, .045, .05); shoe.castShadow = true; body.add(shoe);
    const sole = new THREE.Mesh(new RoundedBoxGeometry(.115, .025, .275, 3, .012), mats.sole); sole.position.set(s * .09, .012, .05); body.add(sole);
  });
  // poches arrière (la droite du perso = -x), avec coutures
  const pocketTex = canvasTex(256, 280, (x, cw, ch) => {
    x.fillStyle = '#3b5a86'; x.fillRect(0, 0, cw, ch);
    x.strokeStyle = '#d9a441'; x.lineWidth = 4; x.setLineDash([12, 7]);
    x.beginPath(); x.moveTo(14, 18); x.lineTo(14, ch - 70); x.lineTo(cw / 2, ch - 14); x.lineTo(cw - 14, ch - 70); x.lineTo(cw - 14, 18); x.stroke();
    x.beginPath(); x.moveTo(8, 34); x.lineTo(cw - 8, 34); x.stroke();
  });
  const pockets = [-1, 1].map(s => {
    const shp = new THREE.Shape(); shp.moveTo(-.062, .07); shp.lineTo(.062, .07); shp.lineTo(.062, -.035); shp.lineTo(0, -.07); shp.lineTo(-.062, -.035); shp.closePath();
    const geo = new THREE.ExtrudeGeometry(shp, { depth: .004, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 3 });
    const tex = pocketTex.clone(); tex.needsUpdate = true; tex.repeat.set(1 / .124, 1 / .14); tex.offset.set(.5, .5);
    const m = new THREE.Mesh(geo, [new THREE.MeshPhysicalMaterial({ map: tex, roughness: .92, bumpMap: mats.jeans.bumpMap, bumpScale: .9, sheen: .4, sheenColor: '#8fb0de' }), mats.jeans]);
    m.rotation.y = Math.PI; m.position.set(s * .085, .91, -.111); m.castShadow = true; body.add(m); return m;
  });
  // torse (veste) + t-shirt
  const torso = new THREE.Group(); torso.position.y = 1.0; body.add(torso);
  const jk = new THREE.Mesh(new THREE.CapsuleGeometry(.19, .26, 10, 32), mats.jacket); jk.scale.set(1.05, 1, .68); jk.position.y = .22; jk.castShadow = jk.receiveShadow = true; torso.add(jk);
  const crew = new THREE.Mesh(new THREE.TorusGeometry(.06, .017, 12, 40), mats.jacketDark); crew.rotation.x = Math.PI / 2 - .2; crew.scale.set(1.05, .85, 1); crew.position.set(0, .425, .01); crew.castShadow = true; torso.add(crew);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(.19, .022, 10, 48), mats.jacketDark); hem.rotation.x = Math.PI / 2; hem.scale.set(1.05, .68, 1); hem.position.set(0, -.02, 0); torso.add(hem);
  // tête
  const neckG = new THREE.Group(); neckG.position.y = 1.44; body.add(neckG);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.046, .052, .12, 20), skin); neck.position.y = .04; neckG.add(neck);
  const head = new THREE.Group(); head.position.y = .18; neckG.add(head);
  const hg = new THREE.SphereGeometry(.145, 64, 48); { const pa = hg.attributes.position; for (let i = 0; i < pa.count; i++) { let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const ny = y / .145;
    if (ny < 0) { const k = -ny; x *= 1 - .16 * k * k; if (z > 0) z += .018 * k * (z / .145); } x *= .97; y *= 1.06; pa.setXYZ(i, x, y, z); } hg.computeVertexNormals(); }
  const skull = new THREE.Mesh(hg, skin); skull.castShadow = skull.receiveShadow = true; head.add(skull);
  const nose = sphere(.026, skin, 20, 14); nose.scale.set(.95, 1.05, 1.15); nose.position.set(0, -.018, .148); head.add(nose);
  [-1, 1].forEach(s => { const ear = sphere(.036, skin, 20, 14); ear.scale.set(.45, 1, .75); ear.position.set(s * .142, -.005, -.005); head.add(ear); });
  // yeux
  const eyes = [-1, 1].map(s => {
    const eg = new THREE.Group(); eg.position.set(s * .052, .022, .106); head.add(eg);
    const w = sphere(.034, mats.eyeW, 32, 24); w.scale.set(1, 1.12, .8); eg.add(w);
    const look = new THREE.Group(); eg.add(look);
    const ir = sphere(.0175, mats.iris, 24, 16); ir.scale.set(1, 1.05, .5); ir.position.z = .025; look.add(ir);
    const pu = sphere(.0092, mats.pupil, 16, 12); pu.scale.set(1, 1, .5); pu.position.z = .0315; look.add(pu);
    // paupière supérieure (calotte de peau qui descend)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(.0365, 32, 16, 0, TAU, 0, Math.PI / 2), skin); lid.scale.set(1, 1.12, .84); eg.add(lid);
    const lidLow = new THREE.Mesh(new THREE.SphereGeometry(.0362, 32, 16, 0, TAU, Math.PI * .78, Math.PI * .22), skin); lidLow.scale.set(1, 1.12, .84); eg.add(lidLow);
    const brow = capsule(.0072, .045, mats.hair, 10); brow.rotation.z = Math.PI / 2; brow.position.set(s * .052, .078, .128); head.add(brow);
    return { eg, look, lid, brow, s };
  });
  // bouche : sourire / moue / « pff »
  const mouth = new THREE.Group(); mouth.position.set(0, -.074, .133); head.add(mouth);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(.03, .0065, 10, 32, Math.PI), mats.mouth); smile.rotation.z = Math.PI; mouth.add(smile);
  const frown = new THREE.Mesh(new THREE.TorusGeometry(.024, .006, 10, 32, Math.PI * .8), mats.mouth); frown.rotation.z = Math.PI * .1; frown.position.y = -.012; mouth.add(frown);
  const puff = sphere(.017, mats.mouth, 20, 14); puff.scale.set(1.1, .8, .5); mouth.add(puff);
  const grin = new THREE.Mesh(new THREE.SphereGeometry(.034, 32, 16, 0, TAU, Math.PI / 2, Math.PI / 2), mats.mouth); grin.scale.set(1.15, .6, .45); mouth.add(grin);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(.05, .009, .006), mats.eyeW); teeth.position.set(0, -.004, .011); grin.add(teeth);
  // cheveux : calotte + mèches
  const hair = new THREE.Group(); head.add(hair);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.153, 48, 24, 0, TAU, 0, Math.PI * .43), mats.hair); cap.scale.set(1, 1.05, 1.03); cap.rotation.x = -.42; cap.position.set(0, .012, -.006); cap.castShadow = true; hair.add(cap);
  const back = new THREE.Mesh(new THREE.SphereGeometry(.15, 40, 20, 0, TAU, 0, Math.PI * .62), mats.hair); back.rotation.x = -1.35; back.position.set(0, .0, -.012); back.scale.set(1.01, 1.04, 1); hair.add(back);
  const quiff = sphere(.055, mats.hair, 40, 24); quiff.scale.set(1.9, .7, 1.15); quiff.position.set(.008, .135, .07); quiff.rotation.set(-.55, 0, -.1); hair.add(quiff);
  const quiff2 = sphere(.045, mats.hair, 32, 20); quiff2.scale.set(1.7, .7, 1.1); quiff2.position.set(-.035, .14, .04); quiff2.rotation.set(-.4, .3, .15); hair.add(quiff2);
  // bras
  const armL = makeArm(1, mats), armR = makeArm(-1, mats); body.add(armL.sh, armR.sh);
  const g = { root, body, torso, neckG, head, eyes, mouth: { smile, frown, puff, grin }, armL, armR, pockets, mats };
  setFace(g, 'neutre');
  return g;
}
// expressions : lidUp (0 fermé .. 1 grand ouvert), sourcils (hauteur, angle), bouche
function setFace(g, f, k = 1, blink = 0) {
  const F = {
    neutre: { lid: .78, by: 0, ba: 0, m: 'smile', ms: .45 },
    marre: { lid: .45, by: -.008, ba: .32, m: 'frown', ms: 1 },
    pff: { lid: .3, by: -.004, ba: .2, m: 'puff', ms: 1 },
    agace: { lid: .55, by: -.01, ba: .42, m: 'frown', ms: 1.1 },
    surpris: { lid: 1, by: .014, ba: -.15, m: 'puff', ms: .8 },
    content: { lid: .7, by: .008, ba: -.1, m: 'grin', ms: 1 },
    sourire: { lid: .72, by: .004, ba: -.06, m: 'smile', ms: 1 },
  }[f];
  const lid = F.lid * (1 - blink);
  g.eyes.forEach(e => {
    // calotte : rotation.x = 0 -> couvre la moitié haute ; on la remonte pour ouvrir
    e.lid.rotation.x = -(.15 + lid * 1.25);
    e.brow.position.y = .078 + F.by + (1 - lid) * -.004;
    e.brow.rotation.set(0, 0, Math.PI / 2 + e.s * F.ba);
  });
  Object.entries(g.mouth).forEach(([n, m]) => { m.visible = n === F.m; });
  const m = g.mouth[F.m]; m.scale.setScalar(F.ms); if (F.m === 'puff') m.scale.set(1.1 * F.ms, .8 * F.ms, .5);
  if (F.m === 'grin') m.scale.set(1.15, .6, .45);
}
function lookAt(g, x, y) { g.eyes.forEach(e => { e.look.rotation.set(-y, x, 0); }); }

/* ------------------------------------------------------------------ décors */
function bokehTex() {
  return canvasTex(128, 128, (x) => {
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.55, 'rgba(255,255,255,.9)'); gr.addColorStop(.8, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  });
}
function woodTex(base, seed, w = 1024, h = 256, planks = 4) {
  const r = srnd(seed);
  const t = canvasTex(w, h, (x) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let p = 0; p < planks; p++) {
      const y0 = p * h / planks; x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,220,180'},${.04 + r() * .06})`; x.fillRect(0, y0, w, h / planks);
      for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(0,0,0,${.05 + r() * .1})`; x.lineWidth = .5 + r() * 2; x.beginPath(); const yy = y0 + r() * h / planks; x.moveTo(0, yy); for (let s = 0; s <= w; s += 32) x.lineTo(s, yy + Math.sin(s * .01 + r() * 2) * 3); x.stroke(); }
      x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, y0, w, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function makeBar(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#120c09');
  scene.fog = new THREE.Fog('#160e0a', 4, 14);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .32;
  _s = 99;
  // sol
  const floorT = woodTex('#3a2618', 4, 1024, 512, 8); floorT.repeat.set(3, 6);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshPhysicalMaterial({ map: floorT, roughness: .45, clearcoat: .4 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // comptoir (devant le perso, vers +z)
  const slat = woodTex('#2a1a10', 8, 512, 512, 12); slat.rotation = Math.PI / 2; slat.repeat.set(1, 4);
  const front = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.0, .06), new THREE.MeshPhysicalMaterial({ map: slat, roughness: .5, clearcoat: .6, clearcoatRoughness: .3 })); front.position.set(0, .5, .34); front.receiveShadow = true; scene.add(front);
  const topT = woodTex('#5a3520', 12, 1024, 256, 3); topT.repeat.set(2, 1);
  const top = new THREE.Mesh(new RoundedBoxGeometry(3.5, .05, .7, 3, .012), new THREE.MeshPhysicalMaterial({ map: topT, roughness: .3, clearcoat: 1, clearcoatRoughness: .08 })); top.position.set(0, 1.035, .66); top.receiveShadow = true; top.castShadow = true; scene.add(top);
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a25a', metalness: 1, roughness: .25 });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 3.4, 20), brass); rail.rotation.z = Math.PI / 2; rail.position.set(0, .2, .24); scene.add(rail);
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.0, .6), new THREE.MeshStandardMaterial({ color: '#1b120c', roughness: .8 })); body.position.set(0, .5, .66); scene.add(body);
  // mur du fond derrière le bar + étagères rétroéclairées + bouteilles
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshStandardMaterial({ color: '#1c2b2a', roughness: .9 })); wall.position.set(0, 2, 2.7); wall.rotation.y = Math.PI; scene.add(wall);
  const glow = new THREE.MeshBasicMaterial({ color: '#ffb35c', toneMapped: false });
  const shelfM = new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: .6 });
  const bcols = ['#8a4b12', '#3f6b3a', '#c9a86a', '#6d1f22', '#b8c9c4', '#d07a2a', '#2c4a6b'];
  for (let s = 0; s < 3; s++) {
    const y = 1.35 + s * .42;
    const sh = new THREE.Mesh(new THREE.BoxGeometry(3.6, .03, .3), shelfM); sh.position.set(0, y, 2.5); scene.add(sh);
    const led = new THREE.Mesh(new THREE.BoxGeometry(3.6, .012, .02), glow); led.position.set(0, y - .02, 2.38); scene.add(led);
    for (let i = 0; i < 26; i++) {
      const hgt = .22 + rnd() * .16, rr = .03 + rnd() * .025, c = bcols[Math.floor(rnd() * bcols.length)];
      const pts = [V(0, 0, 0), V(rr, 0, 0), V(rr, hgt * .62, 0), V(rr * .45, hgt * .78, 0), V(rr * .3, hgt * .86, 0), V(rr * .3, hgt, 0), V(0, hgt, 0)].map(p => new THREE.Vector2(p.x, p.y));
      const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), new THREE.MeshPhysicalMaterial({ color: c, roughness: .08, transparent: true, opacity: .8, emissive: c, emissiveIntensity: .55, clearcoat: 1 }));
      b.position.set(-1.7 + i * .135 + rnd() * .04, y + .015, 2.5 + (rnd() - .5) * .1); scene.add(b);
    }
  }
  // lampes suspendues au-dessus du comptoir
  const bulbM = new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false });
  [-1.1, 0, 1.1].forEach(x => {
    const shade = new THREE.Mesh(new THREE.ConeGeometry(.16, .14, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#c9a25a', metalness: 1, roughness: .3, side: THREE.DoubleSide })); shade.position.set(x, 2.05, .66); scene.add(shade);
    const bulb = sphere(.045, bulbM); bulb.position.set(x, 1.98, .66); bulb.castShadow = false; scene.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, 1.2, 6), new THREE.MeshBasicMaterial({ color: '#111' })); cord.position.set(x, 2.7, .66); scene.add(cord);
    const pl = new THREE.PointLight('#ffb870', 1.1, 4, 2); pl.position.set(x, 1.9, .66); scene.add(pl);
  });
  // tabourets
  [-.62, .62].forEach(x => {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(.19, .17, .07, 32), new THREE.MeshPhysicalMaterial({ color: '#5a2a1a', roughness: .5, clearcoat: .5 })); seat.position.set(x, .76, .05); seat.castShadow = true; scene.add(seat);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, .72, 12), brass); leg.position.set(x, .38, .05); scene.add(leg);
    const ft = new THREE.Mesh(new THREE.CylinderGeometry(.2, .22, .03, 32), brass); ft.position.set(x, .015, .05); scene.add(ft);
  });
  // salle derrière le perso : mur, néon, silhouettes floues, guirlandes
  const wallB = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), new THREE.MeshStandardMaterial({ color: '#2a1a14', roughness: .9 })); wallB.position.set(0, 2.5, -5); scene.add(wallB);
  const neonM = new THREE.MeshBasicMaterial({ color: '#ff5a8a', toneMapped: false });
  const neonPath = new THREE.CatmullRomCurve3([V(-1.6, 2.2, -4.9), V(-1.2, 2.5, -4.9), V(-.8, 2.2, -4.9), V(-.4, 2.5, -4.9), V(0, 2.2, -4.9)]);
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(neonPath, 80, .025, 8), neonM));
  const neon2 = new THREE.Mesh(new THREE.TorusGeometry(.35, .022, 8, 64), new THREE.MeshBasicMaterial({ color: '#55d6ff', toneMapped: false })); neon2.position.set(1.4, 2.3, -4.9); scene.add(neon2);
  const pplM = ['#6b3d5a', '#2e4a6b', '#8a5a2a', '#3a3a3a', '#7a2a2a'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 }));
  const people = [];
  [[-2.2, -2.6], [-1.1, -3.4], [1.3, -2.9], [2.4, -3.8], [.2, -4.1]].forEach(([x, z], i) => {
    const p = new THREE.Group(); p.position.set(x, 0, z);
    const b = capsule(.2, .6, pplM[i]); b.position.y = 1.05; p.add(b);
    const h = sphere(.13, skin2(i)); h.position.y = 1.62; p.add(h);
    scene.add(p); people.push(p);
  });
  const tables = new THREE.MeshStandardMaterial({ color: '#2b1b12', roughness: .5 });
  [[-1.6, -2.0], [1.8, -2.3]].forEach(([x, z]) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .04, 32), tables); t.position.set(x, .75, z); scene.add(t);
    const c = sphere(.04, new THREE.MeshBasicMaterial({ color: '#ffcf80', toneMapped: false })); c.position.set(x, .8, z); scene.add(c);
    const cl = new THREE.PointLight('#ffb060', .5, 2, 2); cl.position.set(x, .9, z); scene.add(cl); });
  // bokeh : petites lumières lointaines
  const bt = bokehTex(), bok = [];
  const bcol = ['#ffb35c', '#ffcf8a', '#ff8a5c', '#ffd9a8', '#ff6a8a', '#7fd6ff'];
  for (let i = 0; i < 70; i++) {
    const c = bcol[i % 9 === 0 ? 4 + (i % 2) : Math.floor(rnd() * 4)];
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, color: c, transparent: true, opacity: .55 + rnd() * .4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const back = rnd() < .55;
    sp.position.set((rnd() - .5) * 7, .9 + rnd() * 2.6, back ? -3.2 - rnd() * 1.6 : 2.55 + rnd() * .1);
    const s = .04 + rnd() * .07; sp.scale.set(s, s, 1); scene.add(sp); bok.push(sp);
  }
  // guirlande au mur du fond (salle)
  for (let i = 0; i < 26; i++) { const b = sphere(.018, new THREE.MeshBasicMaterial({ color: '#ffd08a', toneMapped: false }), 10, 8); b.castShadow = false; b.position.set(-3 + i * .24, 3.1 - Math.sin(i / 25 * Math.PI) * .35, -4.8); scene.add(b); }
  // cocktail sur le comptoir
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .05, transparent: true, opacity: .28, clearcoat: 1 });
  const cocktail = new THREE.Group();
  const gl = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.035, 0], [.035, .004], [.006, .01], [.005, .07], [.05, .1], [.055, .15], [.052, .152]].map(p => new THREE.Vector2(p[0], p[1])), 32), glassM); cocktail.add(gl);
  const liq = new THREE.Mesh(new THREE.LatheGeometry([[0, .08], [.04, .1], [.048, .135], [0, .135]].map(p => new THREE.Vector2(p[0], p[1])), 32), new THREE.MeshPhysicalMaterial({ color: '#ff7a1a', roughness: .1, transmission: 0, transparent: true, opacity: .85, emissive: '#7a2a00', emissiveIntensity: .6 })); cocktail.add(liq);
  const peel = new THREE.Mesh(new THREE.TorusGeometry(.03, .004, 8, 24, Math.PI * 1.3), new THREE.MeshStandardMaterial({ color: '#ffb020', roughness: .4 })); peel.position.set(.03, .15, 0); peel.rotation.set(.3, .2, .5); cocktail.add(peel);
  cocktail.position.set(.32, 1.06, .52); scene.add(cocktail);
  // lumières
  scene.add(new THREE.HemisphereLight('#ffcf9e', '#20140c', .18));
  const key = new THREE.SpotLight('#fff0e0', 17, 7, .62, .85, 2); key.position.set(.9, 2.6, 1.5); key.target.position.set(0, 1.25, .2);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .01; key.shadow.radius = 6; key.shadow.camera.near = .5; key.shadow.camera.far = 6;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#8fb8ff', 2.4); rim.position.set(-1.5, 2.4, -3); scene.add(rim);
  const rim2 = new THREE.SpotLight('#ff9a5c', 14, 6, .7, 1, 2); rim2.position.set(1.6, 2.2, -1.6); rim2.target.position.set(0, 1.3, 0); scene.add(rim2, rim2.target);
  const fill = new THREE.PointLight('#ffcfa0', 1.2, 3, 2); fill.position.set(-.6, 1.5, 1.2); scene.add(fill);
  const hero = new THREE.PointLight('#fff4e8', 0, 2, 2); scene.add(hero);
  return { scene, people, bok, key, hero };
}
function skin2(i) { return new THREE.MeshStandardMaterial({ color: ['#c98a66', '#8a5a40', '#e8b090', '#6a4030', '#d9a080'][i % 5], roughness: .7 }); }

function makeStudio(renderer) {
  const scene = new THREE.Scene();
  const bg = canvasTex(512, 1024, (x, w, h) => { const g = x.createRadialGradient(w * .5, h * .42, 20, w * .5, h * .5, h * .7); g.addColorStop(0, '#f3e6d4'); g.addColorStop(.5, '#d9c2a5'); g.addColorStop(1, '#8a6e52'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  scene.background = bg;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .7;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.MeshPhysicalMaterial({ color: '#e6d5bf', roughness: .35, clearcoat: .6 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const key = new THREE.SpotLight('#fff1de', 9, 6, .6, .9, 2); key.position.set(-.8, 1.6, 1.2); key.target.position.set(0, .12, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 8; key.shadow.bias = -.0003; scene.add(key, key.target);
  const rim = new THREE.SpotLight('#ffd9b0', 8, 6, .6, 1, 2); rim.position.set(1, .9, -1.2); rim.target.position.set(0, .12, 0); scene.add(rim, rim.target);
  scene.add(new THREE.HemisphereLight('#fff6ea', '#b89a7a', .7));
  const kits = ['noir', 'camel', 'jaune'].map(c => { const k = makePhoneKit(c); k.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(k); return k; });
  return { scene, kits };
}

/* ------------------------------------------------------------------ rendu */
export async function init(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const cam = new THREE.PerspectiveCamera(32, W / H, .01, 30);
  const bar = makeBar(renderer), studio = makeStudio(renderer);
  const guy = makeGuy(); bar.scene.add(guy.root);
  // accessoires de la scène bar
  const kit = makePhoneKit('camel'); bar.scene.add(kit);
  const looseHolder = makeHolder('camel'); bar.scene.add(looseHolder);
  const card = makeCard(1, ['#1d3b6e', '#4f8fe0']); bar.scene.add(card);
  const wallet = makeWallet(); bar.scene.add(wallet);
  const term = makeTerminal(); term.position.set(-.1, 1.06 + .083 * Math.cos(.4), .5); term.rotation.set(.4, Math.PI, 0); bar.scene.add(term);
  const gift = makeGiftBox(); bar.scene.add(gift);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.03, .0016, 8, 64), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0, toneMapped: false })); bar.scene.add(ring);
  const friend = makeArm(1, { jacket: new THREE.MeshPhysicalMaterial({ color: '#8a2a2a', roughness: .85, sheen: .4 }), jacketDark: new THREE.MeshPhysicalMaterial({ color: '#6a1f1f', roughness: .85 }), skin: new THREE.MeshPhysicalMaterial({ color: '#b8805a', roughness: .6, sheen: .6, sheenColor: '#ff9e7a' }) });
  const friendRoot = new THREE.Group(); friendRoot.add(friend.sh); friend.sh.position.set(0, 0, 0); bar.scene.add(friendRoot);
  // éclats de cartes / tickets qui débordent
  const burst = new THREE.Group(); bar.scene.add(burst);
  const R = srnd(77), bits = [];
  const bc = [['#c23b3b', '#f08a5d'], ['#1f6f5c', '#77c9a5'], ['#33334d', '#8c8cbf'], ['#d9a400', '#f7d774'], ['#5b2a86', '#b07cd8'], ['#2a5d9f', '#7fb0ff']];
  const paperM = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .9, side: THREE.DoubleSide });
  const coinM = new THREE.MeshStandardMaterial({ color: '#d9b45a', metalness: 1, roughness: .3 });
  for (let i = 0; i < 16; i++) {
    let o; const kind = i % 3;
    if (kind === 0) o = makeCard(i, bc[i % bc.length]);
    else if (kind === 1) { o = new THREE.Mesh(new THREE.PlaneGeometry(.055, .1, 1, 6), paperM); const pa = o.geometry.attributes.position; for (let j = 0; j < pa.count; j++) pa.setZ(j, Math.sin(pa.getY(j) * 50 + i) * .005); }
    else o = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .0025, 24), coinM);
    o.castShadow = true; burst.add(o);
    bits.push({ o, v: V((R() < .5 ? -1 : 1) * (.5 + R() * .8), 1.3 + R() * 1.2, .05 + R() * .3), w: V((R() - .5) * 14, (R() - .5) * 14, (R() - .5) * 14), d: R() * .25 });
  }

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
  const rp = new RenderPass(bar.scene, cam);
  const bokeh = new BokehPass(bar.scene, cam, { focus: 1, aperture: .01, maxblur: .012 });
  composer.addPass(rp); composer.addPass(bokeh); composer.addPass(new OutputPass());

  const S = { renderer, cam, bar, studio, guy, kit, looseHolder, card, wallet, term, gift, ring, friend, friendRoot, burst, bits, composer, rp, bokeh };
  return { render: (plan, lt, d, t) => renderShot(S, plan, lt, d, t), S, THREE };
}

/* ------------------------------------------------------------------ mise en scène */
// Remet la scène bar à zéro : tout ce que les plans déplacent.
function reset(S) {
  const g = S.guy;
  g.root.position.set(0, 0, 0); g.root.rotation.set(0, 0, 0); g.body.rotation.set(0, 0, 0);
  g.torso.rotation.set(0, 0, 0); g.torso.scale.set(1, 1, 1); g.neckG.rotation.set(0, 0, 0); g.head.rotation.set(0, 0, 0);
  [g.armL, g.armR].forEach(a => { a.sh.quaternion.identity(); a.el.quaternion.identity(); a.wr.quaternion.identity(); poseHand(a.hand, .25, .25); });
  g.pockets.forEach(p => { p.scale.set(1, 1, 1); p.position.z = -.111; });
  setFace(g, 'neutre'); lookAt(g, 0, 0);
  [S.kit, S.looseHolder, S.card, S.wallet, S.term, S.gift, S.ring, S.friendRoot, S.burst].forEach(o => { o.visible = false; });
  S.kit.userData.holder.visible = true;
  S.term.userData.scrM.map = S.term.userData.tA; S.term.userData.ring.material.opacity = 0;
  S.gift.userData.lid.position.set(0, .055, 0); S.gift.userData.lid.rotation.set(0, 0, 0);
  S.bar.people.forEach((p, i) => { p.rotation.y = 0; }); S.bar.hero.intensity = 0;
}
// Bras « au repos » le long du corps
function armsRest(g, t) {
  const sway = Math.sin(t * 1.3) * .01;
  solveArm(g.armL, V(.26, .9 + sway, .04), V(.5, 1.0, -.6), handQuat(V(0, -1, .05), V(-1, 0, 0)));
  solveArm(g.armR, V(-.26, .9 - sway, .04), V(-.5, 1.0, -.6), handQuat(V(0, -1, .05), V(1, 0, 0)));
}
// Caméra : position, cible, focale ; tremblement « à la main » léger
function camSet(S, pos, tgt, fov, t, shake = 1, focus, aperture = .012, maxblur = .014) {
  const c = S.cam;
  const sx = (Math.sin(t * 1.7) * .6 + Math.sin(t * 3.1) * .3) * .004 * shake, sy = (Math.cos(t * 1.3) * .6 + Math.sin(t * 2.7) * .3) * .004 * shake;
  c.position.copy(pos).add(V(sx, sy, 0)); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(tgt.clone().add(V(sx * .4, sy * .4, 0)));
  const fd = focus ?? c.position.distanceTo(tgt);
  S.bokeh.uniforms.focus.value = fd; S.bokeh.uniforms.aperture.value = aperture; S.bokeh.uniforms.maxblur.value = maxblur;
}
const lerp3 = (a, b, k) => a.clone().lerp(b, k);
const idle = (g, t) => { g.torso.scale.y = 1 + Math.sin(t * 2.2) * .006; g.neckG.rotation.z = Math.sin(t * .9) * .02; g.bar && 0; };
const blinkAt = (t, at) => { const x = Math.abs(t - at); return x < .07 ? 1 - x / .07 : 0; };
// Le téléphone tenu par le bas (pouce au dos), pour montrer le porte-cartes à la caméra
function phoneInLeftHand(S, phonePos, phoneQuat) {
  const g = S.guy, kit = S.kit; kit.visible = true;
  kit.position.copy(phonePos); kit.quaternion.copy(phoneQuat); kit.updateMatrixWorld(true);
  // main : sous le téléphone, doigts vers le haut côté écran (+z téléphone), paume vers l'écran, pouce au dos
  const up = V(0, 1, 0).applyQuaternion(phoneQuat), zf = V(0, 0, 1).applyQuaternion(phoneQuat), xr = V(1, 0, 0).applyQuaternion(phoneQuat);
  const wrist = phonePos.clone().add(up.clone().multiplyScalar(-.073 - .088)).add(zf.clone().multiplyScalar(.022)).add(xr.clone().multiplyScalar(-.006));
  const hq = handQuat(up.clone().add(zf.clone().multiplyScalar(-.15)), zf.clone().negate().add(xr.clone().multiplyScalar(-.2)));
  solveArm(g.armL, wrist, wrist.clone().add(V(.5, -.4, -.3)), hq);
  poseHand(g.armL.hand, .0, 0, .05, [.12, .1, .12, .18]);
  // pouce : on le pose au dos du téléphone
  g.armL.hand.thumb.k.rotation.set(-.9, 0, .25); g.armL.hand.thumb.j.rotation.x = -.35;
}

const PLANS = {
  // 1. Il en a marre : gros plan visage, soupir, yeux au ciel
  marre(S, lt, d, t) {
    const g = S.guy; armsRest(g, t); idle(g, t);
    const sigh = Math.sin(P(lt, .2, 1.1) * Math.PI);
    g.torso.scale.y = 1 + sigh * .03; g.neckG.rotation.x = -sigh * .08 + .05; g.head.rotation.y = Math.sin(lt * 5) * .06 * P(lt, 1.0, 1.4);
    setFace(g, lt < .25 ? 'agace' : lt < 1.2 ? 'pff' : 'marre', 1, blinkAt(lt, 1.6));
    lookAt(g, 0, lt < 1.0 ? -.35 * Math.sin(P(lt, 0, 1.0) * Math.PI) : 0);
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(.32, 1.6, 1.3), V(.12, 1.63, .82), k), V(0, 1.6, 0), 30, t, 1, undefined, .02, .016);
  },
  // 2. La poche arrière déformée par le gros portefeuille
  poche(S, lt, d, t) {
    const g = S.guy; armsRest(g, t); idle(g, t);
    const W = S.wallet; W.visible = true;
    W.userData.halfA.rotation.y = 0; W.userData.halfB.rotation.y = 0;
    W.userData.halfB.position.set(.055, 0, -.017); W.userData.halfA.position.set(-.055, 0, 0);
    W.userData.stuff.position.set(-.06, -.01, -.008); W.userData.stuff.visible = true;
    const bump = 1 + .08 * E.elastic(P(lt, .1, .7)) - .08 * P(lt, .1, .7);
    W.position.set(-.085, .965, -.142); W.rotation.set(-.12, Math.PI, .08); W.scale.set(bump, bump, bump);
    const p = g.pockets[0]; p.scale.set(1.06, 1.03, 5.5); p.position.z = -.115 - .0;
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(-.5, .8, -.62), V(-.22, .9, -.5), k), V(-.085, .93, -.13), 28, t, 1.2, undefined, .03, .018);
  },
  // 3. Il le sort : ça déborde de partout
  deborde(S, lt, d, t) {
    const g = S.guy; idle(g, t);
    const W = S.wallet; W.visible = true; W.scale.setScalar(1);
    const open = E.back(P(lt, .05, .45));
    W.position.set(0, 1.2, .3); W.rotation.set(-.25, 0, 0);
    W.userData.halfA.position.set(0, 0, 0); W.userData.halfB.position.set(0, 0, 0);
    W.userData.halfA.rotation.y = -open * 1.1; W.userData.halfB.rotation.y = open * 1.1;
    W.userData.stuff.visible = false;
    W.updateMatrixWorld(true);
    const wq = W.getWorldQuaternion(new THREE.Quaternion());
    const eA = V(.11, 0, 0).applyQuaternion(W.userData.halfA.quaternion).applyQuaternion(wq).add(W.position);
    const eB = V(-.11, 0, 0).applyQuaternion(W.userData.halfB.quaternion).applyQuaternion(wq).add(W.position);
    solveArm(g.armL, eA.clone().add(V(.03, -.07, -.02)), V(.6, .9, -.2), handQuat(V(-.2, .9, .3), V(-1, 0, .4)));
    solveArm(g.armR, eB.clone().add(V(-.03, -.07, -.02)), V(-.6, .9, -.2), handQuat(V(.2, .9, .3), V(1, 0, .4)));
    poseHand(g.armL.hand, .55, .5); poseHand(g.armR.hand, .55, .5);
    // tout s'envole (ralenti)
    S.burst.visible = true;
    S.bits.forEach((b, i) => {
      const tt = Math.max(0, lt - .25 - b.d) * .42;
      const p0 = W.position.clone().add(V((i % 5 - 2) * .02, .03, 0));
      b.o.position.copy(p0).add(b.v.clone().multiplyScalar(tt)).add(V(0, -1.6 * tt * tt, 0));
      b.o.rotation.set(b.w.x * tt, b.w.y * tt, b.w.z * tt); b.o.visible = lt > .25 + b.d;
    });
    setFace(g, lt < .4 ? 'surpris' : 'agace', 1, blinkAt(lt, 1.3)); lookAt(g, 0, .25);
    g.neckG.rotation.x = .12;
    const k = E.out(P(lt, 0, d));
    camSet(S, lerp3(V(-.25, 1.5, 1.65), V(-.1, 1.48, 1.35), k), V(0, 1.45, .1), 34, t, 1.3, 1.0, .018, .015);
  },
  // 4. On lui offre : la boîte glisse sur le comptoir, s'ouvre, le porte-cartes sort
  cadeau(S, lt, d, t) {
    const g = S.guy; armsRest(g, t); idle(g, t);
    const G = S.gift; G.visible = true;
    const slide = E.out(P(lt, 0, .6));
    G.position.set(mix(.5, .04, slide), 1.06, mix(.75, .56, slide)); G.rotation.y = mix(.7, .2, slide);
    // main de l'ami (de l'autre côté du comptoir) qui pousse la boîte
    S.friendRoot.visible = lt < 1.0;
    S.friendRoot.position.set(.75, 1.4, 1.25);
    const hp = G.position.clone().add(V(.1 + P(lt, .55, 1.0) * .2, .045, .06 + P(lt, .55, 1.0) * .1));
    solveArm(S.friend, hp, V(1.2, .8, 1.6), handQuat(V(-1, -.25, -.4), V(-.3, -1, 0)));
    poseHand(S.friend.hand, .15, .2);
    const lidK = E.out(P(lt, .75, 1.15));
    G.userData.lid.position.set(lidK * .12, .055 + lidK * .16, lidK * .1); G.userData.lid.rotation.set(lidK * .9, 0, -lidK * .7);
    const H = S.looseHolder; H.visible = lt > .78;
    const rise = E.out(P(lt, .8, Math.max(1.4, d - .15)));
    H.position.copy(G.position).add(V(0, .03 + rise * .15, 0));
    const camP = lerp3(V(.22, 1.24, .12), V(.12, 1.22, .22), E.inOut(P(lt, 0, d)));
    H.lookAt(camP); H.rotateY((1 - rise) * Math.PI * 1.6); H.rotateX((1 - rise) * -1.2);
    const tgt = G.position.clone().add(V(0, .05 + rise * .1, 0));
    S.bar.hero.position.copy(camP).add(V(.05, .15, -.05)); S.bar.hero.intensity = .5 * P(lt, .8, 1.2);
    camSet(S, camP, tgt, 30, t, .8, undefined, .03, .02);
  },
  // 5. Fixation par aimant au dos du téléphone : clac !
  aimant(S, lt, d, t) {
    const g = S.guy; idle(g, t); setFace(g, 'neutre');
    const pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12, Math.PI + .3, .04));
    const pp = V(.06, 1.25, .36);
    phoneInLeftHand(S, pp, pq);
    const H = S.kit.userData.holder, pd = S.kit.userData.phone.userData.d;
    const snap = .5 * d;
    const app = E.inOut(P(lt, 0, snap * .92)), click = lt >= snap;
    H.position.set(click ? 0 : mix(.1, .0, app), -.012, -pd / 2 - (click ? 0 : mix(.06, .008, app)));
    H.rotation.set(0, Math.PI + (click ? 0 : (1 - app) * -.6), click ? 0 : (1 - app) * .25);
    S.kit.updateMatrixWorld(true);
    // main droite : pince le porte-cartes par son bord gauche jusqu'au clac, puis s'en va
    const away = P(lt, snap + .05, snap + .4);
    if (away < 1) {
      const edge = H.localToWorld(V(-.034, -.012, .004));
      const wrist = edge.clone().add(V(-.085, -.03, -.01)).add(V(-.12 * away, -.1 * away, 0));
      solveArm(g.armR, wrist, V(-.7, .9, .1), handQuat(V(1, .3, 0), V(0, 0, -1)));
      poseHand(g.armR.hand, .5 + away * .2, .75, .05, [.55, .6, .75, .85]);
    } else solveArm(g.armR, V(-.26, .9, .04), V(-.5, 1.0, -.6), handQuat(V(0, -1, .05), V(1, 0, 0)));
    // onde magnétique au clac
    const rk = P(lt, snap, snap + .45);
    S.ring.visible = rk > 0 && rk < 1;
    S.ring.position.copy(H.localToWorld(V(0, 0, .009))); S.ring.quaternion.copy(H.getWorldQuaternion(new THREE.Quaternion()));
    S.ring.scale.setScalar(.6 + rk * 2.4); S.ring.material.opacity = (1 - rk) * .9;
    const punch = click ? (1 - E.out(P(lt, snap, snap + .3))) : 0;
    const k = E.inOut(P(lt, 0, d));
    const cp = lerp3(V(.3, 1.34, .84), V(.12, 1.3, .76), k).add(V(0, 0, -punch * .04));
    camSet(S, cp, pp.clone().add(V(-.01, -.005, 0)), 28, t, .6 + punch * 6, undefined, .045, .02);
  },
  // 6. Il sort sa carte du porte-cartes
  sortie(S, lt, d, t) {
    const g = S.guy; idle(g, t); setFace(g, 'sourire');
    const pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08, Math.PI + .18, 0));
    const pp = V(.07, 1.22, .38);
    phoneInLeftHand(S, pp, pq);
    const H = S.kit.userData.holder; H.position.set(0, -.012, -S.kit.userData.phone.userData.d / 2); H.rotation.set(0, Math.PI, 0);
    S.kit.updateMatrixWorld(true);
    const C = S.card; C.visible = true;
    const pull = E.inOut(P(lt, .1, d * .9));
    const top = H.userData.top, cy = top.y - .036 + pull * .05, tilt = P(pull, .55, 1) * .35;
    C.position.copy(H.localToWorld(V(0, cy, top.z - .0006 + tilt * .03)));
    C.quaternion.copy(H.getWorldQuaternion(new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, Math.PI / 2)));
    // main droite : pince le haut de la carte (pouce devant, index derrière)
    const pinch = H.localToWorld(V(-.004, cy + .04, top.z + .002 + tilt * .045));
    solveArm(g.armR, pinch.clone().add(V(-.062, .055, -.012)), V(-.7, 1.0, -.1), handQuat(V(.68, -.72, .05), V(.1, .15, -1)));
    poseHand(g.armR.hand, .1, .85, .05, [.6, .95, 1.1, 1.1]);
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(-.08, 1.31, .84), V(-.01, 1.3, .76), k), pp.clone().add(V(0, .015 + pull * .02, 0)), 28, t, .6, undefined, .05, .02);
  },
  // 7. Paiement sans contact : vue par-dessus son épaule, la carte se pose sur le terminal
  paye(S, lt, d, t) {
    const g = S.guy; idle(g, t); setFace(g, 'sourire');
    solveArm(g.armL, V(.26, .9, .04), V(.5, 1.0, -.6), handQuat(V(0, -1, .05), V(-1, 0, 0)));
    const T = S.term; T.visible = true; T.updateMatrixWorld(true);
    const tap = .42 * d, ok = lt > tap;
    T.userData.scrM.map = ok ? T.userData.tB : T.userData.tA;
    const rk = P(lt, tap, tap + .5); T.userData.ring.material.opacity = ok ? (1 - rk) * .9 : 0; T.userData.ring.scale.setScalar(1 + rk * 1.4);
    const C = S.card; C.visible = true;
    const scrW = T.localToWorld(V(0, .036, .02)), tq = T.getWorldQuaternion(new THREE.Quaternion()), n = V(0, 0, 1).applyQuaternion(tq);
    const app = E.inOut(P(lt, 0, tap)), back = E.out(P(lt, tap + .12, d));
    const dist = ok ? mix(.008, .07, back) : mix(.16, .008, app);
    C.position.copy(scrW).add(n.clone().multiplyScalar(dist)).add(V(mix(-.06, 0, app) - .07 * back, mix(.03, 0, app) - .06 * back, 0));
    C.quaternion.copy(tq).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, mix(-.35, 0, app))));
    C.updateMatrixWorld(true);
    const pinch = C.localToWorld(V(0, -.03, 0));
    const wq = handQuat(V(.15, .55, .82), V(1, 0, 0));
    solveArm(g.armR, pinch.clone().add(V(-.015, -.04, -.075)), V(-.6, .9, -.3), wq);
    poseHand(g.armR.hand, .1, .85, .05, [.6, .95, 1.1, 1.1]);
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(-.34, 1.52, .04), V(-.28, 1.46, .12), k), scrW.clone().add(V(-.01, .01, 0)), 30, t, .7 + (ok ? (1 - rk) * 4 : 0), undefined, .035, .02);
  },
  // 8. La poche est plate : même cadrage que « poche »
  plate(S, lt, d, t) {
    const g = S.guy; armsRest(g, t); idle(g, t);
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(-.5, .8, -.62), V(-.22, .9, -.5), k), V(-.085, .93, -.13), 28, t, 1.0, undefined, .03, .018);
  },
  // 9. Il sourit, le téléphone (porte-cartes) à la main
  sourire(S, lt, d, t) {
    const g = S.guy; idle(g, t);
    const raise = E.back(P(lt, 0, .55));
    const pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.05, Math.PI + .35, .12));
    const pp = V(.15, mix(1.2, 1.52, raise), .3);
    phoneInLeftHand(S, pp, pq);
    solveArm(g.armR, V(-.26, .9, .04), V(-.5, 1.0, -.6), handQuat(V(0, -1, .05), V(1, 0, 0)));
    setFace(g, lt > .4 ? 'content' : 'sourire', 1, blinkAt(lt, 1.2));
    g.head.rotation.set(0, .12 + Math.sin(lt * 2) * .04, -.07 * raise); lookAt(g, .05, 0);
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(-.12, 1.52, 1.32), V(-.04, 1.53, 1.12), k), V(.06, 1.55, .2), 30, t, 1, undefined, .02, .016);
  },
  // 10. Les 3 coloris (studio)
  trio(S, lt, d, t) {
    const ks = S.studio.kits;
    ks.forEach((k, i) => {
      const at = i * d * .28, pop = E.back(P(lt, at, at + .35));
      k.visible = lt >= at;
      k.position.set((i - 1) * .082, .1 + Math.sin(t * 2 + i) * .003 + (i === 1 ? .012 : 0), i === 1 ? .03 : -.01);
      k.scale.setScalar(.2 + .8 * pop);
      k.rotation.set(-.06, Math.PI + (i - 1) * -.3 + Math.sin(t * 1.2 + i) * .05 + (1 - pop) * 1.5, (i - 1) * -.06);
    });
    const k = E.inOut(P(lt, 0, d));
    camSet(S, lerp3(V(.06, .16, .95), V(0, .145, .86), k), V(0, .112, 0), 30, t, .4, undefined, .015, .008);
  },
};
export const NOMS = Object.keys(PLANS);

function renderShot(S, plan, lt, d, t) {
  reset(S);
  const fn = PLANS[plan] || PLANS.marre;
  fn(S, lt, d, t);
  const scene = plan === 'trio' ? S.studio.scene : S.bar.scene;
  S.bar.people.forEach((p, i) => { p.rotation.y = Math.sin(t * .7 + i) * .3; p.position.y = Math.sin(t * 2 + i * 2) * .01; });
  S.rp.scene = scene; S.bokeh.scene = scene;
  S.composer.render();
}
