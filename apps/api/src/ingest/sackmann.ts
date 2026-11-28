import type { Surface, TennisMatchRecord, TennisServeStats } from '@sportiq/engine';
import { int, parseCsv } from './csv.ts';
import { SOURCES, type IngestPayload } from './types.ts';

/**
 * Adaptateur des fichiers de Jeff Sackmann (tennis_atp/atp_matches_YYYY.csv, tennis_wta/...).
 * Licence CC BY-NC-SA 4.0 : usage non commercial — à remplacer par une source licenciée en production.
 * La date fournie est celle du début du tournoi : un décalage par tour est ajouté pour l'ordre chronologique.
 */

const ROUND_OFFSET: Record<string, number> = { R128: 0, R64: 1, R32: 2, R16: 3, QF: 4, SF: 5, F: 6, RR: 2, BR: 5, ER: 0, Q1: -3, Q2: -2, Q3: -1 };

const SURFACES: Record<string, Surface> = { hard: 'hard', clay: 'clay', grass: 'grass', carpet: 'carpet' };

export function parseSackmann(csv: string, tour: 'ATP' | 'WTA' = 'ATP'): IngestPayload {
  const rows = parseCsv(csv);
  const src = SOURCES.sackmann;
  const out: TennisMatchRecord[] = [];
  const participants = new Map<string, { id: string; name: string; sport: 'tennis'; country?: string }>();
  const warnings: string[] = [];
  const prefix = tour.toLowerCase();
  rows.forEach((r, i) => {
    const d = /^(\d{4})(\d{2})(\d{2})$/.exec(r.tourney_date ?? '');
    const surface = SURFACES[(r.surface ?? '').toLowerCase()];
    if (!d || !r.winner_id || !r.loser_id || !surface) {
      warnings.push(`ligne ${i + 2} ignorée (date, joueurs ou surface manquants)`);
      return;
    }
    const base = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), 12);
    const date = new Date(base + (ROUND_OFFSET[r.round] ?? 0) * 86_400_000).toISOString();
    const wId = `tn:${prefix}:${r.winner_id}`;
    const lId = `tn:${prefix}:${r.loser_id}`;
    participants.set(wId, { id: wId, name: r.winner_name, sport: 'tennis', country: r.winner_ioc || undefined });
    participants.set(lId, { id: lId, name: r.loser_name, sport: 'tennis', country: r.loser_ioc || undefined });
    const stats = (p: 'w' | 'l'): TennisServeStats | undefined => {
      const svpt = int(r[`${p}_svpt`]);
      const fw = int(r[`${p}_1stWon`]);
      const sw = int(r[`${p}_2ndWon`]);
      if (svpt === undefined || fw === undefined || sw === undefined || svpt <= 0) return undefined;
      return {
        servePoints: svpt,
        firstIn: int(r[`${p}_1stIn`]),
        firstWon: fw,
        secondWon: sw,
        serviceGames: int(r[`${p}_SvGms`]),
        breakPointsSaved: int(r[`${p}_bpSaved`]),
        breakPointsFaced: int(r[`${p}_bpFaced`]),
        aces: int(r[`${p}_ace`]),
        doubleFaults: int(r[`${p}_df`]),
      };
    };
    const score = r.score ?? '';
    out.push({
      id: `sk:${prefix}:${r.tourney_id}-${r.match_num}`,
      tour,
      tournament: r.tourney_name,
      date,
      surface,
      bestOf: r.best_of === '5' ? 5 : 3,
      round: r.round,
      winnerId: wId,
      loserId: lId,
      score,
      winnerStats: stats('w'),
      loserStats: stats('l'),
      retired: /RET|W\/O|DEF|ABD/i.test(score),
      sourceId: src.id,
    });
  });
  return { source: src, participants: [...participants.values()], tennisMatches: out, warnings };
}
