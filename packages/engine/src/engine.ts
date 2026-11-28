import {
  UNAVAILABLE_MESSAGE,
  type EventAnalysis,
  type EventDataBundle,
  type Factor,
  type PipelineStep,
  type ProbabilityEstimate,
  type ProbabilityExplanation,
  type RiskFactor,
  type ScenarioSpec,
  type DataQualityReport,
} from './core/types.ts';
import { buildQualityReport, confidenceFrom } from './data/quality.ts';
import { Rng, hashString } from './math/rng.ts';
import { quantileSorted } from './math/stats.ts';
import { fr, pct, risk, specKey, type ProbabilityModel } from './models/common.ts';
import type { PreparedSport } from './models/prepared.ts';
import { prepareFootballSport } from './models/football/index.ts';
import { prepareTennisSport } from './models/tennis/index.ts';
import { prepareBasketballSport } from './models/basketball/index.ts';
import { prepareHockeySport } from './models/hockey/index.ts';
import { ENGINE_VERSION } from './version.ts';

/**
 * SportIQ Probability Engine — orchestrateur.
 *
 * Pipeline : collecte (bundle fourni par l'ingestion) → contrôle qualité → fraîcheur → données
 * manquantes → nettoyage/normalisation → combinaison des variables → modèle statistique du sport
 * → probabilités → incertitude → calibration historique → restitution → facteurs explicatifs.
 *
 * Aucune probabilité n'est produite par un LLM : tout provient des modèles ci-dessous.
 */

export interface CalibrationLookup {
  (sport: string, market: string, modelId: string): { n: number; ece: number } | null;
}

export interface EngineOptions {
  /** Niveau de l'intervalle d'incertitude (défaut 0,90). */
  intervalLevel?: number;
  /** Qualité minimale des données en dessous de laquelle aucune probabilité n'est affichée. */
  minDataQuality?: number;
  /** Largeur maximale d'intervalle au-delà de laquelle l'estimation est jugée non fiable. */
  maxIntervalWidth?: number;
  calibration?: CalibrationLookup;
  /** Horloge injectable (tests, backtests). */
  now?: () => string;
}

export interface PreparedEvent {
  bundle: EventDataBundle;
  sport: PreparedSport;
  dataReport: DataQualityReport;
  pipeline: PipelineStep[];
  preparedAt: string;
  samples: unknown[] | null;
  ablations: Map<string, unknown>;
  pointLatent: unknown;
}

export class ProbabilityEngine {
  private readonly level: number;
  private readonly minQ: number;
  private readonly maxWidth: number;
  private readonly calibration?: CalibrationLookup;
  private readonly now: () => string;

  constructor(opts: EngineOptions = {}) {
    this.level = opts.intervalLevel ?? 0.9;
    this.minQ = opts.minDataQuality ?? 30;
    this.maxWidth = opts.maxIntervalWidth ?? 0.45;
    this.calibration = opts.calibration;
    this.now = opts.now ?? (() => new Date().toISOString());
  }

  /** Étapes 1 à 7 : contrôle des données et ajustement du modèle du sport. */
  prepare(bundle: EventDataBundle): PreparedEvent {
    const pipeline: PipelineStep[] = [];
    const step = <T>(id: string, label: string, fn: () => T, detail: (r: T) => string, status?: (r: T) => PipelineStep['status']): T => {
      const t0 = performance.now();
      const r = fn();
      pipeline.push({ id, label, status: status ? status(r) : 'ok', detail: detail(r), ms: Math.round(performance.now() - t0) });
      return r;
    };
    step(
      'collect',
      'Collecte des données',
      () => bundle,
      (b) =>
        `${b.teamMatches.length + b.tennisMatches.length} matchs, ${b.playerGames.length} lignes joueurs, ${b.availability.length} rapports d’absence, ${b.lineups.length} compositions, ${b.odds.length} cotes — ${b.sources.length} source(s).`,
    );
    const prepared = step(
      'fit',
      'Contrôle qualité, nettoyage et ajustement du modèle',
      () => prepareSport(bundle),
      (p) => (p.model ? `${p.model.name} (v${p.model.version})` : p.reason ?? 'Aucun modèle ajustable.'),
      (p) => (p.model ? 'ok' : 'failed'),
    );
    const report = step(
      'quality',
      'Qualité, fraîcheur et données manquantes',
      () => buildQualityReport(prepared.quality),
      (r) =>
        `Qualité ${r.score}/100 (complétude ${r.components.completeness}, fraîcheur ${r.components.freshness}, échantillon ${r.components.sampleSize}, cohérence ${r.components.consistency}, sources ${r.components.sourceReliability}) — ${r.missing.length} donnée(s) manquante(s), ${r.excludedRecords} enregistrement(s) exclu(s).`,
      (r) => (r.score >= 60 ? 'ok' : 'warning'),
    );
    prepared.model?.setGlobalQuality(report.score);
    return {
      bundle,
      sport: prepared,
      dataReport: report,
      pipeline,
      preparedAt: this.now(),
      samples: null,
      ablations: new Map(),
      pointLatent: null,
    };
  }

