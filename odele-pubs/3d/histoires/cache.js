// « Article caché » : le produit reste caché sous quelque chose de propre jusqu'à la révélation.
// Quatre caches au choix : drap de satin, boîte rigide à ruban, cloche en verre fumé, housse en coton à cordon.
// Plans : « <cache>~<k> », k de 0 (caché) à 1 (révélé), ex. « drap~0 », « boite~.5 » ; sans k : suit le temps du plan.
import { THREE, V, P, E, mix, clamp, srnd, mesh, creerRendu, polices } from '../moteur.js';
import { prepSacBoitePhoto, makeSacBoite } from '../objets.js';
import { makeStudio } from '../decors.js';

const SW = .2, SH = .255, SD = .072; // encombrement du sac boîte (anse comprise)

// ---------- drap de satin : disque de tissu posé sur le sac, retombe en plis jusqu'au socle
function makeDrap(couleur = '#efe3cf') {
  const mat = new THREE.MeshPhysicalMaterial({ color: couleur, roughness: .38, sheen: 1, sheenColor: '#fff6e8', sheenRoughness: .35, clearcoat: .15, side: THREE.DoubleSide });
  const NR = 90, NT = 220, geo = new THREE.BufferGeometry();
  const pos = new Float32Array((NR + 1) * (NT + 1) * 3), idx = [];
  for (let i = 0; i < NR; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + NT + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const m = mesh(geo, mat); const g = new THREE.Group(); g.add(m);
  const rnd = srnd(31); const ph = Array.from({ length: 6 }, () => rnd() * 6.28);
  g.poser = (k, sol) => {
    // k : 0 posé, 1 retiré (le drap glisse vers la droite et s'envole)
    const top = sol + SH + .012, demi = [SW / 2 + .02, SD / 2 + .02], chute = top - sol, Rtot = .62;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NT; j++) {
      const r = i / NR * Rtot, th = j / NT * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      // bord du « plateau » (rectangle arrondi) dans la direction th
      const ex = demi[0] / Math.max(Math.abs(c), 1e-3), ez = demi[1] / Math.max(Math.abs(s), 1e-3), e = Math.min(ex, ez);
      const r0 = e * .92; let x, y, z;
      // dessus : bombé par l'anse au centre
      if (r <= r0) { const u = r / r0; x = c * r; z = s * r; y = top - u * u * .07 + Math.exp(-Math.pow(x / .08, 2)) * .0 ; }
      else {
        const L = r - r0; // longueur qui pend
        const pli = (Math.sin(th * 7 + ph[0]) * .6 + Math.sin(th * 13 + ph[1]) * .3 + Math.sin(th * 3 + ph[2]) * .5);
        const ouv = .015 + Math.min(L, chute) * (.18 + .1 * pli);
        const yy = top - .07 - Math.min(L, chute) * .97;
        const sur = Math.max(0, L - chute); // tissu posé sur le socle
        x = c * (r0 + ouv + sur); z = s * (r0 + ouv + sur); y = Math.max(sol + .002, yy) + (sur > 0 ? Math.abs(Math.sin(th * 9 + ph[3])) * .006 : 0);
        x += Math.sin(th * 21 + L * 30) * .004; z += Math.cos(th * 17 + L * 25) * .004;
      }
      // retrait : tiré vers la droite et vers le haut, le tissu se tend dans la direction du geste
      if (k > 0) {
        const kk = E.inOut(k), tir = Math.max(0, c) * .5 + .5;
        x += kk * (.55 + .25 * tir); y += kk * (.25 + .2 * (1 - tir)) * Math.sin(kk * Math.PI * .9 + .3); z += kk * .05 * s;
      }
      const n = (i * (NT + 1) + j) * 3; pos[n] = x; pos[n + 1] = y; pos[n + 2] = z;
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  };
  return g;
}

// ---------- boîte rigide crème, ruban satin et nœud, papier de soie
function makeBoite(couleur = '#efe6d8', ruban = '#1d1b19') {
  const g = new THREE.Group();
  const carton = new THREE.MeshStandardMaterial({ color: couleur, roughness: .7 });
  const rub = new THREE.MeshPhysicalMaterial({ color: ruban, roughness: .3, sheen: 1, sheenColor: '#6a625a', clearcoat: .3 });
  const W = .34, D = .17, H = .29, HL = .06;
  const fond = new THREE.Group(); g.add(fond);
  const ep = .006; // parois
  [[W, ep, D, 0, ep / 2, 0], [W, H, ep, 0, H / 2, D / 2 - ep / 2], [W, H, ep, 0, H / 2, -D / 2 + ep / 2], [ep, H, D, W / 2 - ep / 2, H / 2, 0], [ep, H, D, -W / 2 + ep / 2, H / 2, 0]]
    .forEach(([w, h, d, x, y, z]) => { const m = mesh(new THREE.BoxGeometry(w, h, d), carton); m.position.set(x, y, z); fond.add(m); });
  // papier de soie : deux pans froissés qui se rabattent
  const soieM = new THREE.MeshStandardMaterial({ color: '#f7f1e8', roughness: .9, side: THREE.DoubleSide });
  const pans = [-1, 1].map(sg => {
    const geo = new THREE.PlaneGeometry(W * .62, D * 1.1, 30, 16); const pa = geo.attributes.position; const r = srnd(sg > 0 ? 5 : 9);
    for (let i = 0; i < pa.count; i++) pa.setZ(i, (r() - .5) * .006 + Math.sin(pa.getX(i) * 80 + pa.getY(i) * 40) * .003);
    geo.computeVertexNormals();
    const piv = new THREE.Group(); piv.position.set(sg * (W / 2 - ep), H - .01, 0); fond.add(piv);
    const m = mesh(geo, soieM, false); m.rotation.x = -Math.PI / 2; m.position.x = -sg * W * .31; piv.add(m); piv.sg = sg; return piv;
  });
  const couv = new THREE.Group(); g.add(couv);
  const cm = mesh(new THREE.BoxGeometry(W + .008, HL, D + .008), carton); cm.position.y = HL / 2; couv.add(cm);
  // ruban : en croix sur le couvercle et sur les flancs + nœud
  const bandes = [[W + .012, .004, .03, 0, HL + .001, 0], [.03, .004, D + .012, 0, HL + .001, 0], [.03, HL + .002, .004, 0, HL / 2, D / 2 + .005], [.03, HL + .002, .004, 0, HL / 2, -D / 2 - .005], [.004, HL + .002, .03, W / 2 + .005, HL / 2, 0], [.004, HL + .002, .03, -W / 2 - .005, HL / 2, 0]];
  bandes.forEach(([w, h, d, x, y, z]) => { const m = mesh(new THREE.BoxGeometry(w, h, d), rub); m.position.set(x, y, z); couv.add(m); });
  const bas = [[.03, H, .004, 0, H / 2, D / 2 + .003], [.004, H, .03, W / 2 + .003, H / 2, 0], [.004, H, .03, -W / 2 - .003, H / 2, 0]].map(([w, h, d, x, y, z]) => { const m = mesh(new THREE.BoxGeometry(w, h, d), rub); m.position.set(x, y, z); fond.add(m); return m; });
  const noeud = new THREE.Group(); noeud.position.y = HL + .012; couv.add(noeud);
  [-1, 1].forEach(sg => { const b = mesh(new THREE.TorusGeometry(.028, .007, 12, 40), rub); b.scale.set(1.25, .8, .45); b.position.x = sg * .03; b.rotation.set(Math.PI / 2 * .25, 0, sg * .25); noeud.add(b);
    const q = mesh(new THREE.BoxGeometry(.016, .002, .07), rub); q.position.set(sg * .015, -.008, .03); q.rotation.set(0, sg * .5, 0); noeud.add(q); });
  noeud.add(mesh(new THREE.SphereGeometry(.011, 16, 12), rub));
  g.H = H; g.W = W; g.D = D;
  g.poser = (k) => {
    // 0 fermé · .35 ruban tiré · .7 couvercle soulevé · 1 papier ouvert
    const kr = E.inOut(P(k, 0, .3)), kc = E.inOut(P(k, .25, .7)), ks = E.out(P(k, .6, 1));
    noeud.visible = kr < .98; noeud.position.x = kr * .25; noeud.position.y = HL + .012 + kr * .08;
    bandes.forEach((_, i) => couv.children[1 + i].visible = kr < .5); bas.forEach(b => b.visible = kr < .5);
    couv.position.set(kc * .05, H + kc * .2, -kc * .12); couv.rotation.set(-kc * .9, 0, kc * .15);
    pans.forEach(p => p.rotation.z = p.sg * -ks * 1.9);
  };
  return g;
}

// ---------- cloche en verre fumé sur plateau
function makeCloche() {
  const g = new THREE.Group();
  const prof = []; const R = .2, Hc = .34;
  for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI / 2; prof.push(new THREE.Vector2(R * Math.cos(a) * .98 + .002, Hc - R * .55 + Math.sin(a) * R * .55)); }
  prof.unshift(new THREE.Vector2(R, 0)); prof.reverse();
  const verre = new THREE.MeshPhysicalMaterial({ color: '#2b2725', metalness: 0, roughness: .06, transparent: true, opacity: .94, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const cl = mesh(new THREE.LatheGeometry(prof, 96), verre, false); g.add(cl);
  const bouton = mesh(new THREE.SphereGeometry(.022, 24, 16), new THREE.MeshStandardMaterial({ color: '#d8ad5a', metalness: 1, roughness: .2 })); bouton.position.y = Hc + .015; g.add(bouton);
  g.poser = (k) => { const kk = E.inOut(k); g.position.y = kk * .45; g.rotation.z = kk * .12; g.position.x = kk * .1; };
  return g;
}

// ---------- housse en coton à cordon, qui glisse vers le bas
function makeHousse(couleur = '#e4d7c0') {
  const g = new THREE.Group();
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 2) { x.fillStyle = `rgba(${i % 4 ? 255 : 0},${i % 4 ? 255 : 0},${i % 4 ? 255 : 0},.08)`; x.fillRect(i, 0, 1, 256); x.fillRect(0, i, 256, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t; })();
  const mat = new THREE.MeshPhysicalMaterial({ color: couleur, roughness: .95, sheen: .6, sheenColor: '#ffffff', sheenRoughness: .8, bumpMap: tex, bumpScale: .6, side: THREE.DoubleSide });
  const NU = 160, NV = 90; const geo = new THREE.BufferGeometry(); const pos = new Float32Array((NU + 1) * (NV + 1) * 3), uv = new Float32Array((NU + 1) * (NV + 1) * 2), idx = [];
  for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = v * (NU + 1) + u, b = a + NU + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) { const n = (v * (NU + 1) + u) * 2; uv[n] = u / NU * 2; uv[n + 1] = v / NV; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const m = mesh(geo, mat); g.add(m);
  const cordM = new THREE.MeshStandardMaterial({ color: '#cbb894', roughness: .9 });
  const cordons = [0, 1].map(() => { const c = mesh(new THREE.TubeGeometry(new THREE.LineCurve3(V(0, 0, 0), V(0, -.1, 0)), 8, .003, 8), cordM); g.add(c); return c; });
  const glands = [0, 1].map(() => { const b = mesh(new THREE.CylinderGeometry(.006, .009, .02, 12), cordM); g.add(b); return b; });
  const rnd = srnd(12); const ph = Array.from({ length: 8 }, () => rnd() * 6.28);
  g.poser = (k) => {
    // k : 0 fermée (col froncé au-dessus de l'anse), 1 descendue en plis au pied du sac
    const kk = E.inOut(k);
    const a = SW / 2 + .035, b = SD / 2 + .04, Hh = SH + .07; // demi-largeurs et hauteur de la housse
    const haut = mix(Hh, .055, kk); // hauteur du bord supérieur
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const th = u / NU * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), t = v / NV;
      // section : rectangle arrondi (superellipse)
      const p = 4, ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / p), ez = Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      let y = t * haut, rx = a, rz = b;
      // fond arrondi
      const fondK = clamp(1 - y / .02); rx *= 1 - fondK * .12; rz *= 1 - fondK * .12;
      // fermée : le haut se fronce en col au-dessus de l'anse
      const col = clamp((y - (SH - .03)) / .06) * (1 - kk);
      rx = mix(rx, .018, col); rz = mix(rz, .014, col);
      // plis : verticaux près du col, tassés en bas quand elle descend
      const fr = col * (.006 * Math.sin(th * 26 + ph[0]) + .004 * Math.sin(th * 41 + ph[1]));
      const tasse = kk * (.02 * Math.sin(t * 30 + th * 3 + ph[2]) + .012 * Math.sin(t * 53 + th * 7 + ph[3]) + .02);
      const doux = .003 * Math.sin(th * 5 + y * 40 + ph[4]) + .002 * Math.sin(th * 11 + ph[5]);
      const off = 1 + (fr + tasse + doux) / Math.max(rx, rz) + kk * .12 * Math.sin(t * Math.PI);
      const n = (v * (NU + 1) + u) * 3; pos[n] = ex * rx * off; pos[n + 1] = y + kk * Math.max(0, Math.sin(t * 25 + th * 2)) * .006; pos[n + 2] = ez * rz * off;
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    // cordons : sortent du col (fermée) ou du bord tombé (ouverte)
    cordons.forEach((c, i) => {
      const sg = i ? 1 : -1, y0 = mix(Hh - .03, haut - .005, kk), x0 = sg * mix(.015, a * .8, kk);
      const crv = new THREE.CatmullRomCurve3([V(x0, y0, .015), V(x0 + sg * .03, y0 - .03, .04), V(x0 + sg * .045, y0 - mix(.11, .02, kk), .05)]);
      c.geometry.dispose(); c.geometry = new THREE.TubeGeometry(crv, 24, .003, 8); glands[i].position.copy(crv.getPoint(1)).add(V(0, -.008, 0));
    });
  };
  return g;
}

