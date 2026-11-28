/**
 * Conversion des cotes décimales en probabilités implicites et retrait de la marge du
 * bookmaker (« dévigorisation »). Plusieurs méthodes sont proposées car aucune n'est exacte :
 *  - multiplicative (normalisation proportionnelle) ;
 *  - puissance (p_i = q_i^k, k tel que Σ = 1) — corrige partiellement le biais favori/outsider ;
 *  - Shin (1993) — modélise une part de parieurs informés.
 */

export type DevigMethod = 'multiplicative' | 'power' | 'shin';

export function impliedProbability(decimalOdds: number): number {
  if (!(decimalOdds > 1)) throw new RangeError(`Cote décimale invalide : ${decimalOdds}`);
  return 1 / decimalOdds;
}

/** Marge du bookmaker (overround) : Σ 1/cote − 1. */
export function overround(odds: number[]): number {
  return odds.reduce((s, o) => s + 1 / o, 0) - 1;
}

export function devig(odds: number[], method: DevigMethod = 'multiplicative'): number[] {
  const q = odds.map(impliedProbability);
  const book = q.reduce((s, v) => s + v, 0);
  if (method === 'multiplicative' || odds.length < 2) return q.map((v) => v / book);
  if (method === 'power') {
    let lo = 1;
    let hi = 5;
    if (book < 1) {
      lo = 0.2;
      hi = 1;
    }
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      const s = q.reduce((acc, v) => acc + Math.pow(v, mid), 0);
      if (s > 1) lo = mid;
      else hi = mid;
    }
    const k = (lo + hi) / 2;
    const p = q.map((v) => Math.pow(v, k));
    const s = p.reduce((a, v) => a + v, 0);
    return p.map((v) => v / s);
  }
  // Shin
  if (book <= 1) return q.map((v) => v / book);
  const shinP = (z: number) => q.map((v) => (Math.sqrt(z * z + (4 * (1 - z) * v * v) / book) - z) / (2 * (1 - z)));
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const s = shinP(mid).reduce((a, v) => a + v, 0);
    if (s > 1) lo = mid;
    else hi = mid;
  }
  const p = shinP((lo + hi) / 2);
  const s = p.reduce((a, v) => a + v, 0);
  return p.map((v) => v / s);
}
