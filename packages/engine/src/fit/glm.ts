import { DiagMatrix, SymMatrix, cholesky, choleskySolve, spdInverse, sparseQuadForm, type MatrixLike } from '../math/linalg.ts';
import { expit } from '../math/special.ts';

/**
 * Modèle linéaire généralisé de "notation" (ratings) à effets offensifs/défensifs, pénalisé
 * (ridge ⇔ a priori gaussien centré) et ajusté par Newton-Raphson (IRLS, liens canoniques).
 *
 *   η = μ + h·domicile + off[i] + def[j] + Σ β_k x_k        (+ log(exposition) en Poisson)
 *
 * - Poisson (lien log) : buts, tirs, corners, cartons…
 * - Binomial (lien logit) : points gagnés au service (tennis)…
 * - Gaussien (identité) : points marqués (basket)…
 *
 * Convention : `def[j]` mesure la *perméabilité* défensive de l'entité j (positif = concède plus).
 *
 * La covariance a posteriori est approchée par l'inverse de la Hessienne (approximation de
 * Laplace) : elle sert à propager l'incertitude des paramètres jusqu'aux probabilités.
 * Les écarts-types a priori peuvent être estimés par Bayes empirique (itérations de type EM).
 */

export type GlmFamily = 'poisson' | 'binomial' | 'gaussian';

export interface RatingObservation {
  y: number;
  /** Binomial : nombre d'essais. Poisson : exposition multiplicative (défaut 1). */
  n?: number;
  off: number;
  def: number;
  home?: number;
  x?: number[];
  w: number;
}

export interface RatingGlmOptions {
  family: GlmFamily;
  nEntities: number;
  nCovariates?: number;
  priorSdOff: number;
  priorSdDef: number;
  priorSdHome?: number;
  priorSdCov?: number | number[];
  /** Désactive l'effet domicile (estimé à 0). */
  noHome?: boolean;
  /** Estime les écarts-types a priori des ratings par Bayes empirique. */
  estimatePriorScale?: boolean;
  priorScaleBounds?: [number, number];
  maxIter?: number;
  tol?: number;
}

export interface RatingGlmFit {
  family: GlmFamily;
  nEntities: number;
  nCovariates: number;
  params: Float64Array;
  /** Covariance a posteriori (dense ; diagonale pour l'ajustement par blocs). */
  cov: MatrixLike;
  intercept: number;
  home: number;
  off: Float64Array;
  def: Float64Array;
  beta: Float64Array;
  /** Variance résiduelle (gaussien) ; 1 sinon. */
  sigma2: number;
  /** Dispersion de Pearson (sur-dispersion en Poisson si > 1). */
  dispersion: number;
  priorSdOff: number;
  priorSdDef: number;
  iterations: number;
  converged: boolean;
  nObs: number;
  sumWeights: number;
  /** Nombre d'observations (pondérées) par entité, en attaque et en défense. */
  entityWeight: Float64Array;
  logLik: number;
}

export const idx = {
  intercept: 0,
  home: 1,
  off: (i: number) => 2 + i,
  def: (n: number, j: number) => 2 + n + j,
  beta: (n: number, k: number) => 2 + 2 * n + k,
};

function priorPrecisions(opts: RatingGlmOptions, sdOff: number, sdDef: number): Float64Array {
  const n = opts.nEntities;
  const k = opts.nCovariates ?? 0;
  const p = 2 + 2 * n + k;
  const prec = new Float64Array(p);
  prec[0] = 1e-8;
  prec[1] = opts.noHome ? 1e12 : 1 / (opts.priorSdHome ?? 1) ** 2;
  for (let i = 0; i < n; i++) {
    prec[idx.off(i)] = 1 / (sdOff * sdOff);
    prec[idx.def(n, i)] = 1 / (sdDef * sdDef);
  }
  for (let c = 0; c < k; c++) {
    const sd = Array.isArray(opts.priorSdCov) ? opts.priorSdCov[c] : (opts.priorSdCov ?? 1);
    prec[idx.beta(n, c)] = 1 / (sd * sd);
  }
  return prec;
}

