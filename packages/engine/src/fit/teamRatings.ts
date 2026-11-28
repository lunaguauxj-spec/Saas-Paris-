import type { TeamMatchRecord, TeamSide } from '../core/types.ts';
import { DAY_MS, decayWeight } from '../math/stats.ts';
import {
  designVector,
  fitRatingGlm,
  linearCovariance,
  predictLinear,
  type GlmFamily,
  type RatingGlmFit,
  type RatingObservation,
} from './glm.ts';

/**
 * Ajustement de ratings d'équipes (attaque / défense / domicile / covariables) sur un historique
 * de matchs, avec pondération temporelle exponentielle (demi-vie paramétrable).
 */

export interface TeamRatingFitOptions {
  family: GlmFamily;
  cutoff: string;
  halfLifeDays: number;
  /** Historique maximal pris en compte. */
  windowDays: number;
  priorSdOff: number;
  priorSdDef: number;
  priorSdHome?: number;
  priorSdCov?: number | number[];
  estimatePriorScale?: boolean;
  priorScaleBounds?: [number, number];
  /** Valeur observée pour l'équipe `side` (null = non disponible pour ce match). */
  value: (m: TeamMatchRecord, side: TeamSide) => number | null;
  covariates?: (m: TeamMatchRecord, side: TeamSide) => number[];
  nCovariates?: number;
}

export interface TeamRatingFit {
  teams: string[];
  index: Map<string, number>;
  glm: RatingGlmFit;
  matchesUsed: number;
  perTeamMatches: Map<string, number>;
  perTeamLastDate: Map<string, string>;
  halfLifeDays: number;
  /** Moyenne pondérée de la variable par équipe et par match (référence "moyenne compétition"). */
  leagueMean: number;
}

export function fitTeamRatings(matches: TeamMatchRecord[], o: TeamRatingFitOptions): TeamRatingFit | null {
  const cutoff = Date.parse(o.cutoff);
  const used = matches.filter((m) => {
    const d = Date.parse(m.date);
    return d < cutoff && cutoff - d <= o.windowDays * DAY_MS && o.value(m, 'home') !== null && o.value(m, 'away') !== null;
  });
  if (used.length === 0) return null;
  const index = new Map<string, number>();
  const teams: string[] = [];
  const perTeamMatches = new Map<string, number>();
  const perTeamLastDate = new Map<string, string>();
  for (const m of used) {
    for (const t of [m.homeId, m.awayId]) {
      if (!index.has(t)) {
        index.set(t, teams.length);
        teams.push(t);
      }
      perTeamMatches.set(t, (perTeamMatches.get(t) ?? 0) + 1);
      const prev = perTeamLastDate.get(t);
      if (!prev || Date.parse(m.date) > Date.parse(prev)) perTeamLastDate.set(t, m.date);
    }
  }
  const obs: RatingObservation[] = [];
  let sy = 0;
  let sw = 0;
  for (const m of used) {
    const age = (cutoff - Date.parse(m.date)) / DAY_MS;
    const w = decayWeight(age, o.halfLifeDays);
    const h = index.get(m.homeId)!;
    const a = index.get(m.awayId)!;
    const yh = o.value(m, 'home')!;
    const ya = o.value(m, 'away')!;
    obs.push({ y: yh, off: h, def: a, home: m.neutral ? 0 : 1, x: o.covariates?.(m, 'home'), w });
    obs.push({ y: ya, off: a, def: h, home: 0, x: o.covariates?.(m, 'away'), w });
    sy += w * (yh + ya);
    sw += 2 * w;
  }
  const glm = fitRatingGlm(obs, {
    family: o.family,
    nEntities: teams.length,
    nCovariates: o.nCovariates ?? 0,
    priorSdOff: o.priorSdOff,
    priorSdDef: o.priorSdDef,
    priorSdHome: o.priorSdHome,
    priorSdCov: o.priorSdCov,
    estimatePriorScale: o.estimatePriorScale ?? true,
    priorScaleBounds: o.priorScaleBounds,
  });
  return {
    teams,
    index,
    glm,
    matchesUsed: used.length,
    perTeamMatches,
    perTeamLastDate,
    halfLifeDays: o.halfLifeDays,
    leagueMean: sw > 0 ? sy / sw : NaN,
  };
}

export interface SideLinear {
  design: Map<number, number>;
  eta: number;
}

/** Prédicteur linéaire pour l'équipe `scoringId` face à `concedingId`. */
export function sideLinear(
  fit: TeamRatingFit,
  scoringId: string,
  concedingId: string,
  isHome: boolean,
  covariates: number[] = [],
): SideLinear | null {
  const i = fit.index.get(scoringId);
  const j = fit.index.get(concedingId);
  if (i === undefined || j === undefined) return null;
  const design = designVector(fit.glm, i, j, isHome ? 1 : 0, covariates);
  return { design, eta: predictLinear(fit.glm, design) };
}

/** Moyenne et covariance du couple (η_domicile, η_extérieur). */
export function pairMoments(fit: TeamRatingFit, h: SideLinear, a: SideLinear) {
  const vh = linearCovariance(fit.glm, h.design);
  const va = linearCovariance(fit.glm, a.design);
  const cha = linearCovariance(fit.glm, h.design, a.design);
  return { mean: [h.eta, a.eta], cov: [[vh, cha], [cha, va]] };
}

export function teamRating(fit: TeamRatingFit, teamId: string) {
  const i = fit.index.get(teamId);
  if (i === undefined) return null;
  const n = fit.glm.nEntities;
  return {
    off: fit.glm.off[i],
    def: fit.glm.def[i],
    offSe: Math.sqrt(fit.glm.cov.get(2 + i, 2 + i)),
    defSe: Math.sqrt(fit.glm.cov.get(2 + n + i, 2 + n + i)),
  };
}
