import { nameKey, type OddsQuote, type Sport } from '@sportiq/engine';
import type { Repository } from '../repository.ts';
import { SOURCES, type IngestPayload } from './types.ts';

/**
 * Adaptateur The Odds API v4 (https://the-odds-api.com/liveapi/guides/v4/).
 * Nécessite une clé (variable ODDS_API_KEY). Les cotes ne sont JAMAIS simulées : sans clé ou en cas
 * d'erreur, aucune cote n'est enregistrée et l'interface indique l'absence de source.
 */

interface OddsApiOutcome {
  name: string;
  price: number;
  point?: number;
}
interface OddsApiEvent {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: Array<{ key: string; title: string; last_update: string; markets: Array<{ key: string; last_update?: string; outcomes: OddsApiOutcome[] }> }>;
}

const MARKET_MAP: Record<Sport, Record<string, string>> = {
  football: { h2h: 'match_result', totals: 'total_goals', spreads: 'handicap' },
  basketball: { h2h: 'moneyline', totals: 'total_points', spreads: 'spread' },
  hockey: { h2h: 'moneyline', totals: 'total_goals', spreads: 'puck_line' },
  tennis: { h2h: 'match_winner', totals: 'total_games', spreads: 'games_handicap' },
};

export function sportOfKey(key: string): Sport | null {
  if (key.startsWith('soccer_')) return 'football';
  if (key.startsWith('basketball_')) return 'basketball';
  if (key.startsWith('icehockey_')) return 'hockey';
  if (key.startsWith('tennis_')) return 'tennis';
  return null;
}

/** Convertit une réponse The Odds API en cotes rattachées aux événements SportIQ. */
export function mapOddsApiResponse(repo: Repository, data: OddsApiEvent[]): IngestPayload {
  const odds: OddsQuote[] = [];
  const warnings: string[] = [];
  for (const ev of data) {
    const sport = sportOfKey(ev.sport_key);
    if (!sport) continue;
    const homeId = repo.resolveAlias(sport, ev.home_team);
    const awayId = repo.resolveAlias(sport, ev.away_team);
    const t = Date.parse(ev.commence_time);
    const candidates = repo.events({ sport, from: new Date(t - 6 * 3_600_000).toISOString(), to: new Date(t + 6 * 3_600_000).toISOString() });
    const match = candidates.find(
      (e) =>
        (homeId ? e.home.id === homeId : nameKey(e.home.name) === nameKey(ev.home_team)) &&
        (awayId ? e.away.id === awayId : nameKey(e.away.name) === nameKey(ev.away_team)),
    );
    if (!match) {
      warnings.push(`événement non rapproché : ${ev.home_team} – ${ev.away_team} (${ev.commence_time}) — ajoutez un alias si nécessaire`);
      continue;
    }
    for (const b of ev.bookmakers) {
      for (const m of b.markets) {
        const market = MARKET_MAP[sport][m.key];
        if (!market) continue;
        for (const o of m.outcomes) {
          if (!(o.price > 1)) continue;
          let selection: string;
          if (m.key === 'totals') selection = /^over$/i.test(o.name) ? 'over' : /^under$/i.test(o.name) ? 'under' : '';
          else if (o.name === ev.home_team) selection = 'home';
          else if (o.name === ev.away_team) selection = 'away';
          else if (/^draw$/i.test(o.name)) selection = 'draw';
          else selection = '';
          if (!selection) continue;
          odds.push({
            eventId: match.id,
            bookmaker: b.title,
            market,
            selection,
            line: o.point,
            decimalOdds: o.price,
            capturedAt: m.last_update ?? b.last_update,
            sourceId: SOURCES.theOddsApi.id,
          });
        }
      }
    }
  }
  return { source: SOURCES.theOddsApi, odds, warnings };
}

export async function fetchOddsApi(sportKey: string, apiKey: string, regions = 'eu'): Promise<OddsApiEvent[]> {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${encodeURIComponent(sportKey)}/odds/`);
  url.searchParams.set('apiKey', apiKey);
  url.searchParams.set('regions', regions);
  url.searchParams.set('markets', 'h2h,totals,spreads');
  url.searchParams.set('oddsFormat', 'decimal');
  url.searchParams.set('dateFormat', 'iso');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The Odds API : HTTP ${res.status} ${await res.text().catch(() => '')}`);
  return (await res.json()) as OddsApiEvent[];
}
