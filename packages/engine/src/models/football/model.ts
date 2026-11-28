import type {
  EventDataBundle,
  ModelSummary,
  PlayerProfile,
  RiskFactor,
  ScenarioSpec,
  TeamMatchRecord,
  TeamProfile,
  TeamSide,
  TeamStatKey,
} from '../../core/types.ts';
import { estimateRho, dcTau } from '../../fit/dixonColes.ts';
import { fitTeamRatings, pairMoments, sideLinear, teamRating, type TeamRatingFit } from '../../fit/teamRatings.ts';
import { countVector, poissonVector, convolve, probOver, probUnder, type Pmf } from '../../math/distributions.ts';
import { SymMatrix, cholesky } from '../../math/linalg.ts';
import type { Rng } from '../../math/rng.ts';
import { DAY_MS } from '../../math/stats.ts';
import { clamp } from '../../math/special.ts';
import {
  fr,
  memo,
  percentileRank,
  risk,
  signed,
  type FactorComponent,
  type ProbabilityModel,
  type ScenarioCheck,
  type ScenarioDescriptor,
} from '../common.ts';
import { formWindows, homeAwaySplit, restCovariate, restDays } from '../../data/windows.ts';
import { marketQuality, sampleScore } from '../../data/quality.ts';
import { buildPlayerContexts, playerFormIndex, weightedTotals, type PlayerContext } from '../players.ts';
import { describeFootball, footballDefaultScenarios } from './scenarios.ts';

export const FOOTBALL_MODEL_ID = 'football-dixon-coles-glm';
export const FOOTBALL_MODEL_VERSION = '1.0.0';

export const FOOTBALL_DEFAULTS = {
  halfLifeDays: 180,
  longHalfLifeDays: 730,
  shortHalfLifeDays: 45,
  windowDays: 3 * 365,
  priorSdAttack: 0.3,
  priorSdDefence: 0.3,
  priorSdRest: 0.03,
  maxGoals: 10,
  minTeamMatches: 6,
  minLeagueMatches: 50,
  minStatTeamMatches: 6,
  minPlayerMinutes: 450,
  h2hPseudoGoals: 40,
  h2hYears: 5,
  absenceReplacement: 0.5,
  intervalSamples: 200,
  priorFirstHalfShare: 0.45,
  priorFirstHalfStrength: 200,
};

export type FootballConfig = typeof FOOTBALL_DEFAULTS;

export const FOOTBALL_STATS: Array<{ key: TeamStatKey; market: string; label: string; priorSd: number }> = [
  { key: 'corners', market: 'corners', label: 'corners', priorSd: 0.15 },
  { key: 'yellow_cards', market: 'yellow_cards', label: 'cartons jaunes', priorSd: 0.15 },
  { key: 'red_cards', market: 'red_cards', label: 'cartons rouges', priorSd: 0.05 },
  { key: 'shots', market: 'shots', label: 'tirs', priorSd: 0.15 },
  { key: 'shots_on_target', market: 'shots_on_target', label: 'tirs cadrés', priorSd: 0.15 },
  { key: 'fouls', market: 'fouls', label: 'fautes', priorSd: 0.1 },
];

interface StatLatent {
  mh: number;
  ma: number;
  dispersion: number;
}

interface PlayerLatent {
  goalShare: number;
  assistShare: number;
  shots90: number;
  sot90: number;
  minutes: number;
  side: TeamSide;
}

export interface FootballLatent {
  lh: number;
  la: number;
  rho: number;
  s1: number;
  stats: Partial<Record<TeamStatKey, StatLatent>>;
  players: Map<string, PlayerLatent>;
  /** Phase en direct : fraction de match restante et score courant. */
  live?: { remaining: number; hg: number; ag: number };
}

interface StatFit {
  key: TeamStatKey;
  fit: TeamRatingFit;
  mean: number[];
  cov: number[][];
  chol: SymMatrix;
  components: { home: number; homeFor: number; awayAgainst: number; awayFor: number; homeAgainst: number; base: number };
  coverage: number;
  teamCounts: [number, number];
}

interface PlayerModel {
  ctx: PlayerContext;
  side: TeamSide;
  goalA: number;
  goalB: number;
  assistA: number;
  assistB: number;
  goalPriorMean: number;
  assistPriorMean: number;
  shotsShape: number;
  shotsRate: number;
  sotShape: number;
  sotRate: number;
  shotsPrior: number;
  basis: 'xg' | 'goals';
  available: boolean;
  unavailableReason?: string;
}

const POSITION_PRIORS: Record<string, { goal: number; assist: number; shots90: number; sot90: number }> = {
  FW: { goal: 0.22, assist: 0.12, shots90: 2.6, sot90: 1.0 },
  MF: { goal: 0.08, assist: 0.12, shots90: 1.3, sot90: 0.45 },
  DF: { goal: 0.035, assist: 0.05, shots90: 0.6, sot90: 0.2 },
  GK: { goal: 0.0005, assist: 0.003, shots90: 0.01, sot90: 0.003 },
  UNK: { goal: 0.07, assist: 0.08, shots90: 1.2, sot90: 0.4 },
};

function positionKey(pos?: string): keyof typeof POSITION_PRIORS {
  const p = (pos ?? '').toUpperCase();
  if (/^(G|GK|GB|GOAL)/.test(p)) return 'GK';
  if (/^(D|DF|CB|LB|RB|WB|DEF)/.test(p)) return 'DF';
  if (/^(M|MF|CM|DM|AM|MID)/.test(p)) return 'MF';
  if (/^(F|FW|ST|CF|LW|RW|ATT|A)/.test(p)) return 'FW';
  return 'UNK';
}

export interface FootballPrepared {
  model: FootballModel | null;
  reason?: string;
  counts: { home: number; away: number; league: number };
  fit?: TeamRatingFit;
}

export function prepareFootball(bundle: EventDataBundle, matches: TeamMatchRecord[], cfg: FootballConfig = FOOTBALL_DEFAULTS): FootballPrepared {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const homeId = ev.home.id;
  const awayId = ev.away.id;
  const allMatches = matches;

  const covariates = (m: TeamMatchRecord, side: TeamSide) => {
    const own = side === 'home' ? m.homeId : m.awayId;
    const opp = side === 'home' ? m.awayId : m.homeId;
    return [restCovariate(restDays(own, allMatches, m.date)), restCovariate(restDays(opp, allMatches, m.date))];
  };
  const goalValue = (m: TeamMatchRecord, side: TeamSide) => (side === 'home' ? m.homeScore : m.awayScore);
  const base = {
    family: 'poisson' as const,
    cutoff,
    windowDays: cfg.windowDays,
    priorSdOff: cfg.priorSdAttack,
    priorSdDef: cfg.priorSdDefence,
    priorSdHome: 0.5,
    priorSdCov: cfg.priorSdRest,
    value: goalValue,
    covariates,
    nCovariates: 2,
    priorScaleBounds: [0.05, 0.8] as [number, number],
  };
  const main = fitTeamRatings(allMatches, { ...base, halfLifeDays: cfg.halfLifeDays });
  const counts = {
    home: main?.perTeamMatches.get(homeId) ?? 0,
    away: main?.perTeamMatches.get(awayId) ?? 0,
    league: main?.matchesUsed ?? 0,
  };
  if (!main || counts.league < cfg.minLeagueMatches || counts.home < cfg.minTeamMatches || counts.away < cfg.minTeamMatches) {
    return {
      model: null,
      counts,
      reason: `Historique insuffisant : ${counts.home} match(s) pour ${ev.home.name}, ${counts.away} pour ${ev.away.name}, ${counts.league} dans la compétition (minimum ${cfg.minTeamMatches} par équipe et ${cfg.minLeagueMatches} au total).`,
    };
  }
  const long = fitTeamRatings(allMatches, { ...base, halfLifeDays: cfg.longHalfLifeDays })!;
  const short = fitTeamRatings(allMatches, { ...base, halfLifeDays: cfg.shortHalfLifeDays })!;
  return { model: new FootballModel(bundle, allMatches, cutoff, cfg, main, long, short), counts, fit: main };
}

