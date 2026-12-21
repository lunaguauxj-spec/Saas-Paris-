// Avatars réalistes : personnages Mixamo (maillage scanné, textures PBR, squelette mixamorig) + animations en
// capture de mouvement, reciblées par nom d'os. Par-dessus l'animation : IK des bras (tenir un objet), regard,
// fermeture des doigts. Personnages fictifs, jamais présentés comme de vrais clients.
// Fichiers : 3d/assets/char/*.glb et 3d/assets/anim/*.glb (non versionnés, voir 3d/assets/telecharger.sh).
import { THREE } from './moteur.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader(), _glb = {};
const glb = p => (_glb[p] ??= loader.loadAsync(p));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const wp = o => o.getWorldPosition(new THREE.Vector3());
const wq = o => o.getWorldQuaternion(new THREE.Quaternion());

// Teintes de tenue : remplace la couleur d'un vêtement (le motif / les plis de la texture restent)
function teinter(mt, c) {
  if (!mt.map) { mt.color.set(c); return; }
  // texture en niveaux de gris pour garder les plis, puis couleur
  const img = mt.map.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const x = cv.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data;
  let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11;
  const m = s / (p.length / 4) || 1;
  for (let i = 0; i < p.length; i += 4) { const l = Math.min(255, (p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11) / m * 190); p[i] = p[i + 1] = p[i + 2] = l; }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = mt.map.flipY; t.anisotropy = 8;
  mt.map = t; mt.color.set(c);
}

