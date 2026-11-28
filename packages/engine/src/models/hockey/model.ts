import type {
  EventDataBundle,
  ModelSummary,
  PlayerProfile,
  RiskFactor,
  ScenarioSpec,
  TeamMatchRecord,
  TeamProfile,
  TeamSide,
} from '../../core/types.ts';
import { fitTeamRatings, pairMoments, sideLinear, teamRating, type TeamRatingFit } from '../../fit/teamRatings.ts';
import { binomialVector, countVector, poissonVector, probOver, probUnder, type Pmf } from '../../math/distributions.ts';
import { SymMatrix, cholesky } from '../../math/linalg.ts';
import type { Rng } from '../../math/rng.ts';
import { DAY_MS, round } from '../../math/stats.ts';
import { formWindows, homeAwaySplit, restCovariate, restDays } from '../../data/windows.ts';
import { sampleScore } from '../../data/quality.ts';
import { fr, lineLabel, memo, percentileRank, risk, signed, type FactorComponent, type ProbabilityModel, type ScenarioCheck, type ScenarioDescriptor } from '../common.ts';
import { buildPlayerContexts, playerFormIndex, weightedTotals, type PlayerContext } from '../players.ts';

export const HOCKEY_MODEL_ID = 'hockey-poisson-glm-ot';
export const HOCKEY_MODEL_VERSION = '1.0.0';

export const HOCKEY_DEFAULTS = {
  halfLifeDays: 150,
  longHalfLifeDays: 600,
  shortHalfLifeDays: 40,
  windowDays: 2 * 365,
  priorSd: 0.2,
  minTeamMatches: 8,
  minLeagueMatches: 60,
  minPlayerGames: 8,
  maxGoals: 12,
  intervalSamples: 200,
  priorOtShare: 0.62,
  priorOtStrength: 30,
};
export type HockeyConfig = typeof HOCKEY_DEFAULTS;

/** Score réglementaire d'un match (les matchs décidés en prolongation/TAB étaient à égalité). */
export function regulationScore(m: TeamMatchRecord): [number, number] {
  if (m.decidedIn === 'overtime' || m.decidedIn === 'shootout') {
    const t = Math.min(m.homeScore, m.awayScore);
    return [t, t];
  }
  return [m.homeScore, m.awayScore];
}

interface HkPlayer {
  ctx: PlayerContext;
  side: TeamSide;
  goalA: number;
  goalB: number;
  pointA: number;
  pointB: number;
  shotsShape: number;
  shotsRate: number;
  isGoalie: boolean;
  svA: number;
  svB: number;
  starts: number;
  available: boolean;
  reason?: string;
}

export interface HockeyLatent {
  lh: number;
  la: number;
  qOt: number;
  shots?: { mh: number; ma: number; disp: number };
  players: Map<string, { goalShare: number; pointShare: number; shots60: number; toi: number; side: TeamSide; sv?: number }>;
}

export class HockeyModel implements ProbabilityModel<HockeyLatent> {
  readonly id = HOCKEY_MODEL_ID;
  readonly version = HOCKEY_MODEL_VERSION;
  readonly name = 'Hockey — Poisson (GLM pénalisé) sur le temps réglementaire + prolongation / tirs au but';
  readonly components: FactorComponent[] = [];
  readonly intervalSamples: number;
  private quality = 70;
  private readonly homeId: string;
  private readonly awayId: string;
  private readonly homeName: string;
  private readonly awayName: string;
  private readonly playoff: boolean;
  private readonly comp: Record<string, [number, number]> = {};
  private readonly etaMean: [number, number];
  private readonly etaCov: number[][];
  private readonly chol: SymMatrix;
  private readonly otA: number;
  private readonly otB: number;
  private readonly decidedCoverage: number;
  private readonly rest: { home: number | null; away: number | null };
  private shotFit: { fit: TeamRatingFit; mean: number[]; chol: SymMatrix; comp: Record<string, [number, number]> } | null = null;
  private readonly players = new Map<string, HkPlayer>();
  private readonly regMatrix: (l: HockeyLatent) => Float64Array;
  private readonly finalMatrix: (l: HockeyLatent) => { M: Float64Array; pTie: number; pOtHome: number };
  private readonly n: number;

