import type { EventDataBundle, H2HSummary } from '../../core/types.ts';
import { validateTennisMatches } from '../../data/validate.ts';
import type { ExpectedItem } from '../../data/quality.ts';
import { DAY_MS } from '../../math/stats.ts';
import type { PreparedSport } from '../prepared.ts';
import { TENNIS_DEFAULTS, prepareTennisModel, type TennisConfig } from './model.ts';

export function prepareTennisSport(bundle: EventDataBundle, cfg: TennisConfig = TENNIS_DEFAULTS): PreparedSport {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const vm = validateTennisMatches(bundle.tennisMatches, cutoff);
  const prep = prepareTennisModel(bundle, vm.valid, cfg);
  const A = ev.home.id;
  const B = ev.away.id;
  const mine = (p: string) => vm.valid.filter((m) => m.winnerId === p || m.loserId === p);
  const withStats = (p: string) => mine(p).filter((m) => m.winnerStats && m.loserStats).length;
  const onSurface = (p: string) => mine(p).filter((m) => m.surface === (ev.surface ?? 'hard')).length;
  const lastDate = (p: string) => {
    const ds = mine(p).map((m) => Date.parse(m.date));
    return ds.length ? Math.max(...ds) : NaN;
  };
  const h2hList = vm.valid.filter((m) => (m.winnerId === A && m.loserId === B) || (m.winnerId === B && m.loserId === A));
  const h2h: H2HSummary = {
    matches: h2hList.length,
    homeWins: h2hList.filter((m) => m.winnerId === A).length,
    draws: 0,
    awayWins: h2hList.filter((m) => m.winnerId === B).length,
    avgGoals: null,
    lastDates: h2hList.slice(-5).reverse().map((m) => m.date),
    usedInModel: false,
    note: h2hList.length
      ? 'Non intégré au modèle : l’historique direct est déjà reflété par les ratings et peu prédictif isolément.'
      : 'Aucune confrontation directe dans les données disponibles.',
  };
  const expected: ExpectedItem[] = [
    { key: 'results', label: 'Résultats historiques des deux joueurs', present: !!prep.model, weight: 1, severity: 'critical', affects: ['tous les scénarios'] },
    { key: 'serve_stats', label: 'Statistiques de service (points joués/gagnés)', present: withStats(A) >= 5 && withStats(B) >= 5, weight: 0.8, severity: 'warning', affects: ['sets', 'jeux', 'tie-breaks', 'breaks'] },
    { key: 'surface', label: `Matchs sur la surface (${ev.surface ?? 'dur'})`, present: onSurface(A) >= 5 && onSurface(B) >= 5, weight: 0.4, severity: 'warning', affects: ['ajustement de surface'] },
    { key: 'availability', label: 'Informations physiques / forfaits', present: bundle.availability.some((a) => a.playerId === A || a.playerId === B), weight: 0.2, severity: 'info', affects: ['risques'] },
    { key: 'odds', label: 'Cotes de marché (source autorisée)', present: bundle.odds.length > 0, weight: 0.1, severity: 'info', affects: ['comparaison avec les cotes'] },
  ];
  const latest = Math.max(lastDate(A), lastDate(B));
  const sourceIds = new Set<string>([...vm.valid.map((m) => m.sourceId), ev.sourceId]);
  return {
    model: prep.model,
    reason: prep.reason,
    h2h,
    quality: {
      expected,
      stalenessDays: [A, B].map((p) => (Date.parse(cutoff) - lastDate(p)) / DAY_MS),
      sampleSizes: [prep.counts.A, prep.counts.B],
      targetSample: 40,
      totalRecords: bundle.tennisMatches.length,
      excludedRecords: vm.excluded.length,
      issues: vm.excluded.slice(0, 20).map((e) => `${e.id} : ${e.reason}`),
      sources: bundle.sources.filter((s) => sourceIds.has(s.id)),
      observations: {
        [`matchs_${ev.home.name}`]: prep.counts.A,
        [`matchs_${ev.away.name}`]: prep.counts.B,
        [`matchs_avec_stats_${ev.home.name}`]: withStats(A),
        [`matchs_avec_stats_${ev.away.name}`]: withStats(B),
        confrontations_directes: h2h.matches,
      },
      latestDataAt: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    },
  };
}
