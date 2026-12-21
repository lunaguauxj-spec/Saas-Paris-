// outil de mise au point de la bouche (non utilisé en vidéo)
import { THREE, V, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { ajouterBouche } from '../bouche.js';
import { makeStudio } from '../decors.js';
const NOM = new URLSearchParams(location.search).get('p') || 'Martha';
export async function init(canvas) {
  await polices(); const R = creerRendu(canvas); const St = makeStudio(R, '#e9dcc8'); St.socle.visible = St.socle2.visible = false;
  const L = await chargerHumain(NOM, {}); await L.charger('Idle', 'Talking'); St.scene.add(L);
  const B = ajouterBouche(L, { debug: false }); window.B = B;
  return { S: { renderer: R.renderer }, render(plan, lt, d) {
    const [o, zoom, side] = plan.split(',').map(Number);
    L.poser([['Idle', 1]]);
    const h = L.point('Head'); const f = L.point('LeftToeBase').sub(L.point('LeftFoot')); f.y = 0; f.normalize().multiplyScalar(-1);
    const sideV = new THREE.Vector3(-f.z, 0, f.x);
    const cam = h.clone().add(V(0, .02, 0)).add(f.clone().multiplyScalar(zoom)).add(sideV.multiplyScalar(side || 0));
    L.regard(cam, 1); B.regler(o, d || 0);
    L.updateMatrixWorld(true); const h2 = L.point('Head'); h2.y += .0; R.camera(cam, h2.add(f.clone().multiplyScalar(.1)).add(V(0,.03,0)), 30, 0, { shake: 0, aperture: .0001 }); R.draw(St.scene, { bloom: .1 });
  } };
}