  constructor(
    private readonly bundle: EventDataBundle,
    private readonly matches: TeamMatchRecord[],
    private readonly cutoff: string,
    private readonly cfg: HockeyConfig,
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
    this.playoff = ev.overtimeFormat === 'playoff';
    this.n = cfg.maxGoals + 1;
    this.rest = { home: restDays(this.homeId, matches, ev.startTime), away: restDays(this.awayId, matches, ev.startTime) };
    const xh = [restCovariate(this.rest.home), restCovariate(this.rest.away)];
    const xa = [restCovariate(this.rest.away), restCovariate(this.rest.home)];
    const h = sideLinear(main, this.homeId, this.awayId, !ev.neutral, xh)!;
    const a = sideLinear(main, this.awayId, this.homeId, false, xa)!;
    const mom = pairMoments(main, h, a);
    const g = main.glm;
    const ih = main.index.get(this.homeId)!;
    const ia = main.index.get(this.awayId)!;
    const lt = (id: string, k: 'off' | 'def', fb: number) => {
      const i = long.index.get(id);
      return i === undefined ? fb : long.glm[k][i];
    };
    const ltOffH = lt(this.homeId, 'off', g.off[ih]);
    const ltDefH = lt(this.homeId, 'def', g.def[ih]);
    const ltOffA = lt(this.awayId, 'off', g.off[ia]);
    const ltDefA = lt(this.awayId, 'def', g.def[ia]);
    this.comp['intercept'] = [g.intercept, g.intercept];
    this.comp['home_adv'] = [ev.neutral ? 0 : g.home, 0];
    this.comp['att_base:home'] = [ltOffH, 0];
    this.comp['def_base:away'] = [ltDefA, 0];
    this.comp['att_base:away'] = [0, ltOffA];
    this.comp['def_base:home'] = [0, ltDefH];
    this.comp['form:home'] = [g.off[ih] - ltOffH, g.def[ih] - ltDefH];
    this.comp['form:away'] = [g.def[ia] - ltDefA, g.off[ia] - ltOffA];
    this.comp['rest'] = [g.beta[0] * xh[0] + g.beta[1] * xh[1], g.beta[0] * xa[0] + g.beta[1] * xa[1]];
    this.etaMean = [Object.values(this.comp).reduce((s, c) => s + c[0], 0), Object.values(this.comp).reduce((s, c) => s + c[1], 0)];
    this.etaCov = mom.cov;
    this.chol = cholesky(SymMatrix.fromArray(mom.cov));
    // Part des égalités décidées en prolongation (vs tirs au but)
    const cut = Date.parse(cutoff);
    let nOt = 0;
    let nSo = 0;
    let decided = 0;
    let total = 0;
    for (const m of matches) {
      if (Date.parse(m.date) >= cut) continue;
      total++;
      if (m.decidedIn) decided++;
      if (m.decidedIn === 'overtime') nOt++;
      if (m.decidedIn === 'shootout') nSo++;
    }
    this.decidedCoverage = total ? decided / total : 0;
    this.otA = cfg.priorOtShare * cfg.priorOtStrength + nOt;
    this.otB = (1 - cfg.priorOtShare) * cfg.priorOtStrength + nSo;
    this.fitShots();
    this.buildPlayers();
    this.buildComponents();
    this.regMatrix = memo((l: HockeyLatent) => {
      const ph = poissonVector(l.lh, cfg.maxGoals);
      const pa = poissonVector(l.la, cfg.maxGoals);
      const M = new Float64Array(this.n * this.n);
      let s = 0;
      for (let i = 0; i < this.n; i++)
        for (let j = 0; j < this.n; j++) {
          M[i * this.n + j] = ph[i] * pa[j];
          s += M[i * this.n + j];
        }
      for (let k = 0; k < M.length; k++) M[k] /= s;
      return M;
    });
    this.finalMatrix = memo((l: HockeyLatent) => {
      const R = this.regMatrix(l);
      const n = this.n;
      const N = n + 1;
      const M = new Float64Array(N * N);
      const ratio = l.lh / (l.lh + l.la);
      const pOtHome = this.playoff ? ratio : l.qOt * ratio + (1 - l.qOt) * 0.5;
      let pTie = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const p = R[i * n + j];
          if (i !== j) M[i * N + j] += p;
          else {
            pTie += p;
            M[(i + 1) * N + j] += p * pOtHome;
            M[i * N + j + 1] += p * (1 - pOtHome);
          }
        }
      return { M, pTie, pOtHome };
    });
  }

  setGlobalQuality(q: number): void {
    this.quality = q;
  }

  private fitShots(): void {
    const val = (m: TeamMatchRecord, side: TeamSide) => {
      const v = m.stats?.[side]?.shots_on_goal;
      return typeof v === 'number' ? v : null;
    };
    const fit = fitTeamRatings(this.matches, {
      family: 'poisson',
      cutoff: this.cutoff,
      halfLifeDays: this.cfg.halfLifeDays,
      windowDays: this.cfg.windowDays,
      priorSdOff: 0.1,
      priorSdDef: 0.1,
      priorSdHome: 0.3,
      value: val,
      priorScaleBounds: [0.02, 0.4],
    });
    if (!fit || fit.matchesUsed < this.cfg.minLeagueMatches) return;
    if ((fit.perTeamMatches.get(this.homeId) ?? 0) < this.cfg.minTeamMatches || (fit.perTeamMatches.get(this.awayId) ?? 0) < this.cfg.minTeamMatches) return;
    const h = sideLinear(fit, this.homeId, this.awayId, !this.bundle.event.neutral)!;
    const a = sideLinear(fit, this.awayId, this.homeId, false)!;
    const mom = pairMoments(fit, h, a);
    const g = fit.glm;
    const ih = fit.index.get(this.homeId)!;
    const ia = fit.index.get(this.awayId)!;
    this.shotFit = {
      fit,
      mean: mom.mean,
      chol: cholesky(SymMatrix.fromArray(mom.cov)),
      comp: {
        base: [g.intercept, g.intercept],
        home_adv: [this.bundle.event.neutral ? 0 : g.home, 0],
        home_for: [g.off[ih], 0],
        away_against: [g.def[ia], 0],
        away_for: [0, g.off[ia]],
        home_against: [0, g.def[ih]],
      },
    };
  }

  private matchById: Map<string, TeamMatchRecord> | null = null;
  private teamGoalsOnIce(c: PlayerContext): number {
    const byId = (this.matchById ??= new Map(this.matches.map((m) => [m.id, m])));
    let s = 0;
    for (let i = 0; i < c.games.length; i++) {
      const g = c.games[i];
      const m = byId.get(g.matchId);
      if (!m) continue;
      const [rh, ra] = regulationScore(m);
      s += c.weights[i] * (m.homeId === g.teamId ? rh : ra) * Math.min(1, g.minutes / 60);
    }
    return s;
  }

  private buildPlayers(): void {
    for (const side of ['home', 'away'] as const) {
      const teamId = side === 'home' ? this.homeId : this.awayId;
      const ctxs = buildPlayerContexts(teamId, this.bundle.players, this.bundle.playerGames, this.matches, this.bundle.availability, this.bundle.lineups, {
        cutoff: this.cutoff,
        windowDays: 365,
        halfLifeDays: 120,
        recentTeamMatchesN: 10,
        fullGame: 60,
        typicalSubMinutes: 10,
      });
      for (const ctx of ctxs) {
        const isGoalie = /^G/i.test(ctx.info.position ?? '') || ctx.games.some((g) => (g.stats.shots_against ?? 0) > 0);
        const goals = weightedTotals(ctx, 'goals').value;
        const assists = weightedTotals(ctx, 'assists').value;
        const shots = weightedTotals(ctx, 'shots');
        const tg = this.teamGoalsOnIce(ctx);
        const fwd = /^(C|L|R|F|W)/i.test(ctx.info.position ?? '');
        const gPrior = isGoalie ? 0.001 : fwd ? 0.12 : 0.05;
        const pPrior = isGoalie ? 0.01 : fwd ? 0.35 : 0.25;
        const k = 10;
        const sa = ctx.games.reduce((s, g) => s + (g.stats.shots_against ?? 0), 0);
        const sv = ctx.games.reduce((s, g) => s + (g.stats.saves ?? 0), 0);
        const starts = ctx.games.filter((g) => g.minutes >= 40).slice(0, 10).length;
        let available = true;
        let reason: string | undefined;
        if (ctx.status === 'out' || ctx.status === 'suspended') {
          available = false;
          reason = `Joueur ${ctx.status === 'out' ? 'absent' : 'suspendu'}${ctx.statusReason ? ` (${ctx.statusReason})` : ''}.`;
        } else if (ctx.games.length < this.cfg.minPlayerGames) {
          available = false;
          reason = `Historique individuel insuffisant (${ctx.games.length} match(s)).`;
        } else if (!isGoalie && (ctx.expectedMinutes === null || ctx.expectedMinutes < 5)) {
          available = false;
          reason = 'Temps de glace attendu trop faible ou non estimable.';
        }
        this.players.set(ctx.info.id, {
          ctx,
          side,
          goalA: gPrior * k + goals,
          goalB: (1 - gPrior) * k + Math.max(0, tg - goals),
          pointA: pPrior * k + goals + assists,
          pointB: (1 - pPrior) * k + Math.max(0, tg - goals - assists),
          shotsShape: (isGoalie ? 0 : fwd ? 2.2 : 1.6) * 3 + shots.value,
          shotsRate: 3 + shots.minutes / 60,
          isGoalie,
          svA: 0.905 * 300 + sv,
          svB: 0.095 * 300 + Math.max(0, sa - sv),
          starts,
          available,
          reason,
        });
      }
    }
  }

  /** Gardien titulaire présumé : composition confirmée, sinon le plus utilisé récemment. */
  private starter(side: TeamSide): HkPlayer | null {
    const gs = [...this.players.values()].filter((p) => p.side === side && p.isGoalie && p.available);
    const confirmed = gs.find((p) => p.ctx.lineup === 'starter');
    if (confirmed) return confirmed;
    return gs.sort((a, b) => b.starts - a.starts)[0] ?? null;
  }

  point(exclude?: ReadonlySet<string>): HockeyLatent {
    let eh = 0;
    let ea = 0;
    for (const [k, v] of Object.entries(this.comp)) {
      if (exclude?.has(k)) continue;
      eh += v[0];
      ea += v[1];
    }
    let shots: HockeyLatent['shots'];
    if (this.shotFit) {
      let sh = 0;
      let sa = 0;
      for (const [k, v] of Object.entries(this.shotFit.comp)) {
        if (exclude?.has(`sog:${k}`)) continue;
        sh += v[0];
        sa += v[1];
      }
      shots = { mh: Math.exp(sh), ma: Math.exp(sa), disp: Math.max(1, this.shotFit.fit.glm.dispersion) };
    }
    const players = new Map<string, { goalShare: number; pointShare: number; shots60: number; toi: number; side: TeamSide; sv?: number }>();
    for (const [id, p] of this.players)
      if (p.available)
        players.set(id, {
          goalShare: p.goalA / (p.goalA + p.goalB),
          pointShare: p.pointA / (p.pointA + p.pointB),
          shots60: p.shotsShape / p.shotsRate,
          toi: p.ctx.expectedMinutes ?? 0,
          side: p.side,
          sv: p.isGoalie ? p.svA / (p.svA + p.svB) : undefined,
        });
    return { lh: Math.exp(eh), la: Math.exp(ea), qOt: this.otA / (this.otA + this.otB), shots, players };
  }

  sample(rng: Rng): HockeyLatent {
    const z0 = rng.normal();
    const z1 = rng.normal();
    const eh = this.etaMean[0] + this.chol.get(0, 0) * z0;
    const ea = this.etaMean[1] + this.chol.get(1, 0) * z0 + this.chol.get(1, 1) * z1;
    let shots: HockeyLatent['shots'];
    if (this.shotFit) {
      const u0 = rng.normal();
      const u1 = rng.normal();
      const L = this.shotFit.chol;
      shots = {
        mh: Math.exp(this.shotFit.mean[0] + L.get(0, 0) * u0),
        ma: Math.exp(this.shotFit.mean[1] + L.get(1, 0) * u0 + L.get(1, 1) * u1),
        disp: Math.max(1, this.shotFit.fit.glm.dispersion),
      };
    }
    const players = new Map<string, { goalShare: number; pointShare: number; shots60: number; toi: number; side: TeamSide; sv?: number }>();
    for (const [id, p] of this.players)
      if (p.available)
        players.set(id, {
          goalShare: rng.beta(p.goalA, p.goalB),
          pointShare: rng.beta(p.pointA, p.pointB),
          shots60: p.shotsShape > 0 ? rng.gamma(p.shotsShape) / p.shotsRate : 0,
          toi: p.ctx.expectedMinutes ?? 0,
          side: p.side,
          sv: p.isGoalie ? rng.beta(p.svA, p.svB) : undefined,
        });
    return { lh: Math.exp(eh), la: Math.exp(ea), qOt: rng.beta(this.otA, this.otB), shots, players };
  }

  probability(l: HockeyLatent, spec: ScenarioSpec): number | null {
    const sel = spec.selection;
    const line = spec.line ?? 0;
    const reg = spec.period === 'REG';
    const n = this.n;
    const R = this.regMatrix(l);
    const F = this.finalMatrix(l);
    const N = n + 1;
    const sumReg = (pred: (i: number, j: number) => boolean) => {
      let s = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (pred(i, j)) s += R[i * n + j];
      return s;
    };
    const sumFin = (pred: (i: number, j: number) => boolean) => {
      let s = 0;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (pred(i, j)) s += F.M[i * N + j];
      return s;
    };
    const sum = reg ? sumReg : sumFin;
    switch (spec.market) {
      case 'moneyline':
        return sumFin((i, j) => (sel === 'home' ? i > j : i < j));
      case 'match_result':
        return sumReg((i, j) => (sel === 'home' ? i > j : sel === 'away' ? i < j : i === j));
      case 'overtime':
        return sel === 'no' ? 1 - F.pTie : F.pTie;
      case 'shootout':
        return this.playoff ? 0 : F.pTie * (1 - l.qOt);
      case 'total_goals':
        return sel === 'over' ? sum((i, j) => i + j > line) : sum((i, j) => i + j < line);
      case 'team_total': {
        const f = (i: number, j: number) => (spec.side === 'away' ? j : i);
        return sel === 'over' ? sum((i, j) => f(i, j) > line) : sum((i, j) => f(i, j) < line);
      }
      case 'puck_line': {
        const sgn = spec.side === 'away' ? -1 : 1;
        return sumFin((i, j) => sgn * (i - j) + line > 0);
      }
      case 'btts':
        return sel === 'yes' ? sum((i, j) => i > 0 && j > 0) : sum((i, j) => i === 0 || j === 0);
      case 'shots_on_goal':
      case 'team_shots_on_goal': {
        if (!l.shots) return null;
        const ph = countVector(l.shots.mh, l.shots.mh * l.shots.disp);
        const pa = countVector(l.shots.ma, l.shots.ma * l.shots.disp);
        let pmf: Pmf;
        if (spec.market === 'team_shots_on_goal') pmf = spec.side === 'away' ? pa : ph;
        else {
          pmf = new Float64Array(ph.length + pa.length - 1);
          for (let i = 0; i < ph.length; i++) for (let j = 0; j < pa.length; j++) pmf[i + j] += ph[i] * pa[j];
        }
        return sel === 'under' ? probUnder(pmf, line) : probOver(pmf, line);
      }
      case 'goalie_saves': {
        const p = spec.playerId ? l.players.get(spec.playerId) : undefined;
        if (!p || p.sv === undefined || !l.shots) return null;
        const oppShots = p.side === 'home' ? l.shots.ma : l.shots.mh;
        const shotsPmf = countVector(oppShots, oppShots * l.shots.disp, 80);
        const saves = new Float64Array(shotsPmf.length);
        for (let k = 0; k < shotsPmf.length; k++) {
          if (shotsPmf[k] < 1e-12) continue;
          const b = binomialVector(k, p.sv);
          for (let s = 0; s <= k; s++) saves[s] += shotsPmf[k] * b[s];
        }
        return sel === 'under' ? probUnder(saves, line) : probOver(saves, line);
      }
      case 'player_goal':
      case 'player_points':
      case 'player_shots': {
        const p = spec.playerId ? l.players.get(spec.playerId) : undefined;
        if (!p) return null;
        const lt = p.side === 'home' ? l.lh : l.la;
        const frac = p.toi / 60;
        if (spec.market === 'player_shots') {
          const mean = p.shots60 * frac;
          const pmf = countVector(mean, mean * 1.2, 20);
          return sel === 'under' ? probUnder(pmf, line) : probOver(pmf, line);
        }
        const lambda = lt * (spec.market === 'player_goal' ? p.goalShare : p.pointShare) * frac;
        return probOver(poissonVector(lambda, 15), line);
      }
      default:
        return null;
    }
  }

  check(spec: ScenarioSpec): ScenarioCheck {
    const nMin = Math.min(this.main.perTeamMatches.get(this.homeId) ?? 0, this.main.perTeamMatches.get(this.awayId) ?? 0);
    const risks: RiskFactor[] = [];
    if (this.describe(spec) === null) return { ok: false, reason: 'Scénario non reconnu.', dataQuality: this.quality, observations: 0, risks };
    if (['moneyline', 'overtime', 'shootout', 'puck_line'].includes(spec.market) || (!spec.period && ['total_goals', 'team_total', 'btts'].includes(spec.market))) {
      if (this.decidedCoverage < 0.7)
        risks.push(risk('decided', 'Issue des prolongations partiellement inconnue', 'medium', `Seulement ${fr(100 * this.decidedCoverage, 0)} % des matchs indiquent s’ils ont été décidés en prolongation/TAB.`));
    }
    if (spec.market.includes('shots') || spec.market === 'goalie_saves') {
      if (!this.shotFit) return { ok: false, reason: 'Tirs au but par match indisponibles ou insuffisants dans les données.', dataQuality: this.quality, observations: 0, risks };
    }
    if (spec.playerId) {
      const p = this.players.get(spec.playerId);
      if (!p) return { ok: false, reason: 'Aucune donnée individuelle pour ce joueur.', dataQuality: 0, observations: 0, risks };
      if (!p.available) return { ok: false, reason: p.reason, dataQuality: 0, observations: p.ctx.games.length, risks };
      if (spec.market === 'goalie_saves') {
        if (!p.isGoalie) return { ok: false, reason: 'Ce joueur n’est pas gardien.', dataQuality: 0, observations: 0, risks };
        const st = this.starter(p.side);
        if (st?.ctx.info.id !== p.ctx.info.id) return { ok: false, reason: 'Gardien non présumé titulaire pour ce match.', dataQuality: 0, observations: 0, risks };
        if (p.ctx.lineup !== 'starter') risks.push(risk('goalie', 'Gardien titulaire non confirmé', 'high', 'Titulaire présumé d’après les matchs récents.'));
      } else if (!p.ctx.lineupConfirmed) risks.push(risk('lineup', 'Alignement non confirmé', 'medium', `Temps de glace estimé à ${fr(p.ctx.expectedMinutes ?? 0, 1)} min.`));
      return { ok: true, dataQuality: Math.round(0.5 * this.quality + 0.5 * sampleScore(p.ctx.games.length, 30)), observations: p.ctx.games.length, risks };
    }
    return { ok: true, dataQuality: this.quality, observations: nMin, risks };
  }

  describe(spec: ScenarioSpec): ScenarioDescriptor | null {
    const H = this.homeName;
    const A = this.awayName;
    const who = spec.side === 'away' ? A : H;
    const L = spec.line !== undefined ? lineLabel(spec.line) : '';
    const ouw = spec.selection === 'over' ? 'Plus de' : spec.selection === 'under' ? 'Moins de' : '';
    const M = 'Poisson sur 60 minutes + prolongation/tirs au but (part des égalités décidées en prolongation estimée)';
    const reg = spec.period === 'REG' ? ' (temps réglementaire)' : '';
    const pname = spec.playerId ? this.players.get(spec.playerId)?.ctx.info.name ?? spec.playerId : '';
    switch (spec.market) {
      case 'moneyline':
        return { label: `Victoire ${spec.selection === 'home' ? H : A} (prolongation incluse)`, category: 'result', groups: ['teams'], methodology: M };
      case 'match_result':
        return { label: spec.selection === 'draw' ? 'Égalité après 60 minutes' : `Victoire ${spec.selection === 'home' ? H : A} en temps réglementaire`, category: 'result', groups: ['teams'], methodology: M };
      case 'overtime':
        return { label: spec.selection === 'no' ? 'Pas de prolongation' : 'Match prolongé (égalité après 60 min)', category: 'overtime', groups: ['scenarios'], methodology: M };
      case 'shootout':
        return { label: 'Match décidé aux tirs au but', category: 'overtime', groups: ['scenarios'], methodology: M };
      case 'total_goals':
        return ouw ? { label: `${ouw} ${L} buts${reg || ' (prolongation incluse)'}`, category: 'totals', groups: ['totals'], methodology: M } : null;
      case 'team_total':
        return ouw ? { label: `${who} : ${ouw.toLowerCase()} ${L} buts${reg}`, category: 'team_totals', groups: ['totals', 'teams'], methodology: M } : null;
      case 'puck_line': {
        if (spec.line === undefined) return null;
        const s = spec.line > 0 ? '+' : '−';
        return { label: `Handicap ${who} ${s}${lineLabel(Math.abs(spec.line))}`, category: 'handicap', groups: ['handicap', 'teams'], methodology: M };
      }
      case 'btts':
        return { label: spec.selection === 'yes' ? 'Les deux équipes marquent' : 'Au moins une équipe ne marque pas', category: 'btts', groups: ['scenarios'], methodology: M };
      case 'shots_on_goal':
        return ouw ? { label: `${ouw} ${L} tirs cadrés (total)`, category: 'shots', groups: ['totals'], methodology: 'GLM de Poisson/binomiale négative des tirs au but' } : null;
      case 'team_shots_on_goal':
        return ouw ? { label: `${who} : ${ouw.toLowerCase()} ${L} tirs cadrés`, category: 'shots', groups: ['totals', 'teams'], methodology: 'GLM de Poisson/binomiale négative des tirs au but' } : null;
      case 'goalie_saves':
        return pname && ouw ? { label: `${pname} : ${ouw.toLowerCase()} ${L} arrêts`, category: 'goalie', groups: ['players', 'individual'], methodology: 'Tirs adverses (binomiale négative) × % d’arrêts a posteriori (Beta)' } : null;
      case 'player_goal':
        return pname ? { label: `${pname} marque au moins un but`, category: 'player', groups: ['players', 'individual'], methodology: 'Poisson : buts attendus de l’équipe × part du joueur × temps de glace' } : null;
      case 'player_points': {
        const k = Math.floor(spec.line ?? 0.5) + 1;
        return pname ? { label: `${pname} : au moins ${k} point${k > 1 ? 's' : ''}`, category: 'player', groups: ['players', 'individual'], methodology: 'Poisson : implication (buts + passes) × temps de glace' } : null;
      }
      case 'player_shots':
        return pname && ouw ? { label: `${pname} : ${ouw.toLowerCase()} ${L} tirs`, category: 'player', groups: ['players', 'individual'], methodology: 'Binomiale négative : tirs/60 a posteriori × temps de glace' } : null;
      default:
        return null;
    }
  }

  defaultScenarios(): ScenarioSpec[] {
    const s: ScenarioSpec[] = [{ market: 'moneyline', selection: 'home' }, { market: 'moneyline', selection: 'away' }];
    for (const sel of ['home', 'draw', 'away']) s.push({ market: 'match_result', selection: sel, period: 'REG' });
    s.push({ market: 'overtime', selection: 'yes' });
    if (!this.playoff) s.push({ market: 'shootout', selection: 'yes' });
    for (const line of [4.5, 5.5, 6.5, 7.5]) for (const sel of ['over', 'under']) s.push({ market: 'total_goals', selection: sel, line });
    for (const line of [4.5, 5.5]) s.push({ market: 'total_goals', selection: 'over', line, period: 'REG' });
    for (const side of ['home', 'away'] as const) {
      for (const line of [-1.5, 1.5]) s.push({ market: 'puck_line', selection: 'yes', side, line });
      for (const line of [1.5, 2.5, 3.5]) s.push({ market: 'team_total', selection: 'over', side, line });
    }
    s.push({ market: 'btts', selection: 'yes' });
    const pt = this.point();
    if (pt.shots) {
      const c = Math.floor(pt.shots.mh + pt.shots.ma) + 0.5;
      for (const line of [c - 4, c, c + 4]) for (const sel of ['over', 'under']) s.push({ market: 'shots_on_goal', selection: sel, line });
      for (const side of ['home', 'away'] as const) {
        s.push({ market: 'team_shots_on_goal', selection: 'over', side, line: Math.floor(side === 'home' ? pt.shots.mh : pt.shots.ma) + 0.5 });
        const st = this.starter(side);
        if (st) {
          const opp = side === 'home' ? pt.shots.ma : pt.shots.mh;
          const sv = st.svA / (st.svA + st.svB);
          const c2 = Math.floor(opp * sv) + 0.5;
          for (const line of [c2 - 3, c2, c2 + 3]) s.push({ market: 'goalie_saves', selection: 'over', line, playerId: st.ctx.info.id });
        }
      }
    }
    const skaters = [...this.players.values()].filter((p) => p.available && !p.isGoalie).sort((a, b) => b.goalA / (b.goalA + b.goalB) - a.goalA / (a.goalA + a.goalB)).slice(0, 20);
    for (const p of skaters) {
      const id = p.ctx.info.id;
      s.push({ market: 'player_goal', selection: 'yes', line: 0.5, playerId: id });
      s.push({ market: 'player_points', selection: 'yes', line: 0.5, playerId: id });
      s.push({ market: 'player_points', selection: 'yes', line: 1.5, playerId: id });
      s.push({ market: 'player_shots', selection: 'over', line: 2.5, playerId: id });
    }
    return s;
  }

  private buildComponents(): void {
    const g = this.main.glm;
    const pctG = (x: number) => `${x >= 0 ? '+' : '−'}${fr(Math.abs(Math.expm1(x)) * 100, 0)} %`;
    const goals = (s: ScenarioSpec) => !s.market.includes('shots') && s.market !== 'goalie_saves';
    const add = (c: FactorComponent) => this.components.push(c);
    if (!this.bundle.event.neutral) add({ id: 'home_adv', label: `Avantage de la glace (${this.homeName})`, detail: `${signed(g.home)} en log-taux (${pctG(g.home)} de buts).`, appliesTo: goals });
    add({ id: 'att_base:home', label: `Attaque de fond de ${this.homeName}`, detail: `${signed(this.comp['att_base:home'][0])} (${pctG(this.comp['att_base:home'][0])}).`, appliesTo: goals });
    add({ id: 'def_base:away', label: `Défense / gardien de fond de ${this.awayName}`, detail: `Perméabilité ${signed(this.comp['def_base:away'][0])} (${pctG(this.comp['def_base:away'][0])}).`, appliesTo: goals });
    add({ id: 'att_base:away', label: `Attaque de fond de ${this.awayName}`, detail: `${signed(this.comp['att_base:away'][1])} (${pctG(this.comp['att_base:away'][1])}).`, appliesTo: goals });
    add({ id: 'def_base:home', label: `Défense / gardien de fond de ${this.homeName}`, detail: `Perméabilité ${signed(this.comp['def_base:home'][1])} (${pctG(this.comp['def_base:home'][1])}).`, appliesTo: goals });
    add({ id: 'form:home', label: `Forme récente de ${this.homeName}`, detail: `Attaque ${signed(this.comp['form:home'][0])}, défense ${signed(this.comp['form:home'][1])} (récent vs long terme).`, appliesTo: goals });
    add({ id: 'form:away', label: `Forme récente de ${this.awayName}`, detail: `Attaque ${signed(this.comp['form:away'][1])}, défense ${signed(this.comp['form:away'][0])} (récent vs long terme).`, appliesTo: goals });
    if (this.rest.home !== null || this.rest.away !== null)
      add({ id: 'rest', label: 'Repos / back-to-back', detail: `Repos : ${this.homeName} ${this.rest.home === null ? '?' : fr(this.rest.home, 0)} j, ${this.awayName} ${this.rest.away === null ? '?' : fr(this.rest.away, 0)} j.`, appliesTo: goals });
    if (this.shotFit) {
      const c = this.shotFit.comp;
      const shotsMk = (s: ScenarioSpec) => s.market.includes('shots_on_goal') || s.market === 'goalie_saves';
      add({ id: 'sog:home_for', label: `${this.homeName} : volume de tirs`, detail: `${signed(c.home_for[0])} en log-taux.`, appliesTo: shotsMk });
      add({ id: 'sog:away_against', label: `${this.awayName} : tirs concédés`, detail: `${signed(c.away_against[0])} en log-taux.`, appliesTo: shotsMk });
      add({ id: 'sog:away_for', label: `${this.awayName} : volume de tirs`, detail: `${signed(c.away_for[1])} en log-taux.`, appliesTo: shotsMk });
      add({ id: 'sog:home_against', label: `${this.homeName} : tirs concédés`, detail: `${signed(c.home_against[1])} en log-taux.`, appliesTo: shotsMk });
    }
  }

  summary(): ModelSummary {
    const pt = this.point();
    const F = this.finalMatrix(pt);
    return {
      id: this.id,
      version: this.version,
      name: this.name,
      description:
        'Buts en temps réglementaire de chaque équipe estimés par un GLM de Poisson pénalisé (attaque, défense/gardien, glace, repos), pondéré dans le temps. En cas d’égalité : prolongation (vainqueur selon le rapport des taux de buts) ou tirs au but (50/50), avec la part des égalités décidées en prolongation estimée sur l’historique.',
      methodology: [
        `Demi-vie ${this.cfg.halfLifeDays} jours ; matchs prolongés ramenés à leur score réglementaire.`,
        `Part des égalités décidées en prolongation : ${fr(100 * pt.qOt, 1)} % (a posteriori Beta).`,
        this.playoff ? 'Format séries : prolongation jusqu’au but décisif.' : 'Format saison régulière : prolongation puis tirs au but.',
        `Intervalles : ${this.cfg.intervalSamples} tirages des paramètres.`,
      ],
      expected: [
        { label: `Buts attendus ${this.homeName} (60 min)`, value: pt.lh, se: pt.lh * Math.sqrt(this.etaCov[0][0]) },
        { label: `Buts attendus ${this.awayName} (60 min)`, value: pt.la, se: pt.la * Math.sqrt(this.etaCov[1][1]) },
        { label: 'Probabilité de prolongation', value: F.pTie },
        ...(pt.shots ? [{ label: 'Tirs cadrés attendus (total)', value: pt.shots.mh + pt.shots.ma }] : []),
      ],
      diagnostics: {
        matchs_utilises: this.main.matchesUsed,
        equipes: this.main.teams.length,
        avantage_glace: round(this.main.glm.home, 3),
        dispersion: round(this.main.glm.dispersion, 3),
        couverture_issue_prolongation: round(this.decidedCoverage, 2),
        convergence: this.main.glm.converged ? 'oui' : 'non',
      },
      assumptions: [
        'Buts indépendants en temps réglementaire (les buts dans la cage vide ne sont pas modélisés explicitement).',
        'Tirs au but : 50/50 (peu prédictibles).',
        'Props joueurs : temps réglementaire uniquement.',
      ],
    };
  }

  teamProfiles(): TeamProfile[] {
    const out: TeamProfile[] = [];
    const g = this.main.glm;
    const net = this.short.teams.map((t) => {
      const i = this.short.index.get(t)!;
      return this.short.glm.off[i] - this.short.glm.def[i];
    });
    const pt = this.point();
    const past = this.matches.filter((m) => Date.parse(m.date) < Date.parse(this.cutoff));
    for (const side of ['home', 'away'] as const) {
      const id = side === 'home' ? this.homeId : this.awayId;
      const r = teamRating(this.main, id)!;
      const si = this.short.index.get(id);
      const goalie = this.starter(side);
      out.push({
        side,
        participant: side === 'home' ? this.bundle.event.home : this.bundle.event.away,
        formIndex: si !== undefined ? percentileRank(this.short.glm.off[si] - this.short.glm.def[si], net) : null,
        windows: formWindows(id, past),
        homeAwaySplit: homeAwaySplit(id, past, side),
        ratings: [
          { label: 'Attaque (log-taux)', value: r.off, se: r.offSe, unit: 'log', percentile: percentileRank(r.off, Array.from(g.off)) },
          { label: 'Perméabilité défensive (log-taux)', value: r.def, se: r.defSe, unit: 'log', percentile: 100 - percentileRank(r.def, Array.from(g.def)) },
          { label: 'Buts attendus (60 min)', value: side === 'home' ? pt.lh : pt.la, unit: 'buts' },
          ...(goalie ? [{ label: `% d’arrêts ${goalie.ctx.info.name} (a posteriori)`, value: (100 * goalie.svA) / (goalie.svA + goalie.svB), unit: '%' }] : []),
        ],
        restDays: this.rest[side],
        absences: this.bundle.availability
          .filter((a) => a.teamId === id && a.status !== 'available')
          .map((a) => ({ playerId: a.playerId, name: this.bundle.players.find((p) => p.id === a.playerId)?.name ?? a.playerId, status: a.status, reason: a.reason })),
      });
    }
    return out;
  }

  playerProfiles(): PlayerProfile[] {
    const pt = this.point();
    const out: PlayerProfile[] = [];
    const defs = Array.from(this.main.glm.def);
    for (const [id, p] of this.players) {
      const lat = pt.players.get(id);
      const lt = p.side === 'home' ? pt.lh : pt.la;
      const opp = this.main.index.get(p.side === 'home' ? this.awayId : this.homeId);
      out.push({
        playerId: id,
        name: p.ctx.info.name,
        teamSide: p.side,
        position: p.ctx.info.position,
        formIndex: p.isGoalie ? null : playerFormIndex(p.ctx, ['goals', 'assists', 'shots']),
        matchupIndex: opp !== undefined ? percentileRank(this.main.glm.def[opp], defs) : null,
        expectedMinutes: p.ctx.expectedMinutes,
        expectedVolume: lat && !p.isGoalie ? { label: 'Tirs attendus', value: lat.shots60 * (lat.toi / 60) } : null,
        dataConfidence: Math.round(sampleScore(p.ctx.games.length, 30)),
        sample: { games: p.ctx.games.length, minutes: p.ctx.totalMinutes },
        metrics: lat
          ? p.isGoalie
            ? [{ label: '% d’arrêts (a posteriori)', value: 100 * (lat.sv ?? 0), unit: '%' }]
            : [
                { label: 'Buts attendus', value: lt * lat.goalShare * (lat.toi / 60) },
                { label: 'Points attendus', value: lt * lat.pointShare * (lat.toi / 60) },
              ]
          : [],
        estimateIds: [],
        status: (p.ctx.status === 'unknown' ? (p.available ? 'available' : 'unknown') : p.ctx.status) as PlayerProfile['status'],
      });
    }
    return out.sort((a, b) => (b.expectedMinutes ?? 0) - (a.expectedMinutes ?? 0));
  }

  globalRisks(): RiskFactor[] {
    const r: RiskFactor[] = [];
    for (const side of ['home', 'away'] as const) {
      const st = this.starter(side);
      if (!st) r.push(risk(`goalie:${side}`, 'Gardien inconnu', 'medium', 'Aucune donnée de gardien exploitable.'));
      else if (st.ctx.lineup !== 'starter') r.push(risk(`goalie:${side}`, `Gardien titulaire non confirmé (${side === 'home' ? this.homeName : this.awayName})`, 'medium', `Titulaire présumé : ${st.ctx.info.name}.`));
      const last = this.main.perTeamLastDate.get(side === 'home' ? this.homeId : this.awayId);
      if (last && (Date.parse(this.cutoff) - Date.parse(last)) / DAY_MS > 30) r.push(risk(`stale:${side}`, 'Données anciennes', 'medium', 'Dernier match connu il y a plus de 30 jours.'));
    }
    r.push(risk('variance', 'Variabilité statistique', 'low', 'Le hockey est très aléatoire : un but en cage vide ou un tir dévié change l’issue.'));
    return r;
  }

  inputsFor(spec: ScenarioSpec): Array<{ label: string; value: string }> {
    const pt = this.point();
    const F = this.finalMatrix(pt);
    const out = [
      { label: `Buts attendus ${this.homeName} (60 min)`, value: `${fr(pt.lh)} (±${fr(pt.lh * Math.sqrt(this.etaCov[0][0]))})` },
      { label: `Buts attendus ${this.awayName} (60 min)`, value: `${fr(pt.la)} (±${fr(pt.la * Math.sqrt(this.etaCov[1][1]))})` },
      { label: 'P(égalité après 60 min)', value: `${fr(100 * F.pTie, 1)} %` },
      { label: `P(${this.homeName} gagne la prolongation/TAB)`, value: `${fr(100 * F.pOtHome, 1)} %` },
    ];
    if (pt.shots && (spec.market.includes('shots') || spec.market === 'goalie_saves'))
      out.push({ label: 'Tirs cadrés attendus', value: `${fr(pt.shots.mh, 1)} – ${fr(pt.shots.ma, 1)}` });
    if (spec.playerId) {
      const p = pt.players.get(spec.playerId);
      if (p) {
        out.push({ label: 'Temps de glace attendu', value: `${fr(p.toi, 1)} min` });
        if (p.sv !== undefined) out.push({ label: '% d’arrêts a posteriori', value: `${fr(100 * p.sv, 1)} %` });
        else out.push({ label: 'Part des buts de l’équipe', value: `${fr(100 * p.goalShare, 1)} %` });
      }
    }
    return out;
  }
}

