// « Article caché » version Noël : sur une table en bois, devant les lumières floues d'un sapin, un objet attend
// sous une housse en coton à cordon. Le cordon se desserre, la housse glisse : c'est le sac boîte ODELE.
// Le sac n'est jamais redessiné : ce sont les VRAIES photos produit (img/photos/sac-boite/detoure-0N.webp,
// détourées), posées dans la scène 3D. Seuls le décor et la housse sont en 3D.
import { THREE, V, P, E, mix, clamp, srnd, mesh, woodTex, creerRendu, polices } from '../moteur.js';

const PHOTOS = { noir: 'detoure-01', noirOuvert: 'detoure-02', beige: 'detoure-03', beigeOuvert: 'detoure-04' };

// fond : lumières de Noël floues (bokeh) peintes comme un arrière-plan photographié à grande ouverture
function fondBokeh(seed = 3) {
  const w = 1080, h = 1920, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const r = srnd(seed);
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1a110c'); g.addColorStop(.55, '#2a1a12'); g.addColorStop(1, '#160e0a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  // halo chaud d'une lampe à gauche, lueur du sapin à droite
  const halo = (cx, cy, rr, col) => { const q = x.createRadialGradient(cx, cy, 0, cx, cy, rr); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, w, h); };
  halo(140, 700, 620, 'rgba(255,170,90,.32)'); halo(760, 900, 700, 'rgba(255,150,70,.22)');
  // silhouette floue du sapin
  x.save(); x.filter = 'blur(50px)'; x.fillStyle = 'rgba(14,30,20,.85)';
  x.beginPath(); x.moveTo(760, 120); x.lineTo(1130, 1500); x.lineTo(390, 1500); x.closePath(); x.fill(); x.restore();
  // disques de bokeh : guirlande du sapin (doré), quelques boules rouges, guirlande au mur (blanc chaud)
  const disque = (cx, cy, rr, col, a) => {
    x.save(); x.globalCompositeOperation = 'lighter'; x.filter = `blur(${rr * .08}px)`;
    const q = x.createRadialGradient(cx, cy, rr * .2, cx, cy, rr); q.addColorStop(0, col.replace('A', a * .55)); q.addColorStop(.82, col.replace('A', a * .75)); q.addColorStop(.93, col.replace('A', a)); q.addColorStop(1, col.replace('A', 0));
    x.fillStyle = q; x.beginPath(); x.arc(cx, cy, rr, 0, Math.PI * 2); x.fill(); x.restore();
  };
  for (let i = 0; i < 260; i++) { // sapin
    const v = r(), y = 180 + v * 1250, half = 30 + v * 340, X = 760 + (r() * 2 - 1) * half;
    disque(X, y + (r() - .5) * 40, 11 + r() * 15, r() < .8 ? 'rgba(255,170,80,A)' : 'rgba(255,225,185,A)', .3 + r() * .45);
  }
  for (let i = 0; i < 18; i++) disque(560 + r() * 460, 500 + r() * 900, 13 + r() * 10, 'rgba(220,40,35,A)', .35 + r() * .3);
  for (let i = 0; i < 26; i++) { // guirlande en arc au mur, à gauche
    const u = i / 25, X = 20 + u * 470, Y = 380 + Math.sin(u * Math.PI) * 170 + u * 60;
    disque(X, Y, 10 + r() * 7, 'rgba(255,215,165,A)', .5 + r() * .35);
  }
  for (let i = 0; i < 18; i++) disque(r() * w, 1250 + r() * 400, 14 + r() * 14, 'rgba(255,200,130,A)', .12 + r() * .2); // reflets lointains
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ombre de contact douce sous le sac
function ombreTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const q = x.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(.45, 'rgba(0,0,0,.45)'); q.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = q; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
}