export class FootballModel implements ProbabilityModel<FootballLatent> {
  readonly id = FOOTBALL_MODEL_ID;
  readonly version = FOOTBALL_MODEL_VERSION;
  readonly name = 'Football — Poisson bivarié Dixon-Coles (GLM pénalisé, pondération temporelle)';
  readonly components: FactorComponent[] = [];
  readonly intervalSamples: number;

  private readonly homeId: string;
  private readonly awayId: string;
  private readonly homeName: string;
  private readonly awayName: string;
  private readonly neutral: boolean;
  private readonly rest: { home: number | null; away: number | null };
  private readonly comp: Record<string, [number, number]> = {};
  private readonly etaMean: [number, number];
  private readonly etaChol: SymMatrix;
  private readonly etaCov: number[][];
  private readonly rho: number;
  private readonly rhoSe: number;
  private readonly s1: number;
  private readonly s1A: number;
  private readonly s1B: number;
  private readonly htCoverage: number;
  private readonly statFits = new Map<TeamStatKey, StatFit>();
  private readonly playerModels = new Map<string, PlayerModel>();
  private readonly h2hInfo: { n: number; adjH: number; adjA: number; goalsH: number; goalsA: number; expH: number; expA: number };
  private readonly absence: Record<TeamSide, { adj: number; players: Array<{ id: string; name: string; loss: number; status: string }>; quantified: boolean }>;
  private readonly lineupsConfirmed: boolean;
  private readonly matrix: (l: FootballLatent) => Float64Array;
  private readonly halfMatrices: (l: FootballLatent) => { h1: Float64Array; h2: Float64Array };
  private readonly statPmfs: (l: FootballLatent) => Map<string, Pmf>;

  constructor(
    private readonly bundle: EventDataBundle,
    private readonly matches: TeamMatchRecord[],
    private readonly cutoff: string,
    private readonly cfg: FootballConfig,
    private readonly main: TeamRatingFit,
    private readonly long: TeamRatingFit,
    private readonly short: TeamRatingFit,
  ) {
    const ev = bundle.event;
    this.intervalSamples = cfg.intervalSamples;
    this.homeId = ev.home.id;
    this.awayId = ev.away.id;
    this.homeName = ev.home.name;
    this.awayName = ev.away.name;
    this.neutral = !!ev.neutral;
    this.rest = { home: restDays(this.homeId, matches, ev.startTime), away: restDays(this.awayId, matches, ev.startTime) };
    const xh = [restCovariate(this.rest.home), restCovariate(this.rest.away)];
    const xa = [restCovariate(this.rest.away), restCovariate(this.rest.home)];
    const h = sideLinear(main, this.homeId, this.awayId, !this.neutral, xh)!;
    const a = sideLinear(main, this.awayId, this.homeId, false, xa)!;
    const mom = pairMoments(main, h, a);
    const g = main.glm;
    const ih = main.index.get(this.homeId)!;
    const ia = main.index.get(this.awayId)!;
    const lh = long.index.get(this.homeId);
    const la = long.index.get(this.awayId);
    const ltAttH = lh !== undefined ? long.glm.off[lh] : g.off[ih];
    const ltDefH = lh !== undefined ? long.glm.def[lh] : g.def[ih];
    const ltAttA = la !== undefined ? long.glm.off[la] : g.off[ia];
    const ltDefA = la !== undefined ? long.glm.def[la] : g.def[ia];

    // Décomposition additive des log-taux : [effet sur η_dom, effet sur η_ext]
    this.comp['intercept'] = [g.intercept, g.intercept];
    this.comp['home_adv'] = [this.neutral ? 0 : g.home, 0];
    this.comp['att_base:home'] = [ltAttH, 0];
    this.comp['def_base:away'] = [ltDefA, 0];
    this.comp['att_base:away'] = [0, ltAttA];
    this.comp['def_base:home'] = [0, ltDefH];
    this.comp['form:home'] = [g.off[ih] - ltAttH, g.def[ih] - ltDefH];
    this.comp['form:away'] = [g.def[ia] - ltDefA, g.off[ia] - ltAttA];
    this.comp['rest'] = [g.beta[0] * xh[0] + g.beta[1] * xh[1], g.beta[0] * xa[0] + g.beta[1] * xa[1]];

    // Absences (ajustement structurel à partir des données joueurs)
    this.absence = { home: this.absenceImpact('home'), away: this.absenceImpact('away') };
    this.comp['absences:home'] = [this.absence.home.adj, 0];
    this.comp['absences:away'] = [0, this.absence.away.adj];

    // Confrontations directes (résidu fortement rétréci)
    this.h2hInfo = this.h2hAdjustment();
    this.comp['h2h'] = [this.h2hInfo.adjH, this.h2hInfo.adjA];

    const sumComp = (k: 0 | 1) => Object.values(this.comp).reduce((s, c) => s + c[k], 0);
    this.etaMean = [sumComp(0), sumComp(1)];
    // Garde-fou : la somme des composantes doit retrouver le prédicteur du GLM (+ ajustements)
    const drift = Math.abs(this.etaMean[0] - (mom.mean[0] + this.absence.home.adj + this.h2hInfo.adjH));
    if (drift > 1e-6) throw new Error(`décomposition incohérente (${drift})`);
    this.etaCov = mom.cov;
    this.etaChol = cholesky(SymMatrix.fromArray(mom.cov));

    // Dixon-Coles ρ
    const dcObs = this.dcObservations();
    const rr = estimateRho(dcObs);
    this.rho = rr.rho;
    this.rhoSe = Number.isFinite(rr.se) ? rr.se : 0.03;

    // Part des buts en 1re mi-temps (Beta a posteriori)
    let htG = 0;
    let ftG = 0;
    let htN = 0;
    const cut = Date.parse(cutoff);
    for (const m of main.teams.length ? matches : []) {
      if (Date.parse(m.date) >= cut || m.homeScoreHT === undefined || m.awayScoreHT === undefined) continue;
      htG += m.homeScoreHT + m.awayScoreHT;
      ftG += m.homeScore + m.awayScore;
      htN++;
    }
    this.htCoverage = main.matchesUsed ? htN / main.matchesUsed : 0;
    this.s1A = cfg.priorFirstHalfShare * cfg.priorFirstHalfStrength + htG;
    this.s1B = (1 - cfg.priorFirstHalfShare) * cfg.priorFirstHalfStrength + (ftG - htG);
    this.s1 = this.s1A / (this.s1A + this.s1B);

    this.fitStats();
    this.buildPlayers();
    this.lineupsConfirmed = [this.homeId, this.awayId].every((t) => bundle.lineups.some((l) => l.teamId === t && l.confirmed));
    this.buildComponents();

    this.matrix = memo((l: FootballLatent) => this.scoreMatrix(l));
    this.halfMatrices = memo((l: FootballLatent) => {
      const mh = poissonVector(l.lh * l.s1, cfg.maxGoals);
      const ma = poissonVector(l.la * l.s1, cfg.maxGoals);
      const nh = poissonVector(l.lh * (1 - l.s1), cfg.maxGoals);
      const na = poissonVector(l.la * (1 - l.s1), cfg.maxGoals);
      return { h1: outer(mh, ma), h2: outer(nh, na) };
    });
    this.statPmfs = memo(() => new Map<string, Pmf>());
  }

  /* ------------------------------ état latent ------------------------------ */

