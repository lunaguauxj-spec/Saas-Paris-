import { describe, expect, it } from 'vitest';
import { holdProbability, matchDistributions, matchWinProbability, setDistribution, tiebreakProbability } from '../src/models/tennis/markov.ts';
import { Rng } from '../src/math/rng.ts';
import { simulateMatch, generateTennisTour } from '../src/synthetic/tennis.ts';
import { SYNTHETIC_SOURCE } from '../src/synthetic/football.ts';
import { ProbabilityEngine } from '../src/engine.ts';
import type { EventDataBundle } from '../src/core/types.ts';

describe('Markov tennis — valeurs de référence', () => {
  it('jeu de service : p=0,5 → 0,5 ; p=0,6 → 0,7357', () => {
    expect(holdProbability(0.5)).toBeCloseTo(0.5, 10);
    expect(holdProbability(0.6)).toBeCloseTo(0.735729, 5);
  });
  it('tie-break symétrique → 0,5', () => {
    expect(tiebreakProbability(0.65, 0.65)).toBeCloseTo(0.5, 10);
    expect(tiebreakProbability(0.65, 0.65, 10)).toBeCloseTo(0.5, 10);
  });
  it('set : distribution somme à 1', () => {
    const d = setDistribution(0.64, 0.6, true, 'tb7');
    expect(d.reduce((s, o) => s + o.prob, 0)).toBeCloseTo(1, 9);
  });
  it('match : symétrie et cohérence des distributions', () => {
    expect(matchWinProbability(0.62, 0.62, 3, 'tb7', 'tb7')).toBeCloseTo(0.5, 10);
    const d = matchDistributions(0.66, 0.6, 3, 'tb7', 'tb7');
    expect(d.pMatchA).toBeCloseTo(matchWinProbability(0.66, 0.6, 3, 'tb7', 'tb7'), 9);
    const sumScores = [...d.setScores.values()].reduce((s, v) => s + v, 0);
    expect(sumScores).toBeCloseTo(1, 9);
    expect(d.totalGames.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
    expect(d.totalBreaks.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
    expect((d.setScores.get('2-0') ?? 0) + (d.setScores.get('2-1') ?? 0)).toBeCloseTo(d.pMatchA, 9);
  });
  it('concorde avec une simulation Monte-Carlo point par point', () => {
    const rng = new Rng(5);
    const pA = 0.67;
    const pB = 0.61;
    let wins = 0;
    let games = 0;
    let tb = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const r = simulateMatch(rng, pA, pB, 3);
      if (r.winnerIsA) wins++;
      games += r.sets.reduce((s, [a, b]) => s + a + b, 0);
      if (r.sets.some(([a, b]) => a + b === 13)) tb++;
    }
    const d = matchDistributions(pA, pB, 3, 'tb7', 'tb7');
    let mean = 0;
    for (let i = 0; i < d.totalGames.length; i++) mean += i * d.totalGames[i];
    expect(Math.abs(wins / N - d.pMatchA)).toBeLessThan(0.012);
    expect(Math.abs(games / N - mean)).toBeLessThan(0.15);
    expect(Math.abs(tb / N - d.pAnyTiebreak)).toBeLessThan(0.012);
  });
});

describe('Tennis — moteur complet', () => {
  const tour = generateTennisTour({ seed: 3, nPlayers: 20, nMatches: 1200 });
  const engine = new ProbabilityEngine({ now: () => '2026-01-01T00:00:00.000Z' });
  const ev = tour.fixtures[0];
  const bundle: EventDataBundle = {
    event: ev,
    asOf: ev.startTime,
    teamMatches: [],
    tennisMatches: tour.matches,
    playerGames: [],
    players: [],
    availability: [],
    lineups: [],
    odds: [],
    sources: [SYNTHETIC_SOURCE],
  };
  const res = engine.analyze(bundle);

  it('calcule victoire, sets, jeux, tie-breaks et breaks', () => {
    expect(res.status).toBe('ok');
    const w = res.estimates.filter((e) => e.spec.market === 'match_winner');
    expect(w[0].probability! + w[1].probability!).toBeCloseTo(1, 9);
    for (const m of ['set_score', 'total_games', 'tiebreak', 'player_breaks', 'hold_service', 'games_handicap', 'comeback'])
      expect(res.estimates.some((e) => e.spec.market === m && e.status === 'available')).toBe(true);
    expect(res.model!.diagnostics.mode).toBe('markov');
  });

  it('retrouve les probabilités de point au service simulées (± 4 points)', () => {
    const a = tour.players.find((p) => p.id === ev.home.id)!;
    const b = tour.players.find((p) => p.id === ev.away.id)!;
    const trueA = 1 / (1 + Math.exp(-(tour.mu + a.serve - b.ret)));
    const est = res.model!.expected[0].value;
    expect(Math.abs(est - trueA)).toBeLessThan(0.04);
  });

  it('sans statistiques de service : seule la victoire est estimée', () => {
    const noStats = { ...bundle, tennisMatches: tour.matches.map((m) => ({ ...m, winnerStats: undefined, loserStats: undefined })) };
    const r = engine.analyze(noStats);
    expect(r.model!.diagnostics.mode).toBe('glicko');
    const prep = engine.prepare(noStats);
    const [e] = engine.estimate(prep, [{ market: 'total_games', selection: 'over', line: 22.5 }]);
    expect(e.status).toBe('unavailable');
  });
});
