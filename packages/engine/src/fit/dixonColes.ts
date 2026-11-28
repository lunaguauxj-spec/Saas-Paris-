/**
 * Correction de Dixon & Coles (1997) pour la dépendance des scores faibles (0-0, 1-0, 0-1, 1-1).
 * Le paramètre ρ est estimé par maximum de vraisemblance (section dorée) conditionnellement
 * aux taux de buts ajustés par le GLM de Poisson (estimation en deux étapes).
 */

export function dcTau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

export interface DcObservation {
  hg: number;
  ag: number;
  lh: number;
  la: number;
  w: number;
}

function dcLogLik(obs: DcObservation[], rho: number): number {
  let ll = 0;
  for (const o of obs) {
    if (o.hg > 1 || o.ag > 1) continue;
    const t = dcTau(o.hg, o.ag, o.lh, o.la, rho);
    if (t <= 0) return -Infinity;
    ll += o.w * Math.log(t);
  }
  // Terme de normalisation : la correction conserve une distribution de somme 1 pour
  // chaque match (τ est conçu pour cela à l'ordre exact), aucun terme supplémentaire.
  return ll;
}

export function estimateRho(obs: DcObservation[], bounds: [number, number] = [-0.2, 0.2]): { rho: number; se: number } {
  let [a, b] = bounds;
  // Bornes de validité (τ > 0 pour tous les matchs)
  for (const o of obs) {
    if (o.lh * o.la > 0) b = Math.min(b, 0.999 / (o.lh * o.la));
    a = Math.max(a, -0.999 / Math.max(o.lh, o.la));
  }
  if (!(a < b) || obs.length < 30) return { rho: 0, se: NaN };
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = dcLogLik(obs, c);
  let fd = dcLogLik(obs, d);
  for (let i = 0; i < 80; i++) {
    if (fc > fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = dcLogLik(obs, c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = dcLogLik(obs, d);
    }
    if (b - a < 1e-6) break;
  }
  const rho = (a + b) / 2;
  const h = 1e-3;
  const f0 = dcLogLik(obs, rho);
  const second = (dcLogLik(obs, rho + h) - 2 * f0 + dcLogLik(obs, rho - h)) / (h * h);
  const se = second < 0 ? Math.sqrt(-1 / second) : NaN;
  return { rho, se };
}
