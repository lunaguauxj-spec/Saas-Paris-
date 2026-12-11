// Histoire « coque portefeuille à bandoulière » : marché de Noël, elle sort sans sac ; téléphone en bandoulière,
// carte dans la poche zippée au dos, elle paie au chalet. Avatar fictif, produit d'après img/photos/coque.
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { makePerso, repos, setFace, lookAt, blinkAt, marche, solveArm, handQuat, poseHand } from '../perso.js';
import { makeCoque, makeCarte, makeTerminal, makeGobelet, makeCornet, COQUE } from '../objets.js';
import { makeMarche, makeStudio } from '../decors.js';

const INES = { sexe: 'f', peau: 'mate', cheveux: '#1a110c', meche: '#4a2a18', yeux: ['#5a3a1a', '#3a2210', '#1a0e06'], manteau: '#2f4a3c', manteau2: '#233a2e', col: '#8e2a2c', bas: '#24212a', chaussures: '#2a1a12', ongles: '#8a1a22', levres: '#a8464e' };

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const M = makeMarche(R), St = makeStudio(R, '#efe2d4');
  const L = makePerso(INES); M.scene.add(L.root);
  const C = makeCoque('bordeaux'); M.scene.add(C.g);
  const carte = makeCarte(); M.scene.add(carte);
  const term = makeTerminal(); M.scene.add(term);
  const gob = makeGobelet(), cor = makeCornet(); M.scene.add(gob, cor);
  const cinq = Object.keys(COQUE).map(k => makeCoque(k)); cinq.forEach(c => St.scene.add(c.g));
  St.socle.visible = false; St.socle2.visible = false;

  // la coque pend à la hanche gauche (à l'envers, mousquetons en haut), sangle en travers du buste
  const BOUCLE = [V(.0, 1.2, .165), V(-.11, 1.4, .11), V(-.165, 1.475, 0), V(-.1, 1.38, -.13), V(.06, 1.12, -.15), V(.19, .99, -.06)];
  function coqueHanche(sw = 0) {
    L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
    C.g.position.copy(V(.11, .88, .175).applyMatrix4(w));
    C.g.quaternion.copy(L.root.getWorldQuaternion(new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12 + sw * .5, Math.PI, Math.PI + sw)));
    C.g.updateMatrixWorld(true); sangle(w);
  }
  function sangle(w) {
    const inv = new THREE.Matrix4().copy(C.g.matrixWorld).invert(); const [A, B] = C.anchors;
    const pts = BOUCLE.map(p => p.clone().applyMatrix4(w).applyMatrix4(inv));
    C.sangle(new THREE.CatmullRomCurve3([A, A.clone().add(V(0, -.04, 0)), ...pts.slice(0, 1), ...pts.slice(1), B.clone().add(V(0, -.04, 0)), B]));
  }
  function bras(t, sw = 0) {
    L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
    solveArm(L.armR, V(-.23, .92, .03 - sw * .1).applyMatrix4(w), V(-.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1).transformDirection(w), V(1, 0, 0).transformDirection(w)));
    solveArm(L.armL, V(.25, .93, .03 + sw * .1).applyMatrix4(w), V(.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1).transformDirection(w), V(-1, 0, 0).transformDirection(w)));
  }
  const vis = (o) => { [carte, term, gob, cor].forEach(x => x.visible = o.includes(x)); };

  const plans = {
    arrivee(lt, d, t) {
      // grue qui descend au-dessus des chalets ; elle arrive vers nous
      const k = clamp(lt / d); vis([]);
      L.root.position.set(.15, 0, mix(-5.2, -3.4, k)); L.root.rotation.y = 0;
      repos(L, t); const ph = lt * .85; marche(L, ph, .85); const sw = Math.sin(ph * Math.PI * 2);
      bras(t, sw); setFace(L, 'sourire', blinkAt(lt, d * .5)); lookAt(L, Math.sin(lt * .8) * .3, .05); L.neckG.rotation.y = Math.sin(lt * .8) * .25;
      coqueHanche(sw * .08);
      const kc = E.inOut(k);
      R.camera(path([V(-.6, 4.6, 2.4), V(-.2, 3.0, 1.2), V(.25, 1.55, -.2)], kc), lerp3(V(0, .5, -6), V(.15, 1.2, -3.6), kc), mix(40, 32, kc), t, { shake: .6, aperture: mix(.002, .008, kc) });
      R.draw(M.scene, { bloom: .75, vig: .4 });
    },
    bandouliere(lt, d, t) {
      // travelling bas, au ras de la hanche : la coque se balance, la sangle croco
      const k = clamp(lt / d); vis([]);
      L.root.position.set(.15, 0, mix(-3.2, -2.0, k)); L.root.rotation.y = 0;
      repos(L, t); const ph = lt * .85; marche(L, ph, .85); const sw = Math.sin(ph * Math.PI * 2);
      bras(t, sw); setFace(L, 'sourire'); coqueHanche(sw * .1);
      const cp = C.g.position;
      R.camera(V(cp.x + .42, cp.y + .04, cp.z + .42), V(cp.x, cp.y + .02, cp.z), 30, t, { shake: 1.1, aperture: .018, maxblur: .02 });
      R.draw(M.scene, { bloom: .8, vig: .45 });
    },
    mainspleines(lt, d, t) {
      // devant un chalet : chocolat chaud dans une main, cornet de marrons dans l'autre
      const k = clamp(lt / d); vis([gob, cor]);
      L.root.position.set(-1.3, 0, .55); L.root.rotation.y = Math.PI / 2 + .35;
      repos(L, t); L.root.updateMatrixWorld(true); const w = L.root.matrixWorld, q = L.root.getWorldQuaternion(new THREE.Quaternion());
      const g0 = V(.14, 1.12 + Math.sin(lt * 1.6) * .01, .3).applyMatrix4(w), c0 = V(-.15, 1.08, .3).applyMatrix4(w);
      gob.position.copy(g0); gob.quaternion.copy(q); cor.position.copy(c0); cor.quaternion.copy(q);
      solveArm(L.armL, V(.17, 1.0, .26).applyMatrix4(w), V(.6, .9, -.4).applyMatrix4(w), handQuat(V(-.3, .35, 1).transformDirection(w), V(-1, 0, .1).transformDirection(w))); poseHand(L.armL.hand, .8, .7);
      solveArm(L.armR, V(-.18, .99, .25).applyMatrix4(w), V(-.6, .9, -.4).applyMatrix4(w), handQuat(V(.3, .35, 1).transformDirection(w), V(1, 0, .1).transformDirection(w))); poseHand(L.armR.hand, .8, .7);
      [[L.armL, gob, -1], [L.armR, cor, 1]].forEach(([arm, o, sd]) => { arm.hand.g.updateMatrixWorld(true); o.position.copy(V(sd * .005, -.055, .05).applyMatrix4(arm.hand.g.matrixWorld)); o.position.y -= o === gob ? .05 : .09; });
      setFace(L, lt > d * .4 ? 'rire' : 'sourire', blinkAt(lt, d * .25)); lookAt(L, 0, 0); L.neckG.rotation.z = Math.sin(lt * 2) * .04;
      coqueHanche(0);
      const kc = E.inOut(k), fwd = V(0, 0, 1).applyQuaternion(q);
      const tgt = V(0, 1.38, .1).applyMatrix4(w);
      R.camera(tgt.clone().add(fwd.clone().multiplyScalar(mix(1.9, 1.6, kc))).add(V(mix(-.25, .2, kc), mix(-.15, .05, kc), 0)), tgt, 30, t, { shake: .8, aperture: .01 });
      R.draw(M.scene, { bloom: .75, vig: .4 });
    },
    zip(lt, d, t) {
      // gros plan : elle tient son téléphone, ouvre la poche zippée du dos et sort sa carte
      vis([carte]);
      L.root.position.set(-1.3, 0, .55); L.root.rotation.y = Math.PI / 2 + .1;
      repos(L, t); L.root.updateMatrixWorld(true); const w = L.root.matrixWorld, q = L.root.getWorldQuaternion(new THREE.Quaternion());
      // téléphone droit devant la poitrine, dos (poche) vers nous
      C.g.position.copy(V(.04, 1.13, .3).applyMatrix4(w)); C.g.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.35, Math.PI + .25, 0))); C.g.updateMatrixWorld(true);
      sangle(w);
      const zk = E.inOut(P(lt, .25, d * .45)); C.zip(zk);
      const up = V(0, 1, 0).transformDirection(C.g.matrixWorld), back = V(0, 0, -1).transformDirection(C.g.matrixWorld), side = V(1, 0, 0).transformDirection(C.g.matrixWorld);
      // main gauche : tient le téléphone par le bas
      solveArm(L.armL, C.g.position.clone().add(up.clone().multiplyScalar(-.1)).add(back.clone().multiplyScalar(-.025)).add(side.clone().multiplyScalar(-.015)), V(.6, .8, -.3).applyMatrix4(w), handQuat(up, back)); poseHand(L.armL.hand, .55, .65);
      // main droite : pince le curseur, puis tire la carte
      const pullW = C.pull.getWorldPosition(new THREE.Vector3());
      const ck = E.inOut(P(lt, d * .5, d * .92));
      const cardStart = C.g.position.clone().add(up.clone().multiplyScalar(-.03)).add(back.clone().multiplyScalar(.004));
      const cardEnd = cardStart.clone().add(up.clone().multiplyScalar(.1)).add(back.clone().multiplyScalar(.05)).add(side.clone().multiplyScalar(-.03));
      carte.visible = lt > d * .48;
      carte.position.copy(cardStart.clone().lerp(cardEnd, ck)); carte.quaternion.copy(C.g.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, Math.PI / 2 + ck * .3)));
      const pinch = lt < d * .48 ? pullW : carte.position.clone().add(up.clone().multiplyScalar(.035));
      solveArm(L.armR, pinch.clone().add(up.clone().multiplyScalar(.075)).add(back.clone().multiplyScalar(.02)), V(-.7, .9, -.2).applyMatrix4(w), handQuat(up.clone().negate().add(back.clone().multiplyScalar(.3)), side.clone().negate())); poseHand(L.armR.hand, .3, .75, 0, [.25, .7, .8, .85]);
      setFace(L, 'malice'); lookAt(L, 0, -.35); L.neckG.rotation.x = .3;
      const cp = C.g.position;
      R.camera(cp.clone().add(back.clone().multiplyScalar(.72)).add(V(0, mix(.1, .06, lt / d), 0)).add(side.clone().multiplyScalar(-.08)), cp.clone().add(up.clone().multiplyScalar(.015)), 30, t, { shake: .8, aperture: .02, maxblur: .02 });
      R.draw(M.scene, { bloom: .8, vig: .45 });
    },
    paye(lt, d, t) {
      // par-dessus son épaule : la carte s'approche du terminal du chalet, « Paiement accepté »
      vis([carte, term]);
      term.position.set(-1.83, 1.2, .58); term.rotation.set(-.35, Math.PI / 2, 0, 'YXZ'); term.ok(lt > d * .55);
      L.root.position.set(-1.38, 0, .6); L.root.rotation.y = -Math.PI / 2;
      repos(L, t); L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
      coqueHanche(0);
      const k = E.inOut(P(lt, .1, d * .5));
      const cp = lerp3(V(-1.5, 1.15, .42), V(-1.78, 1.27, .58), k); carte.position.copy(cp);
      carte.rotation.set(0, Math.PI / 2 - .35, 0, 'YXZ'); carte.rotateX(-.35);
      solveArm(L.armR, cp.clone().add(V(.06, -.03, -.06)), V(-.6, .9, -.4).applyMatrix4(w), handQuat(V(-1, .2, .3), V(0, 0, 1))); poseHand(L.armR.hand, .3, .75, 0, [.3, .75, .85, .9]);
      solveArm(L.armL, V(.25, .93, .03).applyMatrix4(w), V(.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1).transformDirection(w), V(-1, 0, 0).transformDirection(w)));
      setFace(L, lt > d * .6 ? 'sourire' : 'neutre'); lookAt(L, 0, -.2);
      R.camera(V(mix(-.9, -1.0, lt / d), 1.9, mix(.02, .08, lt / d)), V(-1.75, 1.2, .58), 34, t, { shake: .8, aperture: .012 });
      R.draw(M.scene, { bloom: .8, vig: .45 });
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
