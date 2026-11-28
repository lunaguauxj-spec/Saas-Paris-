import { normalQuantile } from './special.ts';

export function sum(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
}

export function mean(xs: ArrayLike<number>): number {
  return xs.length === 0 ? NaN : sum(xs) / xs.length;
}

export function weightedMean(xs: ArrayLike<number>, ws: ArrayLike<number>): number {
  let s = 0;
  let w = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i] * ws[i];
    w += ws[i];
  }
  return w > 0 ? s / w : NaN;
}

/** Variance pondérée non biaisée (poids de fiabilité). */
export function weightedVariance(xs: ArrayLike<number>, ws: ArrayLike<number>): number {
  const m = weightedMean(xs, ws);
  let v1 = 0;
  let v2 = 0;
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    s += ws[i] * (xs[i] - m) ** 2;
    v1 += ws[i];
    v2 += ws[i] * ws[i];
  }
  const denom = v1 - v2 / v1;
  return denom > 0 ? s / denom : NaN;
}

export function variance(xs: ArrayLike<number>): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s / (xs.length - 1);
}

/** Somme effective des poids (taille d'échantillon effective de Kish). */
export function effectiveSampleSize(ws: ArrayLike<number>): number {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < ws.length; i++) {
    s += ws[i];
    s2 += ws[i] * ws[i];
  }
  return s2 > 0 ? (s * s) / s2 : 0;
}

/** Quantile empirique (interpolation linéaire, type 7). */
export function quantile(xs: ArrayLike<number>, q: number): number {
  const sorted = Array.from(xs).sort((a, b) => a - b);
  return quantileSorted(sorted, q);
}

export function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Corrélation de Pearson. */
export function correlation(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const n = x.length;
  if (n < 3) return NaN;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** Intervalle de Wilson pour une proportion (niveau `level`). */
export function wilsonInterval(successes: number, n: number, level = 0.9): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 1 };
  const z = normalQuantile(0.5 + level / 2);
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** Poids de décroissance temporelle exponentielle selon une demi-vie en jours. */
export function decayWeight(ageDays: number, halfLifeDays: number): number {
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) return 1;
  return Math.pow(0.5, Math.max(0, ageDays) / halfLifeDays);
}

export const DAY_MS = 86_400_000;

export function daysBetween(fromIso: string, toIso: string): number {
  return (Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS;
}

export function round(x: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
