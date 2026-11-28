import { teamMatchResult, tennisMatchResult, type EventFixture, type Sport } from '@sportiq/engine';
import type { Repository } from '../repository.ts';
import type { IngestPayload, IngestReport } from './types.ts';

const HOURS = 3_600_000;

/** Écrit un lot canonique dans la base, puis rattache les résultats aux événements suivis. */
export function ingest(repo: Repository, p: IngestPayload): IngestReport {
  const warnings = [...(p.warnings ?? [])];
  const counts: Record<string, number> = {};
  const inc = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);
  repo.importTx(() => {
    repo.upsertSource(p.source);
    for (const part of p.participants ?? []) {
      repo.upsertParticipant(part.sport, { id: part.id, name: part.name, shortName: part.shortName, country: part.country }, part.aliases ?? []);
      inc('participants');
    }
    for (const pl of p.players ?? []) {
      repo.upsertPlayer(pl);
      inc('players');
    }
    for (const e of p.events ?? []) {
      repo.upsertEvent(e);
      inc('events');
    }
    for (const m of p.teamMatches ?? []) {
      repo.upsertTeamMatch(m);
      inc('teamMatches');
    }
    for (const m of p.tennisMatches ?? []) {
      repo.upsertTennisMatch(m);
      inc('tennisMatches');
    }
    for (const g of p.playerGames ?? []) {
      repo.upsertPlayerGame(g);
      inc('playerGames');
    }
    for (const a of p.availability ?? []) {
      repo.addAvailability(a);
      inc('availability');
    }
    for (const l of p.lineups ?? []) {
      repo.addLineup(l.eventId, l);
      inc('lineups');
    }
    for (const q of p.odds ?? []) {
      if (!(q.decimalOdds > 1)) {
        warnings.push(`cote invalide ignorée (${q.eventId} ${q.market} ${q.selection})`);
        continue;
      }
      repo.addOdds(q);
      inc('odds');
    }
    for (const r of p.results ?? []) {
      const { eventId, ...res } = r;
      repo.addResult(eventId, res);
      inc('results');
    }
  });
  repo.markSourceFetch(p.source.id, `ok (${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')})`);
  const linked = linkResults(repo, p);
  return { source: p.source.id, counts, resultsLinked: linked, warnings };
}

/** Rattache automatiquement un match joué à l'événement suivi correspondant (mêmes participants, ±36 h). */
function linkResults(repo: Repository, p: IngestPayload): number {
  let n = 0;
  const near = (sport: Sport, date: string, windowH: number) =>
    repo.events({ sport, from: new Date(Date.parse(date) - windowH * HOURS).toISOString(), to: new Date(Date.parse(date) + windowH * HOURS).toISOString(), limit: 1000 });
  const has = (e: EventFixture) => repo.latestResult(e.id) !== null;
  for (const m of p.teamMatches ?? []) {
    for (const e of near(m.sport, m.date, 36)) {
      if (e.home.id === m.homeId && e.away.id === m.awayId && !has(e) && e.id !== m.id) {
        repo.addResult(e.id, teamMatchResult(m));
        n++;
      }
    }
  }
  for (const m of p.tennisMatches ?? []) {
    for (const e of near('tennis', m.date, 96)) {
      const aWon = e.home.id === m.winnerId && e.away.id === m.loserId;
      const bWon = e.home.id === m.loserId && e.away.id === m.winnerId;
      if ((aWon || bWon) && !has(e)) {
        repo.addResult(e.id, tennisMatchResult(m, aWon));
        n++;
      }
    }
  }
  return n;
}
