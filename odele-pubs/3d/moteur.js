// Moteur 3D v2 des pubs ODELE : rendu déterministe image par image (three.js), pour les « histoires » animées.
// Rendu : profondeur de champ + halo des lumières (bloom) + étalonnage ciné (contraste, ombres froides,
// hautes lumières chaudes, vignette, légère aberration). Les histoires sont dans 3d/histoires/<nom>.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export { THREE, RoundedBoxGeometry };
export const W = 1080, H = 1920, TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const P = (t, a, b) => clamp((t - a) / (b - a));
export const mix = (a, b, k) => a + (b - a) * k;
export const E = {
  out: k => 1 - Math.pow(1 - k, 3), in: k => k * k * k, out5: k => 1 - Math.pow(1 - k, 5),
  inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  sine: k => -(Math.cos(Math.PI * k) - 1) / 2,
  back: k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
  elastic: k => k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - .75) * TAU / 3) + 1,
};
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const lerp3 = (a, b, k) => a.clone().lerp(b, k);
export const srnd = s => { let x = s; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
export const Q = (x, y, z, o = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, o));
// courbe de caméra : plusieurs points clés, interpolation douce
export const path = (pts, k) => { const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); return c.getPoint(clamp(k)); };

/* ---------------------------------------------------------------- textures */
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function grainTex(seed = 3, n = 9000, size = 512, rmax = 2.2) {
  const r = srnd(seed);
  const t = canvasTex(size, size, (x, w, h) => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const v = 100 + r() * 60; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.arc(r() * w, r() * h, .6 + r() * rmax, 0, TAU); x.fill(); }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export function roundRect(c, x, y, w, h, r) {
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
}
export const shapeOf = (fn, ...a) => { const s = new THREE.Shape(); fn(s, ...a); return s; };
// Motif « effet croco » : écailles rectangulaires en quinconce, sillons sombres, reflet sur chaque écaille.
// Renvoie { map, bump } (bump : sillons en creux), textures répétables.
export function crocoTex(base, { seed = 1, w = 1024, h = 1024, rows = 9, gloss = .35, dark = .55, groove = 'rgba(0,0,0,.55)', doux = 1, reg = 0 } = {}) {
  const r = srnd(seed), cells = [];
  // rangées d'écailles du « ventre » : longs sillons horizontaux, écailles larges et bombées, sillons fins
  let y = 0;
  for (let i = 0; i < rows * 2 && y < h; i++) {
    const rh = h / rows * (.8 + r() * .4); let x = -r() * 80;
    while (x < w) {
      const cw = rh * (reg ? 1.15 + r() * .7 : .9 + r() * 1.8), j = (s = rh) => () => (r() - .5) * s * (reg ? .14 : .3), add = (X, Y, W2, H2) => { const J = j(Math.min(W2, H2)); cells.push([X, Y, W2, H2, 2.5 + r() * 1.5, [J(), J(), J(), J(), J(), J(), J(), J()], r()]); };
      const q = reg ? .5 + r() * .5 : r();
      if (q < .22) { const k = .35 + r() * .3; add(x, y, cw, rh * k); add(x, y + rh * k, cw * .5, rh * (1 - k)); add(x + cw * .5, y + rh * k, cw * .5, rh * (1 - k)); }
      else if (q < .4) { const k = .4 + r() * .2; add(x, y, cw * k, rh); add(x + cw * k, y, cw * (1 - k), rh); }
      else add(x, y, cw, rh);
      x += cw;
    }
    y += rh;
  }
  const poly = (c, X, Y, CW, RH, J) => {
    // quadrilatère irrégulier aux coins légèrement arrondis
    const p = [[X + J[0], Y + J[1]], [X + CW + J[2], Y + J[3]], [X + CW + J[4], Y + RH + J[5]], [X + J[6], Y + RH + J[7]]];
    const m = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    c.moveTo(...m(p[0], p[1], .3));
    for (let i = 0; i < 4; i++) { const A = p[(i + 1) % 4], B = p[(i + 2) % 4], P0 = p[i]; c.lineTo(...m(P0, A, .7)); c.quadraticCurveTo(A[0], A[1], ...m(A, B, .3)); }
    c.closePath();
  };
  const draw = bump => c => {
    c.fillStyle = bump ? (doux < 1 ? '#686868' : '#202020') : base; c.fillRect(0, 0, w, h);
    if (!bump) { c.fillStyle = groove; c.fillRect(0, 0, w, h); }
    for (const [x, y0, cw, rh, g, J, v] of cells) {
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        const X = x + ox + g / 2, Y = y0 + oy + g / 2, CW = cw - g, RH = rh - g;
        if (X > w + 20 || Y > h + 20 || X + CW < -20 || Y + RH < -20) continue;
        c.beginPath(); poly(c, X, Y, CW, RH, J);
        if (bump) { c.save(); c.translate(X + CW / 2, Y + RH / 2); c.scale(CW / RH, 1); const gr = c.createRadialGradient(0, -RH * .08, 1, 0, 0, RH * .62); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.55, '#f0f0f0'); gr.addColorStop(.85, '#c4c4c4'); gr.addColorStop(1, '#8a8a8a'); c.fillStyle = gr; c.fill(); c.restore(); }
        else {
          c.fillStyle = base; c.fill();
          c.fillStyle = v < .5 ? `rgba(0,0,0,${(.5 - v) * .12 * doux})` : `rgba(255,255,255,${(v - .5) * .08 * doux})`; c.fill();
          const gr = c.createLinearGradient(X, Y, X + CW * .3, Y + RH);
          gr.addColorStop(0, `rgba(255,255,255,${gloss * .14 * doux})`); gr.addColorStop(.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, `rgba(0,0,0,${dark * .14 * doux})`);
          c.fillStyle = gr; c.fill();
        }
      }
    }
  };
  const map = canvasTex(w, h, draw(false)), bump = canvasTex(w, h, draw(true), false);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return { map, bump };
}
export function bokehTex() {
  return canvasTex(128, 128, (x) => {
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.85)'); gr.addColorStop(.82, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  });
}
export function woodTex(base, seed, w = 1024, h = 256, planks = 4) {
  const r = srnd(seed);
  const t = canvasTex(w, h, (x) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let p = 0; p < planks; p++) {
      const y0 = p * h / planks; x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,220,180'},${.04 + r() * .06})`; x.fillRect(0, y0, w, h / planks);
      for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(0,0,0,${.05 + r() * .1})`; x.lineWidth = .5 + r() * 2; x.beginPath(); const yy = y0 + r() * h / planks; x.moveTo(0, yy); for (let s = 0; s <= w; s += 32) x.lineTo(s, yy + Math.sin(s * .01 + r() * 2) * 3); x.stroke(); }
      x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, y0, w, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// tube effilé le long d'une courbe (mèches de cheveux, sourcils, anses)
export function taperTube(curve, r0, r1, seg = 48, radial = 12, flat = 1) {
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pa = g.attributes.position, fr = curve.computeFrenetFrames(seg, false);
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, c = curve.getPointAt(u), rr = mix(r0, r1, Math.pow(u, 1.2));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j; const v = V(pa.getX(k), pa.getY(k), pa.getZ(k)).sub(c);
      const n = v.dot(fr.normals[i]), b = v.dot(fr.binormals[i]);
      const p = c.clone().add(fr.normals[i].clone().multiplyScalar(n * rr)).add(fr.binormals[i].clone().multiplyScalar(b * rr * flat));
      pa.setXYZ(k, p.x, p.y, p.z);
    }
  }
  g.computeVertexNormals(); return g;
}
export const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; return m; };
export const capsule = (r, len, m, rs = 16) => mesh(new THREE.CapsuleGeometry(r, len, 8, rs), m);
export const sphere = (r, m, ws = 32, hs = 24) => mesh(new THREE.SphereGeometry(r, ws, hs), m);

/* ---------------------------------------------------------------- étalonnage */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vig: { value: .32 }, ca: { value: .0016 }, warm: { value: 1 }, lift: { value: .02 }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float vig, ca, warm, lift, time; varying vec2 vUv;
    void main(){
      vec2 d = vUv - .5;
      float r = texture2D(tDiffuse, vUv + d * ca).r, g = texture2D(tDiffuse, vUv).g, b = texture2D(tDiffuse, vUv - d * ca).b;
      vec3 c = vec3(r, g, b);
      // contraste doux en S
      c = mix(c, c * c * (3.0 - 2.0 * c), .35);
      // ombres légèrement froides, hautes lumières chaudes
      float l = dot(c, vec3(.299, .587, .114));
      c += warm * (vec3(-.012, .0, .028) * (1. - l) * (1. - l) + vec3(.03, .012, -.022) * l * l);
      c = c * (1. - lift) + lift * vec3(.06, .055, .07);
      // vignette
      c *= 1. - vig * smoothstep(.25, .85, length(d * vec2(1., 1.25)));
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
};

/* ---------------------------------------------------------------- rendu */
export function creerRendu(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cam = new THREE.PerspectiveCamera(32, W / H, .01, 60);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
  const rp = new RenderPass(new THREE.Scene(), cam);
  const bokeh = new BokehPass(rp.scene, cam, { focus: 1, aperture: .01, maxblur: .012 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), .3, .4, 1.05);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(rp); composer.addPass(bokeh); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);
  const env = (renderer2 => { const pm = new THREE.PMREMGenerator(renderer2); return pm.fromScene(new RoomEnvironment(), .04).texture; })(renderer);
  const R = {
    renderer, cam, composer, rp, bokeh, bloom, grade, env,
    // caméra : position, cible, focale, tremblement « à la main », mise au point
    camera(pos, tgt, fov, t, { shake = 1, focus, aperture = .012, maxblur = .014, roll = 0 } = {}) {
      const sx = (Math.sin(t * 1.7) * .6 + Math.sin(t * 3.1) * .3) * .004 * shake, sy = (Math.cos(t * 1.3) * .6 + Math.sin(t * 2.7) * .3) * .004 * shake;
      cam.position.copy(pos).add(V(sx, sy, 0)); cam.fov = fov; cam.updateProjectionMatrix(); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(tgt.clone().add(V(sx * .4, sy * .4, 0)));
      bokeh.uniforms.focus.value = focus ?? cam.position.distanceTo(tgt); bokeh.uniforms.aperture.value = aperture; bokeh.uniforms.maxblur.value = maxblur;
    },
    draw(scene, { bloom: bs = .3, vig = .32, warm = 1 } = {}) {
      rp.scene = scene; bokeh.scene = scene; bloom.strength = bs; grade.uniforms.vig.value = vig; grade.uniforms.warm.value = warm;
      composer.render();
    },
  };
  return R;
}

/* ---------------------------------------------------------------- marque ODELE (enseignes, sacs, murs) */
export async function polices() { try { await document.fonts.load("500 120px 'Bodoni Moda'"); await document.fonts.load("600 40px 'Inter'"); } catch (e) { /* police de secours */ } }
export function logoTex(color = '#ffffff', { fond = null, sous = 'MAROQUINERIE', w = 1024, h = 400, glow = 0 } = {}) {
  return canvasTex(w, h, (x) => {
    if (fond) { x.fillStyle = fond; x.fillRect(0, 0, w, h); }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color;
    if (glow) { x.shadowColor = color; x.shadowBlur = glow; }
    x.font = `500 ${h * .5}px 'Bodoni Moda', Didot, Georgia, serif`;
    if ('letterSpacing' in x) x.letterSpacing = `${h * .06}px`;
    x.fillText('ODELE', w / 2 + h * .03, sous ? h * .42 : h * .52);
    if (sous) { x.font = `600 ${h * .085}px Inter, Helvetica, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${h * .05}px`; x.fillText(sous, w / 2 + h * .025, h * .78); }
  });
}
