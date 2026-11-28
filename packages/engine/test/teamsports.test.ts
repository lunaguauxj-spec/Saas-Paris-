import { describe, expect, it } from 'vitest';
import { ProbabilityEngine } from '../src/engine.ts';
import { generateBasketballLeague, generateHockeyLeague } from '../src/synthetic/teamsports.ts';
import { SYNTHETIC_SOURCE } from '../src/synthetic/football.ts';
import type { EventDataBundle, ProbabilityEstimate } from '../src/core/types.ts';

const engine = new ProbabilityEngine({ now: () => '2026-01-01T00:00:00.000Z' });
const avail = (es: ProbabilityEstimate[], market: string) => es.filter((e) => e.spec.market === market && e.status === 'available');

describe('Basketball', () => {
  const lg = generateBasketballLeague({ seed: 21 });
  const ev = lg.fixtures[0];
  const bundle: EventDataBundle = {
    event: ev,
    asOf: ev.startTime,
    teamMatches: lg.matches,
    tennisMatches: [],
    playerGames: lg.games,
    players: lg.players,
    availability: [],
    lineups: [],
    odds: [],
    sources: [SYNTHETIC_SOURCE],
  };
  const res = engine.analyze(bundle);

  it('victoire, handicap, totaux et marges cohérents', () => {
    expect(res.status).toBe('ok');
    const ml = avail(res.estimates, 'moneyline');
    expect(ml[0].probability! + ml[1].probability!).toBeCloseTo(1, 9);
    const margins = avail(res.estimates, 'winning_margin');
    expect(margins.reduce((s, e) => s + e.probability!, 0)).toBeCloseTo(1, 3);
    const home = ml.find((e) => e.spec.selection === 'home')!.probability!;
    const homeBands = margins.filter((e) => e.spec.selection.startsWith('home:')).reduce((s, e) => s + e.probability!, 0);
    expect(homeBands).toBeCloseTo(home, 3);
    expect(avail(res.estimates, 'total_points').length).toBeGreaterThan(5);
  });

  it('sigma résiduel proche de la vérité (≈ 11,2 points)', () => {
    const sigma = Number(res.model!.diagnostics.sigma_residuel);
    expect(sigma).toBeGreaterThan(9.5);
    expect(sigma).toBeLessThan(12.5);
  });

  it('props joueurs : points, rebonds, double-double', () => {
    const pts = avail(res.estimates, 'player_points');
    expect(pts.length).toBeGreaterThan(10);
    const dd = avail(res.estimates, 'player_double_double');
    expect(dd.length).toBeGreaterThan(5);
    for (const e of dd) {
      expect(e.probability!).toBeGreaterThanOrEqual(0);
      expect(e.probability!).toBeLessThanOrEqual(1);
      expect(e.interval).toBeDefined();
    }
    const prep = engine.prepare(bundle);
    const pid = pts[0].spec.playerId!;
    const [p15, p20, p25] = engine.estimate(prep, [15.5, 20.5, 25.5].map((line) => ({ market: 'player_points', selection: 'over', line, playerId: pid })));
    expect(p15.probability!).toBeGreaterThan(p20.probability!);
    expect(p20.probability!).toBeGreaterThan(p25.probability!);
  });
});

describe('Hockey', () => {
  const lg = generateHockeyLeague({ seed: 31 });
  const ev = lg.fixtures[0];
  const bundle: EventDataBundle = {
    event: ev,
    asOf: ev.startTime,
    teamMatches: lg.matches,
    tennisMatches: [],
    playerGames: lg.games,
    players: lg.players,
    availability: [],
    lineups: [],
    odds: [],
    sources: [SYNTHETIC_SOURCE],
  };
  const res = engine.analyze(bundle);

  it('victoire (prolongation incluse), temps réglementaire et prolongation', () => {
    expect(res.status).toBe('ok');
    const ml = avail(res.estimates, 'moneyline');
    expect(ml[0].probability! + ml[1].probability!).toBeCloseTo(1, 9);
    const reg = avail(res.estimates, 'match_result');
    expect(reg.reduce((s, e) => s + e.probability!, 0)).toBeCloseTo(1, 6);
    const draw = reg.find((e) => e.spec.selection === 'draw')!.probability!;
    const ot = avail(res.estimates, 'overtime')[0].probability!;
    expect(ot).toBeCloseTo(draw, 9);
    expect(ot).toBeGreaterThan(0.12);
    expect(ot).toBeLessThan(0.32);
  });

  it('tirs, arrêts du gardien et joueurs', () => {
    expect(avail(res.estimates, 'shots_on_goal').length).toBeGreaterThan(0);
    expect(avail(res.estimates, 'goalie_saves').length).toBeGreaterThan(0);
    expect(avail(res.estimates, 'player_goal').length).toBeGreaterThan(5);
    const q = Number(res.model!.methodology.find((m) => m.startsWith('Part des égalités'))!.match(/(\d+,\d) %/)![1].replace(',', '.'));
    expect(q).toBeGreaterThan(50);
    expect(q).toBeLessThan(75);
  });
});
