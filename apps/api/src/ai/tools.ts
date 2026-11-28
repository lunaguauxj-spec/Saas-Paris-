import { UNAVAILABLE_MESSAGE, type FilterGroup, type ProbabilityEstimate, type ScenarioSpec } from '@sportiq/engine';
import type { UserGateway } from '../gateway.ts';

/**
 * Outils exposés à SportIQ AI. Ils renvoient les sorties du Probability Engine : l'IA interprète
 * et explique, elle ne calcule jamais elle-même une probabilité.
 */

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

const scenarioSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['market', 'selection'],
  properties: {
    market: { type: 'string', description: 'Identifiant de marché SportIQ (voir list_markets).' },
    selection: { type: 'string', description: "Sélection : home, draw, away, over, under, yes, no, '2-1'…" },
    line: { type: 'number', description: 'Ligne (ex. 2.5 buts, 220.5 points, -1.5 handicap).' },
    side: { type: 'string', enum: ['home', 'away'] },
    player_id: { type: 'string' },
    period: { type: 'string', description: "FT (défaut), 1H, 2H, REG (hockey), S1..S5 (tennis)." },
  },
} as const;

export const TOOL_DEFS: ToolDef[] = [
  {
    name: 'list_events',
    description: 'Liste les événements suivis par SportIQ (id, sport, compétition, participants, date, statut). Filtre par jour (today, tomorrow, live) et par sport. À utiliser pour « les matchs du jour » ou pour trouver l’identifiant d’un match.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        sport: { type: 'string', enum: ['football', 'tennis', 'basketball', 'hockey'] },
        day: { type: 'string', enum: ['today', 'tomorrow', 'live', 'all'] },
        query: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    name: 'get_match_summaries',
    description:
      'Résumés des matchs (probabilités principales et Match Intelligence Score) sans analyse complète : matchs à venir pour les offres Pro/Lifetime, matchs déjà débloqués aujourd’hui pour Starter. Idéal pour « Analyse les matchs du jour ».',
    input_schema: { type: 'object', additionalProperties: false, properties: { sport: { type: 'string', enum: ['football', 'tennis', 'basketball', 'hockey'] } } },
  },
  {
    name: 'get_head_to_head',
    description: 'Confrontations directes : bilan, et pour Pro/Lifetime la liste détaillée des matchs passés entre les deux participants.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
  {
    name: 'get_matchups',
    description: 'Duels de compétences (attaque vs défense, service vs retour, statistiques pour/contre, joueurs face à la défense adverse) — inclus dans Pro/Lifetime.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
  {
    name: 'get_probabilities',
    description:
      'Probabilités calculées par le SportIQ Probability Engine pour un événement, avec intervalle d’incertitude, qualité des données, confiance et principaux facteurs. Filtre optionnel par groupe ou marché.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['event_id'],
      properties: {
        event_id: { type: 'string' },
        group: { type: 'string', enum: ['all', 'teams', 'players', 'totals', 'handicap', 'scenarios', 'individual'] },
        market: { type: 'string' },
        player_id: { type: 'string' },
        top: { type: 'integer', description: 'Nombre maximal de scénarios renvoyés (défaut 40).' },
        sort: { type: 'string', enum: ['probability', 'confidence', 'default'] },
      },
    },
  },
  {
    name: 'compute_scenarios',
    description: 'Calcule des scénarios personnalisés (ex. plus de 220,5 points, joueur > 20 points, tie-break). Renvoie « indisponible » si le modèle ne le permet pas.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['event_id', 'scenarios'],
      properties: { event_id: { type: 'string' }, scenarios: { type: 'array', items: scenarioSchema } },
    },
  },
  {
    name: 'explain_probability',
    description: 'Explication détaillée d’une probabilité (« Pourquoi X % ? ») : entrées du modèle, étapes de calcul, facteurs favorables/défavorables mesurés par ablation, risques.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id', 'scenario'], properties: { event_id: { type: 'string' }, scenario: scenarioSchema } },
  },
  {
    name: 'get_data_report',
    description: 'Qualité des données (score et composantes), données manquantes, sources, fraîcheur, observations utilisées et pipeline du moteur pour un événement.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
  {
    name: 'get_profiles',
    description: 'Profils des équipes/joueurs : forme récente, ratings, fenêtres 5/10/20 matchs, domicile/extérieur, repos, absences, profils individuels.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
  {
    name: 'compare_odds',
    description: 'Compare les probabilités SportIQ aux probabilités implicites des cotes réelles connectées (marge, probabilités sans marge, écarts). Indique explicitement l’absence de source de cotes.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
  {
    name: 'get_calibration',
    description: 'Historique de performance et calibration du modèle (Brier, log-loss, ECE, fiabilité par tranche de probabilité), pré-match ou backtest.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: { sport: { type: 'string' }, market: { type: 'string' }, kind: { type: 'string', enum: ['prematch', 'backtest'] } },
    },
  },
  {
    name: 'list_markets',
    description: 'Liste les marchés (identifiants et sélections) calculables pour le sport de l’événement, pour composer des scénarios personnalisés.',
    input_schema: { type: 'object', additionalProperties: false, required: ['event_id'], properties: { event_id: { type: 'string' } } },
  },
];

const MARKETS: Record<string, Array<{ market: string; selections: string; notes?: string }>> = {
  football: [
    { market: 'match_result', selections: 'home|draw|away', notes: 'period 1H/2H possible' },
    { market: 'double_chance', selections: '1X|X2|12' },
    { market: 'total_goals', selections: 'over|under + line', notes: 'period 1H/2H possible' },
    { market: 'team_total', selections: 'over|under + line + side' },
    { market: 'btts', selections: 'yes|no' },
    { market: 'handicap', selections: "yes + side + line (ex. side home, line -1.5)" },
    { market: 'exact_score', selections: "'2-1'" },
    { market: 'first_to_score', selections: 'home|away|none' },
    { market: 'ht_ft', selections: "'home/draw' etc." },
    { market: 'win_either_half / win_both_halves', selections: 'yes + side' },
    { market: 'corners | shots | shots_on_target | yellow_cards | fouls', selections: 'over|under + line' },
    { market: 'team_corners | team_shots_on_target | team_yellow_cards', selections: 'over + line + side' },
    { market: 'red_cards', selections: 'yes|no' },
    { market: 'player_goal', selections: 'yes + line 0.5 (≥1) ou 1.5 (≥2) + player_id' },
    { market: 'player_assist | player_goal_or_assist', selections: 'yes + player_id' },
    { market: 'player_shots | player_shots_on_target', selections: 'over|under + line + player_id' },
  ],
  tennis: [
    { market: 'match_winner', selections: 'home|away' },
    { market: 'set_score', selections: "'2-0','2-1','1-2','0-2' (ou 3 sets gagnants)" },
    { market: 'total_sets', selections: 'over|under|exact + line' },
    { market: 'set_winner', selections: 'yes + side + period S1..S5' },
    { market: 'first_set_score', selections: "'6-4' etc." },
    { market: 'tiebreak', selections: 'yes|no (period S1 = 1er set)' },
    { market: 'total_games | player_games', selections: 'over|under + line (+ side)' },
    { market: 'games_handicap', selections: 'yes + side + line' },
    { market: 'hold_service | break_service', selections: 'yes + side' },
    { market: 'total_breaks', selections: 'over|under + line' },
    { market: 'player_breaks', selections: 'yes + side + line' },
    { market: 'comeback', selections: 'yes + side' },
  ],
  basketball: [
    { market: 'moneyline', selections: 'home|away' },
    { market: 'spread', selections: 'yes + side + line' },
    { market: 'total_points', selections: 'over|under + line' },
    { market: 'team_points', selections: 'over|under + line + side' },
    { market: 'winning_margin', selections: "'home:1-5','home:6-10','home:11-15','home:16+' (ou away:)" },
    { market: 'player_points | player_rebounds | player_assists | player_threes_made | player_steals | player_blocks', selections: 'over|under + line + player_id' },
    { market: 'player_pra | player_pr | player_pa | player_ra', selections: 'over|under + line + player_id' },
    { market: 'player_double_double | player_triple_double', selections: 'yes + player_id' },
  ],
  hockey: [
    { market: 'moneyline', selections: 'home|away (prolongation incluse)' },
    { market: 'match_result', selections: 'home|draw|away + period REG' },
    { market: 'overtime | shootout', selections: 'yes|no' },
    { market: 'total_goals', selections: 'over|under + line (period REG possible)' },
    { market: 'team_total', selections: 'over|under + line + side' },
    { market: 'puck_line', selections: 'yes + side + line' },
    { market: 'btts', selections: 'yes|no' },
    { market: 'shots_on_goal | team_shots_on_goal', selections: 'over|under + line (+ side)' },
    { market: 'goalie_saves', selections: 'over|under + line + player_id' },
    { market: 'player_goal | player_points | player_shots', selections: 'line + player_id' },
  ],
};

const pct1 = (x: number) => Math.round(x * 1000) / 10;

export function compactEstimate(e: ProbabilityEstimate) {
  if (e.status !== 'available' || e.probability === undefined)
    return { id: e.id, scenario: e.label, spec: e.spec, status: 'indisponible', message: e.unavailableReason ?? UNAVAILABLE_MESSAGE };
  return {
    id: e.id,
    scenario: e.label,
    spec: e.spec,
    probability_pct: pct1(e.probability),
    interval_pct: e.interval ? [pct1(e.interval.low), pct1(e.interval.high)] : null,
    data_quality: e.dataQuality,
    confidence: `${e.confidence.level} (${e.confidence.score}/100)`,
    observations: e.observations,
    top_factors: e.factors.slice(0, 4).map((f) => ({ factor: f.label, effect_pp: f.deltaPP })),
    risks: e.risks.filter((r) => r.severity !== 'low').map((r) => r.label),
  };
}

function toSpec(s: Record<string, unknown>): ScenarioSpec {
  return {
    market: String(s.market),
    selection: String(s.selection),
    line: typeof s.line === 'number' ? s.line : undefined,
    side: s.side === 'home' || s.side === 'away' ? s.side : undefined,
    playerId: typeof s.player_id === 'string' ? s.player_id : undefined,
    period: typeof s.period === 'string' && s.period !== 'FT' ? s.period : undefined,
  };
}

export function executeTool(gw: UserGateway, name: string, input: Record<string, unknown>): unknown {
  const eventId = typeof input.event_id === 'string' ? input.event_id : '';
  const analysis = () => {
    const r = gw.analysis(eventId);
    if (!r) throw new Error(`Événement inconnu : ${eventId}`);
    return r.analysis;
  };
  switch (name) {
    case 'list_events': {
      const list = gw.events({ sport: input.sport as string | undefined, day: (input.day as string | undefined) ?? 'all', q: input.query as string | undefined }).slice(0, Math.min(Number(input.limit ?? 30), 100));
      return list.map((e) => ({ id: e.id, sport: e.sport, competition: e.competition, start: e.startTime, status: e.status, home: e.home.name, away: e.away.name }));
    }
    case 'get_match_summaries': {
      const pc = gw.probabilityCenter(input.sport as string | undefined);
      return {
        mode: pc.mode === 'full' ? 'tous les matchs à venir (48 h)' : 'matchs débloqués aujourd’hui uniquement (Starter)',
        matches: pc.items.slice(0, 25).map((s) => ({
          event_id: s.event.id,
          match: `${s.event.home.name} – ${s.event.away.name}`,
          sport: s.event.sport,
          start: s.event.startTime,
          intelligence_score: s.intelligenceScore?.score ?? null,
          main: s.main.map((m) => ({ scenario: m.label, probability_pct: m.probability === undefined ? null : pct1(m.probability) })),
          status: s.status === 'ok' ? 'ok' : 'indisponible',
        })),
      };
    }
    case 'get_probabilities': {
      const an = analysis();
      if (an.status !== 'ok') return { status: 'indisponible', message: an.message, missing_data: an.dataReport.missing.map((m) => m.label) };
      let es = an.estimates;
      const g = input.group as FilterGroup | 'all' | undefined;
      if (g && g !== 'all') es = es.filter((e) => e.groups.includes(g));
      if (input.market) es = es.filter((e) => e.spec.market === input.market);
      if (input.player_id) es = es.filter((e) => e.spec.playerId === input.player_id);
      if (input.sort === 'probability') es = [...es].sort((x, y) => (y.probability ?? -1) - (x.probability ?? -1));
      if (input.sort === 'confidence') es = [...es].sort((x, y) => y.confidence.score - x.confidence.score);
      const top = Math.min(Number(input.top ?? 40), 120);
      return {
        event: `${an.event.home.name} – ${an.event.away.name} (${an.event.competition}, ${an.event.startTime})`,
        event_id: an.eventId,
        computed_at: an.computedAt,
        model: an.model ? `${an.model.name} v${an.model.version}` : null,
        expected: an.model?.expected.map((x) => ({ label: x.label, value: Math.round(x.value * 100) / 100 })),
        data_quality: an.dataReport.score,
        intelligence_score: an.intelligenceScore?.score ?? null,
        plan_access: an.access.probabilities === 'all' ? 'toutes les probabilités' : `probabilités principales uniquement (${an.access.lockedEstimates} probabilités avancées réservées à Pro/Lifetime)`,
        total_scenarios: es.length,
        scenarios: es.slice(0, top).map(compactEstimate),
      };
    }
    case 'compute_scenarios': {
      const specs = (Array.isArray(input.scenarios) ? input.scenarios : []).slice(0, 20).map((s) => toSpec(s as Record<string, unknown>));
      return (gw.scenarios(eventId, specs) ?? []).map(compactEstimate);
    }
    case 'explain_probability': {
      const ex = gw.explain(eventId, toSpec(input.scenario as Record<string, unknown>));
      if (!ex) throw new Error('Explication indisponible');
      return {
        summary: ex.summary,
        estimate: compactEstimate(ex.estimate),
        inputs: ex.inputs,
        steps: ex.steps,
        favourable: ex.favourable.map((f) => ({ factor: f.label, effect_pp: f.deltaPP, detail: f.detail })),
        unfavourable: ex.unfavourable.map((f) => ({ factor: f.label, effect_pp: f.deltaPP, detail: f.detail })),
        risks: ex.risks.map((r) => ({ risk: r.label, severity: r.severity, detail: r.detail })),
        interpretation: ex.interpretation,
      };
    }
    case 'get_data_report': {
      const an = analysis();
      const d = an.dataReport;
      return {
        score: d.score,
        components: d.components,
        missing: d.missing.map((m) => ({ data: m.label, severity: m.severity, affects: m.affects })),
        observations: d.observations,
        latest_data_at: d.latestDataAt,
        sources: d.sourcesUsed.map((s) => ({ name: s.name, kind: s.kind, reliability: s.reliability })),
        synthetic_data: d.syntheticDataPresent,
        excluded_records: d.excludedRecords,
        pipeline: an.pipeline.map((p) => ({ step: p.label, status: p.status, detail: p.detail })),
        intelligence_score: an.intelligenceScore,
      };
    }
    case 'get_profiles': {
      const an = analysis();
      return {
        statistics_level: an.access.statistics,
        teams: an.teams.map((t) => ({
          name: t.participant.name,
          side: t.side,
          form_index: t.formIndex,
          ratings: t.ratings,
          windows: t.windows.map((w) => ({ last: w.window, played: w.played, wins: w.wins, draws: w.draws, losses: w.losses, scored_pg: Math.round(w.scoredPerGame * 100) / 100, conceded_pg: Math.round(w.concededPerGame * 100) / 100 })),
          home_away: t.homeAwaySplit,
          rest_days: t.restDays,
          absences: t.absences,
        })),
        players_level: an.access.players,
        players: an.players.slice(0, 30).map((p) => ({
          id: p.playerId,
          name: p.name,
          side: p.teamSide,
          status: p.status,
          form_index: p.formIndex,
          matchup_index: p.matchupIndex,
          expected_minutes: p.expectedMinutes === null ? null : Math.round(p.expectedMinutes * 10) / 10,
          data_confidence: p.dataConfidence,
          metrics: p.metrics.map((m) => ({ label: m.label, value: Math.round(m.value * 100) / 100 })),
        })),
      };
    }
    case 'get_head_to_head': {
      const an = analysis();
      return { level: an.access.h2h, summary: an.h2h, meetings: an.h2hMeetings };
    }
    case 'get_matchups': {
      const an = analysis();
      if (!an.matchups) throw new Error('Les matchups sont inclus dans SportIQ Pro et Lifetime.');
      return an.matchups;
    }
    case 'compare_odds': {
      const c = gw.odds(eventId)!;
      if (!c.available) return { available: false, message: c.message };
      return {
        available: true,
        message: c.message,
        disclaimer: c.disclaimer,
        markets: c.markets.slice(0, 12).map((m) => ({
          bookmaker: m.bookmaker,
          market: m.market,
          line: m.line,
          captured_at: m.capturedAt,
          stale: m.stale,
          margin_pct: m.overround === null ? null : pct1(m.overround),
          selections: m.selections.map((s) => ({
            scenario: s.label,
            odds: s.odds,
            implied_pct: pct1(s.implied),
            fair_pct: s.fair === null ? null : pct1(s.fair),
            sportiq_pct: s.model === null ? null : pct1(s.model),
            gap_pp: s.gapPP,
            within_model_uncertainty: s.withinUncertainty,
          })),
        })),
      };
    }
    case 'get_calibration': {
      const c = gw.svc.calibration({ sport: input.sport as string | undefined, market: input.market as string | undefined, kind: (input.kind as 'prematch' | 'backtest') ?? 'prematch' });
      const o = c.overall;
      return {
        kind: c.kind,
        synthetic: c.synthetic,
        n: o.n,
        sufficient: o.sufficient,
        brier: o.brier,
        brier_skill: o.brierSkill,
        log_loss: o.logLoss,
        ece_pct: Number.isFinite(o.ece) ? pct1(o.ece) : null,
        reliability: o.bins.filter((b) => b.n > 0).map((b) => ({ range: `${Math.round(b.lo * 100)}-${Math.round(b.hi * 100)} %`, n: b.n, predicted_pct: pct1(b.meanPredicted), observed_pct: pct1(b.observedFrequency) })),
        by_sport: Object.fromEntries(Object.entries(c.bySport).map(([k, v]) => [k, { n: v.n, brier: v.brier, ece_pct: pct1(v.ece) }])),
        pending_resolution: c.pendingResolution,
      };
    }
    case 'list_markets': {
      const an = analysis();
      return { sport: an.sport, markets: MARKETS[an.sport], custom_scenarios_allowed: an.access.customScenarios, players: an.players.slice(0, 40).map((p) => ({ id: p.playerId, name: p.name, side: p.teamSide })) };
    }
    default:
      throw new Error(`Outil inconnu : ${name}`);
  }
}
