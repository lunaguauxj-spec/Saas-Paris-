import type { Db } from '../db.ts';
import { PLANS, type Entitlements, type PlanId } from '../billing/plans.ts';

/**
 * Droits d'accès et quotas — vérifiés côté serveur à chaque requête.
 *
 * Plan effectif (par ordre de priorité) : abonnement/attribution Pro actif > Lifetime payé (ou
 * attribué) > abonnement/attribution Starter > aucun. Les abonnements sont synchronisés depuis
 * Stripe par webhooks signés ; aucune route ne permet au client de changer son plan.
 *
 * Quotas : journal `usage_events` en ajout seul. Seules les lignes `consumed` comptent.
 * Le jour de quota est le jour calendaire Europe/Paris (remise à zéro à minuit, heure de Paris).
 */

export const QUOTA_TZ = 'Europe/Paris';
const ACTIVE_SUB = new Set(['active', 'trialing', 'past_due']);
const GRACE_MS = 3 * 86_400_000;

type Row = Record<string, unknown>;

function parts(d: Date, tz = QUOTA_TZ) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return { y: Number(o.year), m: Number(o.month), d: Number(o.day), h: Number(o.hour), min: Number(o.minute), s: Number(o.second) };
}

export function quotaDayKey(d: Date): string {
  const p = parts(d);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

export function quotaMonthKey(d: Date): string {
  return quotaDayKey(d).slice(0, 7);
}

/** Prochain minuit à Paris (instant UTC), gère les changements d'heure. */
export function nextQuotaReset(d: Date): Date {
  const p = parts(d);
  let guess = Date.UTC(p.y, p.m - 1, p.d + 1, 0, 0, 0) - 3_600_000;
  for (let i = 0; i < 3; i++) {
    const q = parts(new Date(guess));
    const localAsUtc = Date.UTC(q.y, q.m - 1, q.d, q.h, q.min, q.s);
    const target = Date.UTC(p.y, p.m - 1, p.d + 1, 0, 0, 0);
    guess += target - localAsUtc;
  }
  return new Date(guess);
}

export class QuotaError extends Error {
  constructor(
    readonly code: 'plan_required' | 'quota_exceeded' | 'feature_locked' | 'limit_reached',
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get status(): number {
    return this.code === 'plan_required' || this.code === 'feature_locked' ? 403 : 429;
  }
}

export interface PlanInfo {
  plan: PlanId;
  source: 'subscription' | 'lifetime' | 'grant' | 'none';
  entitlements: Entitlements;
  subscription: null | { id: string; plan: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean };
  lifetime: null | { id: string; purchasedAt: string; amount: number; currency: string };
  grant: null | { plan: string; reason: string; expiresAt: string | null };
}

export interface UsageInfo {
  timezone: string;
  dayKey: string;
  resetAt: string;
  analyses: { used: number; limit: number | null; fairUse: number; remaining: number | null; unlockedToday: string[] };
  ai: { usedToday: number; limitPerDay: number; usedMonth: number; limitPerMonth: number; remainingToday: number };
}

export class AccessService {
  private readonly aiLocks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  planInfo(userId: string): PlanInfo {
    const now = this.now().getTime();
    const subs = this.db.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as Row[];
    const activeSubs = subs.filter((s) => ACTIVE_SUB.has(String(s.status)) && (!s.current_period_end || Date.parse(String(s.current_period_end)) + GRACE_MS > now));
    const life = this.db.prepare("SELECT * FROM lifetime_purchases WHERE user_id = ? AND status = 'paid' ORDER BY created_at LIMIT 1").get(userId) as Row | undefined;
    const grants = (this.db.prepare('SELECT * FROM plan_grants WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC').all(userId) as Row[]).filter(
      (g) => !g.expires_at || Date.parse(String(g.expires_at)) > now,
    );
    const sub = (plan: string) => activeSubs.find((s) => s.plan === plan);
    const grant = (plan: string) => grants.find((g) => g.plan === plan);
    const toSub = (s: Row | undefined) =>
      s ? { id: String(s.id), plan: String(s.plan), status: String(s.status), currentPeriodEnd: (s.current_period_end as string) ?? null, cancelAtPeriodEnd: !!s.cancel_at_period_end } : null;
    const toGrant = (g: Row | undefined) => (g ? { plan: String(g.plan), reason: String(g.reason), expiresAt: (g.expires_at as string) ?? null } : null);
    const lifetime = life ? { id: String(life.id), purchasedAt: String(life.created_at), amount: Number(life.amount), currency: String(life.currency) } : null;
    const anySub = toSub(activeSubs[0] ?? subs[0]);
    const mk = (plan: PlanId, source: PlanInfo['source'], g?: Row): PlanInfo => ({
      plan,
      source,
      entitlements: PLANS[plan].entitlements,
      subscription: anySub,
      lifetime,
      grant: toGrant(g),
    });
    if (sub('pro')) return mk('pro', 'subscription');
    if (grant('pro')) return mk('pro', 'grant', grant('pro'));
    if (lifetime) return mk('lifetime', 'lifetime');
    if (grant('lifetime')) return mk('lifetime', 'grant', grant('lifetime'));
    if (sub('starter')) return mk('starter', 'subscription');
    if (grant('starter')) return mk('starter', 'grant', grant('starter'));
    return mk('none', 'none');
  }

  entitlements(userId: string): Entitlements {
    return this.planInfo(userId).entitlements;
  }

  private count(userId: string, kind: string, field: 'day_key' | 'month_key', key: string): number {
    return Number(
      (this.db.prepare(`SELECT COUNT(*) AS n FROM usage_events WHERE user_id = ? AND kind = ? AND ${field} = ? AND outcome = 'consumed'`).get(userId, kind, key) as Row).n,
    );
  }

  private log(userId: string, kind: 'analysis' | 'ai_message', ref: string, outcome: string, plan: PlanId, detail?: string): void {
    const d = this.now();
    this.db
      .prepare('INSERT INTO usage_events (user_id, kind, ref, day_key, month_key, outcome, plan, created_at, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(userId, kind, ref, quotaDayKey(d), quotaMonthKey(d), outcome, plan, d.toISOString(), detail ?? null);
  }

  usage(userId: string): UsageInfo {
    const info = this.planInfo(userId);
    const e = info.entitlements;
    const d = this.now();
    const day = quotaDayKey(d);
    const used = this.count(userId, 'analysis', 'day_key', day);
    const limit = e.analysesPerDay;
    const cap = limit ?? e.analysesFairUsePerDay;
    const unlocked = (this.db.prepare("SELECT ref FROM usage_events WHERE user_id = ? AND kind = 'analysis' AND day_key = ? AND outcome = 'consumed'").all(userId, day) as Row[]).map((r) => String(r.ref));
    const aiDay = this.count(userId, 'ai_message', 'day_key', day);
    const aiMonth = this.count(userId, 'ai_message', 'month_key', quotaMonthKey(d));
    return {
      timezone: QUOTA_TZ,
      dayKey: day,
      resetAt: nextQuotaReset(d).toISOString(),
      analyses: { used, limit, fairUse: e.analysesFairUsePerDay, remaining: limit === null ? Math.max(0, cap - used) : Math.max(0, limit - used), unlockedToday: unlocked },
      ai: { usedToday: aiDay, limitPerDay: e.aiMessagesPerDay, usedMonth: aiMonth, limitPerMonth: e.aiMessagesPerMonth, remainingToday: Math.max(0, Math.min(e.aiMessagesPerDay - aiDay, e.aiMessagesPerMonth - aiMonth)) },
    };
  }

  isUnlockedToday(userId: string, eventId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM usage_events WHERE user_id = ? AND kind = 'analysis' AND ref = ? AND day_key = ? AND outcome = 'consumed'").get(userId, eventId, quotaDayKey(this.now()));
  }

  /**
   * Exécute une analyse complète sous quota.
   *  - Une analyse déjà débloquée aujourd'hui est servie sans nouveau crédit (actualisation, autre appareil).
   *  - Le crédit n'est consommé qu'après un calcul réussi ; une erreur serveur ou une analyse sans
   *    probabilité (données insuffisantes) ne coûte rien.
   *  - Vérification + insertion dans une transaction IMMEDIATE et index unique : pas de double
   *    consommation sur double clic, requêtes simultanées ou plusieurs processus.
   */
  runAnalysis<T>(userId: string, eventId: string, compute: () => T, delivered: (r: T) => boolean): { result: T; charged: boolean } {
    const info = this.planInfo(userId);
    const e = info.entitlements;
    if (e.analysesFairUsePerDay <= 0) {
      this.log(userId, 'analysis', eventId, 'denied_plan', info.plan);
      throw new QuotaError('plan_required', 'Un abonnement est nécessaire pour accéder aux analyses complètes.', { plan: info.plan });
    }
    const cap = e.analysesPerDay ?? e.analysesFairUsePerDay;
    const day = quotaDayKey(this.now());
    if (this.isUnlockedToday(userId, eventId)) {
      const result = compute();
      return { result, charged: false };
    }
    if (this.count(userId, 'analysis', 'day_key', day) >= cap) {
      this.log(userId, 'analysis', eventId, 'denied_quota', info.plan);
      throw this.quotaError(info.plan, cap);
    }
    let result: T;
    try {
      result = compute();
    } catch (err) {
      this.log(userId, 'analysis', eventId, 'not_charged_failure', info.plan, (err as Error).message.slice(0, 200));
      throw err;
    }
    if (!delivered(result)) {
      this.log(userId, 'analysis', eventId, 'not_charged_no_result', info.plan);
      return { result, charged: false };
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (this.isUnlockedToday(userId, eventId)) {
        this.db.exec('COMMIT');
        return { result, charged: false };
      }
      if (this.count(userId, 'analysis', 'day_key', day) >= cap) {
        this.db.exec('ROLLBACK');
        this.log(userId, 'analysis', eventId, 'denied_quota', info.plan, 'course concurrente');
        throw this.quotaError(info.plan, cap);
      }
      this.log(userId, 'analysis', eventId, 'consumed', info.plan);
      this.db.exec('COMMIT');
      return { result, charged: true };
    } catch (err) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private quotaError(plan: PlanId, cap: number): QuotaError {
    const reset = nextQuotaReset(this.now()).toISOString();
    return plan === 'starter'
      ? new QuotaError('quota_exceeded', `Vous avez utilisé vos ${cap} analyses gratuites de votre abonnement Starter pour aujourd’hui.`, { plan, limit: cap, resetAt: reset })
      : new QuotaError('quota_exceeded', `Limite d’usage raisonnable atteinte (${cap} analyses aujourd’hui).`, { plan, limit: cap, resetAt: reset });
  }

  /** Exécute un message SportIQ AI sous quota (sérialisé par utilisateur ; non facturé en cas d'échec). */
  async runAiMessage<T>(userId: string, ref: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.aiLocks.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const chained = prev.then(() => mine);
    this.aiLocks.set(userId, chained);
    await prev.catch(() => undefined);
    try {
      const info = this.planInfo(userId);
      const e = info.entitlements;
      if (e.aiMessagesPerDay <= 0) {
        this.log(userId, 'ai_message', ref, 'denied_plan', info.plan);
        throw new QuotaError('plan_required', 'SportIQ AI est inclus dans les offres Starter, Pro et Lifetime.', { plan: info.plan });
      }
      const d = this.now();
      const usedDay = this.count(userId, 'ai_message', 'day_key', quotaDayKey(d));
      const usedMonth = this.count(userId, 'ai_message', 'month_key', quotaMonthKey(d));
      if (usedDay >= e.aiMessagesPerDay || usedMonth >= e.aiMessagesPerMonth) {
        this.log(userId, 'ai_message', ref, 'denied_quota', info.plan);
        const monthly = usedMonth >= e.aiMessagesPerMonth;
        throw new QuotaError(
          'quota_exceeded',
          monthly ? `Limite mensuelle de SportIQ AI atteinte (${e.aiMessagesPerMonth} messages).` : `Limite quotidienne de SportIQ AI atteinte (${e.aiMessagesPerDay} messages).`,
          { plan: info.plan, resetAt: nextQuotaReset(d).toISOString(), monthly },
        );
      }
      let out: T;
      try {
        out = await fn();
      } catch (err) {
        this.log(userId, 'ai_message', ref, 'not_charged_failure', info.plan, (err as Error).message.slice(0, 200));
        throw err;
      }
      this.log(userId, 'ai_message', ref, 'consumed', info.plan);
      return out;
    } finally {
      release();
      if (this.aiLocks.get(userId) === chained) this.aiLocks.delete(userId);
    }
  }

  usageLog(userId: string, limit = 50) {
    return this.db.prepare('SELECT kind, ref, day_key, outcome, plan, created_at, detail FROM usage_events WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit);
  }

  /** Attribution manuelle par l'opérateur (CLI serveur uniquement). */
  grant(userId: string, plan: 'starter' | 'pro' | 'lifetime', reason: string, by: string, expiresAt?: string): void {
    this.db.prepare('INSERT INTO plan_grants (user_id, plan, reason, granted_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(userId, plan, reason, by, this.now().toISOString(), expiresAt ?? null);
  }

  revokeGrants(userId: string): number {
    return Number(this.db.prepare('UPDATE plan_grants SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(this.now().toISOString(), userId).changes);
  }
}
