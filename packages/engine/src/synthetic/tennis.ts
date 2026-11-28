import type { EventFixture, Surface, TennisMatchRecord } from '../core/types.ts';
import { Rng } from '../math/rng.ts';
import { DAY_MS } from '../math/stats.ts';
import { expit } from '../math/special.ts';
import { SYNTHETIC_SOURCE } from './football.ts';

/**
 * Circuit de tennis SYNTHÉTIQUE simulé point par point (tests uniquement).
 * Chaque joueur a une qualité de service et de retour connue (logit), avec un effet de surface.
 */
export interface SyntheticTennis {
  players: Array<{ id: string; name: string; serve: number; ret: number; clay: number }>;
  matches: TennisMatchRecord[];
  fixtures: EventFixture[];
  mu: number;
}

export function generateTennisTour(opts: { seed?: number; nPlayers?: number; nMatches?: number; start?: string } = {}): SyntheticTennis {
  const rng = new Rng(opts.seed ?? 99);
  const nP = opts.nPlayers ?? 24;
  const nM = opts.nMatches ?? 900;
  const mu = 0.45; // ≈ 61 % de points gagnés au service en moyenne
  const players = Array.from({ length: nP }, (_, i) => ({
    id: `syn:tn:p${i + 1}`,
    name: `Joueur synthétique ${i + 1}`,
    serve: rng.normal(0, 0.2),
    ret: rng.normal(0, 0.15),
    clay: rng.normal(0, 0.1),
  }));
  const start = Date.parse(opts.start ?? '2024-01-08T10:00:00Z');
  const matches: TennisMatchRecord[] = [];
  const surfaces: Surface[] = ['hard', 'hard', 'clay', 'grass'];
  for (let k = 0; k < nM; k++) {
    const i = Math.floor(rng.uniform() * nP);
    let j = Math.floor(rng.uniform() * (nP - 1));
    if (j >= i) j++;
    const a = players[i];
    const b = players[j];
    const surface = surfaces[Math.floor(rng.uniform() * surfaces.length)];
    const sAdj = (p: typeof a) => (surface === 'clay' ? p.clay : surface === 'grass' ? -p.clay * 0.5 : 0);
    const pA = expit(mu + a.serve - b.ret + sAdj(a) - sAdj(b) * 0.5);
    const pB = expit(mu + b.serve - a.ret + sAdj(b) - sAdj(a) * 0.5);
    const bestOf: 3 | 5 = rng.uniform() < 0.2 ? 5 : 3;
    const res = simulateMatch(rng, pA, pB, bestOf);
    const aWon = res.winnerIsA;
    const date = new Date(start + k * 0.8 * DAY_MS).toISOString();
    const statsOf = (served: number, won: number) => {
      const firstIn = Math.round(served * 0.62);
      const firstWon = Math.round(won * 0.72);
      return { servePoints: served, firstIn, firstWon: Math.min(firstWon, firstIn), secondWon: won - Math.min(firstWon, firstIn) };
    };
    matches.push({
      id: `syn:tn:m${k + 1}`,
      tour: 'SYN',
      tournament: `Tournoi synthétique ${Math.floor(k / 30) + 1}`,
      date,
      surface,
      bestOf,
      winnerId: aWon ? a.id : b.id,
      loserId: aWon ? b.id : a.id,
      score: res.sets.map(([x, y]) => (aWon ? `${x}-${y}` : `${y}-${x}`)).join(' '),
      winnerStats: aWon ? statsOf(res.servedA, res.wonA) : statsOf(res.servedB, res.wonB),
      loserStats: aWon ? statsOf(res.servedB, res.wonB) : statsOf(res.servedA, res.wonA),
      sourceId: SYNTHETIC_SOURCE.id,
    });
  }
  const last = Math.max(...matches.map((m) => Date.parse(m.date)));
  const fixtures: EventFixture[] = [0, 2, 4].map((k) => ({
    id: `syn:tn:fx${k + 1}`,
    sport: 'tennis',
    competition: 'SYN Masters',
    tour: 'SYN',
    startTime: new Date(last + 2 * DAY_MS).toISOString(),
    home: { id: players[k].id, name: players[k].name },
    away: { id: players[k + 1].id, name: players[k + 1].name },
    surface: 'hard',
    bestOf: 3,
    setTieBreak: 'tb7',
    finalSetTieBreak: 'tb7',
    status: 'scheduled',
    sourceId: SYNTHETIC_SOURCE.id,
  }));
  return { players, matches, fixtures, mu };
}

/** Simulation d'un match point par point (A sert en premier avec probabilité 1/2). */
export function simulateMatch(rng: Rng, pA: number, pB: number, bestOf: 3 | 5) {
  const need = (bestOf + 1) / 2;
  let aServes = rng.uniform() < 0.5;
  let setsA = 0;
  let setsB = 0;
  let servedA = 0;
  let servedB = 0;
  let wonA = 0;
  let wonB = 0;
  const sets: Array<[number, number]> = [];
  const point = (aServing: boolean) => {
    const p = aServing ? pA : pB;
    const serverWins = rng.uniform() < p;
    if (aServing) {
      servedA++;
      if (serverWins) wonA++;
    } else {
      servedB++;
      if (serverWins) wonB++;
    }
    return aServing ? serverWins : !serverWins; // true si A gagne le point
  };
  while (setsA < need && setsB < need) {
    let gA = 0;
    let gB = 0;
    for (;;) {
      if (gA === 6 && gB === 6) {
        // tie-break à 7
        let tA = 0;
        let tB = 0;
        let k = 0;
        const firstA = aServes;
        while (!((tA >= 7 || tB >= 7) && Math.abs(tA - tB) >= 2)) {
          const srvA = k === 0 ? firstA : Math.floor((k - 1) / 2) % 2 === 1 ? firstA : !firstA;
          if (point(srvA)) tA++;
          else tB++;
          k++;
        }
        if (tA > tB) gA++;
        else gB++;
        aServes = !aServes;
        break;
      }
      let pa = 0;
      let pb = 0;
      while (!((pa >= 4 || pb >= 4) && Math.abs(pa - pb) >= 2)) {
        if (point(aServes)) pa++;
        else pb++;
      }
      if (pa > pb) gA++;
      else gB++;
      aServes = !aServes;
      if ((gA >= 6 || gB >= 6) && Math.abs(gA - gB) >= 2) break;
    }
    sets.push([gA, gB]);
    if (gA > gB) setsA++;
    else setsB++;
  }
  return { winnerIsA: setsA > setsB, sets, servedA, servedB, wonA, wonB };
}
