/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { clientIp } from '../src/http/server.ts';
import { publicUrlFromEnv } from '../src/billing/stripe.ts';
import { openDb } from '../src/db.ts';
import { createContext } from '../src/context.ts';
import { refreshDemoData } from '../src/ingest/synthetic.ts';
import { Client, startEnv, type TestEnv } from './helpers.ts';

const req = (xff: string | undefined, socket = '10.0.0.9') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: socket } }) as unknown as IncomingMessage;

describe('Déploiement : adresse du client derrière un proxy', () => {
  it('sans proxy de confiance, X-Forwarded-For est ignoré (falsifiable)', () => {
    expect(clientIp(req('1.2.3.4'), 0)).toBe('10.0.0.9');
  });
  it('derrière 1 proxy : l’adresse ajoutée par le proxy, pas celle choisie par le client', () => {
    expect(clientIp(req('6.6.6.6, 203.0.113.7'), 1)).toBe('203.0.113.7');
    expect(clientIp(req('203.0.113.7'), 1)).toBe('203.0.113.7');
    expect(clientIp(req(undefined), 1)).toBe('10.0.0.9');
  });
  it('derrière 2 proxys', () => {
    expect(clientIp(req('6.6.6.6, 203.0.113.7, 172.16.0.2'), 2)).toBe('203.0.113.7');
  });
});

describe('Déploiement : URL publique', () => {
  it('APP_URL prioritaire, sinon l’adresse fournie par l’hébergeur', () => {
    expect(publicUrlFromEnv({ APP_URL: 'https://sportiq.fr/', RENDER_EXTERNAL_URL: 'https://x.onrender.com' } as any)).toBe('https://sportiq.fr');
    expect(publicUrlFromEnv({ RENDER_EXTERNAL_URL: 'https://sportiq.onrender.com' } as any)).toBe('https://sportiq.onrender.com');
    expect(publicUrlFromEnv({ RAILWAY_PUBLIC_DOMAIN: 'sportiq.up.railway.app' } as any)).toBe('https://sportiq.up.railway.app');
    expect(publicUrlFromEnv({ FLY_APP_NAME: 'sportiq' } as any)).toBe('https://sportiq.fly.dev');
    expect(publicUrlFromEnv({ PORT: '9000' } as any)).toBe('http://localhost:9000');
  });
});

describe('Déploiement : attribution d’offre par l’administrateur', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());
  it('jeton requis ; attribution, expiration et retrait tracés', async () => {
    const c = new Client(env.base);
    await c.signup('demo-admin@example.test');
    const anon = new Client(env.base);
    expect((await anon.post('/api/admin/grant-plan', { email: 'demo-admin@example.test', plan: 'pro' })).status).toBe(401);
    expect((await anon.req('POST', '/api/admin/grant-plan', { email: 'demo-admin@example.test', plan: 'pro' }, { 'x-admin-token': 'mauvais' })).status).toBe(401);
    const ok = await anon.req('POST', '/api/admin/grant-plan', { email: 'demo-admin@example.test', plan: 'pro', days: 30, reason: 'démo' }, { 'x-admin-token': 'secret' });
    expect(ok.status).toBe(200);
    expect(ok.body.plan).toBe('pro');
    expect((await c.get('/api/me')).body.plan).toBe('pro');
    expect((await anon.req('POST', '/api/admin/grant-plan', { email: 'inconnu@example.test', plan: 'pro' }, { 'x-admin-token': 'secret' })).status).toBe(404);
    expect((await anon.req('POST', '/api/admin/grant-plan', { email: 'demo-admin@example.test', plan: 'gold' }, { 'x-admin-token': 'secret' })).status).toBe(400);
    const rv = await anon.req('POST', '/api/admin/grant-plan', { email: 'demo-admin@example.test', plan: 'none' }, { 'x-admin-token': 'secret' });
    expect(rv.body.plan).toBe('none');
    expect((await c.get('/api/me')).body.plan).toBe('none');
  });
});

describe('Déploiement : mode démo (données synthétiques)', () => {
  it('charge les données si absentes, ne recharge pas tant qu’il reste des matchs à venir, recharge ensuite', () => {
    const ctx = createContext(openDb(':memory:'), { billing: { prices: {}, appUrl: 'http://127.0.0.1' } });
    const t0 = Date.parse('2026-11-29T12:00:00Z');
    expect(refreshDemoData(ctx.repo, ctx.db, t0)).toBe(true);
    const count = () => (ctx.db.prepare('SELECT COUNT(*) AS n FROM events').get() as any).n;
    const n = count();
    expect(n).toBeGreaterThan(0);
    expect(refreshDemoData(ctx.repo, ctx.db, t0 + 3_600_000)).toBe(false);
    // Trois jours plus tard, tous les matchs sont passés : rechargement idempotent (mêmes identifiants)
    expect(refreshDemoData(ctx.repo, ctx.db, t0 + 3 * 86_400_000)).toBe(true);
    expect(count()).toBe(n);
    const last = (ctx.db.prepare('SELECT MAX(start_time) AS m FROM events').get() as any).m;
    expect(Date.parse(last)).toBeGreaterThan(t0 + 3 * 86_400_000);
  }, 120_000);
});

describe('Déploiement : attributions déclarées dans la configuration (SPORTIQ_GRANT_PLANS)', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());
  it('attribue l’offre aux comptes existants, idempotent, ignore les entrées invalides', async () => {
    const { applyEnvGrants } = await import('../src/accounts/bootstrap.ts');
    const c = new Client(env.base);
    await c.signup('fondateur@example.test');
    const spec = 'Fondateur@Example.test:pro, absent@example.test:lifetime, mauvais-format, x@example.test:gold';
    const r1 = applyEnvGrants(env.ctx, spec);
    expect(r1).toMatchObject({ applied: 1, unchanged: 0, missing: 1 });
    expect(r1.invalid).toHaveLength(2);
    expect((await c.get('/api/me')).body.plan).toBe('pro');
    const r2 = applyEnvGrants(env.ctx, spec);
    expect(r2).toMatchObject({ applied: 0, unchanged: 1 });
    const grants = (env.ctx.db.prepare("SELECT COUNT(*) AS n FROM plan_grants WHERE granted_by = 'env'").get() as any).n;
    expect(grants).toBe(1);
    // Offre de priorité inférieure à l'offre effective (Lifetime alors que Pro est actif) : une seule attribution
    applyEnvGrants(env.ctx, 'fondateur@example.test:lifetime');
    applyEnvGrants(env.ctx, 'fondateur@example.test:lifetime');
    const life = (env.ctx.db.prepare("SELECT COUNT(*) AS n FROM plan_grants WHERE granted_by = 'env' AND plan = 'lifetime'").get() as any).n;
    expect(life).toBe(1);
  });
});
