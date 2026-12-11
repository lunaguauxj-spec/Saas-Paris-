// Personnages 3D (avatars fictifs, style film d'animation) : femme et homme, visage expressif, mains articulées,
// bras en IK (on place la main, le coude suit), marche. Personnage tourné vers +z, pieds en y = 0.
import { THREE, RoundedBoxGeometry, V, mix, clamp, TAU, canvasTex, grainTex, taperTube, mesh, capsule, sphere } from './moteur.js';

/* ---------------------------------------------------------------- mains */
export function makeHand(skin, side, { scale = 1, nails = null } = {}) {
  // poignet à l'origine, doigts vers -y, paume vers +z, pouce côté +x (main gauche, side=1) ou -x (droite)
  const g = new THREE.Group(); g.scale.setScalar(scale);
  const palm = mesh(new RoundedBoxGeometry(.07, .074, .027, 4, .012), skin); palm.position.y = -.041; palm.scale.set(1, 1, 1); g.add(palm);
  const fingers = [];
  const nailM = nails ? new THREE.MeshPhysicalMaterial({ color: nails, roughness: .15, clearcoat: 1 }) : null;
  [[-.025, .042, .0078], [-.0085, .05, .0082], [.0085, .048, .008], [.025, .038, .0072]].forEach(([x, L, r], i) => {
    const k = new THREE.Group(); k.position.set(-x * side, -.075, 0); g.add(k);
    const s1 = capsule(r, L * .44, skin, 12); s1.position.y = -L * .26; k.add(s1);
    const j = new THREE.Group(); j.position.y = -L * .5; k.add(j);
    const s2 = capsule(r * .93, L * .36, skin, 12); s2.position.y = -L * .2; j.add(s2);
    if (nailM) { const n = sphere(r * .82, nailM, 12, 8); n.scale.set(1, 1.35, .45); n.position.set(0, -L * .34, -r * .62); j.add(n); }
    fingers.push({ k, j });
  });
  const tk = new THREE.Group(); tk.position.set(side * .031, -.02, .006); g.add(tk);
  const t1 = capsule(.0098, .022, skin, 12); t1.position.y = -.017; tk.add(t1);
  const tj = new THREE.Group(); tj.position.y = -.034; tk.add(tj);
  const t2 = capsule(.0089, .017, skin, 12); t2.position.y = -.013; tj.add(t2);
  if (nailM) { const n = sphere(.0075, nailM, 12, 8); n.scale.set(1, 1.3, .45); n.position.set(0, -.02, -.006); tj.add(n); }
  const h = { g, fingers, thumb: { k: tk, j: tj }, side };
  poseHand(h, .2, .2);
  return h;
}
export function poseHand(h, curl = .2, thumb = .2, spread = .1, curls) {
  h.fingers.forEach((f, i) => { const c = curls ? curls[i] : curl; f.k.rotation.set(-c * 1.25, 0, (i - 1.5) * spread * .14 * -h.side); f.j.rotation.x = -c * 1.45; });
  h.thumb.k.rotation.set(-.35 - thumb * .5, 0, h.side * (.75 - thumb * .55));
  h.thumb.j.rotation.x = -thumb * .9;
}
export function handQuat(fingerDir, palmN) {
  const y = fingerDir.clone().normalize().negate();
  const z = palmN.clone().sub(y.clone().multiplyScalar(palmN.dot(y))).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/* ---------------------------------------------------------------- bras (IK 2 os) */
function makeArm(side, sleeve, cuffM, skin, o) {
  const sh = new THREE.Group(); sh.position.set(side * o.shX, o.shY, -.005);
  const up = capsule(o.rU, o.lA - .07, sleeve); up.position.y = -o.lA / 2; sh.add(up);
  const el = new THREE.Group(); el.position.y = -o.lA; sh.add(el);
  const fo = capsule(o.rF, o.lB - .08, sleeve); fo.position.y = -o.lB / 2 + .01; el.add(fo);
  const cuff = mesh(new THREE.CylinderGeometry(o.rF + .004, o.rF + .002, .028, 24), cuffM); cuff.position.y = -o.lB + .03; el.add(cuff);
  const wr = new THREE.Group(); wr.position.y = -o.lB; el.add(wr);
  const ws = capsule(o.rF * .55, .03, skin, 12); ws.position.y = .002; wr.add(ws);
  const hand = makeHand(skin, side, { scale: o.hand, nails: o.nails }); hand.g.position.y = -.01; wr.add(hand.g);
  return { sh, el, wr, hand, la: o.lA, lb: o.lB, side };
}
export function solveArm(arm, target, pole, hq) {
  const parent = arm.sh.parent; parent.updateMatrixWorld(true);
  const S = arm.sh.getWorldPosition(new THREE.Vector3());
  const a = arm.la, b = arm.lb + .01;
  const d = target.clone().sub(S); const dist = clamp(d.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3); const dir = d.normalize();
  const x = (a * a - b * b + dist * dist) / (2 * dist), hgt = Math.sqrt(Math.max(0, a * a - x * x));
  const pd = pole.clone().sub(S); pd.sub(dir.clone().multiplyScalar(pd.dot(dir))).normalize();
  const Ep = S.clone().add(dir.clone().multiplyScalar(x)).add(pd.clone().multiplyScalar(hgt));
  const T = S.clone().add(dir.clone().multiplyScalar(dist));
  const pq = parent.getWorldQuaternion(new THREE.Quaternion());
  const u = Ep.clone().sub(S).normalize(), f = T.clone().sub(Ep).normalize();
  const boneQ = (dv, pv) => { const yv = dv.clone().negate(); const zv = pv.clone().sub(yv.clone().multiplyScalar(pv.dot(yv))).normalize(); const xv = new THREE.Vector3().crossVectors(yv, zv); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xv, yv, zv)); };
  const qu = boneQ(u, pd.clone().negate()), qf = boneQ(f, pd.clone().negate());
  arm.sh.quaternion.copy(pq.clone().invert().multiply(qu)); arm.sh.updateMatrixWorld(true);
  arm.el.quaternion.copy(qu.clone().invert().multiply(qf)); arm.el.updateMatrixWorld(true);
  if (hq) arm.wr.quaternion.copy(qf.clone().invert().multiply(hq));
  arm.wr.updateMatrixWorld(true);
}

