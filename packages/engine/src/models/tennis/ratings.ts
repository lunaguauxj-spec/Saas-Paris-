import type { Surface, TennisMatchRecord } from '../../core/types.ts';
import { fitRatingGlmBlock, type RatingGlmFit, type RatingObservation } from '../../fit/glm.ts';
import { DAY_MS, decayWeight } from '../../math/stats.ts';

/**
 * Ratings service / retour : GLM binomial (logit) sur les points gagnés au service,
 *   logit P(serveur i gagne un point face au relanceur j) = μ + serve_i + retourFaible_j,
 * pondéré par l'ancienneté et la similarité de surface. Généralise l'approche
 * « combining player statistics » de Barnett & Clarke (2005) en corrigeant la force des adversaires.
 */

export const SURFACE_SIMILARITY: Record<Surface, Record<Surface, number>> = {
  hard: { hard: 1, clay: 0.35, grass: 0.5, carpet: 0.8 },
  clay: { hard: 0.35, clay: 1, grass: 0.2, carpet: 0.3 },
  grass: { hard: 0.5, clay: 0.2, grass: 1, carpet: 0.6 },
  carpet: { hard: 0.8, clay: 0.3, grass: 0.6, carpet: 1 },
};

export interface ServeReturnFit {
  glm: RatingGlmFit;
  index: Map<string, number>;
  players: string[];
  pointsServed: Map<string, number>;
  matchesWithStats: Map<string, number>;
}

export function fitServeReturn(
  matches: TennisMatchRecord[],
  cutoffIso: string,
  surface: Surface | null,
  halfLifeDays: number,
  windowDays: number,
  priorSd: number,
): ServeReturnFit | null {
  const cutoff = Date.parse(cutoffIso);
  const index = new Map<string, number>();
  const players: string[] = [];
  const pointsServed = new Map<string, number>();
  const matchesWithStats = new Map<string, number>();
  const obs: RatingObservation[] = [];
  const id = (p: string) => {
    let i = index.get(p);
    if (i === undefined) {
      i = players.length;
      index.set(p, i);
      players.push(p);
    }
    return i;
  };
  for (const m of matches) {
    const d = Date.parse(m.date);
    if (d >= cutoff || cutoff - d > windowDays * DAY_MS) continue;
    if (!m.winnerStats || !m.loserStats || m.winnerStats.servePoints < 10 || m.loserStats.servePoints < 10) continue;
    const w = decayWeight((cutoff - d) / DAY_MS, halfLifeDays) * (surface ? SURFACE_SIMILARITY[m.surface][surface] : 1);
    if (w <= 0) continue;
    const wi = id(m.winnerId);
    const li = id(m.loserId);
    const ws = m.winnerStats;
    const ls = m.loserStats;
    obs.push({ y: ws.firstWon + ws.secondWon, n: ws.servePoints, off: wi, def: li, w });
    obs.push({ y: ls.firstWon + ls.secondWon, n: ls.servePoints, off: li, def: wi, w });
    pointsServed.set(m.winnerId, (pointsServed.get(m.winnerId) ?? 0) + ws.servePoints);
    pointsServed.set(m.loserId, (pointsServed.get(m.loserId) ?? 0) + ls.servePoints);
    matchesWithStats.set(m.winnerId, (matchesWithStats.get(m.winnerId) ?? 0) + 1);
    matchesWithStats.set(m.loserId, (matchesWithStats.get(m.loserId) ?? 0) + 1);
  }
  if (obs.length < 20) return null;
  const glm = fitRatingGlmBlock(obs, {
    family: 'binomial',
    nEntities: players.length,
    priorSdOff: priorSd,
    priorSdDef: priorSd,
    noHome: true,
    estimatePriorScale: true,
    priorScaleBounds: [0.05, 0.6],
    maxIter: 300,
    tol: 1e-6,
  });
  return { glm, index, players, pointsServed, matchesWithStats };
}

/* ------------------------------------------------------------------ */
/* Glicko-1 (Elo avec incertitude), global et par surface               */
/* ------------------------------------------------------------------ */

export interface GlickoRating {
  r: number;
  rd: number;
  n: number;
  last: number;
}

