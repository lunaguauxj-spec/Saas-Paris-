import type { TieBreakRule } from '../../core/types.ts';

/**
 * Modèle de Markov hiérarchique du tennis (calcul exact par programmation dynamique).
 *  - pA : probabilité que A gagne un point sur son service ; pB : idem pour B.
 *  - Les points sont supposés indépendants et identiquement distribués (hypothèse iid classique,
 *    cf. Newton & Keller 2005 ; Barnett & Clarke 2005).
 */

/** Probabilité de gagner un jeu de service (formule fermée, avantage classique). */
export function holdProbability(p: number): number {
  const q = 1 - p;
  return p ** 4 * (1 + 4 * q + 10 * q * q) + (20 * p ** 3 * q ** 3 * p * p) / (1 - 2 * p * q);
}

/**
 * Probabilité que A gagne un tie-break au premier à `target` points (écart de 2),
 * A servant le premier point, puis alternance tous les deux points.
 */
export function tiebreakProbability(pA: number, pB: number, target = 7): number {
  // serveur du point k (0-indexé) : k=0 → A ; puis par paires B,B,A,A,...
  const serverIsA = (k: number) => (k === 0 ? true : Math.floor((k - 1) / 2) % 2 === 1);
  const x = pA * (1 - pB);
  const y = (1 - pA) * pB;
  const fromTie = x / (x + y);
  const N = target;
  // dp[a][b] = probabilité d'atteindre le score (a, b)
  const dp: number[][] = Array.from({ length: N + 1 }, () => new Array(N + 1).fill(0));
  dp[0][0] = 1;
  let winA = 0;
  for (let total = 0; total <= 2 * N - 2; total++) {
    for (let a = Math.max(0, total - N + 1); a <= Math.min(total, N - 1); a++) {
      const b = total - a;
      if (b > N - 1 || b < 0) continue;
      const pr = dp[a][b];
      if (pr === 0) continue;
      if (a === N - 1 && b === N - 1) {
        winA += pr * fromTie;
        continue;
      }
      const pPointA = serverIsA(total) ? pA : 1 - pB;
      if (a + 1 === N) winA += pr * pPointA;
      else dp[a + 1][b] += pr * pPointA;
      if (b + 1 !== N) dp[a][b + 1] += pr * (1 - pPointA);
    }
  }
  return winA;
}

export interface SetOutcome {
  aWins: boolean;
  gA: number;
  gB: number;
  tiebreak: boolean;
  breaksA: number;
  breaksB: number;
  prob: number;
}

/**
 * Distribution complète d'un set : score final, tie-break, nombre de breaks de chaque joueur.
 * `aServesFirst` : A sert le premier jeu du set.
 */
