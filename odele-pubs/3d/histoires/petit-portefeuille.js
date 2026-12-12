// Histoire « petit portefeuille » : sa pochette de soirée ne ferme pas à cause d'un gros portefeuille ;
// le petit trois volets à fermoir tourniquet y entre, la pochette se ferme. Avatar fictif ; produit d'après img/photos/petit-portefeuille.
import { THREE, V, P, E, mix, clamp, lerp3, path, creerRendu, polices } from '../moteur.js';
import { makePerso, repos, setFace, lookAt, blinkAt, solveArm, handQuat, poseHand } from '../perso.js';
import { makePetitPortefeuille, makePochette, makeGrosPortefeuille, PETIT, makeSacShopping } from '../objets.js';
import { makeEntree, makeStudio } from '../decors.js';

const CHLOE = { sexe: 'f', peau: 'claire', cheveux: '#7a4c28', meche: '#c99560', yeux: ['#4f6a7a', '#2f4656', '#14202a'], manteau: '#1e1e24', manteau2: '#2c2c34', col: '#e6d6bf', bas: '#1a1a1e', chaussures: '#141210', ongles: '#c43a4a', levres: '#c24a58' };

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const D = makeEntree(R, { mur: '#2d4046', moulure: '#38515a', porte: '#cfc2ae', flacons: true });
  const St = makeStudio(R, '#e7dccd'); St.socle.visible = false; St.socle2.visible = false;
  const L = makePerso(CHLOE); D.scene.add(L.root);
  const PP = makePetitPortefeuille('orange'); D.scene.add(PP.g);
  const poch = makePochette(); D.scene.add(poch);
  const gros = makeGrosPortefeuille(); D.scene.add(gros);
  const shop = makeSacShopping('#1d2a26', '#e6c98e'); shop.position.set(.15, D.plateauY, -1.07); shop.rotation.y = -.45; shop.scale.setScalar(.75); D.scene.add(shop);
  const quatre = ['gris', 'blanc', 'orange', 'noir'].map(k => makePetitPortefeuille(k)); quatre.forEach(q => St.scene.add(q.g));
  const Y = D.plateauY, CX = -.35, CZ = -.98; // centre de la console
  const posePerso = () => {
    L.root.position.set(CX + .05, 0, -.47); L.root.rotation.set(0, Math.PI, 0); repos(L, 0);
  };
  const plans = {
    pochette(lt, d, t) {
      // travelling rasant sur la console : la petite pochette de soirée, les flacons, la lampe
      const k = E.inOut(clamp(lt / d));
      L.root.position.set(5, 0, 5); PP.g.visible = false; gros.visible = true;
      poch.position.set(CX, Y, CZ); poch.rotation.set(0, .15, 0); poch.ouvrir(0);
      gros.position.set(CX + .24, Y, CZ + .06); gros.rotation.set(0, -.4, 0);
      R.camera(path([V(CX - .7, Y + .1, CZ + .45), V(CX - .45, Y + .14, CZ + .55), V(CX - .15, Y + .16, CZ + .62)], k), V(CX + .05, Y + .06, CZ), 30, t, { shake: .4, aperture: .022, maxblur: .02 });
      R.draw(D.scene, { bloom: .45, vig: .45 });
    },
    ferme(lt, d, t) {
      // contrechamp depuis le miroir : elle force, le rabat se rouvre à chaque fois
      PP.g.visible = false; gros.visible = true; posePerso(); repos(L, t);
      poch.position.set(CX, Y, CZ + .08); poch.rotation.set(0, Math.PI + .1, 0);
      const bounce = Math.abs(Math.sin(lt * 4.2)); poch.ouvrir(.35 + bounce * .55);
      poch.updateMatrixWorld(true);
      gros.position.copy(V(0, .055, 0).applyMatrix4(poch.matrixWorld)); gros.rotation.set(-.15, Math.PI + .1, 0);
      const push = V(0, .13 - (1 - bounce) * .02, .01).applyMatrix4(poch.matrixWorld);
      L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
      solveArm(L.armR, push.clone().add(V(-.05, .07, .04)), V(-.6, .9, .2).applyMatrix4(w), handQuat(V(.2, -1, -.5), V(0, -1, -.2))); poseHand(L.armR.hand, .15, .2);
      solveArm(L.armL, V(.1, .06, 0).applyMatrix4(poch.matrixWorld).add(V(.03, .05, .06)), V(.6, .9, .2).applyMatrix4(w), handQuat(V(0, -1, -.4), V(-1, 0, 0))); poseHand(L.armL.hand, .5, .5);
      setFace(L, lt > d * .3 ? 'agace' : 'fatigue', blinkAt(lt, d * .55)); lookAt(L, 0, -.45); L.neckG.rotation.x = .38;
      const k = E.sine(clamp(lt / d));
      R.camera(V(CX + mix(1.0, .9, k), 1.42, mix(-.02, -.1, k)), V(CX - .02, 1.2, -.72), 32, t, { shake: .9, aperture: .01 });
      R.draw(D.scene, { bloom: .4, vig: .5 });
    },
    revele(lt, d, t) {
      // le petit portefeuille orange debout sur la console, balayage de lumière, orbite lente
      L.root.position.set(5, 0, 5); poch.visible = true; gros.visible = false; PP.g.visible = true;
      poch.position.set(CX - .2, Y, CZ - .02); poch.rotation.set(0, .3, 0); poch.ouvrir(0);
      PP.ouvrir(0); PP.tourner(0); PP.g.position.set(CX + .08, Y + PP.H / 2 + .001, CZ + .02); PP.g.rotation.set(-.08, -.25, 0);
      const k = E.inOut(clamp(lt / d)), a = mix(-.6, .35, k);
      R.camera(V(CX + .08 + Math.sin(a) * .5, Y + mix(.05, .12, k), CZ + .02 + Math.cos(a) * .5), V(CX + .08, Y + .045, CZ + .02), 30, t, { shake: .3, aperture: .02, maxblur: .02 });
      R.draw(D.scene, { bloom: .5, vig: .45 });
    },
    ouvre(lt, d, t) {
      // plongée : il se déplie, volet après volet, cartes en place
      L.root.position.set(5, 0, 5); gros.visible = false; poch.visible = true; PP.g.visible = true;
      poch.position.set(CX - .26, Y, CZ + .02); poch.rotation.set(0, .5, 0); poch.ouvrir(0);
      PP.ouvrir(E.inOut(P(lt, .2, d * .8))); PP.tourner(1);
      PP.g.position.set(CX + .1, Y + .004, CZ + .04); PP.g.rotation.set(-Math.PI / 2, 0, .12);
      const k = E.sine(clamp(lt / d));
      R.camera(V(CX + .04, Y + mix(.95, .82, k), CZ + .28), V(CX + .03, Y, CZ + .02), 30, t, { shake: .3, aperture: .006, roll: mix(.15, -.05, k) });
      R.draw(D.scene, { bloom: .35, vig: .4 });
    },
    fermoir(lt, d, t) {
      // macro : le tourniquet pivote et verrouille
      L.root.position.set(5, 0, 5); gros.visible = false; poch.visible = false; PP.g.visible = true;
      PP.ouvrir(0); PP.tourner(1 - E.back(P(lt, d * .3, d * .65)));
      PP.g.position.set(CX + .08, Y + PP.H / 2 + .001, CZ + .02); PP.g.rotation.set(-.08, -.1, 0); PP.g.updateMatrixWorld(true);
      const lk = PP.knob.getWorldPosition(new THREE.Vector3());
      R.camera(lk.clone().add(V(mix(.12, .05, lt / d), .12, mix(.62, .52, lt / d))), lk, 30, t, { shake: .25, aperture: .015, maxblur: .015 });
      R.draw(D.scene, { bloom: .55, vig: .5 });
    },
    glisse(lt, d, t) {
      // il entre dans la pochette… qui se ferme enfin, d'un coup sec
      L.root.position.set(5, 0, 5); gros.visible = false; poch.visible = true; PP.g.visible = true;
      poch.position.set(CX, Y, CZ); poch.rotation.set(0, .2, 0);
      const k1 = E.inOut(P(lt, 0, d * .5)), k2 = E.back(P(lt, d * .55, d * .75));
      poch.ouvrir(mix(1.1, 0, k2)); poch.updateMatrixWorld(true);
      PP.ouvrir(0); PP.tourner(0);
      const inside = V(0, .055, -.002).applyMatrix4(poch.matrixWorld), above = inside.clone().add(V(.02, .2, .12));
      PP.g.position.copy(above.lerp(inside, k1)); PP.g.rotation.set(mix(-.6, 0, k1), .2, mix(.4, 0, k1));
      PP.g.visible = k2 < .4;
      const k = E.sine(clamp(lt / d));
      R.camera(V(CX + mix(.3, .2, k), Y + mix(.3, .2, k), CZ + .55), V(CX, Y + .07, CZ), 30, t, { shake: .4, aperture: .012 });
      R.draw(D.scene, { bloom: .45, vig: .45 });
    },
    sourire(lt, d, t) {
      // gros plan visage : elle sourit, prête à partir
      PP.g.visible = false; gros.visible = false; poch.visible = true;
      poch.position.set(CX, Y, CZ); poch.ouvrir(0);
      L.root.position.set(CX + .05, 0, -.35); L.root.rotation.set(0, Math.PI * .85, 0); repos(L, t);
      setFace(L, lt > d * .35 ? 'rire' : 'sourire', blinkAt(lt, d * .2)); lookAt(L, mix(-.2, .15, P(lt, 0, d)), .05);
      L.neckG.rotation.y = mix(.3, -.1, E.inOut(P(lt, 0, d))); L.neckG.rotation.z = Math.sin(lt * 2) * .04;
      L.root.updateMatrixWorld(true);
      const head = L.head.getWorldPosition(new THREE.Vector3());
      R.camera(head.clone().add(V(-.35, .02, -1.25)), head.clone().add(V(0, -.08, 0)), 30, t, { shake: .7, aperture: .012 });
      R.draw(D.scene, { bloom: .5, vig: .5 });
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
