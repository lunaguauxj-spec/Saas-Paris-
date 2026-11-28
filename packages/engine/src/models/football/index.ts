import type { EventDataBundle } from '../../core/types.ts';
import { validatePlayerGames, validateTeamMatches } from '../../data/validate.ts';
import { headToHead } from '../../data/windows.ts';
import type { ExpectedItem } from '../../data/quality.ts';
import { DAY_MS } from '../../math/stats.ts';
import type { PreparedSport } from '../prepared.ts';
import { FOOTBALL_DEFAULTS, prepareFootball, type FootballConfig } from './model.ts';

export function prepareFootballSport(bundle: EventDataBundle, cfg: FootballConfig = FOOTBALL_DEFAULTS): PreparedSport {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const vm = validateTeamMatches(bundle.teamMatches.filter((m) => m.sport === 'football'), cutoff);
  const vp = validatePlayerGames(bundle.playerGames, cutoff);
  const cleanBundle: EventDataBundle = { ...bundle, playerGames: vp.valid };
  const prep = prepareFootball(cleanBundle, vm.valid, cfg);
  const matches = vm.valid;
  const homeId = ev.home.id;
  const awayId = ev.away.id;
  const teamMs = matches.filter((m) => [m.homeId, m.awayId].some((t) => t === homeId || t === awayId));
  const coverage = (pred: (m: (typeof matches)[number]) => boolean) => (teamMs.length ? teamMs.filter(pred).length / teamMs.length : 0);
  const has = (k: 'corners' | 'shots' | 'yellow_cards' | 'xg') => coverage((m) => typeof m.stats?.home?.[k] === 'number' && typeof m.stats?.away?.[k] === 'number') >= 0.5;
  const playersHome = vp.valid.some((g) => g.teamId === homeId);
  const playersAway = vp.valid.some((g) => g.teamId === awayId);
  const avail = (t: string) => bundle.availability.some((a) => a.teamId === t);
  const lineup = (t: string) => bundle.lineups.some((l) => l.teamId === t && l.confirmed);
  const expected: ExpectedItem[] = [
    { key: 'results', label: 'Résultats historiques des deux équipes', present: !!prep.model, weight: 1, severity: 'critical', affects: ['tous les scénarios'] },
    { key: 'half_time', label: 'Scores à la mi-temps', present: coverage((m) => m.homeScoreHT !== undefined) >= 0.5, weight: 0.3, severity: 'warning', affects: ['mi-temps'] },
    { key: 'shots', label: 'Tirs / tirs cadrés par match', present: has('shots'), weight: 0.3, severity: 'warning', affects: ['tirs', 'tirs joueurs'] },
    { key: 'corners', label: 'Corners par match', present: has('corners'), weight: 0.3, severity: 'warning', affects: ['corners'] },
    { key: 'cards', label: 'Cartons par match', present: has('yellow_cards'), weight: 0.3, severity: 'warning', affects: ['cartons'] },
    { key: 'xg', label: 'Expected goals (xG)', present: has('xg'), weight: 0.2, severity: 'info', affects: ['précision des parts de buts joueurs'] },
    { key: 'players', label: 'Statistiques individuelles des joueurs', present: playersHome && playersAway, weight: 0.5, severity: 'warning', affects: ['joueurs', 'impact des absences'] },
    { key: 'availability', label: 'Blessures / suspensions / absences', present: avail(homeId) && avail(awayId), weight: 0.4, severity: 'warning', affects: ['absences', 'joueurs'] },
    { key: 'lineups', label: 'Compositions officielles', present: lineup(homeId) && lineup(awayId), weight: 0.2, severity: 'info', affects: ['joueurs', 'temps de jeu'] },
    { key: 'referee', label: 'Arbitre désigné et historique', present: false, weight: 0.1, severity: 'info', affects: ['cartons'] },
    { key: 'odds', label: 'Cotes de marché (source autorisée)', present: bundle.odds.length > 0, weight: 0.1, severity: 'info', affects: ['comparaison avec les cotes'] },
  ];
  const lastDate = (t: string) => {
    const ds = matches.filter((m) => m.homeId === t || m.awayId === t).map((m) => Date.parse(m.date));
    return ds.length ? Math.max(...ds) : NaN;
  };
  const latest = Math.max(lastDate(homeId), lastDate(awayId));
  const h2h = headToHead(homeId, awayId, matches);
  if (prep.model) h2h.usedInModel = prep.model.h2hUsed();
  h2h.note = h2h.matches
    ? h2h.usedInModel
      ? 'Intégré au modèle comme résidu fortement rétréci (influence limitée, statistiquement peu prédictif seul).'
      : 'Non intégré au modèle.'
    : h2h.note;
  const sourceIds = new Set<string>([...matches.map((m) => m.sourceId), ...vp.valid.map((g) => g.sourceId), ev.sourceId]);
  return {
    model: prep.model,
    reason: prep.reason,
    h2h,
    quality: {
      expected,
      stalenessDays: [homeId, awayId].map((t) => (Date.parse(cutoff) - lastDate(t)) / DAY_MS),
      sampleSizes: [prep.counts.home, prep.counts.away],
      targetSample: 30,
      totalRecords: bundle.teamMatches.length + bundle.playerGames.length,
      excludedRecords: vm.excluded.length + vp.excluded.length,
      issues: [...vm.excluded, ...vp.excluded].slice(0, 20).map((e) => `${e.id} : ${e.reason}`),
      sources: bundle.sources.filter((s) => sourceIds.has(s.id)),
      observations: {
        matchs_competition: prep.counts.league,
        [`matchs_${ev.home.name}`]: prep.counts.home,
        [`matchs_${ev.away.name}`]: prep.counts.away,
        confrontations_directes: h2h.matches,
        lignes_joueurs: vp.valid.filter((g) => g.teamId === homeId || g.teamId === awayId).length,
      },
      latestDataAt: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    },
  };
}
