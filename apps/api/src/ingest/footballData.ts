import { slugId, toIsoDate, type EventFixture, type OddsQuote, type TeamMatchRecord } from '@sportiq/engine';
import { int, num, parseCsv } from './csv.ts';
import { SOURCES, type IngestPayload } from './types.ts';

/**
 * Adaptateur Football-Data.co.uk (fichiers CSV par saison, ex. mmz4281/2425/E0.csv, et fixtures.csv).
 * Colonnes : https://www.football-data.co.uk/notes.txt
 *  - lignes avec FTHG/FTAG → matchs historiques (+ statistiques HS, HST, HC, HY, HR, HF) ;
 *  - lignes sans résultat → événements à venir ;
 *  - cotes : Bet365 (B365), Pinnacle (PS), moyenne et maximum du marché (Avg, Max).
 * Les heures sont publiées en heure du Royaume-Uni ; elles sont interprétées en UTC (écart ≤ 1 h).
 */

export const FD_DIVISIONS: Record<string, string> = {
  E0: 'Premier League',
  E1: 'Championship',
  E2: 'League One',
  E3: 'League Two',
  SC0: 'Scottish Premiership',
  D1: 'Bundesliga',
  D2: '2. Bundesliga',
  I1: 'Serie A',
  I2: 'Serie B',
  SP1: 'La Liga',
  SP2: 'Segunda División',
  F1: 'Ligue 1',
  F2: 'Ligue 2',
  N1: 'Eredivisie',
  B1: 'Jupiler Pro League',
  P1: 'Primeira Liga',
  T1: 'Süper Lig',
  G1: 'Super League Greece',
};

const BOOKS: Array<{ prefix: string; name: string; ou?: [string, string] }> = [
  { prefix: 'B365', name: 'Bet365', ou: ['B365>2.5', 'B365<2.5'] },
  { prefix: 'PS', name: 'Pinnacle', ou: ['P>2.5', 'P<2.5'] },
  { prefix: 'WH', name: 'William Hill' },
  { prefix: 'Avg', name: 'Moyenne du marché', ou: ['Avg>2.5', 'Avg<2.5'] },
  { prefix: 'Max', name: 'Maximum du marché', ou: ['Max>2.5', 'Max<2.5'] },
];

export function parseFootballData(csv: string, opts: { capturedAt?: string } = {}): IngestPayload {
  const rows = parseCsv(csv);
  const src = SOURCES.footballData;
  const teamMatches: TeamMatchRecord[] = [];
  const events: EventFixture[] = [];
  const odds: OddsQuote[] = [];
  const participants = new Map<string, { id: string; name: string; sport: 'football' }>();
  const warnings: string[] = [];
  const nowIso = opts.capturedAt ?? new Date().toISOString();
  rows.forEach((r, i) => {
    const div = r.Div;
    const date = r.Date ? toIsoDate(r.Date, r.Time) : null;
    if (!div || !date || !r.HomeTeam || !r.AwayTeam) {
      if (Object.values(r).some((v) => v)) warnings.push(`ligne ${i + 2} ignorée (division, date ou équipes manquantes)`);
      return;
    }
    const competition = FD_DIVISIONS[div] ?? div;
    const homeId = slugId('fb', r.HomeTeam);
    const awayId = slugId('fb', r.AwayTeam);
    participants.set(homeId, { id: homeId, name: r.HomeTeam, sport: 'football' });
    participants.set(awayId, { id: awayId, name: r.AwayTeam, sport: 'football' });
    const id = `fd:${div}:${date.slice(0, 10)}:${homeId.slice(3)}-${awayId.slice(3)}`;
    const fthg = int(r.FTHG);
    const ftag = int(r.FTAG);
    const isPlayed = fthg !== undefined && ftag !== undefined;
    const season = seasonOf(date);
    if (isPlayed) {
      const stat = (h: string, a: string) => ({ h: num(r[h]), a: num(r[a]) });
      const s = { shots: stat('HS', 'AS'), shots_on_target: stat('HST', 'AST'), corners: stat('HC', 'AC'), yellow_cards: stat('HY', 'AY'), red_cards: stat('HR', 'AR'), fouls: stat('HF', 'AF') };
      const home: Record<string, number> = {};
      const away: Record<string, number> = {};
      for (const [k, v] of Object.entries(s)) {
        if (v.h !== undefined && v.a !== undefined) {
          home[k] = v.h;
          away[k] = v.a;
        }
      }
      teamMatches.push({
        id,
        sport: 'football',
        competition,
        season,
        date,
        homeId,
        awayId,
        homeScore: fthg,
        awayScore: ftag,
        homeScoreHT: int(r.HTHG),
        awayScoreHT: int(r.HTAG),
        stats: Object.keys(home).length ? { home, away } : undefined,
        sourceId: src.id,
        fetchedAt: nowIso,
      });
    } else {
      events.push({
        id,
        sport: 'football',
        competition,
        season,
        startTime: date,
        home: { id: homeId, name: r.HomeTeam },
        away: { id: awayId, name: r.AwayTeam },
        status: 'scheduled',
        sourceId: src.id,
      });
    }
    // Cotes publiées dans le fichier (pré-match). Pour un match joué, elles servent de référence
    // de marché dans les backtests ; pour un match à venir, ce sont les cotes au moment du fichier.
    const capturedAt = isPlayed ? new Date(Date.parse(date) - 60_000).toISOString() : nowIso;
    for (const b of BOOKS) {
      const h = num(r[`${b.prefix}H`]);
      const d = num(r[`${b.prefix}D`]);
      const a = num(r[`${b.prefix}A`]);
      if (h && d && a && h > 1 && d > 1 && a > 1)
        for (const [selection, o] of [
          ['home', h],
          ['draw', d],
          ['away', a],
        ] as const)
          odds.push({ eventId: id, bookmaker: b.name, market: 'match_result', selection, decimalOdds: o, capturedAt, sourceId: src.id });
      if (b.ou) {
        const over = num(r[b.ou[0]]);
        const under = num(r[b.ou[1]]);
        if (over && under && over > 1 && under > 1) {
          odds.push({ eventId: id, bookmaker: b.name, market: 'total_goals', selection: 'over', line: 2.5, decimalOdds: over, capturedAt, sourceId: src.id });
          odds.push({ eventId: id, bookmaker: b.name, market: 'total_goals', selection: 'under', line: 2.5, decimalOdds: under, capturedAt, sourceId: src.id });
        }
      }
    }
  });
  return { source: src, participants: [...participants.values()], teamMatches, events, odds, warnings };
}

function seasonOf(iso: string): string {
  const d = new Date(iso);
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 6 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
