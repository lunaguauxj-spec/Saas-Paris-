/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { generateFootballLeague, SYNTHETIC_SOURCE, type TeamMatchRecord } from '@sportiq/engine';
import { openDb } from '../src/db.ts';
import { Repository } from '../src/repository.ts';
import { SportIQService } from '../src/service.ts';
import { ingest } from '../src/ingest/service.ts';
import { startEnv, Client, TEST_SOURCE, type TestEnv } from './helpers.ts';
import { parseFootballData } from '../src/ingest/footballData.ts';
import { parseSackmann } from '../src/ingest/sackmann.ts';
import { parseCsv } from '../src/ingest/csv.ts';
import { allowedPercentages, checkGrounding } from '../src/ai/grounding.ts';
import { deterministicAnswer } from '../src/ai/fallback.ts';


describe('registre immuable', () => {
  it('interdit modification et suppression, refuse les prévisions tardives', () => {
    const db = openDb(':memory:');
    db.prepare(
      `INSERT INTO predictions (snapshot_id, event_id, sport, competition, spec_json, spec_key, market, label, category, model_id, model_version, engine_version, probability, data_quality, confidence, observations, computed_at, event_start, kind, inputs_hash, prev_hash, hash)
       VALUES ('s', 'e', 'football', 'c', '{}', 'k', 'm', 'l', 'result', 'x', '1', '1', 0.5, 80, 70, 10, '2025-01-01T10:00:00Z', '2025-01-01T15:00:00Z', 'prematch', 'h', 'GENESIS', 'abc')`,
    ).run();
    expect(() => db.prepare('UPDATE predictions SET probability = 0.9').run()).toThrow(/immuable/);
    expect(() => db.prepare('DELETE FROM predictions').run()).toThrow(/immuable/);
    expect(() =>
      db.prepare(
        `INSERT INTO predictions (snapshot_id, event_id, sport, competition, spec_json, spec_key, market, label, category, model_id, model_version, engine_version, probability, data_quality, confidence, observations, computed_at, event_start, kind, inputs_hash, prev_hash, hash)
         VALUES ('s', 'e', 'football', 'c', '{}', 'k', 'm', 'l', 'result', 'x', '1', '1', 0.5, 80, 70, 10, '2025-01-01T16:00:00Z', '2025-01-01T15:00:00Z', 'prematch', 'h', 'abc', 'def')`,
      ).run(),
    ).toThrow(/avant le début/);
  });
});

describe('adaptateurs', () => {
  it('CSV avec guillemets et BOM', () => {
    const rows = parseCsv('﻿a,b\n"x, y",2\n');
    expect(rows).toEqual([{ a: 'x, y', b: '2' }]);
  });
  it('Football-Data.co.uk : matchs, statistiques, cotes, matchs à venir', () => {
    const csv = [
      'Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,HS,AS,HST,AST,HF,AF,HC,AC,HY,AY,HR,AR,B365H,B365D,B365A,B365>2.5,B365<2.5',
      'E0,16/08/2024,20:00,Man United,Fulham,1,0,H,0,0,D,14,10,5,2,12,10,7,8,2,3,0,0,1.6,4.2,5.25,1.66,2.2',
      'E0,24/05/2026,16:00,Arsenal,Chelsea,,,,,,,,,,,,,,,,,,,2.0,3.6,3.7,,',
    ].join('\n');
    const p = parseFootballData(csv, { capturedAt: '2026-05-20T00:00:00.000Z' });
    expect(p.teamMatches).toHaveLength(1);
    const m = p.teamMatches![0];
    expect(m.competition).toBe('Premier League');
    expect(m.homeScore).toBe(1);
    expect(m.stats?.home.corners).toBe(7);
    expect(m.stats?.away.shots_on_target).toBe(2);
    expect(p.events).toHaveLength(1);
    expect(p.events![0].startTime).toBe('2026-05-24T16:00:00.000Z');
    expect(p.odds!.filter((o) => o.eventId === m.id)).toHaveLength(5);
    expect(p.odds!.filter((o) => o.eventId === p.events![0].id)).toHaveLength(3);
  });
  it('Sackmann : statistiques de service et ordre des tours', () => {
    const csv = [
      'tourney_id,tourney_name,surface,draw_size,tourney_level,tourney_date,match_num,winner_id,winner_seed,winner_entry,winner_name,winner_hand,winner_ht,winner_ioc,winner_age,loser_id,loser_seed,loser_entry,loser_name,loser_hand,loser_ht,loser_ioc,loser_age,score,best_of,round,minutes,w_ace,w_df,w_svpt,w_1stIn,w_1stWon,w_2ndWon,w_SvGms,w_bpSaved,w_bpFaced,l_ace,l_df,l_svpt,l_1stIn,l_1stWon,l_2ndWon,l_SvGms,l_bpSaved,l_bpFaced',
      '2024-0339,Brisbane,Hard,32,A,20240101,300,105777,1,,Grigor Dimitrov,R,191,BUL,32.6,208029,,,Holger Rune,R,188,DEN,20.6,7-6(5) 6-4,3,F,111,13,1,72,51,41,10,10,3,3,6,2,74,48,35,12,10,3,5',
    ].join('\n');
    const p = parseSackmann(csv);
    const m = p.tennisMatches![0];
    expect(m.winnerId).toBe('tn:atp:105777');
    expect(m.surface).toBe('hard');
    expect(m.winnerStats).toMatchObject({ servePoints: 72, firstWon: 41, secondWon: 10 });
    expect(m.date).toBe('2024-01-07T12:00:00.000Z');
  });
});