export function setDistribution(pA: number, pB: number, aServesFirst: boolean, rule: TieBreakRule): SetOutcome[] {
  const hA = holdProbability(pA);
  const hB = holdProbability(pB);
  const tbTarget = rule === 'tb10' ? 10 : 7;
  // Tie-break : le joueur dont c'est le tour de servir (jeu 13) sert en premier ;
  // 12 jeux joués → c'est le premier serveur du set.
  const tbA = aServesFirst ? tiebreakProbability(pA, pB, tbTarget) : 1 - tiebreakProbability(pB, pA, tbTarget);
  const out = new Map<string, SetOutcome>();
  const cap = rule === 'advantage' ? 30 : 7;
  // état : clé "gA|gB|brA|brB" → probabilité
  let frontier = new Map<string, number>([['0|0|0|0', 1]]);
  const push = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const finish = (aWins: boolean, gA: number, gB: number, tb: boolean, brA: number, brB: number, prob: number) => {
    const k = `${aWins ? 1 : 0}|${gA}|${gB}|${tb ? 1 : 0}|${brA}|${brB}`;
    const prev = out.get(k);
    if (prev) prev.prob += prob;
    else out.set(k, { aWins, gA, gB, tiebreak: tb, breaksA: brA, breaksB: brB, prob });
  };
  for (let guard = 0; guard < 2 * cap + 2 && frontier.size; guard++) {
    const next = new Map<string, number>();
    for (const [k, pr] of frontier) {
      const [gA, gB, brA, brB] = k.split('|').map(Number);
      if (rule !== 'advantage' && gA === 6 && gB === 6) {
        finish(true, 7, 6, true, brA, brB, pr * tbA);
        finish(false, 6, 7, true, brA, brB, pr * (1 - tbA));
        continue;
      }
      const gamesPlayed = gA + gB;
      const aServing = (gamesPlayed % 2 === 0) === aServesFirst;
      const pAWinsGame = aServing ? hA : 1 - hB;
      const transitions: Array<[boolean, number]> = [
        [true, pr * pAWinsGame],
        [false, pr * (1 - pAWinsGame)],
      ];
      for (const [aWon, p] of transitions) {
        if (p === 0) continue;
        const nA = gA + (aWon ? 1 : 0);
        const nB = gB + (aWon ? 0 : 1);
        const nbrA = brA + (aWon && !aServing ? 1 : 0);
        const nbrB = brB + (!aWon && aServing ? 1 : 0);
        if (nA >= 6 && nA - nB >= 2) finish(true, nA, nB, false, nbrA, nbrB, p);
        else if (nB >= 6 && nB - nA >= 2) finish(false, nA, nB, false, nbrA, nbrB, p);
        else if (nA >= cap && nB >= cap) {
          // queue négligeable des sets à avantage très longs : répartition selon la probabilité de jeu
          finish(aWon, nA + (aWon ? 1 : 0), nB + (aWon ? 0 : 1), false, nbrA, nbrB, p);
        } else push(next, `${nA}|${nB}|${nbrA}|${nbrB}`, p);
      }
    }
    frontier = next;
  }
  return [...out.values()];
}

export interface MatchDistributions {
  pMatchA: number;
  /** Probabilité de chaque score en sets, clé "a-b". */
  setScores: Map<string, number>;
  /** Distribution du nombre total de jeux. */
  totalGames: Float64Array;
  /** Distribution de l'écart de jeux (A − B), décalée de `marginOffset`. */
  gameMargin: Float64Array;
  marginOffset: number;
  gamesA: Float64Array;
  gamesB: Float64Array;
  pAnyTiebreak: number;
  /** P(A gagne le set k | set k joué) et P(set k joué). */
  setWin: Array<{ pPlayed: number; pAWins: number }>;
  firstSet: Map<string, number>;
  pFirstSetTiebreak: number;
  breaksA: Float64Array;
  breaksB: Float64Array;
  totalBreaks: Float64Array;
  /** P(A gagne après avoir perdu le 1er set), P(B gagne après avoir perdu le 1er set). */
  comebackA: number;
  comebackB: number;
  holdA: number;
  holdB: number;
}

/**
 * Distributions du match. Le premier serveur (tirage au sort) est inconnu : moyenne 50/50.
 */
