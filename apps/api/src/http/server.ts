import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { ENGINE_NAME, ENGINE_VERSION, SPORTS, type ScenarioSpec } from '@sportiq/engine';
import type { AppContext } from '../context.ts';
import { AuthError, SESSION_DAYS, type User } from '../accounts/auth.ts';
import { QuotaError } from '../accounts/access.ts';
import { BillingError } from '../billing/stripe.ts';
import { publicPlans, type PaidPlanId } from '../billing/plans.ts';
import { LEGAL_VERSION } from '../legal/legal.ts';
import { passwordChangedEmail, passwordResetEmail } from '../email/templates.ts';
import { aiAvailable, AI_MODEL, chat } from '../ai/chat.ts';
import { parseFootballData } from '../ingest/footballData.ts';
import { parseSackmann } from '../ingest/sackmann.ts';
import { ingest } from '../ingest/service.ts';
import type { IngestPayload } from '../ingest/types.ts';

/**
 * Serveur HTTP SportIQ.
 * Sécurité : session par cookie HttpOnly/SameSite=Lax ; toute requête modifiante exige un corps
 * JSON et une origine autorisée (protection CSRF) ; droits et quotas vérifiés côté serveur par le
 * gateway utilisateur ; webhooks Stripe vérifiés par signature.
 */

export const SESSION_COOKIE = 'sportiq_session';

interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  params: Record<string, string>;
  query: URLSearchParams;
  user: User | null;
  json: () => Promise<Record<string, unknown>>;
  raw: () => Promise<Buffer>;
  setCookie: (v: string) => void;
}
type Handler = (c: Ctx) => Promise<unknown> | unknown;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = 'error',
  ) {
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
  '.map': 'application/json',
};

function readRaw(req: IncomingMessage, limit = 25 * 1024 * 1024): Promise<Buffer> {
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
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', ko);
  });
}

function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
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

/**
 * Adresse IP du client pour la limitation des tentatives de connexion.
 * Sans proxy de confiance, l'en-tête X-Forwarded-For est ignoré (il est falsifiable).
 * Derrière N proxys (hébergeur), on prend la N-ième adresse en partant de la droite :
 * celle qu'a vue le proxy le plus proche, que le client ne peut pas choisir.
 */
export function clientIp(req: IncomingMessage, trustProxy: number): string {
  const socket = req.socket?.remoteAddress ?? '';
  if (!trustProxy) return socket;
  const raw = req.headers['x-forwarded-for'];
  const chain = (Array.isArray(raw) ? raw.join(',') : String(raw ?? ''))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return chain[chain.length - trustProxy] ?? chain[0] ?? socket;
}

