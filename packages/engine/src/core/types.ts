/**
 * Types de domaine du SportIQ Probability Engine.
 *
 * Principe : le moteur est pur. Il reçoit un `EventDataBundle` (toutes les données réelles
 * disponibles pour un événement, assemblées par la couche d'ingestion) et produit une
 * `EventAnalysis`. Il ne va jamais chercher de données lui-même et n'invente rien :
 * une donnée absente est signalée comme manquante.
 */

export type Sport = 'football' | 'tennis' | 'basketball' | 'hockey';

export const SPORTS: Sport[] = ['football', 'tennis', 'basketball', 'hockey'];

export interface DataSourceInfo {
  id: string;
  name: string;
  /** Fiabilité estimée de la source, 0..1 (configurée par l'opérateur). */
  reliability: number;
  kind: 'official' | 'licensed' | 'open-data' | 'manual' | 'synthetic';
  license?: string;
  url?: string;
}

export interface Participant {
  id: string;
  name: string;
  shortName?: string;
  country?: string;
}

export type TeamSide = 'home' | 'away';

/** Canonical stat keys pour les matchs par équipe. */
export type TeamStatKey =
  | 'shots'
  | 'shots_on_target'
  | 'corners'
  | 'yellow_cards'
  | 'red_cards'
  | 'fouls'
  | 'xg'
  | 'possessions'
  | 'shots_on_goal' // hockey
  | 'pim' // hockey : minutes de pénalité
  | 'power_play_goals'
  | 'rebounds'
  | 'assists'
  | 'threes_made'
  | 'threes_attempted'
  | 'turnovers'
  | 'field_goals_attempted'
  | 'free_throws_attempted'
  | 'offensive_rebounds';

export interface TeamMatchRecord {
  id: string;
  sport: Exclude<Sport, 'tennis'>;
  competition: string;
  season?: string;
  /** Date/heure ISO 8601 (UTC). */
  date: string;
  homeId: string;
  awayId: string;
  neutral?: boolean;
  /** Score final (incluant prolongation et, au hockey, le but de tirs au but selon la convention LNH). */
  homeScore: number;
  awayScore: number;
  homeScoreHT?: number;
  awayScoreHT?: number;
  /** Hockey/basket : comment le match a été décidé. */
  decidedIn?: 'regulation' | 'overtime' | 'shootout';
  stats?: { home: Partial<Record<TeamStatKey, number>>; away: Partial<Record<TeamStatKey, number>> };
  sourceId: string;
  fetchedAt?: string;
}

export type PlayerStatKey =
  | 'goals'
  | 'assists'
  | 'shots'
  | 'shots_on_target'
  | 'xg'
  | 'xa'
  | 'penalty_goals'
  | 'points'
  | 'rebounds'
  | 'steals'
  | 'blocks'
  | 'turnovers'
  | 'threes_made'
  | 'threes_attempted'
  | 'saves'
  | 'shots_against'
  | 'goals_against'
  | 'hockey_points';

export interface PlayerGameRecord {
  playerId: string;
  matchId: string;
  date: string;
  teamId: string;
  opponentId: string;
  home: boolean;
  minutes: number;
  started?: boolean;
  stats: Partial<Record<PlayerStatKey, number>>;
  sourceId: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  teamId: string;
  position?: string;
}

export type Surface = 'hard' | 'clay' | 'grass' | 'carpet';

export interface TennisServeStats {
  /** Points joués au service. */
  servePoints: number;
  firstIn?: number;
  firstWon: number;
  secondWon: number;
  serviceGames?: number;
  breakPointsSaved?: number;
  breakPointsFaced?: number;
  aces?: number;
  doubleFaults?: number;
}

export interface TennisMatchRecord {
  id: string;
  tour: string; // 'ATP' | 'WTA' | ...
  tournament: string;
  date: string;
  surface: Surface;
  bestOf: 3 | 5;
  round?: string;
  winnerId: string;
  loserId: string;
  /** Score au format "6-4 3-6 7-6(5)". */
  score?: string;
  winnerStats?: TennisServeStats;
  loserStats?: TennisServeStats;
  retired?: boolean;
  sourceId: string;
  fetchedAt?: string;
}

export interface AvailabilityReport {
  playerId: string;
  teamId: string;
  status: 'out' | 'doubtful' | 'suspended' | 'available';
  reason?: string;
  sourceId: string;
  reportedAt: string;
}

