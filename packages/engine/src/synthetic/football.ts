import type {
  DataSourceInfo,
  EventFixture,
  PlayerGameRecord,
  PlayerInfo,
  TeamMatchRecord,
} from '../core/types.ts';
import { Rng } from '../math/rng.ts';
import { DAY_MS } from '../math/stats.ts';

/**
 * Générateur de données SYNTHÉTIQUES (tests et démonstration technique uniquement).
 * Toutes les entités et tous les enregistrements portent la source `synthetic` : l'interface
 * affiche un bandeau explicite et ces données ne sont jamais présentées comme réelles.
 * Le générateur suit un modèle connu, ce qui permet de vérifier que les modèles retrouvent
 * les paramètres simulés et restent calibrés.
 */

export const SYNTHETIC_SOURCE: DataSourceInfo = {
  id: 'synthetic',
  name: 'Données synthétiques (test — non réelles)',
  reliability: 0.5,
  kind: 'synthetic',
};

export interface SyntheticFootballLeague {
  competition: string;
  teams: Array<{ id: string; name: string; att: number; def: number }>;
  matches: TeamMatchRecord[];
  players: PlayerInfo[];
  playerGames: PlayerGameRecord[];
  truth: { mu: number; home: number; s1: number };
  fixtures: EventFixture[];
}