  /** Analyse complète d'un événement (tous les scénarios par défaut). */
  analyze(input: EventDataBundle | PreparedEvent): EventAnalysis {
    const prep = 'sport' in input && 'dataReport' in input ? input : this.prepare(input);
    const { bundle, sport, dataReport } = prep;
    const computedAt = this.now();
    const model = sport.model;
    const base = {
      eventId: bundle.event.id,
      sport: bundle.event.sport,
      engineVersion: ENGINE_VERSION,
      computedAt,
      asOf: bundle.asOf,
      event: bundle.event,
      dataReport,
      h2h: sport.h2h,
    };
    if (!model) {
      return {
        ...base,
        model: null,
        estimates: [],
        teams: [],
        players: [],
        pipeline: [...prep.pipeline, skipped('probabilities', 'Calcul des probabilités', sport.reason ?? UNAVAILABLE_MESSAGE)],
        status: 'insufficient_data',
        message: `${UNAVAILABLE_MESSAGE} ${sport.reason ?? ''}`.trim(),
      };
    }
    const t0 = performance.now();
    const specs = model.defaultScenarios();
    const estimates = this.estimate(prep, specs);
    const pipeline = [
      ...prep.pipeline,
      {
        id: 'probabilities',
        label: 'Probabilités, incertitude, calibration et facteurs',
        status: 'ok' as const,
        detail: `${estimates.filter((e) => e.status === 'available').length}/${estimates.length} scénarios calculés, ${model.intervalSamples} tirages a posteriori, intervalle ${Math.round(this.level * 100)} %.`,
        ms: Math.round(performance.now() - t0),
      },
    ];
    const players = model.playerProfiles();
    for (const p of players) p.estimateIds = estimates.filter((e) => e.spec.playerId === p.playerId).map((e) => e.id);
    return {
      ...base,
      model: model.summary(),
      estimates,
      teams: model.teamProfiles(),
      players,
      pipeline,
      status: 'ok',
    };
  }

  /** Évalue une liste de scénarios (y compris personnalisés). */
  estimate(prep: PreparedEvent, specs: ScenarioSpec[]): ProbabilityEstimate[] {
    const model = prep.sport.model;
    const computedAt = this.now();
    if (!model) return specs.map((s) => this.unavailable(prep, s, null, prep.sport.reason ?? '', computedAt));
    if (!prep.samples) {
      const rng = new Rng(hashString(`${prep.bundle.event.id}|${prep.bundle.asOf}|${model.id}|${model.version}`));
      prep.samples = Array.from({ length: model.intervalSamples }, () => model.sample(rng));
      prep.pointLatent = model.point();
    }
    const globalRisks = model.globalRisks();
    if (prep.dataReport.syntheticDataPresent)
      globalRisks.unshift(risk('synthetic', 'Données synthétiques de test', 'high', 'Ces données ont été générées pour tester l’application : les probabilités ne décrivent aucun événement réel.'));
    const seen = new Set<string>();
    const out: ProbabilityEstimate[] = [];
    for (const spec of specs) {
      const key = specKey(spec);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(this.estimateOne(prep, model, spec, globalRisks, computedAt));
    }
    return out;
  }

