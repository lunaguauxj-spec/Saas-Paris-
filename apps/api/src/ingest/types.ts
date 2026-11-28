import type {
  AvailabilityReport,
  DataSourceInfo,
  EventFixture,
  EventResult,
  LineupReport,
  OddsQuote,
  Participant,
  PlayerGameRecord,
  PlayerInfo,
  Sport,
  TeamMatchRecord,
  TennisMatchRecord,
} from '@sportiq/engine';

/**
 * Format canonique d'ingestion SportIQ. Chaque adaptateur de source (CSV, API…) produit ce
 * format ; l'ajout d'une nouvelle source = un nouvel adaptateur, sans toucher au moteur.
 */
export interface IngestPayload {
  source: DataSourceInfo;
  participants?: Array<Participant & { sport: Sport; aliases?: string[] }>;
  players?: PlayerInfo[];
  events?: EventFixture[];
  teamMatches?: TeamMatchRecord[];
  tennisMatches?: TennisMatchRecord[];
  playerGames?: PlayerGameRecord[];
  availability?: AvailabilityReport[];
  lineups?: Array<LineupReport & { eventId: string }>;
  odds?: OddsQuote[];
  results?: Array<EventResult & { eventId: string }>;
  warnings?: string[];
}

export interface IngestReport {
  source: string;
  counts: Record<string, number>;
  resultsLinked: number;
  warnings: string[];
}

export const SOURCES: Record<string, DataSourceInfo> = {
  footballData: {
    id: 'football-data.co.uk',
    name: 'Football-Data.co.uk (résultats, statistiques et cotes historiques)',
    reliability: 0.9,
    kind: 'open-data',
    url: 'https://www.football-data.co.uk/',
    license: 'Usage libre sous conditions du site ; vérifier les conditions pour un usage commercial.',
  },
  sackmann: {
    id: 'tennis-sackmann',
    name: 'Jeff Sackmann — tennis_atp / tennis_wta',
    reliability: 0.9,
    kind: 'open-data',
    url: 'https://github.com/JeffSackmann',
    license: 'CC BY-NC-SA 4.0 — usage non commercial uniquement ; licence commerciale requise pour un SaaS payant.',
  },
  nhl: {
    id: 'nhl-api',
    name: 'API publique LNH (api-web.nhle.com)',
    reliability: 0.95,
    kind: 'official',
    url: 'https://api-web.nhle.com/',
    license: 'Données de la LNH ; vérifier les conditions d’utilisation avant tout usage commercial.',
  },
  theOddsApi: {
    id: 'the-odds-api',
    name: 'The Odds API (cotes bookmakers)',
    reliability: 0.9,
    kind: 'licensed',
    url: 'https://the-odds-api.com/',
    license: 'Clé API et abonnement requis.',
  },
};
