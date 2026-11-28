import type { EventFixture, PlayerGameRecord, PlayerInfo, TeamMatchRecord } from '../core/types.ts';
import { Rng } from '../math/rng.ts';
import { DAY_MS } from '../math/stats.ts';
import { SYNTHETIC_SOURCE } from './football.ts';

/**
 * Ligues SYNTHÉTIQUES de basket et de hockey (tests uniquement) générées par des modèles connus.
 */

function roundRobin(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) out.push([i, j]);
  return out;
}

export function generateBasketballLeague(opts: { seed?: number; nTeams?: number; rounds?: number; start?: string } = {}) {
  const rng = new Rng(opts.seed ?? 77);
  const nT = opts.nTeams ?? 12;
  const teams = Array.from({ length: nT }, (_, i) => ({ id: `syn:bb:t${i + 1}`, name: `Synthétique BC ${i + 1}`, off: rng.normal(0, 4), def: rng.normal(0, 4) }));
  const players: PlayerInfo[] = [];
  const profile = new Map<string, { min: number; pts: number; reb: number; ast: number; tpm: number; stl: number; blk: number }>();
  for (const t of teams)
    for (let k = 0; k < 10; k++) {
      const id = `${t.id}:p${k + 1}`;
      const starter = k < 5;
      players.push({ id, name: `Basketteur ${t.id.slice(-2)}-${k + 1}`, teamId: t.id, position: ['G', 'G', 'F', 'F', 'C'][k % 5] });
      const min = starter ? 30 + rng.normal(0, 3) : 14 + rng.normal(0, 3);
      profile.set(id, {
        min,
        pts: Math.max(0.15, rng.normal(0.5, 0.12)),
        reb: Math.max(0.05, k % 5 === 4 ? rng.normal(0.32, 0.05) : rng.normal(0.16, 0.04)),
        ast: Math.max(0.03, k % 5 < 2 ? rng.normal(0.22, 0.05) : rng.normal(0.08, 0.03)),
        tpm: Math.max(0.01, rng.normal(0.06, 0.02)),
        stl: 0.03,
        blk: k % 5 === 4 ? 0.05 : 0.015,
      });
    }
  const matches: TeamMatchRecord[] = [];
  const games: PlayerGameRecord[] = [];
  const start = Date.parse(opts.start ?? '2024-10-20T00:00:00Z');
  const pairs = roundRobin(nT);
  let k = 0;
  for (let r = 0; r < (opts.rounds ?? 3); r++)
    for (const [hi, ai] of pairs) {
      const h = teams[hi];
      const a = teams[ai];
      const date = new Date(start + k * 0.18 * DAY_MS).toISOString();
      const common = rng.normal(0, 5);
      let hs = Math.round(112 + 2.5 + h.off + a.def + common + rng.normal(0, 10));
      let as = Math.round(112 + a.off + h.def + common + rng.normal(0, 10));
      if (hs === as) rng.uniform() < 0.5 ? (hs += 3) : (as += 3);
      const id = `syn:bb:m${++k}`;
      matches.push({ id, sport: 'basketball', competition: 'SYN-BB', date, homeId: h.id, awayId: a.id, homeScore: hs, awayScore: as, sourceId: SYNTHETIC_SOURCE.id });
      for (const [team, opp, isHome, score] of [
        [h, a, true, hs],
        [a, h, false, as],
      ] as const) {
        const roster = players.filter((p) => p.teamId === team.id);
        const mins = roster.map((p) => Math.max(0, profile.get(p.id)!.min + rng.normal(0, 4)));
        const totMin = mins.reduce((s, v) => s + v, 0);
        const scale = 240 / totMin;
        const ptsRates = roster.map((p, i) => profile.get(p.id)!.pts * mins[i] * scale);
        const ptsSum = ptsRates.reduce((s, v) => s + v, 0);
        roster.forEach((p, i) => {
          const pr = profile.get(p.id)!;
          const m = Math.round(mins[i] * scale);
          games.push({
            playerId: p.id,
            matchId: id,
            date,
            teamId: team.id,
            opponentId: opp.id,
            home: isHome,
            minutes: m,
            started: i < 5,
            stats: {
              points: rng.poisson((score * ptsRates[i]) / ptsSum),
              rebounds: rng.poisson(pr.reb * m),
              assists: rng.poisson(pr.ast * m),
              threes_made: rng.poisson(pr.tpm * m),
              steals: rng.poisson(pr.stl * m),
              blocks: rng.poisson(pr.blk * m),
            },
            sourceId: SYNTHETIC_SOURCE.id,
          });
        });
      }
    }
  const last = Math.max(...matches.map((m) => Date.parse(m.date)));
  const fixtures: EventFixture[] = [0, 2].map((i) => ({
    id: `syn:bb:fx${i + 1}`,
    sport: 'basketball',
    competition: 'SYN-BB',
    startTime: new Date(last + 2 * DAY_MS).toISOString(),
    home: { id: teams[i].id, name: teams[i].name },
    away: { id: teams[i + 1].id, name: teams[i + 1].name },
    status: 'scheduled',
    sourceId: SYNTHETIC_SOURCE.id,
  }));
  return { teams, players, matches, games, fixtures };
}

