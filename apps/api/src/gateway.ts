import type { EventFixture, ProbabilityEstimate, ScenarioSpec } from '@sportiq/engine';
import type { SportIQService } from './service.ts';
import { AccessService, QuotaError, nextQuotaReset, quotaDayKey } from './accounts/access.ts';
import type { UserDataService } from './accounts/userdata.ts';
import type { User } from './accounts/auth.ts';
import { intelligenceScore, isCoreEstimate, shapeAnalysis } from './accounts/shape.ts';

/**
 * Point d'application unique des droits pour un utilisateur : toutes les routes HTTP et tous les
 * outils de SportIQ AI passent par ici. Les contrôles d'offre et de quota sont donc identiques,
 * que la demande vienne de l'interface ou de l'IA.
 */

const HOUR = 3_600_000;

/** Bornes [début, fin[ d'un jour calendaire Europe/Paris (décalage en jours depuis aujourd'hui). */
export function parisDayBounds(now: Date, offsetDays = 0): { start: Date; end: Date; key: string } {
  const todayEnd = nextQuotaReset(now);
  const anchor = new Date(todayEnd.getTime() - 12 * HOUR + offsetDays * 24 * HOUR);
  const end = nextQuotaReset(anchor);
  const start = nextQuotaReset(new Date(anchor.getTime() - 24 * HOUR));
  return { start, end, key: quotaDayKey(anchor) };
}

export interface EventSummary {
  event: EventFixture;
  intelligenceScore: ReturnType<typeof intelligenceScore>;
  main: Array<Pick<ProbabilityEstimate, 'id' | 'label' | 'probability' | 'interval' | 'dataQuality' | 'category' | 'spec'>>;
  status: 'ok' | 'insufficient_data';
}

export class UserGateway {
  constructor(
    readonly svc: SportIQService,
    readonly access: AccessService,
    readonly data: UserDataService,
    readonly user: User,
  ) {}

  get info() {
    return this.access.planInfo(this.user.id);
  }

  get ent() {
    return this.info.entitlements;
  }

  usage() {
    return this.access.usage(this.user.id);
  }

  eventPreview(eventId: string) {
    const event = this.svc.repo.event(eventId);
    if (!event) return null;
    const ent = this.ent;
    return {
      event,
      unlockedToday: this.access.isUnlockedToday(this.user.id, eventId),
      requiresCredit: ent.analysesPerDay !== null,
      canAnalyze: ent.analysesFairUsePerDay > 0,
      usage: this.usage(),
      favorite: this.data.favorites(this.user.id).some((f) => f.kind === 'event' && f.ref === eventId),
    };
  }

  /** Analyse complète, sous quota : crédit consommé uniquement si l'analyse est produite. */
  analysis(eventId: string, refresh = false) {
    const { result, charged } = this.access.runAnalysis(
      this.user.id,
      eventId,
      () => this.svc.analyze(eventId, { refresh }),
      (r) => !!r && r.analysis.status === 'ok',
    );
    if (!result) return null;
    const info = this.info;
    const shaped = shapeAnalysis(result.analysis, result.prep.bundle, info.entitlements, info.plan);
    if (result.analysis.status === 'ok')
      this.data.recordView(this.user.id, eventId, {
        sport: result.analysis.sport,
        competition: result.analysis.event.competition,
        startTime: result.analysis.event.startTime,
        home: result.analysis.event.home.name,
        away: result.analysis.event.away.name,
        intelligenceScore: shaped.intelligenceScore?.score ?? null,
        main: shaped.estimates.filter((e) => e.category === 'result' && !e.spec.period && e.status === 'available').slice(0, 3).map((e) => ({ label: e.label, probability: e.probability })),
      });
    return { analysis: shaped, charged, usage: this.usage(), ledger: result.recorded };
  }

  /** Exige que l'événement soit débloqué aujourd'hui (offres à quota) ; sans quota, l'analyse est lancée. */
  private ensureUnlocked(eventId: string) {
    if (this.access.isUnlockedToday(this.user.id, eventId)) return;
    if (this.ent.analysesPerDay === null && this.ent.analysesFairUsePerDay > 0) {
      const r = this.analysis(eventId);
      if (!r) throw new QuotaError('feature_locked', 'Événement introuvable.');
      if (r.analysis.status !== 'ok') throw new QuotaError('feature_locked', r.analysis.message ?? 'Analyse indisponible.');
      return;
    }
    throw new QuotaError('feature_locked', 'Lancez d’abord l’analyse complète de ce match (1 crédit).', { needsUnlock: true });
  }

  explain(eventId: string, spec: ScenarioSpec) {
    this.ensureUnlocked(eventId);
    const ex = this.svc.explain(eventId, spec);
    if (!ex) return null;
    if (this.ent.probabilities !== 'all' && !isCoreEstimate(ex.estimate))
      throw new QuotaError('feature_locked', 'Cette probabilité détaillée est incluse dans SportIQ Pro et Lifetime.', { required: 'pro' });
    return ex;
  }

  scenarios(eventId: string, specs: ScenarioSpec[]) {
    if (!this.ent.customScenarios) throw new QuotaError('feature_locked', 'Les scénarios personnalisés sont inclus dans SportIQ Pro et Lifetime.', { required: 'pro' });
    this.ensureUnlocked(eventId);
    return this.svc.scenarios(eventId, specs);
  }