export interface GlickoState {
  overall: Map<string, GlickoRating>;
  bySurface: Record<Surface, Map<string, GlickoRating>>;
  /** Dernières attentes pré-match (pour l'indice de forme) : joueur → [attendu, réel]. */
  recent: Map<string, Array<{ date: string; expected: number; won: number }>>;
}

const Q = Math.log(10) / 400;
const C2 = (350 * 350 - 50 * 50) / 60; // RD revient de 50 à 350 en ~5 ans (périodes de 30 jours)

function g(rd: number): number {
  return 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));
}

export function glickoExpected(a: GlickoRating, b: GlickoRating): number {
  return 1 / (1 + Math.pow(10, (-g(Math.sqrt(a.rd * a.rd + b.rd * b.rd)) * (a.r - b.r)) / 400));
}

function inflate(x: GlickoRating, t: number): GlickoRating {
  const periods = Math.max(0, (t - x.last) / (30 * DAY_MS));
  return { ...x, rd: Math.min(350, Math.sqrt(x.rd * x.rd + C2 * periods)) };
}

function update(x: GlickoRating, opp: GlickoRating, score: number, t: number): GlickoRating {
  const gg = g(opp.rd);
  const e = 1 / (1 + Math.pow(10, (-gg * (x.r - opp.r)) / 400));
  const d2 = 1 / (Q * Q * gg * gg * e * (1 - e));
  const denom = 1 / (x.rd * x.rd) + 1 / d2;
  return { r: x.r + (Q / denom) * gg * (score - e), rd: Math.max(30, Math.sqrt(1 / denom)), n: x.n + 1, last: t };
}

export function runGlicko(matches: TennisMatchRecord[], cutoffIso: string): GlickoState {
  const cutoff = Date.parse(cutoffIso);
  const st: GlickoState = {
    overall: new Map(),
    bySurface: { hard: new Map(), clay: new Map(), grass: new Map(), carpet: new Map() },
    recent: new Map(),
  };
  const sorted = matches.filter((m) => Date.parse(m.date) < cutoff).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const get = (m: Map<string, GlickoRating>, p: string, t: number) => inflate(m.get(p) ?? { r: 1500, rd: 350, n: 0, last: t }, t);
  for (const m of sorted) {
    if (m.retired) continue;
    const t = Date.parse(m.date);
    const wO = get(st.overall, m.winnerId, t);
    const lO = get(st.overall, m.loserId, t);
    const sm = st.bySurface[m.surface];
    const wS = get(sm, m.winnerId, t);
    const lS = get(sm, m.loserId, t);
    const blendW = blend(wO, wS);
    const blendL = blend(lO, lS);
    const eW = glickoExpected(blendW, blendL);
    for (const [p, e, won] of [
      [m.winnerId, eW, 1],
      [m.loserId, 1 - eW, 0],
    ] as const) {
      const list = st.recent.get(p) ?? [];
      list.push({ date: m.date, expected: e, won });
      if (list.length > 20) list.shift();
      st.recent.set(p, list);
    }
    st.overall.set(m.winnerId, update(wO, lO, 1, t));
    st.overall.set(m.loserId, update(lO, wO, 0, t));
    sm.set(m.winnerId, update(wS, lS, 1, t));
    sm.set(m.loserId, update(lS, wS, 0, t));
  }
  return st;
}

/** Combinaison 50/50 des ratings global et de surface (incertitudes supposées indépendantes). */
export function blend(overall: GlickoRating, surface: GlickoRating): GlickoRating {
  return {
    r: 0.5 * overall.r + 0.5 * surface.r,
    rd: Math.sqrt(0.25 * overall.rd * overall.rd + 0.25 * surface.rd * surface.rd),
    n: overall.n,
    last: overall.last,
  };
}

export function ratingAt(st: GlickoState, player: string, surface: Surface, atIso: string): { overall: GlickoRating; surface: GlickoRating; blended: GlickoRating } {
  const t = Date.parse(atIso);
  const o = inflate(st.overall.get(player) ?? { r: 1500, rd: 350, n: 0, last: t }, t);
  const s = inflate(st.bySurface[surface].get(player) ?? { r: 1500, rd: 350, n: 0, last: t }, t);
  return { overall: o, surface: s, blended: blend(o, s) };
}