describe('contrôle d’ancrage de SportIQ AI', () => {
  it('accepte les valeurs des outils et rejette les valeurs inventées', () => {
    const allowed = allowedPercentages([{ scenarios: [{ probability_pct: 57.4 }, { probability_pct: 24.1 }] }]);
    expect(checkGrounding('Victoire : 57,4 %, nul 24,1 %, écart 33,3 points.', allowed).grounded).toBe(true);
    const bad = checkGrounding('Victoire : 63,2 %.', allowed);
    expect(bad.grounded).toBe(false);
    expect(bad.unverified[0]).toContain('63,2');
  });
});

describe('cycle complet : analyse → registre → résultat → calibration', () => {
  let env: TestEnv;
  const c = () => new Client(env.base);
  let pro: Client;
  beforeAll(async () => {
    env = await startEnv({ startOffsetHours: 3 });
    pro = c();
    const me = await pro.signup('pro@example.test');
    env.ctx.access.grant(me.user.id, 'pro', 'test', 'test');
  });
  afterAll(() => env.close());

  it('analyse : instantané pré-match enregistré, pas de doublon', async () => {
    const evs = (await pro.get('/api/events')).body;
    expect(evs.length).toBe(env.fixtures.length);
    const a = await pro.post(`/api/events/${encodeURIComponent(env.fixtures[0].id)}/analysis`);
    expect(a.status).toBe(200);
    expect(a.body.analysis.status).toBe('ok');
    expect(a.body.ledger.recorded).toBeGreaterThan(50);
    const again = await pro.post(`/api/events/${encodeURIComponent(env.fixtures[0].id)}/analysis`, { refresh: true });
    expect(again.body.ledger.recorded).toBe(0);
    expect(env.ctx.repo.verifyLedger().ok).toBe(true);
  });

  it('scénario personnalisé, explication, cotes absentes', async () => {
    const id = encodeURIComponent(env.fixtures[0].id);
    const r = await pro.post(`/api/events/${id}/scenarios`, { specs: [{ market: 'total_goals', selection: 'over', line: 3.5 }] });
    expect(r.body[0].status).toBe('available');
    const ex = await pro.post(`/api/events/${id}/explain`, { spec: { market: 'match_result', selection: 'home' } });
    expect(ex.body.summary).toContain('%');
    const odds = await pro.get(`/api/events/${id}/odds`);
    expect(odds.body.available).toBe(false);
  });

  it('routes d’import protégées', async () => {
    const r = await fetch(`${env.base}/api/admin/import/json`, { method: 'POST', body: '{}' });
    expect(r.status).toBe(401);
  });

  it('après le résultat : calibration calculée, prévision inchangée', async () => {
    const ev = env.fixtures[0];
    const before = env.ctx.repo.latestPredictions({ eventId: ev.id });
    const match: TeamMatchRecord = { id: 'res:1', sport: 'football', competition: ev.competition, date: ev.startTime, homeId: ev.home.id, awayId: ev.away.id, homeScore: 2, awayScore: 1, homeScoreHT: 1, awayScoreHT: 0, sourceId: TEST_SOURCE.id };
    env.clock.t = Date.parse(ev.startTime) + 3 * 3_600_000;
    const rep = ingest(env.ctx.repo, { source: TEST_SOURCE, teamMatches: [match] });
    expect(rep.resultsLinked).toBe(1);
    const cal = await pro.get('/api/calibration');
    expect(cal.body.overall.n).toBeGreaterThan(30);
    const after = env.ctx.repo.latestPredictions({ eventId: ev.id });
    expect(after.map((p) => p.probability)).toEqual(before.map((p) => p.probability));
    const late = env.ctx.svc.analyze(ev.id, { refresh: true })!;
    expect(late.recorded.recorded).toBe(0);
  });

  it('mode déterministe de SportIQ AI : chiffres issus du moteur', () => {
    const user = env.ctx.auth.userByEmail('pro@example.test')!;
    const gw = env.ctx.gateway(user);
    const d = deterministicAnswer(gw, 'Pourquoi cette probabilité ?', env.fixtures[1].id);
    expect(d.answer).toContain('Facteurs favorables');
    const g = deterministicAnswer(gw, 'Quelle est la probabilité de plus de 2,5 buts ?', env.fixtures[1].id);
    expect(g.answer).toMatch(/Plus de 2,5 buts/);
  });
});

describe('données synthétiques', () => {
  it('ne sont jamais enregistrées dans le registre', () => {
    const repo = new Repository(openDb(':memory:'));
    const svc = new SportIQService(repo);
    const lg = generateFootballLeague({ seed: 2, nTeams: 10, seasons: 2, withPlayers: false, start: new Date(Date.now() - 488 * 86_400_000).toISOString() });
    ingest(repo, { source: SYNTHETIC_SOURCE, teamMatches: lg.matches, events: lg.fixtures, participants: lg.teams.map((t) => ({ ...t, sport: 'football' as const })) });
    const a = svc.analyze(lg.fixtures[0].id)!;
    expect(a.analysis.status).toBe('ok');
    expect(a.recorded.recorded).toBe(0);
    expect(a.recorded.reason).toMatch(/synthétiques/);
  });
});