export function matchDistributions(pA: number, pB: number, bestOf: 3 | 5, setRule: TieBreakRule, finalSetRule: TieBreakRule): MatchDistributions {
  const a = matchFromServer(pA, pB, bestOf, setRule, finalSetRule, true);
  const b = matchFromServer(pA, pB, bestOf, setRule, finalSetRule, false);
  const mix = (x: Float64Array, y: Float64Array) => {
    const n = Math.max(x.length, y.length);
    const o = new Float64Array(n);
    for (let i = 0; i < n; i++) o[i] = 0.5 * ((x[i] ?? 0) + (y[i] ?? 0));
    return o;
  };
  const mixMap = (x: Map<string, number>, y: Map<string, number>) => {
    const o = new Map<string, number>();
    for (const [k, v] of x) o.set(k, 0.5 * v);
    for (const [k, v] of y) o.set(k, (o.get(k) ?? 0) + 0.5 * v);
    return o;
  };
  return {
    pMatchA: 0.5 * (a.pMatchA + b.pMatchA),
    setScores: mixMap(a.setScores, b.setScores),
    totalGames: mix(a.totalGames, b.totalGames),
    gameMargin: mix(a.gameMargin, b.gameMargin),
    marginOffset: a.marginOffset,
    gamesA: mix(a.gamesA, b.gamesA),
    gamesB: mix(a.gamesB, b.gamesB),
    pAnyTiebreak: 0.5 * (a.pAnyTiebreak + b.pAnyTiebreak),
    setWin: a.setWin.map((s, i) => {
      const t = b.setWin[i];
      const played = 0.5 * (s.pPlayed + t.pPlayed);
      return { pPlayed: played, pAWins: played > 0 ? (0.5 * (s.pPlayed * s.pAWins + t.pPlayed * t.pAWins)) / played : 0 };
    }),
    firstSet: mixMap(a.firstSet, b.firstSet),
    pFirstSetTiebreak: 0.5 * (a.pFirstSetTiebreak + b.pFirstSetTiebreak),
    breaksA: mix(a.breaksA, b.breaksA),
    breaksB: mix(a.breaksB, b.breaksB),
    totalBreaks: mix(a.totalBreaks, b.totalBreaks),
    comebackA: 0.5 * (a.comebackA + b.comebackA),
    comebackB: 0.5 * (a.comebackB + b.comebackB),
    holdA: holdProbability(pA),
    holdB: holdProbability(pB),
  };
}

function aggregate(outcomes: SetOutcome[]) {
  const m = new Map<string, { aWins: boolean; gA: number; gB: number; tb: boolean; prob: number }>();
  for (const o of outcomes) {
    const k = `${o.aWins}|${o.gA}|${o.gB}|${o.tiebreak}`;
    const e = m.get(k);
    if (e) e.prob += o.prob;
    else m.set(k, { aWins: o.aWins, gA: o.gA, gB: o.gB, tb: o.tiebreak, prob: o.prob });
  }
  return [...m.values()];
}

