// Essai des avatars réalistes (humain.js) dans les vrais décors.
import { THREE, V, creerRendu, polices, mix, clamp } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { makeSacBoite, makeTel } from '../objets.js';
import { makeEntree, makeRue } from '../decors.js';

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const D = { entree: makeEntree(R), rue: makeRue(R) };
  const nom = new URLSearchParams(location.search).get('perso') || 'Louise';
  const F = await chargerHumain(nom); const F2 = await chargerHumain(nom);
  await F.charger('Idle', 'Standing_Idle', 'Happy_Idle', 'Walking', 'Thinking', 'Texting_While_Standing', 'Look_Over_Shoulder');
  await F2.charger('Happy_Idle', 'Walking', 'Thinking');
  D.entree.scene.add(F); D.rue.scene.add(F2);
  const sac = makeSacBoite('noir'); D.rue.scene.add(sac.g);
  const tel = makeTel(); D.entree.scene.add(tel);
  function sacEnMain(H, S, t) {
    const p = H.prise('Right', V(0, .09, .02)); S.chaine('table');
    S.g.quaternion.copy(H.quaternion); S.g.rotateY(-.3); S.g.rotateX(Math.sin(t * 4) * .03); S.g.updateMatrixWorld(true);
    S.g.position.copy(p.p).sub(S.prise.clone().applyQuaternion(S.g.quaternion));
  }
  return { S: R, render(plan, lt, d, t) {
    if (plan === 'main') {
      const S = D.entree; F.position.set(0, 0, 0); F.rotation.set(0, 0, 0); F.poser([['Idle', 0]]); tel.visible = false;
      if (!S.dbg) { S.dbg = [0, 1].map(i => { const m = new THREE.Mesh(new THREE.SphereGeometry(.012), new THREE.MeshBasicMaterial({ color: i ? '#0f0' : '#f00' })); S.scene.add(m); return m; }); }
      S.dbg[0].position.set(-.15, 1.3, .35); S.dbg[1].position.set(.15, 1.1, .35);
      F.bras('Right', V(-.15, 1.3, .35), V(-.6, .9, -.3), { doigts: V(0, 1, 0), paume: V(0, 0, 1) }); F.doigts('Right', lt > 1 ? .8 : 0, .3);
      F.bras('Left', V(.15, 1.1, .35), V(.6, .9, -.3), { doigts: V(1, 0, 0), paume: V(0, 1, 0) });
      R.camera(V(0, 1.2, 2.4), V(0, 1.15, .3), 30, t, { shake: 0, aperture: .0005 }); R.draw(S.scene, {}); return;
    }
    if (plan === 'visage' || plan === 'tel' || plan === 'pense') {
      const S = D.entree; F.position.set(.1, 0, -.2); F.rotation.set(0, plan === 'visage' ? .3 : -.2, 0);
      F.poser([[plan === 'pense' ? 'Thinking' : 'Idle', t]]);
      tel.visible = plan === 'tel';
      if (plan === 'tel') {
        F.updateMatrixWorld(true); const w = F.matrixWorld, q = F.quaternion;
        const tete = F.point('Head'), pos = V(-.03, 1.18, .28).applyMatrix4(w);
        const n = tete.clone().sub(pos).normalize(); // écran vers le visage
        const fw = V(0, 0, 1).applyQuaternion(q), up = V(0, 1, 0).sub(n.clone().multiplyScalar(n.y)).normalize();
        tel.position.copy(pos); tel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n));
        // poignet sous le téléphone, paume contre le dos du téléphone
        const poignet = pos.clone().sub(n.clone().multiplyScalar(.025)).sub(up.clone().multiplyScalar(.075));
        F.bras('Right', poignet, V(-.7, .9, -.3).applyMatrix4(w), { doigts: up, paume: n });
        F.doigts('Right', .45, .3); F.regard(pos);
      }
      const tete = F.point('Head');
      const cam = plan === 'visage' ? tete.clone().add(V(.25, .02, .75)) : tete.clone().add(V(.55, -.15, 1.25));
      R.camera(cam, tete.clone().add(V(0, plan === 'visage' ? -.02 : -.2, 0)), 30, t, { shake: .3, aperture: .01 });
      R.draw(S.scene, { bloom: .2, vig: .3, warm: .5 });
      return;
    }
    // rue : elle marche vers nous, sac à la main
    const S = D.rue, k = clamp(lt / d);
    F2.position.set(0, 0, mix(-3.2, -2.0, k)); F2.rotation.set(0, 0, 0);
    F2.poser([['Walking', lt * 1.0]]);
    F2.updateMatrixWorld(true); const w = F2.matrixWorld;
    F2.bras('Right', V(-.2, .82, .02).applyMatrix4(w), V(-.4, 1.1, -.6).applyMatrix4(w), { doigts: V(0, -1, .1), paume: V(1, 0, 0) });
    F2.doigts('Right', .75, .5);
    sacEnMain(F2, sac, t);
    const tete = F2.point('Head');
    R.camera(tete.clone().add(V(-.5, -.3, 2.6)), tete.clone().add(V(0, -.45, 0)), 30, t, { shake: .8, aperture: .012 });
    R.draw(S.scene, { bloom: .6, vig: .4 });
  } };
}
