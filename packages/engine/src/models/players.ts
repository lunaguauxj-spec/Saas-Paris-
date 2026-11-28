import type {
  AvailabilityReport,
  LineupReport,
  PlayerGameRecord,
  PlayerInfo,
  PlayerStatKey,
  TeamMatchRecord,
} from '../core/types.ts';
import { DAY_MS, decayWeight } from '../math/stats.ts';
import { normalCdf } from '../math/special.ts';

/**
 * Outils communs aux modèles individuels (football, hockey, basket) :
 * historique du joueur, temps de jeu attendu, statut de disponibilité, indice de forme.
 */

export type PlayerStatus = 'available' | 'out' | 'doubtful' | 'suspended' | 'unknown';

export interface PlayerContext {
  info: PlayerInfo;
  games: PlayerGameRecord[]; // du plus récent au plus ancien
  weights: number[];
  status: PlayerStatus;
  statusReason?: string;
  lineup: 'starter' | 'bench' | 'not_in_squad' | 'unknown';
  lineupConfirmed: boolean;
  totalMinutes: number;
  weightedMinutes: number;
  /** Apparitions sur les N derniers matchs de l'équipe. */
  recentAppearances: number;
  recentTeamMatches: number;
  /** Minutes attendues pour le match (null si non estimable). */
  expectedMinutes: number | null;
  lastGameDate: string | null;
}

export function availabilityStatus(playerId: string, reports: AvailabilityReport[]): { status: PlayerStatus; reason?: string } {
  const r = reports
    .filter((a) => a.playerId === playerId)
    .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt))[0];
  if (!r) return { status: 'unknown' };
  return { status: r.status, reason: r.reason };
}

export function lineupStatus(playerId: string, teamId: string, lineups: LineupReport[]) {
  const l = lineups.filter((x) => x.teamId === teamId).sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt))[0];
  if (!l) return { lineup: 'unknown' as const, confirmed: false };
  if (l.starters.includes(playerId)) return { lineup: 'starter' as const, confirmed: l.confirmed };
  if (l.bench?.includes(playerId)) return { lineup: 'bench' as const, confirmed: l.confirmed };
  return { lineup: (l.confirmed ? 'not_in_squad' : 'unknown') as 'not_in_squad' | 'unknown', confirmed: l.confirmed };
}

export interface PlayerContextOptions {
  cutoff: string;
  windowDays: number;
  halfLifeDays: number;
  recentTeamMatchesN: number;
  /** Minutes réglementaires d'un match (90 football, 60 hockey, 48 NBA). */
  fullGame: number;
  typicalSubMinutes: number;
}

export function buildPlayerContexts(
  teamId: string,
  players: PlayerInfo[],
  games: PlayerGameRecord[],
  teamMatches: TeamMatchRecord[],
  availability: AvailabilityReport[],
  lineups: LineupReport[],
  o: PlayerContextOptions,
): PlayerContext[] {
  const cutoff = Date.parse(o.cutoff);
  const recentTeam = teamMatches
    .filter((m) => (m.homeId === teamId || m.awayId === teamId) && Date.parse(m.date) < cutoff)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, o.recentTeamMatchesN);
  const recentIds = new Set(recentTeam.map((m) => m.id));
  const byPlayer = new Map<string, PlayerGameRecord[]>();
  for (const g of games) {
    if (g.teamId !== teamId) continue;
    const d = Date.parse(g.date);
    if (d >= cutoff || cutoff - d > o.windowDays * DAY_MS) continue;
    const list = byPlayer.get(g.playerId) ?? [];
    list.push(g);
    byPlayer.set(g.playerId, list);
  }
  const infoById = new Map(players.map((p) => [p.id, p]));
  const out: PlayerContext[] = [];
  for (const [pid, list] of byPlayer) {
    list.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    const info = infoById.get(pid) ?? { id: pid, name: pid, teamId };
    const weights = list.map((g) => decayWeight((cutoff - Date.parse(g.date)) / DAY_MS, o.halfLifeDays));
    const totalMinutes = list.reduce((s, g) => s + g.minutes, 0);
    const weightedMinutes = list.reduce((s, g, i) => s + g.minutes * weights[i], 0);
    const recent = list.filter((g) => recentIds.has(g.matchId) && g.minutes > 0);
    const { status, reason } = availabilityStatus(pid, availability);
    const lu = lineupStatus(pid, teamId, lineups);
    const ctx: PlayerContext = {
      info,
      games: list,
      weights,
      status,
      statusReason: reason,
      lineup: lu.lineup,
      lineupConfirmed: lu.confirmed,
      totalMinutes,
      weightedMinutes,
      recentAppearances: recent.length,
      recentTeamMatches: recentTeam.length,
      expectedMinutes: null,
      lastGameDate: list[0]?.date ?? null,
    };
    ctx.expectedMinutes = expectedMinutes(ctx, recentIds, o);
    out.push(ctx);
  }
  return out;
}

