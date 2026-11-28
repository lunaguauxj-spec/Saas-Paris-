import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Stockage SQLite (module natif node:sqlite, sans dépendance).
 *
 * Le registre `predictions` est en AJOUT SEUL : des déclencheurs SQL interdisent toute
 * modification ou suppression, et une chaîne de hachage (SHA-256) rend toute altération
 * détectable. Une prévision « pré-match » ne peut être insérée qu'avant le début de l'événement.
 */

export const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  reliability REAL NOT NULL,
  kind TEXT NOT NULL,
  license TEXT,
  url TEXT,
  last_fetch_at TEXT,
  last_status TEXT
);

CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  sport TEXT NOT NULL,
  name TEXT NOT NULL,
  json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS aliases (
  alias_key TEXT NOT NULL,
  sport TEXT NOT NULL,
  participant_id TEXT NOT NULL,
  PRIMARY KEY (alias_key, sport)
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  sport TEXT NOT NULL,
  competition TEXT NOT NULL,
  start_time TEXT NOT NULL,
  status TEXT NOT NULL,
  home_id TEXT NOT NULL,
  away_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_time);

CREATE TABLE IF NOT EXISTS team_matches (
  id TEXT PRIMARY KEY,
  sport TEXT NOT NULL,
  competition TEXT NOT NULL,
  date TEXT NOT NULL,
  home_id TEXT NOT NULL,
  away_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tm_comp ON team_matches(sport, competition, date);
CREATE INDEX IF NOT EXISTS idx_tm_home ON team_matches(home_id, date);
CREATE INDEX IF NOT EXISTS idx_tm_away ON team_matches(away_id, date);

CREATE TABLE IF NOT EXISTS tennis_matches (
  id TEXT PRIMARY KEY,
  tour TEXT NOT NULL,
  date TEXT NOT NULL,
  winner_id TEXT NOT NULL,
  loser_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tn ON tennis_matches(tour, date);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  team_id TEXT NOT NULL,
  position TEXT,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);

CREATE TABLE IF NOT EXISTS player_games (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  date TEXT NOT NULL,
  team_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);
CREATE INDEX IF NOT EXISTS idx_pg_team ON player_games(team_id, date);

CREATE TABLE IF NOT EXISTS availability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  source_id TEXT NOT NULL,
  reported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_av_team ON availability(team_id, reported_at);

CREATE TABLE IF NOT EXISTS lineups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL,
  reported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lineups_event ON lineups(event_id);

CREATE TABLE IF NOT EXISTS odds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  bookmaker TEXT NOT NULL,
  market TEXT NOT NULL,
  selection TEXT NOT NULL,
  line REAL,
  player_id TEXT,
  decimal_odds REAL NOT NULL CHECK (decimal_odds > 1),
  captured_at TEXT NOT NULL,
  source_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_odds_event ON odds(event_id, captured_at);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  json TEXT NOT NULL,
  source_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_results_event ON results(event_id, recorded_at);

CREATE TABLE IF NOT EXISTS predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  sport TEXT NOT NULL,
  competition TEXT NOT NULL,
  spec_json TEXT NOT NULL,
  spec_key TEXT NOT NULL,
  market TEXT NOT NULL,
  label TEXT NOT NULL,
  category TEXT NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  engine_version TEXT NOT NULL,
  probability REAL NOT NULL CHECK (probability >= 0 AND probability <= 1),
  interval_low REAL,
  interval_high REAL,
  data_quality INTEGER NOT NULL,
  confidence INTEGER NOT NULL,
  observations INTEGER NOT NULL,
  computed_at TEXT NOT NULL,
  event_start TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('prematch', 'backtest')),
  inputs_hash TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_pred_event ON predictions(event_id, spec_key, computed_at);
CREATE INDEX IF NOT EXISTS idx_pred_kind ON predictions(kind, sport);

CREATE TRIGGER IF NOT EXISTS predictions_no_update BEFORE UPDATE ON predictions
BEGIN SELECT RAISE(ABORT, 'Registre immuable : les prévisions ne peuvent pas être modifiées.'); END;

CREATE TRIGGER IF NOT EXISTS predictions_no_delete BEFORE DELETE ON predictions
BEGIN SELECT RAISE(ABORT, 'Registre immuable : les prévisions ne peuvent pas être supprimées.'); END;

CREATE TRIGGER IF NOT EXISTS predictions_prematch_only BEFORE INSERT ON predictions
WHEN NEW.kind = 'prematch' AND NEW.computed_at >= NEW.event_start
BEGIN SELECT RAISE(ABORT, 'Une prévision pré-match doit être calculée avant le début de l’événement.'); END;

CREATE TRIGGER IF NOT EXISTS results_no_update BEFORE UPDATE ON results
BEGIN SELECT RAISE(ABORT, 'Résultats en ajout seul : publier une correction comme nouvel enregistrement.'); END;

CREATE TABLE IF NOT EXISTS backtest_runs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  sport TEXT NOT NULL,
  competition TEXT NOT NULL,
  synthetic INTEGER NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  n INTEGER NOT NULL,
  params TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backtest_rows (
  run_id TEXT NOT NULL REFERENCES backtest_runs(id),
  event_id TEXT NOT NULL,
  date TEXT NOT NULL,
  market TEXT NOT NULL,
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  spec_json TEXT NOT NULL,
  probability REAL NOT NULL,
  outcome INTEGER NOT NULL,
  market_probability REAL
);
CREATE INDEX IF NOT EXISTS idx_bt_run ON backtest_rows(run_id);

CREATE TABLE IF NOT EXISTS chat_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  mode TEXT NOT NULL,
  grounded INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`;

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  return db;
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Sérialisation canonique (clés triées) pour un hachage stable. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