export interface LineupReport {
  teamId: string;
  confirmed: boolean;
  starters: string[];
  bench?: string[];
  sourceId: string;
  reportedAt: string;
}

export interface OddsQuote {
  eventId: string;
  bookmaker: string;
  /** Marché normalisé SportIQ (voir ScenarioSpec.market). */
  market: string;
  selection: string;
  line?: number;
  playerId?: string;
  decimalOdds: number;
  capturedAt: string;
  sourceId: string;
}

export type TieBreakRule = 'tb7' | 'tb10' | 'advantage';

export interface EventFixture {
  id: string;
  sport: Sport;
  competition: string;
  season?: string;
  startTime: string;
  /** Football/basket/hockey : domicile / extérieur. Tennis : joueur A / joueur B. */
  home: Participant;
  away: Participant;
  neutral?: boolean;
  venue?: string;
  status: 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
  /** Tennis */
  surface?: Surface;
  bestOf?: 3 | 5;
  tour?: string;
  setTieBreak?: TieBreakRule;
  finalSetTieBreak?: TieBreakRule;
  /** Hockey : format de prolongation. */
  overtimeFormat?: 'regular_season' | 'playoff';
  live?: LiveState;
  result?: EventResult;
  sourceId: string;
}

export interface LiveState {
  updatedAt: string;
  minute?: number;
  homeScore?: number;
  awayScore?: number;
  period?: string;
  sourceId: string;
}

export interface EventResult {
  homeScore: number;
  awayScore: number;
  homeScoreHT?: number;
  awayScoreHT?: number;
  decidedIn?: 'regulation' | 'overtime' | 'shootout';
  /** Score à la fin du temps réglementaire (hockey). */
  homeScoreRegulation?: number;
  awayScoreRegulation?: number;
  stats?: { home: Partial<Record<TeamStatKey, number>>; away: Partial<Record<TeamStatKey, number>> };
  firstScorer?: TeamSide | 'none';
  /** Tennis : scores des sets [jeuxA, jeuxB, tiebreak joué]. */
  sets?: Array<{ a: number; b: number; tiebreak?: boolean }>;
  tennisWinner?: TeamSide;
  /** Statistiques des joueurs du match (pour la résolution des scénarios individuels). */
  playerStats?: Record<string, Partial<Record<PlayerStatKey, number>> & { minutes?: number }>;
  sourceId: string;
  recordedAt: string;
}

/** Ensemble des données réelles disponibles pour un événement. */
export interface EventDataBundle {
  event: EventFixture;
  /** Instant de calcul : seules les données antérieures à min(asOf, début du match) sont utilisées. */
  asOf: string;
  teamMatches: TeamMatchRecord[];
  tennisMatches: TennisMatchRecord[];
  playerGames: PlayerGameRecord[];
  players: PlayerInfo[];
  availability: AvailabilityReport[];
  lineups: LineupReport[];
  odds: OddsQuote[];
  sources: DataSourceInfo[];
}

/* ------------------------------------------------------------------ */
/* Sorties                                                             */
/* ------------------------------------------------------------------ */

export type MarketCategory =
  | 'result'
  | 'double_chance'
  | 'totals'
  | 'team_totals'
  | 'btts'
  | 'handicap'
  | 'exact_score'
  | 'half_time'
  | 'first_to_score'
  | 'corners'
  | 'cards'
  | 'shots'
  | 'player'
  | 'sets'
  | 'games'
  | 'tiebreak'
  | 'serve'
  | 'overtime'
  | 'margin'
  | 'goalie';

export type FilterGroup = 'teams' | 'players' | 'totals' | 'handicap' | 'scenarios' | 'individual';

export interface ScenarioSpec {
  /** Identifiant de marché, ex. 'match_result', 'total_goals', 'player_points'. */
  market: string;
  /** Sélection, ex. 'home', 'draw', 'away', 'over', 'under', 'yes', 'no', '2-1'. */
  selection: string;
  line?: number;
  playerId?: string;
  side?: TeamSide;
  /** 'FT' (défaut), '1H', '2H', 'REG' (hockey, temps réglementaire), 'S1' (1er set)... */
  period?: string;
}

export interface Factor {
  id: string;
  label: string;
  /** Effet sur la probabilité affichée, en points de pourcentage (positif = augmente). */
  deltaPP: number;
  direction: 'positive' | 'negative' | 'neutral';
  detail: string;
}