function rowOf(o: RatingObservation, n: number, k: number): { cols: number[]; vals: number[] } {
  const cols = [0, idx.off(o.off), idx.def(n, o.def)];
  const vals = [1, 1, 1];
  if (o.home) {
    cols.push(1);
    vals.push(o.home);
  }
  if (k > 0 && o.x) {
    for (let c = 0; c < k; c++) {
      const v = o.x[c];
      if (v !== 0 && Number.isFinite(v)) {
        cols.push(idx.beta(n, c));
        vals.push(v);
      }
    }
  }
  return { cols, vals };
}

function linPred(params: Float64Array, row: { cols: number[]; vals: number[] }): number {
  let s = 0;
  for (let t = 0; t < row.cols.length; t++) s += params[row.cols[t]] * row.vals[t];
  return s;
}

interface Pass {
  ll: number;
  grad: Float64Array;
  H: SymMatrix;
}

function evaluate(
  family: GlmFamily,
  obs: RatingObservation[],
  rows: Array<{ cols: number[]; vals: number[] }>,
  params: Float64Array,
  prec: Float64Array,
  sigma2: number,
  withDerivatives: boolean,
): Pass {
  const p = params.length;
  const grad = new Float64Array(p);
  const H = new SymMatrix(withDerivatives ? p : 0);
  const Hd = H.data;
  let ll = 0;
  for (let r = 0; r < obs.length; r++) {
    const o = obs[r];
    const row = rows[r];
    const eta = linPred(params, row);
    let resid: number;
    let hw: number;
    if (family === 'poisson') {
      const expo = o.n ?? 1;
      const mu = expo * Math.exp(eta);
      ll += o.w * (o.y * Math.log(Math.max(mu, 1e-300)) - mu);
      resid = o.y - mu;
      hw = mu;
    } else if (family === 'binomial') {
      const trials = o.n ?? 1;
      const pr = expit(eta);
      ll += o.w * (o.y * Math.log(Math.max(pr, 1e-300)) + (trials - o.y) * Math.log(Math.max(1 - pr, 1e-300)));
      resid = o.y - trials * pr;
      hw = trials * pr * (1 - pr);
    } else {
      const d = o.y - eta;
      ll += (-o.w * d * d) / (2 * sigma2);
      resid = d / sigma2;
      hw = 1 / sigma2;
    }
    if (!withDerivatives) continue;
    const wr = o.w * resid;
    const wh = o.w * hw;
    const cols = row.cols;
    const vals = row.vals;
    const len = cols.length;
    for (let a = 0; a < len; a++) {
      const ca = cols[a];
      const va = vals[a];
      grad[ca] += wr * va;
      const base = ca * p;
      const f = wh * va;
      for (let b = 0; b < len; b++) Hd[base + cols[b]] += f * vals[b];
    }
  }
  for (let i = 0; i < p; i++) {
    ll -= 0.5 * prec[i] * params[i] * params[i];
    if (withDerivatives) {
      grad[i] -= prec[i] * params[i];
      H.add(i, i, prec[i]);
    }
  }
  return { ll, grad, H };
}

function initialIntercept(family: GlmFamily, obs: RatingObservation[]): number {
  let sy = 0;
  let sn = 0;
  for (const o of obs) {
    sy += o.w * o.y;
    sn += o.w * (o.n ?? 1);
  }
  if (sn <= 0) return 0;
  if (family === 'poisson') return Math.log(Math.max(sy / sn, 1e-6));
  if (family === 'binomial') {
    const p = Math.min(Math.max(sy / sn, 1e-6), 1 - 1e-6);
    return Math.log(p / (1 - p));
  }
  let sw = 0;
  for (const o of obs) sw += o.w;
  return sy / sw;
}

function newton(
  family: GlmFamily,
  obs: RatingObservation[],
  rows: Array<{ cols: number[]; vals: number[] }>,
  start: Float64Array,
  prec: Float64Array,
  sigma2: number,
  maxIter: number,
  tol: number,
): { params: Float64Array; H: SymMatrix; ll: number; iterations: number; converged: boolean } {
  let params: Float64Array = start;
  let cur = evaluate(family, obs, rows, params, prec, sigma2, true);
  let converged = false;
  let it = 0;
  for (; it < maxIter; it++) {
    const L = cholesky(cur.H);
    const step = choleskySolve(L, cur.grad);
    let t = 1;
    let next: Float64Array;
    let nextLl: number;
    for (;;) {
      next = new Float64Array(params.length);
      for (let i = 0; i < params.length; i++) next[i] = params[i] + t * step[i];
      nextLl = evaluate(family, obs, rows, next, prec, sigma2, false).ll;
      if (nextLl >= cur.ll - 1e-9 || t < 1e-4) break;
      t *= 0.5;
    }
    let maxStep = 0;
    for (let i = 0; i < step.length; i++) maxStep = Math.max(maxStep, Math.abs(t * step[i]));
    params = next;
    cur = evaluate(family, obs, rows, params, prec, sigma2, true);
    if (maxStep < tol) {
      converged = true;
      it++;
      break;
    }
  }
  return { params, H: cur.H, ll: cur.ll, iterations: it, converged };
}

