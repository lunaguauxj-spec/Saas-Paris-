// outil de mise au point (non utilisé en vidéo) : gros plans des visages
import { THREE, V, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { makeStudio } from '../decors.js';
const NOMS = ['Louise', 'Jennifer', 'Elizabeth', 'Martha', 'Megan', 'Sophie', 'Olivia', 'Michelle', 'Jody'];
export async function init(canvas) {
  await polices(); const R = creerRendu(canvas); const St = makeStudio(R, '#e9dcc8'); St.socle.visible = St.socle2.visible = false;
  const P = [];
  for (let i = 0; i < NOMS.length; i++) { const L = await chargerHumain(NOMS[i], {}); await L.charger('Idle'); L.position.set(i * 1.2 - 4, 0, 0); St.scene.add(L); P.push(L); }
  const S = { renderer: R.renderer, R, P };
  return { S, render(plan, lt) {
    const i = +plan; P.forEach(L => L.poser([['Idle', 1]]));
    const L = P[i]; const h = L.point('Head'); const f = L.point('LeftToeBase').sub(L.point('LeftFoot')); f.y = 0; f.normalize(); h.y += .06; const cam = h.clone().add(f.multiplyScalar(-.55));
    L.regard(cam, 1); L.updateMatrixWorld(true); const h2 = L.point('Head'); h2.y += .05; R.camera(cam, h2, 30, 0, { shake: 0, aperture: .0001 }); R.draw(St.scene, { bloom: .1 });
  } };
}
