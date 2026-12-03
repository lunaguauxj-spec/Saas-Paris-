/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateFootballLeague, type EventFixture } from '@sportiq/engine';
import { Client, startEnv, TEST_SOURCE, type TestEnv } from './helpers.ts';
import { nextQuotaReset, quotaDayKey } from '../src/accounts/access.ts';
import { ingest } from '../src/ingest/service.ts';

const enc = encodeURIComponent;

describe('jour de quota Europe/Paris', () => {
  it('clé du jour et remise à zéro à minuit (heure de Paris), changements d’heure inclus', () => {
    expect(quotaDayKey(new Date('2026-06-30T21:59:00Z'))).toBe('2026-06-30'); // 23:59 à Paris (UTC+2)
    expect(quotaDayKey(new Date('2026-06-30T22:00:00Z'))).toBe('2026-07-01'); // 00:00 à Paris
    expect(nextQuotaReset(new Date('2026-06-30T12:00:00Z')).toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(nextQuotaReset(new Date('2026-01-15T12:00:00Z')).toISOString()).toBe('2026-01-15T23:00:00.000Z'); // UTC+1
    expect(nextQuotaReset(new Date('2026-03-28T12:00:00Z')).toISOString()).toBe('2026-03-28T23:00:00.000Z'); // veille du passage à l'heure d'été
    expect(nextQuotaReset(new Date('2026-03-29T12:00:00Z')).toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect(nextQuotaReset(new Date('2026-10-25T12:00:00Z')).toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });
});

describe('Starter : exactement 2 analyses complètes par jour (contrôle serveur)', () => {
  let env: TestEnv;
  let a: Client;
  let userId: string;
  beforeAll(async () => {
    env = await startEnv();
    a = new Client(env.base);
    userId = (await a.signup('starter@example.test')).user.id;
  });
  afterAll(() => env.close());
  const ev = (i: number) => enc(env.fixtures[i].id);

  it('sans abonnement : analyse refusée, aucun crédit', async () => {
    const r = await a.post(`/api/events/${ev(0)}/analysis`);
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('plan_required');
  });

  it('Starter : compteur 2/2, puis 1/2 après une analyse', async () => {
    env.ctx.access.grant(userId, 'starter', 'test', 'test');
    let me = (await a.get('/api/me')).body;
    expect(me.plan).toBe('starter');
    expect(me.usage.analyses).toMatchObject({ used: 0, limit: 2, remaining: 2 });
    const r = await a.post(`/api/events/${ev(0)}/analysis`);
    expect(r.status).toBe(200);
    expect(r.body.charged).toBe(true);
    expect(r.body.usage.analyses.remaining).toBe(1);
    me = (await a.get('/api/me')).body;
    expect(me.usage.analyses.remaining).toBe(1);
  });

  it('actualiser / rouvrir la même analyse ne consomme pas de crédit', async () => {
    const r = await a.post(`/api/events/${ev(0)}/analysis`, { refresh: true });
    expect(r.status).toBe(200);
    expect(r.body.charged).toBe(false);
    expect(r.body.usage.analyses.remaining).toBe(1);
  });

  it('double clic simultané : un seul crédit consommé', async () => {
    const [r1, r2] = await Promise.all([a.post(`/api/events/${ev(1)}/analysis`), a.post(`/api/events/${ev(1)}/analysis`)]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect([r1.body.charged, r2.body.charged].filter(Boolean)).toHaveLength(1);
    expect((await a.get('/api/me')).body.usage.analyses.remaining).toBe(0);
  });

  it('3e analyse bloquée avec message dédié ; le reste du site reste accessible', async () => {
    const r = await a.post(`/api/events/${ev(2)}/analysis`);
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('quota_exceeded');
    expect(r.body.error).toContain('Vous avez utilisé vos 2 analyses gratuites de votre abonnement Starter pour aujourd’hui.');
    expect(r.body.details.resetAt).toBeTruthy();
    expect((await a.get('/api/dashboard')).status).toBe(200);
    expect((await a.get('/api/history')).status).toBe(200);
    expect((await a.get('/api/favorites')).status).toBe(200);
    expect((await a.post(`/api/events/${ev(0)}/analysis`)).status).toBe(200); // déjà débloquée aujourd'hui
  });

  it('impossible de contourner : déconnexion/reconnexion et autre appareil', async () => {
    await a.post('/api/auth/logout');
    expect((await a.get('/api/me')).status).toBe(401);
    const login = await a.post('/api/auth/login', { email: 'starter@example.test', password: 'motdepasse-solide-42' });
    expect(login.status).toBe(200);
    expect(login.body.usage.analyses.remaining).toBe(0);
    const other = new Client(env.base);
    await other.post('/api/auth/login', { email: 'starter@example.test', password: 'motdepasse-solide-42' });
    expect((await other.post(`/api/events/${ev(3)}/analysis`)).status).toBe(429);
  });

  it('le journal de consommation trace les crédits et les refus', async () => {
    const log = (await a.get('/api/usage/log')).body as Array<{ outcome: string }>;
    expect(log.filter((l) => l.outcome === 'consumed')).toHaveLength(2);
    expect(log.some((l) => l.outcome === 'denied_quota')).toBe(true);
    expect(log.some((l) => l.outcome === 'denied_plan')).toBe(true);
    expect(() => env.ctx.db.prepare('DELETE FROM usage_events').run()).toThrow(/ajout seul/);
  });

  it('remise à zéro à minuit (Europe/Paris)', async () => {
    const before = (await a.get('/api/me')).body.usage;
    env.clock.t = Date.parse(before.resetAt) + 60_000;
    const me = (await a.get('/api/me')).body;
    expect(me.usage.dayKey).not.toBe(before.dayKey);
    expect(me.usage.analyses.remaining).toBe(2);
    expect((await a.post(`/api/events/${ev(2)}/analysis`)).body.charged).toBe(true);
  });

  it('une erreur serveur ne consomme pas de crédit', async () => {
    const svc = env.ctx.svc;
    const original = svc.analyze.bind(svc);
    svc.analyze = () => {
      throw new Error('panne simulée');
    };
    const r = await a.post(`/api/events/${ev(3)}/analysis`);
    svc.analyze = original;
    expect(r.status).toBe(500);
    expect((await a.get('/api/me')).body.usage.analyses.remaining).toBe(1);
  });

  it('une analyse sans probabilité (données insuffisantes) ne consomme pas de crédit', async () => {
    const lonely: EventFixture = { ...env.fixtures[0], id: 'evt:sans-donnees', home: { id: 'fb:inconnu-1', name: 'Inconnu 1' }, away: { id: 'fb:inconnu-2', name: 'Inconnu 2' } };
    ingest(env.ctx.repo, { source: TEST_SOURCE, events: [lonely] });
    const r = await a.post(`/api/events/${enc(lonely.id)}/analysis`);
    expect(r.status).toBe(200);
    expect(r.body.analysis.status).toBe('insufficient_data');
    expect(r.body.charged).toBe(false);
    expect((await a.get('/api/me')).body.usage.analyses.remaining).toBe(1);
  });

  it('Starter : probabilités principales uniquement, fonctionnalités Pro refusées côté serveur', async () => {
    const r = await a.post(`/api/events/${ev(2)}/analysis`);
    const an = r.body.analysis;
    expect(an.access.probabilities).toBe('core');
    expect(an.access.lockedEstimates).toBeGreaterThan(50);
    expect(an.estimates.every((e: any) => ['result', 'double_chance', 'totals', 'btts', 'sets', 'tiebreak', 'overtime'].includes(e.category))).toBe(true);
    expect(an.estimates.some((e: any) => e.spec.playerId)).toBe(false);
    expect(an.h2hMeetings).toBeNull();
    expect(an.matchups).toBeNull();
    expect(an.players.every((p: any) => p.metrics.length === 0)).toBe(true);
    expect(an.intelligenceScore.score).toBeGreaterThan(0);
    expect((await a.post(`/api/events/${ev(2)}/scenarios`, { specs: [{ market: 'total_goals', selection: 'over', line: 3.5 }] })).body.code).toBe('feature_locked');
    expect((await a.get(`/api/events/${ev(2)}/odds`)).status).toBe(403);
    expect((await a.post(`/api/events/${ev(2)}/explain`, { spec: { market: 'corners', selection: 'over', line: 9.5 } })).status).toBe(403);
    expect((await a.post(`/api/events/${ev(2)}/explain`, { spec: { market: 'match_result', selection: 'home' } })).status).toBe(200);
    // explication sur un match non débloqué : refusée (pas de contournement du quota)
    expect((await a.post(`/api/events/${ev(4)}/explain`, { spec: { market: 'match_result', selection: 'home' } })).body.code).toBe('feature_locked');
  });

  it('le client ne peut pas modifier son offre', async () => {
    await a.req('PATCH', '/api/me', { plan: 'pro', name: 'Tricheur' });
    const me = (await a.get('/api/me')).body;
    expect(me.plan).toBe('starter');
    expect((await a.post('/api/billing/change-plan', { plan: 'pro' })).status).toBe(503); // Stripe non configuré
    expect((await a.post('/api/subscription', { plan: 'pro' })).status).toBe(404);
  });

  it('protection CSRF : origine étrangère et corps non JSON refusés', async () => {
    const bad = await a.req('POST', `/api/events/${ev(2)}/analysis`, {}, { origin: 'https://evil.example' });
    expect(bad.status).toBe(403);
    const res = await fetch(`${env.base}/api/events/${ev(2)}/analysis`, { method: 'POST', headers: { cookie: a.cookie, 'content-type': 'text/plain' }, body: '{}' });
    expect(res.status).toBe(415);
  });

  it('SportIQ AI Starter : 5 messages par jour', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await a.post('/api/chat', { message: 'Analyse les matchs du jour' });
      expect(r.status).toBe(200);
    }
    const r6 = await a.post('/api/chat', { message: 'Encore une question' });
    expect(r6.status).toBe(429);
    expect(r6.body.code).toBe('quota_exceeded');
    const convs = (await a.get('/api/conversations')).body;
    expect(convs.length).toBeGreaterThan(0);
  });

  it('favoris limités à 10 et historique limité à 7 jours', async () => {
    for (let i = 0; i < 10; i++) expect((await a.post('/api/favorites', { kind: 'team', ref: `t${i}`, label: `Équipe ${i}` })).status).toBe(200);
    const r = await a.post('/api/favorites', { kind: 'team', ref: 't10', label: 'Équipe 10' });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('limit_reached');
    const h = (await a.get('/api/history')).body;
    expect(h.windowDays).toBe(7);
    expect(h.items.length).toBeGreaterThan(0);
    env.clock.t += 8 * 86_400_000;
    expect((await a.get('/api/history')).body.items).toHaveLength(0);
  });

  it('alertes Starter : uniquement « équipe favorite », 1 maximum', async () => {
    const thr = await a.post('/api/alerts', { kind: 'probability_threshold', eventId: env.fixtures[0].id, spec: { market: 'match_result', selection: 'home' }, label: 'x', threshold: 0.6, direction: 'above' });
    expect(thr.status).toBe(403);
    expect((await a.post('/api/alerts', { kind: 'favorite_team_match', teamId: env.fixtures[0].home.id, label: 'Mon équipe' })).status).toBe(200);
    expect((await a.post('/api/alerts', { kind: 'favorite_team_match', teamId: env.fixtures[0].away.id, label: 'Autre' })).status).toBe(429);
  });
});

describe('Pro et Lifetime', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv({ seed: 21 });
  });
  afterAll(() => env.close());

  it('Pro : toutes les probabilités, matchups, H2H détaillé, scénarios, sans limite de 2/jour', async () => {
    const p = new Client(env.base);
    const id = (await p.signup('pro2@example.test')).user.id;
    env.ctx.access.grant(id, 'pro', 'test', 'test');
    const me = (await p.get('/api/me')).body;
    expect(me.usage.analyses.limit).toBeNull();
    for (let i = 0; i < 4; i++) expect((await p.post(`/api/events/${enc(env.fixtures[i].id)}/analysis`)).status).toBe(200);
    const an = (await p.post(`/api/events/${enc(env.fixtures[0].id)}/analysis`)).body.analysis;
    expect(an.access.probabilities).toBe('all');
    expect(an.estimates.some((e: any) => e.spec.playerId)).toBe(true);
    expect(an.matchups.rows.length).toBeGreaterThan(0);
    expect(Array.isArray(an.h2hMeetings)).toBe(true);
    expect((await p.post(`/api/events/${enc(env.fixtures[5].id)}/scenarios`, { specs: [{ market: 'total_goals', selection: 'over', line: 3.5 }] })).status).toBe(200);
    const pc = (await p.get('/api/probability-center')).body;
    expect(pc.mode).toBe('full');
    expect(pc.items.length).toBeGreaterThan(3);
    expect((await p.post('/api/alerts', { kind: 'probability_threshold', eventId: env.fixtures[0].id, spec: { market: 'match_result', selection: 'home' }, label: 'Seuil', threshold: 0.01, direction: 'above' })).status).toBe(200);
  });

  it('Lifetime : fonctionnalités Pro, SportIQ AI plafonné (15/jour, 300/mois)', async () => {
    const l = new Client(env.base);
    const id = (await l.signup('life@example.test')).user.id;
    env.ctx.access.grant(id, 'lifetime', 'test', 'test');
    const me = (await l.get('/api/me')).body;
    expect(me.plan).toBe('lifetime');
    expect(me.entitlements).toMatchObject({ probabilities: 'all', matchups: true, aiMessagesPerDay: 15, aiMessagesPerMonth: 300, analysesFairUsePerDay: 100 });
    expect(me.usage.analyses.limit).toBeNull();
  });

  it('Starter Probability Center : uniquement les matchs débloqués', async () => {
    const s = new Client(env.base);
    const id = (await s.signup('s2@example.test')).user.id;
    env.ctx.access.grant(id, 'starter', 'test', 'test');
    expect((await s.get('/api/probability-center')).body.items).toHaveLength(0);
    await s.post(`/api/events/${enc(env.fixtures[1].id)}/analysis`);
    const pc = (await s.get('/api/probability-center')).body;
    expect(pc.mode).toBe('essential');
    expect(pc.items.map((x: any) => x.event.id)).toEqual([env.fixtures[1].id]);
  });

  it('alertes de probabilité évaluées par le planificateur', async () => {
    const { evaluateAlerts } = await import('../src/scheduler.ts');
    const fired = evaluateAlerts(env.ctx);
    expect(fired).toBeGreaterThan(0);
    const u = env.ctx.auth.userByEmail('pro2@example.test')!;
    expect(env.ctx.userData.notifications(u.id).unread).toBeGreaterThan(0);
  });
});