  point(exclude?: ReadonlySet<string>): FootballLatent {
    let eh = 0;
    let ea = 0;
    for (const [k, v] of Object.entries(this.comp)) {
      if (exclude?.has(k)) continue;
      eh += v[0];
      ea += v[1];
    }
    const stats: Partial<Record<TeamStatKey, StatLatent>> = {};
    for (const [key, sf] of this.statFits) {
      const c = sf.components;
      const ex = (id: string) => exclude?.has(`${key}:${id}`);
      const mh = c.base + (ex('home_adv') ? 0 : c.home) + (ex('home_for') ? 0 : c.homeFor) + (ex('away_against') ? 0 : c.awayAgainst);
      const ma = c.base + (ex('away_for') ? 0 : c.awayFor) + (ex('home_against') ? 0 : c.homeAgainst);
      stats[key] = { mh: Math.exp(mh), ma: Math.exp(ma), dispersion: Math.max(1, sf.fit.glm.dispersion) };
    }
    const players = new Map<string, PlayerLatent>();
    const noShare = exclude?.has('player_share');
    for (const [id, pm] of this.playerModels) {
      if (!pm.available) continue;
      players.set(id, {
        goalShare: noShare ? pm.goalPriorMean : pm.goalA / (pm.goalA + pm.goalB),
        assistShare: noShare ? pm.assistPriorMean : pm.assistA / (pm.assistA + pm.assistB),
        shots90: noShare ? pm.shotsPrior : pm.shotsShape / pm.shotsRate,
        sot90: noShare ? pm.shotsPrior * 0.37 : pm.sotShape / pm.sotRate,
        minutes: pm.ctx.expectedMinutes ?? 0,
        side: pm.side,
      });
    }
    return { lh: Math.exp(eh), la: Math.exp(ea), rho: this.rho, s1: this.s1, stats, players, live: this.liveState() };
  }

  sample(rng: Rng): FootballLatent {
    const z0 = rng.normal();
    const z1 = rng.normal();
    const L = this.etaChol;
    const eh = this.etaMean[0] + L.get(0, 0) * z0;
    const ea = this.etaMean[1] + L.get(1, 0) * z0 + L.get(1, 1) * z1;
    const stats: Partial<Record<TeamStatKey, StatLatent>> = {};
    for (const [key, sf] of this.statFits) {
      const u0 = rng.normal();
      const u1 = rng.normal();
      const mh = sf.mean[0] + sf.chol.get(0, 0) * u0;
      const ma = sf.mean[1] + sf.chol.get(1, 0) * u0 + sf.chol.get(1, 1) * u1;
      stats[key] = { mh: Math.exp(mh), ma: Math.exp(ma), dispersion: Math.max(1, sf.fit.glm.dispersion) };
    }
    const players = new Map<string, PlayerLatent>();
    for (const [id, pm] of this.playerModels) {
      if (!pm.available) continue;
      players.set(id, {
        goalShare: rng.beta(pm.goalA, pm.goalB),
        assistShare: rng.beta(pm.assistA, pm.assistB),
        shots90: rng.gamma(pm.shotsShape) / pm.shotsRate,
        sot90: rng.gamma(pm.sotShape) / pm.sotRate,
        minutes: pm.ctx.expectedMinutes ?? 0,
        side: pm.side,
      });
    }
    const rho = clamp(this.rho + this.rhoSe * rng.normal(), -0.25, 0.25);
    const s1 = rng.beta(this.s1A, this.s1B);
    return { lh: Math.exp(eh), la: Math.exp(ea), rho, s1, stats, players, live: this.liveState() };
  }

  private liveState(): FootballLatent['live'] {
    const live = this.bundle.event.live;
    if (this.bundle.event.status !== 'live' || !live || live.minute === undefined || live.homeScore === undefined || live.awayScore === undefined)
      return undefined;
    return { remaining: clamp((90 - live.minute) / 90, 0, 1), hg: live.homeScore, ag: live.awayScore };
  }

  /* ------------------------------ matrices de score ------------------------------ */

