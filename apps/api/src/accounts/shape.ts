import type { EventAnalysis, EventDataBundle, ProbabilityEstimate, TeamProfile } from '@sportiq/engine';
import type { Entitlements, PlanId } from '../billing/plans.ts';

/**
 * Mise en forme d'une analyse selon l'offre de l'utilisateur — appliquée CÔTÉ SERVEUR :
 * les données non incluses ne quittent jamais le serveur (elles ne sont pas simplement masquées).
 */

/** Probabilités principales (Starter) : résultat, double chance, totaux, BTTS, sets, tie-break, prolongation. */
const CORE_CATEGORIES = new Set(['result', 'double_chance', 'totals', 'btts', 'sets', 'tiebreak', 'overtime']);

export function isCoreEstimate(e: ProbabilityEstimate): boolean {
  return CORE_CATEGORIES.has(e.category) && !e.spec.playerId && (!e.spec.period || e.spec.period === 'REG') && !['first_set_score', 'set_winner', 'comeback'].includes(e.spec.market);
}

export interface IntelligenceScore {
  score: number;
  label: string;
  components: { dataQuality: number; confidence: number; precision: number };
  formula: string;
}

/**
 * Match Intelligence Score (0–100) : fiabilité globale de l'analyse — PAS une prédiction.
 * 45 % qualité des données + 35 % confiance moyenne des probabilités principales
 * + 20 % précision (intervalles d'incertitude étroits).
 */
export function intelligenceScore(a: EventAnalysis): IntelligenceScore | null {
  if (a.status !== 'ok') return null;
  const core = a.estimates.filter((e) => e.status === 'available' && isCoreEstimate(e));
  if (!core.length) return null;
  const conf = core.reduce((s, e) => s + e.confidence.score, 0) / core.length;
  const widths = core.filter((e) => e.interval).map((e) => e.interval!.high - e.interval!.low);
  const meanW = widths.length ? widths.reduce((s, w) => s + w, 0) / widths.length : 0.4;
  const precision = 100 * (1 - Math.min(1, meanW / 0.4));
  const dq = a.dataReport.score;
  const score = Math.round(0.45 * dq + 0.35 * conf + 0.2 * precision);
  return {
    score,
    label: score >= 75 ? 'Analyse très fiable' : score >= 55 ? 'Analyse fiable' : score >= 40 ? 'Analyse prudente' : 'Analyse fragile',
    components: { dataQuality: Math.round(dq), confidence: Math.round(conf), precision: Math.round(precision) },
    formula: '45 % qualité des données + 35 % confiance moyenne + 20 % précision des intervalles',
  };
}

export interface MatchupRow {
  title: string;
  left: { label: string; value: number; percentile?: number; unit?: string };
  right: { label: string; value: number; percentile?: number; unit?: string };
  edge: 'left' | 'right' | 'balanced';
  note: string;
}

/** Duels de compétences dérivés des ratings et statistiques du modèle (aucune donnée ajoutée). */
export function computeMatchups(a: EventAnalysis): { rows: MatchupRow[]; stats: Array<{ stat: string; home: number; awayConceded: number; away: number; homeConceded: number; window: number }>; players: Array<{ name: string; side: string; matchupIndex: number }> } {
  const [h, aw] = [a.teams.find((t) => t.side === 'home'), a.teams.find((t) => t.side === 'away')];
  const rows: MatchupRow[] = [];
  const find = (t: TeamProfile | undefined, re: RegExp) => t?.ratings.find((r) => re.test(r.label));
  const pair = (title: string, l: ReturnType<typeof find>, r: ReturnType<typeof find>, ln: string, rn: string) => {
    if (!l || !r || l.percentile === undefined || r.percentile === undefined) return;
    const d = l.percentile - r.percentile;
    rows.push({
      title,
      left: { label: ln, value: l.value, percentile: l.percentile, unit: l.unit },
      right: { label: rn, value: r.value, percentile: r.percentile, unit: r.unit },
      edge: d > 12 ? 'left' : d < -12 ? 'right' : 'balanced',
      note: `Centiles dans la compétition : ${l.percentile} vs ${r.percentile} (plus haut = meilleur).`,
    });
  };
  if (h && aw) {
    if (a.sport === 'tennis') {
      pair(`Service ${h.participant.name} vs retour ${aw.participant.name}`, find(h, /^Service/), find(aw, /^Retour/), `Service ${h.participant.name}`, `Retour ${aw.participant.name}`);
      pair(`Service ${aw.participant.name} vs retour ${h.participant.name}`, find(aw, /^Service/), find(h, /^Retour/), `Service ${aw.participant.name}`, `Retour ${h.participant.name}`);
    } else {
      pair(`Attaque ${h.participant.name} vs défense ${aw.participant.name}`, find(h, /^Attaque/), find(aw, /^(Défense|Perméabilité)/), `Attaque ${h.participant.name}`, `Défense ${aw.participant.name}`);
      pair(`Attaque ${aw.participant.name} vs défense ${h.participant.name}`, find(aw, /^Attaque/), find(h, /^(Défense|Perméabilité)/), `Attaque ${aw.participant.name}`, `Défense ${h.participant.name}`);
    }
  }
  const stats: Array<{ stat: string; home: number; awayConceded: number; away: number; homeConceded: number; window: number }> = [];
  const hw = h?.windows[h.windows.length - 1];
  const aww = aw?.windows[aw.windows.length - 1];
  if (hw && aww)
    for (const [k, v] of Object.entries(hw.stats)) {
      const o = aww.stats[k];
      if (!o) continue;
      stats.push({ stat: k, home: v.for, awayConceded: o.against, away: o.for, homeConceded: v.against, window: Math.min(hw.played, aww.played) });
    }
  const players = a.players
    .filter((p) => p.matchupIndex !== null && p.status !== 'out')
    .sort((x, y) => (y.matchupIndex ?? 0) - (x.matchupIndex ?? 0))
    .slice(0, 10)
    .map((p) => ({ name: p.name, side: p.teamSide, matchupIndex: p.matchupIndex! }));
  return { rows, stats, players };
}

