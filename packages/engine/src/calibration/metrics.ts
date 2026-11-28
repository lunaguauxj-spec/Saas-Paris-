import { wilsonInterval } from '../math/stats.ts';

/**
 * Évaluation de la calibration des probabilités enregistrées avant les événements.
 * Une prévision « à 70 % » doit se réaliser environ 7 fois sur 10 sur un grand échantillon.
 */

export interface ResolvedPrediction {
  probability: number;
  outcome: 0 | 1;
  sport?: string;
  market?: string;
  category?: string;
  modelId?: string;
  kind?: string;
}

export interface ReliabilityBin {
  lo: number;
  hi: number;
  n: number;
  meanPredicted: number;
  observedFrequency: number;
  ciLow: number;
  ciHigh: number;
}

export interface CalibrationReport {
  n: number;
  meanPredicted: number;
  observedRate: number;
  brier: number;
  /** Brier d'une prévision constante égale au taux observé (référence). */
  brierReference: number;
  /** Brier skill score : 1 − Brier / Brier_référence (> 0 = meilleur que la référence). */
  brierSkill: number;
  logLoss: number;
  /** Erreur de calibration attendue (ECE, pondérée par effectif des classes). */
  ece: number;
  /** Erreur de calibration maximale (classes d'effectif ≥ 10). */
  mce: number;
  /** Écart-type des probabilités (finesse / "sharpness"). */
  sharpness: number;
  bins: ReliabilityBin[];
  sufficient: boolean;
}

export const MIN_CALIBRATION_SAMPLE = 30;

export function calibrationReport(preds: ResolvedPrediction[], nBins = 10): CalibrationReport {
  const n = preds.length;
  const bins: ReliabilityBin[] = [];
  if (n === 0)
    return { n, meanPredicted: NaN, observedRate: NaN, brier: NaN, brierReference: NaN, brierSkill: NaN, logLoss: NaN, ece: NaN, mce: NaN, sharpness: NaN, bins, sufficient: false };
  let sp = 0;
  let sy = 0;
  let brier = 0;
  let ll = 0;
  for (const p of preds) {
    const q = Math.min(Math.max(p.probability, 1e-6), 1 - 1e-6);
    sp += p.probability;
    sy += p.outcome;
    brier += (p.probability - p.outcome) ** 2;
    ll += -(p.outcome * Math.log(q) + (1 - p.outcome) * Math.log(1 - q));
  }
  const meanP = sp / n;
  const rate = sy / n;
  brier /= n;
  ll /= n;
  const brierRef = rate * (1 - rate);
  let sharp = 0;
  for (const p of preds) sharp += (p.probability - meanP) ** 2;
  sharp = Math.sqrt(sharp / n);
  let ece = 0;
  let mce = 0;
  for (let k = 0; k < nBins; k++) {
    const lo = k / nBins;
    const hi = (k + 1) / nBins;
    const inBin = preds.filter((p) => p.probability >= lo && (k === nBins - 1 ? p.probability <= hi : p.probability < hi));
    if (!inBin.length) {
      bins.push({ lo, hi, n: 0, meanPredicted: NaN, observedFrequency: NaN, ciLow: NaN, ciHigh: NaN });
      continue;
    }
    const m = inBin.reduce((s, p) => s + p.probability, 0) / inBin.length;
    const succ = inBin.reduce((s, p) => s + p.outcome, 0);
    const f = succ / inBin.length;
    const ci = wilsonInterval(succ, inBin.length, 0.9);
    bins.push({ lo, hi, n: inBin.length, meanPredicted: m, observedFrequency: f, ciLow: ci.low, ciHigh: ci.high });
    ece += (inBin.length / n) * Math.abs(m - f);
    if (inBin.length >= 10) mce = Math.max(mce, Math.abs(m - f));
  }
  return {
    n,
    meanPredicted: meanP,
    observedRate: rate,
    brier,
    brierReference: brierRef,
    brierSkill: brierRef > 0 ? 1 - brier / brierRef : NaN,
    logLoss: ll,
    ece,
    mce,
    sharpness: sharp,
    bins,
    sufficient: n >= MIN_CALIBRATION_SAMPLE,
  };
}

export function groupedCalibration<K extends keyof ResolvedPrediction>(preds: ResolvedPrediction[], key: K, nBins = 10): Record<string, CalibrationReport> {
  const groups = new Map<string, ResolvedPrediction[]>();
  for (const p of preds) {
    const k = String(p[key] ?? 'inconnu');
    const l = groups.get(k) ?? [];
    l.push(p);
    groups.set(k, l);
  }
  const out: Record<string, CalibrationReport> = {};
  for (const [k, l] of groups) out[k] = calibrationReport(l, nBins);
  return out;
}