export function generateHockeyLeague(opts: { seed?: number; nTeams?: number; rounds?: number; start?: string } = {}) {
  const rng = new Rng(opts.seed ?? 55);
  const nT = opts.nTeams ?? 12;
  const teams = Array.from({ length: nT }, (_, i) => ({ id: `syn:hk:t${i + 1}`, name: `Synthétique HC ${i + 1}`, att: rng.normal(0, 0.15), def: rng.normal(0, 0.12), shots: rng.normal(0, 0.08) }));
  const players: PlayerInfo[] = [];
  const share = new Map<string, number>();
  for (const t of teams) {
    const pos = ['C', 'L', 'R', 'C', 'L', 'R', 'D', 'D', 'D', 'D', 'G', 'G'];
    const raw = pos.map((p) => (p === 'G' ? 0 : p === 'D' ? rng.gamma(2) * 0.04 : rng.gamma(3) * 0.06));
    const tot = raw.reduce((s, v) => s + v, 0);
    pos.forEach((p, k) => {
      const id = `${t.id}:p${k + 1}`;
      players.push({ id, name: `Hockeyeur ${t.id.slice(-2)}-${k + 1}`, teamId: t.id, position: p });
      share.set(id, raw[k] / tot);
    });
  }
  const matches: TeamMatchRecord[] = [];
  const games: PlayerGameRecord[] = [];
  const start = Date.parse(opts.start ?? '2024-10-05T23:00:00Z');
  let k = 0;
  for (let r = 0; r < (opts.rounds ?? 3); r++)
    for (const [hi, ai] of roundRobin(nT)) {
      const h = teams[hi];
      const a = teams[ai];
      const lh = Math.exp(Math.log(3.0) + 0.06 + h.att + a.def);
      const la = Math.exp(Math.log(3.0) + a.att + h.def);
      let hg = rng.poisson(lh);
      let ag = rng.poisson(la);
      let decidedIn: 'regulation' | 'overtime' | 'shootout' = 'regulation';
      if (hg === ag) {
        decidedIn = rng.uniform() < 0.62 ? 'overtime' : 'shootout';
        const homeWins = decidedIn === 'overtime' ? rng.uniform() < lh / (lh + la) : rng.uniform() < 0.5;
        if (homeWins) hg++;
        else ag++;
      }
      const date = new Date(start + k * 0.2 * DAY_MS).toISOString();
      const id = `syn:hk:m${++k}`;
      const sogH = rng.poisson(Math.exp(Math.log(30) + 0.03 + h.shots - a.shots * 0.5));
      const sogA = rng.poisson(Math.exp(Math.log(30) + a.shots - h.shots * 0.5));
      matches.push({
        id,
        sport: 'hockey',
        competition: 'SYN-HK',
        date,
        homeId: h.id,
        awayId: a.id,
        homeScore: hg,
        awayScore: ag,
        decidedIn,
        stats: { home: { shots_on_goal: sogH }, away: { shots_on_goal: sogA } },
        sourceId: SYNTHETIC_SOURCE.id,
      });
      for (const [team, opp, isHome, goals, oppShots] of [
        [h, a, true, decidedIn === 'shootout' && hg > ag ? hg - 1 : hg, sogA],
        [a, h, false, decidedIn === 'shootout' && ag > hg ? ag - 1 : ag, sogH],
      ] as const) {
        const roster = players.filter((p) => p.teamId === team.id);
        const skaters = roster.filter((p) => p.position !== 'G');
        const ws = skaters.map((p) => share.get(p.id)!);
        const wsum = ws.reduce((s, v) => s + v, 0);
        const g = new Map<string, number>();
        const as = new Map<string, number>();
        for (let i = 0; i < goals; i++) {
          let u = rng.uniform() * wsum;
          let j = 0;
          while (j < ws.length - 1 && u > ws[j]) u -= ws[j++];
          g.set(skaters[j].id, (g.get(skaters[j].id) ?? 0) + 1);
          const helper = skaters[Math.floor(rng.uniform() * skaters.length)];
          if (helper.id !== skaters[j].id) as.set(helper.id, (as.get(helper.id) ?? 0) + 1);
        }
        for (const p of skaters)
          games.push({
            playerId: p.id,
            matchId: id,
            date,
            teamId: team.id,
            opponentId: opp.id,
            home: isHome,
            minutes: p.position === 'D' ? 21 : 17,
            stats: { goals: g.get(p.id) ?? 0, assists: as.get(p.id) ?? 0, shots: rng.poisson(share.get(p.id)! * 30 + 0.5) },
            sourceId: SYNTHETIC_SOURCE.id,
          });
        const goalie = roster.find((p) => p.position === 'G')!;
        const ga = isHome ? ag : hg;
        games.push({
          playerId: goalie.id,
          matchId: id,
          date,
          teamId: team.id,
          opponentId: opp.id,
          home: isHome,
          minutes: 60,
          started: true,
          stats: { shots_against: oppShots, saves: Math.max(0, oppShots - ga), goals_against: ga },
          sourceId: SYNTHETIC_SOURCE.id,
        });
      }
    }
  const last = Math.max(...matches.map((m) => Date.parse(m.date)));
  const fixtures: EventFixture[] = [0, 2].map((i) => ({
    id: `syn:hk:fx${i + 1}`,
    sport: 'hockey',
    competition: 'SYN-HK',
    startTime: new Date(last + 2 * DAY_MS).toISOString(),
    home: { id: teams[i].id, name: teams[i].name },
    away: { id: teams[i + 1].id, name: teams[i + 1].name },
    overtimeFormat: 'regular_season',
    status: 'scheduled',
    sourceId: SYNTHETIC_SOURCE.id,
  }));
  return { teams, players, matches, games, fixtures };
}