export function h2hMeetings(bundle: EventDataBundle) {
  const ev = bundle.event;
  const A = ev.home.id;
  const B = ev.away.id;
  if (ev.sport === 'tennis')
    return bundle.tennisMatches
      .filter((m) => (m.winnerId === A && m.loserId === B) || (m.winnerId === B && m.loserId === A))
      .sort((x, y) => y.date.localeCompare(x.date))
      .slice(0, 15)
      .map((m) => ({ date: m.date, competition: m.tournament, home: m.winnerId === A ? ev.home.name : ev.away.name, away: m.winnerId === A ? ev.away.name : ev.home.name, score: m.score ?? '', winner: m.winnerId === A ? 'home' : 'away', surface: m.surface }));
  return bundle.teamMatches
    .filter((m) => (m.homeId === A && m.awayId === B) || (m.homeId === B && m.awayId === A))
    .sort((x, y) => y.date.localeCompare(x.date))
    .slice(0, 15)
    .map((m) => ({
      date: m.date,
      competition: m.competition,
      home: m.homeId === A ? ev.home.name : ev.away.name,
      away: m.awayId === B ? ev.away.name : ev.home.name,
      score: `${m.homeScore}–${m.awayScore}${m.decidedIn && m.decidedIn !== 'regulation' ? (m.decidedIn === 'overtime' ? ' (prol.)' : ' (TAB)') : ''}`,
      winner: m.homeScore === m.awayScore ? 'draw' : (m.homeScore > m.awayScore) === (m.homeId === A) ? 'home' : 'away',
    }));
}

export type ShapedAnalysis = ReturnType<typeof shapeAnalysis>;

export function shapeAnalysis(a: EventAnalysis, bundle: EventDataBundle, ent: Entitlements, plan: PlanId) {
  const all = ent.probabilities === 'all';
  const estimates = all ? a.estimates : a.estimates.filter(isCoreEstimate);
  const lockedByCategory: Record<string, number> = {};
  if (!all) for (const e of a.estimates) if (!isCoreEstimate(e)) lockedByCategory[e.category] = (lockedByCategory[e.category] ?? 0) + 1;
  const advancedStats = ent.statistics === 'advanced';
  const teams = a.teams.map((t) =>
    advancedStats
      ? t
      : {
          ...t,
          ratings: t.ratings.filter((r) => /attendus|Glicko/i.test(r.label)).map((r) => ({ label: r.label, value: r.value, unit: r.unit })),
          windows: t.windows.filter((w) => w.window <= 10).map((w) => ({ ...w, stats: {} })),
        },
  );
  const players =
    ent.players === 'advanced'
      ? a.players
      : a.players.map((p) => ({ ...p, metrics: [], matchupIndex: null, expectedVolume: null, estimateIds: [] }));
  const h2h = a.h2h
    ? ent.h2h === 'full'
      ? a.h2h
      : { ...a.h2h, lastDates: [], note: a.h2h.matches ? 'Résumé des confrontations. Le détail match par match est inclus dans SportIQ Pro.' : a.h2h.note }
    : null;
  return {
    ...a,
    estimates,
    teams,
    players,
    h2h,
    h2hMeetings: ent.h2h === 'full' ? h2hMeetings(bundle) : null,
    matchups: ent.matchups && a.status === 'ok' ? computeMatchups(a) : null,
    intelligenceScore: intelligenceScore(a),
    access: {
      plan,
      probabilities: ent.probabilities,
      lockedEstimates: a.estimates.length - estimates.length,
      lockedByCategory,
      statistics: ent.statistics,
      h2h: ent.h2h,
      players: ent.players,
      matchups: ent.matchups,
      customScenarios: ent.customScenarios,
      compareProbabilities: ent.compareProbabilities,
      advancedFilters: ent.advancedFilters,
      oddsComparison: ent.oddsComparison,
    },
  };
}
