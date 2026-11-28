import { logFactorial, logGamma, normalCdf } from './special.ts';

/** Vecteur de probabilités discrètes indexé par la valeur entière (0..n). */
export type Pmf = Float64Array;

export function poissonPmf(k: number, lambda: number): number {
  if (k < 0) return 0;
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - logFactorial(k));
}

/**
 * PMF de Poisson tronquée à `maxK` ; la masse résiduelle (queue) est ajoutée au dernier élément
 * uniquement si `foldTail` est vrai. Par défaut, maxK est choisi pour que la queue soit < 1e-10.
 */
export function poissonVector(lambda: number, maxK?: number, foldTail = false): Pmf {
  const n = maxK ?? Math.max(10, Math.ceil(lambda + 10 * Math.sqrt(Math.max(lambda, 1)) + 10));
  const out = new Float64Array(n + 1);
  if (lambda <= 0) {
    out[0] = 1;
    return out;
  }
  let p = Math.exp(-lambda);
  let sum = 0;
  for (let k = 0; k <= n; k++) {
    if (k > 0) p *= lambda / k;
    out[k] = p;
    sum += p;
  }
  if (foldTail) out[n] += Math.max(0, 1 - sum);
  return out;
}

/**
 * Binomiale négative paramétrée par sa moyenne `mean` et son paramètre de taille `size` (r).
 * Variance = mean + mean²/size. Quand size → ∞, converge vers Poisson.
 */
export function negBinVector(mean: number, size: number, maxK?: number): Pmf {
  if (!Number.isFinite(size) || size > 1e7) return poissonVector(mean, maxK);
  const variance = mean + (mean * mean) / size;
  const n = maxK ?? Math.max(10, Math.ceil(mean + 12 * Math.sqrt(Math.max(variance, 1)) + 10));
  const out = new Float64Array(n + 1);
  if (mean <= 0) {
    out[0] = 1;
    return out;
  }
  const p = size / (size + mean); // probabilité de "succès"
  const logP = Math.log(p);
  const log1mP = Math.log1p(-p);
  const base = logGamma(size);
  for (let k = 0; k <= n; k++) {
    out[k] = Math.exp(logGamma(k + size) - base - logFactorial(k) + size * logP + k * log1mP);
  }
  return out;
}

/** Choisit Poisson ou binomiale négative selon la sur-dispersion observée (variance > moyenne). */
export function countVector(mean: number, variance: number, maxK?: number): Pmf {
  if (!(variance > mean * 1.02) || mean <= 0) return poissonVector(mean, maxK);
  const size = (mean * mean) / (variance - mean);
  return negBinVector(mean, size, maxK);
}

export function binomialVector(n: number, p: number): Pmf {
  const out = new Float64Array(n + 1);
  if (p <= 0) {
    out[0] = 1;
    return out;
  }
  if (p >= 1) {
    out[n] = 1;
    return out;
  }
  const lp = Math.log(p);
  const lq = Math.log1p(-p);
  const lnf = logFactorial(n);
  for (let k = 0; k <= n; k++) out[k] = Math.exp(lnf - logFactorial(k) - logFactorial(n - k) + k * lp + (n - k) * lq);
  return out;
}

/** Convolution de deux PMF (distribution de la somme de variables indépendantes). */
export function convolve(a: Pmf, b: Pmf): Pmf {
  const out = new Float64Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++) {
    const ai = a[i];
    if (ai === 0) continue;
    for (let j = 0; j < b.length; j++) out[i + j] += ai * b[j];
  }
  return out;
}

export function pmfMean(p: Pmf): number {
  let m = 0;
  for (let k = 0; k < p.length; k++) m += k * p[k];
  return m;
}

export function pmfSum(p: Pmf): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) s += p[k];
  return s;
}

/** P(X > line). Pour une ligne entière, l'égalité (push) est exclue. */
export function probOver(p: Pmf, line: number): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) if (k > line) s += p[k];
  return s;
}

/** P(X < line). */
export function probUnder(p: Pmf, line: number): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) if (k < line) s += p[k];
  return s;
}

/** P(X = k). */
export function probExactly(p: Pmf, k: number): number {
  return k >= 0 && k < p.length && Number.isInteger(k) ? p[k] : 0;
}

/** P(X >= k). */
export function probAtLeast(p: Pmf, k: number): number {
  let s = 0;
  for (let i = Math.max(0, Math.ceil(k)); i < p.length; i++) s += p[i];
  return s;
}

/** Quantile d'une PMF (plus petit k tel que F(k) >= u). */
export function pmfQuantile(p: Pmf, u: number): number {
  let c = 0;
  for (let k = 0; k < p.length; k++) {
    c += p[k];
    if (c >= u) return k;
  }
  return p.length - 1;
}

/** Fonction de répartition cumulée d'une PMF. */
export function pmfCdf(p: Pmf): Float64Array {
  const out = new Float64Array(p.length);
  let c = 0;
  for (let k = 0; k < p.length; k++) {
    c += p[k];
    out[k] = c;
  }
  return out;
}

/**
 * Probabilité qu'une variable continue (approx. normale) soit au-dessus d'une ligne,
 * avec correction de continuité pour des scores entiers.
 * Pour une ligne entière L : P(X > L) = P(X >= L+1) ≈ 1 - Φ((L + 0.5 - μ)/σ).
 * Pour une ligne demi-entière L : P(X > L) ≈ 1 - Φ((L - μ)/σ).
 */
export function normalOverInteger(line: number, mean: number, sd: number): number {
  const cut = Number.isInteger(line) ? line + 0.5 : line;
  return 1 - normalCdf(cut, mean, sd);
}

export function normalUnderInteger(line: number, mean: number, sd: number): number {
  const cut = Number.isInteger(line) ? line - 0.5 : line;
  return normalCdf(cut, mean, sd);
}

export function normalExactInteger(k: number, mean: number, sd: number): number {
  return normalCdf(k + 0.5, mean, sd) - normalCdf(k - 0.5, mean, sd);
}