export function fitRatingGlm(obs: RatingObservation[], opts: RatingGlmOptions): RatingGlmFit {
  const n = opts.nEntities;
  const k = opts.nCovariates ?? 0;
  const p = 2 + 2 * n + k;
  const family = opts.family;
  const maxIter = opts.maxIter ?? 50;
  const tol = opts.tol ?? 1e-7;
  const usable = obs.filter((o) => o.w > 0 && Number.isFinite(o.y));
  const rows = usable.map((o) => rowOf(o, n, k));

  let sdOff = opts.priorSdOff;
  let sdDef = opts.priorSdDef;
  let sigma2 = 1;
  if (family === 'gaussian') {
    let sw = 0;
    let sy = 0;
    let syy = 0;
    for (const o of usable) {
      sw += o.w;
      sy += o.w * o.y;
      syy += o.w * o.y * o.y;
    }
    const m = sy / Math.max(sw, 1e-9);
    sigma2 = Math.max(syy / Math.max(sw, 1e-9) - m * m, 1e-6);
  }

  const entityWeight = new Float64Array(n);
  for (const o of usable) {
    entityWeight[o.off] += o.w;
    entityWeight[o.def] += o.w;
  }

  let params: Float64Array = new Float64Array(p);
  params[0] = initialIntercept(family, usable);
  let result = newton(family, usable, rows, params, priorPrecisions(opts, sdOff, sdDef), sigma2, maxIter, tol);
  let totalIter = result.iterations;

  const outer = opts.estimatePriorScale || family === 'gaussian' ? 12 : 0;
  const [lo, hi] = opts.priorScaleBounds ?? [0.01, 5];
  for (let round = 0; round < outer; round++) {
    let changed = false;
    if (family === 'gaussian') {
      // Mise à jour de la variance résiduelle
      let ss = 0;
      let sw = 0;
      for (let r = 0; r < usable.length; r++) {
        const d = usable[r].y - linPred(result.params, rows[r]);
        ss += usable[r].w * d * d;
        sw += usable[r].w;
      }
      const df = Math.max(sw - Math.min(p, sw * 0.5), 1);
      const s2 = Math.max(ss / df, 1e-6);
      if (Math.abs(s2 - sigma2) / sigma2 > 1e-3) changed = true;
      sigma2 = s2;
    }
    if (opts.estimatePriorScale) {
      const inv = spdInverse(result.H);
      let so = 0;
      let sd = 0;
      let m = 0;
      for (let i = 0; i < n; i++) {
        if (entityWeight[i] <= 0) continue;
        m++;
        so += result.params[idx.off(i)] ** 2 + inv.get(idx.off(i), idx.off(i));
        sd += result.params[idx.def(n, i)] ** 2 + inv.get(idx.def(n, i), idx.def(n, i));
      }
      if (m >= 3) {
        const newOff = Math.min(hi, Math.max(lo, Math.sqrt(so / m)));
        const newDef = Math.min(hi, Math.max(lo, Math.sqrt(sd / m)));
        if (Math.abs(newOff - sdOff) / sdOff > 0.01 || Math.abs(newDef - sdDef) / sdDef > 0.01) changed = true;
        sdOff = newOff;
        sdDef = newDef;
      }
    }
    if (!changed) break;
    result = newton(family, usable, rows, result.params, priorPrecisions(opts, sdOff, sdDef), sigma2, maxIter, tol);
    totalIter += result.iterations;
  }

  params = result.params;
  const cov = spdInverse(result.H);

  // Dispersion de Pearson
  let pearson = 0;
  let sw = 0;
  for (let r = 0; r < usable.length; r++) {
    const o = usable[r];
    const eta = linPred(params, rows[r]);
    if (family === 'poisson') {
      const mu = (o.n ?? 1) * Math.exp(eta);
      pearson += (o.w * (o.y - mu) ** 2) / Math.max(mu, 1e-9);
    } else if (family === 'binomial') {
      const t = o.n ?? 1;
      const pr = expit(eta);
      pearson += (o.w * (o.y - t * pr) ** 2) / Math.max(t * pr * (1 - pr), 1e-9);
    } else {
      pearson += (o.w * (o.y - eta) ** 2) / sigma2;
    }
    sw += o.w;
  }
  const dispersion = sw > p ? pearson / (sw - Math.min(p, sw / 2)) : 1;

  return {
    family,
    nEntities: n,
    nCovariates: k,
    params,
    cov,
    intercept: params[0],
    home: params[1],
    off: params.slice(2, 2 + n),
    def: params.slice(2 + n, 2 + 2 * n),
    beta: params.slice(2 + 2 * n),
    sigma2,
    dispersion,
    priorSdOff: sdOff,
    priorSdDef: sdDef,
    iterations: totalIter,
    converged: result.converged,
    nObs: usable.length,
    sumWeights: sw,
    entityWeight,
    logLik: result.ll,
  };
}

