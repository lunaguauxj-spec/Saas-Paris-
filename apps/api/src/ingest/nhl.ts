import type { EventFixture, PlayerGameRecord, PlayerInfo, TeamMatchRecord } from '@sportiq/engine';
import { SOURCES, type IngestPayload } from './types.ts';

/**
 * Adaptateur de l'API publique LNH (api-web.nhle.com) : calendrier, scores, feuilles de match.
 * Analyse défensive : un champ absent n'est jamais complété par une valeur inventée ; la ligne
 * correspondante est ignorée et signalée dans les avertissements.
 */

const BASE = 'https://api-web.nhle.com/v1';

interface NhlTeam {
  id: number;
  abbrev?: string;
  name?: { default?: string };
  commonName?: { default?: string };
  placeName?: { default?: string };
  score?: number;
  sog?: number;
}
interface NhlGame {
  id: number;
  gameType?: number;
  startTimeUTC?: string;
  gameState?: string;
  homeTeam: NhlTeam;
  awayTeam: NhlTeam;
  gameOutcome?: { lastPeriodType?: string };
  period?: number;
  clock?: { timeRemaining?: string };
}
interface NhlSkater {
  playerId: number;
  name?: { default?: string };
  position?: string;
  goals?: number;
  assists?: number;
  sog?: number;
  shots?: number;
  toi?: string;
}
interface NhlGoalie {
  playerId: number;
  name?: { default?: string };
  toi?: string;
  saves?: number;
  shotsAgainst?: number;
  goalsAgainst?: number;
  saveShotsAgainst?: string;
  starter?: boolean;
}

const teamName = (t: NhlTeam) => t.name?.default ?? ([t.placeName?.default, t.commonName?.default].filter(Boolean).join(' ') || t.abbrev || String(t.id));
const teamId = (t: NhlTeam) => `hk:nhl:${t.abbrev ?? t.id}`;
const toiMinutes = (toi?: string) => {
  if (!toi) return undefined;
  const [m, s] = toi.split(':').map(Number);
  return Number.isFinite(m) && Number.isFinite(s) ? m + s / 60 : undefined;
};

export function mapNhlScores(games: NhlGame[]): IngestPayload {
  const events: EventFixture[] = [];
  const teamMatches: TeamMatchRecord[] = [];
  const participants: IngestPayload['participants'] = [];
  const warnings: string[] = [];
  for (const g of games) {
    if (!g.startTimeUTC || !g.homeTeam || !g.awayTeam) {
      warnings.push(`match ${g.id} ignoré (horaire ou équipes manquants)`);
      continue;
    }
    if (g.gameType !== undefined && g.gameType !== 2 && g.gameType !== 3) continue; // présaison exclue
    const h = g.homeTeam;
    const a = g.awayTeam;
    participants.push({ id: teamId(h), name: teamName(h), sport: 'hockey', aliases: [h.abbrev ?? ''].filter(Boolean) });
    participants.push({ id: teamId(a), name: teamName(a), sport: 'hockey', aliases: [a.abbrev ?? ''].filter(Boolean) });
    const id = `nhl:${g.id}`;
    const finished = g.gameState === 'FINAL' || g.gameState === 'OFF';
    const live = g.gameState === 'LIVE' || g.gameState === 'CRIT';
    events.push({
      id,
      sport: 'hockey',
      competition: 'NHL',
      startTime: new Date(g.startTimeUTC).toISOString(),
      home: { id: teamId(h), name: teamName(h) },
      away: { id: teamId(a), name: teamName(a) },
      status: finished ? 'finished' : live ? 'live' : 'scheduled',
      overtimeFormat: g.gameType === 3 ? 'playoff' : 'regular_season',
      live:
        live && h.score !== undefined && a.score !== undefined
          ? { updatedAt: new Date().toISOString(), homeScore: h.score, awayScore: a.score, period: String(g.period ?? ''), sourceId: SOURCES.nhl.id }
          : undefined,
      sourceId: SOURCES.nhl.id,
    });
    if (finished) {
      if (h.score === undefined || a.score === undefined) {
        warnings.push(`match ${g.id} terminé sans score publié — ignoré`);
        continue;
      }
      const lp = g.gameOutcome?.lastPeriodType;
      teamMatches.push({
        id: `nhlm:${g.id}`,
        sport: 'hockey',
        competition: 'NHL',
        date: new Date(g.startTimeUTC).toISOString(),
        homeId: teamId(h),
        awayId: teamId(a),
        homeScore: h.score,
        awayScore: a.score,
        decidedIn: lp === 'OT' ? 'overtime' : lp === 'SO' ? 'shootout' : lp === 'REG' ? 'regulation' : undefined,
        stats: h.sog !== undefined && a.sog !== undefined ? { home: { shots_on_goal: h.sog }, away: { shots_on_goal: a.sog } } : undefined,
        sourceId: SOURCES.nhl.id,
        fetchedAt: new Date().toISOString(),
      });
    }
  }
  return { source: SOURCES.nhl, events, teamMatches, participants, warnings };
}

