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

/* ------------------------------ comptes, abonnements, quotas ------------------------------ */

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  stripe_customer_id TEXT UNIQUE,
  prefs TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  success INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_key ON login_attempts(key, created_at);

-- Abonnements Stripe (synchronisés par webhooks : le frontend ne peut jamais les modifier)
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  plan TEXT NOT NULL CHECK (plan IN ('starter', 'pro')),
  status TEXT NOT NULL,
  price_id TEXT NOT NULL,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  canceled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_id);

-- Achats Lifetime (paiement unique)
CREATE TABLE IF NOT EXISTS lifetime_purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  checkout_session_id TEXT UNIQUE,
  payment_intent_id TEXT,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lifetime_user ON lifetime_purchases(user_id);

-- Attributions manuelles par l'opérateur (CLI serveur uniquement), tracées
CREATE TABLE IF NOT EXISTS plan_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  plan TEXT NOT NULL CHECK (plan IN ('starter', 'pro', 'lifetime')),
  reason TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  description TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  invoice_url TEXT,
  invoice_pdf TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at);

-- Idempotence des webhooks Stripe
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed INTEGER NOT NULL,
  error TEXT
);

-- Journal des consommations (quotas). Les crédits « consumed » sont la seule base de calcul.
CREATE TABLE IF NOT EXISTS usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('analysis', 'ai_message')),
  ref TEXT NOT NULL,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('consumed', 'free_repeat', 'denied_quota', 'denied_plan', 'not_charged_failure', 'not_charged_no_result')),
  plan TEXT NOT NULL,
  created_at TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_usage_user_day ON usage_events(user_id, kind, day_key, outcome);
CREATE INDEX IF NOT EXISTS idx_usage_user_month ON usage_events(user_id, kind, month_key, outcome);
-- Une analyse donnée ne consomme qu'un crédit par jour (actualiser ou rouvrir ne recompte pas)
CREATE UNIQUE INDEX IF NOT EXISTS uq_usage_analysis ON usage_events(user_id, ref, day_key) WHERE kind = 'analysis' AND outcome = 'consumed';

CREATE TRIGGER IF NOT EXISTS usage_no_update BEFORE UPDATE ON usage_events
BEGIN SELECT RAISE(ABORT, 'Journal de consommation en ajout seul.'); END;
CREATE TRIGGER IF NOT EXISTS usage_no_delete BEFORE DELETE ON usage_events
BEGIN SELECT RAISE(ABORT, 'Journal de consommation en ajout seul.'); END;

CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'team', 'player', 'sport')),
  ref TEXT NOT NULL,
  label TEXT NOT NULL,
  sport TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, kind, ref)
);

CREATE TABLE IF NOT EXISTS user_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  viewed_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  UNIQUE (user_id, event_id, day_key)
);
CREATE INDEX IF NOT EXISTS idx_history_user ON user_history(user_id, viewed_at);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  event_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conv_user ON conversations(user_id, updated_at);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  meta TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_convmsg ON conversation_messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('probability_threshold', 'favorite_team_match')),
  event_id TEXT,
  team_id TEXT,
  spec_json TEXT,
  label TEXT NOT NULL,
  threshold REAL,
  direction TEXT CHECK (direction IN ('above', 'below')),
  active INTEGER NOT NULL DEFAULT 1,
  last_value REAL,
  last_triggered_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at);

-- Réinitialisation du mot de passe : seule l'empreinte du jeton est stockée ; usage unique, 1 h
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_resets_user ON password_resets(user_id, created_at);

-- Preuves de consentement (CGU/CGV, renonciation au droit de rétractation) : texte exact et version, immuables
CREATE TABLE IF NOT EXISTS consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('terms', 'withdrawal_waiver')),
  version TEXT NOT NULL,
  text TEXT NOT NULL,
  context TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consents_user ON consents(user_id, kind, created_at);
CREATE TRIGGER IF NOT EXISTS consents_no_update BEFORE UPDATE ON consents
BEGIN SELECT RAISE(ABORT, 'consents are immutable'); END;
CREATE TRIGGER IF NOT EXISTS consents_no_delete BEFORE DELETE ON consents
BEGIN SELECT RAISE(ABORT, 'consents are immutable'); END;

-- Confirmations de commande envoyées par e-mail (une seule par session de paiement)
CREATE TABLE IF NOT EXISTS purchase_confirmations (
  checkout_session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
`;

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Évolutions de schéma pour les bases existantes (CREATE TABLE IF NOT EXISTS n'ajoute pas de colonne). */
function migrate(db: Db): void {
  const cols = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols('users').includes('deleted_at')) db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');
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