  private scoreMatrix(l: FootballLatent): Float64Array {
    const n = this.cfg.maxGoals + 1;
    if (l.live) {
      // En direct : buts restants ~ Poisson(λ × fraction restante), décalés du score courant.
      const rh = poissonVector(l.lh * l.live.remaining, this.cfg.maxGoals);
      const ra = poissonVector(l.la * l.live.remaining, this.cfg.maxGoals);
      const out = new Float64Array(n * n);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const fi = i + l.live.hg;
          const fj = j + l.live.ag;
          if (fi < n && fj < n) out[fi * n + fj] += rh[i] * ra[j];
        }
      return normalizeMatrix(out);
    }
    const ph = poissonVector(l.lh, this.cfg.maxGoals);
    const pa = poissonVector(l.la, this.cfg.maxGoals);
    const out = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) out[i * n + j] = ph[i] * pa[j] * (i <= 1 && j <= 1 ? Math.max(0, dcTau(i, j, l.lh, l.la, l.rho)) : 1);
    return normalizeMatrix(out);
  }

  /* ------------------------------ probabilités ------------------------------ */

  probability(l: FootballLatent, spec: ScenarioSpec): number | null {
    const n = this.cfg.maxGoals + 1;
    const M = this.matrix(l);
    const sumWhere = (pred: (i: number, j: number) => boolean, mat = M) => {
      let s = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (pred(i, j)) s += mat[i * n + j];
      return s;
    };
    const sel = spec.selection;
    const line = spec.line ?? 0;
    const period = spec.period ?? 'FT';
    if (l.live && !LIVE_MARKETS.has(spec.market)) return null;

    if (period === '1H' || period === '2H') {
      const hm = this.halfMatrices(l);
      const mat = period === '1H' ? hm.h1 : hm.h2;
      switch (spec.market) {
        case 'match_result':
          return sumWhere((i, j) => (sel === 'home' ? i > j : sel === 'away' ? i < j : i === j), mat);
        case 'total_goals':
          return sel === 'over' ? sumWhere((i, j) => i + j > line, mat) : sumWhere((i, j) => i + j < line, mat);
        case 'btts':
          return sel === 'yes' ? sumWhere((i, j) => i > 0 && j > 0, mat) : sumWhere((i, j) => i === 0 || j === 0, mat);
        default:
          return null;
      }
    }

    switch (spec.market) {
      case 'match_result':
        return sumWhere((i, j) => (sel === 'home' ? i > j : sel === 'away' ? i < j : i === j));
      case 'double_chance':
        return sumWhere((i, j) => (sel === '1X' ? i >= j : sel === 'X2' ? i <= j : i !== j));
      case 'draw_no_bet': {
        const ph = sumWhere((i, j) => i > j);
        const pa = sumWhere((i, j) => i < j);
        return sel === 'home' ? ph / (ph + pa) : pa / (ph + pa);
      }
      case 'total_goals':
        return sel === 'over' ? sumWhere((i, j) => i + j > line) : sumWhere((i, j) => i + j < line);
      case 'team_total': {
        const f = (i: number, j: number) => (spec.side === 'home' ? i : j);
        return sel === 'over' ? sumWhere((i, j) => f(i, j) > line) : sumWhere((i, j) => f(i, j) < line);
      }
      case 'btts':
        return sel === 'yes' ? sumWhere((i, j) => i > 0 && j > 0) : sumWhere((i, j) => i === 0 || j === 0);
      case 'clean_sheet':
        return sumWhere((i, j) => (spec.side === 'home' ? j === 0 : i === 0));
      case 'win_to_nil':
        return sumWhere((i, j) => (spec.side === 'home' ? i > j && j === 0 : j > i && i === 0));
      case 'exact_score': {
        const [a, b] = sel.split('-').map(Number);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a >= n || b >= n) return null;
        return M[a * n + b];
      }
      case 'handicap': {
        // Handicap appliqué à l'équipe `side` : P(écart_side + ligne > 0)
        const sgn = spec.side === 'home' ? 1 : -1;
        return sumWhere((i, j) => sgn * (i - j) + line > 0);
      }
      case 'first_to_score': {
        if (l.live) return null;
        const p00 = M[0];
        const ph = l.lh / (l.lh + l.la);
        return sel === 'none' ? p00 : sel === 'home' ? (1 - p00) * ph : (1 - p00) * (1 - ph);
      }
      case 'ht_ft': {
        const t = this.htftTable(l);
        return t.get(sel) ?? null;
      }
      case 'win_either_half':
      case 'win_both_halves': {
        const { h1, h2 } = this.halfMatrices(l);
        const win = (mat: Float64Array) => {
          let s = 0;
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (spec.side === 'home' ? i > j : j > i) s += mat[i * n + j];
          return s;
        };
        const w1 = win(h1);
        const w2 = win(h2);
        return spec.market === 'win_both_halves' ? w1 * w2 : 1 - (1 - w1) * (1 - w2);
      }
      case 'highest_scoring_half': {
        const t1 = poissonVector((l.lh + l.la) * l.s1, 15);
        const t2 = poissonVector((l.lh + l.la) * (1 - l.s1), 15);
        let p1 = 0;
        let eq = 0;
        for (let a = 0; a < t1.length; a++)
          for (let b = 0; b < t2.length; b++) {
            if (a > b) p1 += t1[a] * t2[b];
            else if (a === b) eq += t1[a] * t2[b];
          }
        return sel === '1H' ? p1 : sel === 'equal' ? eq : 1 - p1 - eq;
      }
      case 'player_goal':
      case 'player_assist':
      case 'player_goal_or_assist':
      case 'player_shots':
      case 'player_shots_on_target':
        return this.playerProbability(l, spec);
      default: {
        const stat = FOOTBALL_STATS.find((s) => s.market === spec.market || `team_${s.market}` === spec.market);
        if (!stat) return null;
        const st = l.stats[stat.key];
        if (!st) return null;
        const pmf = this.statPmf(l, stat.key, spec.market.startsWith('team_') ? spec.side ?? 'home' : 'total');
        if (sel === 'over') return probOver(pmf, line);
        if (sel === 'under') return probUnder(pmf, line);
        if (sel === 'yes') return probOver(pmf, 0.5);
        if (sel === 'no') return probUnder(pmf, 0.5);
        return null;
      }
    }
  }

  private readonly htftCache = new WeakMap<FootballLatent, Map<string, number>>();
  /** Table mi-temps / fin de match (9 combinaisons), calculée une fois par état latent. */
  private htftTable(l: FootballLatent): Map<string, number> {
    let t = this.htftCache.get(l);
    if (t) return t;
    const n = this.cfg.maxGoals + 1;
    const { h1, h2 } = this.halfMatrices(l);
    // distribution de l'écart en 2e mi-temps
    const off = n - 1;
    const d2 = new Float64Array(2 * n - 1);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d2[i - j + off] += h2[i * n + j];
    const res = (x: number) => (x > 0 ? 'home' : x < 0 ? 'away' : 'draw');
    t = new Map<string, number>();
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const p1 = h1[i * n + j];
        if (p1 < 1e-14) continue;
        const ht = res(i - j);
        for (let k = 0; k < d2.length; k++) {
          const key = `${ht}/${res(i - j + k - off)}`;
          t.set(key, (t.get(key) ?? 0) + p1 * d2[k]);
        }
      }
    this.htftCache.set(l, t);
    return t;
  }

  private statPmf(l: FootballLatent, key: TeamStatKey, which: TeamSide | 'total'): Pmf {
    const cache = this.statPmfs(l);
    const ck = `${key}|${which}`;
    let p = cache.get(ck);
    if (p) return p;
    const st = l.stats[key]!;
    const ph = countVector(st.mh, st.mh * st.dispersion);
    const pa = countVector(st.ma, st.ma * st.dispersion);
    p = which === 'home' ? ph : which === 'away' ? pa : convolve(ph, pa);
    cache.set(ck, p);
    return p;
  }

  private teamFactor(l: FootballLatent, side: TeamSide): number {
    // Volume offensif attendu de l'équipe dans ce match / volume moyen de l'équipe
    const ref = this.teamAverageRate(side);
    return (side === 'home' ? l.lh : l.la) / ref;
  }

  private teamAverageRate(side: TeamSide): number {
    const g = this.main.glm;
    const i = this.main.index.get(side === 'home' ? this.homeId : this.awayId)!;
    return Math.exp(g.intercept + 0.5 * g.home + g.off[i]);
  }

  private playerProbability(l: FootballLatent, spec: ScenarioSpec): number | null {
    const p = spec.playerId ? l.players.get(spec.playerId) : undefined;
    if (!p) return null;
    const lt = p.side === 'home' ? l.lh : l.la;
    const frac = p.minutes / 90;
    const line = spec.line ?? 0.5;
    const poissonOver = (lambda: number) => {
      const v = poissonVector(lambda, 20);
      return probOver(v, line);
    };
    switch (spec.market) {
      case 'player_goal':
        return poissonOver(lt * p.goalShare * frac);
      case 'player_assist':
        return poissonOver(lt * p.assistShare * frac);
      case 'player_goal_or_assist':
        return poissonOver(lt * (p.goalShare + p.assistShare) * frac);
      case 'player_shots':
      case 'player_shots_on_target': {
        const rate = spec.market === 'player_shots' ? p.shots90 : p.sot90;
        const mean = rate * frac * this.teamFactor(l, p.side);
        // Sur-dispersion intrinsèque match à match (taille 6, valeur usuelle pour les tirs)
        const pmf = countVector(mean, mean + (mean * mean) / 6, 25);
        return spec.selection === 'under' ? probUnder(pmf, line) : probOver(pmf, line);
      }
      default:
        return null;
    }
  }

  /* ------------------------------ vérifications ------------------------------ */

  check(spec: ScenarioSpec): ScenarioCheck {
    const baseQ = this.globalQuality;
    const nMin = Math.min(this.main.perTeamMatches.get(this.homeId) ?? 0, this.main.perTeamMatches.get(this.awayId) ?? 0);
    const risks: RiskFactor[] = [];
    const isLive = !!this.liveState();
    if (isLive && !LIVE_MARKETS.has(spec.market))
      return { ok: false, reason: 'Ce marché n’est pas recalculé en direct.', dataQuality: baseQ, observations: nMin, risks };
    if (spec.period === '1H' || spec.period === '2H' || ['ht_ft', 'win_either_half', 'win_both_halves', 'highest_scoring_half'].includes(spec.market)) {
      if (this.htCoverage < 0.5)
        return { ok: false, reason: 'Scores à la mi-temps absents ou trop partiels dans les données.', dataQuality: baseQ, observations: 0, risks };
      risks.push(risk('ht_independence', 'Hypothèse d’indépendance des mi-temps', 'low', 'Les deux mi-temps sont modélisées comme des processus de Poisson indépendants (sans correction Dixon-Coles).'));
      return { ok: true, dataQuality: marketQuality(baseQ, this.htCoverage, nMin, 30), observations: nMin, risks };
    }
    if (spec.market.startsWith('player_')) return this.checkPlayer(spec, baseQ);
    const stat = FOOTBALL_STATS.find((s) => s.market === spec.market || `team_${s.market}` === spec.market);
    if (stat) {
      const sf = this.statFits.get(stat.key);
      if (!sf)
        return { ok: false, reason: `Statistiques de ${stat.label} indisponibles ou insuffisantes dans les données.`, dataQuality: baseQ, observations: 0, risks };
      const n = Math.min(...sf.teamCounts);
      if (stat.key === 'yellow_cards' || stat.key === 'red_cards')
        risks.push(risk('referee', 'Arbitre non pris en compte', 'medium', 'Aucune donnée d’arbitre n’est intégrée ; la sévérité de l’arbitre influence fortement les cartons.'));
      if (sf.fit.glm.dispersion > 1.3)
        risks.push(risk('overdispersion', 'Forte variabilité', 'low', `Sur-dispersion estimée ×${fr(sf.fit.glm.dispersion, 2)} (modélisée par binomiale négative).`));
      return { ok: true, dataQuality: marketQuality(baseQ, sf.coverage, n, 30), observations: n, risks };
    }
    if (this.describe(spec) === null) return { ok: false, reason: 'Scénario non reconnu.', dataQuality: baseQ, observations: 0, risks };
    return { ok: true, dataQuality: baseQ, observations: nMin, risks };
  }

  private checkPlayer(spec: ScenarioSpec, baseQ: number): ScenarioCheck {
    const pm = spec.playerId ? this.playerModels.get(spec.playerId) : undefined;
    const risks: RiskFactor[] = [];
    if (!pm) return { ok: false, reason: 'Aucune donnée individuelle pour ce joueur.', dataQuality: 0, observations: 0, risks };
    if (!pm.available) return { ok: false, reason: pm.unavailableReason, dataQuality: 0, observations: pm.ctx.games.length, risks };
    if (!pm.ctx.lineupConfirmed)
      risks.push(risk('lineup', 'Composition non confirmée', 'medium', `Temps de jeu estimé à ${fr(pm.ctx.expectedMinutes ?? 0, 0)} min à partir des matchs récents.`));
    if (pm.ctx.status === 'doubtful') risks.push(risk('doubtful', 'Joueur incertain', 'high', pm.ctx.statusReason ?? 'Statut incertain signalé par la source.'));
    if (pm.basis === 'goals')
      risks.push(risk('no_xg', 'Pas d’xG disponible', 'low', 'La part de buts est estimée sur les buts réels (plus bruités que l’xG).'));
    const q = Math.round(0.5 * baseQ + 0.5 * sampleScore(pm.ctx.totalMinutes / 90, 20));
    return { ok: true, dataQuality: q, observations: pm.ctx.games.length, risks };
  }

  describe(spec: ScenarioSpec): ScenarioDescriptor | null {
    const pname = spec.playerId ? this.playerModels.get(spec.playerId)?.ctx.info.name ?? spec.playerId : undefined;
    return describeFootball(spec, this.homeName, this.awayName, pname);
  }

  defaultScenarios(): ScenarioSpec[] {
    const pt = this.point();
    const statMeans: Record<string, number> = {};
    for (const [k, v] of Object.entries(pt.stats)) if (v) statMeans[k] = v.mh + v.ma;
    const teamStatMeans: Record<string, [number, number]> = {};
    for (const [k, v] of Object.entries(pt.stats)) if (v) teamStatMeans[k] = [v.mh, v.ma];
    const players = [...this.playerModels.values()]
      .filter((p) => p.available && (p.ctx.expectedMinutes ?? 0) >= 20)
      .sort((a, b) => b.goalA / (b.goalA + b.goalB) - a.goalA / (a.goalA + a.goalB))
      .map((p) => ({ id: p.ctx.info.id, position: positionKey(p.ctx.info.position) }));
    return footballDefaultScenarios({
      statMeans,
      teamStatMeans,
      players,
      matrix: this.matrix(pt),
      maxGoals: this.cfg.maxGoals,
      live: !!pt.live,
      hasHalfTime: this.htCoverage >= 0.5,
    });
  }

  /* ------------------------------ composantes & explications ------------------------------ */

  private buildComponents(): void {
    const g = this.main.glm;
    const avg = Math.exp(g.intercept);
    const isGoalMarket = (s: ScenarioSpec) => !FOOTBALL_STATS.some((x) => x.market === s.market || `team_${x.market}` === s.market);
    const pctGoals = (x: number) => `${x >= 0 ? '+' : '−'}${fr(Math.abs(Math.expm1(x)) * 100, 0)} %`;
    const hr = teamRating(this.main, this.homeId)!;
    const ar = teamRating(this.main, this.awayId)!;
    const add = (c: FactorComponent) => this.components.push(c);
    if (!this.neutral)
      add({
        id: 'home_adv',
        label: `Avantage du terrain (${this.homeName})`,
        detail: `Effet domicile estimé sur la compétition : ${signed(g.home)} en log-taux (${pctGoals(g.home)} de buts à domicile), ±${fr(Math.sqrt(g.cov.get(1, 1)))}.`,
        appliesTo: isGoalMarket,
      });
    add({
      id: 'att_base:home',
      label: `Force offensive de fond de ${this.homeName}`,
      detail: `Rating d’attaque de long terme ${signed(this.comp['att_base:home'][0])} (${pctGoals(this.comp['att_base:home'][0])} de buts vs une équipe moyenne).`,
      appliesTo: isGoalMarket,
    });
    add({
      id: 'def_base:away',
      label: `Défense de fond de ${this.awayName}`,
      detail: `Perméabilité défensive de long terme ${signed(this.comp['def_base:away'][0])} (${pctGoals(this.comp['def_base:away'][0])} de buts concédés vs moyenne).`,
      appliesTo: isGoalMarket,
    });
    add({
      id: 'att_base:away',
      label: `Force offensive de fond de ${this.awayName}`,
      detail: `Rating d’attaque de long terme ${signed(this.comp['att_base:away'][1])} (${pctGoals(this.comp['att_base:away'][1])} de buts vs une équipe moyenne).`,
      appliesTo: isGoalMarket,
    });
    add({
      id: 'def_base:home',
      label: `Défense de fond de ${this.homeName}`,
      detail: `Perméabilité défensive de long terme ${signed(this.comp['def_base:home'][1])} (${pctGoals(this.comp['def_base:home'][1])} de buts concédés vs moyenne).`,
      appliesTo: isGoalMarket,
    });
    for (const side of ['home', 'away'] as const) {
      const c = this.comp[`form:${side}`];
      const name = side === 'home' ? this.homeName : this.awayName;
      const attDelta = side === 'home' ? c[0] : c[1];
      const defDelta = side === 'home' ? c[1] : c[0];
      add({
        id: `form:${side}`,
        label: `Forme récente de ${name}`,
        detail: `Écart entre la force récente (demi-vie ${this.cfg.halfLifeDays} j) et la force de long terme (${this.cfg.longHalfLifeDays} j) : attaque ${signed(attDelta)}, perméabilité défensive ${signed(defDelta)}.`,
        appliesTo: isGoalMarket,
      });
    }
    if (this.rest.home !== null || this.rest.away !== null)
      add({
        id: 'rest',
        label: 'Repos / enchaînement des matchs',
        detail: `Jours de repos : ${this.homeName} ${this.rest.home === null ? 'inconnu' : fr(this.rest.home, 0)}, ${this.awayName} ${this.rest.away === null ? 'inconnu' : fr(this.rest.away, 0)}. Effet estimé par jour : attaque ${signed(g.beta[0], 3)}, adversaire ${signed(g.beta[1], 3)} (log-taux).`,
        appliesTo: isGoalMarket,
      });
    for (const side of ['home', 'away'] as const) {
      const ab = this.absence[side];
      if (!ab.players.length) continue;
      const name = side === 'home' ? this.homeName : this.awayName;
      add({
        id: `absences:${side}`,
        label: `Absences de ${name}`,
        detail: ab.quantified
          ? `Joueurs absents/incertains : ${ab.players.map((p) => `${p.name} (${p.status}, −${fr(100 * p.loss, 1)} % du volume offensif)`).join(', ')}. Hypothèse : un remplaçant compense ${fr(100 * this.cfg.absenceReplacement, 0)} % de la contribution.`
          : `Absences signalées (${ab.players.map((p) => p.name).join(', ')}) mais impact non quantifiable faute de statistiques individuelles.`,
        appliesTo: isGoalMarket,
      });
    }
    if (this.h2hInfo.n > 0)
      add({
        id: 'h2h',
        label: 'Historique des confrontations directes',
        detail: `${this.h2hInfo.n} confrontation(s) : ${fr(this.h2hInfo.goalsH, 0)} buts pour ${this.homeName} (attendus ${fr(this.h2hInfo.expH, 1)}), ${fr(this.h2hInfo.goalsA, 0)} pour ${this.awayName} (attendus ${fr(this.h2hInfo.expA, 1)}). Résidu fortement rétréci (pseudo-effectif ${this.cfg.h2hPseudoGoals} buts).`,
        appliesTo: isGoalMarket,
      });
    for (const [key, sf] of this.statFits) {
      const st = FOOTBALL_STATS.find((s) => s.key === key)!;
      const applies = (s: ScenarioSpec) => s.market === st.market || s.market === `team_${st.market}`;
      const c = sf.components;
      const mk = (id: string, label: string, v: number) =>
        add({ id: `${key}:${id}`, label, detail: `Effet ${signed(v)} en log-taux (${pctGoals(v)} de ${st.label}).`, appliesTo: applies });
      if (!this.neutral) mk('home_adv', `Effet domicile sur les ${st.label}`, c.home);
      mk('home_for', `${this.homeName} : volume de ${st.label} obtenus`, c.homeFor);
      mk('away_against', `${this.awayName} : ${st.label} concédés`, c.awayAgainst);
      mk('away_for', `${this.awayName} : volume de ${st.label} obtenus`, c.awayFor);
      mk('home_against', `${this.homeName} : ${st.label} concédés`, c.homeAgainst);
    }
    if (this.playerModels.size)
      add({
        id: 'player_share',
        label: 'Contribution individuelle du joueur',
        detail: 'Part des buts/passes/tirs de l’équipe attribuable au joueur, comparée à la moyenne de son poste.',
        appliesTo: (s) => s.market.startsWith('player_'),
        detailFor: (s) => {
          const pm = s.playerId ? this.playerModels.get(s.playerId) : undefined;
          if (!pm) return '';
          const gs = pm.goalA / (pm.goalA + pm.goalB);
          const as = pm.assistA / (pm.assistA + pm.assistB);
          return `${pm.ctx.info.name} : ${fr(100 * gs, 1)} % des buts de l’équipe quand il joue (moyenne du poste ${fr(100 * pm.goalPriorMean, 1)} %), ${fr(100 * as, 1)} % des passes décisives, ${fr(pm.shotsShape / pm.shotsRate, 2)} tirs/90 — base ${pm.basis === 'xg' ? 'xG' : 'buts'} sur ${fr(pm.ctx.totalMinutes, 0)} min.`;
        },
      });
    void avg;
    void hr;
    void ar;
  }

  /* ------------------------------ sous-modèles ------------------------------ */

  private dcObservations() {
    const cut = Date.parse(this.cutoff);
    const out: Array<{ hg: number; ag: number; lh: number; la: number; w: number }> = [];
    const g = this.main.glm;
    for (const m of this.matches) {
      const d = Date.parse(m.date);
      if (d >= cut || cut - d > this.cfg.windowDays * DAY_MS) continue;
      const ih = this.main.index.get(m.homeId);
      const ia = this.main.index.get(m.awayId);
      if (ih === undefined || ia === undefined) continue;
      const lh = Math.exp(g.intercept + (m.neutral ? 0 : g.home) + g.off[ih] + g.def[ia]);
      const la = Math.exp(g.intercept + g.off[ia] + g.def[ih]);
      out.push({ hg: m.homeScore, ag: m.awayScore, lh, la, w: Math.pow(0.5, (cut - d) / DAY_MS / this.cfg.halfLifeDays) });
    }
    return out;
  }

  private h2hAdjustment() {
    const g = this.main.glm;
    const cut = Date.parse(this.cutoff);
    let goalsH = 0;
    let goalsA = 0;
    let expH = 0;
    let expA = 0;
    let n = 0;
    for (const m of this.matches) {
      const d = Date.parse(m.date);
      if (d >= cut || cut - d > this.cfg.h2hYears * 365.25 * DAY_MS) continue;
      const direct = m.homeId === this.homeId && m.awayId === this.awayId;
      const reverse = m.homeId === this.awayId && m.awayId === this.homeId;
      if (!direct && !reverse) continue;
      const ih = this.main.index.get(m.homeId)!;
      const ia = this.main.index.get(m.awayId)!;
      const eh = Math.exp(g.intercept + (m.neutral ? 0 : g.home) + g.off[ih] + g.def[ia]);
      const ea = Math.exp(g.intercept + g.off[ia] + g.def[ih]);
      if (direct) {
        goalsH += m.homeScore;
        goalsA += m.awayScore;
        expH += eh;
        expA += ea;
      } else {
        goalsH += m.awayScore;
        goalsA += m.homeScore;
        expH += ea;
        expA += eh;
      }
      n++;
    }
    const k = this.cfg.h2hPseudoGoals;
    const adjH = n ? Math.log((goalsH + k) / (expH + k)) : 0;
    const adjA = n ? Math.log((goalsA + k) / (expA + k)) : 0;
    return { n, adjH, adjA, goalsH, goalsA, expH, expA };
  }

  private absenceImpact(side: TeamSide) {
    const teamId = side === 'home' ? this.homeId : this.awayId;
    const reports = this.bundle.availability.filter((a) => a.teamId === teamId && a.status !== 'available');
    const players: Array<{ id: string; name: string; loss: number; status: string }> = [];
    if (!reports.length) return { adj: 0, players, quantified: false };
    const ctxs = buildPlayerContexts(teamId, this.bundle.players, this.bundle.playerGames, this.matches, [], [], {
      cutoff: this.cutoff,
      windowDays: 365,
      halfLifeDays: this.cfg.halfLifeDays,
      recentTeamMatchesN: 5,
      fullGame: 90,
      typicalSubMinutes: 20,
    });
    const teamGoalsOnPitch = (c: PlayerContext) => this.teamGoalsOnPitch(c);
    let loss = 0;
    let quantified = false;
    for (const r of reports) {
      const c = ctxs.find((x) => x.info.id === r.playerId);
      const name = this.bundle.players.find((p) => p.id === r.playerId)?.name ?? r.playerId;
      if (!c) {
        players.push({ id: r.playerId, name, loss: 0, status: r.status });
        continue;
      }
      quantified = true;
      const g = weightedTotals(c, 'goals');
      const a = weightedTotals(c, 'assists');
      const tg = teamGoalsOnPitch(c);
      const share = tg > 0 ? clamp((g.value + 0.5 * a.value) / tg, 0, 0.6) : 0;
      // Implication récente (5 derniers matchs) pour éviter de compter deux fois une absence déjà ancienne
      const recentShare = c.recentTeamMatches ? c.games.filter((x) => x.minutes > 0).slice(0, 5).length / c.recentTeamMatches : 0;
      const recentMinutes = c.recentTeamMatches ? Math.min(1, c.games.slice(0, 5).reduce((s, x) => s + x.minutes, 0) / (90 * c.recentTeamMatches)) : 0;
      const weight = r.status === 'doubtful' ? 0.5 : 1;
      const l = share * Math.min(1, recentShare) * recentMinutes * weight * (1 - this.cfg.absenceReplacement);
      loss += l;
      players.push({ id: r.playerId, name, loss: l, status: r.status });
    }
    return { adj: Math.log(Math.max(0.6, 1 - loss)), players, quantified };
  }

  /** Buts de l'équipe pendant la présence du joueur (approximation : buts × minutes/90), pondérés. */
  private matchById: Map<string, TeamMatchRecord> | null = null;
  private teamGoalsOnPitch(c: PlayerContext, key: 'goals' | 'xg' = 'goals'): number {
    const byId = (this.matchById ??= new Map(this.matches.map((m) => [m.id, m])));
    let s = 0;
    for (let i = 0; i < c.games.length; i++) {
      const g = c.games[i];
      const m = byId.get(g.matchId);
      if (!m) continue;
      const home = m.homeId === g.teamId;
      const v = key === 'goals' ? (home ? m.homeScore : m.awayScore) : home ? m.stats?.home.xg : m.stats?.away.xg;
      if (typeof v !== 'number') continue;
      s += c.weights[i] * v * Math.min(1, g.minutes / 90);
    }
    return s;
  }

  private fitStats(): void {
    for (const st of FOOTBALL_STATS) {
      const val = (m: TeamMatchRecord, side: TeamSide) => {
        const v = m.stats?.[side]?.[st.key];
        return typeof v === 'number' ? v : null;
      };
      const fit = fitTeamRatings(this.matches, {
        family: 'poisson',
        cutoff: this.cutoff,
        halfLifeDays: this.cfg.halfLifeDays,
        windowDays: this.cfg.windowDays,
        priorSdOff: st.priorSd,
        priorSdDef: st.priorSd,
        priorSdHome: 0.5,
        value: val,
        priorScaleBounds: [0.02, 0.6],
      });
      if (!fit || fit.matchesUsed < this.cfg.minLeagueMatches) continue;
      const nh = fit.perTeamMatches.get(this.homeId) ?? 0;
      const na = fit.perTeamMatches.get(this.awayId) ?? 0;
      if (nh < this.cfg.minStatTeamMatches || na < this.cfg.minStatTeamMatches) continue;
      const h = sideLinear(fit, this.homeId, this.awayId, !this.neutral)!;
      const a = sideLinear(fit, this.awayId, this.homeId, false)!;
      const mom = pairMoments(fit, h, a);
      const g = fit.glm;
      const ih = fit.index.get(this.homeId)!;
      const ia = fit.index.get(this.awayId)!;
      this.statFits.set(st.key, {
        key: st.key,
        fit,
        mean: mom.mean,
        cov: mom.cov,
        chol: cholesky(SymMatrix.fromArray(mom.cov)),
        components: {
          base: g.intercept,
          home: this.neutral ? 0 : g.home,
          homeFor: g.off[ih],
          awayAgainst: g.def[ia],
          awayFor: g.off[ia],
          homeAgainst: g.def[ih],
        },
        coverage: this.main.matchesUsed ? Math.min(1, fit.matchesUsed / this.main.matchesUsed) : 0,
        teamCounts: [nh, na],
      });
    }
  }

  private buildPlayers(): void {
    for (const side of ['home', 'away'] as const) {
      const teamId = side === 'home' ? this.homeId : this.awayId;
      const ctxs = buildPlayerContexts(teamId, this.bundle.players, this.bundle.playerGames, this.matches, this.bundle.availability, this.bundle.lineups, {
        cutoff: this.cutoff,
        windowDays: 365,
        halfLifeDays: this.cfg.halfLifeDays,
        recentTeamMatchesN: 5,
        fullGame: 90,
        typicalSubMinutes: 20,
      });
      for (const ctx of ctxs) {
        const pos = POSITION_PRIORS[positionKey(ctx.info.position)];
        const xgCov = weightedTotals(ctx, 'xg');
        const teamXg = this.teamGoalsOnPitch(ctx, 'xg');
        const useXg = xgCov.coverage >= 0.7 && teamXg > 0;
        const goals = useXg ? xgCov.value : weightedTotals(ctx, 'goals').value;
        const tg = useXg ? teamXg : this.teamGoalsOnPitch(ctx, 'goals');
        const assists = weightedTotals(ctx, 'assists').value;
        const shots = weightedTotals(ctx, 'shots');
        const sot = weightedTotals(ctx, 'shots_on_target');
        const kappa = 8;
        const goalA = pos.goal * kappa + goals;
        const goalB = (1 - pos.goal) * kappa + Math.max(0, tg - goals);
        const assistA = pos.assist * kappa + assists;
        const assistB = (1 - pos.assist) * kappa + Math.max(0, tg - assists);
        const prior90 = 3; // a priori équivalent à 3 matchs complets
        const shotsShape = pos.shots90 * prior90 + shots.value;
        const shotsRate = prior90 + shots.minutes / 90;
        const sotShape = pos.sot90 * prior90 + sot.value;
        const sotRate = prior90 + sot.minutes / 90;
        let available = true;
        let reason: string | undefined;
        if (ctx.status === 'out' || ctx.status === 'suspended') {
          available = false;
          reason = `Joueur ${ctx.status === 'out' ? 'absent' : 'suspendu'}${ctx.statusReason ? ` (${ctx.statusReason})` : ''} selon la dernière information disponible.`;
        } else if (ctx.lineup === 'not_in_squad') {
          available = false;
          reason = 'Absent de la feuille de match officielle.';
        } else if (ctx.totalMinutes < this.cfg.minPlayerMinutes) {
          available = false;
          reason = `Temps de jeu insuffisant dans les données (${fr(ctx.totalMinutes, 0)} min, minimum ${this.cfg.minPlayerMinutes}).`;
        } else if (ctx.expectedMinutes === null || (ctx.expectedMinutes < 10 && ctx.lineup !== 'starter')) {
          available = false;
          reason = 'Temps de jeu attendu trop faible ou non estimable (peu utilisé récemment).';
        }
        this.playerModels.set(ctx.info.id, {
          ctx,
          side,
          goalA,
          goalB,
          assistA,
          assistB,
          goalPriorMean: pos.goal,
          assistPriorMean: pos.assist,
          shotsShape: Math.max(shotsShape, 0.05),
          shotsRate,
          sotShape: Math.max(sotShape, 0.02),
          sotRate,
          shotsPrior: pos.shots90,
          basis: useXg ? 'xg' : 'goals',
          available,
          unavailableReason: reason,
        });
      }
    }
  }

  /* ------------------------------ résumés ------------------------------ */

  private get globalQuality(): number {
    return this._globalQuality;
  }
  private _globalQuality = 70;
  setGlobalQuality(q: number): void {
    this._globalQuality = q;
  }

  summary(): ModelSummary {
    const pt = this.point();
    const g = this.main.glm;
    const seH = pt.lh * Math.sqrt(this.etaCov[0][0]);
    const seA = pt.la * Math.sqrt(this.etaCov[1][1]);
    return {
      id: this.id,
      version: this.version,
      name: this.name,
      description:
        'Taux de buts de chaque équipe estimés par un GLM de Poisson pénalisé (attaque, défense, avantage du terrain, repos), pondéré dans le temps, puis matrice des scores avec correction Dixon-Coles des scores faibles. Tous les marchés de buts sont dérivés de cette matrice ; corners/cartons/tirs ont leurs propres GLM (binomiale négative si sur-dispersion).',
      methodology: [
        `Pondération temporelle exponentielle (demi-vie ${this.cfg.halfLifeDays} jours, historique max ${Math.round(this.cfg.windowDays / 365)} ans).`,
        'Écarts-types a priori des ratings estimés par Bayes empirique (rétrécissement vers la moyenne).',
        `Correction Dixon-Coles ρ = ${fr(this.rho, 3)} (±${fr(this.rhoSe, 3)}).`,
        `Part des buts en 1re mi-temps : ${fr(100 * this.s1, 1)} % (a posteriori Beta).`,
        `Intervalles : ${this.cfg.intervalSamples} tirages des paramètres (approximation de Laplace de la loi a posteriori).`,
        'Explications : ablation — chaque facteur est neutralisé (valeur moyenne) et la probabilité recalculée.',
      ],
      expected: [
        { label: `Buts attendus ${this.homeName}`, value: pt.lh, se: seH },
        { label: `Buts attendus ${this.awayName}`, value: pt.la, se: seA },
        ...[...this.statFits.entries()].map(([k, sf]) => ({
          label: `${FOOTBALL_STATS.find((s) => s.key === k)!.label} attendus (total)`,
          value: Math.exp(sf.mean[0]) + Math.exp(sf.mean[1]),
        })),
      ],
      diagnostics: {
        matchs_utilises: this.main.matchesUsed,
        equipes: this.main.teams.length,
        avantage_domicile: Number(g.home.toFixed(3)),
        dispersion_pearson: Number(g.dispersion.toFixed(3)),
        convergence: g.converged ? 'oui' : 'non',
        sd_apriori_attaque: Number(g.priorSdOff.toFixed(3)),
        sd_apriori_defense: Number(g.priorSdDef.toFixed(3)),
        rho_dixon_coles: Number(this.rho.toFixed(3)),
      },
      assumptions: [
        'Les buts de chaque équipe suivent un processus de Poisson conditionnellement aux ratings (dépendance des scores faibles corrigée par Dixon-Coles).',
        'Les ratings évoluent lentement : la pondération temporelle capte la forme sans modèle dynamique explicite.',
        `Absences : un remplaçant compense ${fr(100 * this.cfg.absenceReplacement, 0)} % de la contribution offensive du joueur absent (hypothèse structurelle).`,
        'Les compétitions absentes des données (coupes, sélections) ne sont pas prises en compte dans le calcul du repos.',
        'Joueurs : buts ~ Poisson(λ_équipe × part du joueur × minutes/90).',
      ],
    };
  }

  teamProfiles(): TeamProfile[] {
    const out: TeamProfile[] = [];
    const g = this.main.glm;
    const shortStrength = this.short.teams.map((t) => {
      const i = this.short.index.get(t)!;
      return this.short.glm.off[i] - this.short.glm.def[i];
    });
    const offs = Array.from(g.off);
    const defs = Array.from(g.def);
    for (const side of ['home', 'away'] as const) {
      const id = side === 'home' ? this.homeId : this.awayId;
      const part = side === 'home' ? this.bundle.event.home : this.bundle.event.away;
      const r = teamRating(this.main, id)!;
      const si = this.short.index.get(id);
      const form = si !== undefined ? percentileRank(this.short.glm.off[si] - this.short.glm.def[si], shortStrength) : null;
      const pt = this.point();
      out.push({
        side,
        participant: part,
        formIndex: form,
        windows: formWindows(id, this.matches.filter((m) => Date.parse(m.date) < Date.parse(this.cutoff))),
        homeAwaySplit: homeAwaySplit(id, this.matches.filter((m) => Date.parse(m.date) < Date.parse(this.cutoff)), side),
        ratings: [
          { label: 'Attaque (log-taux vs moyenne)', value: r.off, se: r.offSe, unit: 'log', percentile: percentileRank(r.off, offs) },
          { label: 'Perméabilité défensive (log-taux)', value: r.def, se: r.defSe, unit: 'log', percentile: 100 - percentileRank(r.def, defs) },
          { label: 'Buts attendus (ce match)', value: side === 'home' ? pt.lh : pt.la, unit: 'buts' },
        ],
        restDays: this.rest[side],
        absences: this.absence[side].players.map((p) => ({
          playerId: p.id,
          name: p.name,
          status: p.status,
          impact: p.loss > 0 ? `−${fr(100 * p.loss, 1)} % volume offensif` : undefined,
        })),
      });
    }
    return out;
  }

  playerProfiles(): PlayerProfile[] {
    const pt = this.point();
    const defs = Array.from(this.main.glm.def);
    const out: PlayerProfile[] = [];
    for (const pm of this.playerModels.values()) {
      const ctx = pm.ctx;
      const oppId = pm.side === 'home' ? this.awayId : this.homeId;
      const oppIdx = this.main.index.get(oppId);
      const matchup = oppIdx !== undefined ? percentileRank(this.main.glm.def[oppIdx], defs) : null;
      const pl = pt.players.get(ctx.info.id);
      const lt = pm.side === 'home' ? pt.lh : pt.la;
      const xg = pl ? lt * pl.goalShare * (pl.minutes / 90) : null;
      const status = ctx.status === 'unknown' ? (pm.available ? 'available' : 'unknown') : ctx.status;
      out.push({
        playerId: ctx.info.id,
        name: ctx.info.name,
        teamSide: pm.side,
        position: ctx.info.position,
        formIndex: playerFormIndex(ctx, ['goals', 'assists', 'shots']),
        matchupIndex: matchup,
        expectedMinutes: ctx.expectedMinutes,
        expectedVolume: pl ? { label: 'Tirs attendus', value: pl.shots90 * (pl.minutes / 90) * this.teamFactor(pt, pm.side) } : null,
        dataConfidence: Math.round(sampleScore(ctx.totalMinutes / 90, 20)),
        sample: { games: ctx.games.length, minutes: ctx.totalMinutes },
        metrics: [
          ...(xg !== null ? [{ label: pm.basis === 'xg' ? 'xG estimé (match)' : 'Buts attendus (match)', value: xg }] : []),
          { label: 'Part des buts de l’équipe', value: (100 * pm.goalA) / (pm.goalA + pm.goalB), unit: '%' },
          { label: 'Tirs / 90', value: pm.shotsShape / pm.shotsRate },
        ],
        estimateIds: [],
        status: status as PlayerProfile['status'],
      });
    }
    return out.sort((a, b) => (b.expectedMinutes ?? 0) - (a.expectedMinutes ?? 0));
  }

  globalRisks(): RiskFactor[] {
    const r: RiskFactor[] = [];
    if (!this.lineupsConfirmed)
      r.push(risk('lineup', 'Compositions non confirmées', 'medium', 'Les compositions officielles ne sont pas encore disponibles ; les estimations supposent un effectif habituel.'));
    if (this.h2hInfo.n < 3)
      r.push(risk('h2h', 'Historique H2H limité', 'low', `${this.h2hInfo.n} confrontation(s) directe(s) dans les ${this.cfg.h2hYears} dernières années.`));
    const nh = this.main.perTeamMatches.get(this.homeId) ?? 0;
    const na = this.main.perTeamMatches.get(this.awayId) ?? 0;
    if (Math.min(nh, na) < 15)
      r.push(risk('sample', 'Échantillon réduit', 'medium', `Seulement ${Math.min(nh, na)} match(s) pour l’équipe la moins documentée.`));
    for (const side of ['home', 'away'] as const) {
      const last = this.main.perTeamLastDate.get(side === 'home' ? this.homeId : this.awayId);
      if (last) {
        const days = (Date.parse(this.cutoff) - Date.parse(last)) / DAY_MS;
        if (days > 45)
          r.push(risk(`stale:${side}`, 'Données anciennes', 'medium', `Dernier match connu de ${side === 'home' ? this.homeName : this.awayName} il y a ${fr(days, 0)} jours.`));
      }
      if (this.absence[side].players.some((p) => p.status === 'doubtful'))
        r.push(risk(`doubt:${side}`, 'Joueurs incertains', 'medium', `Incertitude sur la présence de joueurs de ${side === 'home' ? this.homeName : this.awayName}.`));
    }
    r.push(risk('variance', 'Variabilité statistique', 'low', 'Le football est un sport à faible score : un seul but change l’issue, même pour un favori net.'));
    return r;
  }

  h2hUsed(): boolean {
    return this.h2hInfo.n > 0;
  }

  inputsFor(spec: ScenarioSpec): Array<{ label: string; value: string }> {
    const pt = this.point();
    const out = [
      { label: `Buts attendus ${this.homeName}`, value: `${fr(pt.lh)} (±${fr(pt.lh * Math.sqrt(this.etaCov[0][0]))})` },
      { label: `Buts attendus ${this.awayName}`, value: `${fr(pt.la)} (±${fr(pt.la * Math.sqrt(this.etaCov[1][1]))})` },
      { label: 'Correction Dixon-Coles ρ', value: fr(this.rho, 3) },
    ];
    if (pt.live) out.push({ label: 'Direct', value: `score ${pt.live.hg}-${pt.live.ag}, ${fr(100 * pt.live.remaining, 0)} % du temps restant` });
    if (spec.period || spec.market.includes('half') || spec.market === 'ht_ft')
      out.push({ label: 'Part des buts en 1re mi-temps', value: `${fr(100 * pt.s1, 1)} %` });
    const stat = FOOTBALL_STATS.find((s) => s.market === spec.market || `team_${s.market}` === spec.market);
    if (stat && pt.stats[stat.key]) {
      const st = pt.stats[stat.key]!;
      out.push({ label: `${stat.label} attendus ${this.homeName}`, value: fr(st.mh) });
      out.push({ label: `${stat.label} attendus ${this.awayName}`, value: fr(st.ma) });
      out.push({ label: 'Facteur de sur-dispersion', value: fr(st.dispersion) });
    }
    if (spec.playerId) {
      const pl = pt.players.get(spec.playerId);
      if (pl) {
        out.push({ label: 'Minutes attendues', value: fr(pl.minutes, 0) });
        out.push({ label: 'Part des buts de l’équipe', value: `${fr(100 * pl.goalShare, 1)} %` });
        out.push({ label: 'Part des passes décisives', value: `${fr(100 * pl.assistShare, 1)} %` });
        out.push({ label: 'Tirs / 90 (a posteriori)', value: fr(pl.shots90) });
      }
    }
    return out;
  }
}

const LIVE_MARKETS = new Set(['match_result', 'double_chance', 'draw_no_bet', 'total_goals', 'team_total', 'btts', 'clean_sheet', 'win_to_nil', 'exact_score', 'handicap']);

function outer(a: Pmf, b: Pmf): Float64Array {
  const n = a.length;
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i * n + j] = a[i] * b[j];
  return normalizeMatrix(out);
}

function normalizeMatrix(m: Float64Array): Float64Array {
  let s = 0;
  for (let i = 0; i < m.length; i++) s += m[i];
  if (s > 0) for (let i = 0; i < m.length; i++) m[i] /= s;
  return m;
}