/* ---------------------------------------------------------------- tête */
function skinTex(base, blush) {
  // UV de la sphère : l'avant du visage (+z) est en u = 0.25
  return canvasTex(1024, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (const du of [-.075, .075]) {
      const cx = (.25 + du) * w, cy = .56 * h, gr = x.createRadialGradient(cx, cy, 2, cx, cy, 46);
      gr.addColorStop(0, blush); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(cx - 60, cy - 60, 120, 120);
    }
    // nez légèrement rosé
    const gr = x.createRadialGradient(.25 * w, .54 * h, 1, .25 * w, .54 * h, 22); gr.addColorStop(0, blush.replace(/[\d.]+\)$/, '.25)')); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(.25 * w - 30, .54 * h - 30, 60, 60);
  });
}
function irisTex(col) {
  return canvasTex(256, 256, (x) => {
    const g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
    g.addColorStop(0, '#000'); g.addColorStop(.32, '#000'); g.addColorStop(.36, col[0]); g.addColorStop(.75, col[1]); g.addColorStop(.92, col[2]); g.addColorStop(1, '#0d0806');
    x.fillStyle = g; x.beginPath(); x.arc(128, 128, 128, 0, TAU); x.fill();
    x.globalAlpha = .25; x.strokeStyle = '#fff3d8'; x.lineWidth = 1.5;
    for (let i = 0; i < 90; i++) { const a = i / 90 * TAU; x.beginPath(); x.moveTo(128 + Math.cos(a) * 48, 128 + Math.sin(a) * 48); x.lineTo(128 + Math.cos(a) * (90 + (i % 3) * 10), 128 + Math.sin(a) * (90 + (i % 3) * 10)); x.stroke(); }
    x.globalAlpha = 1;
  });
}