function matchFromServer(pA: number, pB: number, bestOf: 3 | 5, setRule: TieBreakRule, finalRule: TieBreakRule, aFirst: boolean) {
  const need = (bestOf + 1) / 2;
  const sets = {
    regular: { a: setDistribution(pA, pB, true, setRule), b: setDistribution(pA, pB, false, setRule) },
    final: { a: setDistribution(pA, pB, true, finalRule), b: setDistribution(pA, pB, false, finalRule) },
  };
  const aggr = {
    regular: { a: aggregate(sets.regular.a), b: aggregate(sets.regular.b) },
    final: { a: aggregate(sets.final.a), b: aggregate(sets.final.b) },
  };
  const G = 7 * bestOf + 40; // borne sur les jeux par joueur (sets à avantage inclus)
  // État : (setsA, setsB, aServesNext, gamesA, gamesB, anyTb)
  type St = { sA: number; sB: number; aNext: boolean; gA: number; gB: number; tb: boolean; lostFirstA: boolean; lostFirstB: boolean };
  let layer = new Map<string, { s: St; p: number }>();
  const key = (s: St) => `${s.sA}|${s.sB}|${s.aNext ? 1 : 0}|${s.gA}|${s.gB}|${s.tb ? 1 : 0}|${s.lostFirstA ? 1 : 0}|${s.lostFirstB ? 1 : 0}`;
  const init: St = { sA: 0, sB: 0, aNext: aFirst, gA: 0, gB: 0, tb: false, lostFirstA: false, lostFirstB: false };
  layer.set(key(init), { s: init, p: 1 });
  const setScores = new Map<string, number>();
  const totalGames = new Float64Array(2 * G + 1);
  const gamesA = new Float64Array(G + 1);
  const gamesB = new Float64Array(G + 1);
  const gameMargin = new Float64Array(2 * G + 1);
  let pMatchA = 0;
  let pAnyTb = 0;
  let comebackA = 0;
  let comebackB = 0;
  const setWin: Array<{ pPlayed: number; pAWins: number }> = [];
  for (let k = 0; k < bestOf; k++) {
    const next = new Map<string, { s: St; p: number }>();
    let played = 0;
    let aWinsSet = 0;
    for (const { s, p } of layer.values()) {
      const isFinal = s.sA === need - 1 && s.sB === need - 1;
      const dist = isFinal ? (s.aNext ? aggr.final.a : aggr.final.b) : s.aNext ? aggr.regular.a : aggr.regular.b;
      played += p;
      for (const o of dist) {
        const pr = p * o.prob;
        if (pr < 1e-15) continue;
        if (o.aWins) aWinsSet += pr;
        const games = o.gA + o.gB;
        const ns: St = {
          sA: s.sA + (o.aWins ? 1 : 0),
          sB: s.sB + (o.aWins ? 0 : 1),
          aNext: games % 2 === 0 ? s.aNext : !s.aNext,
          gA: Math.min(G, s.gA + o.gA),
          gB: Math.min(G, s.gB + o.gB),
          tb: s.tb || o.tb,
          lostFirstA: k === 0 ? !o.aWins : s.lostFirstA,
          lostFirstB: k === 0 ? o.aWins : s.lostFirstB,
        };
        if (ns.sA === need || ns.sB === need) {
          const aW = ns.sA === need;
          if (aW) pMatchA += pr;
          if (aW && ns.lostFirstA) comebackA += pr;
          if (!aW && ns.lostFirstB) comebackB += pr;
          const sk = `${ns.sA}-${ns.sB}`;
          setScores.set(sk, (setScores.get(sk) ?? 0) + pr);
          totalGames[ns.gA + ns.gB] += pr;
          gamesA[ns.gA] += pr;
          gamesB[ns.gB] += pr;
          gameMargin[ns.gA - ns.gB + G] += pr;
          if (ns.tb) pAnyTb += pr;
        } else {
          const kk = key(ns);
          const e = next.get(kk);
          if (e) e.p += pr;
          else next.set(kk, { s: ns, p: pr });
        }
      }
    }
    setWin.push({ pPlayed: played, pAWins: played > 0 ? aWinsSet / played : 0 });
    layer = next;
  }
  // 1er set
  const first = new Map<string, number>();
  const fd = aggr.regular[aFirst ? 'a' : 'b'];
  let pFirstTb = 0;
  for (const o of fd) {
    const sk = `${o.gA}-${o.gB}`;
    first.set(sk, (first.get(sk) ?? 0) + o.prob);
    if (o.tb) pFirstTb += o.prob;
  }
  // Breaks : DP séparée (setsA, setsB, serveur, breaksA, breaksB)
  const B = 12 * bestOf;
  const brA = new Float64Array(B + 1);
  const brB = new Float64Array(B + 1);
  const brT = new Float64Array(2 * B + 1);
  const brAgg = (outs: SetOutcome[]) => {
    const m = new Map<string, { aWins: boolean; games: number; bA: number; bB: number; prob: number }>();
    for (const o of outs) {
      const kk = `${o.aWins}|${(o.gA + o.gB) % 2}|${o.breaksA}|${o.breaksB}`;
      const e = m.get(kk);
      if (e) e.prob += o.prob;
      else m.set(kk, { aWins: o.aWins, games: o.gA + o.gB, bA: o.breaksA, bB: o.breaksB, prob: o.prob });
    }
    return [...m.values()];
  };
  const bd = {
    regular: { a: brAgg(sets.regular.a), b: brAgg(sets.regular.b) },
    final: { a: brAgg(sets.final.a), b: brAgg(sets.final.b) },
  };
  let bl = new Map<string, number>([[`0|0|${aFirst ? 1 : 0}|0|0`, 1]]);
  for (let k = 0; k < bestOf; k++) {
    const nx = new Map<string, number>();
    for (const [kk, p] of bl) {
      const [sA, sB, an, bA, bB] = kk.split('|').map(Number);
      const isFinal = sA === need - 1 && sB === need - 1;
      const dist = isFinal ? (an ? bd.final.a : bd.final.b) : an ? bd.regular.a : bd.regular.b;
      for (const o of dist) {
        const pr = p * o.prob;
        if (pr < 1e-15) continue;
        const nA = sA + (o.aWins ? 1 : 0);
        const nB = sB + (o.aWins ? 0 : 1);
        const nbA = Math.min(B, bA + o.bA);
        const nbB = Math.min(B, bB + o.bB);
        const nan = o.games % 2 === 0 ? an : 1 - an;
        if (nA === need || nB === need) {
          brA[nbA] += pr;
          brB[nbB] += pr;
          brT[nbA + nbB] += pr;
        } else {
          const nk = `${nA}|${nB}|${nan}|${nbA}|${nbB}`;
          nx.set(nk, (nx.get(nk) ?? 0) + pr);
        }
      }
    }
    bl = nx;
  }
  return {
    pMatchA,
    setScores,
    totalGames,
    gameMargin,
    marginOffset: G,
    gamesA,
    gamesB,
    pAnyTiebreak: pAnyTb,
    setWin,
    firstSet: first,
    pFirstSetTiebreak: pFirstTb,
    breaksA: brA,
    breaksB: brB,
    totalBreaks: brT,
    comebackA,
    comebackB,
  };
}

