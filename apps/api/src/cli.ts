import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SYNTHETIC_SOURCE,
  generateBasketballLeague,
  generateFootballLeague,
  generateHockeyLeague,
  generateTennisTour,
  type Sport,
} from '@sportiq/engine';
import { openDb } from './db.ts';
import { Repository } from './repository.ts';
import { SportIQService } from './service.ts';
import { ingest } from './ingest/service.ts';
import { parseFootballData } from './ingest/footballData.ts';
import { parseSackmann } from './ingest/sackmann.ts';
import { fetchOddsApi, mapOddsApiResponse } from './ingest/theOddsApi.ts';
import { fetchNhlBoxscore, fetchNhlScores, mapNhlBoxscore, mapNhlScores } from './ingest/nhl.ts';
import type { IngestPayload, IngestReport } from './ingest/types.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const dbPath = process.env.SPORTIQ_DB ?? resolve(here, '../../../data/sportiq.db');
const repo = new Repository(openDb(dbPath));
const svc = new SportIQService(repo);
const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] ?? 'true' : undefined;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && args[i - 1] !== '--i-understand'));

function report(r: IngestReport) {
  console.log(`✔ ${r.source} : ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'rien'} — ${r.resultsLinked} résultat(s) rattaché(s)`);
  if (r.warnings.length) console.log(`  ${r.warnings.length} avertissement(s) :\n  - ${r.warnings.slice(0, 15).join('\n  - ')}`);
}

async function main() {
  switch (cmd) {
    case 'import': {
      const [format, ...files] = positional;
      for (const f of files) {
        const raw = readFileSync(f, 'utf8');
        const payload: IngestPayload =
          format === 'football-data' ? parseFootballData(raw) : format === 'sackmann' ? parseSackmann(raw, flag('tour') === 'WTA' ? 'WTA' : 'ATP') : (JSON.parse(raw) as IngestPayload);
        report(ingest(repo, payload));
      }
      break;
    }
    case 'fetch': {
      const [what, a1, a2] = positional;
      if (what === 'football-data') {
        // ex. fetch football-data E0 2425
        const url = `https://www.football-data.co.uk/mmz4281/${a2}/${a1}.csv`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
        report(ingest(repo, parseFootballData(await res.text())));
      } else if (what === 'fixtures') {
        const res = await fetch('https://www.football-data.co.uk/fixtures.csv');
        if (!res.ok) throw new Error(`fixtures.csv : HTTP ${res.status}`);
        report(ingest(repo, parseFootballData(await res.text())));
      } else if (what === 'nhl') {
        // ex. fetch nhl 2025-10-07 2025-10-14
        const from = Date.parse(a1);
        const to = Date.parse(a2 ?? a1);
        for (let t = from; t <= to; t += 86_400_000) {
          const day = new Date(t).toISOString().slice(0, 10);
          const games = await fetchNhlScores(day);
          const p = mapNhlScores(games);
          report(ingest(repo, p));
          for (const g of games.filter((x) => x.gameState === 'FINAL' || x.gameState === 'OFF')) {
            const box = await fetchNhlBoxscore(g.id);
            report(ingest(repo, mapNhlBoxscore(g.id, new Date(g.startTimeUTC!).toISOString(), g.homeTeam.abbrev ?? String(g.homeTeam.id), g.awayTeam.abbrev ?? String(g.awayTeam.id), box)));
          }
        }
      } else if (what === 'odds') {
        const key = process.env.ODDS_API_KEY;
        if (!key) throw new Error('ODDS_API_KEY non défini : aucune cote ne sera importée (SportIQ ne génère jamais de cotes).');
        report(ingest(repo, mapOddsApiResponse(repo, await fetchOddsApi(a1, key, flag('regions') ?? 'eu'))));
      } else throw new Error(`Source inconnue : ${what}`);
      break;
    }
    case 'backtest': {
      const [sport, competition] = positional;
      const r = svc.runBacktest({
        sport: sport as Sport,
        competition,
        limit: flag('limit') ? Number(flag('limit')) : undefined,
        warmup: flag('warmup') ? Number(flag('warmup')) : undefined,
        onProgress: (d, t) => {
          if (d % 25 === 0 || d === t) process.stdout.write(`\r  ${d}/${t} matchs`);
        },
      });
      console.log(`\n✔ backtest ${r.runId} : ${r.n} prévisions, Brier ${r.report.brier.toFixed(4)}, ECE ${(100 * r.report.ece).toFixed(2)} %, BSS ${r.report.brierSkill.toFixed(3)}${r.synthetic ? ' (données synthétiques)' : ''}`);
      break;
    }
    case 'seed:synthetic': {
      if (!args.includes('--i-understand')) {
        console.error('Ce jeu de données est SYNTHÉTIQUE (non réel). Relancez avec --i-understand pour le charger ; l’interface affichera un bandeau d’avertissement permanent.');
        process.exit(1);
      }
      seedSynthetic();
      break;
    }
    case 'verify-ledger': {
      const v = repo.verifyLedger();
      console.log(v.ok ? `✔ registre intègre (${v.checked} prévisions)` : `✘ registre altéré à partir de la ligne ${v.firstBrokenId}`);
      if (!v.ok) process.exit(2);
      break;
    }
    default:
      console.log(`Usage : npm run cli -w @sportiq/api -- <commande>
  import football-data <fichier.csv...>     Résultats/stats/cotes Football-Data.co.uk
  import sackmann <fichier.csv...> [--tour WTA]  Matchs ATP/WTA (format Jeff Sackmann)
  import json <fichier.json>                Lot au format canonique SportIQ (tous sports)
  fetch football-data <DIV> <SAISON>        Télécharge ex. E0 2425 (réseau requis)
  fetch fixtures                            Matchs à venir Football-Data.co.uk
  fetch nhl <AAAA-MM-JJ> [<AAAA-MM-JJ>]      Scores + feuilles de match LNH
  fetch odds <sport_key>                    Cotes The Odds API (ODDS_API_KEY requis)
  backtest <sport> <compétition> [--limit N] [--warmup N]
  seed:synthetic --i-understand             Données SYNTHÉTIQUES de démonstration (étiquetées)
  verify-ledger                             Vérifie la chaîne de hachage du registre`);
  }
}

