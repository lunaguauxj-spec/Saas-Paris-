// Histoire « coque portefeuille à bandoulière », version avatar réaliste (humain.js, capture de mouvement).
// Marché de Noël : elle sort sans sac, téléphone en bandoulière, carte dans la poche zippée, elle paie au chalet.
// Personnage fictif ; coque d'après img/photos/coque.
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { makeCoque, makeCarte, makeTerminal, makeGobelet, COQUE } from '../objets.js';
import { makeMarche, makeStudio } from '../decors.js';

const PERSO = 'Louise';

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const M = makeMarche(R), St = makeStudio(R, '#efe2d4');
  const L = await chargerHumain(PERSO, {}); await L.charger('Walking', 'Idle', 'Drinking'); M.scene.add(L);
  const ap = new THREE.SpotLight('#ffe9d6', 5, 6, .5, .9, 2); ap.castShadow = false; M.scene.add(ap, ap.target);
  const appoint = (pos, cible, i = 5) => { ap.position.copy(pos); ap.target.position.copy(cible); ap.intensity = i; };
  const C = makeCoque('bordeaux'); M.scene.add(C.g);
  const carte = makeCarte(); M.scene.add(carte);
  const term = makeTerminal(); M.scene.add(term);
  const gob = makeGobelet(); M.scene.add(gob); gob.children[2].material.color.set('#c9c1b4'); gob.children[0].material.color.set('#d8cfc0');
  const cinq = Object.keys(COQUE).map(k => makeCoque(k)); cinq.forEach(c => St.scene.add(c.g));
  St.socle.visible = false; St.socle2.visible = false;

  const calme = t => 3.9 + .14 * Math.sin(t * .8);
  // repère « corps » : position d'un os + décalage exprimé dans l'orientation (lacet) du personnage
  const yaw = () => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), L.rotation.y);
  const pt = (os, x, y, z) => L.point(os).add(V(x, y, z).applyQuaternion(yaw()));
  const RG = { hx: .15, hy: -.03, hz: .15, tilt: -.1 }; // coque à la hanche gauche, devant la cuisse
  if (typeof window !== 'undefined') window.RG = RG;

  // la coque pend à la hanche gauche (à l'envers, mousquetons en haut), sangle en travers du buste jusqu'à l'épaule droite
  function coqueHanche(sw = 0) {
    L.updateMatrixWorld(true);
    C.g.position.copy(pt('Hips', RG.hx, RG.hy, RG.hz));
    C.g.quaternion.copy(yaw()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(RG.tilt + sw * .4, Math.PI - .25, Math.PI + sw * .6)));
    C.g.updateMatrixWorld(true);
    sangle();
  }
  function sangle() {
    const inv = new THREE.Matrix4().copy(C.g.matrixWorld).invert(), loc = p => p.applyMatrix4(inv);
    const [A, B] = C.anchors;
    const pts = [
      pt('Hips', .11, .1, .155), pt('Spine1', .03, .0, .15), pt('Spine2', -.06, .03, .155), pt('RightShoulder', -.06, -.02, .11),
      pt('RightShoulder', -.08, .055, .02), pt('RightShoulder', -.06, .0, -.1), pt('Spine2', .0, -.06, -.135), pt('Spine', .1, .0, -.13),
      pt('Hips', .18, .04, -.06), pt('Hips', .2, .0, .07),
    ].map(loc);
    C.sangle(new THREE.CatmullRomCurve3([A, A.clone().add(V(0, -.03, 0)), ...pts, B.clone().add(V(0, -.03, 0)), B]));
  }
  // bras gauche en marche : balancier réduit et écarté de la hanche, pour que la main ne passe jamais devant la coque
  function brasGauche(ph) {
    const sw = Math.sin(ph);
    L.bras('Left', pt('Hips', .31, -.06, .0 + sw * .05), pt('LeftArm', .35, -.3, -.5), { doigts: V(.05, -1, .1).applyQuaternion(yaw()), paume: V(-1, 0, .1).applyQuaternion(yaw()) });
    L.doigts('Left', .25, .3);
  }
  const vis = o => { [carte, term, gob].forEach(x => x.visible = o.includes(x)); };

  const plans = {
    arrivee(lt, d, t) {
      // grue qui descend au-dessus des chalets ; elle avance vers nous dans l'allée
      const k = clamp(lt / d), v = L.vitesse('Walking') || 1.1; vis([]);
      L.visible = true; L.rotation.set(0, 0, 0); L.position.set(.15, 0, -5.4 + lt * v); L.poser([['Walking', lt]]);
      const ph = lt / L.duree('Walking') * Math.PI * 2; brasGauche(ph); coqueHanche(Math.sin(ph) * .06);
      L.regard(V(.15 + Math.sin(lt * .8) * 1.2, 1.5, L.position.z + 3), .5);
      const z = L.position.z, kc = E.inOut(k);
      appoint(V(.8, 2.2, z + 1.8), L.point('Spine2'), 4);
      R.camera(path([V(-.5, 3.1, z + 3.9), V(-.15, 2.2, z + 3.2), V(.3, 1.5, z + 2.6)], kc), lerp3(V(.1, 1.0, z - 1), L.point('Spine1'), kc), mix(38, 34, kc), t, { shake: .6, aperture: mix(.003, .008, kc) });
      R.draw(M.scene, { bloom: .55, vig: .4 });
    },
    bandouliere(lt, d, t) {
      // travelling bas au ras de la hanche : la coque se balance au rythme des pas
      const v = L.vitesse('Walking') || 1.1; vis([]);
      L.visible = true; L.rotation.set(0, 0, 0); L.position.set(.15, 0, -3.2 + lt * v); L.poser([['Walking', lt + .3]]);
      const ph = (lt + .3) / L.duree('Walking') * Math.PI * 2; brasGauche(ph); coqueHanche(Math.sin(ph) * .07);
      const cp = C.g.position;
      appoint(V(cp.x + 1, cp.y + .6, cp.z + 1), cp, 2.2);
      R.camera(V(cp.x + .12, cp.y + .07, cp.z + .66), V(cp.x - .01, cp.y + .03, cp.z), 30, t, { shake: 1, aperture: .016, maxblur: .02 });
      R.draw(M.scene, { bloom: .5, vig: .45 });
    },
    chocolat(lt, d, t) {
      // devant un chalet : elle boit un chocolat chaud, l'autre main libre ; la coque reste à la hanche
      vis([gob]);
      L.visible = true; L.position.set(-1.25, 0, .4); L.rotation.set(0, Math.PI / 2 + .5, 0);
      L.poser([['Drinking', 1.0 + lt * .9]]);
      const r = L.repere('Left');
      gob.position.copy(r.o).add(r.f.clone().multiplyScalar(.05)).add(r.n.clone().multiplyScalar(.045)).add(V(0, -.06, 0));
      gob.quaternion.identity();
      coqueHanche(0);
      const k = E.inOut(clamp(lt / d)), tgt = pt('Spine2', 0, .05, 0), fwd = V(0, 0, 1).applyQuaternion(yaw());
      appoint(tgt.clone().add(fwd.clone().multiplyScalar(1.2)).add(V(0, .6, 0)), tgt, 1.2);
      R.camera(tgt.clone().add(fwd.clone().multiplyScalar(mix(1.9, 1.65, k))).add(V(0, .12, 0)).add(new THREE.Vector3().crossVectors(V(0, 1, 0), fwd).multiplyScalar(mix(-.3, .1, k))), tgt.clone().add(V(0, -.05, 0)), 34, t, { shake: .8, aperture: .01 });
      R.draw(M.scene, { bloom: .2, vig: .4 });
    },
    zip(lt, d, t) {
      // gros plan sur la coque à sa hanche : la poche zippée s'ouvre, la carte en sort
      vis([carte]);
      L.visible = true; L.position.set(-1.25, 0, .4); L.rotation.set(0, Math.PI / 2 + .2, 0); L.poser([['Idle', calme(t)]]);
      coqueHanche(0);
      C.zip(E.inOut(P(lt, .2, d * .45)));
      const m = C.g.matrixWorld, up = V(0, -1, 0).transformDirection(m), back = V(0, 0, -1).transformDirection(m), side = V(1, 0, 0).transformDirection(m);
      const ck = E.inOut(P(lt, d * .45, d * .95));
      carte.visible = lt > d * .43;
      const c0 = C.g.position.clone().add(up.clone().multiplyScalar(.02)).add(back.clone().multiplyScalar(.006));
      carte.position.copy(c0).add(up.clone().multiplyScalar(ck * .075)).add(back.clone().multiplyScalar(ck * .004));
      carte.quaternion.copy(C.g.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, Math.PI / 2)));
      const cp = C.g.position;
      appoint(cp.clone().add(back.clone().multiplyScalar(1)).add(V(.4, .6, 0)), cp, 1.6);
      R.camera(cp.clone().add(back.clone().multiplyScalar(mix(.66, .58, lt / d))).add(V(0, .05, 0)).add(side.clone().multiplyScalar(.06)), cp.clone().add(up.clone().multiplyScalar(.02)), 30, t, { shake: .6, aperture: .02, maxblur: .02 });
      R.draw(M.scene, { bloom: .4, vig: .45 });
    },
    paye(lt, d, t) {
      // par-dessus son épaule : la carte s'approche du terminal du chalet, « Paiement accepté »
      vis([carte, term]);
      term.position.set(-1.88, 1.17, .42); term.rotation.set(-.3, Math.PI / 2, 0, 'YXZ'); term.ok(lt > d * .55);
      L.visible = true; L.position.set(-1.4, 0, .45); L.rotation.set(0, -Math.PI / 2, 0); L.poser([['Idle', calme(t)]]);
      coqueHanche(0);
      L.updateMatrixWorld(true);
      const k = E.inOut(P(lt, .05, d * .5));
      // main paume vers le terminal, doigts vers le haut ; la carte plaquée contre les doigts, le pouce sur sa tranche
      const main = lerp3(pt('Hips', -.12, .2, .32), V(-1.74, 1.13, .4), k);
      L.bras('Right', main, pt('RightArm', -.4, -.35, -.25), { doigts: V(-.25, 1, -.1), paume: V(-1, .1, .05) });
      L.doigts('Right', window.DF ?? .12, window.DP ?? .35);
      const r = L.repere('Right');
      carte.position.copy(r.o).add(r.f.clone().multiplyScalar(window.CF ?? .1)).add(r.n.clone().multiplyScalar(window.CN ?? .024)).add(r.lat.clone().multiplyScalar(window.CL ?? .005));
      carte.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r.f, r.lat, r.n));
      L.regard(V(-1.88, 1.17, .42), .8);
      appoint(V(-1.0, 1.9, 1.3), V(-1.8, 1.15, .5), 1.5);
      R.camera(window.CAM ? V(...window.CAM) : V(mix(-1.05, -1.15, lt / d), 1.45, mix(-.75, -.7, lt / d)), V(-1.7, 1.15, .4), 34, t, { shake: .8, aperture: .01 });
      R.draw(M.scene, { bloom: .4, vig: .45 });
    },
    cinq(lt, d, t) {
      // les cinq coloris en arc, dos croco vers nous, qui pivotent doucement
      const k = clamp(lt / d);
      cinq.forEach((c, i) => {
        const a = (i - 2) * .25; c.g.position.set((i - 2) * .088, .3 + Math.sin(t * 1.4 + i) * .01 + (i % 2) * .03, -Math.abs(i - 2) * .07);
        c.g.rotation.set(-.05, Math.PI - a * .6 + Math.sin(t + i) * .12 + mix(-.3, .3, E.inOut(k)), (i - 2) * .05); c.sangle(null);
      });
      R.camera(V(mix(-.06, .06, E.inOut(k)), .37, mix(1.95, 1.8, E.inOut(k))), V(0, .31, -.06), 30, t, { shake: .3, aperture: .004 });
      R.draw(St.scene, { bloom: .2, vig: .25, warm: .6 });
    },
  };
  return { S: R, render(plan, lt, d, t) { (plans[plan] || plans.cinq)(lt, d, t); } };
}