  private estimateOne(prep: PreparedEvent, model: ProbabilityModel, spec: ScenarioSpec, globalRisks: RiskFactor[], computedAt: string): ProbabilityEstimate {
    const desc = model.describe(spec);
    if (!desc) return this.unavailable(prep, spec, model, 'Scénario non reconnu pour ce sport.', computedAt);
    const chk = model.check(spec);
    if (!chk.ok) return this.unavailable(prep, spec, model, chk.reason ?? '', computedAt, desc, chk.observations);
    if (chk.dataQuality < this.minQ)
      return this.unavailable(prep, spec, model, `Qualité des données trop faible (${chk.dataQuality}/100).`, computedAt, desc, chk.observations);
    const p = model.probability(prep.pointLatent, spec);
    if (p === null || !Number.isFinite(p)) return this.unavailable(prep, spec, model, 'Le modèle ne permet pas de calculer ce scénario.', computedAt, desc);
    const draws: number[] = [];
    for (const s of prep.samples!) {
      const v = model.probability(s, spec);
      if (v !== null && Number.isFinite(v)) draws.push(v);
    }
    draws.sort((a, b) => a - b);
    const alpha = (1 - this.level) / 2;
    const interval = draws.length >= 20 ? { low: quantileSorted(draws, alpha), high: quantileSorted(draws, 1 - alpha), level: this.level } : undefined;
    const width = interval ? interval.high - interval.low : null;
    if (width !== null && width > this.maxWidth)
      return this.unavailable(prep, spec, model, `Incertitude trop élevée (intervalle ${pct(interval!.low, 0)}–${pct(interval!.high, 0)}).`, computedAt, desc, chk.observations);
    const factors: Factor[] = [];
    for (const c of model.components) {
      if (c.appliesTo && !c.appliesTo(spec)) continue;
      let lat = prep.ablations.get(c.id);
      if (lat === undefined) {
        lat = model.point(new Set([c.id]));
        prep.ablations.set(c.id, lat);
      }
      const q = model.probability(lat, spec);
      if (q === null || !Number.isFinite(q)) continue;
      const delta = 100 * (p - q);
      if (Math.abs(delta) < 0.05) continue;
      factors.push({
        id: c.id,
        label: c.labelFor?.(spec) ?? c.label,
        deltaPP: Math.round(delta * 10) / 10,
        direction: delta > 0 ? 'positive' : 'negative',
        detail: c.detailFor?.(spec) || c.detail,
      });
    }
    factors.sort((a, b) => Math.abs(b.deltaPP) - Math.abs(a.deltaPP));
    const risks = [...globalRisks, ...chk.risks];
    if (width !== null && width > 0.15)
      risks.push(risk('interval', 'Incertitude statistique notable', width > 0.25 ? 'high' : 'medium', `Intervalle ${Math.round(this.level * 100)} % de ${fr(100 * width, 1)} points.`));
    const calib = this.calibration?.(prep.bundle.event.sport, spec.market, model.id) ?? null;
    const confidence = confidenceFrom(chk.dataQuality, width, calib);
    return {
      id: estimateId(spec),
      spec,
      label: desc.label,
      category: desc.category,
      groups: desc.groups,
      status: 'available',
      probability: p,
      interval,
      dataQuality: chk.dataQuality,
      confidence,
      observations: chk.observations,
      modelId: model.id,
      modelVersion: model.version,
      methodology: desc.methodology,
      factors,
      risks,
      computedAt,
      dataAsOf: prep.dataReport.latestDataAt,
      fairOdds: p > 0 ? 1 / p : undefined,
    };
  }

  private unavailable(
    prep: PreparedEvent,
    spec: ScenarioSpec,
    model: ProbabilityModel | null,
    detail: string,
    computedAt: string,
    desc?: { label: string; category: ProbabilityEstimate['category']; groups: ProbabilityEstimate['groups']; methodology: string } | null,
    observations = 0,
  ): ProbabilityEstimate {
    const d = desc ?? model?.describe(spec) ?? null;
    return {
      id: estimateId(spec),
      spec,
      label: d?.label ?? `${spec.market} ${spec.selection}`,
      category: d?.category ?? 'result',
      groups: d?.groups ?? ['scenarios'],
      status: 'unavailable',
      unavailableReason: `${UNAVAILABLE_MESSAGE}${detail ? ` ${detail}` : ''}`,
      dataQuality: prep.dataReport.score,
      confidence: { score: 0, level: 'faible' },
      observations,
      modelId: model?.id ?? 'none',
      modelVersion: model?.version ?? '-',
      methodology: d?.methodology ?? '',
      factors: [],
      risks: [],
      computedAt,
      dataAsOf: prep.dataReport.latestDataAt,
    };
  }