/** Probabilité de victoire seule (rapide, utilisée pour le calage sur l'Elo). */
export function matchWinProbability(pA: number, pB: number, bestOf: 3 | 5, setRule: TieBreakRule, finalRule: TieBreakRule): number {
  const need = (bestOf + 1) / 2;
  const setWinP = (rule: TieBreakRule, aFirst: boolean) => {
    const d = setDistribution(pA, pB, aFirst, rule);
    let w = 0;
    let flip = 0; // P(nombre de jeux impair) — change le serveur du set suivant
    let wFlip = 0;
    for (const o of d) {
      if (o.aWins) w += o.prob;
      if ((o.gA + o.gB) % 2 === 1) {
        flip += o.prob;
        if (o.aWins) wFlip += o.prob;
      }
    }
    return { w, flip, wFlip };
  };
  const reg = { a: setWinP(setRule, true), b: setWinP(setRule, false) };
  const fin = { a: setWinP(finalRule, true), b: setWinP(finalRule, false) };
  const memoMap = new Map<string, number>();
  const rec = (sA: number, sB: number, aNext: boolean): number => {
    if (sA === need) return 1;
    if (sB === need) return 0;
    const k = `${sA}|${sB}|${aNext}`;
    const c = memoMap.get(k);
    if (c !== undefined) return c;
    const isFinal = sA === need - 1 && sB === need - 1;
    const s = (isFinal ? fin : reg)[aNext ? 'a' : 'b'];
    // 4 issues : (A gagne, parité paire/impaire), (B gagne, …)
    const aEven = s.w - s.wFlip;
    const aOdd = s.wFlip;
    const bEven = 1 - s.w - (s.flip - s.wFlip);
    const bOdd = s.flip - s.wFlip;
    const v =
      aEven * rec(sA + 1, sB, aNext) + aOdd * rec(sA + 1, sB, !aNext) + bEven * rec(sA, sB + 1, aNext) + bOdd * rec(sA, sB + 1, !aNext);
    memoMap.set(k, v);
    return v;
  };
  return 0.5 * (rec(0, 0, true) + rec(0, 0, false));
}