  odds(eventId: string) {
    if (!this.ent.oddsComparison) throw new QuotaError('feature_locked', 'La comparaison avec les cotes est incluse dans SportIQ Pro et Lifetime.', { required: 'pro' });
    this.ensureUnlocked(eventId);
    return this.svc.odds(eventId);
  }

  /** Résumé (probabilités principales + Match Intelligence Score) — sans consommer d'analyse complète. */
  private summary(eventId: string): EventSummary | null {
    const a = this.svc.analyze(eventId);
    if (!a) return null;
    const an = a.analysis;
    const core = an.estimates.filter((e) => e.status === 'available' && isCoreEstimate(e));
    const result = core.filter((e) => e.category === 'result');
    const totals = core
      .filter((e) => e.category === 'totals' && e.spec.selection === 'over')
      .sort((x, y) => Math.abs((x.probability ?? 0) - 0.5) - Math.abs((y.probability ?? 0) - 0.5))
      .slice(0, 1);
    const pick = (e: ProbabilityEstimate) => ({ id: e.id, label: e.label, probability: e.probability, interval: e.interval, dataQuality: e.dataQuality, category: e.category, spec: e.spec });
    return { event: an.event, intelligenceScore: intelligenceScore(an), main: [...result, ...totals].map(pick), status: an.status };
  }

  /**
   * Probability Center.
   *  - Complet (Pro/Lifetime) : tous les matchs à venir (48 h) avec probabilités principales.
   *  - Essentiel (Starter) : uniquement les matchs dont l'analyse a été débloquée aujourd'hui.
   */
  probabilityCenter(sport?: string) {
    const ent = this.ent;
    if (ent.probabilityCenter === 'none') throw new QuotaError('plan_required', 'Le Probability Center est inclus dans les offres SportIQ.');
    const now = this.svc.now();
    const events =
      ent.probabilityCenter === 'full'
        ? this.svc.repo.events({ sport, from: new Date(Date.parse(now) - 3 * HOUR).toISOString(), to: new Date(Date.parse(now) + 48 * HOUR).toISOString(), limit: 40 }).filter((e) => e.status !== 'finished')
        : this.access
            .usage(this.user.id)
            .analyses.unlockedToday.map((id) => this.svc.repo.event(id))
            .filter((e): e is EventFixture => !!e && (!sport || e.sport === sport));
    const items = events.map((e) => this.summary(e.id)).filter((s): s is EventSummary => !!s);
    return { mode: ent.probabilityCenter, items, generatedAt: now };
  }

  dashboard() {
    const now = new Date(this.svc.now());
    const today = parisDayBounds(now, 0);
    const tomorrow = parisDayBounds(now, 1);
    const list = (from: Date, to: Date) => this.svc.repo.events({ from: from.toISOString(), to: to.toISOString(), limit: 300 });
    const todayEvents = list(today.start, today.end);
    const tomorrowEvents = list(tomorrow.start, tomorrow.end);
    const live = this.svc.repo.events({ status: 'live', limit: 50 });
    const upcoming = this.svc.repo.events({ from: now.toISOString(), status: 'scheduled', limit: 12 });
    const countBy = (evs: EventFixture[]) => {
      const c: Record<string, number> = { all: evs.length, football: 0, tennis: 0, basketball: 0, hockey: 0 };
      for (const e of evs) c[e.sport] = (c[e.sport] ?? 0) + 1;
      return c;
    };
    const favs = this.data.favorites(this.user.id);
    const favTeams = new Set(favs.filter((f) => f.kind === 'team').map((f) => f.ref));
    const favEvents = new Set(favs.filter((f) => f.kind === 'event').map((f) => f.ref));
    const favoriteEvents = this.svc.repo
      .events({ from: now.toISOString(), limit: 300 })
      .filter((e) => favEvents.has(e.id) || favTeams.has(e.home.id) || favTeams.has(e.away.id))
      .slice(0, 8);
    let highlights: EventSummary[] = [];
    try {
      if (this.ent.probabilityCenter !== 'none') highlights = this.probabilityCenter().items.filter((s) => s.status === 'ok').slice(0, 6);
    } catch {
      highlights = [];
    }
    return {
      now: now.toISOString(),
      today: today.key,
      timezone: 'Europe/Paris',
      counts: { today: countBy(todayEvents), tomorrow: countBy(tomorrowEvents), live: countBy(live) },
      upcoming,
      live,
      favoriteEvents,
      recent: this.data.history(this.user.id, this.ent, 5).items,
      highlights,
      usage: this.usage(),
    };
  }

  events(filter: { sport?: string; day?: string; q?: string }) {
    const now = new Date(this.svc.now());
    if (filter.day === 'live') return this.svc.repo.events({ sport: filter.sport, status: 'live', q: filter.q });
    if (filter.day === 'today' || filter.day === 'tomorrow') {
      const b = parisDayBounds(now, filter.day === 'today' ? 0 : 1);
      return this.svc.repo.events({ sport: filter.sport, from: b.start.toISOString(), to: b.end.toISOString(), q: filter.q, limit: 300 });
    }
    return this.svc.repo.events({ sport: filter.sport, q: filter.q, from: new Date(now.getTime() - 6 * HOUR).toISOString(), limit: 300 });
  }
}
