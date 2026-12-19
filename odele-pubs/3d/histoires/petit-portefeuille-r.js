// Histoire « petit portefeuille », version avatar réaliste (humain.js, capture de mouvement).
// Sa pochette de soirée ne ferme pas à cause d'un gros portefeuille ; le petit trois volets à fermoir tourniquet
// y entre, la pochette se ferme, elle sort. Personnage fictif ; produit d'après img/photos/petit-portefeuille.
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { makePetitPortefeuille, makePochette, makeGrosPortefeuille, makeSacShopping } from '../objets.js';
import { makeEntree, makeRue, makeStudio } from '../decors.js';

const PERSO = 'Louise', TENUE = { suit: '#2a2a30', pants: '#24242a' };

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const D = makeEntree(R, { mur: '#2d4046', moulure: '#38515a', porte: '#cfc2ae', flacons: true });
  const Ru = makeRue(R);
  const St = makeStudio(R, '#e7dccd'); St.socle.visible = false; St.socle2.visible = false;
  const L = await chargerHumain(PERSO, { tenue: TENUE }); await L.charger('Idle'); D.scene.add(L);
  const Lr = await chargerHumain(PERSO, { tenue: TENUE }); await Lr.charger('Walking'); Ru.scene.add(Lr);
  if (typeof window !== 'undefined') { const n = []; L.traverse(o => o.isMesh && n.push(o.name)); window.NOMS = n; }
  { const vp = D.scene.getObjectByName('vide-poche'); if (vp) vp.visible = false; }
  const mkAp = S => { const f = new THREE.SpotLight('#ffe9d6', 3, 6, .5, .9, 2); f.castShadow = false; S.add(f, f.target); return f; };
  const apD = mkAp(D.scene), apR = mkAp(Ru.scene);
  const appoint = (f, pos, cible, i) => { f.position.copy(pos); f.target.position.copy(cible); f.intensity = i; };
  const PP = makePetitPortefeuille('orange'); D.scene.add(PP.g);
  const poch = makePochette(); D.scene.add(poch);
  const pochR = makePochette(); Ru.scene.add(pochR);
  const gros = makeGrosPortefeuille(); D.scene.add(gros);
  const shop = makeSacShopping('#1d2a26', '#e6c98e'); shop.position.set(.15, D.plateauY, -1.07); shop.rotation.y = -.45; shop.scale.setScalar(.75); D.scene.add(shop);
  const quatre = ['gris', 'blanc', 'orange', 'noir'].map(k => makePetitPortefeuille(k)); quatre.forEach(q => St.scene.add(q.g));
  const Y = D.plateauY, CX = -.35, CZ = -.98; // centre de la console
  const calme = t => 3.9 + .14 * Math.sin(t * .8);
  const cache = () => { L.visible = false; apD.intensity = 0; };

  const plans = {
    pochette(lt, d, t) {
      // travelling rasant sur la console : la petite pochette de soirée, le gros portefeuille à côté
      const k = E.inOut(clamp(lt / d)); cache(); PP.g.visible = false; gros.visible = true; poch.visible = true;
      poch.position.set(CX, Y, CZ); poch.rotation.set(0, .15, 0); poch.ouvrir(0);
      gros.position.set(CX + .24, Y, CZ + .06); gros.rotation.set(0, -.4, 0);
      R.camera(path([V(CX - .7, Y + .1, CZ + .45), V(CX - .45, Y + .14, CZ + .55), V(CX - .15, Y + .16, CZ + .62)], k), V(CX + .05, Y + .06, CZ), 30, t, { shake: .4, aperture: .022, maxblur: .02 });
      R.draw(D.scene, { bloom: .12, vig: .45 });
    },
    ferme(lt, d, t) {
      // de côté : elle appuie sur le rabat, il se rouvre à chaque fois (le gros portefeuille dépasse)
      PP.g.visible = false; gros.visible = true; poch.visible = true; L.visible = true;
      poch.position.set(CX, Y, CZ + .02); poch.rotation.set(0, 0, 0);
      const bounce = Math.abs(Math.sin(lt * 3.6)); poch.ouvrir(.3 + bounce * .5);
      poch.updateMatrixWorld(true);
      gros.position.copy(V(0, .05, 0).applyMatrix4(poch.matrixWorld)); gros.rotation.set(-.12, 0, 0);
      L.position.set(CX + .02, 0, -.5); L.rotation.set(0, Math.PI, 0); L.poser([['Idle', calme(t)]]);
      // main droite à plat sur le rabat (paume vers le bas), main gauche qui tient le côté de la pochette
      const haut = Y + .13 + (1 - bounce) * .015;
      L.bras('Right', V(CX + .02, haut + .075, CZ + .1), V(CX - .5, 1.0, -.4), { doigts: V(0, -.25, -1), paume: V(0, -1, .15) });
      L.doigts('Right', .12, .2);
      L.bras('Left', V(CX + .14, Y + .1, CZ + .08), V(CX + .5, 1.0, -.4), { doigts: V(-.3, -.4, -1), paume: V(-1, 0, 0) });
      L.doigts('Left', .35, .4);
      L.regard(V(CX, Y + .06, CZ), .9);
      const kc = E.sine(clamp(lt / d));
      appoint(apD, V(CX + .9, 1.7, -.3), V(CX, Y + .1, CZ), 1.6);
      R.camera(V(CX + mix(.62, .56, kc), mix(1.42, 1.38, kc), mix(-.25, -.33, kc)), V(CX + .02, Y + .12, CZ + .02), 36, t, { shake: .8, aperture: .008 });
      R.draw(D.scene, { bloom: .2, vig: .45 });
    },
    revele(lt, d, t) {
      // le petit portefeuille orange debout sur la console, orbite lente
      cache(); poch.visible = true; gros.visible = false; PP.g.visible = true;
      poch.position.set(CX - .2, Y, CZ - .02); poch.rotation.set(0, .3, 0); poch.ouvrir(0);
      PP.ouvrir(0); PP.tourner(0); PP.g.position.set(CX + .08, Y + PP.H / 2 + .001, CZ + .02); PP.g.rotation.set(-.08, -.25, 0);
      const k = E.inOut(clamp(lt / d)), a = mix(-.6, .35, k);
      R.camera(V(CX + .08 + Math.sin(a) * .5, Y + mix(.05, .12, k), CZ + .02 + Math.cos(a) * .5), V(CX + .08, Y + .045, CZ + .02), 30, t, { shake: .3, aperture: .02, maxblur: .02 });
      R.draw(D.scene, { bloom: .12, vig: .45 });
    },
    ouvre(lt, d, t) {
      // plongée : il se déplie, volet après volet, cartes en place
      cache(); gros.visible = false; poch.visible = true; PP.g.visible = true;
      poch.position.set(CX - .26, Y, CZ + .02); poch.rotation.set(0, .5, 0); poch.ouvrir(0);
      PP.ouvrir(E.inOut(P(lt, .2, d * .8))); PP.tourner(1);
      PP.g.position.set(CX + .1, Y + .004, CZ + .04); PP.g.rotation.set(-Math.PI / 2, 0, .12);
      const k = E.sine(clamp(lt / d));
      R.camera(V(CX + .04, Y + mix(.95, .82, k), CZ + .28), V(CX + .03, Y, CZ + .02), 30, t, { shake: .3, aperture: .006, roll: mix(.15, -.05, k) });
      R.draw(D.scene, { bloom: .15, vig: .4 });
    },
    fermoir(lt, d, t) {
      // macro : le tourniquet pivote et verrouille
      cache(); gros.visible = false; poch.visible = false; PP.g.visible = true;
      PP.ouvrir(0); PP.tourner(1 - E.back(P(lt, d * .3, d * .65)));
      PP.g.position.set(CX + .08, Y + PP.H / 2 + .001, CZ + .02); PP.g.rotation.set(-.08, -.1, 0); PP.g.updateMatrixWorld(true);
      const lk = PP.knob.getWorldPosition(new THREE.Vector3());
      R.camera(lk.clone().add(V(mix(.12, .05, lt / d), .12, mix(.62, .52, lt / d))), lk, 30, t, { shake: .25, aperture: .015, maxblur: .015 });
      R.draw(D.scene, { bloom: .15, vig: .5 });
    },
    glisse(lt, d, t) {
      // il entre dans la pochette… qui se ferme enfin, d'un coup sec
      cache(); gros.visible = false; poch.visible = true; PP.g.visible = true;
      poch.position.set(CX, Y, CZ); poch.rotation.set(0, .2, 0);
      const k1 = E.inOut(P(lt, 0, d * .5)), k2 = E.back(P(lt, d * .55, d * .75));
      poch.ouvrir(mix(1.1, 0, k2)); poch.updateMatrixWorld(true);
      PP.ouvrir(0); PP.tourner(0);
      const inside = V(0, .055, -.002).applyMatrix4(poch.matrixWorld), above = inside.clone().add(V(.02, .2, .12));
      PP.g.position.copy(above.lerp(inside, k1)); PP.g.rotation.set(mix(-.6, 0, k1), .2, mix(.4, 0, k1));
      PP.g.visible = k2 < .4;
      const k = E.sine(clamp(lt / d));
      R.camera(V(CX + mix(.3, .2, k), Y + mix(.3, .2, k), CZ + .55), V(CX, Y + .07, CZ), 30, t, { shake: .4, aperture: .012 });
      R.draw(D.scene, { bloom: .12, vig: .45 });
    },
    sortie(lt, d, t) {
      // dans la rue illuminée : elle avance vers nous, la pochette fermée à la main
      const v = Lr.vitesse('Walking') || 1.1;
      Lr.position.set(.1, 0, -2.6 + lt * v); Lr.rotation.set(0, 0, 0); Lr.poser([['Walking', lt]]);
      Lr.updateMatrixWorld(true); const w = Lr.matrixWorld, ph = lt / Lr.duree('Walking') * Math.PI * 2;
      // bras droit : balancier réduit, main qui tient la pochette par le dessus, le long de la cuisse
      Lr.bras('Right', V(-.26, .9, .05 + Math.sin(ph) * .05).applyMatrix4(w), V(-.5, 1.1, -.6).applyMatrix4(w), { doigts: V(.05, -1, .12), paume: V(1, 0, .05) });
      Lr.doigts('Right', window.PF ?? .55, .5);
      const r = Lr.repere('Right');
      pochR.ouvrir(0);
      // pochette verticale, plaquée dans la paume, dos contre la paume ; le haut pris entre doigts et paume
      // pochette à l'horizontale : largeur le long de la paume (latéral), haut vers le poignet, doigts refermés sur le dessus
      const ey = r.f.clone().negate(), ex = r.lat.clone(), ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
      pochR.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez));
      pochR.position.copy(r.o).add(r.f.clone().multiplyScalar(window.PFF ?? .2)).add(r.n.clone().multiplyScalar(window.PFN ?? .025));
      Lr.regard(V(.3, 1.5, Lr.position.z + 3), .5);
      const lz = Lr.position.z;
      appoint(apR, V(-.8, 1.6, lz + 1.6), Lr.point('Spine1'), 4);
      R.camera(V(mix(-1.15, -1.0, lt / d), 1.3, lz + 2.1), V(-.1, 1.12, lz), 34, t, { shake: .9, aperture: .012 });
      R.draw(Ru.scene, { bloom: .55, vig: .4 });
    },
    quatre(lt, d, t) {
      // studio : les quatre coloris en éventail
      const k = E.inOut(clamp(lt / d));
      quatre.forEach((q, i) => { q.ouvrir(0); q.tourner(0); q.g.position.set((i - 1.5) * .1, .048 + Math.sin(t * 1.5 + i) * .004 + (i % 2) * .02, -Math.abs(i - 1.5) * .05); q.g.rotation.set(-.05, (i - 1.5) * -.22 + mix(-.15, .15, k), (i - 1.5) * .04); });
      R.camera(V(mix(-.03, .03, k), .24, mix(1.66, 1.56, k)), V(0, .1, -.04), 30, t, { shake: .3, aperture: .004 });
      R.draw(St.scene, { bloom: .2, vig: .25, warm: .6 });
    },
  };
  return { S: R, render(plan, lt, d, t) { (plans[plan] || plans.quatre)(lt, d, t); } };
}