/**
 * Temps de jeu attendu :
 *  - composition officielle : moyenne des titularisations (titulaire) ou des entrées (remplaçant) ;
 *  - sinon : moyenne des minutes sur les N derniers matchs de l'équipe (0 si non utilisé),
 *    ce qui intègre la rotation ; un joueur incertain voit ses minutes pondérées par 0,5.
 */
function expectedMinutes(ctx: PlayerContext, recentIds: Set<string>, o: PlayerContextOptions): number | null {
  if (ctx.status === 'out' || ctx.status === 'suspended') return 0;
  if (ctx.lineup === 'not_in_squad') return 0;
  const starts = ctx.games.filter((g) => g.started === true && g.minutes > 0).slice(0, 10);
  const subs = ctx.games.filter((g) => g.started === false && g.minutes > 0).slice(0, 10);
  const avg = (gs: PlayerGameRecord[]) => (gs.length ? gs.reduce((s, g) => s + g.minutes, 0) / gs.length : null);
  let m: number | null;
  if (ctx.lineup === 'starter') m = avg(starts) ?? avg(ctx.games.slice(0, 10)) ?? o.fullGame * 0.85;
  else if (ctx.lineup === 'bench') m = (avg(subs) ?? o.typicalSubMinutes) * 0.6;
  else {
    if (ctx.recentTeamMatches === 0) return null;
    let s = 0;
    for (const g of ctx.games) if (recentIds.has(g.matchId)) s += g.minutes;
    m = s / ctx.recentTeamMatches;
  }
  if (ctx.status === 'doubtful') m = (m ?? 0) * 0.5;
  return m;
}

/** Somme pondérée d'une statistique et des minutes (exposition). */
export function weightedTotals(ctx: PlayerContext, key: PlayerStatKey) {
  let s = 0;
  let m = 0;
  let covered = 0;
  for (let i = 0; i < ctx.games.length; i++) {
    const g = ctx.games[i];
    const v = g.stats[key];
    if (typeof v !== 'number') continue;
    s += ctx.weights[i] * v;
    m += ctx.weights[i] * g.minutes;
    covered++;
  }
  return { value: s, minutes: m, coverage: ctx.games.length ? covered / ctx.games.length : 0 };
}

/**
 * Indice de forme 0–100 : compare la production par minute des 5 derniers matchs à la
 * production de référence (fenêtre complète) ; 50 = conforme, >50 = au-dessus. Basé sur un
 * test de Poisson approximé (z-score) pour éviter de sur-réagir aux petits échantillons.
 */
export function playerFormIndex(ctx: PlayerContext, keys: PlayerStatKey[]): number | null {
  const recent = ctx.games.slice(0, 5);
  const recentMin = recent.reduce((s, g) => s + g.minutes, 0);
  if (recentMin < 60 || ctx.totalMinutes < 300) return null;
  let recentVal = 0;
  let totalVal = 0;
  for (const k of keys) {
    for (const g of recent) recentVal += g.stats[k] ?? 0;
    for (const g of ctx.games) totalVal += g.stats[k] ?? 0;
  }
  const rate = totalVal / ctx.totalMinutes;
  const expected = rate * recentMin;
  const z = (recentVal - expected) / Math.sqrt(Math.max(expected, 0.5));
  return Math.round(100 * normalCdf(z / 1.5));
}