// housse en coton à cordon (enveloppe une boîte w×h×d), qui se desserre puis glisse en plis à ses pieds
function makeHousse(W, H, D, couleur = '#e3d7c3') {
  const g = new THREE.Group();
  const trame = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); const r = srnd(4);
    x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 512; i += 3) { x.fillStyle = `rgba(255,255,255,${.05 + r() * .06})`; x.fillRect(i, 0, 1.4, 512); x.fillStyle = `rgba(0,0,0,${.05 + r() * .06})`; x.fillRect(0, i, 512, 1.4); }
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},.07)`; x.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 4); return t; })();
  const mat = new THREE.MeshPhysicalMaterial({ color: couleur, roughness: 1, sheen: .5, sheenColor: '#fff4e4', sheenRoughness: .9, bumpMap: trame, bumpScale: .9, side: THREE.DoubleSide });
  const NU = 200, NV = 120, geo = new THREE.BufferGeometry(); const pos = new Float32Array((NU + 1) * (NV + 1) * 3), uv = new Float32Array((NU + 1) * (NV + 1) * 2), idx = [];
  for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = v * (NU + 1) + u, b = a + NU + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) { const n = (v * (NU + 1) + u) * 2; uv[n] = u / NU * 2.2; uv[n + 1] = v / NV * 1.4; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const col3 = new Float32Array(pos.length); geo.setAttribute('color', new THREE.BufferAttribute(col3, 3)); mat.vertexColors = true;
  g.add(mesh(geo, mat));
  // dessus fermé (fond plat) : un disque qui suit le col quand il est froncé
  const cordM = new THREE.MeshStandardMaterial({ color: '#d9ccb4', roughness: .95, bumpMap: trame, bumpScale: .5 });
  const cordons = [0, 1].map(() => { const c = mesh(new THREE.TubeGeometry(new THREE.LineCurve3(V(0, 0, 0), V(0, -.1, 0)), 8, .0024, 8), cordM); g.add(c); return c; });
  const noeuds = [0, 1].map(() => { const b = mesh(new THREE.SphereGeometry(.0065, 14, 10), cordM); b.scale.set(1, 1.4, 1); g.add(b); return b; });
  const rnd = srnd(12); const ph = Array.from({ length: 10 }, () => rnd() * 6.28);
  // bruit « ondes aléatoires » pour des plis de tissu irréguliers
  const ondes = Array.from({ length: 14 }, (_, i) => { const a = rnd() * 6.28, b = (rnd() - .5) * 1.2; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b), 18 + rnd() * 70, rnd() * 6.28]; });
  const bruit = (x, y, z) => { let n = 0; for (const [dx, dy, dz, f, p] of ondes) n += Math.sin((dx * x + dy * y + dz * z) * f + p) / f; return n * 18; };
  g.poser = (k) => {
    const kn = E.inOut(P(k, 0, .3)), kd = E.inOut(P(k, .25, 1)); // desserrage du col, puis descente
    const a = W / 2 + .03, b = D / 2 + .035, Hh = H + .06;
    const haut = mix(Hh, .04, kd), comp = 1 - haut / Hh; // compression du tissu tassé
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const th = u / NU * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), t = v / NV;
      const ex = Math.sign(c) * Math.pow(Math.abs(c), .5), ez = Math.sign(s) * Math.pow(Math.abs(s), .5);
      let y = t * haut, rx = a, rz = b;
      const fondK = clamp(1 - y / .025); rx *= 1 - fondK * fondK * .1; rz *= 1 - fondK * fondK * .1;
      // épaules en pente douce jusqu'au col froncé (le tissu tombe du cordon sur l'anse), collerette qui retombe au sommet
      const sz = clamp((t * Hh - (Hh - .16)) / .13), col = sz * sz * (3 - 2 * sz) * (1 - kn);
      const coll = clamp((t - .93) / .07) * (1 - kn) * (1 - kd);
      rx = mix(rx, .018, col) + coll * .026; rz = mix(rz, .015, col) + coll * .02;
      y -= coll * coll * .022;
      const x0 = ex * rx, z0 = ez * rz;
      // plis : fronces au col, plis souples et irréguliers sur les flancs, plis en accordéon quand elle descend
      let f = col * (.006 * Math.sin(th * 26 + ph[0]) + .004 * Math.sin(th * 43 + ph[1])) + coll * .012 * Math.sin(th * 9 + ph[7]);
      f += (1 - kn) * (1 - kd) * .007 * Math.sin(th * 7 + t * 9 + ph[8]) * clamp((t - .35) / .4) * (1 - coll);
      f += (1 - kd * .6) * bruit(x0, t * Hh, z0) * .0038;
      f += .006 * Math.sin(th * 3 + t * 5 + ph[2]) * (1 - col);
      const acc = comp * (.016 + .012 * Math.sin(th * 2 + ph[3])) * Math.sin(t * Math.PI * (7 + Math.sin(th + ph[4])) + 1.5 * Math.sin(th * 3 + ph[5]));
      f += acc + comp * .025 * Math.sin(t * Math.PI) + kd * .012 * (1 - t);
      const bomb = .045 * Math.sin(t * Math.PI) * (1 - kd) * (1 - col);
      const off = 1 + bomb + f / Math.max(rx, rz);
      const n = (v * (NU + 1) + u) * 3; pos[n] = x0 * off; pos[n + 2] = z0 * off; pos[n + 1] = y + comp * .006 * Math.sin(th * 5 + t * 9 + ph[6]);
      // ombrage des creux (le tissu est plus sombre au fond des plis)
      const sh = .62 + .38 * clamp(.5 + f / .014);
      col3[n] = col3[n + 1] = col3[n + 2] = sh;
    }
    geo.attributes.color.needsUpdate = true;
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    cordons.forEach((cd, i) => {
      const sg = i ? 1 : -1, y0 = mix(Hh - .045, haut - .01, kd), x0 = sg * mix(.02, a * .55, kn), z0 = mix(.018, b * .9, kn);
      const pend = mix(.12, .06, kn) * (1 - kd) + .01;
      const crv = new THREE.CatmullRomCurve3([V(x0, y0, z0), V(x0 + sg * .022, y0 - .025, z0 + .02), V(x0 + sg * .035, y0 - pend * .6, z0 + .028), V(x0 + sg * .03, y0 - pend, z0 + .03)]);
      cd.geometry.dispose(); cd.geometry = new THREE.TubeGeometry(crv, 30, .0024, 8); noeuds[i].position.copy(crv.getPoint(1));
    });
  };
  return g;
}

export async function init(canvas) {
  await polices();
  const R = creerRendu(canvas);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#140d09'); scene.environment = R.env; scene.environmentIntensity = .25;
  // table en bois (noyer chaud), arrière-plan bokeh
  const bois = woodTex('#5a3a24', 21, 1024, 256, 5); bois.repeat.set(2, 3);
  const table = mesh(new THREE.PlaneGeometry(4, 4.4), new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: bois, roughness: .42, clearcoat: .35, clearcoatRoughness: .3 }));
  table.rotation.x = -Math.PI / 2; table.position.z = .1; scene.add(table);
  const fond = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7.47), new THREE.MeshBasicMaterial({ map: fondBokeh(), toneMapped: false })); fond.position.set(0, .9, -2.6); scene.add(fond);
  // lumière : lampe chaude à gauche, contre-jour doré (sapin) à droite, ambiance basse
  scene.add(new THREE.HemisphereLight('#ffd9b0', '#2a160c', .35));
  const cle = new THREE.SpotLight('#ffd6a6', 6, 6, .5, .8, 2); cle.position.set(-1.0, .8, .7); cle.target.position.set(0, .12, 0); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.bias = -.0003; cle.shadow.normalBias = .004; scene.add(cle, cle.target);
  const contre = new THREE.SpotLight('#ffb35a', 7, 6, .6, .8, 2); contre.position.set(.8, .6, -1.2); contre.target.position.set(0, .12, 0); scene.add(contre, contre.target);
  // petites lumières floues au premier plan (guirlande posée sur la table)
  const ampM = new THREE.MeshBasicMaterial({ color: '#ffd08a', toneMapped: false });
  for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.006, 10, 8), ampM); b.position.set(-.34 + i * .085, .006, .3 + Math.sin(i * 1.3) * .03); b.userData.fl = i; scene.add(b); }
  // les vraies photos du sac (détourées), en panneau face caméra, posées sur la table
  const ld = new THREE.TextureLoader(); const tex = {};
  for (const [k, n] of Object.entries(PHOTOS)) { const t = await ld.loadAsync(`img/photos/sac-boite/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; tex[k] = t; }
  const ombre = ombreTex();
  const panneau = (largeur) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .02, toneMapped: false })); g.add(m);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ombre, transparent: true, depthWrite: false, color: '#000' })); sh.rotation.x = -Math.PI / 2; sh.position.y = .0015; g.add(sh);
    g.photo = (k, lum = 1) => { const t = tex[k]; m.material.map = t; m.material.needsUpdate = true; const ar = t.image.height / t.image.width; m.scale.set(largeur, largeur * ar, 1); m.position.y = largeur * ar / 2 - .004; m.material.color.setRGB(lum, lum * .97, lum * .92); sh.scale.set(largeur * .95, largeur * .32, 1); sh.position.z = .01; };
    g.face = (cam) => { g.rotation.y = Math.atan2(cam.x - g.position.x, cam.z - g.position.z); };
    return g;
  };
  const sac = panneau(.27), sac2 = panneau(.25); scene.add(sac, sac2);
  const housse = makeHousse(.2, .27, .09); scene.add(housse);
  const lum = (o, k) => { cle.intensity = mix(4.5, 7, k); contre.intensity = mix(5, 8, k); };
  const scintille = (t) => scene.children.forEach(o => { if (o.userData.fl !== undefined) o.scale.setScalar(.85 + .3 * Math.sin(t * 3 + o.userData.fl * 2.1)); });

  const plans = {
    // la housse fermée sur la table, devant le sapin : la caméra s'approche lentement
    intro(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      housse.visible = true; housse.position.set(0, 0, 0); housse.poser(0); sac.visible = false; sac2.visible = false; lum(0, 0); scintille(t);
      const cam = V(mix(.12, .05, k), mix(.42, .36, k), mix(1.5, 1.3, k));
      R.camera(cam, V(0, .15, 0), 30, t, { shake: .5, aperture: .012, maxblur: .016 });
      R.draw(scene, { bloom: .5, vig: .45, warm: 1 });
    },
    // le cordon se desserre, la housse glisse : le sac apparaît, la lumière monte
    ouvre(lt, d, t) {
      const k = clamp((lt - .15) / (d - .3)) * .82; // on coupe avant que la housse soit tout à fait à plat
      housse.visible = true; housse.poser(k); sac.visible = true; sac2.visible = false;
      const cam = V(.04, mix(.36, .33, E.sine(clamp(lt / d))), mix(1.3, 1.18, E.sine(clamp(lt / d))));
      sac.visible = k > .22; // le sac n'apparaît qu'une fois le col ouvert (sinon l'anse dépasse)
      sac.position.set(0, 0, 0); sac.photo('noir', mix(.55, 1, E.inOut(P(k, .35, 1)))); sac.face(cam); lum(0, E.inOut(P(k, .3, 1))); scintille(t);
      R.camera(cam, V(0, .14, 0), 30, t, { shake: .45, aperture: .012, maxblur: .016 });
      R.draw(scene, { bloom: .5, vig: .45, warm: 1 });
    },
    // décor seul (fond de la carte de fin)
    decor(lt, d, t) {
      housse.visible = false; sac.visible = false; sac2.visible = false; lum(0, 1); scintille(t);
      R.camera(V(0, .4, 1.5), V(0, .2, 0), 30, t, { shake: 0, aperture: .03, maxblur: .02 });
      R.draw(scene, { bloom: .5, vig: .45, warm: 1 });
    },
    // le sac seul, la caméra glisse vers lui (grande signature ODELE à l'écran)
    revele(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      housse.visible = false; sac.visible = true; sac2.visible = false; lum(0, 1); scintille(t);
      const cam = V(mix(-.15, .08, k), mix(.3, .26, k), mix(1.12, .98, k));
      sac.position.set(0, 0, 0); sac.photo('noir', 1); sac.face(V(0, 0, 1));
      R.camera(cam, V(0, .14, 0), 30, t, { shake: .35, aperture: .012, maxblur: .016 });
      R.draw(scene, { bloom: .45, vig: .45, warm: 1 });
    },
    // ouvert : l'intérieur
    interieur(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      housse.visible = false; sac.visible = true; sac2.visible = false; lum(0, 1); scintille(t);
      const cam = V(.02, mix(.36, .32, k), mix(1.08, .98, k));
      sac.position.set(0, 0, 0); sac.photo('noirOuvert', 1); sac.face(V(0, 0, 1));
      R.camera(cam, V(0, .13, 0), 30, t, { shake: .35, aperture: .012, maxblur: .016 });
      R.draw(scene, { bloom: .45, vig: .45, warm: 1 });
    },
    // les deux coloris côte à côte
    duo(lt, d, t) {
      const k = E.inOut(clamp(lt / d));
      housse.visible = false; sac.visible = true; sac2.visible = true; lum(0, 1); scintille(t);
      sac.position.set(-.11, 0, -.06); sac.photo('noir', 1); sac.face(V(0, 0, 1));
      sac2.position.set(.12, 0, .05); sac2.photo('beige', 1); sac2.face(V(0, 0, 1));
      const cam = V(mix(-.05, .05, k), .4, mix(1.72, 1.62, k));
      R.camera(cam, V(0, .14, 0), 30, t, { shake: .35, aperture: .012, maxblur: .016 });
      R.draw(scene, { bloom: .45, vig: .45, warm: 1 });
    },
  };
  return { S: R, render(plan, lt, d, t) { (plans[plan] || plans.intro)(lt, d, t); } };
}