describe('authentification', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());
  it('validation, unicité, mauvais mot de passe, limitation des tentatives', async () => {
    const c = new Client(env.base);
    expect((await c.post('/api/auth/signup', { email: 'pas-un-email', password: 'motdepasse-solide-42', name: 'x', acceptTerms: true })).status).toBe(400);
    expect((await c.post('/api/auth/signup', { email: 'a@b.test', password: 'court', name: 'x', acceptTerms: true })).status).toBe(400);
    await c.signup('a@b.test');
    expect((await new Client(env.base).post('/api/auth/signup', { email: 'A@B.test', password: 'motdepasse-solide-42', name: 'x', acceptTerms: true })).status).toBe(409);
    const d = new Client(env.base);
    for (let i = 0; i < 8; i++) expect((await d.post('/api/auth/login', { email: 'a@b.test', password: 'mauvais-mot-de-passe' })).status).toBe(401);
    expect((await d.post('/api/auth/login', { email: 'a@b.test', password: 'motdepasse-solide-42' })).status).toBe(429);
    const row = env.ctx.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('a@b.test') as { password_hash: string };
    expect(row.password_hash.startsWith('scrypt$')).toBe(true);
    const s = env.ctx.db.prepare('SELECT token_hash FROM sessions LIMIT 1').get() as { token_hash: string };
    expect(c.cookie).not.toContain(s.token_hash);
  });
  void generateFootballLeague;
});