export function generateFootballLeague(opts: {
  seed?: number;
  nTeams?: number;
  seasons?: number;
  start?: string;
  competition?: string;
  withPlayers?: boolean;
} = {}): SyntheticFootballLeague {
  const rng = new Rng(opts.seed ?? 2024);
  const nTeams = opts.nTeams ?? 16;
  const seasons = opts.seasons ?? 2;
  const competition = opts.competition ?? 'SYN-L1';
  const mu = Math.log(1.3);
  const home = 0.22;
  const s1 = 0.45;
  const teams = Array.from({ length: nTeams }, (_, i) => ({
    id: `syn:fb:t${i + 1}`,
    name: `Synthétique FC ${String.fromCharCode(65 + i)}`,
    att: rng.normal(0, 0.28),
    def: rng.normal(0, 0.22),
    cornerFor: rng.normal(0, 0.12),
    cornerAg: rng.normal(0, 0.1),
    cards: rng.normal(0, 0.12),
  }));
  const positions = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW', 'MF', 'DF', 'FW'];
  const players: PlayerInfo[] = [];
  const shareOf = new Map<string, number>();
  for (const t of teams) {
    const raw = positions.map((p) => (p === 'FW' ? rng.gamma(4) * 0.25 : p === 'MF' ? rng.gamma(3) * 0.08 : p === 'DF' ? rng.gamma(2) * 0.03 : 0.001));
    const tot = raw.reduce((s, v) => s + v, 0);
    positions.forEach((p, k) => {
      const id = `${t.id}:p${k + 1}`;
      players.push({ id, name: `Joueur ${t.name.slice(-1)}${k + 1}`, teamId: t.id, position: p });
      shareOf.set(id, raw[k] / tot);
    });
  }
  const matches: TeamMatchRecord[] = [];
  const playerGames: PlayerGameRecord[] = [];
  const start = Date.parse(opts.start ?? '2024-08-10T15:00:00Z');
  let matchNo = 0;
  for (let season = 0; season < seasons; season++) {
    // Double round-robin (méthode du cercle)
    const ids = teams.map((_, i) => i);
    const rounds: Array<Array<[number, number]>> = [];
    const arr = [...ids];
    for (let r = 0; r < nTeams - 1; r++) {
      const pairs: Array<[number, number]> = [];
      for (let k = 0; k < nTeams / 2; k++) {
        const a = arr[k];
        const b = arr[nTeams - 1 - k];
        pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(pairs);
      arr.splice(1, 0, arr.pop()!);
    }
    const all = [...rounds, ...rounds.map((rd) => rd.map(([a, b]) => [b, a] as [number, number]))];
    all.forEach((rd, r) => {
      const date = new Date(start + (season * 365 + r * 7) * DAY_MS).toISOString();
      for (const [hi, ai] of rd) {
        const h = teams[hi];
        const a = teams[ai];
        const lh = Math.exp(mu + home + h.att + a.def);
        const la = Math.exp(mu + a.att + h.def);
        const hg = rng.poisson(lh);
        const ag = rng.poisson(la);
        const thin = (g: number) => {
          let k = 0;
          for (let i = 0; i < g; i++) if (rng.uniform() < s1) k++;
          return k;
        };
        const id = `syn:fb:m${++matchNo}`;
        const corners = (t: typeof h, o: typeof a, isHome: boolean) => rng.poisson(Math.exp(Math.log(5) + (isHome ? 0.1 : 0) + t.cornerFor + o.cornerAg));
        const yc = (t: typeof h) => rng.poisson(Math.exp(Math.log(1.9) + t.cards));
        const shotsH = rng.poisson(lh * 9);
        const shotsA = rng.poisson(la * 9);
        const sot = (s: number) => {
          let k = 0;
          for (let i = 0; i < s; i++) if (rng.uniform() < 0.34) k++;
          return k;
        };
        matches.push({
          id,
          sport: 'football',
          competition,
          season: `S${season + 1}`,
          date,
          homeId: h.id,
          awayId: a.id,
          homeScore: hg,
          awayScore: ag,
          homeScoreHT: thin(hg),
          awayScoreHT: thin(ag),
          stats: {
            home: { corners: corners(h, a, true), yellow_cards: yc(h), red_cards: rng.uniform() < 0.07 ? 1 : 0, shots: shotsH, shots_on_target: sot(shotsH) },
            away: { corners: corners(a, h, false), yellow_cards: yc(a), red_cards: rng.uniform() < 0.07 ? 1 : 0, shots: shotsA, shots_on_target: sot(shotsA) },
          },
          sourceId: SYNTHETIC_SOURCE.id,
          fetchedAt: date,
        });
        if (opts.withPlayers !== false) {
          for (const [team, opp, goals, isHome, shotsTeam] of [
            [h, a, hg, true, shotsH],
            [a, h, ag, false, shotsA],
          ] as const) {
            const squad = players.filter((p) => p.teamId === team.id);
            // 11 titulaires : les 11 premiers du tableau de postes, rotation aléatoire de 2 joueurs
            const starters = squad.slice(0, 11).map((p) => p.id);
            if (rng.uniform() < 0.3) starters[10] = squad[12 + Math.floor(rng.uniform() * 2)].id;
            const minutes = new Map<string, number>();
            for (const pid of starters) minutes.set(pid, rng.uniform() < 0.25 ? 60 + Math.floor(rng.uniform() * 25) : 90);
            const subs = squad.filter((p) => !starters.includes(p.id));
            for (const s of subs) if (rng.uniform() < 0.5) minutes.set(s.id, 10 + Math.floor(rng.uniform() * 25));
            const onPitch = [...minutes.entries()];
            const weights = onPitch.map(([pid, m]) => (shareOf.get(pid) ?? 0) * (m / 90));
            const wsum = weights.reduce((s, v) => s + v, 0);
            const goalsBy = new Map<string, number>();
            const assistsBy = new Map<string, number>();
            for (let gI = 0; gI < goals; gI++) {
              let u = rng.uniform() * wsum;
              let k = 0;
              while (k < weights.length - 1 && u > weights[k]) u -= weights[k++];
              const scorer = onPitch[k][0];
              goalsBy.set(scorer, (goalsBy.get(scorer) ?? 0) + 1);
              if (rng.uniform() < 0.7) {
                const others = onPitch.filter(([pid]) => pid !== scorer);
                const ast = others[Math.floor(rng.uniform() * others.length)][0];
                assistsBy.set(ast, (assistsBy.get(ast) ?? 0) + 1);
              }
            }
            for (const [pid, m] of onPitch) {
              const share = shareOf.get(pid) ?? 0;
              const shots = rng.poisson(shotsTeam * share * (m / 90) + 0.05);
              playerGames.push({
                playerId: pid,
                matchId: id,
                date,
                teamId: team.id,
                opponentId: opp.id,
                home: isHome,
                minutes: m,
                started: starters.includes(pid),
                stats: { goals: goalsBy.get(pid) ?? 0, assists: assistsBy.get(pid) ?? 0, shots, shots_on_target: Math.min(shots, rng.poisson(shots * 0.35)) },
                sourceId: SYNTHETIC_SOURCE.id,
              });
            }
          }
        }
      }
    });
  }
  const lastDate = Math.max(...matches.map((m) => Date.parse(m.date)));
  const fixtures: EventFixture[] = [];
  for (let k = 0; k < nTeams / 2; k++) {
    const h = teams[k];
    const a = teams[nTeams - 1 - k];
    fixtures.push({
      id: `syn:fb:fx${k + 1}`,
      sport: 'football',
      competition,
      startTime: new Date(lastDate + 7 * DAY_MS).toISOString(),
      home: { id: h.id, name: h.name },
      away: { id: a.id, name: a.name },
      status: 'scheduled',
      sourceId: SYNTHETIC_SOURCE.id,
    });
  }
  return {
    competition,
    teams: teams.map((t) => ({ id: t.id, name: t.name, att: t.att, def: t.def })),
    matches,
    players,
    playerGames,
    truth: { mu, home, s1 },
    fixtures,
  };
}
