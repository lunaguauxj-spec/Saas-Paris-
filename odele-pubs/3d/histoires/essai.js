// Essai : personnage en studio, pour régler le visage et les vêtements.
import { THREE, V, creerRendu, P as K, E, mix } from '../moteur.js';
import { makeSacBoite, makeCles, makeCabas } from '../objets.js';
import { makePerso, repos, setFace, lookAt, marche } from '../perso.js';
export async function init(canvas) {
  const R = creerRendu(canvas);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#2a2420'); scene.environment = R.env; scene.environmentIntensity = .5;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ color: '#3a302a', roughness: .8 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const key = new THREE.SpotLight('#fff1e0', 12, 8, .5, .8, 2); key.position.set(1.2, 2.6, 2); key.target.position.set(0, 1.3, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0003; key.shadow.normalBias = .01; scene.add(key, key.target);
  const rim = new THREE.SpotLight('#9cc0ff', 14, 8, .6, .8, 2); rim.position.set(-1.4, 2.2, -1.6); rim.target.position.set(0, 1.4, 0); scene.add(rim, rim.target);
  scene.add(new THREE.HemisphereLight('#ffe2c8', '#30241c', .4));
  const F = makePerso({ sexe: 'f' }); scene.add(F.root);
  const M = makePerso({ sexe: 'm', manteau: '#4a3a2c', manteau2: '#3a2c20', col: '#2c3e50', peau: 'mate', cheveux: '#1a120c', bas: '#2a3240' }); M.root.position.x = .9; scene.add(M.root);
  const sacs = { noir: makeSacBoite('noir'), beige: makeSacBoite('beige') };
  sacs.noir.g.position.set(-1.6, 0, 1.2); sacs.beige.g.position.set(-1.3, 0, 1.2); sacs.beige.g.rotation.y = -.5; sacs.noir.g.rotation.y = .4; scene.add(sacs.noir.g, sacs.beige.g);
  const cabas = makeCabas(); cabas.position.set(-2.2, 0, 1); scene.add(cabas);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .02, 48), new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: .7 })); ped.position.set(-1.45, -.009, 1.2); ped.receiveShadow = true; scene.add(ped);
  const k2 = new THREE.SpotLight('#fff4e8', 2.2, 4, .5, .7, 2); k2.position.set(-1.0, .9, 2.0); k2.target.position.set(-1.45, .1, 1.2); k2.castShadow = true; scene.add(k2, k2.target);
  return { S: R, render(plan, lt, d, t) {
    repos(F, t); repos(M, t);
    const [kind, arg] = plan.split('-');
    setFace(F, arg || 'neutre'); setFace(M, arg || 'neutre'); lookAt(F, 0, 0);
    if (kind === 'marche') { marche(F, lt * .9); }
    if (kind === 'sac') { sacs.noir.ouvrir(+(arg || 0)); sacs.beige.ouvrir(0); R.camera(V(-1.65, .3, 2.05), V(-1.6, .1, 1.2), 30, t, { shake: 0, aperture: .002 }); R.draw(scene); return; }
    if (kind === 'sactop') { sacs.noir.ouvrir(1); R.camera(V(-1.6, .7, 1.6), V(-1.6, .08, 1.2), 30, t, { shake: 0, aperture: .002 }); R.draw(scene); return; }
    if (kind === 'cabas') { R.camera(V(-2.2, .6, 2.0), V(-2.2, .25, 1), 30, t, { shake: 0, aperture: .002 }); R.draw(scene); return; }
    const tgt = kind === 'visage' ? V(0, 1.6, 0) : kind === 'buste' ? V(0, 1.4, 0) : kind === 'homme' ? V(.9, 1.62, 0) : V(.45, .95, 0);
    const pos = kind === 'visage' ? V(.25, 1.62, .9) : kind === 'buste' ? V(.5, 1.5, 1.6) : kind === 'homme' ? V(1.1, 1.64, .95) : V(.45, 1.1, 4.6);
    R.camera(pos, tgt, 30, t, { shake: 0, aperture: .004 });
    R.draw(scene);
  } };
}
