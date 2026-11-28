import type { EventDataBundle } from '../../core/types.ts';
import { validatePlayerGames, validateTeamMatches } from '../../data/validate.ts';
import { headToHead } from '../../data/windows.ts';
import type { ExpectedItem } from '../../data/quality.ts';
import { DAY_MS } from '../../math/stats.ts';
import type { PreparedSport } from '../prepared.ts';
import { BASKETBALL_DEFAULTS, prepareBasketball, type BasketballConfig } from './model.ts';

export function prepareBasketballSport(bundle: EventDataBundle, cfg: BasketballConfig = BASKETBALL_DEFAULTS): PreparedSport {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const vm = validateTeamMatches(bundle.teamMatches.filter((m) => m.sport === 'basketball'), cutoff);
  const vp = validatePlayerGames(bundle.playerGames, cutoff);
  const prep = prepareBasketball(bundle, vm.valid, vp.valid, cfg);
  const H = ev.home.id;
  const A = ev.away.id;
  const lastDate = (t: string) => {
    const ds = vm.valid.filter((m) => m.homeId === t || m.awayId === t).map((m) => Date.parse(m.date));
    return ds.length ? Math.max(...ds) : NaN;
  };
  const h2h = headToHead(H, A, vm.valid, 3);
  h2h.note = h2h.matches ? 'Non intégré au modèle (déjà reflété par les ratings).' : h2h.note;
  const players = (t: string) => vp.valid.some((g) => g.teamId === t);
  const expected: ExpectedItem[] = [
    { key: 'results', label: 'Résultats historiques des deux équipes', present: !!prep.model, weight: 1, severity: 'critical', affects: ['tous les scénarios'] },
    { key: 'players', label: 'Box-scores individuels (points, rebonds, passes, minutes)', present: players(H) && players(A), weight: 0.6, severity: 'warning', affects: ['joueurs'] },
    { key: 'availability', label: 'Rapport de blessures', present: bundle.availability.some((a) => a.teamId === H) && bundle.availability.some((a) => a.teamId === A), weight: 0.4, severity: 'warning', affects: ['joueurs', 'rotations'] },
    { key: 'lineups', label: 'Cinq de départ confirmés', present: [H, A].every((t) => bundle.lineups.some((l) => l.teamId === t && l.confirmed)), weight: 0.2, severity: 'info', affects: ['minutes des joueurs'] },
    { key: 'possessions', label: 'Possessions (pace)', present: vm.valid.some((m) => typeof m.stats?.home?.possessions === 'number'), weight: 0.2, severity: 'info', affects: ['précision des totaux'] },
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
