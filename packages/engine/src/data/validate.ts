import type { PlayerGameRecord, TeamMatchRecord, TennisMatchRecord } from '../core/types.ts';

/**
 * Contrôles de cohérence des données. Les enregistrements invalides sont exclus des calculs
 * (jamais corrigés silencieusement) et chaque exclusion est tracée dans le rapport qualité.
 */

export interface ValidationResult<T> {
  valid: T[];
  excluded: Array<{ id: string; reason: string }>;
}

function isNonNegInt(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0;
}

function validDate(s: string): boolean {
  return typeof s === 'string' && Number.isFinite(Date.parse(s));
}

export function validateTeamMatches(records: TeamMatchRecord[], cutoffIso: string): ValidationResult<TeamMatchRecord> {
  const cutoff = Date.parse(cutoffIso);
  const seen = new Set<string>();
  const valid: TeamMatchRecord[] = [];
  const excluded: Array<{ id: string; reason: string }> = [];
  for (const r of records) {
    const reason = teamMatchIssue(r);
    if (reason) {
      excluded.push({ id: r.id, reason });
      continue;
    }
    if (Date.parse(r.date) >= cutoff) continue; // données postérieures au calcul : ignorées (anti-fuite), non comptées comme erreur
    const key = `${r.date.slice(0, 10)}|${r.homeId}|${r.awayId}`;
    if (seen.has(key)) {
      excluded.push({ id: r.id, reason: 'doublon (même date, mêmes équipes)' });
      continue;
    }
    seen.add(key);
    valid.push(r);
  }
  valid.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return { valid, excluded };
}

function teamMatchIssue(r: TeamMatchRecord): string | null {
  if (!validDate(r.date)) return 'date invalide';
  if (!r.homeId || !r.awayId) return 'équipe manquante';
  if (r.homeId === r.awayId) return 'équipe identique à domicile et à l’extérieur';
  if (!isNonNegInt(r.homeScore) || !isNonNegInt(r.awayScore)) return 'score invalide';
  if (r.homeScoreHT !== undefined || r.awayScoreHT !== undefined) {
    if (!isNonNegInt(r.homeScoreHT) || !isNonNegInt(r.awayScoreHT)) return 'score mi-temps invalide';
    if (r.homeScoreHT > r.homeScore || r.awayScoreHT > r.awayScore) return 'score mi-temps supérieur au score final';
  }
  if (r.sport === 'hockey' && r.decidedIn && r.decidedIn !== 'regulation' && Math.abs(r.homeScore - r.awayScore) !== 1)
    return 'match décidé en prolongation/TAB avec un écart ≠ 1';
  if (r.stats) {
    for (const side of ['home', 'away'] as const) {
      const s = r.stats[side];
      for (const [k, v] of Object.entries(s ?? {})) {
        if (v === undefined) continue;
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return `statistique ${k} invalide`;
      }
      if (s?.shots !== undefined && s?.shots_on_target !== undefined && s.shots_on_target > s.shots)
        return 'tirs cadrés supérieurs aux tirs';
    }
  }
  return null;
}

export function validateTennisMatches(records: TennisMatchRecord[], cutoffIso: string): ValidationResult<TennisMatchRecord> {
  const cutoff = Date.parse(cutoffIso);
  const valid: TennisMatchRecord[] = [];
  const excluded: Array<{ id: string; reason: string }> = [];
  const seen = new Set<string>();
  for (const r of records) {
    let reason: string | null = null;
    if (!validDate(r.date)) reason = 'date invalide';
    else if (!r.winnerId || !r.loserId || r.winnerId === r.loserId) reason = 'joueurs invalides';
    else
      for (const s of [r.winnerStats, r.loserStats]) {
        if (!s) continue;
        if (!isNonNegInt(s.servePoints) || !isNonNegInt(s.firstWon) || !isNonNegInt(s.secondWon)) reason = 'statistiques de service invalides';
        else if (s.firstWon + s.secondWon > s.servePoints) reason = 'points gagnés au service > points joués';
      }
    if (reason) {
      excluded.push({ id: r.id, reason });
      continue;
    }
    if (Date.parse(r.date) >= cutoff) continue;
    const key = `${r.id}`;
    if (seen.has(key)) {
      excluded.push({ id: r.id, reason: 'doublon' });
      continue;
    }
    seen.add(key);
    valid.push(r);
  }
  valid.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return { valid, excluded };
}

export function validatePlayerGames(records: PlayerGameRecord[], cutoffIso: string): ValidationResult<PlayerGameRecord> {
  const cutoff = Date.parse(cutoffIso);
  const valid: PlayerGameRecord[] = [];
  const excluded: Array<{ id: string; reason: string }> = [];
  const seen = new Set<string>();
  for (const r of records) {
    const id = `${r.playerId}@${r.matchId}`;
    let reason: string | null = null;
    if (!validDate(r.date)) reason = 'date invalide';
    else if (!(r.minutes >= 0 && r.minutes <= 130)) reason = 'minutes invalides';
    else
      for (const [k, v] of Object.entries(r.stats)) {
        if (v === undefined) continue;
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
          reason = `statistique ${k} invalide`;
          break;
        }
      }
    if (reason) {
      excluded.push({ id, reason });
      continue;
    }
    if (Date.parse(r.date) >= cutoff) continue;
    if (seen.has(id)) {
      excluded.push({ id, reason: 'doublon' });
      continue;
    }
    seen.add(id);
    valid.push(r);
  }
  valid.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return { valid, excluded };
}