function seedSynthetic() {
  const now = Date.now();
  const day = 86_400_000;
  const fb = generateFootballLeague({ seed: 7, nTeams: 16, seasons: 2, start: new Date(now - (365 + 29 * 7 + 6) * day).toISOString() });
  const tn = generateTennisTour({ seed: 9, nPlayers: 24, nMatches: 900, start: new Date(now - (900 * 0.8 + 1) * day).toISOString() });
  const bb = generateBasketballLeague({ seed: 5, nTeams: 12, rounds: 3, start: new Date(now - (12 * 11 * 3 * 0.18 + 1) * day).toISOString() });
  const hk = generateHockeyLeague({ seed: 3, nTeams: 12, rounds: 3, start: new Date(now - (12 * 11 * 3 * 0.2 + 1) * day).toISOString() });
  const parts = (sport: Sport, list: Array<{ id: string; name: string }>) => list.map((t) => ({ ...t, sport }));
  report(
    ingest(repo, {
      source: SYNTHETIC_SOURCE,
      participants: [...parts('football', fb.teams), ...parts('tennis', tn.players), ...parts('basketball', bb.teams), ...parts('hockey', hk.teams)],
      players: [...fb.players, ...bb.players, ...hk.players],
      events: [...fb.fixtures, ...tn.fixtures, ...bb.fixtures, ...hk.fixtures],
      teamMatches: [...fb.matches, ...bb.matches, ...hk.matches],
      tennisMatches: tn.matches,
      playerGames: [...fb.playerGames, ...bb.games, ...hk.games],
      availability: [
        { playerId: fb.players.find((p) => p.teamId === fb.fixtures[0].home.id && p.position === 'FW')!.id, teamId: fb.fixtures[0].home.id, status: 'doubtful', reason: 'synthétique : incertitude test', sourceId: SYNTHETIC_SOURCE.id, reportedAt: new Date(now - day).toISOString() },
      ],
    }),
  );
  console.log('⚠ Données SYNTHÉTIQUES chargées : elles ne décrivent aucun événement réel et ne sont jamais enregistrées dans le registre de calibration.');
}

main().catch((e) => {
  console.error(`✘ ${(e as Error).message}`);
  process.exit(1);
});
