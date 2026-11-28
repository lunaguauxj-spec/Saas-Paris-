import {
  ENGINE_VERSION,
  nameKey,
  specKey,
  type AvailabilityReport,
  type DataSourceInfo,
  type EventAnalysis,
  type EventDataBundle,
  type EventFixture,
  type EventResult,
  type LineupReport,
  type OddsQuote,
  type Participant,
  type PlayerGameRecord,
  type PlayerInfo,
  type ScenarioSpec,
  type Sport,
  type TeamMatchRecord,
  type TennisMatchRecord,
} from '@sportiq/engine';
import { canonical, sha256, tx, type Db } from './db.ts';

const DAY = 86_400_000;

type Row = Record<string, unknown>;
const j = <T>(r: Row | undefined, k = 'json'): T => JSON.parse(String(r?.[k]));

export class Repository {
  constructor(readonly db: Db) {}

  /* ------------------------------ sources ------------------------------ */

  upsertSource(s: DataSourceInfo): void {
    this.db
      .prepare(
        `INSERT INTO sources (id, name, reliability, kind, license, url) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, reliability=excluded.reliability, kind=excluded.kind, license=excluded.license, url=excluded.url`,
      )
      .run(s.id, s.name, s.reliability, s.kind, s.license ?? null, s.url ?? null);
  }

  markSourceFetch(id: string, status: string, at = new Date().toISOString()): void {
    this.db.prepare('UPDATE sources SET last_fetch_at = ?, last_status = ? WHERE id = ?').run(at, status, id);
  }