export interface RiskFactor {
  id: string;
  label: string;
  severity: 'low' | 'medium' | 'high';
  detail: string;
}

export interface ProbabilityEstimate {
  id: string;
  spec: ScenarioSpec;
  label: string;
  category: MarketCategory;
  groups: FilterGroup[];
  status: 'available' | 'unavailable';
  /** Probabilité 0..1 (absente si indisponible). */
  probability?: number;
  /** Intervalle d'incertitude (incertitude sur les paramètres du modèle). */
  interval?: { low: number; high: number; level: number };
  /** Message affiché si indisponible. */
  unavailableReason?: string;
  dataQuality: number;
  confidence: { score: number; level: 'élevée' | 'moyenne' | 'faible' };
  observations: number;
  modelId: string;
  modelVersion: string;
  methodology: string;
  factors: Factor[];
  risks: RiskFactor[];
  computedAt: string;
  dataAsOf: string | null;
  /** Cote "juste" correspondante (1/p), purement informative. */
  fairOdds?: number;
}

export const UNAVAILABLE_MESSAGE = 'Probabilité indisponible — données insuffisantes pour une estimation fiable.';

export interface MissingDataItem {
  key: string;
  label: string;
  severity: 'info' | 'warning' | 'critical';
  affects: string[];
}

export interface DataQualityReport {
  score: number;
  components: {
    completeness: number;
    freshness: number;
    sampleSize: number;
    consistency: number;
    sourceReliability: number;
  };
  missing: MissingDataItem[];
  issues: string[];
  excludedRecords: number;
  observations: Record<string, number>;
  latestDataAt: string | null;
  sourcesUsed: DataSourceInfo[];
  syntheticDataPresent: boolean;
}

export interface TeamFormWindow {
  window: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  scoredPerGame: number;
  concededPerGame: number;
  stats: Record<string, { for: number; against: number; n: number }>;
}

export interface TeamProfile {
  side: TeamSide;
  participant: Participant;
  formIndex: number | null;
  windows: TeamFormWindow[];
  homeAwaySplit: { context: 'home' | 'away'; played: number; scoredPerGame: number; concededPerGame: number } | null;
  ratings: Array<{ label: string; value: number; se?: number; unit: string; percentile?: number }>;
  restDays: number | null;
  absences: Array<{ playerId: string; name: string; status: string; reason?: string; impact?: string }>;
}

export interface PlayerProfile {
  playerId: string;
  name: string;
  teamSide: TeamSide;
  position?: string;
  formIndex: number | null;
  matchupIndex: number | null;
  expectedMinutes: number | null;
  expectedVolume: { label: string; value: number } | null;
  dataConfidence: number;
  sample: { games: number; minutes: number };
  metrics: Array<{ label: string; value: number; unit?: string }>;
  estimateIds: string[];
  status: 'available' | 'out' | 'doubtful' | 'suspended' | 'unknown';
}

export interface H2HSummary {
  matches: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  avgGoals: number | null;
  lastDates: string[];
  usedInModel: boolean;
  note: string;
}

export interface ModelSummary {
  id: string;
  version: string;
  name: string;
  description: string;
  methodology: string[];
  expected: Array<{ label: string; value: number; se?: number }>;
  diagnostics: Record<string, number | string>;
  assumptions: string[];
}

export interface PipelineStep {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'failed' | 'skipped';
  detail: string;
  ms: number;
}

export interface EventAnalysis {
  eventId: string;
  sport: Sport;
  engineVersion: string;
  computedAt: string;
  asOf: string;
  event: EventFixture;
  dataReport: DataQualityReport;
  model: ModelSummary | null;
  estimates: ProbabilityEstimate[];
  teams: TeamProfile[];
  players: PlayerProfile[];
  h2h: H2HSummary | null;
  pipeline: PipelineStep[];
  status: 'ok' | 'insufficient_data';
  message?: string;
}

/** Explication détaillée « Pourquoi X % ? » — entièrement dérivée du modèle, sans LLM. */
export interface ProbabilityExplanation {
  estimate: ProbabilityEstimate;
  summary: string;
  steps: string[];
  inputs: Array<{ label: string; value: string }>;
  favourable: Factor[];
  unfavourable: Factor[];
  risks: RiskFactor[];
  model: ModelSummary | null;
  dataQuality: Pick<DataQualityReport, 'score' | 'components' | 'missing'>;
  interpretation: string;
}