export function mapNhlBoxscore(gameId: number, date: string, homeAbbrev: string, awayAbbrev: string, box: unknown): IngestPayload {
  const players: PlayerInfo[] = [];
  const games: PlayerGameRecord[] = [];
  const warnings: string[] = [];
  const stats = (box as { playerByGameStats?: Record<string, { forwards?: NhlSkater[]; defense?: NhlSkater[]; goalies?: NhlGoalie[] }> })?.playerByGameStats;
  if (!stats) return { source: SOURCES.nhl, warnings: [`feuille de match ${gameId} sans statistiques joueurs`] };
  for (const [side, abbrev, oppAbbrev] of [
    ['homeTeam', homeAbbrev, awayAbbrev],
    ['awayTeam', awayAbbrev, homeAbbrev],
  ] as const) {
    const t = stats[side];
    if (!t) continue;
    const tid = `hk:nhl:${abbrev}`;
    const oid = `hk:nhl:${oppAbbrev}`;
    for (const sk of [...(t.forwards ?? []), ...(t.defense ?? [])]) {
      const minutes = toiMinutes(sk.toi);
      if (minutes === undefined) {
        warnings.push(`joueur ${sk.playerId} sans temps de glace (match ${gameId})`);
        continue;
      }
      const pid = `hk:nhl:p${sk.playerId}`;
      players.push({ id: pid, name: sk.name?.default ?? pid, teamId: tid, position: sk.position });
      const shots = sk.sog ?? sk.shots;
      games.push({
        playerId: pid,
        matchId: `nhlm:${gameId}`,
        date,
        teamId: tid,
        opponentId: oid,
        home: side === 'homeTeam',
        minutes,
        stats: {
          ...(sk.goals !== undefined ? { goals: sk.goals } : {}),
          ...(sk.assists !== undefined ? { assists: sk.assists } : {}),
          ...(shots !== undefined ? { shots } : {}),
        },
        sourceId: SOURCES.nhl.id,
      });
    }
    for (const gk of t.goalies ?? []) {
      const minutes = toiMinutes(gk.toi);
      if (!minutes) continue;
      const pid = `hk:nhl:p${gk.playerId}`;
      let saves = gk.saves;
      let sa = gk.shotsAgainst;
      if ((saves === undefined || sa === undefined) && gk.saveShotsAgainst) {
        const [s, t2] = gk.saveShotsAgainst.split('/').map(Number);
        if (Number.isFinite(s) && Number.isFinite(t2)) {
          saves = s;
          sa = t2;
        }
      }
      players.push({ id: pid, name: gk.name?.default ?? pid, teamId: tid, position: 'G' });
      games.push({
        playerId: pid,
        matchId: `nhlm:${gameId}`,
        date,
        teamId: tid,
        opponentId: oid,
        home: side === 'homeTeam',
        minutes,
        started: gk.starter,
        stats: {
          ...(saves !== undefined ? { saves } : {}),
          ...(sa !== undefined ? { shots_against: sa } : {}),
          ...(gk.goalsAgainst !== undefined ? { goals_against: gk.goalsAgainst } : {}),
        },
        sourceId: SOURCES.nhl.id,
      });
    }
  }
  return { source: SOURCES.nhl, players, playerGames: games, warnings };
}

export async function fetchNhlScores(dateYmd: string): Promise<NhlGame[]> {
  const res = await fetch(`${BASE}/score/${dateYmd}`);
  if (!res.ok) throw new Error(`API LNH : HTTP ${res.status}`);
  const body = (await res.json()) as { games?: NhlGame[] };
  return body.games ?? [];
}

export async function fetchNhlBoxscore(gameId: number): Promise<unknown> {
  const res = await fetch(`${BASE}/gamecenter/${gameId}/boxscore`);
  if (!res.ok) throw new Error(`API LNH (boxscore ${gameId}) : HTTP ${res.status}`);
  return res.json();
}