  /** « Pourquoi X % ? » : explication détaillée, générée à partir des sorties du modèle. */
  explain(prep: PreparedEvent, spec: ScenarioSpec): ProbabilityExplanation {
    const [estimate] = this.estimate(prep, [spec]);
    const model = prep.sport.model;
    const favourable = estimate.factors.filter((f) => f.deltaPP > 0);
    const unfavourable = estimate.factors.filter((f) => f.deltaPP < 0);
    const inputs = model && estimate.status === 'available' ? model.inputsFor(spec) : [];
    const steps: string[] = [];
    let summary: string;
    if (estimate.status !== 'available' || estimate.probability === undefined) {
      summary = estimate.unavailableReason ?? UNAVAILABLE_MESSAGE;
    } else {
      const p = estimate.probability;
      const iv = estimate.interval;
      summary =
        `« ${estimate.label} » : probabilité estimée ${pct(p)}` +
        (iv ? ` (intervalle d’incertitude ${Math.round(iv.level * 100)} % : ${pct(iv.low)} – ${pct(iv.high)})` : '') +
        `. Méthode : ${estimate.methodology}. Qualité des données ${estimate.dataQuality}/100, confiance ${estimate.confidence.level} (${estimate.confidence.score}/100), ${estimate.observations} observation(s) principale(s).`;
      steps.push(`1. Données : ${prep.pipeline.find((s) => s.id === 'collect')?.detail ?? ''}`);
      steps.push(`2. Contrôle : ${prep.pipeline.find((s) => s.id === 'quality')?.detail ?? ''}`);
      steps.push(`3. Modèle : ${model?.name ?? ''}.`);
      if (inputs.length) steps.push(`4. Entrées du modèle pour ce scénario : ${inputs.map((i) => `${i.label} = ${i.value}`).join(' ; ')}.`);
      steps.push(`5. Probabilité : ${estimate.methodology} → ${pct(p)}.`);
      if (iv) steps.push(`6. Incertitude : ${model?.intervalSamples ?? 0} tirages des paramètres selon leur loi a posteriori approchée → quantiles ${pct(iv.low)} et ${pct(iv.high)}.`);
      steps.push('7. Facteurs : chaque composante du modèle est neutralisée (remplacée par la moyenne) ; l’écart de probabilité mesure son influence.');
    }
    const interpretation =
      estimate.status === 'available' && estimate.probability !== undefined
        ? interpret(estimate.probability, estimate.interval)
        : 'Aucune estimation n’est affichée afin de ne pas produire un pourcentage artificiel.';
    return {
      estimate,
      summary,
      steps,
      inputs,
      favourable,
      unfavourable,
      risks: estimate.risks,
      model: model?.summary() ?? null,
      dataQuality: { score: prep.dataReport.score, components: prep.dataReport.components, missing: prep.dataReport.missing },
      interpretation,
    };
  }
}

function interpret(p: number, iv?: { low: number; high: number }): string {
  const freq = `Sur un grand nombre de situations comparables, ce scénario se réaliserait environ ${Math.round(p * 10)} fois sur 10`;
  const width = iv ? iv.high - iv.low : null;
  const precision =
    width === null
      ? ''
      : width < 0.08
        ? ' L’estimation est relativement précise.'
        : width < 0.18
          ? ' L’estimation comporte une incertitude modérée.'
          : ' L’estimation est fragile : l’incertitude sur les paramètres est importante.';
  return `${freq}. Une probabilité n’est pas une certitude : ${p >= 0.5 ? `le scénario contraire reste possible (${pct(1 - p, 0)})` : 'le scénario reste minoritaire'}.${precision}`;
}

function skipped(id: string, label: string, detail: string): PipelineStep {
  return { id, label, status: 'skipped', detail, ms: 0 };
}

export function estimateId(spec: ScenarioSpec): string {
  return hashString(specKey(spec)).toString(36);
}

export function prepareSport(bundle: EventDataBundle): PreparedSport {
  switch (bundle.event.sport) {
    case 'football':
      return prepareFootballSport(bundle);
    case 'tennis':
      return prepareTennisSport(bundle);
    case 'basketball':
      return prepareBasketballSport(bundle);
    case 'hockey':
      return prepareHockeySport(bundle);
  }
}
