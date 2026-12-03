/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type Stripe from 'stripe';
import { generateFootballLeague, type EventFixture } from '@sportiq/engine';
import { openDb } from '../src/db.ts';
import { createContext, type AppContext } from '../src/context.ts';
import { createApp } from '../src/http/server.ts';
import { ingest } from '../src/ingest/service.ts';
import type { BillingConfig } from '../src/billing/stripe.ts';
import { NullMailer, type Mailer } from '../src/email/mailer.ts';

/**
 * Outils de test : contexte en mémoire, horloge contrôlable, serveur HTTP réel, client avec cookies.
 * Les données de matchs sont une ligue simulée ré-étiquetée sous une source de test non synthétique
 * (uniquement pour exercer le registre et les quotas dans les tests).
 */
export const TEST_SOURCE = { id: 'integration-test', name: 'Source de test', reliability: 0.8, kind: 'manual' as const };

export interface TestEnv {
  ctx: AppContext;
  server: Server;
  base: string;
  clock: { t: number };
  fixtures: EventFixture[];
  close: () => Promise<void>;
}

export async function startEnv(opts: { stripe?: Stripe; billing?: BillingConfig; startOffsetHours?: number; seed?: number; mailer?: Mailer } = {}): Promise<TestEnv> {
  const league = generateFootballLeague({ seed: opts.seed ?? 12, nTeams: 12, seasons: 2 });
  const fixtures: EventFixture[] = league.fixtures.map((f) => ({ ...f, sourceId: TEST_SOURCE.id }));
  const clock = { t: Date.parse(fixtures[0].startTime) - (opts.startOffsetHours ?? 30) * 3_600_000 };
  const ctx = createContext(openDb(':memory:'), {
    now: () => new Date(clock.t),
    stripe: opts.stripe,
    billing: opts.billing ?? { prices: {}, appUrl: 'http://127.0.0.1' },
    adminToken: 'secret',
    mailer: opts.mailer ?? new NullMailer(),
    supportEmail: 'support@sportiq.test',
  });
  ingest(ctx.repo, {
    source: TEST_SOURCE,
    participants: league.teams.map((t) => ({ id: t.id, name: t.name, sport: 'football' as const })),
    players: league.players,
    teamMatches: league.matches.map((m) => ({ ...m, sourceId: TEST_SOURCE.id })),
    playerGames: league.playerGames.map((g) => ({ ...g, sourceId: TEST_SOURCE.id })),
    events: fixtures,
  });
  const server = createApp(ctx);
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { ctx, server, base, clock, fixtures, close: () => new Promise<void>((ok) => server.close(() => ok())) };
}

export class Client {
  cookie = '';
  constructor(readonly base: string) {}

  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: { ...(body !== undefined || method !== 'GET' ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : method !== 'GET' ? '{}' : undefined,
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [kv] = c.split(';');
      if (kv.startsWith('sportiq_session=')) this.cookie = kv.endsWith('=') ? '' : kv;
    }
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  get(path: string) {
    return this.req('GET', path);
  }
  post(path: string, body: unknown = {}) {
    return this.req('POST', path, body);
  }

  async signup(email: string, password = 'motdepasse-solide-42', name = 'Testeur') {
    const r = await this.post('/api/auth/signup', { email, password, name, acceptTerms: true });
    if (r.status !== 200) throw new Error(`signup ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}