/** Vecteur creux de design pour une rencontre future. */
export function designVector(
  fit: RatingGlmFit,
  off: number,
  def: number,
  home: number,
  x: number[] = [],
): Map<number, number> {
  const n = fit.nEntities;
  const m = new Map<number, number>();
  m.set(0, 1);
  if (home) m.set(1, home);
  m.set(idx.off(off), (m.get(idx.off(off)) ?? 0) + 1);
  m.set(idx.def(n, def), (m.get(idx.def(n, def)) ?? 0) + 1);
  for (let c = 0; c < x.length && c < fit.nCovariates; c++) if (x[c]) m.set(idx.beta(n, c), x[c]);
  return m;
}

export function predictLinear(fit: RatingGlmFit, d: Map<number, number>): number {
  let s = 0;
  for (const [i, v] of d) s += fit.params[i] * v;
  return s;
}

export function linearCovariance(fit: RatingGlmFit, a: Map<number, number>, b: Map<number, number> = a): number {
  return sparseQuadForm(fit.cov, a, b);
}

/**
 * Variante pour un grand nombre d'entités (ex. tennis : des centaines de joueurs) :
 * Newton par blocs (intercept, puis attaques, puis défenses, puis covariables), chaque bloc
 * étant mis à jour par des pas de Newton diagonaux. Coût linéaire en nombre d'observations.
 * La covariance renvoyée est diagonale (inverse des courbures marginales).
 */
