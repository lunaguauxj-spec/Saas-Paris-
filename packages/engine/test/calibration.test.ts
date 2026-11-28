import { describe, expect, it } from 'vitest';
import { calibrationReport, groupedCalibration } from '../src/calibration/metrics.ts';
import { resolveScenario } from '../src/calibration/resolve.ts';
import { backtestTeamSport } from '../src/calibration/backtest.ts';
import { devig, overround } from '../src/odds/devig.ts';
import { compareOdds } from '../src/odds/compare.ts';
import { Rng } from '../src/math/rng.ts';
import { generateFootballLeague, SYNTHETIC_SOURCE } from '../src/synthetic/football.ts';
import { ProbabilityEngine } from '../src/engine.ts';
import type { EventResult, OddsQuote } from '../src/core/types.ts';

describe('métriques de calibration', () => {
  it('prévisions parfaitement calibrées → ECE faible, BSS > 0', () => {
    const rng = new Rng(1);
    const preds = Array.from({ length: 5000 }, () => {
      const p = rng.uniform();
      return { probability: p, outcome: (rng.uniform() < p ? 1 : 0) as 0 | 1 };
    });
    const r = calibrationReport(preds);
    expect(r.ece).toBeLessThan(0.03);
    expect(r.brierSkill).toBeGreaterThan(0.2);
    expect(r.bins.filter((b) => b.n > 0)).toHaveLength(10);
  });
  it('prévisions surconfiantes → ECE élevée', () => {
    const rng = new Rng(2);
    const preds = Array.from({ length: 5000 }, () => {
      const p = rng.uniform();
      const shown = p > 0.5 ? Math.min(1, p + 0.25) : Math.max(0, p - 0.25);
      return { probability: shown, outcome: (rng.uniform() < p ? 1 : 0) as 0 | 1, market: 'x' };
    });
    expect(calibrationReport(preds).ece).toBeGreaterThan(0.1);
    expect(Object.keys(groupedCalibration(preds, 'market'))).toEqual(['x']);
  });
});

describe('résolution des scénarios', () => {
  const r: EventResult = { homeScore: 2, awayScore: 1, homeScoreHT: 0, awayScoreHT: 1, sourceId: 't', recordedAt: '2025-01-01T00:00:00Z' };
  it('football', () => {
    expect(resolveScenario('football', { market: 'match_result', selection: 'home' }, r)).toBe(1);
    expect(resolveScenario('football', { market: 'total_goals', selection: 'over', line: 2.5 }, r)).toBe(1);
    expect(resolveScenario('football', { market: 'btts', selection: 'yes' }, r)).toBe(1);
    expect(resolveScenario('football', { market: 'ht_ft', selection: 'away/home' }, r)).toBe(1);
    expect(resolveScenario('football', { market: 'match_result', selection: 'away', period: '1H' }, r)).toBe(1);
    expect(resolveScenario('football', { market: 'handicap', selection: 'yes', side: 'home', line: -1 }, r)).toBeNull();
    expect(resolveScenario('football', { market: 'corners', selection: 'over', line: 9.5 }, r)).toBeNull();
  });
  it('hockey : prolongation', () => {
    const h: EventResult = { homeScore: 3, awayScore: 2, decidedIn: 'overtime', sourceId: 't', recordedAt: 'x' };
    expect(resolveScenario('hockey', { market: 'match_result', selection: 'draw', period: 'REG' }, h)).toBe(1);
    expect(resolveScenario('hockey', { market: 'moneyline', selection: 'home' }, h)).toBe(1);
    expect(resolveScenario('hockey', { market: 'overtime', selection: 'yes' }, h)).toBe(1);
  });
});

describe('cotes', () => {
  it('dévigorisation : somme à 1 et marge', () => {
    const odds = [1.9, 3.6, 4.2];
    expect(overround(odds)).toBeCloseTo(1 / 1.9 + 1 / 3.6 + 1 / 4.2 - 1, 10);
    for (const m of ['multiplicative', 'power', 'shin'] as const) {
      const p = devig(odds, m);
      expect(p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 8);
      expect(p[0]).toBeGreaterThan(p[2]);
    }
    // Shin et puissance réduisent plus la probabilité de l'outsider que la méthode multiplicative
    expect(devig(odds, 'shin')[2]).toBeLessThan(devig(odds, 'multiplicative')[2]);
  });

  it('comparaison : aucune cote → message explicite, jamais de fausse cote', () => {
    const c = compareOdds([], [], '2025-01-01T00:00:00Z');
    expect(c.available).toBe(false);
    expect(c.markets).toHaveLength(0);
  });

  it('comparaison avec un modèle', () => {
    const league = generateFootballLeague({ seed: 4, nTeams: 12, seasons: 2, withPlayers: false });
    const ev = league.fixtures[0];
    const engine = new ProbabilityEngine({ now: () => ev.startTime });
    const a = engine.analyze({ event: ev, asOf: ev.startTime, teamMatches: league.matches, tennisMatches: [], playerGames: [], players: [], availability: [], lineups: [], odds: [], sources: [SYNTHETIC_SOURCE] });
    const q = (selection: string, decimalOdds: number): OddsQuote => ({ eventId: ev.id, bookmaker: 'TestBook', market: 'match_result', selection, decimalOdds, capturedAt: ev.startTime, sourceId: 'test-odds' });
    const c = compareOdds(a.estimates, [q('home', 2.1), q('draw', 3.4), q('away', 3.6)], ev.startTime);
    expect(c.available).toBe(true);
    const m = c.markets[0];
    expect(m.complete).toBe(true);
    expect(m.overround).toBeGreaterThan(0);
    expect(m.selections.every((s) => s.model !== null && s.gapPP !== null)).toBe(true);
    expect(c.consensus).toHaveLength(3);
  });
});

describe('backtest walk-forward (données synthétiques)', () => {
  it('les probabilités 1X2 sont calibrées et meilleures que la référence', () => {
    const league = generateFootballLeague({ seed: 8, nTeams: 16, seasons: 3, withPlayers: false });
    const stripped = league.matches.map((m) => ({ ...m, stats: undefined }));
    const rows = backtestTeamSport(
      { teamMatches: stripped, tennisMatches: [], playerGames: [], players: [], availability: [], lineups: [], odds: [], sources: [SYNTHETIC_SOURCE] },
      {
        warmup: 240,
        limit: 300,
        markets: [
          { market: 'match_result', selection: 'home' },
          { market: 'match_result', selection: 'draw' },
          { market: 'match_result', selection: 'away' },
          { market: 'total_goals', selection: 'over', line: 2.5 },
        ],
      },
    );
    expect(rows.length).toBeGreaterThan(1000);
    const rep = calibrationReport(rows);
    expect(rep.ece).toBeLessThan(0.05);
    expect(rep.brierSkill).toBeGreaterThan(0);
  }, 120000);
});
