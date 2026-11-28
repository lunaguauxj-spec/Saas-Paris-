import { describe, expect, it } from 'vitest';
import { normalCdf, normalQuantile, logGamma } from '../src/math/special.ts';
import { poissonVector, negBinVector, convolve, pmfSum, pmfMean, probOver } from '../src/math/distributions.ts';
import { SymMatrix, cholesky, choleskySolve, spdInverse } from '../src/math/linalg.ts';
import { Rng } from '../src/math/rng.ts';
import { fitRatingGlm, type RatingObservation } from '../src/fit/glm.ts';
import { wilsonInterval } from '../src/math/stats.ts';

describe('fonctions spéciales', () => {
  it('normalCdf / normalQuantile sont inverses', () => {
    for (const p of [0.001, 0.05, 0.3, 0.5, 0.8, 0.975, 0.999]) {
      expect(normalCdf(normalQuantile(p))).toBeCloseTo(p, 6);
    }
    expect(normalCdf(1.959963985)).toBeCloseTo(0.975, 6);
  });
  it('logGamma correspond aux factorielles', () => {
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 10);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 10);
  });
});

describe('distributions', () => {
  it('Poisson somme à 1 et moyenne λ', () => {
    const p = poissonVector(2.7);
    expect(pmfSum(p)).toBeCloseTo(1, 9);
    expect(pmfMean(p)).toBeCloseTo(2.7, 6);
  });
  it('binomiale négative : moyenne et variance', () => {
    const p = negBinVector(10, 4);
    const m = pmfMean(p);
    let v = 0;
    for (let k = 0; k < p.length; k++) v += (k - m) ** 2 * p[k];
    expect(pmfSum(p)).toBeCloseTo(1, 6);
    expect(m).toBeCloseTo(10, 4);
    expect(v).toBeCloseTo(10 + 100 / 4, 2);
  });
  it('somme de Poisson = Poisson (convolution)', () => {
    const a = convolve(poissonVector(1.3), poissonVector(1.1));
    const b = poissonVector(2.4, a.length - 1);
    for (let k = 0; k < 10; k++) expect(a[k]).toBeCloseTo(b[k], 9);
    expect(probOver(a, 2.5)).toBeCloseTo(1 - b[0] - b[1] - b[2], 9);
  });
});

describe('algèbre linéaire', () => {
  it('Cholesky résout un système SPD', () => {
    const A = SymMatrix.fromArray([
      [4, 2, 0.6],
      [2, 3, 0.4],
      [0.6, 0.4, 2],
    ]);
    const x = choleskySolve(cholesky(A), [1, 2, 3]);
    const back = [0, 1, 2].map((i) => A.get(i, 0) * x[0] + A.get(i, 1) * x[1] + A.get(i, 2) * x[2]);
    expect(back[0]).toBeCloseTo(1, 10);
    expect(back[1]).toBeCloseTo(2, 10);
    expect(back[2]).toBeCloseTo(3, 10);
    const inv = spdInverse(A);
    expect(inv.get(0, 0) * A.get(0, 0) + inv.get(0, 1) * A.get(1, 0) + inv.get(0, 2) * A.get(2, 0)).toBeCloseTo(1, 10);
  });
});

describe('Wilson', () => {
  it('intervalle contient la proportion', () => {
    const w = wilsonInterval(30, 100, 0.9);
    expect(w.low).toBeLessThan(0.3);
    expect(w.high).toBeGreaterThan(0.3);
  });
});

describe('GLM de ratings (récupération de paramètres sur données simulées)', () => {
  it('Poisson : retrouve attaque/défense et avantage du terrain', () => {
    const rng = new Rng(42);
    const nT = 12;
    const att = Array.from({ length: nT }, () => rng.normal(0, 0.3));
    const def = Array.from({ length: nT }, () => rng.normal(0, 0.25));
    const mu = Math.log(1.3);
    const home = 0.25;
    const obs: RatingObservation[] = [];
    for (let rep = 0; rep < 8; rep++)
      for (let i = 0; i < nT; i++)
        for (let j = 0; j < nT; j++) {
          if (i === j) continue;
          obs.push({ y: rng.poisson(Math.exp(mu + home + att[i] + def[j])), off: i, def: j, home: 1, w: 1 });
          obs.push({ y: rng.poisson(Math.exp(mu + att[j] + def[i])), off: j, def: i, home: 0, w: 1 });
        }
    const fit = fitRatingGlm(obs, { family: 'poisson', nEntities: nT, priorSdOff: 0.3, priorSdDef: 0.3, estimatePriorScale: true });
    expect(fit.converged).toBe(true);
    expect(fit.home).toBeGreaterThan(0.15);
    expect(fit.home).toBeLessThan(0.35);
    // corrélation entre vrais et estimés
    const corr = (a: number[], b: ArrayLike<number>) => {
      const ma = a.reduce((s, v) => s + v, 0) / a.length;
      const mb = Array.from(b).reduce((s, v) => s + v, 0) / b.length;
      let sab = 0, saa = 0, sbb = 0;
      for (let k = 0; k < a.length; k++) {
        sab += (a[k] - ma) * (b[k] - mb);
        saa += (a[k] - ma) ** 2;
        sbb += (b[k] - mb) ** 2;
      }
      return sab / Math.sqrt(saa * sbb);
    };
    expect(corr(att, fit.off)).toBeGreaterThan(0.85);
    expect(corr(def, fit.def)).toBeGreaterThan(0.8);
    // erreurs-types plausibles
    expect(Math.sqrt(fit.cov.get(1, 1))).toBeGreaterThan(0.01);
    expect(Math.sqrt(fit.cov.get(1, 1))).toBeLessThan(0.08);
  });

  it('Gaussien : retrouve la variance résiduelle', () => {
    const rng = new Rng(7);
    const nT = 10;
    const off = Array.from({ length: nT }, () => rng.normal(0, 4));
    const obs: RatingObservation[] = [];
    for (let rep = 0; rep < 10; rep++)
      for (let i = 0; i < nT; i++)
        for (let j = 0; j < nT; j++) {
          if (i === j) continue;
          obs.push({ y: 110 + 2.5 + off[i] + rng.normal(0, 11), off: i, def: j, home: 1, w: 1 });
        }
    const fit = fitRatingGlm(obs, { family: 'gaussian', nEntities: nT, priorSdOff: 5, priorSdDef: 5, priorSdHome: 10 });
    expect(Math.sqrt(fit.sigma2)).toBeGreaterThan(10);
    expect(Math.sqrt(fit.sigma2)).toBeLessThan(12.2);
  });
});