export function createApp(ctx: AppContext, opts: { staticDir?: string } = {}) {
  const routes: Array<{ method: string; pattern: RegExp; keys: string[]; handler: Handler; auth: boolean }> = [];
  const route = (method: string, path: string, handler: Handler, auth = true) => {
    const keys: string[] = [];
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`);
    routes.push({ method, pattern, keys, handler, auth });
  };
  const secure = ctx.billingConfig.appUrl.startsWith('https://');
  const sessionCookie = (token: string, maxAge: number) =>
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  const requireAdmin = (req: IncomingMessage) => {
    const token = ctx.adminToken;
    if (!token) throw new HttpError(403, 'Import désactivé : définissez SPORTIQ_ADMIN_TOKEN pour activer les routes d’administration.');
    const got = Buffer.from(String(req.headers['x-admin-token'] ?? ''));
    const want = Buffer.from(token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'Jeton d’administration invalide');
  };
  const gw = (c: Ctx) => ctx.gateway(c.user!);
  const me = (user: User) => {
    const info = ctx.access.planInfo(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt, prefs: user.prefs },
      plan: info.plan,
      planSource: info.source,
      entitlements: info.entitlements,
      subscription: info.subscription,
      lifetime: info.lifetime,
      grant: info.grant,
      usage: ctx.access.usage(user.id),
      billing: ctx.billing.status(),
      notificationsUnread: ctx.userData.notifications(user.id).unread,
    };
  };

  /* ------------------------------ public ------------------------------ */
  route('GET', '/api/health', () => ({ ok: true, engine: ENGINE_VERSION }), false);
  route(
    'GET',
    '/api/meta',
    () => {
      const sources = ctx.repo.sources();
      return {
        engine: { name: ENGINE_NAME, version: ENGINE_VERSION },
        sports: SPORTS,
        counts: ctx.repo.counts(),
        sources,
        syntheticDataPresent: sources.some((s) => s.kind === 'synthetic'),
        ai: { available: aiAvailable(), model: aiAvailable() ? AI_MODEL : null, mode: aiAvailable() ? 'claude' : 'deterministic' },
        odds: { provider: process.env.ODDS_API_KEY ? 'The Odds API' : null },
        billing: ctx.billing.status(),
        supportEmail: ctx.supportEmail ?? null,
        ledger: ctx.repo.verifyLedger(),
        now: ctx.now().toISOString(),
      };
    },
    false,
  );
  route('GET', '/api/plans', () => ({ ...publicPlans(), billing: ctx.billing.status() }), false);
  route('GET', '/api/legal', () => ({ ...ctx.legal, supportEmail: ctx.supportEmail ?? null, emailAvailable: ctx.mailer.configured }), false);
  route('GET', '/api/ledger/verify', () => ctx.repo.verifyLedger(), false);

  route(
    'POST',
    '/api/auth/signup',
    async (c) => {
      const b = await c.json();
      if (b.acceptTerms !== true)
        throw new HttpError(400, 'Pour créer un compte, confirmez avoir 18 ans ou plus et acceptez les conditions générales et la politique de confidentialité.', 'terms_required');
      const user = await ctx.auth.signup(String(b.email ?? ''), String(b.password ?? ''), String(b.name ?? ''));
      ctx.consents.record(user.id, 'terms', 'signup', clientIp(c.req, ctx.trustProxy));
      const s = ctx.auth.createSession(user.id, String(c.req.headers['user-agent'] ?? ''));
      c.setCookie(sessionCookie(s.token, SESSION_DAYS * 86400));
      return me(user);
    },
    false,
  );
  route(
    'POST',
    '/api/auth/login',
    async (c) => {
      const b = await c.json();
      const ip = clientIp(c.req, ctx.trustProxy);
      const user = await ctx.auth.login(String(b.email ?? ''), String(b.password ?? ''), ip);
      const s = ctx.auth.createSession(user.id, String(c.req.headers['user-agent'] ?? ''));
      c.setCookie(sessionCookie(s.token, SESSION_DAYS * 86400));
      return me(user);
    },
    false,
  );
  route(
    'POST',
    '/api/auth/logout',
    async (c) => {
      ctx.auth.logout(cookies(c.req)[SESSION_COOKIE]);
      c.setCookie(sessionCookie('', 0));
      return { ok: true };
    },
    false,
  );
  route(
    'POST',
    '/api/auth/forgot',
    async (c) => {
      const b = await c.json();
      if (!ctx.mailer.configured)
        throw new HttpError(
          503,
          `La réinitialisation par e-mail n’est pas encore disponible. ${ctx.supportEmail ? `Écrivez à ${ctx.supportEmail} pour retrouver l’accès à votre compte.` : 'Contactez le support pour retrouver l’accès à votre compte.'}`,
          'email_not_configured',
        );
      const email = String(b.email ?? '').trim().toLowerCase();
      if (!email || email.length > 200) throw new HttpError(400, 'Adresse e-mail requise.');
      if (!ctx.auth.allowResetRequest(email, clientIp(c.req, ctx.trustProxy))) throw new HttpError(429, 'Trop de demandes. Réessayez dans une heure.', 'rate_limited');
      const user = ctx.auth.userByEmail(email);
      if (user) {
        const { token } = ctx.auth.createPasswordReset(user.id);
        const link = `${ctx.billingConfig.appUrl}/#/reset-password?token=${encodeURIComponent(token)}`;
        // Envoi sans attendre : la réponse est identique et aussi rapide que l'adresse existe ou non.
        void ctx.mailer.send(passwordResetEmail(user, link)).catch((e) => console.error('E-mail de réinitialisation non envoyé :', e instanceof Error ? e.message : e));
      }
      return { ok: true, message: 'Si un compte existe pour cette adresse, un e-mail vient de lui être envoyé. Le lien est valable 1 heure.' };
    },
    false,
  );
  route(
    'POST',
    '/api/auth/reset',
    async (c) => {
      const b = await c.json();
      const user = await ctx.auth.resetPassword(String(b.token ?? ''), String(b.password ?? ''));
      const s = ctx.auth.createSession(user.id, String(c.req.headers['user-agent'] ?? ''));
      c.setCookie(sessionCookie(s.token, SESSION_DAYS * 86400));
      void ctx.mailer.send(passwordChangedEmail(user, ctx.billingConfig.appUrl)).catch(() => undefined);
      return me(user);
    },
    false,
  );
  route('POST', '/api/billing/webhook', async (c) => ctx.billing.handleWebhook(await c.raw(), c.req.headers['stripe-signature'] as string | undefined), false);

  /* ------------------------------ compte ------------------------------ */
  route('GET', '/api/me', (c) => me(c.user!));
  route('PATCH', '/api/me', async (c) => {
    const b = await c.json();
    return me(ctx.auth.updateProfile(c.user!.id, { name: b.name as string | undefined, prefs: b.prefs as Record<string, never> | undefined }));
  });
  route('POST', '/api/me/password', async (c) => {
    const b = await c.json();
    await ctx.auth.changePassword(c.user!.id, String(b.current ?? ''), String(b.next ?? ''));
    c.setCookie(sessionCookie('', 0));
    return { ok: true, message: 'Mot de passe modifié. Reconnectez-vous.' };
  });
  route('GET', '/api/usage/log', (c) => ctx.access.usageLog(c.user!.id));
  route('GET', '/api/me/export', (c) => ctx.privacy.export(c.user!));
  route('POST', '/api/me/delete', async (c) => {
    const b = await c.json();
    if (String(b.confirm ?? '').trim().toUpperCase() !== 'SUPPRIMER') throw new HttpError(400, 'Tapez SUPPRIMER pour confirmer la suppression.', 'confirmation_required');
    const r = await ctx.privacy.deleteAccount(c.user!, String(b.password ?? ''));
    c.setCookie(sessionCookie('', 0));
    return { ok: true, ...r };
  });

  /* ------------------------------ analyses ------------------------------ */
  route('GET', '/api/dashboard', (c) => gw(c).dashboard());
  route('GET', '/api/events', (c) => gw(c).events({ sport: c.query.get('sport') ?? undefined, day: c.query.get('day') ?? undefined, q: c.query.get('q') ?? undefined }));
  route('GET', '/api/events/:id', (c) => {
    const p = gw(c).eventPreview(c.params.id);
    if (!p) throw new HttpError(404, 'Événement introuvable');
    return p;
  });
  route('POST', '/api/events/:id/analysis', async (c) => {
    const b = await c.json();
    const r = gw(c).analysis(c.params.id, b.refresh === true);
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('POST', '/api/events/:id/scenarios', async (c) => {
    const b = await c.json();
    const specs = (Array.isArray(b.specs) ? b.specs : [b.spec ?? b]).slice(0, 50).map(parseSpec);
    const r = gw(c).scenarios(c.params.id, specs);
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('POST', '/api/events/:id/explain', async (c) => {
    const b = await c.json();
    const r = gw(c).explain(c.params.id, parseSpec(b.spec ?? b));
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('GET', '/api/events/:id/odds', (c) => {
    const r = gw(c).odds(c.params.id);
    if (!r) throw new HttpError(404, 'Événement introuvable');
    return r;
  });
  route('GET', '/api/events/:id/history', (c) => ({
    snapshots: ctx.repo.eventSnapshots(c.params.id),
    result: ctx.repo.latestResult(c.params.id),
  }));
  route('GET', '/api/probability-center', (c) => gw(c).probabilityCenter(c.query.get('sport') ?? undefined));
  route('GET', '/api/calibration', (c) =>
    ctx.svc.calibration({ sport: c.query.get('sport') ?? undefined, market: c.query.get('market') ?? undefined, kind: (c.query.get('kind') as 'prematch' | 'backtest') ?? 'prematch' }),
  );

  /* ------------------------------ favoris, historique, alertes, notifications ------------------------------ */
  route('GET', '/api/favorites', (c) => ctx.userData.favorites(c.user!.id));
  route('POST', '/api/favorites', async (c) => {
    const b = await c.json();
    return ctx.userData.addFavorite(c.user!.id, ctx.access.entitlements(c.user!.id), {
      kind: b.kind as 'event',
      ref: String(b.ref ?? ''),
      label: String(b.label ?? ''),
      sport: typeof b.sport === 'string' ? b.sport : undefined,
    });
  });
  route('DELETE', '/api/favorites/:id', (c) => ctx.userData.removeFavorite(c.user!.id, Number(c.params.id)));
  route('GET', '/api/history', (c) => ctx.userData.history(c.user!.id, ctx.access.entitlements(c.user!.id)));
  route('GET', '/api/alerts', (c) => ({ items: ctx.userData.alerts(c.user!.id), limit: ctx.access.entitlements(c.user!.id).alertsMax, kinds: ctx.access.entitlements(c.user!.id).alertKinds }));
  route('POST', '/api/alerts', async (c) => {
    const b = await c.json();
    return ctx.userData.addAlert(c.user!.id, ctx.access.entitlements(c.user!.id), {
      kind: b.kind as 'favorite_team_match',
      eventId: typeof b.eventId === 'string' ? b.eventId : undefined,
      teamId: typeof b.teamId === 'string' ? b.teamId : undefined,
      spec: b.spec ? parseSpec(b.spec) : undefined,
      label: String(b.label ?? ''),
      threshold: typeof b.threshold === 'number' ? b.threshold : undefined,
      direction: b.direction === 'above' || b.direction === 'below' ? b.direction : undefined,
    });
  });
  route('DELETE', '/api/alerts/:id', (c) => ctx.userData.removeAlert(c.user!.id, Number(c.params.id)));
  route('GET', '/api/notifications', (c) => ctx.userData.notifications(c.user!.id));
  route('POST', '/api/notifications/read', (c) => {
    ctx.userData.markNotificationsRead(c.user!.id);
    return { ok: true };
  });

  /* ------------------------------ SportIQ AI ------------------------------ */
  route('GET', '/api/conversations', (c) => ctx.userData.conversations(c.user!.id));
  route('GET', '/api/conversations/:id', (c) => {
    const conv = ctx.userData.conversation(c.user!.id, c.params.id);
    if (!conv) throw new HttpError(404, 'Conversation introuvable');
    return conv;
  });
  route('DELETE', '/api/conversations/:id', (c) => {
    ctx.userData.deleteConversation(c.user!.id, c.params.id);
    return { ok: true };
  });
  route('POST', '/api/chat', async (c) => {
    const b = await c.json();
    const message = String(b.message ?? '').trim().slice(0, 4000);
    if (!message) throw new HttpError(400, 'Message requis');
    const eventId = typeof b.eventId === 'string' && b.eventId ? b.eventId : undefined;
    const user = c.user!;
    const convId = ctx.userData.ensureConversation(user.id, typeof b.conversationId === 'string' ? b.conversationId : undefined, message, eventId);
    const history = (ctx.userData.conversation(user.id, convId)?.messages ?? []).slice(-10).map((m) => ({ role: m.role, content: m.content }));
    const res = await ctx.access.runAiMessage(user.id, convId, () => chat(ctx.gateway(user), [...history, { role: 'user', content: message }], eventId));
    ctx.userData.addMessage(convId, 'user', message, eventId ? { eventId } : undefined);
    ctx.userData.addMessage(convId, 'assistant', res.answer, { mode: res.mode, grounded: res.grounded, unverified: res.unverified, attachments: res.attachments, followUps: res.followUps, toolCalls: res.toolCalls.map((t) => t.name), notice: res.notice, model: res.model });
    ctx.repo.logChat(eventId ?? null, message, res.answer, res.mode, res.grounded);
    return { ...res, conversationId: convId, usage: ctx.access.usage(user.id).ai };
  });

  /* ------------------------------ facturation ------------------------------ */
  route('GET', '/api/billing', async (c) => ({ ...me(c.user!), invoices: await ctx.billing.invoices(c.user!) }));
  route('POST', '/api/billing/checkout', async (c) => {
    const b = await c.json();
    const plan = b.plan as PaidPlanId;
    if (b.withdrawalWaiver !== true)
      throw new HttpError(400, 'Cochez la case de demande d’accès immédiat (renonciation au droit de rétractation) pour continuer.', 'withdrawal_consent_required');
    const session = await ctx.billing.checkout(c.user!, plan, { withdrawal_waiver: LEGAL_VERSION });
    ctx.consents.record(c.user!.id, 'withdrawal_waiver', `checkout:${plan}:${session.id}`, clientIp(c.req, ctx.trustProxy));
    return session;
  });
  route('POST', '/api/billing/confirm', async (c) => {
    const b = await c.json();
    return ctx.billing.confirmCheckout(c.user!, String(b.sessionId ?? ''));
  });
  route('POST', '/api/billing/change-plan', async (c) => {
    const b = await c.json();
    if (b.plan !== 'starter' && b.plan !== 'pro') throw new HttpError(400, 'Offre invalide pour un changement d’abonnement.');
    await ctx.billing.changePlan(c.user!, b.plan);
    return me(c.user!);
  });
  route('POST', '/api/billing/cancel', async (c) => {
    await ctx.billing.cancel(c.user!);
    return me(c.user!);
  });
  route('POST', '/api/billing/resume', async (c) => {
    await ctx.billing.resume(c.user!);
    return me(c.user!);
  });
  route('POST', '/api/billing/portal', async (c) => ctx.billing.portal(c.user!));

  /* ------------------------------ administration ------------------------------ */
  route(
    'POST',
    '/api/admin/import/:format',
    async (c) => {
      requireAdmin(c.req);
      const raw = (await c.raw()).toString('utf8');
      let payload: IngestPayload;
      if (c.params.format === 'football-data') payload = parseFootballData(raw);
      else if (c.params.format === 'sackmann') payload = parseSackmann(raw, c.query.get('tour') === 'WTA' ? 'WTA' : 'ATP');
      else if (c.params.format === 'json') {
        try {
          payload = JSON.parse(raw) as IngestPayload;
        } catch {
          throw new HttpError(400, 'JSON invalide');
        }
        if (!payload.source?.id) throw new HttpError(400, 'source requise dans le lot JSON');
      } else throw new HttpError(400, `Format inconnu : ${c.params.format}`);
      return ingest(ctx.repo, payload);
    },
    false,
  );
  route(
    'POST',
    '/api/admin/backtest',
    async (c) => {
      requireAdmin(c.req);
      const b = await c.json();
      return ctx.svc.runBacktest({ sport: b.sport as 'football', competition: String(b.competition), limit: b.limit as number | undefined, warmup: b.warmup as number | undefined });
    },
    false,
  );
  route(
    'POST',
    '/api/admin/grant-plan',
    async (c) => {
      // Attribution manuelle tracée (démonstration, support, partenaires) — jeton d'administration requis
      requireAdmin(c.req);
      const b = await c.json();
      const user = ctx.auth.userByEmail(String(b.email ?? ''));
      if (!user) throw new HttpError(404, 'Aucun compte avec cette adresse.');
      const plan = String(b.plan ?? '');
      if (plan === 'none') return { revoked: ctx.access.revokeGrants(user.id), plan: ctx.access.planInfo(user.id).plan };
      if (!['starter', 'pro', 'lifetime'].includes(plan)) throw new HttpError(400, 'Offre attendue : starter, pro, lifetime (ou none pour retirer les attributions).');
      const days = b.days === undefined ? undefined : Number(b.days);
      if (days !== undefined && !(days > 0 && days <= 3650)) throw new HttpError(400, 'days doit être compris entre 1 et 3650.');
      ctx.access.grant(user.id, plan as 'pro', String(b.reason ?? 'attribution administrateur'), 'admin-api', days ? new Date(ctx.now().getTime() + days * 86_400_000).toISOString() : undefined);
      return { email: user.email, plan: ctx.access.planInfo(user.id).plan, expiresInDays: days ?? null };
    },
    false,
  );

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
      res.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      });
      res.end(data);
      return true;
    } catch {
      return false;
    }
  };

  const originAllowed = (req: IncomingMessage) => {
    const origin = req.headers.origin;
    if (!origin) return true; // clients non navigateurs (le cookie SameSite=Lax protège déjà les formulaires)
    try {
      const o = new URL(origin);
      if (req.headers.host && o.host === req.headers.host) return true;
      return ctx.allowedOrigins.includes(o.origin);
    } catch {
      return false;
    }
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const setCookies: string[] = [];
    const send = (status: number, data: unknown) => {
      const headers: Record<string, string | string[]> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (setCookies.length) headers['set-cookie'] = setCookies;
      res.writeHead(status, headers);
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
          const isWebhook = url.pathname === '/api/billing/webhook';
          const isAdmin = url.pathname.startsWith('/api/admin/');
          if (req.method !== 'GET' && !isWebhook && !isAdmin) {
            if (!originAllowed(req)) throw new HttpError(403, 'Origine non autorisée', 'csrf');
            const ct = String(req.headers['content-type'] ?? '');
            if (!ct.startsWith('application/json')) throw new HttpError(415, 'Corps JSON requis', 'csrf');
          }
          const user = ctx.auth.sessionUser(cookies(req)[SESSION_COOKIE]);
          if (r.auth && !user) throw new HttpError(401, 'Connexion requise', 'auth_required');
          let rawCache: Buffer | null = null;
          const raw = async () => (rawCache ??= await readRaw(req));
          const out = await r.handler({
            req,
            res,
            params,
            query: url.searchParams,
            user,
            raw,
            json: async () => {
              const buf = await raw();
              if (!buf.length) return {};
              try {
                const v = JSON.parse(buf.toString('utf8'));
                return v && typeof v === 'object' ? v : {};
              } catch {
                throw new HttpError(400, 'JSON invalide');
              }
            },
            setCookie: (v) => setCookies.push(v),
          });
          return send(200, out);
        }
        return send(404, { error: 'Route inconnue', code: 'not_found' });
      }
      if (req.method === 'GET' && (await serveStatic(res, url.pathname))) return;
      send(404, { error: 'Introuvable', code: 'not_found' });
    } catch (e) {
      if (e instanceof QuotaError) return send(e.status, { error: e.message, code: e.code, details: e.details });
      if (e instanceof AuthError) return send(e.status, { error: e.message, code: 'auth' });
      if (e instanceof BillingError) return send(e.status, { error: e.message, code: e.code });
      if (e instanceof HttpError) return send(e.status, { error: e.message, code: e.code });
      const stripeErr = e as { type?: string; message?: string; statusCode?: number };
      if (stripeErr?.type?.startsWith?.('Stripe')) return send(502, { error: `Erreur Stripe : ${stripeErr.message}`, code: 'stripe_error' });
      console.error(e);
      send(500, { error: 'Erreur interne du serveur. Aucun crédit n’a été consommé.', code: 'internal' });
    }
  });
}
