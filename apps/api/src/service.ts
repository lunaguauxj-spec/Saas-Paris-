import {
  ENGINE_VERSION,
  ProbabilityEngine,
  backtestTeamSport,
  backtestTennis,
  calibrationReport,
  compareOdds,
  devig,
  groupedCalibration,
  resolveScenario,
  type BacktestRow,
  type EventAnalysis,
  type PreparedEvent,
  type ProbabilityEstimate,
  type ProbabilityExplanation,
  type ResolvedPrediction,
  type ScenarioSpec,
  type Sport,
  type OddsComparison,
} from '@sportiq/engine';
import { sha256 } from './db.ts';
import { inputsHash, type Repository } from './repository.ts';

interface CacheEntry {
  hash: string;
  prep: PreparedEvent;
  analysis: EventAnalysis;
  at: number;
  recorded: { recorded: number; snapshotId: string | null; reason?: string };
}

export interface ServiceOptions {
  now?: () => string;
  cacheTtlMs?: number;
}

/**
 * Orchestration applicative : assemble les données réelles, appelle le moteur, enregistre les
 * prévisions pré-match dans le registre immuable, calcule la calibration et les comparaisons de cotes.
 */
export class SportIQService {
  readonly engine: ProbabilityEngine;
  private readonly cache = new Map<string, CacheEntry>();
  private calibCache: { at: number; map: Map<string, { n: number; ece: number }> } | null = null;
  readonly now: () => string;
  private readonly ttl: number;

  constructor(readonly repo: Repository, opts: ServiceOptions = {}) {
    this.now = opts.now ?? (() => new Date().toISOString());
    this.ttl = opts.cacheTtlMs ?? 10 * 60_000;
    this.engine = new ProbabilityEngine({ now: this.now, calibration: (sport, market, modelId) => this.calibrationLookup(sport, market, modelId) });
  }

