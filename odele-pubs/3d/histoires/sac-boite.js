// Histoire « sac boîte » : elle part dîner, perd ses clés au fond de son cabas, passe au sac boîte effet croco.
// Avatar fictif (animation 3D), produit modélisé d'après les photos réelles (img/photos/sac-boite).
import { THREE, V, P, E, mix, clamp, lerp3, path, srnd, creerRendu, polices } from '../moteur.js';
import { makePerso, repos, setFace, lookAt, blinkAt, marche, solveArm, handQuat, poseHand } from '../perso.js';
import { prepSacBoitePhoto, makeSacBoite, makeCles, makeRougeALevres, makeTel, makeEcran, makeCabas, chainette, makeSacShopping } from '../objets.js';
import { makeEntree, makeRue, makeStudio } from '../decors.js';

const LEA = { sexe: 'f', peau: 'doree', cheveux: '#2e1a10', meche: '#7a4a2a', manteau: '#7d5a44', manteau2: '#5e4232', col: '#c9b79c', bas: '#1d1a1c', chaussures: '#1a1412', ongles: '#9c2834' };

export async function init(canvas) {
  await polices(); await prepSacBoitePhoto();
  const R = creerRendu(canvas);
  const D = { entree: makeEntree(R), rue: makeRue(R), studio: makeStudio(R) };
  // personnage : un par décor (les objets three ne peuvent avoir qu'un parent)
  const lea = { entree: makePerso(LEA), rue: makePerso(LEA) };
  D.entree.scene.add(lea.entree.root); D.rue.scene.add(lea.rue.root);
  // objets
  const sacE = makeSacBoite('noir'); D.entree.scene.add(sacE.g);
  const sacR = makeSacBoite('noir'); D.rue.scene.add(sacR.g);
  const sacN = makeSacBoite('noir'), sacB = makeSacBoite('beige'); D.studio.scene.add(sacN.g, sacB.g);
  const cabas = makeCabas('#b8a487'); D.entree.scene.add(cabas);
  const shop = makeSacShopping(); shop.position.set(-.34, D.entree.plateauY, -1.09); shop.rotation.y = -.25; shop.scale.setScalar(.8); D.entree.scene.add(shop);
  const tel = makeTel(); D.entree.scene.add(tel);
  tel.screen.material = new THREE.MeshBasicMaterial({ map: makeEcran(['19:52'], 'Dîner · 20h00'), toneMapped: false });
  const cles = makeCles(), rouge = makeRougeALevres(), tel2 = makeTel('#3a2e2a'); D.entree.scene.add(cles, rouge, tel2);
  // objets qui tombent du cabas (plan « bazar »)
  const chute = cabas.bazar.children.map(m => { const c = m.clone(); c.visible = false; D.entree.scene.add(c); return c; });
  const rnd = srnd(77); const chuteV = chute.map(() => [V((rnd() - .5) * 1.4, -rnd() * .5, (rnd() - .2) * 1.0), V(rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 6 - 3), rnd() * .35]);

  const base = { phone: null };
  function porterTel(Pp, t, k = 1) {
    // téléphone tenu à hauteur de poitrine, écran vers le visage
    Pp.root.updateMatrixWorld(true); const w = Pp.root.matrixWorld, q = Pp.root.getWorldQuaternion(new THREE.Quaternion());
    const pos = V(-.04, mix(.95, 1.17, k), mix(.1, .27, k)).applyMatrix4(w);
    const face = V(0, 1.62, .05).applyMatrix4(w); const n = face.clone().sub(pos).normalize();
    const up = V(0, 0, 1).applyQuaternion(q).sub(n.clone().multiplyScalar(n.dot(V(0, 0, 1).applyQuaternion(q)))).normalize().negate();
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n);
    tel.position.copy(pos); tel.quaternion.setFromRotationMatrix(m);
    const wrist = pos.clone().sub(n.clone().multiplyScalar(.02)).sub(up.clone().multiplyScalar(.085));
    solveArm(Pp.armR, wrist, V(-.6, .9, -.3).applyMatrix4(w), handQuat(up, n));
    poseHand(Pp.armR.hand, .55, .5, .05);
  }
  // sac porté à la main (anse dans la main droite) : pendule sous la main
  function sacMain(Pp, S, swing, yaw) {
    const h = Pp.armR.hand.g; h.updateMatrixWorld(true);
    const grip = V(0, -.075, .02).applyMatrix4(h.matrixWorld);
    S.g.rotation.set(swing, yaw, 0); S.g.updateMatrixWorld(true);
    S.g.position.copy(grip).sub(S.prise.clone().applyQuaternion(S.g.quaternion));
  }

  function scene_entree(plan, lt, d, t) {
    const S = D.entree, L = lea.entree, k = clamp(lt / d);
    [tel, cles, rouge, tel2, cabas, sacE.g].forEach(o => o.visible = true); chute.forEach(c => c.visible = false);
    cabas.bazar.children.forEach(c => c.visible = true);
    cabas.rotation.set(0, 0, 0); cabas.position.set(.55, 0, .05); cabas.scale.setScalar(1);
    sacE.g.position.set(-.62, S.plateauY, -1.0); sacE.g.rotation.set(0, .35, 0); sacE.ouvrir(0); sacE.chaine('table');
    cles.position.set(-.3 - .35, S.plateauY + .012, -.98); cles.rotation.set(-Math.PI / 2, 0, .4); cles.visible = false;
    rouge.visible = false; tel2.visible = false;
    L.root.position.set(.2, 0, -.15); L.root.rotation.set(0, 0, 0);
    repos(L, t); setFace(L, 'neutre', blinkAt(t, d * .5 + t - lt)); lookAt(L, 0, 0);
    S.lampe.children[2] && 0;
    if (plan === 'retard') {
      // plongée zénithale qui descend vers elle ; elle lit l'heure, relève la tête, « oh ! »
      L.root.rotation.y = -.25;
      const up = P(lt, d * .45, d * .6);
      L.neckG.rotation.x = mix(.42, .05, E.out(up)); L.head.rotation.x = 0;
      setFace(L, up > .3 ? 'oh' : 'neutre'); lookAt(L, 0, mix(-.35, .05, up));
      porterTel(L, t, 1);
      const kc = E.inOut(clamp(lt / d));
      R.camera(path([V(.3, 3.4, .25), V(.6, 2.6, 1.0), V(.75, 1.75, 1.45)], kc), lerp3(V(.2, 1.0, -.15), V(.1, 1.5, -.15), kc), mix(38, 30, kc), t, { shake: .5, aperture: .006 });
      R.draw(S.scene, { bloom: .35 });
      return;
    }
    tel.visible = false;
    if (plan === 'fouille') {
      // vue subjective : on est dans ses yeux, ses mains fouillent le cabas posé sur la console
      cabas.position.set(-.3, S.plateauY, -.98); cabas.rotation.y = .1; sacE.g.visible = false;
      L.root.position.set(-.3, 0, -.46); L.root.rotation.y = Math.PI; 
      L.root.updateMatrixWorld(true);
      cabas.bazar.children.forEach((c, i) => { c.userData.p0 ??= c.position.clone(); c.position.copy(c.userData.p0); c.position.x += Math.sin(lt * 3 + i) * .015 * (i % 3); c.position.y += Math.max(0, Math.sin(lt * 4 + i * 1.7)) * .03 * (i % 2); });
      const hp = V(-.3 + Math.sin(lt * 4.2) * .08, S.plateauY + .27 + Math.sin(lt * 6.1) * .04, -.98 + Math.cos(lt * 3.3) * .02);
      solveArm(L.armR, hp, V(-.9, 1.0, .3), handQuat(V(Math.sin(lt * 4) * .3, -1, -.35), V(1, 0, 0)));
      poseHand(L.armR.hand, .35 + Math.sin(lt * 7) * .25, .3);
      const hp2 = V(-.18 + Math.sin(lt * 3.1 + 1) * .05, S.plateauY + .3 + Math.sin(lt * 5.2) * .03, -.97);
      solveArm(L.armL, hp2, V(.5, 1.0, .3), handQuat(V(-.2, -1, -.35), V(-1, 0, 0)));
      poseHand(L.armL.hand, .4 + Math.sin(lt * 6 + 1) * .2, .4);
      const kc = E.sine(k);
      R.camera(V(mix(-.58, -.52, kc), 1.82, mix(-.12, -.2, kc)), V(-.28, S.plateauY + .22, -.98), 36, t, { shake: 1.3, aperture: .01, roll: Math.sin(lt * 1.3) * .03 });
      R.draw(S.scene, { bloom: .35, vig: .5 });
      L.neckG.visible = true;
      return;
    }
    if (plan === 'bazar') {
      // plongée zénithale : le cabas renversé sur le parquet, tout son contenu étalé… et toujours pas de clés
      cabas.bazar.children.forEach(c => c.visible = false); sacE.g.visible = true; L.root.position.set(5, 0, 5);
      cabas.position.set(-.45, .2, .55); cabas.rotation.set(0, .5, Math.PI / 2);
      chute.forEach((c, i) => {
        const [v, sp, del] = chuteV[i]; c.visible = true;
        const kk = E.out5(P(lt, del * .5, del * .5 + .5));
        const a = i * 2.39996, rr = .16 + Math.sqrt(i) * .1;
        const end = V(-.2 + Math.cos(a) * rr, .03, .55 + Math.sin(a) * rr * 1.1);
        c.position.copy(V(-.3, .12, .5).lerp(end, kk)); c.position.y = mix(.12, .025 + (i % 4 === 3 ? .006 : .02), kk);
        c.rotation.set(i % 4 === 3 ? -Math.PI / 2 : (i % 4 === 1 ? Math.PI / 2 : 0), sp.y * (1 - kk) + i, 0);
      });
      const kc = E.inOut(k);
      R.camera(V(-.25 + Math.sin(kc * .6) * .05, mix(.95, 1.2, kc), .6), V(-.25, 0, .55), 40, t, { shake: .4, aperture: .002, roll: mix(.4, -.1, kc) });
      R.draw(S.scene, { bloom: .3 });
      return;
    }
    cabas.visible = false; L.root.position.set(1.4, 0, 1.6);
    if (plan === 'revele') {
      // le sac boîte attend sur la console, sous la lampe : travelling bas et lent, mise au point qui glisse
      const kc = E.inOut(k);
      sacE.g.rotation.y = .25;
      R.camera(path([V(-1.55, .95, .05), V(-1.25, .93, -.1), V(-.98, .94, -.3)], kc), V(-.62, S.plateauY + .09, -1.0), mix(30, 26, kc), t, { shake: .3, aperture: mix(.03, .012, kc), maxblur: .018 });
      R.draw(S.scene, { bloom: .5, vig: .5 });
      return;
    }
    if (plan === 'essentiel') {
      // vue du dessus : le rabat s'ouvre, téléphone, clés et rouge à lèvres entrent un à un
      sacE.g.rotation.y = 0; sacE.ouvrir(E.out(P(lt, 0, .5)));
      const bp = sacE.g.position, items = [[tel2, 0, V(-.035, .02, 0), [Math.PI / 2 - .2, 0, .1]], [cles, 1, V(.045, .06, .005), [Math.PI / 2, .3, 1.2]], [rouge, 2, V(.075, .03, -.012), [.15, 0, -.2]]];
      items.forEach(([o, i, off, rot]) => {
        const a = .35 + i * (d - .6) / 3.2, kk = E.out(P(lt, a, a + .55));
        o.visible = lt > a - .02;
        const end = bp.clone().add(off), start = end.clone().add(V(mix(-.25, .25, i / 2), .35, .25));
        o.position.copy(start.lerp(end, kk)); o.position.y += Math.sin(kk * Math.PI) * .05;
        o.rotation.set(rot[0] + (1 - kk) * 1.2, rot[1], rot[2] + (1 - kk) * 2);
      });
      R.camera(V(bp.x + .02, bp.y + mix(1.0, .88, k), bp.z + .4), V(bp.x, bp.y + .05, bp.z), 30, t, { shake: .4, aperture: .004, roll: mix(-.2, .05, E.sine(k)) });
      R.draw(S.scene, { bloom: .3 });
      return;
    }
    if (plan === 'forme') {
      // le rabat se referme, macro en orbite : croco, fermoir doré, chaîne marbrée
      sacE.ouvrir(1 - E.out(P(lt, 0, .55))); sacE.g.rotation.y = .1;
      const bp = sacE.g.position, a = mix(-.9, .4, E.inOut(k)), dd = mix(1.0, .82, E.inOut(k));
      R.camera(V(bp.x + Math.sin(a) * dd, bp.y + mix(.06, .14, k), bp.z + Math.cos(a) * dd), V(bp.x, bp.y + .08, bp.z), 30, t, { shake: .3, aperture: .02, maxblur: .02 });
      R.draw(S.scene, { bloom: .45, vig: .45 });
      return;
    }
  }

  function scene_rue(plan, lt, d, t) {
    const S = D.rue, L = lea.rue, k = clamp(lt / d);
    const v = .62, z = 1.2 - (t * v) % 1 * 0 - lt * v; // elle marche vers -z (s'éloigne) ou +z selon le plan
    repos(L, t);
    if (plan === 'main') {
      // travelling latéral à hauteur de main : elle marche, le sac se balance, guirlandes floues
      L.root.position.set(0, 0, mix(-2, -.2, k)); L.root.rotation.y = 0;
      const ph = lt * .95; marche(L, ph, .9);
      L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
      const sw = Math.sin(ph * Math.PI * 2);
      solveArm(L.armR, V(-.2, 1.02, .24 + sw * .01).applyMatrix4(w), V(-.5, .9, -.6).applyMatrix4(w), handQuat(V(.3, -.4, 1), V(.6, 0, -.2)));
      poseHand(L.armR.hand, .95, .7);
      solveArm(L.armL, V(.22, .92, .03 + sw * .1).applyMatrix4(w), V(.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1), V(-1, 0, 0)));
      setFace(L, 'sourire', blinkAt(lt, d * .4)); lookAt(L, 0, 0);
      sacR.chain.visible = false; sacR.ouvrir(0);
      sacMain(L, sacR, -Math.sin(ph * Math.PI * 2 - .6) * .06, -Math.PI / 2 + .25);
      const hp = sacR.g.position;
      R.camera(V(-1.05, .78, hp.z + .55), V(hp.x, .78, hp.z - .05), 32, t, { shake: 1, aperture: .016, maxblur: .02 });
      R.draw(S.scene, { bloom: .7, vig: .4 });
      return;
    }
    if (plan === 'epaule') {
      // de face : elle avance vers nous, sac à l'épaule par sa chaîne ; caméra qui recule
      L.root.position.set(0, 0, mix(-3.4, -2.1, k)); L.root.rotation.y = 0;
      const ph = lt * .9; marche(L, ph, .75);
      L.root.updateMatrixWorld(true); const w = L.root.matrixWorld;
      const sw = Math.sin(ph * Math.PI * 2);
      sacR.chain.visible = true; sacR.ouvrir(0);
      // sac contre la hanche droite
      sacR.g.rotation.set(.05, -Math.PI / 2 + .12, .05 + sw * .03); sacR.g.position.copy(V(-.27, .86, .02).applyMatrix4(w)); sacR.g.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(sacR.g.matrixWorld).invert();
      const loc = p => p.applyMatrix4(w).applyMatrix4(inv);
      const [A, B] = sacR.anchors;
      const curve = new THREE.CatmullRomCurve3([A, loc(V(-.21, 1.2, .1)), loc(V(-.165, 1.44, .02)), loc(V(-.15, 1.2, -.1)), B]);
      sacR.chaine(curve);
      solveArm(L.armR, loc(V(-.2, 1.12, .12)).applyMatrix4(sacR.g.matrixWorld), V(-.6, 1.0, -.4).applyMatrix4(w), handQuat(V(.1, 1, .2), V(1, 0, .2)));
      poseHand(L.armR.hand, .75, .6);
      solveArm(L.armL, V(.22, .92, .03 + sw * .1).applyMatrix4(w), V(.6, 1.0, -.5).applyMatrix4(w), handQuat(V(0, -1, .1), V(-1, 0, 0)));
      setFace(L, k > .45 ? 'rire' : 'sourire', blinkAt(lt, d * .3)); lookAt(L, mix(.1, 0, k), 0);
      L.neckG.rotation.y = mix(.15, 0, k);
      const lz = L.root.position.z;
      R.camera(V(.35, 1.35, lz + 2.3), V(0, 1.2, lz), 30, t, { shake: .9, aperture: .01 });
      R.draw(S.scene, { bloom: .7, vig: .4 });
      return;
    }
  }

  function scene_studio(plan, lt, d, t) {
    const S = D.studio, k = clamp(lt / d);
    S.socle.position.set(-.16, .06, 0); S.socle.scale.set(.55, 1, .55);
    S.socle2.position.set(.2, .1, -.22); S.socle2.scale.set(.7, 1, .7);
    sacN.g.position.set(-.16, .12, 0); sacN.g.rotation.y = mix(.5, .1, E.inOut(k)); sacN.ouvrir(0); sacN.chaine('table');
    sacB.g.position.set(.2, .2, -.22); sacB.g.rotation.y = mix(-.6, -.25, E.inOut(k)); sacB.ouvrir(0); sacB.chaine('table');
    S.cle.position.set(mix(1.4, .4, k), 1.9, 1.6);
    const kc = E.inOut(k);
    R.camera(V(mix(-.2, .15, kc), mix(.5, .62, kc), mix(2.3, 2.15, kc)), V(.03, .26, -.1), 30, t, { shake: .3, aperture: .006 });
    R.draw(S.scene, { bloom: .2, vig: .25, warm: .6 });
  }

  return {
    S: R,
    render(plan, lt, d, t) {
      if (['retard', 'fouille', 'bazar', 'revele', 'essentiel', 'forme'].includes(plan)) return scene_entree(plan, lt, d, t);
      if (['main', 'epaule'].includes(plan)) return scene_rue(plan, lt, d, t);
      return scene_studio(plan, lt, d, t);
    },
  };
}
