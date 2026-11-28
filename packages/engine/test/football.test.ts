import { describe, expect, it } from 'vitest';
import { ProbabilityEngine } from '../src/engine.ts';
import { generateFootballLeague, SYNTHETIC_SOURCE } from '../src/synthetic/football.ts';
import type { EventDataBundle, ProbabilityEstimate } from '../src/core/types.ts';
import { UNAVAILABLE_MESSAGE } from '../src/core/types.ts';

const league = generateFootballLeague({ seed: 11, nTeams: 16, seasons: 2 });

function bundleFor(fixtureIdx = 0, overrides: Partial<EventDataBundle> = {}): EventDataBundle {
  const event = league.fixtures[fixtureIdx];
  return {
    event,
    asOf: event.startTime,
    teamMatches: league.matches,
    tennisMatches: [],
    playerGames: league.playerGames,
    players: league.players,
    availability: [],
    lineups: [],
    odds: [],
    sources: [SYNTHETIC_SOURCE],
    ...overrides,
  };
}

const find = (es: ProbabilityEstimate[], market: string, selection: string, extra: Record<string, unknown> = {}) =>
  es.find((e) => e.spec.market === market && e.spec.selection === selection && Object.entries(extra).every(([k, v]) => (e.spec as unknown as Record<string, unknown>)[k] === v));

describe('Football — moteur complet', () => {
  const engine = new ProbabilityEngine({ now: () => '2026-01-01T00:00:00.000Z' });
  const analysis = engine.analyze(bundleFor(0));

  it('produit une analyse avec des probabilités cohérentes', () => {
    expect(analysis.status).toBe('ok');
    const h = find(analysis.estimates, 'match_result', 'home')!;
    const d = find(analysis.estimates, 'match_result', 'draw')!;
    const a = find(analysis.estimates, 'match_result', 'away')!;
    expect(h.status).toBe('available');
    expect(h.probability! + d.probability! + a.probability!).toBeCloseTo(1, 6);
    const o25 = find(analysis.estimates, 'total_goals', 'over', { line: 2.5 })!;
    const u25 = find(analysis.estimates, 'total_goals', 'under', { line: 2.5 })!;
    expect(o25.probability! + u25.probability!).toBeCloseTo(1, 6);
    const dc = find(analysis.estimates, 'double_chance', '1X')!;
    expect(dc.probability!).toBeCloseTo(h.probability! + d.probability!, 6);
    const bttsY = find(analysis.estimates, 'btts', 'yes')!;
    const bttsN = find(analysis.estimates, 'btts', 'no')!;
    expect(bttsY.probability! + bttsN.probability!).toBeCloseTo(1, 6);
  });

  it('fournit intervalle, qualité, observations, facteurs et risques', () => {
    const h = find(analysis.estimates, 'match_result', 'home')!;
    expect(h.interval).toBeDefined();
    expect(h.interval!.low).toBeLessThanOrEqual(h.probability! + 1e-9);
    expect(h.interval!.high).toBeGreaterThanOrEqual(h.probability! - 1e-9);
    expect(h.dataQuality).toBeGreaterThan(0);
    expect(h.observations).toBeGreaterThan(20);
    expect(h.factors.length).toBeGreaterThan(2);
    expect(h.risks.some((r) => r.id === 'synthetic')).toBe(true);
    expect(analysis.dataReport.syntheticDataPresent).toBe(true);
  });

  it('les marchés de mi-temps, corners, cartons, tirs et joueurs sont calculés', () => {
    expect(find(analysis.estimates, 'match_result', 'home', { period: '1H' })?.status).toBe('available');
    expect(analysis.estimates.some((e) => e.spec.market === 'corners' && e.status === 'available')).toBe(true);
    expect(analysis.estimates.some((e) => e.spec.market === 'yellow_cards' && e.status === 'available')).toBe(true);
    expect(analysis.estimates.some((e) => e.spec.market === 'shots_on_target' && e.status === 'available')).toBe(true);
    const pg = analysis.estimates.filter((e) => e.spec.market === 'player_goal' && e.status === 'available');
    expect(pg.length).toBeGreaterThan(5);
    for (const e of pg) expect(e.probability!).toBeLessThan(0.8);
    expect(analysis.players.length).toBeGreaterThan(10);
    const htft = analysis.estimates.filter((e) => e.spec.market === 'ht_ft' && e.status === 'available');
    expect(htft.reduce((s, e) => s + e.probability!, 0)).toBeCloseTo(1, 4);
  });

  it('retrouve approximativement les taux de buts simulés', () => {
    const ev = league.fixtures[0];
    const h = league.teams.find((t) => t.id === ev.home.id)!;
    const a = league.teams.find((t) => t.id === ev.away.id)!;
    const trueLh = Math.exp(league.truth.mu + league.truth.home + h.att + a.def);
    const lh = analysis.model!.expected[0].value;
    expect(Math.abs(Math.log(lh / trueLh))).toBeLessThan(0.35);
  });

  it('refuse de produire un pourcentage sans données suffisantes', () => {
    const few = bundleFor(0, { teamMatches: league.matches.slice(0, 20) });
    const res = engine.analyze(few);
    expect(res.status).toBe('insufficient_data');
    expect(res.estimates).toHaveLength(0);
    expect(res.message).toContain(UNAVAILABLE_MESSAGE);
  });

  it('les scénarios joueurs absents sont indisponibles', () => {
    const ev = league.fixtures[0];
    const striker = league.players.find((p) => p.teamId === ev.home.id && p.position === 'FW')!;
    const b = bundleFor(0, {
      availability: [{ playerId: striker.id, teamId: ev.home.id, status: 'out', reason: 'blessure', sourceId: 'synthetic', reportedAt: ev.startTime }],
    });
    const prep = engine.prepare(b);
    const [est] = engine.estimate(prep, [{ market: 'player_goal', selection: 'yes', line: 0.5, playerId: striker.id }]);
    expect(est.status).toBe('unavailable');
    expect(est.unavailableReason).toContain(UNAVAILABLE_MESSAGE);
    const res = engine.analyze(prep);
    const factor = find(res.estimates, 'match_result', 'home')!.factors.find((f) => f.id === 'absences:home');
    expect(factor).toBeDefined();
    expect(factor!.deltaPP).toBeLessThan(0);
  });

  it('explication détaillée « Pourquoi X % ? »', () => {
    const prep = engine.prepare(bundleFor(1));
    const ex = engine.explain(prep, { market: 'total_goals', selection: 'over', line: 2.5 });
    expect(ex.summary).toContain('%');
    expect(ex.steps.length).toBeGreaterThan(4);
    expect(ex.inputs.length).toBeGreaterThan(1);
    expect(ex.favourable.length + ex.unfavourable.length).toBeGreaterThan(0);
  });

  it('les estimations sont reproductibles (graine déterministe)', () => {
    const again = engine.analyze(bundleFor(0));
    const a1 = find(analysis.estimates, 'match_result', 'home')!;
    const a2 = find(again.estimates, 'match_result', 'home')!;
    expect(a2.interval).toEqual(a1.interval);
  });

  it('mode direct : score courant intégré', () => {
    const ev = { ...league.fixtures[0], status: 'live' as const, live: { updatedAt: league.fixtures[0].startTime, minute: 80, homeScore: 2, awayScore: 0, sourceId: 'synthetic' } };
    const res = engine.analyze(bundleFor(0, { event: ev }));
    const h = find(res.estimates, 'match_result', 'home')!;
    expect(h.probability!).toBeGreaterThan(0.9);
    expect(find(res.estimates, 'corners', 'over')).toBeUndefined();
  });
});