export function prepareHockey(bundle: EventDataBundle, matches: TeamMatchRecord[], cfg: HockeyConfig = HOCKEY_DEFAULTS) {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const base = {
    family: 'poisson' as const,
    cutoff,
    windowDays: cfg.windowDays,
    priorSdOff: cfg.priorSd,
    priorSdDef: cfg.priorSd,
    priorSdHome: 0.3,
    priorSdCov: 0.03,
    value: (m: TeamMatchRecord, side: TeamSide) => regulationScore(m)[side === 'home' ? 0 : 1],
    covariates: (m: TeamMatchRecord, side: TeamSide) => {
      const own = side === 'home' ? m.homeId : m.awayId;
      const opp = side === 'home' ? m.awayId : m.homeId;
      return [restCovariate(restDays(own, matches, m.date)), restCovariate(restDays(opp, matches, m.date))];
    },
    nCovariates: 2,
    priorScaleBounds: [0.03, 0.5] as [number, number],
  };
  const main = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.halfLifeDays });
  const counts = { home: main?.perTeamMatches.get(ev.home.id) ?? 0, away: main?.perTeamMatches.get(ev.away.id) ?? 0, league: main?.matchesUsed ?? 0 };
  if (!main || counts.league < cfg.minLeagueMatches || counts.home < cfg.minTeamMatches || counts.away < cfg.minTeamMatches)
    return {
      model: null,
      counts,
      reason: `Historique insuffisant : ${counts.home} match(s) pour ${ev.home.name}, ${counts.away} pour ${ev.away.name}, ${counts.league} au total (minimum ${cfg.minTeamMatches} par équipe, ${cfg.minLeagueMatches} au total).`,
    };
  const long = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.longHalfLifeDays })!;
  const short = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.shortHalfLifeDays })!;
  return { model: new HockeyModel(bundle, matches, cutoff, cfg, main, long, short), counts, reason: undefined };
}