export function fitRatingGlmBlock(obs: RatingObservation[], opts: RatingGlmOptions): RatingGlmFit {
  const n = opts.nEntities;
  const k = opts.nCovariates ?? 0;
  const p = 2 + 2 * n + k;
  const family = opts.family;
  if (family === 'gaussian') throw new Error('fitRatingGlmBlock : famille gaussienne non prise en charge');
  const usable = obs.filter((o) => o.w > 0 && Number.isFinite(o.y));
  const rows = usable.map((o) => rowOf(o, n, k));
  let sdOff = opts.priorSdOff;
  let sdDef = opts.priorSdDef;
  const [lo, hi] = opts.priorScaleBounds ?? [0.01, 5];
  const params = new Float64Array(p);
  params[0] = initialIntercept(family, usable);
  const eta = new Float64Array(usable.length);
  const entityWeight = new Float64Array(n);
  for (const o of usable) {
    entityWeight[o.off] += o.w;
    entityWeight[o.def] += o.w;
  }
  const blocks: Array<[number, number]> = [
    [0, 2],
    [2, 2 + n],
    [2 + n, 2 + 2 * n],
    [2 + 2 * n, p],
  ];
  const grad = new Float64Array(p);
  const curv = new Float64Array(p);
  let iterations = 0;
  let converged = false;
  const recomputeEta = () => {
    for (let r = 0; r < usable.length; r++) eta[r] = linPred(params, rows[r]);
  };
  const derivs = (prec: Float64Array) => {
    grad.fill(0);
    curv.fill(0);
    for (let r = 0; r < usable.length; r++) {
      const o = usable[r];
      let resid: number;
      let hw: number;
      if (family === 'poisson') {
        const mu = (o.n ?? 1) * Math.exp(eta[r]);
        resid = o.y - mu;
        hw = mu;
      } else {
        const t = o.n ?? 1;
        const pr = expit(eta[r]);
        resid = o.y - t * pr;
        hw = t * pr * (1 - pr);
      }
      const row = rows[r];
      for (let a = 0; a < row.cols.length; a++) {
        grad[row.cols[a]] += o.w * resid * row.vals[a];
        curv[row.cols[a]] += o.w * hw * row.vals[a] * row.vals[a];
      }
    }
    for (let i = 0; i < p; i++) {
      grad[i] -= prec[i] * params[i];
      curv[i] += prec[i];
    }
  };
  for (let outer = 0; outer < (opts.estimatePriorScale ? 8 : 1); outer++) {
    const prec = priorPrecisions(opts, sdOff, sdDef);
    for (let sweep = 0; sweep < (opts.maxIter ?? 200); sweep++) {
      let maxStep = 0;
      for (const [b0, b1] of blocks) {
        if (b1 <= b0) continue;
        recomputeEta();
        derivs(prec);
        for (let i = b0; i < b1; i++) {
          const step = Math.max(-1, Math.min(1, grad[i] / curv[i]));
          params[i] += step;
          maxStep = Math.max(maxStep, Math.abs(step));
        }
      }
      iterations++;
      if (maxStep < (opts.tol ?? 1e-6)) {
        converged = true;
        break;
      }
    }
    if (!opts.estimatePriorScale) break;
    recomputeEta();
    derivs(prec);
    let so = 0;
    let sd = 0;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (entityWeight[i] <= 0) continue;
      m++;
      so += params[idx.off(i)] ** 2 + 1 / curv[idx.off(i)];
      sd += params[idx.def(n, i)] ** 2 + 1 / curv[idx.def(n, i)];
    }
    if (m < 3) break;
    const newOff = Math.min(hi, Math.max(lo, Math.sqrt(so / m)));
    const newDef = Math.min(hi, Math.max(lo, Math.sqrt(sd / m)));
    const changed = Math.abs(newOff - sdOff) / sdOff > 0.01 || Math.abs(newDef - sdDef) / sdDef > 0.01;
    sdOff = newOff;
    sdDef = newDef;
    if (!changed) break;
  }
  recomputeEta();
  const prec = priorPrecisions(opts, sdOff, sdDef);
  derivs(prec);
  const varDiag = new Float64Array(p);
  for (let i = 0; i < p; i++) varDiag[i] = 1 / curv[i];
  let pearson = 0;
  let sw = 0;
  let ll = 0;
  for (let r = 0; r < usable.length; r++) {
    const o = usable[r];
    if (family === 'poisson') {
      const mu = (o.n ?? 1) * Math.exp(eta[r]);
      pearson += (o.w * (o.y - mu) ** 2) / Math.max(mu, 1e-9);
      ll += o.w * (o.y * Math.log(Math.max(mu, 1e-300)) - mu);
    } else {
      const t = o.n ?? 1;
      const pr = expit(eta[r]);
      pearson += (o.w * (o.y - t * pr) ** 2) / Math.max(t * pr * (1 - pr), 1e-9);
      ll += o.w * (o.y * Math.log(Math.max(pr, 1e-300)) + (t - o.y) * Math.log(Math.max(1 - pr, 1e-300)));
    }
    sw += o.w;
  }
  return {
    family,
    nEntities: n,
    nCovariates: k,
    params,
    cov: new DiagMatrix(varDiag),
    intercept: params[0],
    home: params[1],
    off: params.slice(2, 2 + n),
    def: params.slice(2 + n, 2 + 2 * n),
    beta: params.slice(2 + 2 * n),
    sigma2: 1,
    dispersion: sw > p ? pearson / (sw - Math.min(p, sw / 2)) : 1,
    priorSdOff: sdOff,
    priorSdDef: sdDef,
    iterations,
    converged,
    nObs: usable.length,
    sumWeights: sw,
    entityWeight,
    logLik: ll,
  };
}