const PEAUX = { claire: ['#f0c2a0', 'rgba(235,120,110,.38)'], doree: ['#e0a47c', 'rgba(220,100,90,.33)'], mate: ['#b87a55', 'rgba(170,70,60,.32)'], foncee: ['#7a4a32', 'rgba(120,40,40,.3)'] };

export function makePerso(o = {}) {
  const f = o.sexe !== 'm';
  const O = {
    peau: 'doree', cheveux: '#3b2216', meche: '#6b3f25', yeux: ['#8a5a2a', '#5a3418', '#2a160a'], levres: f ? '#c0565c' : '#b0705e',
    manteau: '#2c3442', manteau2: '#232a36', col: f ? '#cbb89c' : '#efe7da', bas: '#2a2326', chaussures: '#3a2418', ongles: f ? '#a8323e' : null, ...o,
  };
  const [pc, bl] = PEAUX[O.peau];
  const skin = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: skinTex(pc, bl), roughness: .6, sheen: .25, sheenColor: '#ff9a80', sheenRoughness: .5 });
  const skinFlat = new THREE.MeshPhysicalMaterial({ color: pc, roughness: .6, sheen: .25, sheenColor: '#ff9a80', sheenRoughness: .5 });
  const hairM = new THREE.MeshPhysicalMaterial({ color: O.cheveux, roughness: .42, sheen: 1, sheenColor: O.meche, sheenRoughness: .35, clearcoat: .15, clearcoatRoughness: .4 });
  const coat = new THREE.MeshPhysicalMaterial({ color: O.manteau, roughness: .9, sheen: .6, sheenColor: '#8a93a8', bumpMap: grainTex(21, 26000, 256, 1.1), bumpScale: .7, side: THREE.DoubleSide });
  const coat2 = new THREE.MeshPhysicalMaterial({ color: O.manteau2, roughness: .9, sheen: .5 });
  const knit = new THREE.MeshPhysicalMaterial({ color: O.col, roughness: .95, sheen: .15, bumpMap: (() => { const t = canvasTex(64, 256, (x, w, h) => { x.fillStyle = '#888'; x.fillRect(0, 0, w, h); x.fillStyle = '#aaa'; for (let i = 0; i < w; i += 8) x.fillRect(i, 0, 4, h); }, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1); return t; })(), bumpScale: 1.5 });
  const legM = new THREE.MeshPhysicalMaterial({ color: O.bas, roughness: f ? .6 : .9, sheen: .5 });
  const shoeM = new THREE.MeshPhysicalMaterial({ color: O.chaussures, roughness: .35, clearcoat: .7 });
  const root = new THREE.Group(); root.name = 'perso';
  const body = new THREE.Group(); root.add(body);
  const H = f ? 1 : 1.04; // échelle de hauteur

  // jambes (hanche -> genou -> cheville), marche
  const legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * .078, .86 * H, 0); body.add(hip);
    const th = capsule(f ? .062 : .07, .32, legM); th.position.y = -.2; hip.add(th);
    const knee = new THREE.Group(); knee.position.y = -.41 * H; hip.add(knee);
    const sh = capsule(f ? .05 : .062, .32, legM); sh.position.y = -.19; knee.add(sh);
    const ank = new THREE.Group(); ank.position.y = -.4 * H; knee.add(ank);
    const boot = mesh(new RoundedBoxGeometry(.088, f ? .14 : .1, .23, 4, .035), shoeM); boot.position.set(0, f ? .0 : -.01, .045); ank.add(boot);
    if (f) { const shaft = mesh(new THREE.CylinderGeometry(.058, .056, .16, 24), shoeM); shaft.position.y = .07; ank.add(shaft); }
    const sole = mesh(new RoundedBoxGeometry(.094, .022, .236, 3, .01), new THREE.MeshStandardMaterial({ color: '#15100c', roughness: .7 })); sole.position.set(0, -.062, .045); ank.add(sole);
    return { hip, knee, ank };
  });

  // manteau : silhouette tournée (épaules, taille, ourlet évasé)
  const prof = f
    ? [[.27, .5], [.255, .6], [.215, .82], [.19, .93], [.165, 1.04], [.172, 1.15], [.19, 1.26], [.192, 1.33], [.17, 1.385], [.11, 1.42], [.06, 1.43]]
    : [[.21, .78], [.21, .86], [.2, .97], [.2, 1.1], [.215, 1.25], [.22, 1.34], [.19, 1.405], [.12, 1.44], [.065, 1.45]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y * H)), 64);
  const coatM = mesh(lathe, coat); coatM.scale.set(1, 1, .72); body.add(coatM);
  // ouverture du manteau + revers + boutons
  const front = new THREE.Group(); body.add(front);
  const lapelShape = (s) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(s * .085, .06); sh.lineTo(s * .07, .2); sh.lineTo(s * .012, .26); sh.lineTo(0, .25); sh.closePath(); return sh; };
  [-1, 1].forEach(s => {
    const l = mesh(new THREE.ExtrudeGeometry(lapelShape(s), { depth: .008, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 2 }), coat2);
    l.position.set(0, (f ? 1.15 : 1.17) * H, .128 * (f ? 1 : 1.08)); l.rotation.x = -.12; front.add(l);
  });
  const seam = mesh(new THREE.BoxGeometry(.006, (f ? .62 : .32) * H, .006), coat2); seam.position.set(.015, (f ? .86 : 1.0) * H, f ? .148 : .152); front.add(seam);
  const btnM = new THREE.MeshStandardMaterial({ color: '#1a1512', roughness: .3, metalness: .2 });
  for (let i = 0; i < (f ? 3 : 2); i++) { const b = mesh(new THREE.CylinderGeometry(.011, .011, .006, 20), btnM); b.rotation.x = Math.PI / 2; b.position.set(.04, (1.08 - i * .12) * H, f ? .124 - i * .002 : .148); front.add(b); }
  // ceinture du manteau (femme)
  if (f) { const belt = mesh(new THREE.TorusGeometry(.168, .014, 10, 64), coat2); belt.rotation.x = Math.PI / 2; belt.scale.set(1, .72, 1); belt.position.y = 1.04 * H; body.add(belt); }
  // col roulé
  const neckY = (f ? 1.43 : 1.45) * H;
  const turtle = mesh(new THREE.CylinderGeometry(.062, .075, .07, 32), knit); turtle.position.y = neckY + .02; body.add(turtle);
  const vee = mesh(new THREE.SphereGeometry(.07, 24, 16), knit); vee.scale.set(.9, 1.4, .4); vee.position.set(0, neckY - .11, .085); body.add(vee);

  // tête
  const neckG = new THREE.Group(); neckG.position.y = neckY; body.add(neckG);
  const neck = mesh(new THREE.CylinderGeometry(f ? .036 : .046, f ? .04 : .05, .1, 20), skinFlat); neck.position.y = .07; neckG.add(neck);
  const head = new THREE.Group(); head.position.y = .2; neckG.add(head);
  const R = f ? .128 : .138;
  const hg = new THREE.SphereGeometry(R, 72, 48); {
    const pa = hg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const ny = y / R, nz = z / R;
      if (ny < 0) { const k = -ny; x *= 1 - (f ? .22 : .14) * k * k; if (z > 0) z += (f ? .014 : .02) * k * nz; }
      // pommettes
      if (nz > .3 && ny > -.55 && ny < .05) { const k = Math.exp(-Math.pow((ny + .25) / .22, 2)) * Math.max(0, nz - .3); x *= 1 + .05 * k; z += .006 * k; }
      x *= .96; y *= 1.08; pa.setXYZ(i, x, y, z);
    }
    hg.computeVertexNormals();
  }
  const skull = mesh(hg, skin); head.add(skull);
  const nose = sphere(f ? .0135 : .019, skinFlat, 20, 14); nose.scale.set(f ? .85 : .95, 1.25, 1.05); nose.position.set(0, -.022, R + .0);
  const bridge = capsule(f ? .0075 : .01, .03, skinFlat, 12); bridge.rotation.x = -.35; bridge.position.set(0, -.002, R - .006); head.add(bridge); head.add(nose);
  const nostrilM = new THREE.MeshBasicMaterial({ color: '#6a3a2a' });
  [-1, 1].forEach(s => { const n = new THREE.Mesh(new THREE.SphereGeometry(f ? .003 : .004, 8, 6), nostrilM); n.position.set(s * (f ? .006 : .008), f ? -.033 : -.037, R + (f ? .004 : .008)); head.add(n); });
  [-1, 1].forEach(s => { const ear = sphere(.032, skinFlat, 20, 14); ear.scale.set(.42, 1, .72); ear.position.set(s * (R * .96), -.01, -.008); head.add(ear); });
  // yeux
  const eyeW = new THREE.MeshPhysicalMaterial({ color: '#ece5dc', roughness: .35 });
  const iris = new THREE.MeshBasicMaterial({ map: irisTex(O.yeux), toneMapped: true });
  const cornea = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .07, roughness: 0, clearcoat: 1, clearcoatRoughness: 0, metalness: 0, depthWrite: false });
  const lashM = new THREE.MeshStandardMaterial({ color: '#120a06', roughness: .6 });
  const browM = new THREE.MeshPhysicalMaterial({ color: O.cheveux, roughness: .6 });
  const eyes = [-1, 1].map(s => {
    const eg = new THREE.Group(); eg.position.set(s * (f ? .046 : .05), .016, R * .74); head.add(eg);
    const er = f ? .034 : .031;
    const w = sphere(er, eyeW, 32, 24); w.scale.set(1, 1.08, .82); w.castShadow = false; eg.add(w);
    const look = new THREE.Group(); eg.add(look);
    const ir = new THREE.Mesh(new THREE.CircleGeometry(er * .6, 40), iris); ir.position.z = er * .8 + .0005; look.add(ir);
    const cor = new THREE.Mesh(new THREE.SphereGeometry(er * 1.005, 32, 12, 0, TAU, 0, .75), cornea); cor.rotation.x = Math.PI / 2; cor.scale.set(1, .86, 1.08); look.add(cor);
    const lid = new THREE.Group(); eg.add(lid);
    const lidM = mesh(new THREE.SphereGeometry(er * 1.07, 32, 16, 0, TAU, 0, Math.PI / 2), skin); lidM.scale.set(1, 1.1, .86); lidM.castShadow = false; lid.add(lidM);
    // cils supérieurs : arc au bord de la paupière + petites pointes à l'extérieur (femme)
    const lash = mesh(new THREE.TorusGeometry(er * 1.075, f ? .0024 : .0014, 6, 32, Math.PI * .95), lashM, false); lash.rotation.set(Math.PI / 2, 0, Math.PI * .025); lash.scale.set(1, .86, 1); lid.add(lash);
    if (f) for (let i = 0; i < 3; i++) {
      const c = mesh(new THREE.ConeGeometry(.0022, .012 - i * .002, 6), lashM, false);
      const a = (s > 0 ? .06 : Math.PI - .06) + (s > 0 ? 1 : -1) * i * .2;
      c.position.set(Math.cos(a) * er * 1.06, 0, Math.sin(a) * er * .9); c.rotation.set(0, 0, -s * (1.0 + i * .2)); lid.add(c);
    }
    const low = mesh(new THREE.SphereGeometry(er * 1.05, 32, 12, 0, TAU, Math.PI * .8, Math.PI * .2), skin); low.scale.set(1, 1.1, .86); low.castShadow = false; eg.add(low);
    // sourcil : courbe arquée
    const bc = new THREE.QuadraticBezierCurve3(V(-.022, -.004, 0), V(0, .009, .004), V(.024, .0, -.004));
    const brow = mesh(taperTube(bc, f ? .0048 : .0068, f ? .0018 : .004, 24, 8, .7), browM, false);
    const bg = new THREE.Group(); bg.position.set(s * (f ? .047 : .05), .066, R * .9); bg.scale.x = s; bg.add(brow); head.add(bg);
    return { eg, look, lid, bg, s };
  });
  // bouche
  const lipM = new THREE.MeshPhysicalMaterial({ color: O.levres, roughness: .35, clearcoat: .5, clearcoatRoughness: .3 });
  const inM = new THREE.MeshStandardMaterial({ color: '#4a1a1c', roughness: .6 });
  const teethM = new THREE.MeshPhysicalMaterial({ color: '#fbf6ee', roughness: .25 });
  const mouth = new THREE.Group(); mouth.position.set(0, -.07, R * .93); head.add(mouth);
  const M = {};
  { // lèvres fermées
    const g = new THREE.Group();
    const up = mesh(taperTube(new THREE.CatmullRomCurve3([V(-.024, -.002, -.006), V(-.01, .004, .002), V(0, .002, .004), V(.01, .004, .002), V(.024, -.002, -.006)]), f ? .0044 : .0036, f ? .0044 : .0036, 32, 10), lipM, false);
    const lo = sphere(.017, lipM, 24, 16); lo.scale.set(1.0, f ? .3 : .24, .42); lo.position.set(0, -.008, .0);
    g.add(up, lo); M.neutre = g;
  }
  { // sourire
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([V(-.03, .006, -.008), V(-.016, -.006, .002), V(0, -.01, .005), V(.016, -.006, .002), V(.03, .006, -.008)]);
    g.add(mesh(taperTube(curve, f ? .0056 : .0045, f ? .0056 : .0045, 40, 10), lipM, false));
    M.sourire = g;
  }
  { // grand sourire (bouche ouverte, dents)
    const g = new THREE.Group();
    const cav = new THREE.Mesh(new THREE.SphereGeometry(.03, 32, 16, 0, TAU, Math.PI / 2, Math.PI / 2), inM); cav.scale.set(1.1, .62, .4); g.add(cav);
    const te = mesh(new RoundedBoxGeometry(.05, .011, .006, 2, .003), teethM, false); te.position.set(0, -.0045, .0); g.add(te);
    const rim = mesh(new THREE.TorusGeometry(.03, .004, 8, 40, Math.PI), lipM, false); rim.rotation.z = Math.PI; rim.scale.set(1.1, .62, 1); g.add(rim);
    const top = mesh(taperTube(new THREE.CatmullRomCurve3([V(-.033, .0, -.004), V(0, .004, .006), V(.033, .0, -.004)]), .004, .004, 24, 8), lipM, false); g.add(top);
    M.rire = g;
  }
  { // « oh »
    const g = new THREE.Group();
    const cav = sphere(.013, inM, 20, 14); cav.scale.set(1, 1.2, .5); g.add(cav);
    const rim = mesh(new THREE.TorusGeometry(.0135, .0048, 10, 32), lipM, false); rim.scale.set(1, 1.2, 1); g.add(rim);
    M.oh = g;
  }
  { // moue agacée
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([V(-.022, -.006, -.006), V(-.01, .001, .003), V(0, .002, .004), V(.01, .001, .003), V(.022, -.006, -.006)]);
    g.add(mesh(taperTube(curve, f ? .0055 : .0042, f ? .0055 : .0042, 32, 10), lipM, false));
    M.moue = g;
  }
  Object.values(M).forEach(m => { m.visible = false; mouth.add(m); });

  // cheveux
  const hair = new THREE.Group(); head.add(hair);
  const cap = mesh(new THREE.SphereGeometry(R * (f ? 1.065 : 1.04), 56, 28, 0, TAU, 0, Math.PI * (f ? .46 : .36)), hairM); cap.scale.set(1.02, 1.1, 1.04); cap.rotation.x = -.38; cap.position.set(0, .006, -.008); hair.add(cap);
  const back = mesh(new THREE.SphereGeometry(R * (f ? 1.05 : 1.03), 48, 24, 0, TAU, 0, Math.PI * (f ? .66 : .5)), hairM); back.rotation.x = -1.5; back.scale.set(1.02, 1.06, 1.04); hair.add(back);
  const locks = new THREE.Group(); hair.add(locks);
  if (f) {
    // raie sur le côté, mèches qui encadrent le visage, longueurs ondulées jusqu'aux épaules
    const part = V(.035, R * 1.06, .03);
    for (let i = 0; i < 5; i++) { // frange balayée
      const a = i / 4, side = -1;
      const p1 = part.clone().add(V(-.01 * i, 0, .01));
      const c = new THREE.CatmullRomCurve3([p1, V(mix(-.02, -.09, a), R * .98, R * .62), V(mix(-.075, -.128, a), R * .45, R * .66), V(mix(-.1, -.135, a), -.02, R * .5 - a * .02), V(mix(-.11, -.14, a), -.12, R * .3)]);
      locks.add(mesh(taperTube(c, .026 - a * .004, .008, 48, 12, .55), hairM));
    }
    for (let i = 0; i < 3; i++) { // côté droit (derrière l'oreille)
      const c = new THREE.CatmullRomCurve3([part.clone().add(V(.01 * i, 0, -.005)), V(.08 + i * .01, R * .9, R * .45), V(.128, R * .3, R * .4), V(.138, -.05, R * .2), V(.13, -.16, R * .1)]);
      locks.add(mesh(taperTube(c, .024, .008, 48, 12, .55), hairM));
    }
    for (let i = 0; i < 13; i++) { // longueurs dans le dos
      const a = (i / 12) * Math.PI * 1.25 - Math.PI * .125 + Math.PI / 2 + Math.PI * .0; // derrière, de gauche à droite
      const ang = Math.PI * .1 + (i / 12) * Math.PI * .8; // 0 = côté +x
      const sx = Math.cos(ang), sz = -Math.sin(ang);
      const wv = (i % 2 ? 1 : -1) * .012;
      const c = new THREE.CatmullRomCurve3([V(sx * .04, R * 1.05, sz * .04), V(sx * R * .95, R * .6, sz * R * .95), V(sx * R * 1.12, 0, sz * R * 1.1), V(sx * R * 1.15 + wv, -.12, sz * R * 1.05), V(sx * R * 1.1 - wv, -.22, sz * R * .95), V(sx * R * 1.05 + wv, -.3, sz * R * .85)]);
      locks.add(mesh(taperTube(c, .032, .01, 56, 12, .55), hairM));
    }
  } else {
    // homme : coupe courte texturée avec houppe
    [[0, .9, .55, .055, -.5], [-.04, .95, .4, .05, -.35], [.045, .93, .42, .048, -.4], [0, 1.0, .1, .06, -.1], [-.06, .85, .2, .045, .1], [.065, .85, .2, .045, .1]].forEach(([x, y, z, r, rx]) => {
      const q = sphere(r, hairM, 32, 20); q.scale.set(1.7, .62, 1.15); q.position.set(x, R * y, R * z); q.rotation.set(rx, 0, x * 3); hair.add(q);
    });
  }

  // bras
  const AO = f ? { shX: .165, shY: 1.36 * H, rU: .045, rF: .04, lA: .265, lB: .25, hand: .92, nails: O.ongles }
               : { shX: .2, shY: 1.39 * H, rU: .055, rF: .048, lA: .28, lB: .265, hand: 1.0, nails: null };
  AO.shY = f ? 1.355 : 1.4;
  const armL = makeArm(1, coat, coat2, skinFlat, AO), armR = makeArm(-1, coat, coat2, skinFlat, AO);
  body.add(armL.sh, armR.sh);
  // épaulettes arrondies
  [-1, 1].forEach(s => { const sp = sphere(AO.rU * 1.25, coat, 24, 16); sp.position.set(s * AO.shX, AO.shY - .01, -.005); body.add(sp); });

  const P = { root, body, legs, neckG, head, hair, locks, eyes, mouth: M, armL, armR, f, R, coatM };
  setFace(P, 'neutre');
  return P;
}

