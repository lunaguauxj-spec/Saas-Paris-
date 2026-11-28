import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { ENGINE_NAME, ENGINE_VERSION, SPORTS, type ScenarioSpec } from '@sportiq/engine';
import type { SportIQService } from '../service.ts';
import { aiAvailable, AI_MODEL, chat, type ChatMessage } from '../ai/chat.ts';
import { parseFootballData } from '../ingest/footballData.ts';
import { parseSackmann } from '../ingest/sackmann.ts';
import { ingest } from '../ingest/service.ts';
import type { IngestPayload } from '../ingest/types.ts';

type Handler = (ctx: { req: IncomingMessage; params: Record<string, string>; query: URLSearchParams; body: () => Promise<string> }) => Promise<unknown> | unknown;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function readBody(req: IncomingMessage, limit = 25 * 1024 * 1024): Promise<string> {
  return new Promise((ok, ko) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        ko(new HttpError(413, 'Corps de requête trop volumineux'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', ko);
  });
}

function parseSpec(raw: unknown): ScenarioSpec {
  const s = raw as Record<string, unknown>;
  if (!s || typeof s.market !== 'string' || typeof s.selection !== 'string') throw new HttpError(400, 'Scénario invalide : market et selection requis');
  return {
    market: s.market,
    selection: s.selection,
    line: s.line === undefined || s.line === null || s.line === '' ? undefined : Number(s.line),
    side: s.side === 'home' || s.side === 'away' ? s.side : undefined,
    playerId: typeof s.playerId === 'string' && s.playerId ? s.playerId : undefined,
    period: typeof s.period === 'string' && s.period && s.period !== 'FT' ? s.period : undefined,
  };
}

export function createApp(svc: SportIQService, opts: { staticDir?: string; adminToken?: string } = {}) {
  const routes: Array<{ method: string; pattern: RegExp; keys: string[]; handler: Handler }> = [];
  const route = (method: string, path: string, handler: Handler) => {
    const keys: string[] = [];
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`);
    routes.push({ method, pattern, keys, handler });
  };
  const requireAdmin = (req: IncomingMessage) => {
    const token = opts.adminToken;
    if (!token) throw new HttpError(403, 'Import désactivé : définissez SPORTIQ_ADMIN_TOKEN pour activer les routes d’administration.');
    const got = Buffer.from(String(req.headers['x-admin-token'] ?? ''));
    const want = Buffer.from(token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'Jeton d’administration invalide');
  };
  const json = async (body: () => Promise<string>) => {
    try {
      return JSON.parse(await body());
    } catch {
      throw new HttpError(400, 'JSON invalide');
    }
  };

  route('GET', '/api/health', () => ({ ok: true, engine: ENGINE_VERSION }));
  route('GET', '/api/meta', () => {
    const sources = svc.repo.sources();
    return {
      engine: { name: ENGINE_NAME, version: ENGINE_VERSION },
      sports: SPORTS,
      counts: svc.repo.counts(),
      sources,
      syntheticDataPresent: sources.some((s) => s.kind === 'synthetic'),
      ai: { available: aiAvailable(), model: aiAvailable() ? AI_MODEL : null, mode: aiAvailable() ? 'claude' : 'deterministic' },
      odds: { connected: sources.some((s) => s.id === 'the-odds-api') || svc.repo.counts().odds > 0, provider: process.env.ODDS_API_KEY ? 'The Odds API' : null },
      ledger: svc.repo.verifyLedger(),
      now: svc.now(),
    };
  });
  route('GET', '/api/events', ({ query }) =>
    svc.repo.events({ sport: query.get('sport') ?? undefined, status: query.get('status') ?? undefined, from: query.get('from') ?? undefined, to: query.get('to') ?? undefined, q: query.get('q') ?? undefined, limit: Number(query.get('limit') ?? 200) }),
  );
  route('GET', '/api/events/:id', ({ params }) => {
    const e = svc.repo.event(params.id);
    if (!e) throw new HttpError(404, 'Événement introuvable');
    return e;
  });
  route('GET', '/api/events/:id/analysis', ({ params, query }) => {
    const a = svc.analyze(params.id, { refresh: query.get('refresh') === '1' });
    if (!a) throw new HttpError(404, 'Événement introuvable');
    return { ...a.analysis, ledger: a.recorded, fromCache: a.fromCache };
  });
  route('POST', '/api/events/:id/scenarios', async ({ params, body }) => {
    const b = await json(body);
    const specs = (Array.isArray(b.specs) ? b.specs : [b.spec ?? b]).slice(0, 50).map(parseSpec);
    const r = svc.scenarios(params.id, specs);
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('POST', '/api/events/:id/explain', async ({ params, body }) => {
    const b = await json(body);
    const r = svc.explain(params.id, parseSpec(b.spec ?? b));
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('GET', '/api/events/:id/odds', ({ params }) => {
    const r = svc.odds(params.id);
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('GET', '/api/events/:id/history', ({ params }) => ({
    snapshots: svc.repo.eventSnapshots(params.id),
    latest: svc.repo.latestPredictions({ eventId: params.id }).slice(0, 300),
    result: svc.repo.latestResult(params.id),
  }));
  route('GET', '/api/calibration', ({ query }) =>
    svc.calibration({
      sport: query.get('sport') ?? undefined,
      market: query.get('market') ?? undefined,
      kind: (query.get('kind') as 'prematch' | 'backtest') ?? 'prematch',
      runId: query.get('run') ?? undefined,
    }),
  );
  route('GET', '/api/ledger/verify', () => svc.repo.verifyLedger());
  route('POST', '/api/chat', async ({ body }) => {
    const b = await json(body);
    const messages: ChatMessage[] = (Array.isArray(b.messages) ? b.messages : [])
      .filter((m: ChatMessage) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m: ChatMessage) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    if (!messages.length) throw new HttpError(400, 'messages requis');
    const res = await chat(svc, messages, typeof b.eventId === 'string' ? b.eventId : undefined);
    svc.repo.logChat(b.eventId ?? null, messages[messages.length - 1].content, res.answer, res.mode, res.grounded);
    return res;
  });
  route('POST', '/api/admin/import/:format', async ({ req, params, body, query }) => {
    requireAdmin(req);
    const raw = await body();
    let payload: IngestPayload;
    if (params.format === 'football-data') payload = parseFootballData(raw);
    else if (params.format === 'sackmann') payload = parseSackmann(raw, query.get('tour') === 'WTA' ? 'WTA' : 'ATP');
    else if (params.format === 'json') {
      try {
        payload = JSON.parse(raw) as IngestPayload;
      } catch {
        throw new HttpError(400, 'JSON invalide');
      }
      if (!payload.source?.id) throw new HttpError(400, 'source requise dans le lot JSON');
    } else throw new HttpError(400, `Format inconnu : ${params.format}`);
    return ingest(svc.repo, payload);
  });
  route('POST', '/api/admin/backtest', async ({ req, body }) => {
    requireAdmin(req);
    const b = await json(body);
    return svc.runBacktest({ sport: b.sport, competition: b.competition, limit: b.limit, warmup: b.warmup });
  });

  const staticRoot = opts.staticDir ? resolve(opts.staticDir) : null;
  const serveStatic = async (res: ServerResponse, pathname: string) => {
    if (!staticRoot) return false;
    const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(staticRoot, rel);
    if (!file.startsWith(staticRoot)) return false;
    try {
      const st = await stat(file);
      if (st.isDirectory()) file = join(file, 'index.html');
    } catch {
      file = join(staticRoot, 'index.html');
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable' });
      res.end(data);
      return true;
    } catch {
      return false;
    }
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(JSON.stringify(data));
    };
    try {
      if (url.pathname.startsWith('/api/')) {
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = r.pattern.exec(url.pathname);
          if (!m) continue;
          const params: Record<string, string> = {};
          r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
          const out = await r.handler({ req, params, query: url.searchParams, body: () => readBody(req) });
          return send(200, out);
        }
        return send(404, { error: 'Route inconnue' });
      }
      if (req.method === 'GET' && (await serveStatic(res, url.pathname))) return;
      send(404, { error: 'Introuvable' });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      send(status, { error: (e as Error).message });
    }
  });
}
