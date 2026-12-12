// Histoire « sac effet croco verni + portefeuille assorti » : du bureau au dîner sans changer de sac.
// Avatar fictif ; produit d'après img/photos/lot-croco (sac structuré, anses roulées, sangle à fermoir, portefeuille zippé).
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { makePerso, repos, setFace, lookAt, blinkAt, marche, solveArm, handQuat, poseHand } from '../perso.js';
import { prepCrocoPhoto, makeSacCroco, makePortefeuilleZip, makeTel, makeRougeALevres, makeCles, makeSacShopping } from '../objets.js';
import { makeBureau, makeRue, makeStudio } from '../decors.js';

const SARAH = { sexe: 'f', peau: 'foncee', cheveux: '#120c0a', meche: '#3a2418', yeux: ['#4a2a14', '#2e180a', '#140a04'], manteau: '#3a3f4a', manteau2: '#2c303a', col: '#efe6d8', bas: '#1c1a20', chaussures: '#121010', ongles: '#9a1f28', levres: '#8a3a40' };

export async function init(canvas) {
  await polices(); await prepCrocoPhoto();
  const R = creerRendu(canvas);
  const B = makeBureau(R), Ru = makeRue(R), St = makeStudio(R, '#eadfd2'); St.socle2.visible = false;
  const Lb = makePerso(SARAH), Lr = makePerso(SARAH); B.scene.add(Lb.root); Ru.scene.add(Lr.root);
  const sacB = makeSacCroco('rouge'), sacR = makeSacCroco('rouge'); B.scene.add(sacB.g); Ru.scene.add(sacR.g);
  const pf = makePortefeuilleZip('rouge'); B.scene.add(pf.g);
  const shop = makeSacShopping(); shop.position.set(.68, B.plateauY, -.68); shop.rotation.y = -.6; shop.scale.setScalar(.8); B.scene.add(shop);
  const tel = makeTel(), rouge = makeRougeALevres(), cles = makeCles(); B.scene.add(tel, rouge, cles);
  const trio = ['noir', 'marron', 'rouge'].map(k => ({ s: makeSacCroco(k), p: makePortefeuilleZip(k) })); trio.forEach(o => St.scene.add(o.s.g, o.p.g));
  const Y = B.plateauY;
  function sacMain(L, S, swing, yaw, arm = 'armR') {
    const h = L[arm].hand.g; h.updateMatrixWorld(true);
    const grip = V(0, -.07, .02).applyMatrix4(h.matrixWorld);
    S.g.rotation.set(swing, yaw, 0); S.g.updateMatrixWorld(true);
    S.g.position.copy(grip).sub(S.prise.clone().applyQuaternion(S.g.quaternion));
  }
  const plans = {
    bureau(lt, d, t) {
      // journée au bureau : travelling latéral derrière la plante, le sac rouge posé sur le bureau
      const k = E.inOut(clamp(lt / d));
      Lb.root.position.set(.1, -.02, .0); Lb.root.rotation.set(0, Math.PI, 0); repos(Lb, t);
      Lb.legs.forEach(l => { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.45; }); Lb.body.position.y = -.38;
      Lb.root.updateMatrixWorld(true);
      solveArm(Lb.armR, V(-.32, Y + .03, -.56), V(-.6, .9, .3), handQuat(V(0, -.2, -1), V(0, -1, 0))); poseHand(Lb.armR.hand, .3, .3);
      solveArm(Lb.armL, V(-.2, Y + .03, -.5), V(.6, .9, .3), handQuat(V(0, -.2, -1), V(0, -1, 0))); poseHand(Lb.armL.hand, .3, .3);
      setFace(Lb, lt > d * .5 ? 'sourire' : 'neutre', blinkAt(lt, d * .4)); lookAt(Lb, .3, -.1); Lb.neckG.rotation.y = mix(0, .5, P(lt, d * .4, d * .7));
      sacB.g.position.set(.38, Y, -.62); sacB.g.rotation.set(0, -.35, 0);
      [pf.g, tel, rouge, cles].forEach(o => o.visible = false);
      R.camera(path([V(1.25, 1.05, .35), V(1.0, 1.0, .55), V(.75, .98, .7)], k), V(.28, Y + .12, -.6), 30, t, { shake: .5, aperture: .012 });
      R.draw(B.scene, { bloom: .2, vig: .3, warm: .5 });
    },
    compartiments(lt, d, t) {
      // vue plongeante dans le sac : trois compartiments, chaque chose à sa place
      Lb.root.position.set(5, 0, 5);
      sacB.g.position.set(.1, Y, -.6); sacB.g.rotation.set(0, 0, 0);
      [tel, rouge, cles].forEach((o, i) => { o.visible = true; const a = .2 + i * .45, kk = E.out(P(lt, a, a + .5)); const end = V(.1 + [-.05, .04, .07][i], Y + [.17, .2, .19][i], -.6 + [-.044, 0, .044][i]); o.position.copy(end.clone().add(V(0, .3 * (1 - kk), 0))); o.rotation.set([-Math.PI / 2 + .1, Math.PI / 2, -.2][i], 0, [0, 1.2, .3][i]); });
      pf.g.visible = false;
      const k = E.sine(clamp(lt / d));
      R.camera(V(.1 + mix(.58, .5, k), Y + mix(.7, .63, k), -.6 + mix(.14, .03, k)), V(.1, Y + .13, -.6), 30, t, { shake: .4, aperture: .008 });
      R.draw(B.scene, { bloom: .2, vig: .3, warm: .5 });
    },
    portefeuille(lt, d, t) {
      // le portefeuille assorti glisse à côté du sac : orbite macro sur le vernis
      Lb.root.position.set(5, 0, 5); [tel, rouge, cles].forEach(o => o.visible = false); pf.g.visible = true;
      sacB.g.position.set(.1, Y, -.6); sacB.g.rotation.set(0, -.25, 0);
      const kk = E.out5(P(lt, 0, d * .5));
      pf.g.position.set(mix(.6, .34, kk), Y + .012, -.5); pf.g.rotation.set(-Math.PI / 2, 0, mix(1.2, .35, kk));
      const k = E.inOut(clamp(lt / d)), a = mix(.2, .9, k);
      R.camera(V(.25 + Math.sin(a) * 1.05, Y + .34, -.55 + Math.cos(a) * 1.05), V(.24, Y + .07, -.54), 30, t, { shake: .3, aperture: .016, maxblur: .02 });
      R.draw(B.scene, { bloom: .3, vig: .35, warm: .5 });
    },
    soir(lt, d, t) {
      // le soir, même sac : elle marche dans la rue illuminée, sac au creux du bras
      const k = clamp(lt / d);
      Lr.root.position.set(.1, 0, mix(-3.0, -1.8, k)); Lr.root.rotation.y = 0; repos(Lr, t);
      const ph = lt * .85; marche(Lr, ph, .8); const sw = Math.sin(ph * Math.PI * 2);
      Lr.root.updateMatrixWorld(true); const w = Lr.root.matrixWorld;
      solveArm(Lr.armR, V(-.2, 1.08, .2).applyMatrix4(w), V(-.6, .9, -.4).applyMatrix4(w), handQuat(V(.4, .5, 1), V(.5, 0, -.4))); poseHand(Lr.armR.hand, .55, .5);
      solveArm(Lr.armL, V(.24, .92, .03 + sw * .1).applyMatrix4(w), V(.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1), V(-1, 0, 0)));
      // sac suspendu au coude (anses sur l'avant-bras)
      Lr.armR.el.updateMatrixWorld(true); const elb = Lr.armR.el.getWorldPosition(new THREE.Vector3()), wr = Lr.armR.wr.getWorldPosition(new THREE.Vector3());
      const hang = elb.clone().lerp(wr, .45);
      sacR.g.rotation.set(sw * .04, -.15, 0); sacR.g.updateMatrixWorld(true); sacR.g.position.copy(hang).sub(sacR.prise.clone().applyQuaternion(sacR.g.quaternion)).add(V(-.02, .01, 0));
      setFace(Lr, 'sourire', blinkAt(lt, d * .5)); lookAt(Lr, mix(.2, -.1, k), 0); Lr.neckG.rotation.y = mix(.2, -.1, k);
      const lz = Lr.root.position.z;
      R.camera(V(-.75, 1.25, lz + 2.3), V(-.05, 1.18, lz), 30, t, { shake: .9, aperture: .012 });
      R.draw(Ru.scene, { bloom: .7, vig: .4 });
    },
    porte(lt, d, t) {
      // à la main, puis à l'épaule : deux coupes franches dans le même plan
      const part = lt < d / 2 ? 0 : 1, l2 = lt - part * d / 2;
      Lr.root.position.set(.1, 0, -2.2); Lr.root.rotation.y = part ? .5 : -.35; repos(Lr, t);
      Lr.root.updateMatrixWorld(true); const w = Lr.root.matrixWorld;
      if (part === 0) {
        solveArm(Lr.armR, V(-.27, .86, .05).applyMatrix4(w), V(-.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1).transformDirection(w), V(1, 0, 0).transformDirection(w))); poseHand(Lr.armR.hand, .9, .6);
        sacMain(Lr, sacR, Math.sin(l2 * 3) * .05, Lr.root.rotation.y - Math.PI / 2);
      } else {
        // anses à l'épaule droite, main sur l'anse
        const sh = V(-.17, 1.42, .0).applyMatrix4(w);
        sacR.g.rotation.set(0, Lr.root.rotation.y - Math.PI / 2, -.05); sacR.g.updateMatrixWorld(true);
        sacR.g.position.copy(sh).sub(sacR.prise.clone().applyQuaternion(sacR.g.quaternion)).add(V(0, .0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(w)));
        sacR.g.position.add(V(-.06, 0, 0).transformDirection(w).multiplyScalar(.06));
        solveArm(Lr.armR, V(-.2, 1.3, .1).applyMatrix4(w), V(-.6, .9, -.4).applyMatrix4(w), handQuat(V(.3, 1, .2).transformDirection(w), V(1, 0, .3).transformDirection(w))); poseHand(Lr.armR.hand, .7, .5);
      }
      setFace(Lr, part ? 'rire' : 'malice', blinkAt(l2, .4)); lookAt(Lr, 0, 0);
      const tgt = V(part ? -.08 : 0, part ? 1.25 : 1.12, 0).applyMatrix4(w);
      R.camera(tgt.clone().add(V(part ? .35 : -.8, part ? .08 : .1, part ? 2.4 : 2.9)), tgt, 30, t, { shake: .7, aperture: .01 });
      R.draw(Ru.scene, { bloom: .7, vig: .4 });
    },
    trio(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      St.socle.scale.set(1.5, 1, 1); St.socle.position.set(0, .06, 0);
      trio.forEach((o, i) => { o.s.g.position.set((i - 1) * .31, .12, -Math.abs(i - 1) * .1); o.s.g.rotation.set(0, (i - 1) * -.35 + mix(-.12, .12, k), 0); o.p.g.position.set((i - 1) * .31 + .1, .12 + .05, .12); o.p.g.rotation.set(-.2, (i - 1) * -.35, .0); o.p.g.rotateX(0); });
      trio.forEach(o => { o.p.g.rotation.set(0, (o.s.g.rotation.y), 0); o.p.g.position.y = .12 + .05; o.p.g.rotation.x = -.15; });
      R.camera(V(mix(-.15, .15, k), .62, mix(2.5, 2.35, k)), V(0, .24, -.05), 38, t, { shake: .3, aperture: .006 });
      R.draw(St.scene, { bloom: .2, vig: .25, warm: .6 });
    },
  };
  return { S: R, render(plan, lt, d, t) { (plans[plan] || plans.trio)(lt, d, t); } };
}