// expressions : ouverture des yeux, sourcils, bouche
const FACES = {
  neutre: { lid: .8, by: 0, ba: 0, m: 'neutre' },
  sourire: { lid: .72, by: .004, ba: -.05, m: 'sourire' },
  rire: { lid: .72, by: .008, ba: -.1, m: 'rire' },
  oh: { lid: 1, by: .012, ba: -.18, m: 'oh' },
  agace: { lid: .55, by: -.006, ba: .3, m: 'moue' },
  fatigue: { lid: .42, by: -.002, ba: -.15, m: 'moue' },
  malice: { lid: .6, by: .006, ba: .12, m: 'sourire' },
};
export function setFace(P, f, blink = 0) {
  const F = FACES[f] || FACES.neutre;
  const lid = F.lid * (1 - blink);
  P.eyes.forEach(e => {
    e.lid.rotation.x = .55 - lid * 1.3;
    e.bg.position.y = .066 + F.by + (1 - lid) * -.003;
    e.bg.rotation.z = e.s * -F.ba;
  });
  Object.entries(P.mouth).forEach(([n, m]) => { m.visible = n === F.m; });
}
export function lookAt(P, x, y) { P.eyes.forEach(e => e.look.rotation.set(-y, x, 0)); }
export const blinkAt = (t, at) => { const x = Math.abs(t - at); return x < .08 ? 1 - x / .08 : 0; };