  sources(): Array<DataSourceInfo & { lastFetchAt: string | null; lastStatus: string | null }> {
    return (this.db.prepare('SELECT * FROM sources ORDER BY id').all() as Row[]).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      reliability: Number(r.reliability),
      kind: String(r.kind) as DataSourceInfo['kind'],
      license: (r.license as string) ?? undefined,
      url: (r.url as string) ?? undefined,
      lastFetchAt: (r.last_fetch_at as string) ?? null,
      lastStatus: (r.last_status as string) ?? null,
    }));
  }

  /* ------------------------------ entités ------------------------------ */

  upsertParticipant(sport: Sport, p: Participant, aliases: string[] = []): void {
    this.db
      .prepare('INSERT INTO participants (id, sport, name, json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, json=excluded.json')
      .run(p.id, sport, p.name, JSON.stringify(p));
    for (const a of [p.name, ...aliases]) this.addAlias(sport, a, p.id);
  }

  addAlias(sport: Sport, alias: string, participantId: string): void {
    this.db.prepare('INSERT OR IGNORE INTO aliases (alias_key, sport, participant_id) VALUES (?, ?, ?)').run(nameKey(alias), sport, participantId);
  }

  resolveAlias(sport: Sport, name: string): string | null {
    const r = this.db.prepare('SELECT participant_id FROM aliases WHERE alias_key = ? AND sport = ?').get(nameKey(name), sport) as Row | undefined;
    return r ? String(r.participant_id) : null;
  }

  participant(id: string): Participant | null {
    const r = this.db.prepare('SELECT json FROM participants WHERE id = ?').get(id) as Row | undefined;
    return r ? j<Participant>(r) : null;
  }

  upsertPlayer(p: PlayerInfo): void {
    this.db
      .prepare('INSERT INTO players (id, name, team_id, position, json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, team_id=excluded.team_id, position=excluded.position, json=excluded.json')
      .run(p.id, p.name, p.teamId, p.position ?? null, JSON.stringify(p));
  }

  /* ------------------------------ événements & matchs ------------------------------ */

  upsertEvent(e: EventFixture): void {
    this.db
      .prepare(
        `INSERT INTO events (id, sport, competition, start_time, status, home_id, away_id, json, source_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET competition=excluded.competition, start_time=excluded.start_time, status=excluded.status, json=excluded.json, updated_at=excluded.updated_at`,
      )
      .run(e.id, e.sport, e.competition, e.startTime, e.status, e.home.id, e.away.id, JSON.stringify(e), e.sourceId, new Date().toISOString());
  }

  event(id: string): EventFixture | null {
    const r = this.db.prepare('SELECT json FROM events WHERE id = ?').get(id) as Row | undefined;
    if (!r) return null;
    const ev = j<EventFixture>(r);
    const res = this.latestResult(id);
    if (res) ev.result = res;
    return ev;
  }

  events(filter: { sport?: string; status?: string; from?: string; to?: string; q?: string; limit?: number } = {}): EventFixture[] {
    const where: string[] = [];
    const args: string[] = [];
    if (filter.sport) {
      where.push('sport = ?');
      args.push(filter.sport);
    }
    if (filter.status) {
      where.push('status = ?');
      args.push(filter.status);
    }
    if (filter.from) {
      where.push('start_time >= ?');
      args.push(filter.from);
    }
    if (filter.to) {
      where.push('start_time <= ?');
      args.push(filter.to);
    }
    const sql = `SELECT json FROM events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY start_time ASC LIMIT ${Math.min(filter.limit ?? 200, 1000)}`;
    let list = (this.db.prepare(sql).all(...args) as Row[]).map((r) => j<EventFixture>(r));
    if (filter.q) {
      const k = nameKey(filter.q);
      list = list.filter((e) => nameKey(`${e.home.name} ${e.away.name} ${e.competition}`).includes(k));
    }
    return list;
  }

  upsertTeamMatch(m: TeamMatchRecord): void {
    this.db
      .prepare(
        `INSERT INTO team_matches (id, sport, competition, date, home_id, away_id, json, source_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json=excluded.json, date=excluded.date, source_id=excluded.source_id`,
      )
      .run(m.id, m.sport, m.competition, m.date, m.homeId, m.awayId, JSON.stringify(m), m.sourceId);
  }

  upsertTennisMatch(m: TennisMatchRecord): void {
    this.db
      .prepare(
        `INSERT INTO tennis_matches (id, tour, date, winner_id, loser_id, json, source_id) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json=excluded.json, date=excluded.date`,
      )
      .run(m.id, m.tour, m.date, m.winnerId, m.loserId, JSON.stringify(m), m.sourceId);
  }

  upsertPlayerGame(g: PlayerGameRecord): void {
    this.db
      .prepare(
        `INSERT INTO player_games (player_id, match_id, date, team_id, json, source_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id, match_id) DO UPDATE SET json=excluded.json`,
      )
      .run(g.playerId, g.matchId, g.date, g.teamId, JSON.stringify(g), g.sourceId);
  }

  addAvailability(a: AvailabilityReport): void {
    this.db
      .prepare('INSERT INTO availability (player_id, team_id, status, reason, source_id, reported_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(a.playerId, a.teamId, a.status, a.reason ?? null, a.sourceId, a.reportedAt);
  }

  addLineup(eventId: string, l: LineupReport): void {
    this.db.prepare('INSERT INTO lineups (event_id, team_id, json, source_id, reported_at) VALUES (?, ?, ?, ?, ?)').run(eventId, l.teamId, JSON.stringify(l), l.sourceId, l.reportedAt);
  }

  addOdds(q: OddsQuote): void {
    this.db
      .prepare('INSERT INTO odds (event_id, bookmaker, market, selection, line, player_id, decimal_odds, captured_at, source_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(q.eventId, q.bookmaker, q.market, q.selection, q.line ?? null, q.playerId ?? null, q.decimalOdds, q.capturedAt, q.sourceId);
  }

  addResult(eventId: string, r: EventResult): void {
    this.db.prepare('INSERT INTO results (event_id, json, source_id, recorded_at) VALUES (?, ?, ?, ?)').run(eventId, JSON.stringify(r), r.sourceId, r.recordedAt);
    const ev = this.db.prepare('SELECT json FROM events WHERE id = ?').get(eventId) as Row | undefined;
    if (ev) {
      const e = j<EventFixture>(ev);
      e.status = 'finished';
      this.upsertEvent(e);
    }
  }

  latestResult(eventId: string): EventResult | null {
    const r = this.db.prepare('SELECT json FROM results WHERE event_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1').get(eventId) as Row | undefined;
    return r ? j<EventResult>(r) : null;
  }

  counts(): Record<string, number> {
    const c = (t: string) => Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as Row).n);
    return {
      events: c('events'),
      team_matches: c('team_matches'),
      tennis_matches: c('tennis_matches'),
      players: c('players'),
      player_games: c('player_games'),
      availability: c('availability'),
      odds: c('odds'),
      results: c('results'),
      predictions: c('predictions'),
    };
  }

  /* ------------------------------ assemblage des données d'un événement ------------------------------ */

  /**
   * Rassemble toutes les données réelles pertinentes disponibles pour un événement.
   * Seules les données antérieures au début de l'événement sont transmises au moteur.
   */
  bundle(eventId: string, asOf = new Date().toISOString()): EventDataBundle | null {
    const event = this.event(eventId);
    if (!event) return null;
    const start = event.startTime;
    const from3y = new Date(Date.parse(start) - 3 * 365 * DAY).toISOString();
    const from1y = new Date(Date.parse(start) - 365 * DAY).toISOString();
    const teams = [event.home.id, event.away.id];
    let teamMatches: TeamMatchRecord[] = [];
    let tennisMatches: TennisMatchRecord[] = [];
    if (event.sport === 'tennis') {
      const rows = (event.tour
        ? this.db.prepare('SELECT json FROM tennis_matches WHERE tour = ? AND date >= ? AND date < ?').all(event.tour, from3y, start)
        : this.db.prepare('SELECT json FROM tennis_matches WHERE date >= ? AND date < ?').all(from3y, start)) as Row[];
      tennisMatches = rows.map((r) => j<TennisMatchRecord>(r));
    } else {
      const comp = this.db.prepare('SELECT json FROM team_matches WHERE sport = ? AND competition = ? AND date >= ? AND date < ?').all(event.sport, event.competition, from3y, start) as Row[];
      const own = this.db
        .prepare('SELECT json FROM team_matches WHERE sport = ? AND competition <> ? AND (home_id IN (?, ?) OR away_id IN (?, ?)) AND date >= ? AND date < ?')
        .all(event.sport, event.competition, ...teams, ...teams, from1y, start) as Row[];
      teamMatches = [...comp, ...own].map((r) => j<TeamMatchRecord>(r));
    }
    const playerGames = (this.db.prepare('SELECT json FROM player_games WHERE team_id IN (?, ?) AND date >= ? AND date < ?').all(...teams, from1y, start) as Row[]).map((r) => j<PlayerGameRecord>(r));
    const players = (this.db.prepare('SELECT json FROM players WHERE team_id IN (?, ?)').all(...teams) as Row[]).map((r) => j<PlayerInfo>(r));
    const availFrom = new Date(Date.parse(start) - 21 * DAY).toISOString();
    const availability = (this.db
      .prepare('SELECT * FROM availability WHERE (team_id IN (?, ?) OR player_id IN (?, ?)) AND reported_at >= ? AND reported_at <= ? ORDER BY reported_at')
      .all(...teams, ...teams, availFrom, asOf) as Row[]).map((r) => ({
      playerId: String(r.player_id),
      teamId: String(r.team_id),
      status: String(r.status) as AvailabilityReport['status'],
      reason: (r.reason as string) ?? undefined,
      sourceId: String(r.source_id),
      reportedAt: String(r.reported_at),
    }));
    const lineups = (this.db.prepare('SELECT json FROM lineups WHERE event_id = ? AND reported_at <= ?').all(eventId, asOf) as Row[]).map((r) => j<LineupReport>(r));
    const odds = this.odds(eventId, asOf);
    return {
      event,
      asOf,
      teamMatches,
      tennisMatches,
      playerGames,
      players,
      availability,
      lineups,
      odds,
      sources: this.sources(),
    };
  }

  odds(eventId: string, asOf = new Date().toISOString()): OddsQuote[] {
    return (this.db.prepare('SELECT * FROM odds WHERE event_id = ? AND captured_at <= ? ORDER BY captured_at').all(eventId, asOf) as Row[]).map((r) => ({
      eventId: String(r.event_id),
      bookmaker: String(r.bookmaker),
      market: String(r.market),
      selection: String(r.selection),
      line: r.line === null ? undefined : Number(r.line),
      playerId: (r.player_id as string) ?? undefined,
      decimalOdds: Number(r.decimal_odds),
      capturedAt: String(r.captured_at),
      sourceId: String(r.source_id),
    }));
  }

  /* ------------------------------ registre des prévisions ------------------------------ */

  private lastHash(): string {
    const r = this.db.prepare('SELECT hash FROM predictions ORDER BY id DESC LIMIT 1').get() as Row | undefined;
    return r ? String(r.hash) : 'GENESIS';
  }

  /**
   * Enregistre les probabilités d'une analyse pré-match (avant le début de l'événement).
   * Un instantané identique (mêmes entrées, même version de modèle) n'est pas dupliqué.
   */
  recordAnalysis(a: EventAnalysis, inputsHash: string, kind: 'prematch' | 'backtest' = 'prematch'): { recorded: number; snapshotId: string | null; reason?: string } {
    if (a.status !== 'ok') return { recorded: 0, snapshotId: null, reason: 'analyse sans probabilité' };
    if (a.dataReport.syntheticDataPresent) return { recorded: 0, snapshotId: null, reason: 'données synthétiques : jamais enregistrées dans le registre de calibration' };
    if (kind === 'prematch' && Date.parse(a.computedAt) >= Date.parse(a.event.startTime)) return { recorded: 0, snapshotId: null, reason: 'événement déjà commencé' };
    const dup = this.db.prepare('SELECT snapshot_id FROM predictions WHERE event_id = ? AND inputs_hash = ? AND kind = ? LIMIT 1').get(a.eventId, inputsHash, kind) as Row | undefined;
    if (dup) return { recorded: 0, snapshotId: String(dup.snapshot_id), reason: 'instantané identique déjà enregistré' };
    const snapshotId = sha256(`${a.eventId}|${inputsHash}|${a.computedAt}`).slice(0, 16);
    const ins = this.db.prepare(
      `INSERT INTO predictions (snapshot_id, event_id, sport, competition, spec_json, spec_key, market, label, category, model_id, model_version, engine_version,
        probability, interval_low, interval_high, data_quality, confidence, observations, computed_at, event_start, kind, inputs_hash, prev_hash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    let n = 0;
    tx(this.db, () => {
      let prev = this.lastHash();
      for (const e of a.estimates) {
        if (e.status !== 'available' || e.probability === undefined) continue;
        const row = {
          snapshotId,
          eventId: a.eventId,
          sport: a.sport,
          competition: a.event.competition,
          spec: e.spec,
          specKey: specKey(e.spec),
          market: e.spec.market,
          label: e.label,
          category: e.category,
          modelId: e.modelId,
          modelVersion: e.modelVersion,
          engineVersion: ENGINE_VERSION,
          probability: e.probability,
          intervalLow: e.interval?.low ?? null,
          intervalHigh: e.interval?.high ?? null,
          dataQuality: e.dataQuality,
          confidence: e.confidence.score,
          observations: e.observations,
          computedAt: a.computedAt,
          eventStart: a.event.startTime,
          kind,
          inputsHash,
        };
        const hash = sha256(prev + canonical(row));
        ins.run(
          snapshotId,
          row.eventId,
          row.sport,
          row.competition,
          JSON.stringify(row.spec),
          row.specKey,
          row.market,
          row.label,
          row.category,
          row.modelId,
          row.modelVersion,
          row.engineVersion,
          row.probability,
          row.intervalLow,
          row.intervalHigh,
          row.dataQuality,
          row.confidence,
          row.observations,
          row.computedAt,
          row.eventStart,
          row.kind,
          row.inputsHash,
          prev,
          hash,
        );
        prev = hash;
        n++;
      }
    });
    return { recorded: n, snapshotId };
  }

  /** Vérifie l'intégrité de la chaîne de hachage du registre. */
  verifyLedger(): { ok: boolean; checked: number; firstBrokenId: number | null } {
    const rows = this.db.prepare('SELECT * FROM predictions ORDER BY id').all() as Row[];
    let prev = 'GENESIS';
    for (const r of rows) {
      const row = {
        snapshotId: r.snapshot_id,
        eventId: r.event_id,
        sport: r.sport,
        competition: r.competition,
        spec: JSON.parse(String(r.spec_json)),
        specKey: r.spec_key,
        market: r.market,
        label: r.label,
        category: r.category,
        modelId: r.model_id,
        modelVersion: r.model_version,
        engineVersion: r.engine_version,
        probability: r.probability,
        intervalLow: r.interval_low,
        intervalHigh: r.interval_high,
        dataQuality: r.data_quality,
        confidence: r.confidence,
        observations: r.observations,
        computedAt: r.computed_at,
        eventStart: r.event_start,
        kind: r.kind,
        inputsHash: r.inputs_hash,
      };
      if (r.prev_hash !== prev || sha256(prev + canonical(row)) !== r.hash) return { ok: false, checked: rows.length, firstBrokenId: Number(r.id) };
      prev = String(r.hash);
    }
    return { ok: true, checked: rows.length, firstBrokenId: null };
  }

  /** Dernière prévision pré-match par (événement, scénario) — la plus proche du coup d'envoi. */
  latestPredictions(filter: { sport?: string; kind?: string; eventId?: string } = {}) {
    const where = ['p.id IN (SELECT MAX(id) FROM predictions GROUP BY event_id, spec_key, kind)'];
    const args: string[] = [];
    if (filter.sport) {
      where.push('p.sport = ?');
      args.push(filter.sport);
    }
    if (filter.kind) {
      where.push('p.kind = ?');
      args.push(filter.kind);
    }
    if (filter.eventId) {
      where.push('p.event_id = ?');
      args.push(filter.eventId);
    }
    return (this.db.prepare(`SELECT p.* FROM predictions p WHERE ${where.join(' AND ')} ORDER BY p.event_start DESC`).all(...args) as Row[]).map((r) => ({
      id: Number(r.id),
      snapshotId: String(r.snapshot_id),
      eventId: String(r.event_id),
      sport: String(r.sport) as Sport,
      competition: String(r.competition),
      spec: JSON.parse(String(r.spec_json)) as ScenarioSpec,
      market: String(r.market),
      label: String(r.label),
      category: String(r.category),
      modelId: String(r.model_id),
      modelVersion: String(r.model_version),
      probability: Number(r.probability),
      intervalLow: r.interval_low === null ? null : Number(r.interval_low),
      intervalHigh: r.interval_high === null ? null : Number(r.interval_high),
      dataQuality: Number(r.data_quality),
      confidence: Number(r.confidence),
      computedAt: String(r.computed_at),
      eventStart: String(r.event_start),
      kind: String(r.kind),
      hash: String(r.hash),
    }));
  }

  eventSnapshots(eventId: string) {
    return this.db
      .prepare('SELECT snapshot_id, MIN(computed_at) AS computed_at, COUNT(*) AS n, MAX(model_version) AS model_version, kind FROM predictions WHERE event_id = ? GROUP BY snapshot_id ORDER BY computed_at')
      .all(eventId) as Row[];
  }

  logChat(eventId: string | null, question: string, answer: string, mode: string, grounded: boolean): void {
    this.db.prepare('INSERT INTO chat_logs (event_id, question, answer, mode, grounded, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(eventId, question, answer, mode, grounded ? 1 : 0, new Date().toISOString());
  }

  importTx<T>(fn: () => T): T {
    return tx(this.db, fn);
  }
}

/** Empreinte des entrées d'une analyse (sert à dédupliquer les instantanés du registre). */
export function inputsHash(b: EventDataBundle, modelVersion: string): string {
  const latest = (xs: Array<{ date?: string; reportedAt?: string; capturedAt?: string }>) =>
    xs.reduce((m, x) => {
      const d = x.date ?? x.reportedAt ?? x.capturedAt ?? '';
      return d > m ? d : m;
    }, '');
  return sha256(
    canonical({
      event: b.event.id,
      start: b.event.startTime,
      status: b.event.status,
      live: b.event.live ?? null,
      tm: [b.teamMatches.length, latest(b.teamMatches)],
      tn: [b.tennisMatches.length, latest(b.tennisMatches)],
      pg: [b.playerGames.length, latest(b.playerGames)],
      av: b.availability.map((a) => `${a.playerId}:${a.status}:${a.reportedAt}`),
      lu: b.lineups.map((l) => `${l.teamId}:${l.confirmed}:${l.reportedAt}`),
      modelVersion,
      engine: ENGINE_VERSION,
    }),
  );
}
