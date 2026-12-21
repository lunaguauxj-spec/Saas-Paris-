// Bouche qui parle pour les avatars humain.js (personnages sans morphs ni os de mâchoire).
// Les lèvres des maillages Mixamo/Fuse sont fendues (deux bords libres superposés) : on fait tourner la lèvre
// inférieure, le menton et la mâchoire autour d'un pivot placé sous l'oreille, dans le vertex shader, avant le
// skinning (espace de liaison). Derrière les lèvres : cavité sombre, dents du haut, dents du bas et langue
// qui suivent la mâchoire. Ouverture pilotée par l'enveloppe de la voix (spec.bouche).
import { THREE, canvasTex } from './moteur.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// bords libres (arêtes d'un seul triangle) regroupés en boucles
function boucles(geo) {
  const I = geo.index.array, E = new Map();
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) {
    const k = a < b ? a * 1e6 + b : b * 1e6 + a; E.set(k, (E.get(k) || 0) + 1);
  }
  const adj = new Map();
  for (const [k, c] of E) if (c === 1) { const a = Math.floor(k / 1e6), b = k % 1e6; (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
  const vu = new Set(), res = [];
  for (const v of adj.keys()) {
    if (vu.has(v)) continue; const pile = [v], c = [];
    while (pile.length) { const x = pile.pop(); if (vu.has(x)) continue; vu.add(x); c.push(x); pile.push(...adj.get(x)); }
    res.push(c);
  }
  return res;
}

export function ajouterBouche(H, { angle = .13, debug = false } = {}) {
  // maillage du visage : celui qui a le plus de sommets pesés sur l'os de la tête
  let face = null, best = 0, hi = -1;
  H.traverse(o => {
    if (!o.isSkinnedMesh || /hair|lash|brow|eye/i.test(o.name)) return;
    const h = o.skeleton.bones.indexOf(H.os.Head); if (h < 0) return;
    const J = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight; let n = 0;
    for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) if (J.getComponent(i, k) === h && W.getComponent(i, k) > .5) n++;
    if (n > best) { best = n; face = o; hi = h; }
  });
  if (!face) throw new Error('bouche : visage introuvable');
  const geo = face.geometry = face.geometry.clone(), P = geo.attributes.position, n = P.count;
  const p = i => V(P.getX(i), P.getY(i), P.getZ(i));
  // point de liaison de la tête (espace du maillage) → sert à trouver le « devant » et la hauteur du visage
  const bindHead = V().applyMatrix4(new THREE.Matrix4().copy(face.skeleton.boneInverses[hi]).invert()).applyMatrix4(new THREE.Matrix4().copy(face.bindMatrix).invert());
  // la fente des lèvres : boucle de bords libres symétrique, la plus en avant, sous le niveau des yeux
  const cand = boucles(geo).map(c => {
    const q = c.map(p); const m = q.reduce((a, b) => a.add(b), V()).multiplyScalar(1 / q.length);
    const xs = q.map(v => v.x), ys = q.map(v => v.y), zs = q.map(v => v.z);
    return { c, m, w: (Math.max(...xs) - Math.min(...xs)) / 2, h: Math.max(...ys) - Math.min(...ys), zmax: Math.max(...zs) };
  }).filter(o => Math.abs(o.m.x) < .006 && o.w > .015 && o.w < .045 && o.h < .012 && o.m.y < bindHead.y + .12 && o.m.y > bindHead.y - .1);
  if (!cand.length) throw new Error('bouche : fente des lèvres introuvable');
  const zf = Math.max(...cand.map(o => o.zmax)), lev = cand.filter(o => o.zmax > zf - .006);
  const my = lev.reduce((a, o) => a + o.m.y, 0) / lev.length, mw = Math.max(...lev.map(o => o.w));
  const seam = new Set(lev.flatMap(o => o.c));
  // côté de chaque sommet de la fente : moyenne des voisins plus bas → lèvre inférieure
  const I = geo.index.array, sy = new Float32Array(n), sn = new Float32Array(n);
  for (let i = 0; i < I.length; i += 3) for (let a = 0; a < 3; a++) { const v = I[i + a]; if (!seam.has(v)) continue; for (let b = 0; b < 3; b++) if (b !== a && !seam.has(I[i + b])) { sy[v] += P.getY(I[i + b]); sn[v]++; } }
  // côté de chaque sommet de la fente : normale vers le haut → lèvre inférieure (sinon voisins plus bas)
  const basSet = new Set();
  const N = geo.attributes.normal;
  for (const v of seam) if (Math.abs(N.getY(v)) > .3 ? N.getY(v) > 0 : sn[v] && sy[v] / sn[v] < P.getY(v)) basSet.add(v);
  const piv = V(0, my + .018, zf - .1);
  // composante connexe des lèvres (contient la fente) : le reste de ce qui est caché derrière les lèvres
  // (bande de dents/gencive du maillage, qui s'étirerait) est replié à l'intérieur de la tête
  const par = new Int32Array(n).map((_, i) => i), rt = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let i = 0; i < I.length; i += 3) { par[rt(I[i])] = rt(I[i + 1]); par[rt(I[i + 1])] = rt(I[i + 2]); }
  let iz = 0; for (let i = 1; i < n; i++) if (P.getZ(i) > P.getZ(iz) && Math.abs(P.getY(i) - my) < .1) iz = i;
  const peau = rt(iz); // composante de la peau du visage (contient le bout du nez)
  const jaw = new Float32Array(n), lip = new Float32Array(n), hide = new Float32Array(n);
  const J = geo.attributes.skinIndex, Wt = geo.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    let wh = 0; for (let k = 0; k < 4; k++) if (J.getComponent(i, k) === hi) wh += Wt.getComponent(i, k);
    if (wh < .05) continue;
    const v = p(i), ax = Math.abs(v.x), dy = my - v.y;
    if (rt(i) !== peau && ax < mw * 1.4 && Math.abs(dy) < .03 && v.z > piv.z) { hide[i] = 1; continue; }
    const bas = seam.has(i) ? basSet.has(i) : dy > 0;
    if (bas) {
      let w = 1 - ss(.034, .068, ax);
      w *= 1 - ss(.075, .12, dy);                        // sous le menton → cou immobile
      w *= ss(piv.z - .005, piv.z + .045, v.z);           // arrière de la tête immobile
      const ramp = ss(0, .028, dy), kx = ss(mw * .55, mw * 1.08, ax);
      w *= (1 - kx) + kx * ramp;                          // commissures et joues : raccord continu
      jaw[i] = w * Math.min(1, wh * 1.2);
    } else if (ax < mw * 1.1 && dy > -.016) {
      lip[i] = (1 - ss(0, .016, -dy)) * (1 - Math.min(1, (ax / mw) ** 2)) * ss(zf - .03, zf - .012, v.z);
    }
  }
  geo.setAttribute('aJaw', new THREE.BufferAttribute(jaw, 1));
  geo.setAttribute('aLip', new THREE.BufferAttribute(lip, 1));
  geo.setAttribute('aHide', new THREE.BufferAttribute(hide, 1));
  const U = { uOuvre: { value: 0 }, uPiv: { value: piv }, uLarge: { value: 0 } };
  const mat = face.material = face.material.clone();
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aJaw; attribute float aLip; attribute float aHide; uniform float uOuvre; uniform vec3 uPiv; uniform float uLarge;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { float a = uOuvre * aJaw, c = cos(a), s = sin(a); objectNormal = vec3(objectNormal.x, c * objectNormal.y - s * objectNormal.z, s * objectNormal.y + c * objectNormal.z); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float a = uOuvre * aJaw, c = cos(a), s = sin(a); vec3 q = transformed - uPiv;
          transformed = uPiv + vec3(q.x * (1. - uLarge * aJaw * .35), c * q.y - s * q.z, s * q.y + c * q.z);
          transformed.y += uOuvre * aLip * .022; transformed.z -= uOuvre * aLip * .01; transformed.x *= 1. - uLarge * aLip * .3; transformed = mix(transformed, uPiv, aHide); }`);
  };
  mat.customProgramCacheKey = () => 'bouche';

  // intérieur de la bouche, en espace de liaison, collé à l'os de la tête
  const G = new THREE.Group(); G.matrixAutoUpdate = false; H.add(G);
  const sombre = new THREE.MeshStandardMaterial({ color: '#3a1412', roughness: .7 });
  // cavité : ellipsoïde vu de l'intérieur seulement (face arrière) → fond sombre derrière les dents, invisible de dehors
  const cav = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), sombre); cav.scale.set(mw * 1.15, .032, .038); cav.position.set(0, my - .008, zf - .046); G.add(cav);
  // dents : rangée d'incisives (joints sombres), assombrie sur les côtés et vers la gencive
  const dentsTex = haut => canvasTex(512, 64, (x, w, h) => {
    x.fillStyle = '#e9e1d3'; x.fillRect(0, 0, w, h);
    const lg = [.5, .62, .78, .92, 1.08]; let u = 0; const bords = [0];
    for (let k = 0; k < 5; k++) { u += lg[4 - k]; bords.unshift(-u); } u = 0; for (let k = 0; k < 5; k++) { u += lg[k]; bords.push(u); }
    const tot = bords[bords.length - 1] - bords[0];
    for (const b of bords) { const X = (b - bords[0]) / tot * w; const g = x.createLinearGradient(X - 4, 0, X + 4, 0); g.addColorStop(0, 'rgba(110,90,75,0)'); g.addColorStop(.5, 'rgba(110,90,75,.28)'); g.addColorStop(1, 'rgba(110,90,75,0)'); x.fillStyle = g; x.fillRect(X - 4, h * .3, 8, h); }
    const gv = x.createLinearGradient(0, 0, 0, h); // gencive / racine plus sombre côté attache, bord libre légèrement translucide
    if (haut) { gv.addColorStop(0, 'rgba(70,25,22,.95)'); gv.addColorStop(.45, 'rgba(90,50,40,.35)'); gv.addColorStop(.8, 'rgba(0,0,0,0)'); gv.addColorStop(1, 'rgba(60,50,45,.4)'); }
    else { gv.addColorStop(0, 'rgba(60,50,45,.35)'); gv.addColorStop(.15, 'rgba(0,0,0,0)'); gv.addColorStop(.75, 'rgba(120,60,50,0)'); gv.addColorStop(1, 'rgba(120,50,45,.7)'); }
    x.fillStyle = gv; x.fillRect(0, 0, w, h);
    const gh = x.createLinearGradient(0, 0, w, 0); gh.addColorStop(0, 'rgba(25,10,10,.95)'); gh.addColorStop(.3, 'rgba(25,10,10,0)'); gh.addColorStop(.7, 'rgba(25,10,10,0)'); gh.addColorStop(1, 'rgba(25,10,10,.95)');
    x.fillStyle = gh; x.fillRect(0, 0, w, h);
  });
  const dentM = new THREE.MeshStandardMaterial({ map: dentsTex(true), roughness: .5, color: '#978d80', envMapIntensity: .3 });
  const dentB = new THREE.MeshStandardMaterial({ map: dentsTex(false), roughness: .55, color: '#7d7469', envMapIntensity: .3 });
  const arc = (r, h, span) => new THREE.CylinderGeometry(r, r, h, 24, 1, true, -span, span * 2);
  const haut = new THREE.Mesh(arc(.03, .011, .62), dentM); haut.position.set(0, my + .0025, zf - .0155 - .03); G.add(haut);
  const mach = new THREE.Group(); mach.position.copy(piv); G.add(mach);
  const bas = new THREE.Mesh(arc(.028, .009, .56), dentB); bas.position.set(0, my - .0075, zf - .0145 - .028).sub(piv); mach.add(bas);
  const langue = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshStandardMaterial({ color: '#8a3a3a', roughness: .6 }));
  langue.scale.set(mw * .7, .006, .022); langue.position.set(0, my - .014, zf - .036).sub(piv); mach.add(langue);
  sombre.side = THREE.BackSide; [cav, haut, bas, langue].forEach(m => { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; });
  if (debug) { const s = new THREE.Mesh(new THREE.SphereGeometry(.004), new THREE.MeshBasicMaterial({ color: 'lime' })); s.position.copy(piv); G.add(s); }

  const head = H.os.Head, tmp = new THREE.Matrix4();
  const B = {
    face, G, mouth: V(0, my, zf), largeur: mw, pivot: piv,
    // o : 0 (fermée) → 1 (grande ouverte) ; l : resserrement des lèvres (« ou », « o »)
    regler(o, l = 0) {
      U.uOuvre.value = angle * o; U.uLarge.value = l; mach.rotation.x = angle * o; mach.updateMatrix();
      H.updateMatrixWorld(true);
      tmp.copy(H.matrixWorld).invert().multiply(head.matrixWorld).multiply(face.skeleton.boneInverses[hi]).multiply(face.bindMatrix);
      G.matrix.copy(tmp); G.matrixWorldNeedsUpdate = true; G.updateMatrixWorld(true);
    },
  };
  return B;
}

// enveloppe de la voix (tableau à `fps` valeurs par seconde, 0..1) → ouverture lissée au temps t
export function ouvertureA(env, fps, t) {
  if (!env || !env.length) return 0;
  const x = t * fps, i = Math.floor(x), k = x - i, g = j => env[Math.max(0, Math.min(env.length - 1, j))] || 0;
  return g(i) * (1 - k) + g(i + 1) * k;
}