// pose de repos (bras le long du corps), respiration
export function repos(P, t) {
  P.body.position.y = 0; P.body.rotation.set(0, 0, 0);
  const b = Math.sin(t * 2.1) * .004;
  P.neckG.rotation.set(0, 0, Math.sin(t * .9) * .02); P.head.rotation.set(0, 0, 0);
  P.locks.rotation.set(Math.sin(t * 1.3) * .015, 0, Math.sin(t * 1.1) * .01);
  P.legs.forEach(l => { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); l.ank.rotation.set(0, 0, 0); });
  P.root.updateMatrixWorld(true);
  const w = P.root.matrixWorld;
  const L = V(.24, .9 + b, .03).applyMatrix4(w), Rr = V(-.24, .9 - b, .03).applyMatrix4(w);
  const q = P.root.getWorldQuaternion(new THREE.Quaternion());
  solveArm(P.armL, L, V(.5, 1.0, -.6).applyMatrix4(w), handQuat(V(0, -1, .05).applyQuaternion(q), V(-1, 0, 0).applyQuaternion(q)));
  solveArm(P.armR, Rr, V(-.5, 1.0, -.6).applyMatrix4(w), handQuat(V(0, -1, .05).applyQuaternion(q), V(1, 0, 0).applyQuaternion(q)));
  ['armL', 'armR'].forEach(a => poseHand(P[a].hand, .25, .25));
}
// marche : phase en cycles ; renvoie le déplacement avant conseillé (m par cycle ≈ 1.3)
export function marche(P, phase, amp = 1) {
  const ph = phase * TAU;
  P.legs.forEach((l, i) => {
    const p = ph + (i ? Math.PI : 0);
    l.hip.rotation.x = -Math.sin(p) * .38 * amp;
    l.knee.rotation.x = Math.max(0, Math.sin(p - 1.2)) * .75 * amp;
    l.ank.rotation.x = Math.sin(p - .6) * .15 * amp;
  });
  P.body.position.y = Math.abs(Math.cos(ph)) * .018 * amp - .012 * amp;
  P.body.rotation.y = Math.sin(ph) * .05 * amp;
  P.body.rotation.z = Math.sin(ph) * .015 * amp;
  P.locks.rotation.x = Math.sin(ph * 2) * .03 * amp;
}
