import {
  SYNTHETIC_SOURCE,
  generateBasketballLeague,
  generateFootballLeague,
  generateHockeyLeague,
  generateTennisTour,
  type Sport,
} from '@sportiq/engine';
import type { Repository } from '../repository.ts';
import type { Db } from '../db.ts';
import { ingest } from './service.ts';
import type { IngestReport } from './types.ts';

/**
 * Jeu de données SYNTHÉTIQUE (démonstration et tests uniquement) : ligues générées par des modèles
 * connus, avec des matchs à venir placés autour de l'instant présent. Étiqueté partout dans l'interface
 * et jamais enregistré dans le registre de calibration. Le rechargement est idempotent (mêmes
 * identifiants) et replace les matchs à venir à des dates futures.
 */
export function seedSynthetic(repo: Repository, now = Date.now()): IngestReport {
  const day = 86_400_000;
  const fb = generateFootballLeague({ seed: 7, nTeams: 16, seasons: 2, start: new Date(now - (365 + 29 * 7 + 6) * day).toISOString() });
  const tn = generateTennisTour({ seed: 9, nPlayers: 24, nMatches: 900, start: new Date(now - (900 * 0.8 + 1) * day).toISOString() });
  const bb = generateBasketballLeague({ seed: 5, nTeams: 12, rounds: 3, start: new Date(now - (12 * 11 * 3 * 0.18 + 1) * day).toISOString() });
  const hk = generateHockeyLeague({ seed: 3, nTeams: 12, rounds: 3, start: new Date(now - (12 * 11 * 3 * 0.2 + 1) * day).toISOString() });
  const parts = (sport: Sport, list: Array<{ id: string; name: string }>) => list.map((t) => ({ ...t, sport }));
  return ingest(repo, {
    source: SYNTHETIC_SOURCE,
    participants: [...parts('football', fb.teams), ...parts('tennis', tn.players), ...parts('basketball', bb.teams), ...parts('hockey', hk.teams)],
    players: [...fb.players, ...bb.players, ...hk.players],
    events: [...fb.fixtures, ...tn.fixtures, ...bb.fixtures, ...hk.fixtures],
    teamMatches: [...fb.matches, ...bb.matches, ...hk.matches],
    tennisMatches: tn.matches,
    playerGames: [...fb.playerGames, ...bb.games, ...hk.games],
    availability: [
      { playerId: fb.players.find((p) => p.teamId === fb.fixtures[0].home.id && p.position === 'FW')!.id, teamId: fb.fixtures[0].home.id, status: 'doubtful', reason: 'synthétique : incertitude test', sourceId: SYNTHETIC_SOURCE.id, reportedAt: new Date(now - day).toISOString() },
    ],
  });
}

/**
 * Mode démonstration (SPORTIQ_DEMO_DATA=synthetic) : recharge le jeu synthétique quand il ne reste
 * plus de match à venir dans les prochaines heures, pour que la démo en ligne reste utilisable.
 * Renvoie true si un rechargement a eu lieu.
 */
export function refreshDemoData(repo: Repository, db: Db, now = Date.now(), minAheadHours = 6): boolean {
  const row = db.prepare("SELECT MAX(start_time) AS last FROM events WHERE source_id = ?").get(SYNTHETIC_SOURCE.id) as { last: string | null } | undefined;
  if (row?.last && Date.parse(row.last) > now + minAheadHours * 3_600_000) return false;
  seedSynthetic(repo, now);
  return true;
}
