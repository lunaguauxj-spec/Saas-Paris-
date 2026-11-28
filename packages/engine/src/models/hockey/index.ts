import type { EventDataBundle } from '../../core/types.ts';
import { validatePlayerGames, validateTeamMatches } from '../../data/validate.ts';
import { headToHead } from '../../data/windows.ts';
import type { ExpectedItem } from '../../data/quality.ts';
import { DAY_MS } from '../../math/stats.ts';
import type { PreparedSport } from '../prepared.ts';
import { HOCKEY_DEFAULTS, prepareHockey, type HockeyConfig } from './model.ts';

export function prepareHockeySport(bundle: EventDataBundle, cfg: HockeyConfig = HOCKEY_DEFAULTS): PreparedSport {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const vm = validateTeamMatches(bundle.teamMatches.filter((m) => m.sport === 'hockey'), cutoff);
  const vp = validatePlayerGames(bundle.playerGames, cutoff);
  const prep = prepareHockey({ ...bundle, playerGames: vp.valid }, vm.valid, cfg);
  const H = ev.home.id;
  const A = ev.away.id;
  const lastDate = (t: string) => {
    const ds = vm.valid.filter((m) => m.homeId === t || m.awayId === t).map((m) => Date.parse(m.date));
    return ds.length ? Math.max(...ds) : NaN;
  };
  const teamMs = vm.valid.filter((m) => [H, A].includes(m.homeId) || [H, A].includes(m.awayId));
  const h2h = headToHead(H, A, vm.valid, 3);
  h2h.note = h2h.matches ? 'Non intégré au modèle (déjà reflété par les ratings).' : h2h.note;
  const expected: ExpectedItem[] = [
    { key: 'results', label: 'Résultats historiques des deux équipes', present: !!prep.model, weight: 1, severity: 'critical', affects: ['tous les scénarios'] },
    { key: 'decided', label: 'Issue (temps réglementaire / prolongation / TAB)', present: teamMs.length > 0 && teamMs.filter((m) => m.decidedIn).length / teamMs.length >= 0.7, weight: 0.5, severity: 'warning', affects: ['prolongation', 'victoire', 'handicap'] },
    { key: 'shots', label: 'Tirs au but par match', present: teamMs.filter((m) => typeof m.stats?.home?.shots_on_goal === 'number').length >= teamMs.length * 0.5, weight: 0.3, severity: 'warning', affects: ['tirs', 'arrêts des gardiens'] },
    { key: 'players', label: 'Statistiques individuelles (joueurs et gardiens)', present: vp.valid.some((g) => g.teamId === H) && vp.valid.some((g) => g.teamId === A), weight: 0.5, severity: 'warning', affects: ['joueurs', 'gardiens'] },
    { key: 'availability', label: 'Blessures / absences', present: bundle.availability.some((a) => a.teamId === H) && bundle.availability.some((a) => a.teamId === A), weight: 0.3, severity: 'warning', affects: ['joueurs'] },
    { key: 'lineups', label: 'Gardiens titulaires confirmés', present: [H, A].every((t) => bundle.lineups.some((l) => l.teamId === t && l.confirmed)), weight: 0.3, severity: 'info', affects: ['arrêts', 'buts'] },
    { key: 'odds', label: 'Cotes de marché (source autorisée)', present: bundle.odds.length > 0, weight: 0.1, severity: 'info', affects: ['comparaison avec les cotes'] },
  ];
  const latest = Math.max(lastDate(H), lastDate(A));
  const sourceIds = new Set<string>([...vm.valid.map((m) => m.sourceId), ...vp.valid.map((g) => g.sourceId), ev.sourceId]);
  return {
    model: prep.model,
    reason: prep.reason,
    h2h,
    quality: {
      expected,
      stalenessDays: [H, A].map((t) => (Date.parse(cutoff) - lastDate(t)) / DAY_MS),
      sampleSizes: [prep.counts.home, prep.counts.away],
      targetSample: 40,
      totalRecords: bundle.teamMatches.length + bundle.playerGames.length,
      excludedRecords: vm.excluded.length + vp.excluded.length,
      issues: [...vm.excluded, ...vp.excluded].slice(0, 20).map((e) => `${e.id} : ${e.reason}`),
      sources: bundle.sources.filter((s) => sourceIds.has(s.id)),
      observations: {
        matchs_competition: prep.counts.league,
        [`matchs_${ev.home.name}`]: prep.counts.home,
        [`matchs_${ev.away.name}`]: prep.counts.away,
        lignes_joueurs: vp.valid.filter((g) => g.teamId === H || g.teamId === A).length,
      },
      latestDataAt: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    },
  };
}
