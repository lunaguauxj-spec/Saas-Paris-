import type { EventDataBundle, EventFixture, EventResult, ScenarioSpec, TeamMatchRecord, TennisMatchRecord } from '../core/types.ts';
import { ProbabilityEngine } from '../engine.ts';
import { parseSets } from '../models/tennis/model.ts';
import { regulationScore } from '../models/hockey/model.ts';
import { resolveScenario } from './resolve.ts';
import type { ResolvedPrediction } from './metrics.ts';

/**
 * Backtest « walk-forward » : pour chaque match historique, le modèle est ajusté uniquement
 * avec les données antérieures au coup d'envoi, la probabilité est calculée, puis comparée au
 * résultat réel. Les résultats sont étiquetés `backtest` et ne sont jamais mélangés aux
 * prévisions pré-match enregistrées en temps réel.
 */

export interface BacktestOptions {
  markets: ScenarioSpec[];
  /** Nombre de matchs initiaux réservés à l'apprentissage. */
  warmup: number;
  /** Limite le nombre de matchs évalués (les plus récents). */
  limit?: number;
  onProgress?: (done: number, total: number) => void;
  /** Noms des participants (libellés lisibles des scénarios). */
  names?: Map<string, string>;
}

export interface BacktestRow extends ResolvedPrediction {
  eventId: string;
  date: string;
  label: string;
  spec: ScenarioSpec;
}

export function teamMatchResult(m: TeamMatchRecord): EventResult {
  const [rh, ra] = m.sport === 'hockey' ? regulationScore(m) : [m.homeScore, m.awayScore];
  return {
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    homeScoreHT: m.homeScoreHT,
    awayScoreHT: m.awayScoreHT,
    decidedIn: m.decidedIn,
    homeScoreRegulation: m.sport === 'hockey' && m.decidedIn ? rh : undefined,
    awayScoreRegulation: m.sport === 'hockey' && m.decidedIn ? ra : undefined,
    stats: m.stats,
    sourceId: m.sourceId,
    recordedAt: m.date,
  };
}

export function tennisMatchResult(m: TennisMatchRecord, aIsWinner: boolean): EventResult {
  const sets = parseSets(m.score).map(([w, l]) => (aIsWinner ? { a: w, b: l } : { a: l, b: w }));
  return {
    homeScore: aIsWinner ? 1 : 0,
    awayScore: aIsWinner ? 0 : 1,
    tennisWinner: aIsWinner ? 'home' : 'away',
    sets: m.retired ? undefined : sets,
    sourceId: m.sourceId,
    recordedAt: m.date,
  };
}

export function backtestTeamSport(base: Omit<EventDataBundle, 'event' | 'asOf'>, opts: BacktestOptions, engine = new ProbabilityEngine()): BacktestRow[] {
  const matches = [...base.teamMatches].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const evaluable = matches.slice(opts.warmup);
  const targets = opts.limit ? evaluable.slice(-opts.limit) : evaluable;
  const rows: BacktestRow[] = [];
  targets.forEach((m, k) => {
    const event: EventFixture = {
      id: `bt:${m.id}`,
      sport: m.sport,
      competition: m.competition,
      startTime: m.date,
      home: { id: m.homeId, name: opts.names?.get(m.homeId) ?? m.homeId },
      away: { id: m.awayId, name: opts.names?.get(m.awayId) ?? m.awayId },
      neutral: m.neutral,
      status: 'scheduled',
      sourceId: m.sourceId,
    };
    const prep = engine.prepare({ ...base, event, asOf: m.date });
    if (prep.sport.model) {
      const res = teamMatchResult(m);
      for (const e of engine.estimate(prep, opts.markets)) {
        if (e.status !== 'available' || e.probability === undefined) continue;
        const y = resolveScenario(m.sport, e.spec, res);
        if (y === null) continue;
        rows.push({ eventId: m.id, date: m.date, label: e.label, spec: e.spec, probability: e.probability, outcome: y, sport: m.sport, market: e.spec.market, category: e.category, modelId: e.modelId, kind: 'backtest' });
      }
    }
    opts.onProgress?.(k + 1, targets.length);
  });
  return rows;
}

export function backtestTennis(base: Omit<EventDataBundle, 'event' | 'asOf'>, opts: BacktestOptions, engine = new ProbabilityEngine()): BacktestRow[] {
  const matches = [...base.tennisMatches].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const targets = (opts.limit ? matches.slice(opts.warmup).slice(-opts.limit) : matches.slice(opts.warmup)).filter((m) => !m.retired);
  const rows: BacktestRow[] = [];
  targets.forEach((m, k) => {
    // Joueur A déterminé de façon neutre (ordre alphabétique des identifiants) pour éviter tout biais vainqueur
    const aIsWinner = m.winnerId < m.loserId;
    const A = aIsWinner ? m.winnerId : m.loserId;
    const B = aIsWinner ? m.loserId : m.winnerId;
    const event: EventFixture = {
      id: `bt:${m.id}`,
      sport: 'tennis',
      competition: m.tournament,
      tour: m.tour,
      startTime: m.date,
      home: { id: A, name: opts.names?.get(A) ?? A },
      away: { id: B, name: opts.names?.get(B) ?? B },
      surface: m.surface,
      bestOf: m.bestOf,
      status: 'scheduled',
      sourceId: m.sourceId,
    };
    const prep = engine.prepare({ ...base, event, asOf: m.date });
    if (prep.sport.model) {
      const res = tennisMatchResult(m, aIsWinner);
      for (const e of engine.estimate(prep, opts.markets)) {
        if (e.status !== 'available' || e.probability === undefined) continue;
        const y = resolveScenario('tennis', e.spec, res);
        if (y === null) continue;
        rows.push({ eventId: m.id, date: m.date, label: e.label, spec: e.spec, probability: e.probability, outcome: y, sport: 'tennis', market: e.spec.market, category: e.category, modelId: e.modelId, kind: 'backtest' });
      }
    }
    opts.onProgress?.(k + 1, targets.length);
  });
  return rows;
}
