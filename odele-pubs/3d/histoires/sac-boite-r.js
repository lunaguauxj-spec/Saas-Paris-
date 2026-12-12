// Histoire « sac boîte », version avatars réalistes (humain.js : personnage Mixamo + capture de mouvement).
// Elle part dîner, perd ses clés au fond de son cabas, passe au sac boîte effet croco. Personnage fictif.
import { THREE, V, P, E, mix, clamp, lerp3, path, srnd, creerRendu, polices } from '../moteur.js';
import { chargerHumain } from '../humain.js';
import { prepSacBoitePhoto, makeSacBoite, makeCles, makeRougeALevres, makeTel, makeEcran, makeCabas, chainette, makeSacShopping } from '../objets.js';
import { makeEntree, makeRue, makeStudio } from '../decors.js';

const PERSO = 'Louise', TENUE = {};

export async function init(canvas) {
  await polices(); await prepSacBoitePhoto();
  const R = creerRendu(canvas);
  const D = { entree: makeEntree(R), rue: makeRue(R), studio: makeStudio(R) };
  // personnage : un par décor (les objets three ne peuvent avoir qu'un parent)
  const lea = { entree: await chargerHumain(PERSO, { tenue: TENUE }), rue: await chargerHumain(PERSO, { tenue: TENUE }) };
  await lea.entree.charger('Idle', 'Standing_Idle', 'Standing_Idle_02', 'Texting_While_Standing'); await lea.rue.charger('Walking', 'Idle');
  D.entree.scene.add(lea.entree); D.rue.scene.add(lea.rue);
  // lumière d'appoint douce sur le visage (comme un réflecteur de tournage)
  for (const S of [D.entree, D.rue]) { const f = new THREE.SpotLight('#ffe9d6', S === D.rue ? 6 : 3, 6, .5, .9, 2); f.castShadow = false; S.scene.add(f, f.target); S.appoint = f; }
  const appoint = (S, pos, cible) => { S.appoint.position.copy(pos); S.appoint.target.position.copy(cible); };
  // objets
  const sacE = makeSacBoite('noir'); D.entree.scene.add(sacE.g);
  const sacR = makeSacBoite('noir'); D.rue.scene.add(sacR.g);
  const sacN = makeSacBoite('noir'), sacB = makeSacBoite('beige'); D.studio.scene.add(sacN.g, sacB.g);
  const cabas = makeCabas('#b8a487'); D.entree.scene.add(cabas);
  { const vp = D.entree.scene.getObjectByName('vide-poche'); if (vp) vp.visible = false; } // le sac boîte se pose à sa place
  const shop = makeSacShopping(); shop.position.set(-.34, D.entree.plateauY, -1.09); shop.rotation.y = -.25; shop.scale.setScalar(.8); D.entree.scene.add(shop);
  const tel = makeTel(); D.entree.scene.add(tel);
  tel.screen.material = new THREE.MeshBasicMaterial({ map: makeEcran(['19:52'], 'Dîner · 20h00'), toneMapped: false });
  const cles = makeCles(), rouge = makeRougeALevres(), tel2 = makeTel('#3a2e2a'); D.entree.scene.add(cles, rouge, tel2);
  // objets qui tombent du cabas (plan « bazar »)
  const chute = cabas.bazar.children.map(m => { const c = m.clone(); c.visible = false; D.entree.scene.add(c); return c; });
  const rnd = srnd(77); const chuteV = chute.map(() => [V((rnd() - .5) * 1.4, -rnd() * .5, (rnd() - .2) * 1.0), V(rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 6 - 3), rnd() * .35]);

  const base = { phone: null };
  // le clip « Idle » se tord beaucoup : on reste dans la portion calme (debout, face) avec une légère respiration
  const calme = t => 3.9 + .14 * Math.sin(t * .8);
  // réglages de prise (modifiables pour les essais)
  const PRISE = { cf: .085, cn: .036, cl: .004, f: -.3, pouce: .25 };
  function porterTel(H, t, k = 1) {
    // prise naturelle « en lecture » : téléphone debout, dos posé contre la paume et les doigts (tendus derrière),
    // bouts des doigts au ras du bord haut, pouce le long de la tranche : rien ne passe devant l'écran ni à travers
    H.updateMatrixWorld(true); const w = H.matrixWorld;
    const tete = H.point('Head'), cible = V(-.05, mix(1.0, 1.1, k), mix(.22, .3, k)).applyMatrix4(w);
    const n = tete.clone().sub(cible).normalize();
    const haut0 = V(0, 1, 0), doigts = haut0.sub(n.clone().multiplyScalar(n.y)).normalize();
    H.bras('Right', cible, V(-.35, .55, -.05).applyMatrix4(w), { doigts, paume: n });
    H.doigts('Right', PRISE.f, PRISE.pouce);
    const r = H.repere('Right');
    const haut = r.f, ecran = r.n, larg = new THREE.Vector3().crossVectors(haut, ecran).normalize();
    tel.position.copy(r.o).add(r.f.clone().multiplyScalar(PRISE.cf)).add(r.n.clone().multiplyScalar(PRISE.cn)).add(r.lat.clone().multiplyScalar(PRISE.cl));
    tel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(larg, haut, ecran));
    return tel.position.clone();
  }
  if (typeof window !== 'undefined') window.PRISE = PRISE;
  // sac porté à la main (anse dans la main droite) : pendule sous la main
  function sacMain(H, S, swing, yaw) {
    const p = H.prise('Right', V(0, .095, .025));
    S.g.rotation.set(swing, yaw, 0); S.g.updateMatrixWorld(true);
    S.g.position.copy(p.p).sub(S.prise.clone().applyQuaternion(S.g.quaternion));
  }

  function scene_entree(plan, lt, d, t) {
    const S = D.entree, L = lea.entree, k = clamp(lt / d);
    [tel, cles, rouge, tel2, cabas, sacE.g, shop].forEach(o => o.visible = true); chute.forEach(c => c.visible = false);
    cabas.bazar.children.forEach(c => c.visible = true);
    cabas.rotation.set(0, 0, 0); cabas.position.set(.55, 0, .05); cabas.scale.setScalar(1);
    sacE.g.position.set(-.62, S.plateauY, -1.0); sacE.g.rotation.set(0, .35, 0); sacE.ouvrir(0); sacE.chaine('table');
    cles.position.set(-.3 - .35, S.plateauY + .012, -.98); cles.rotation.set(-Math.PI / 2, 0, .4); cles.visible = false;
    rouge.visible = false; tel2.visible = false;
    L.visible = true; L.position.set(.2, 0, -.15); L.rotation.set(0, 0, 0); L.poser([['Idle', calme(t)]]);
    if (plan === 'retard') {
      // 1) par-dessus son épaule droite : on voit nettement l'écran (19:52) et la main qui tient le téléphone
      // 2) contrechamp 3/4 face : elle relève la tête vers la porte
      L.rotation.y = -.25; L.poser([['Idle', calme(t)]]);
      const coupe = d * .5, up = E.out(P(lt, coupe + .15, coupe + .6));
      const pt = porterTel(L, t, 1);
      L.regard(pt.clone().lerp(V(1.4, 1.6, 1.2), up));
      appoint(S, V(.9, 1.9, 1.2), L.point('Head'));
      const w = L.matrixWorld;
      if (lt < coupe) {
        const k = E.inOut(clamp(lt / coupe));
        R.camera(V(mix(-.4, -.34, k), mix(1.78, 1.72, k), mix(-.2, -.14, k)).applyMatrix4(w), pt, mix(34, 28, k), t, { shake: .4, aperture: .006 });
      } else {
        const k = E.inOut(clamp((lt - coupe) / (d - coupe)));
        R.camera(V(mix(.48, .4, k), mix(1.5, 1.48, k), mix(1.55, 1.35, k)).applyMatrix4(w), V(-.02, mix(1.34, 1.38, k), 0).applyMatrix4(w), 34, t, { shake: .5, aperture: .008 });
      }
      R.draw(S.scene, { bloom: .1 });
      return;
    }
    tel.visible = false;
    if (plan === 'fouille') {
      // par-dessus l'épaule : ses deux mains fouillent le cabas posé sur la console
      cabas.position.set(-.3, S.plateauY, -.98); cabas.rotation.y = .1; sacE.g.visible = false;
      L.position.set(-.3, 0, -.5); L.rotation.y = Math.PI; L.poser([['Idle', calme(t)]]);
      cabas.bazar.children.forEach((c, i) => { c.userData.p0 ??= c.position.clone(); c.position.copy(c.userData.p0); c.position.x += Math.sin(lt * 3 + i) * .015 * (i % 3); c.position.y += Math.max(0, Math.sin(lt * 4 + i * 1.7)) * .03 * (i % 2); });
      const hp = V(-.36 + Math.sin(lt * 4.2) * .05, S.plateauY + .4 + Math.sin(lt * 6.1) * .03, -.97 + Math.cos(lt * 3.3) * .015);
      L.bras('Right', hp, V(-.9, 1.0, -.2), { doigts: V(Math.sin(lt * 4) * .3, -1, -.3), paume: V(1, 0, 0) }); L.doigts('Right', .3 + Math.sin(lt * 7) * .25, .3);
      const hp2 = V(-.24 + Math.sin(lt * 3.1 + 1) * .04, S.plateauY + .41 + Math.sin(lt * 5.2) * .03, -.97);
      L.bras('Left', hp2, V(.4, 1.0, -.2), { doigts: V(-.2, -1, -.3), paume: V(-1, 0, 0) }); L.doigts('Left', .35 + Math.sin(lt * 6 + 1) * .2, .4);
      L.regard(V(-.3, S.plateauY + .1, -.98));
      const kc = E.sine(k);
      appoint(S, V(.6, 1.7, -.3), V(-.3, S.plateauY + .2, -.98)); S.appoint.intensity = 1.2;
      R.camera(V(mix(.55, .5, kc), mix(1.48, 1.45, kc), mix(.1, 0, kc)), V(-.32, S.plateauY + .2, -.9), 38, t, { shake: .8, aperture: .008 });
      R.draw(S.scene, { bloom: .05, vig: .45 });
      S.appoint.intensity = 3;
      return;
    }
    if (plan === 'bazar') {
      // de côté : le grand sac déborde sur la console ; elle souffle, le laisse et tourne la tête vers le sac boîte
      shop.visible = false; cabas.position.set(-.62, S.plateauY, -.98); cabas.rotation.y = .1; sacE.g.position.set(-.16, S.plateauY, -1.0); sacE.g.rotation.y = -.35;
      L.position.set(-.38, 0, -.5); L.rotation.y = Math.PI; L.poser([['Idle', calme(t)]]);
      const tourne = E.inOut(P(lt, d * .3, d * .7));
      L.regard(V(-.62, S.plateauY + .2, -.98).lerp(V(-.14, S.plateauY + .1, -1.0), tourne));
      appoint(S, V(.6, 1.7, -.1), L.point('Head')); S.appoint.intensity = 1.8;
      const kc = E.inOut(k);
      R.camera(V(mix(.62, .55, kc), mix(1.46, 1.44, kc), mix(.3, .2, kc)), V(-.36, mix(1.14, 1.1, kc), -.95), 40, t, { shake: .6, aperture: .008 });
      R.draw(S.scene, { bloom: .1, vig: .45 });
      S.appoint.intensity = 3;
      return;
    }
    cabas.visible = false; L.visible = false;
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
      const bp = sacE.g.position, items = [[tel2, 0, V(-.048, .074, -.014), [-.1, 0, .05]], [cles, 1, V(.045, .06, .005), [Math.PI / 2, .3, 1.2]], [rouge, 2, V(.075, .03, -.012), [.15, 0, -.2]]];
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
      const bp = sacE.g.position, a = mix(-.45, .45, E.inOut(k)), dd = mix(.95, .8, E.inOut(k));
      R.camera(V(bp.x + Math.sin(a) * dd, bp.y + mix(.06, .14, k), bp.z + Math.cos(a) * dd), V(bp.x, bp.y + .08, bp.z), 30, t, { shake: .3, aperture: .02, maxblur: .02 });
      R.draw(S.scene, { bloom: .45, vig: .45 });
      return;
    }
  }

  function scene_rue(plan, lt, d, t) {
    const S = D.rue, L = lea.rue, k = clamp(lt / d), v = L.vitesse('Walking') || 1.1;
    L.poser([['Walking', lt]]);
    if (plan === 'main') {
      // travelling latéral à hauteur de main : elle marche vers nous, le sac se balance, guirlandes floues
      L.position.set(0, 0, -1.6 + lt * v); L.rotation.y = 0; L.updateMatrixWorld(true); const w = L.matrixWorld;
      const ph = lt / L.duree('Walking') * Math.PI * 2;
      L.bras('Right', V(-.21, .84, .06 + Math.sin(ph) * .02).applyMatrix4(w), V(-.5, 1.1, -.6).applyMatrix4(w), { doigts: V(.05, -1, .15), paume: V(1, 0, .1) });
      L.doigts('Right', .8, .6);
      sacR.chain.visible = false; sacR.ouvrir(0);
      sacMain(L, sacR, -Math.sin(ph - .6) * .05, -Math.PI / 2 + .25);
      const hp = sacR.g.position;
      appoint(S, V(-1.2, 1.4, hp.z + 1.0), hp.clone().add(V(0, .3, 0)));
      R.camera(V(-1.0, .82, hp.z + .6), V(hp.x, .8, hp.z - .05), 32, t, { shake: 1, aperture: .016, maxblur: .02 });
      R.draw(S.scene, { bloom: .6, vig: .4 });
      return;
    }
    if (plan === 'epaule') {
      // de face : elle avance vers nous, sac à l'épaule par sa chaîne ; caméra qui recule
      L.position.set(0, 0, -3.3 + lt * v); L.rotation.y = 0; L.updateMatrixWorld(true); const w = L.matrixWorld;
      const ph = lt / L.duree('Walking') * Math.PI * 2;
      sacR.chain.visible = true; sacR.ouvrir(0);
      const epR = L.point('RightArm').lerp(L.point('RightShoulder'), .35), hanche = L.point('RightUpLeg');
      sacR.g.rotation.set(.05, -Math.PI / 2 + .12, .04 + Math.sin(ph) * .03);
      sacR.g.position.copy(hanche).add(V(-.1, -.08, .06)); sacR.g.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(sacR.g.matrixWorld).invert(), loc = p => p.clone().applyMatrix4(inv);
      const [A, B] = sacR.anchors;
      const sommet = epR.clone().add(V(0, .075, 0));
      sacR.chaine(new THREE.CatmullRomCurve3([A, loc(sommet.clone().add(V(-.04, -.2, .1))), loc(sommet.clone().add(V(0, 0, .04))), loc(sommet.clone().add(V(.02, -.05, -.08))), loc(sommet.clone().add(V(0, -.25, -.1))), B]));
      // main droite posée sur la chaîne
      L.bras('Right', sommet.clone().add(V(-.06, -.2, .1)), V(-.6, 1.0, -.4).applyMatrix4(w), { doigts: V(0, 1, .1), paume: V(1, 0, -.3) }); L.doigts('Right', .7, .6);
      const lz = L.position.z, tete = L.point('Head');
      L.regard(V(.35, 1.4, lz + 2.4), .6);
      appoint(S, V(.6, 2.0, lz + 1.6), tete);
      R.camera(V(.35, 1.5, lz + 2.4), V(0, 1.5, lz), 32, t, { shake: .9, aperture: .01 });
      R.draw(S.scene, { bloom: .6, vig: .4 });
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