  /** Analyse d'un événement (recalculée si les données ont changé ou si le cache a expiré). */
  analyze(eventId: string, opts: { refresh?: boolean } = {}): (CacheEntry & { fromCache: boolean }) | null {
    const bundle = this.repo.bundle(eventId, this.now());
    if (!bundle) return null;
    const hash = inputsHash(bundle, ENGINE_VERSION);
    const hit = this.cache.get(eventId);
    if (hit && !opts.refresh && hit.hash === hash && Date.now() - hit.at < this.ttl) return { ...hit, fromCache: true };
    const prep = this.engine.prepare(bundle);
    const analysis = this.engine.analyze(prep);
    let recorded: CacheEntry['recorded'] = { recorded: 0, snapshotId: null, reason: 'événement non programmé' };
    if (bundle.event.status === 'scheduled') recorded = this.repo.recordAnalysis(analysis, hash, 'prematch');
    const entry: CacheEntry = { hash, prep, analysis, at: Date.now(), recorded };
    this.cache.set(eventId, entry);
    if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value!);
    return { ...entry, fromCache: false };
  }

  scenarios(eventId: string, specs: ScenarioSpec[]): ProbabilityEstimate[] | null {
    const a = this.analyze(eventId);
    if (!a) return null;
    return this.engine.estimate(a.prep, specs);
  }

  explain(eventId: string, spec: ScenarioSpec): ProbabilityExplanation | null {
    const a = this.analyze(eventId);
    if (!a) return null;
    return this.engine.explain(a.prep, spec);
  }

  odds(eventId: string): OddsComparison | null {
    const a = this.analyze(eventId);
    if (!a) return null;
    const quotes = a.prep.bundle.odds;
    // Estime aussi les lignes cotées qui ne figurent pas dans les scénarios par défaut
    const known = new Set(a.analysis.estimates.map((e) => `${e.spec.market}|${e.spec.selection}|${e.spec.line ?? ''}|${e.spec.side ?? ''}|${e.spec.playerId ?? ''}`));
    const extra: ScenarioSpec[] = [];
    const handicap = new Set(['handicap', 'spread', 'puck_line', 'games_handicap']);
    for (const q of quotes) {
      const spec: ScenarioSpec = handicap.has(q.market)
        ? { market: q.market, selection: 'yes', side: q.selection as 'home' | 'away', line: q.line }
        : { market: q.market, selection: q.selection, line: q.line, playerId: q.playerId };
      const k = `${spec.market}|${spec.selection}|${spec.line ?? ''}|${spec.side ?? ''}|${spec.playerId ?? ''}`;
      if (!known.has(k)) {
        known.add(k);
        extra.push(spec);
      }
    }
    const estimates = [...a.analysis.estimates, ...(extra.length && a.prep.sport.model ? this.engine.estimate(a.prep, extra) : [])];
    return compareOdds(estimates, quotes, this.now());
  }

  /* ------------------------------ calibration ------------------------------ */

  /** Prévisions pré-match résolues (dernier instantané avant le coup d'envoi). */
  resolvedPrematch(filter: { sport?: string } = {}) {
    const rows = this.repo.latestPredictions({ sport: filter.sport, kind: 'prematch' });
    const out: Array<ResolvedPrediction & { eventId: string; label: string; eventStart: string; error: number; intervalLow: number | null; intervalHigh: number | null }> = [];
    const results = new Map<string, ReturnType<Repository['latestResult']>>();
    for (const r of rows) {
      if (!results.has(r.eventId)) results.set(r.eventId, this.repo.latestResult(r.eventId));
      const res = results.get(r.eventId);
      if (!res) continue;
      const y = resolveScenario(r.sport, r.spec, res);
      if (y === null) continue;
      out.push({
        probability: r.probability,
        outcome: y,
        sport: r.sport,
        market: r.market,
        category: r.category,
        modelId: `${r.modelId}@${r.modelVersion}`,
        kind: 'prematch',
        eventId: r.eventId,
        label: r.label,
        eventStart: r.eventStart,
        error: Math.abs(r.probability - y),
        intervalLow: r.intervalLow,
        intervalHigh: r.intervalHigh,
      });
    }
    return out;
  }

  calibration(filter: { sport?: string; market?: string; kind?: 'prematch' | 'backtest'; runId?: string } = {}) {
    const kind = filter.kind ?? 'prematch';
    let preds: Array<ResolvedPrediction & { label?: string; eventStart?: string; error?: number; marketProbability?: number | null }>;
    let runs: unknown[] = [];
    let synthetic = false;
    if (kind === 'prematch') preds = this.resolvedPrematch({ sport: filter.sport });
    else {
      const bt = this.backtestRows(filter.runId, filter.sport);
      preds = bt.rows;
      runs = bt.runs;
      synthetic = bt.synthetic;
    }
    if (filter.market) preds = preds.filter((p) => p.market === filter.market);
    const pending = kind === 'prematch' ? this.repo.latestPredictions({ sport: filter.sport, kind: 'prematch' }).length - preds.length : 0;
    const withMarket = preds.filter((p) => typeof p.marketProbability === 'number');
    return {
      kind,
      synthetic,
      runs,
      overall: calibrationReport(preds),
      bySport: groupedCalibration(preds, 'sport'),
      byCategory: groupedCalibration(preds, 'category'),
      byMarket: groupedCalibration(preds, 'market'),
      byModel: groupedCalibration(preds, 'modelId'),
      marketBenchmark: withMarket.length
        ? {
            n: withMarket.length,
            model: calibrationReport(withMarket),
            market: calibrationReport(withMarket.map((p) => ({ ...p, probability: p.marketProbability! }))),
          }
        : null,
      recent: preds.slice(0, 60),
      pendingResolution: Math.max(0, pending),
    };
  }

  private calibrationLookup(sport: string, market: string, modelId: string): { n: number; ece: number } | null {
    if (!this.calibCache || Date.now() - this.calibCache.at > 10 * 60_000) {
      const map = new Map<string, { n: number; ece: number }>();
      const preds = this.resolvedPrematch();
      const groups = new Map<string, ResolvedPrediction[]>();
      for (const p of preds) {
        const k = `${p.sport}|${p.market}|${String(p.modelId).split('@')[0]}`;
        const l = groups.get(k) ?? [];
        l.push(p);
        groups.set(k, l);
      }
      for (const [k, l] of groups) {
        const r = calibrationReport(l);
        map.set(k, { n: r.n, ece: r.ece });
      }
      this.calibCache = { at: Date.now(), map };
    }
    return this.calibCache.map.get(`${sport}|${market}|${modelId}`) ?? null;
  }

  /* ------------------------------ backtests ------------------------------ */

  runBacktest(opts: { sport: Sport; competition: string; limit?: number; warmup?: number; onProgress?: (d: number, t: number) => void }) {
    const db = this.repo.db;
    const markets: Record<Sport, ScenarioSpec[]> = {
      football: [
        { market: 'match_result', selection: 'home' },
        { market: 'match_result', selection: 'draw' },
        { market: 'match_result', selection: 'away' },
        { market: 'total_goals', selection: 'over', line: 2.5 },
        { market: 'total_goals', selection: 'under', line: 2.5 },
        { market: 'btts', selection: 'yes' },
      ],
      basketball: [{ market: 'moneyline', selection: 'home' }, { market: 'moneyline', selection: 'away' }],
      hockey: [
        { market: 'moneyline', selection: 'home' },
        { market: 'moneyline', selection: 'away' },
        { market: 'overtime', selection: 'yes' },
        { market: 'total_goals', selection: 'over', line: 5.5 },
      ],
      tennis: [{ market: 'match_winner', selection: 'home' }, { market: 'tiebreak', selection: 'yes' }, { market: 'total_sets', selection: 'over', line: 2.5 }],
    };
    const sources = this.repo.sources();
    let rows: BacktestRow[];
    let usedSources = new Set<string>();
    const engine = new ProbabilityEngine({ now: () => '1970-01-01T00:00:00.000Z' });
    const names = new Map((db.prepare('SELECT id, name FROM participants WHERE sport = ?').all(opts.sport) as Array<{ id: string; name: string }>).map((r) => [r.id, r.name]));
    if (opts.sport === 'tennis') {
      const tm = (db.prepare('SELECT json FROM tennis_matches WHERE tour = ? ORDER BY date').all(opts.competition) as Array<{ json: string }>).map((r) => JSON.parse(r.json));
      usedSources = new Set(tm.map((m: { sourceId: string }) => m.sourceId));
      rows = backtestTennis({ teamMatches: [], tennisMatches: tm, playerGames: [], players: [], availability: [], lineups: [], odds: [], sources }, { markets: markets.tennis, warmup: opts.warmup ?? 400, limit: opts.limit, onProgress: opts.onProgress, names }, engine);
    } else {
      const tm = (db.prepare('SELECT json FROM team_matches WHERE sport = ? AND competition = ? ORDER BY date').all(opts.sport, opts.competition) as Array<{ json: string }>).map((r) => JSON.parse(r.json));
      usedSources = new Set(tm.map((m: { sourceId: string }) => m.sourceId));
      rows = backtestTeamSport({ teamMatches: tm, tennisMatches: [], playerGames: [], players: [], availability: [], lineups: [], odds: [], sources }, { markets: markets[opts.sport], warmup: opts.warmup ?? 100, limit: opts.limit, onProgress: opts.onProgress, names }, engine);
    }
    const synthetic = sources.some((s) => s.kind === 'synthetic' && usedSources.has(s.id));
    const runId = sha256(`${opts.sport}|${opts.competition}|${Date.now()}`).slice(0, 12);
    // Référence marché : cotes historiques (si présentes) dévigorisées
    const marketProb = (eventId: string, spec: ScenarioSpec): number | null => {
      const q = this.repo.odds(eventId, '9999-12-31T00:00:00Z').filter((o) => o.market === spec.market && (o.line ?? null) === (spec.line ?? null));
      const byBook = new Map<string, typeof q>();
      for (const o of q) byBook.set(o.bookmaker, [...(byBook.get(o.bookmaker) ?? []), o]);
      const pref = byBook.get('Pinnacle') ?? byBook.get('Moyenne du marché') ?? [...byBook.values()][0];
      if (!pref || pref.length < 2) return null;
      const fair = devig(pref.map((o) => o.decimalOdds));
      const i = pref.findIndex((o) => o.selection === spec.selection);
      return i >= 0 ? fair[i] : null;
    };
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO backtest_runs (id, created_at, sport, competition, synthetic, model_id, model_version, n, params) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        runId,
        new Date().toISOString(),
        opts.sport,
        opts.competition,
        synthetic ? 1 : 0,
        rows[0]?.modelId ?? 'n/a',
        ENGINE_VERSION,
        rows.length,
        JSON.stringify({ limit: opts.limit ?? null, warmup: opts.warmup ?? null }),
      );
      const ins = db.prepare('INSERT INTO backtest_rows (run_id, event_id, date, market, category, label, spec_json, probability, outcome, market_probability) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of rows) ins.run(runId, r.eventId, r.date, r.market ?? '', r.category ?? '', r.label, JSON.stringify(r.spec), r.probability, r.outcome, marketProb(r.eventId, r.spec));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { runId, n: rows.length, synthetic, report: calibrationReport(rows) };
  }

  backtestRows(runId?: string, sport?: string) {
    const db = this.repo.db;
    const runs = (runId
      ? db.prepare('SELECT * FROM backtest_runs WHERE id = ?').all(runId)
      : sport
        ? db.prepare('SELECT * FROM backtest_runs WHERE sport = ? ORDER BY created_at DESC').all(sport)
        : db.prepare('SELECT * FROM backtest_runs ORDER BY created_at DESC').all()) as Array<Record<string, unknown>>;
    // Dernier run par (sport, compétition)
    const latest = new Map<string, Record<string, unknown>>();
    for (const r of runs) {
      const k = `${r.sport}|${r.competition}`;
      if (!latest.has(k)) latest.set(k, r);
    }
    const chosen = runId ? runs : [...latest.values()];
    const rows: Array<ResolvedPrediction & { label: string; eventStart: string; error: number; marketProbability: number | null }> = [];
    for (const run of chosen) {
      const rs = db.prepare('SELECT * FROM backtest_rows WHERE run_id = ? ORDER BY date DESC').all(String(run.id)) as Array<Record<string, unknown>>;
      for (const r of rs)
        rows.push({
          probability: Number(r.probability),
          outcome: Number(r.outcome) as 0 | 1,
          sport: String(run.sport),
          market: String(r.market),
          category: String(r.category),
          modelId: String(run.model_id),
          kind: 'backtest',
          label: String(r.label),
          eventStart: String(r.date),
          error: Math.abs(Number(r.probability) - Number(r.outcome)),
          marketProbability: r.market_probability === null ? null : Number(r.market_probability),
        });
    }
    return {
      runs: chosen.map((r) => ({ id: r.id, sport: r.sport, competition: r.competition, createdAt: r.created_at, n: r.n, synthetic: !!r.synthetic, modelId: r.model_id })),
      rows,
      synthetic: chosen.some((r) => !!r.synthetic),
    };
  }
}
