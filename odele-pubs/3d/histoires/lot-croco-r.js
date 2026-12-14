// Histoire « sac effet croco verni + portefeuille assorti », version avatar réaliste (humain.js).
// Du bureau au dîner sans changer de sac. Personnage fictif ; produit d'après img/photos/lot-croco.
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { prepCrocoPhoto, makeSacCroco, makePortefeuilleZip, makeTel, makeRougeALevres, makeCles, makeSacShopping } from '../objets.js';
import { makeBureau, makeRue, makeStudio } from '../decors.js';

const PERSO = 'Louise', TENUE = { suit: '#e9e2d6', pants: '#e2dacd', shirt: '#2a2626' };

export async function init(canvas) {
  await polices(); await prepCrocoPhoto();
  const R = creerRendu(canvas);
  const B = makeBureau(R), Ru = makeRue(R), St = makeStudio(R, '#eadfd2'); St.socle2.visible = false;
  const Lb = await chargerHumain(PERSO, { tenue: TENUE }); await Lb.charger('Idle'); B.scene.add(Lb);
  const Lr = await chargerHumain(PERSO, { tenue: TENUE }); await Lr.charger('Walking', 'Idle'); Ru.scene.add(Lr);
  const mkAp = S => { const f = new THREE.SpotLight('#ffe9d6', 3, 6, .5, .9, 2); f.castShadow = false; S.add(f, f.target); return f; };
  const apB = mkAp(B.scene), apR = mkAp(Ru.scene);
  const appoint = (f, pos, cible, i) => { f.position.copy(pos); f.target.position.copy(cible); f.intensity = i; };
  const sacB = makeSacCroco('rouge'), sacR = makeSacCroco('rouge'); B.scene.add(sacB.g); Ru.scene.add(sacR.g);
  const pf = makePortefeuilleZip('rouge'); B.scene.add(pf.g);
  const shop = makeSacShopping(); shop.position.set(.68, B.plateauY, -.68); shop.rotation.y = -.6; shop.scale.setScalar(.8); B.scene.add(shop);
  const tel = makeTel(), rouge = makeRougeALevres(), cles = makeCles(); B.scene.add(tel, rouge, cles);
  const trio = ['noir', 'marron', 'rouge'].map(k => ({ s: makeSacCroco(k), p: makePortefeuilleZip(k) })); trio.forEach(o => St.scene.add(o.s.g, o.p.g));
  const Y = B.plateauY;
  const calme = t => 3.9 + .14 * Math.sin(t * .8);
  const yawQ = L => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), L.rotation.y);
  const pt = (L, os, x, y, z) => L.point(os).add(V(x, y, z).applyQuaternion(yawQ(L)));
  // bras gauche en marche : balancier réduit
  const brasGauche = (L, ph) => { L.bras('Left', pt(L, 'Hips', .3, -.06, Math.sin(ph) * .06), pt(L, 'LeftArm', .35, -.3, -.5), { doigts: V(.05, -1, .1).applyQuaternion(yawQ(L)), paume: V(-1, 0, .1).applyQuaternion(yawQ(L)) }); L.doigts('Left', .25, .3); };
  // sac tenu par ses anses dans la main droite : pendule sous la main
  function sacMain(L, S, swing, yaw) {
    const p = L.prise('Right', V(0, .095, .025));
    S.g.rotation.set(swing, yaw, 0); S.g.updateMatrixWorld(true);
    S.g.position.copy(p.p).sub(S.prise.clone().applyQuaternion(S.g.quaternion));
  }

  const plans = {
    bureau(lt, d, t) {
      // journée au bureau : elle arrive près du bureau, le sac rouge posé à côté de l'ordinateur ; travelling derrière la plante
      const k = E.inOut(clamp(lt / d));
      Lb.visible = true; Lb.position.set(-.12, 0, -1.12); Lb.rotation.set(0, .15, 0); Lb.poser([['Idle', calme(t)]]);
      Lb.regard(V(.5, Y + .1, -.48).lerp(V(1.0, 1.3, 1.0), E.inOut(P(lt, d * .45, d * .8))), .8);
      sacB.g.position.set(.5, Y, -.48); sacB.g.rotation.set(0, -.5, 0);
      [pf.g, tel, rouge, cles].forEach(o => o.visible = false);
      appoint(apB, V(.6, 1.8, .3), Lb.point('Head'), 2.5);
      R.camera(window.CB ? V(...window.CB) : path([V(1.05, 1.42, .95), V(.85, 1.4, .9), V(.65, 1.38, .85)], k), V(.22, mix(1.0, 1.1, k), -.75), 36, t, { shake: .5, aperture: .01 });
      R.draw(B.scene, { bloom: .15, vig: .3, warm: .5 });
    },
    compartiments(lt, d, t) {
      // vue plongeante dans le sac : trois compartiments, chaque chose à sa place
      Lb.visible = false; apB.intensity = 0;
      sacB.g.position.set(.1, Y, -.6); sacB.g.rotation.set(0, 0, 0);
      [tel, rouge, cles].forEach((o, i) => { o.visible = true; const a = .2 + i * .45, kk = E.out(P(lt, a, a + .5)); const end = V(.1 + [-.05, .04, .07][i], Y + [.17, .2, .19][i], -.6 + [-.044, 0, .044][i]); o.position.copy(end.clone().add(V(0, .3 * (1 - kk), 0))); o.rotation.set([-Math.PI / 2 + .1, Math.PI / 2, -.2][i], 0, [0, 1.2, .3][i]); });
      pf.g.visible = false;
      const k = E.sine(clamp(lt / d));
      R.camera(V(.1 + mix(.58, .5, k), Y + mix(.7, .63, k), -.6 + mix(.14, .03, k)), V(.1, Y + .13, -.6), 30, t, { shake: .4, aperture: .008 });
      R.draw(B.scene, { bloom: .15, vig: .3, warm: .5 });
    },
    portefeuille(lt, d, t) {
      // le portefeuille assorti glisse à côté du sac : orbite macro sur le vernis
      Lb.visible = false; apB.intensity = 0; [tel, rouge, cles].forEach(o => o.visible = false); pf.g.visible = true;
      sacB.g.position.set(.1, Y, -.6); sacB.g.rotation.set(0, -.25, 0);
      const kk = E.out5(P(lt, 0, d * .5));
      pf.g.position.set(mix(.6, .34, kk), Y + .012, -.5); pf.g.rotation.set(-Math.PI / 2, 0, mix(1.2, .35, kk));
      const k = E.inOut(clamp(lt / d)), a = mix(.2, .9, k);
      R.camera(V(.25 + Math.sin(a) * 1.05, Y + .34, -.55 + Math.cos(a) * 1.05), V(.24, Y + .07, -.54), 30, t, { shake: .3, aperture: .016, maxblur: .02 });
      R.draw(B.scene, { bloom: .2, vig: .35, warm: .5 });
    },
    soir(lt, d, t) {
      // le soir, même sac : elle marche dans la rue illuminée, le sac à la main
      const v = Lr.vitesse('Walking') || 1.1;
      Lr.position.set(.1, 0, -2.4 + lt * v); Lr.rotation.set(0, 0, 0); Lr.poser([['Walking', lt]]);
      Lr.updateMatrixWorld(true); const w = Lr.matrixWorld, ph = lt / Lr.duree('Walking') * Math.PI * 2;
      Lr.bras('Right', V(-.22, .86, .06 + Math.sin(ph) * .02).applyMatrix4(w), V(-.5, 1.1, -.6).applyMatrix4(w), { doigts: V(.05, -1, .15), paume: V(1, 0, .1) });
      Lr.doigts('Right', .8, .6);
      brasGauche(Lr, ph);
      sacMain(Lr, sacR, -Math.sin(ph - .6) * .05, -Math.PI / 2 + .2);
      Lr.regard(V(.3, 1.5, Lr.position.z + 3), .5);
      const lz = Lr.position.z;
      appoint(apR, V(-.9, 1.7, lz + 1.8), Lr.point('Spine1'), 4);
      R.camera(V(mix(-.85, -.75, lt / d), 1.25, lz + 2.5), V(-.08, 1.0, lz), 32, t, { shake: .9, aperture: .012 });
      R.draw(Ru.scene, { bloom: .5, vig: .4 });
    },
    porte(lt, d, t) {
      // à la main (gros plan bas), puis à l'épaule : deux coupes franches
      // gros plan bas, travelling latéral : la main tient le sac par ses anses, il se balance au rythme des pas
      const v = Lr.vitesse('Walking') || 1.1;
      Lr.position.set(.1, 0, -1.6 + lt * v); Lr.rotation.set(0, 0, 0); Lr.poser([['Walking', lt + 1]]);
      Lr.updateMatrixWorld(true); const w = Lr.matrixWorld, ph = (lt + 1) / Lr.duree('Walking') * Math.PI * 2;
      brasGauche(Lr, ph);
      const lz = Lr.position.z;
      Lr.bras('Right', V(-.22, .86, .06 + Math.sin(ph) * .02).applyMatrix4(w), V(-.5, 1.1, -.6).applyMatrix4(w), { doigts: V(.05, -1, .15), paume: V(1, 0, .1) });
      Lr.doigts('Right', .8, .6);
      sacMain(Lr, sacR, -Math.sin(ph - .6) * .05, -Math.PI / 2 + .2);
      const sp = sacR.g.position, kc = E.inOut(clamp(lt / d));
      appoint(apR, V(sp.x - 1, sp.y + .6, sp.z + 1), sp, 3);
      R.camera(V(sp.x - mix(.95, .7, kc), sp.y + .15, sp.z + mix(.3, .7, kc)), V(sp.x, sp.y + .12, sp.z), 32, t, { shake: 1, aperture: .016, maxblur: .02 });
      Lr.regard(V(-.3, 1.5, lz + 3), .5);
      R.draw(Ru.scene, { bloom: .5, vig: .4 });
    },
    trio(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      St.socle.scale.set(1.5, 1, 1); St.socle.position.set(0, .06, 0);
      trio.forEach((o, i) => { o.s.g.position.set((i - 1) * .31, .12, -Math.abs(i - 1) * .1); o.s.g.rotation.set(0, (i - 1) * -.35 + mix(-.12, .12, k), 0); o.p.g.rotation.set(-.15, o.s.g.rotation.y, 0); o.p.g.position.set((i - 1) * .31 + .1, .17, .12); });
      R.camera(V(mix(-.15, .15, k), .62, mix(2.5, 2.35, k)), V(0, .24, -.05), 38, t, { shake: .3, aperture: .006 });
      R.draw(St.scene, { bloom: .2, vig: .25, warm: .6 });
    },
  };
  return { S: R, render(plan, lt, d, t) { (plans[plan] || plans.trio)(lt, d, t); } };
}