export async function chargerHumain(nom, { tenue = {}, peau = null } = {}) {
  const g = await glb(`3d/assets/char/${nom}.glb`);
  const root = skClone(g.scene);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    // cheveux : pas d'ombre portée sur eux-mêmes (sinon gros carrés d'ombre visibles en gros plan)
    if (/hair|lash|brow/i.test(o.name)) o.receiveShadow = false;
    // cheveux ras / cils collés à la peau : toujours dessinés après le corps (sinon la peau les recouvre selon l'ordre des matériaux)
    if (/hair|lash|brow/i.test(o.name)) o.renderOrder = 1;
    // cheveux en « cartes » plates : chaque carte était éclairée différemment (gros pavés visibles).
    // normales recalculées depuis le centre du crâne → éclairage continu sur toute la chevelure
    if (/hair/i.test(o.name)) {
      const g = o.geometry = o.geometry.clone(); g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3());
      c.y -= (bb.max.y - bb.min.y) * .25;
      const pa = g.attributes.position, nr = new Float32Array(pa.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).sub(c).normalize(); nr[i * 3] = v.x; nr[i * 3 + 1] = v.y; nr[i * 3 + 2] = v.z; }
      g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    }
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const mats = src.map(m => m.clone());
    for (const mt of mats) {
      // le nom du maillage décide (plusieurs maillages partagent souvent le matériau « body »)
      const n = (/hair|lash|brow|body|face|eye|skin|shirt|suit|pant|cloth|heel|sneak|sock|zip|top|jacket|coat|dress/i.test(o.name) ? o.name : mt.name).toLowerCase();
      mt.metalness = 0; mt.metalnessMap = null;
      // textures lissées (certains fichiers imposent un filtrage « au plus proche » : carrés visibles en gros plan)
      for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'alphaMap', 'emissiveMap']) { const t = mt[k]; if (t) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; } }
      if (/hair|lash|brow/.test(n)) { mt.opacity = 1; mt.transparent = false; mt.alphaTest = .5; mt.alphaToCoverage = false; mt.side = THREE.DoubleSide; mt.roughness = .78; mt.roughnessMap = null; mt.envMapIntensity = .35; mt.normalMap = null; }
      else if (/body|face|skin|eye/.test(n)) { mt.roughnessMap = null; mt.roughness = .52; if (peau) mt.color.set(peau); }
      else { mt.roughnessMap = null; mt.roughness = .92; mt.envMapIntensity = .5; if (mt.normalScale) mt.normalScale.setScalar(.6); }
      for (const [re, c] of Object.entries(tenue)) if (new RegExp(re, 'i').test(o.name)) teinter(mt, c);
      mt.needsUpdate = true;
    }
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
  const H = new THREE.Group(); H.add(root); H.name = 'humain-' + nom;
  const B = {}; let pre = 'mixamorig';
  root.traverse(o => { if (o.isBone) { const m = o.name.match(/^(mixamorig\d*)(.*)$/); if (m) { pre = m[1]; B[m[2]] = o; } } });
  H.os = B; H.updateMatrixWorld(true);

  // repères de repos (pose de liaison) : axes de la main et des doigts, avant de la tête
  const rest = {};
  for (const S of ['Right', 'Left']) {
    const h = B[S + 'Hand'], inv = wq(h).invert();
    const f = wp(B[S + 'HandMiddle1']).sub(wp(h)).applyQuaternion(inv).normalize();
    const lat = wp(B[S + 'HandIndex1']).sub(wp(B[S + 'HandPinky1'])).applyQuaternion(inv).normalize();
    const n = new THREE.Vector3().crossVectors(f, lat).normalize(); // normale de la paume (signe vérifié par côté)
    const latO = new THREE.Vector3().crossVectors(n, f).normalize();
    // en pose T la paume regarde vers le bas : on oriente n vers -Y monde
    const nW = n.clone().applyQuaternion(wq(h)); if (nW.y > 0) n.negate();
    const latF = new THREE.Vector3().crossVectors(n, f).normalize();
    rest[S] = { basis: new THREE.Matrix4().makeBasis(f, latF, n), latW: wp(B[S + 'HandIndex1']).sub(wp(B[S + 'HandPinky1'])).normalize(), latO };
    // axe de flexion de chaque phalange, exprimé dans le repère local de l'os
    rest[S].doigts = [];
    for (const d of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 3; i++) {
      const b = B[S + 'Hand' + d + i]; if (!b) continue;
      const nWorld = n.clone().applyQuaternion(wq(h)), fWorld = f.clone().applyQuaternion(wq(h));
      const axeW = new THREE.Vector3().crossVectors(fWorld, nWorld).normalize(); // flexion : les doigts vont vers la paume
      rest[S].doigts.push({ b, d, axe: axeW.applyQuaternion(wq(b).invert()).normalize() });
    }
  }
  { const h = B.Head; rest.avantTete = V(0, 0, 1).applyQuaternion(wq(h).invert()).normalize(); }

  const mixer = new THREE.AnimationMixer(root), clips = {};
  H.charger = async (...noms) => {
    for (const nm of noms) {
      if (clips[nm]) continue;
      const A = await glb(`3d/assets/anim/${nm}.glb`); const c = A.animations[0].clone();
      c.tracks = c.tracks.filter(tr => !/HeadTop_End|_End\./.test(tr.name));
      c.tracks.forEach(tr => {
        tr.name = tr.name.replace(/^mixamorig\d*/, pre);
        if (tr.name.endsWith('Hips.position')) { // animation sur place : on retire l'avancée (x/z), on garde le balancement
          const v = tr.values, n = v.length / 3, x0 = v[0], z0 = v[2], x1 = v[v.length - 3], z1 = v[v.length - 1];
          c.userData = { avance: (z1 - z0) / Math.max(c.duration, 1e-3) }; // vitesse d'avance (unités de l'os parent)
          for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0; v[i * 3] -= x0 + (x1 - x0) * k; v[i * 3 + 2] -= z0 + (z1 - z0) * k; }
        }
      });
      clips[nm] = c;
    }
  };
  H.duree = nm => clips[nm].duration;
  // vitesse de marche réelle du clip, en m/s (pour que les pieds ne glissent pas)
  H.vitesse = nm => { const sc = B.Hips.parent.getWorldScale(new THREE.Vector3()).z / H.getWorldScale(new THREE.Vector3()).z; return Math.abs((clips[nm].userData?.avance || 0) * sc); };
  // poser([[clip, temps, poids], ...]) : temps en secondes (bouclé), poids pour mélanger deux clips
  H.poser = (liste) => {
    mixer.stopAllAction();
    for (const [nm, t, w = 1] of liste) {
      const c = clips[nm]; if (!c) throw new Error('clip non chargé : ' + nm);
      const a = mixer.clipAction(c); a.reset(); a.enabled = true; a.setEffectiveWeight(w); a.play();
      a.time = c.duration > 0 ? ((t % c.duration) + c.duration) % c.duration : 0;
    }
    mixer.update(0); H.updateMatrixWorld(true);
  };

  // tourner un os pour que la direction monde « de » devienne « vers » (rotation minimale)
  function orienter(os, de, vers, k = 1) {
    const q = new THREE.Quaternion().setFromUnitVectors(de.clone().normalize(), vers.clone().normalize());
    if (k < 1) q.slerp(new THREE.Quaternion(), 1 - k);
    const pq = wq(os.parent), bq = wq(os);
    os.quaternion.copy(pq.invert().multiply(q.multiply(bq))); os.updateMatrixWorld(true);
  }
  // IK deux os : la main (poignet) va en « cible », le coude part vers « pole » ; orientation de main optionnelle
  H.bras = (S, cible, pole, { doigts = null, paume = null, k = 1 } = {}) => {
    const a = B[S + 'Arm'], b = B[S + 'ForeArm'], c = B[S + 'Hand'];
    H.updateMatrixWorld(true);
    const A = wp(a), Bp = wp(b), C = wp(c), la = A.distanceTo(Bp), lb = Bp.distanceTo(C);
    const tgt = cible.clone(); if (k < 1) tgt.lerp(C, 1 - k);
    const dir = tgt.clone().sub(A); const d = THREE.MathUtils.clamp(dir.length(), .02, la + lb - .002); dir.normalize();
    const pv = pole.clone().sub(A); pv.sub(dir.clone().multiplyScalar(pv.dot(dir))).normalize();
    const cosA = THREE.MathUtils.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1), sa = Math.sqrt(1 - cosA * cosA);
    const coude = A.clone().add(dir.clone().multiplyScalar(cosA * la)).add(pv.multiplyScalar(sa * la));
    orienter(a, Bp.clone().sub(A), coude.clone().sub(A));
    const B2 = wp(b), C2 = wp(c); orienter(b, C2.clone().sub(B2), A.clone().add(dir.clone().multiplyScalar(d)).sub(B2));
    if (doigts && paume) H.main(S, doigts, paume);
  };
  // orientation monde de la main : direction des doigts + normale de la paume
  H.main = (S, doigts, paume) => {
    const c = B[S + 'Hand'], f = doigts.clone().normalize(), n = paume.clone().sub(f.clone().multiplyScalar(paume.dot(f))).normalize();
    const lat = new THREE.Vector3().crossVectors(n, f).normalize();
    const Mw = new THREE.Matrix4().makeBasis(f, lat, n), Ml = rest[S].basis.clone().invert();
    const qW = new THREE.Quaternion().setFromRotationMatrix(Mw.multiply(Ml));
    c.quaternion.copy(wq(c.parent).invert().multiply(qW)); c.updateMatrixWorld(true);
  };
  // fermeture des doigts (0 = ouverte, 1 = poing) ; pouce à part
  H.doigts = (S, f = .5, pouce = .4) => {
    for (const { b, d, axe } of rest[S].doigts) {
      const ang = (d === 'Thumb' ? pouce * .6 : f * (b.name.endsWith('1') ? 1.1 : 1.3)) * (S === 'Left' ? 1 : 1);
      b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axe, ang));
    }
    H.updateMatrixWorld(true);
  };
  // regard vers un point monde (cou 35 %, tête 65 %)
  H.regard = (cible, k = 1) => {
    for (const [os, part] of [[B.Neck, .35], [B.Head, 1]]) {
      H.updateMatrixWorld(true);
      const av = rest.avantTete.clone().applyQuaternion(wq(B.Head));
      const vers = cible.clone().sub(wp(B.Head)).normalize();
      orienter(os, av, vers, part * k * (os === B.Neck ? 1 : .65 / (1 - .35 * k + 1e-6) * .65));
    }
  };
  // matrice monde de la main + point de prise au creux de la paume
  H.prise = (S, dec = V(0, .085, .03)) => { const c = B[S + 'Hand']; c.updateMatrixWorld(true); return { m: c.matrixWorld.clone(), p: dec.clone().applyMatrix4(c.matrixWorld), q: wq(c) }; };
  // repère monde réel de la main après pose : poignet o, direction des doigts f, latéral lat, normale sortant de la paume n
  H.repere = S => {
    const h = B[S + 'Hand']; h.updateMatrixWorld(true); const q = wq(h), bs = rest[S].basis;
    const ax = i => new THREE.Vector3().setFromMatrixColumn(bs, i).applyQuaternion(q).normalize();
    return { o: wp(h), f: ax(0), lat: ax(1), n: ax(2) };
  };
  H.point = nm => wp(B[nm]);
  return H;
}
