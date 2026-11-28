import type { DataQualityReport, DataSourceInfo, MissingDataItem } from '../core/types.ts';
import { clamp } from '../math/special.ts';

/**
 * Score de qualité des données (0–100) décomposé en cinq composantes :
 *  - complétude : présence des familles de données attendues pour le sport ;
 *  - fraîcheur : ancienneté des dernières observations par rapport à l'événement ;
 *  - taille d'échantillon : nombre d'observations utiles pour chaque participant ;
 *  - cohérence : part d'enregistrements exclus pour incohérence ;
 *  - fiabilité des sources : pondération déclarée des sources utilisées.
 */

export interface ExpectedItem {
  key: string;
  label: string;
  present: boolean;
  /** Importance dans la complétude (1 = essentiel). */
  weight: number;
  severity: MissingDataItem['severity'];
  affects: string[];
}

export interface QualityInputs {
  expected: ExpectedItem[];
  /** Ancienneté (jours) de la dernière observation pour chaque participant. */
  stalenessDays: number[];
  /** Nombre d'observations par participant. */
  sampleSizes: number[];
  targetSample: number;
  totalRecords: number;
  excludedRecords: number;
  issues: string[];
  sources: DataSourceInfo[];
  observations: Record<string, number>;
  latestDataAt: string | null;
}

export const QUALITY_WEIGHTS = {
  completeness: 0.25,
  freshness: 0.2,
  sampleSize: 0.3,
  consistency: 0.1,
  sourceReliability: 0.15,
};

export function freshnessScore(days: number): number {
  if (!Number.isFinite(days)) return 0;
  if (days <= 21) return 100;
  if (days >= 240) return 0;
  return 100 * (1 - (days - 21) / (240 - 21));
}

export function sampleScore(n: number, target: number): number {
  if (n <= 0) return 0;
  return 100 * Math.min(1, Math.sqrt(n / target));
}

export function buildQualityReport(inp: QualityInputs): DataQualityReport {
  const wTot = inp.expected.reduce((s, e) => s + e.weight, 0);
  const completeness = wTot > 0 ? (100 * inp.expected.filter((e) => e.present).reduce((s, e) => s + e.weight, 0)) / wTot : 0;
  const freshness = inp.stalenessDays.length ? Math.min(...inp.stalenessDays.map(freshnessScore)) : 0;
  const sampleSize = inp.sampleSizes.length ? Math.min(...inp.sampleSizes.map((n) => sampleScore(n, inp.targetSample))) : 0;
  const consistency = inp.totalRecords > 0 ? clamp(100 * (1 - (3 * inp.excludedRecords) / inp.totalRecords), 0, 100) : 0;
  const sourceReliability = inp.sources.length
    ? (100 * inp.sources.reduce((s, x) => s + clamp(x.reliability, 0, 1), 0)) / inp.sources.length
    : 0;
  const score =
    QUALITY_WEIGHTS.completeness * completeness +
    QUALITY_WEIGHTS.freshness * freshness +
    QUALITY_WEIGHTS.sampleSize * sampleSize +
    QUALITY_WEIGHTS.consistency * consistency +
    QUALITY_WEIGHTS.sourceReliability * sourceReliability;
  const missing: MissingDataItem[] = inp.expected
    .filter((e) => !e.present)
    .map((e) => ({ key: e.key, label: e.label, severity: e.severity, affects: e.affects }));
  return {
    score: Math.round(score),
    components: {
      completeness: Math.round(completeness),
      freshness: Math.round(freshness),
      sampleSize: Math.round(sampleSize),
      consistency: Math.round(consistency),
      sourceReliability: Math.round(sourceReliability),
    },
    missing,
    issues: inp.issues,
    excludedRecords: inp.excludedRecords,
    observations: inp.observations,
    latestDataAt: inp.latestDataAt,
    sourcesUsed: inp.sources,
    syntheticDataPresent: inp.sources.some((s) => s.kind === 'synthetic'),
  };
}

/**
 * Qualité spécifique à un marché : combine la qualité globale et la couverture de la
 * statistique nécessaire (ex. corners) pour les deux participants.
 */
export function marketQuality(global: number, coverage: number, sample: number, target: number): number {
  const local = 0.5 * clamp(coverage, 0, 1) * 100 + 0.5 * sampleScore(sample, target);
  return Math.round(0.5 * global + 0.5 * local);
}

/** Niveau de confiance du modèle à partir de la qualité, de la largeur d'intervalle et de la calibration. */
export function confidenceFrom(
  dataQuality: number,
  intervalWidth: number | null,
  calibration?: { n: number; ece: number } | null,
): { score: number; level: 'élevée' | 'moyenne' | 'faible' } {
  let s = dataQuality;
  if (intervalWidth !== null) s -= clamp((intervalWidth - 0.08) * 150, 0, 40);
  if (calibration && calibration.n >= 100) {
    // Bonus/malus selon l'erreur de calibration historique (ECE)
    s += clamp((0.04 - calibration.ece) * 250, -20, 8);
  }
  const score = Math.round(clamp(s, 0, 100));
  return { score, level: score >= 70 ? 'élevée' : score >= 45 ? 'moyenne' : 'faible' };
}

export function sourcesUsed(all: DataSourceInfo[], ids: Iterable<string>): DataSourceInfo[] {
  const set = new Set(ids);
  return all.filter((s) => set.has(s.id));
}