export async function init(canvas) {
  await polices(); await prepSacBoitePhoto();
  const R = creerRendu(canvas);
  const S = makeStudio(R, '#e7dccd'); S.socle2.visible = false;
  S.socle.scale.set(1.1, 1, 1.1);
  const sol = .12;
  const sac = makeSacBoite('noir'); sac.g.position.set(0, sol, 0); sac.chaine('table'); S.scene.add(sac.g);
  const caches = { drap: makeDrap(), boite: makeBoite(), cloche: makeCloche(), housse: makeHousse() };
  Object.values(caches).forEach(c => { S.scene.add(c); c.visible = false; });
  caches.drap.position.y = 0; caches.boite.position.y = sol; caches.cloche.position.y = sol; caches.housse.position.y = sol;
  const plans = {};
  for (const nom of Object.keys(caches)) plans[nom] = (k, lt, t) => {
    Object.values(caches).forEach(c => c.visible = false); const c = caches[nom]; c.visible = true;
    sac.g.position.set(0, sol, 0); sac.g.rotation.set(0, 0, 0); sac.ouvrir(0); sac.chain.visible = k > .5;
    if (nom === 'drap') c.poser(k, sol);
    else if (nom === 'cloche') { c.poser(k); c.position.y += sol; }
    else c.poser(k);
    if (nom === 'boite') { sac.g.position.y = sol + .006; sac.g.rotation.y = 0; sac.g.visible = k > .45; } else sac.g.visible = true;
    // la lumière se « rallume » sur le sac à la révélation
    S.cle.intensity = mix(3, 6, E.inOut(k)); S.contre.intensity = mix(3, 7, E.inOut(k));
    const cam = nom === 'boite' ? V(.3, .72, 1.6) : V(.3, .44, 1.2);
    R.camera(cam, V(0, nom === 'boite' ? .24 : .25, 0), 30, t, { shake: .2, aperture: .004 });
    R.draw(S.scene, { bloom: .2, vig: .3, warm: .6 });
  };
  return { S: R, render(plan, lt, d, t) { const [nom, k] = plan.split('~'); (plans[nom] || plans.drap)(+(k ?? clamp(lt / d)), lt, t); } };
}
