// Histoire « elle te parle » : avatar réaliste face caméra (format selfie au téléphone), bouche animée par la voix.
// Plans : nom du décor — 'rue' (rue de nuit), 'marche' (marché de Noël), 'bureau' (jour), 'studio' — suivi
// éventuellement de ':Perso' (défaut Martha). Personnage fictif généré, jamais présenté comme une vraie cliente
// (vidéos marquées contenu IA).
import { THREE, V, mix, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { ajouterBouche, ouvertureA } from '../bouche.js';
import { makeRue, makeMarche, makeBureau, makeStudio } from '../decors.js';

const DEFAUT = 'Martha';

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const SP = (typeof window !== 'undefined' && window.SPEC) || {};
  const plans3d = (SP.plans || []).filter(p => p.type === '3d').map(p => String(p.plan || 'rue'));
  const voulus = plans3d.length ? plans3d : ['rue', 'bureau', 'marche', 'studio'];
  const decors = {}, persos = {};
  for (const pl of voulus) {
    const [d, nom = DEFAUT] = pl.split(':');
    if (!decors[d]) decors[d] = d === 'bureau' ? makeBureau(R) : d === 'marche' ? makeMarche(R) : d === 'studio' ? makeStudio(R, '#eadfd2') : makeRue(R);
    if (!persos[nom]) { const L = await chargerHumain(nom, {}); await L.charger('Talking', 'Idle'); persos[nom] = { L, B: ajouterBouche(L) }; }
  }
  if (typeof window !== 'undefined') window.PARLE = { decors, persos };
  if (decors.studio) decors.studio.socle.visible = decors.studio.socle2.visible = false;
  // lumière douce du téléphone / de la vitrine, devant le visage
  const face = new THREE.SpotLight('#fff1e4', 3, 4, .7, 1, 2); face.castShadow = false;
  const env = SP.bouche, fps = SP.bouche_fps || 60;
  const ou = t => window.BOUCHE_TEST ? window.BOUCHE_TEST(t) : env ? ouvertureA(env, fps, t) : 0;

  // emplacement du personnage par décor (dos au décor le plus lisible)
  const PLACE = { rue: [V(.15, 0, -1.2), 0], marche: [V(0, 0, -.6), 0], bureau: [V(.35, 0, -.55), -.25], studio: [V(0, 0, -.5), 0] };

  return {
    S: { renderer: R.renderer },
    render(plan, lt, d, t) {
      const [dn, nom = DEFAUT] = String(plan || 'rue').split(':');
      const D = decors[dn] || Object.values(decors)[0], { L, B } = persos[nom] || Object.values(persos)[0];
      const [pos, yaw] = PLACE[dn] || PLACE.rue;
      D.scene.add(L); D.scene.add(face, face.target);
      L.position.copy(pos); L.rotation.set(0, yaw, 0);
      // corps : un peu de « Talking » (gestes) mêlé à l'attente
      L.poser([['Talking', 2 + t * .9, .55], ['Idle', 4 + t * .8, .45]]);
      L.updateMatrixWorld(true);
      const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), fw = V(0, 0, 1).applyQuaternion(q), cote = V(1, 0, 0).applyQuaternion(q);
      const tete = L.point('Head');
      // le téléphone tenu à bout de bras, légèrement au-dessus : petite dérive lente + tremblement de main
      const derive = Math.sin(t * .35) * .02, avance = .58 + Math.sin(t * .23) * .03;
      const cam = tete.clone().add(fw.clone().multiplyScalar(avance)).add(cote.clone().multiplyScalar(-.02 + derive)).add(V(0, .085, 0));
      // bras droit qui tient le téléphone (hors champ, on voit l'épaule partir vers l'objectif)
      L.bras('Right', cam.clone().add(cote.clone().multiplyScalar(-.2)).add(V(0, -.22, 0)).add(fw.clone().multiplyScalar(-.08)), L.point('RightArm').add(cote.clone().multiplyScalar(-.5)).add(V(0, -.3, -.2)));
      for (let k = 0; k < 3; k++) L.regard(cam, 1); // trois passes : le visage finit vraiment face à l'objectif
      const o = Math.min(1, Math.max(0, ou(t)));
      B.regler(o, 0);
      L.updateMatrixWorld(true);
      const h2 = L.point('Head');
      face.position.copy(cam).add(V(0, .25, 0)).add(cote.clone().multiplyScalar(-.25)); face.target.position.copy(h2); face.intensity = dn === 'bureau' || dn === 'studio' ? 1.5 : 3.5;
      R.camera(cam, h2.clone().add(V(0, .045, 0)), 44, t, { shake: 1.3, aperture: .02, maxblur: .02 });
      R.draw(D.scene, { bloom: dn === 'bureau' || dn === 'studio' ? .12 : .3, vig: .3 });
    },
  };
}
