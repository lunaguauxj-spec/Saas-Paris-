import type {
  EventDataBundle,
  ModelSummary,
  PlayerGameRecord,
  PlayerProfile,
  PlayerStatKey,
  RiskFactor,
  ScenarioSpec,
  TeamMatchRecord,
  TeamProfile,
  TeamSide,
} from '../../core/types.ts';
import { fitTeamRatings, pairMoments, sideLinear, teamRating, type TeamRatingFit } from '../../fit/teamRatings.ts';
import { countVector, pmfCdf, probOver, probUnder } from '../../math/distributions.ts';
import { SymMatrix, cholesky } from '../../math/linalg.ts';
import { Rng } from '../../math/rng.ts';
import { DAY_MS, correlation, round } from '../../math/stats.ts';
import { normalCdf } from '../../math/special.ts';
import { normalOverInteger, normalUnderInteger } from '../../math/distributions.ts';
import { formWindows, homeAwaySplit, restDays } from '../../data/windows.ts';
import { sampleScore } from '../../data/quality.ts';
import { fr, lineLabel, memo, percentileRank, risk, signed, type FactorComponent, type ProbabilityModel, type ScenarioCheck, type ScenarioDescriptor } from '../common.ts';
import { buildPlayerContexts, playerFormIndex, type PlayerContext } from '../players.ts';

export const BASKETBALL_MODEL_ID = 'basketball-gaussian-ratings';
export const BASKETBALL_MODEL_VERSION = '1.0.0';

export const BASKETBALL_DEFAULTS = {
  halfLifeDays: 120,
  longHalfLifeDays: 540,
  shortHalfLifeDays: 30,
  windowDays: 2 * 365,
  priorSdOff: 5,
  priorSdDef: 5,
  minTeamMatches: 8,
  minLeagueMatches: 60,
  minPlayerGames: 8,
  minPlayerMinutes: 150,
  intervalSamples: 120,
  mcPoint: 20000,
  mcSample: 1000,
};
export type BasketballConfig = typeof BASKETBALL_DEFAULTS;

export const BB_STATS: Array<{ key: PlayerStatKey; label: string }> = [
  { key: 'points', label: 'points' },
  { key: 'rebounds', label: 'rebonds' },
  { key: 'assists', label: 'passes décisives' },
  { key: 'threes_made', label: 'paniers à 3 points' },
  { key: 'steals', label: 'interceptions' },
  { key: 'blocks', label: 'contres' },
];
const DD_KEYS: PlayerStatKey[] = ['points', 'rebounds', 'assists', 'steals', 'blocks'];
const COMBOS: Record<string, PlayerStatKey[]> = {
  pra: ['points', 'rebounds', 'assists'],
  pr: ['points', 'rebounds'],
  pa: ['points', 'assists'],
  ra: ['rebounds', 'assists'],
};
const COMBO_LABEL: Record<string, string> = { pra: 'points + rebonds + passes', pr: 'points + rebonds', pa: 'points + passes', ra: 'rebonds + passes' };

interface BbPlayer {
  ctx: PlayerContext;
  side: TeamSide;
  rate: Record<string, { shape: number; rateMin: number }>;
  minutesSd: number;
  corr: number[][];
  corrChol: SymMatrix;
  available: boolean;
  reason?: string;
  games: number;
}

export interface BasketballLatent {
  mh: number;
  ma: number;
  sigma: number;
  rho: number;
  rates: Map<string, Record<string, number>>; // par minute
  mc: boolean; // true = point (MC fin), false = tirage (MC grossier)
}

export class BasketballModel implements ProbabilityModel<BasketballLatent> {
  readonly id = BASKETBALL_MODEL_ID;
  readonly version = BASKETBALL_MODEL_VERSION;
  readonly name = 'Basketball — ratings offensifs/défensifs gaussiens (ridge, pondération temporelle) + props joueurs (binomiale négative, copule gaussienne)';
  readonly components: FactorComponent[] = [];
  readonly intervalSamples: number;
  private quality = 70;
  private readonly homeId: string;
  private readonly awayId: string;
  private readonly homeName: string;
  private readonly awayName: string;
  private readonly comp: Record<string, [number, number]> = {};
  private readonly mean: [number, number];
  private readonly chol: SymMatrix;
  private readonly cov: number[][];
  private readonly sigma: number;
  private readonly rho: number;
  private readonly rest: { home: number | null; away: number | null };
  private readonly players = new Map<string, BbPlayer>();
  private readonly dispersion: Record<string, number> = {};
  private readonly gameMinutes: number;
  private readonly leagueTotal: number;
  private readonly mcCache: (l: BasketballLatent) => Map<string, Float64Array[]>;
  private readonly normals = new Map<string, Float64Array[]>();

  constructor(
    private readonly bundle: EventDataBundle,
    private readonly matches: TeamMatchRecord[],
    private readonly games: PlayerGameRecord[],
    private readonly cutoff: string,
    private readonly cfg: BasketballConfig,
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
    this.rest = { home: restDays(this.homeId, matches, ev.startTime), away: restDays(this.awayId, matches, ev.startTime) };
    const b2b = (d: number | null) => (d !== null && d <= 1.5 ? 1 : 0);
    const xh = [b2b(this.rest.home), b2b(this.rest.away)];
    const xa = [b2b(this.rest.away), b2b(this.rest.home)];
    const h = sideLinear(main, this.homeId, this.awayId, !ev.neutral, xh)!;
    const a = sideLinear(main, this.awayId, this.homeId, false, xa)!;
    const mom = pairMoments(main, h, a);
    const g = main.glm;
    const ih = main.index.get(this.homeId)!;
    const ia = main.index.get(this.awayId)!;
    const lt = (fit: TeamRatingFit, id: string, k: 'off' | 'def', fallback: number) => {
      const i = fit.index.get(id);
      return i === undefined ? fallback : fit.glm[k][i];
    };
    const ltOffH = lt(long, this.homeId, 'off', g.off[ih]);
    const ltDefH = lt(long, this.homeId, 'def', g.def[ih]);
    const ltOffA = lt(long, this.awayId, 'off', g.off[ia]);
    const ltDefA = lt(long, this.awayId, 'def', g.def[ia]);
    this.comp['intercept'] = [g.intercept, g.intercept];
    this.comp['home_adv'] = [ev.neutral ? 0 : g.home, 0];
    this.comp['off_base:home'] = [ltOffH, 0];
    this.comp['def_base:away'] = [ltDefA, 0];
    this.comp['off_base:away'] = [0, ltOffA];
    this.comp['def_base:home'] = [0, ltDefH];
    this.comp['form:home'] = [g.off[ih] - ltOffH, g.def[ih] - ltDefH];
    this.comp['form:away'] = [g.def[ia] - ltDefA, g.off[ia] - ltOffA];
    this.comp['rest'] = [g.beta[0] * xh[0] + g.beta[1] * xh[1], g.beta[0] * xa[0] + g.beta[1] * xa[1]];
    this.mean = [Object.values(this.comp).reduce((s, c) => s + c[0], 0), Object.values(this.comp).reduce((s, c) => s + c[1], 0)];
    if (Math.abs(this.mean[0] - mom.mean[0]) > 1e-6) throw new Error('décomposition incohérente');
    this.cov = mom.cov;
    this.chol = cholesky(SymMatrix.fromArray(mom.cov));
    this.sigma = Math.sqrt(g.sigma2);
    this.rho = this.residualCorrelation();
    this.leagueTotal = 2 * main.leagueMean;
    this.gameMinutes = this.inferGameMinutes();
    this.estimateDispersion();
    this.buildPlayers();
    this.buildComponents();
    this.mcCache = memo(() => new Map<string, Float64Array[]>());
  }

  setGlobalQuality(q: number): void {
    this.quality = q;
  }

  private residualCorrelation(): number {
    const g = this.main.glm;
    const cut = Date.parse(this.cutoff);
    const rh: number[] = [];
    const ra: number[] = [];
    for (const m of this.matches) {
      if (Date.parse(m.date) >= cut) continue;
      const ih = this.main.index.get(m.homeId);
      const ia = this.main.index.get(m.awayId);
      if (ih === undefined || ia === undefined) continue;
      const eh = g.intercept + (m.neutral ? 0 : g.home) + g.off[ih] + g.def[ia];
      const ea = g.intercept + g.off[ia] + g.def[ih];
      rh.push(m.homeScore - eh);
      ra.push(m.awayScore - ea);
    }
    const r = correlation(rh, ra);
    return Number.isFinite(r) ? Math.max(-0.5, Math.min(0.8, r)) : 0;
  }

  private inferGameMinutes(): number {
    const byMatch = new Map<string, Map<string, number>>();
    for (const pg of this.games) {
      const m = byMatch.get(pg.matchId) ?? new Map();
      m.set(pg.teamId, (m.get(pg.teamId) ?? 0) + pg.minutes);
      byMatch.set(pg.matchId, m);
    }
    const totals: number[] = [];
    for (const m of byMatch.values()) for (const v of m.values()) totals.push(v / 5);
    if (totals.length < 5) return 48;
    totals.sort((x, y) => x - y);
    const med = totals[Math.floor(totals.length / 2)];
    return med < 44 ? 40 : 48;
  }

  private estimateDispersion(): void {
    // Dispersion de Pearson regroupée (tous joueurs) : Var = φ × moyenne, conditionnellement aux minutes
    const byPlayer = new Map<string, PlayerGameRecord[]>();
    for (const g of this.games) {
      if (g.minutes < 8) continue;
      const l = byPlayer.get(g.playerId) ?? [];
      l.push(g);
      byPlayer.set(g.playerId, l);
    }
    for (const st of BB_STATS) {
      let num = 0;
      let den = 0;
      for (const list of byPlayer.values()) {
        if (list.length < 5) continue;
        let v = 0;
        let m = 0;
        for (const g of list) {
          v += g.stats[st.key] ?? 0;
          m += g.minutes;
        }
        const rate = v / m;
        for (const g of list) {
          const e = rate * g.minutes;
          if (e <= 0.05) continue;
          num += ((g.stats[st.key] ?? 0) - e) ** 2;
          den += e;
        }
      }
      this.dispersion[st.key] = den > 0 ? Math.max(1, num / den) : 1.3;
    }
  }

  private buildPlayers(): void {
    // Moyennes par minute de la ligue (a priori)
    const leagueRate: Record<string, number> = {};
    let totalMin = 0;
    for (const g of this.games) totalMin += g.minutes;
    for (const st of BB_STATS) leagueRate[st.key] = totalMin > 0 ? this.games.reduce((s, g) => s + (g.stats[st.key] ?? 0), 0) / totalMin : 0;
    const priorMinutes = 120;
    for (const side of ['home', 'away'] as const) {
      const teamId = side === 'home' ? this.homeId : this.awayId;
      const ctxs = buildPlayerContexts(teamId, this.bundle.players, this.games, this.matches, this.bundle.availability, this.bundle.lineups, {
        cutoff: this.cutoff,
        windowDays: 365,
        halfLifeDays: 90,
        recentTeamMatchesN: 10,
        fullGame: this.gameMinutes,
        typicalSubMinutes: 15,
      });
      for (const ctx of ctxs) {
        const rate: BbPlayer['rate'] = {};
        for (const st of BB_STATS) {
          let v = 0;
          let m = 0;
          for (let i = 0; i < ctx.games.length; i++) {
            v += ctx.weights[i] * (ctx.games[i].stats[st.key] ?? 0);
            m += ctx.weights[i] * ctx.games[i].minutes;
          }
          rate[st.key] = { shape: leagueRate[st.key] * priorMinutes + v, rateMin: priorMinutes + m };
        }
        const played = ctx.games.filter((g) => g.minutes > 0).slice(0, 15);
        const mins = played.map((g) => g.minutes);
        const mMean = mins.reduce((s, v) => s + v, 0) / Math.max(1, mins.length);
        const minutesSd = mins.length >= 4 ? Math.sqrt(mins.reduce((s, v) => s + (v - mMean) ** 2, 0) / (mins.length - 1)) : 6;
        // Corrélations entre statistiques (copule) : estimées si assez de matchs, sinon indépendance partielle
        const rows = ctx.games.filter((g) => g.minutes >= 10).slice(0, 40);
        const corr = DD_KEYS.map((a, i) =>
          DD_KEYS.map((b, j) => {
            if (i === j) return 1;
            if (rows.length < 15) return 0.15;
            const r = correlation(rows.map((g) => g.stats[a] ?? 0), rows.map((g) => g.stats[b] ?? 0));
            return Number.isFinite(r) ? Math.max(-0.6, Math.min(0.8, r * (rows.length / (rows.length + 10)))) : 0.15;
          }),
        );
        let available = true;
        let reason: string | undefined;
        const nGames = played.length;
        if (ctx.status === 'out' || ctx.status === 'suspended') {
          available = false;
          reason = `Joueur ${ctx.status === 'out' ? 'absent' : 'suspendu'}${ctx.statusReason ? ` (${ctx.statusReason})` : ''} selon la dernière information disponible.`;
        } else if (ctx.lineup === 'not_in_squad') {
          available = false;
          reason = 'Absent de la feuille de match officielle.';
        } else if (nGames < this.cfg.minPlayerGames || ctx.totalMinutes < this.cfg.minPlayerMinutes) {
          available = false;
          reason = `Historique individuel insuffisant (${nGames} match(s), ${fr(ctx.totalMinutes, 0)} min).`;
        } else if (ctx.expectedMinutes === null || ctx.expectedMinutes < 8) {
          available = false;
          reason = 'Temps de jeu attendu trop faible ou non estimable.';
        }
        this.players.set(ctx.info.id, { ctx, side, rate, minutesSd, corr, corrChol: cholesky(SymMatrix.fromArray(corr)), available, reason, games: nGames });
      }
    }
  }

  private teamAvg(side: TeamSide): number {
    const g = this.main.glm;
    const i = this.main.index.get(side === 'home' ? this.homeId : this.awayId)!;
    return g.intercept + 0.5 * g.home + g.off[i];
  }

  private playerMeans(l: BasketballLatent, id: string): Record<string, { mean: number; variance: number }> | null {
    const p = this.players.get(id);
    const rates = l.rates.get(id);
    if (!p || !rates) return null;
    const minutes = p.ctx.expectedMinutes ?? 0;
    const teamPts = p.side === 'home' ? l.mh : l.ma;
    const fPts = teamPts / this.teamAvg(p.side);
    const fPace = (l.mh + l.ma) / this.leagueTotal;
    const out: Record<string, { mean: number; variance: number }> = {};
    for (const st of BB_STATS) {
      const f = st.key === 'points' || st.key === 'threes_made' ? fPts : fPace;
      const r = rates[st.key] * f;
      const mean = r * minutes;
      const variance = this.dispersion[st.key] * mean + r * r * p.minutesSd * p.minutesSd;
      out[st.key] = { mean, variance };
    }
    return out;
  }

  point(exclude?: ReadonlySet<string>): BasketballLatent {
    let mh = 0;
    let ma = 0;
    for (const [k, v] of Object.entries(this.comp)) {
      if (exclude?.has(k)) continue;
      mh += v[0];
      ma += v[1];
    }
    const rates = new Map<string, Record<string, number>>();
    for (const [id, p] of this.players) {
      if (!p.available) continue;
      const r: Record<string, number> = {};
      for (const st of BB_STATS) r[st.key] = p.rate[st.key].shape / p.rate[st.key].rateMin;
      rates.set(id, r);
    }
    return { mh, ma, sigma: this.sigma, rho: this.rho, rates, mc: true };
  }

  sample(rng: Rng): BasketballLatent {
    const z0 = rng.normal();
    const z1 = rng.normal();
    const mh = this.mean[0] + this.chol.get(0, 0) * z0;
    const ma = this.mean[1] + this.chol.get(1, 0) * z0 + this.chol.get(1, 1) * z1;
    const rates = new Map<string, Record<string, number>>();
    for (const [id, p] of this.players) {
      if (!p.available) continue;
      const r: Record<string, number> = {};
      for (const st of BB_STATS) r[st.key] = rng.gamma(p.rate[st.key].shape) / p.rate[st.key].rateMin;
      rates.set(id, r);
    }
    return { mh, ma, sigma: this.sigma, rho: this.rho, rates, mc: false };
  }

  /**
   * Distribution de la marge finale sur les entiers non nuls (la prolongation départage toujours) :
   * loi normale discrétisée, masse de l'égalité redistribuée proportionnellement.
   */
  private marginPmf(l: BasketballLatent): Map<number, number> {
    let c = this.marginCache.get(l);
    if (c) return c;
    const sd = l.sigma * Math.sqrt(2 - 2 * l.rho);
    const m = l.mh - l.ma;
    c = new Map<number, number>();
    let tot = 0;
    for (let k = -90; k <= 90; k++) {
      if (k === 0) continue;
      const pk = normalCdf(k + 0.5, m, sd) - normalCdf(k - 0.5, m, sd);
      c.set(k, pk);
      tot += pk;
    }
    for (const [k, v] of c) c.set(k, v / tot);
    this.marginCache.set(l, c);
    return c;
  }
  private readonly marginCache = new WeakMap<BasketballLatent, Map<number, number>>();

  probability(l: BasketballLatent, spec: ScenarioSpec): number | null {
    const sdTotal = l.sigma * Math.sqrt(2 + 2 * l.rho);
    const line = spec.line ?? 0;
    const sel = spec.selection;
    const sumMargin = (pred: (k: number) => boolean) => {
      let s = 0;
      for (const [k, v] of this.marginPmf(l)) if (pred(k)) s += v;
      return s;
    };
    switch (spec.market) {
      case 'moneyline':
        return sumMargin((k) => (sel === 'home' ? k > 0 : k < 0));
      case 'spread': {
        const sgn = spec.side === 'away' ? -1 : 1;
        return sumMargin((k) => sgn * k + line > 0);
      }
      case 'total_points':
        return sel === 'over' ? normalOverInteger(line, l.mh + l.ma, sdTotal) : normalUnderInteger(line, l.mh + l.ma, sdTotal);
      case 'team_points': {
        const mu = spec.side === 'away' ? l.ma : l.mh;
        return sel === 'over' ? normalOverInteger(line, mu, l.sigma) : normalUnderInteger(line, mu, l.sigma);
      }
      case 'winning_margin': {
        // sélection "home:1-5", "away:16+"
        const [who, range] = sel.split(':');
        if (!range) return null;
        const [lo, hi] = range.endsWith('+') ? [Number(range.slice(0, -1)), Infinity] : range.split('-').map(Number);
        const sgn = who === 'away' ? -1 : 1;
        return sumMargin((k) => sgn * k >= lo && sgn * k <= hi);
      }
      default:
        return this.playerProbability(l, spec);
    }
  }

  private playerProbability(l: BasketballLatent, spec: ScenarioSpec): number | null {
    if (!spec.playerId) return null;
    const pm = this.playerMeans(l, spec.playerId);
    if (!pm) return null;
    const line = spec.line ?? 0;
    const statKey = spec.market.replace(/^player_/, '');
    if (pm[statKey]) {
      const pmf = countVector(pm[statKey].mean, pm[statKey].variance);
      return spec.selection === 'under' ? probUnder(pmf, line) : probOver(pmf, line);
    }
    if (statKey === 'double_double' || statKey === 'triple_double' || COMBOS[statKey]) {
      const sims = this.simulate(l, spec.playerId, pm);
      if (statKey === 'double_double' || statKey === 'triple_double') {
        const need = statKey === 'double_double' ? 2 : 3;
        const n = sims[0].length;
        let hits = 0;
        for (let k = 0; k < n; k++) {
          let c = 0;
          for (let s = 0; s < DD_KEYS.length; s++) if (sims[s][k] >= 10) c++;
          if (c >= need) hits++;
        }
        return hits / n;
      }
      const idxs = COMBOS[statKey].map((k) => DD_KEYS.indexOf(k));
      const n = sims[0].length;
      let over = 0;
      let under = 0;
      for (let k = 0; k < n; k++) {
        let sum = 0;
        for (const i of idxs) sum += sims[i][k];
        if (sum > line) over++;
        if (sum < line) under++;
      }
      return spec.selection === 'under' ? under / n : over / n;
    }
    return null;
  }

  /** Simulation par copule gaussienne (nombres aléatoires communs pour stabiliser les intervalles). */
  private simulate(l: BasketballLatent, id: string, pm: Record<string, { mean: number; variance: number }>): Float64Array[] {
    const cache = this.mcCache(l);
    const hit = cache.get(id);
    if (hit) return hit;
    const p = this.players.get(id)!;
    const n = l.mc ? this.cfg.mcPoint : this.cfg.mcSample;
    const key = `${id}|${n}`;
    let u = this.normals.get(key);
    if (!u) {
      const rng = new Rng(`${id}|copula`);
      u = DD_KEYS.map(() => new Float64Array(n));
      const L = p.corrChol;
      const z = new Float64Array(DD_KEYS.length);
      for (let k = 0; k < n; k++) {
        for (let i = 0; i < z.length; i++) z[i] = rng.normal();
        for (let i = 0; i < z.length; i++) {
          let s = 0;
          for (let j = 0; j <= i; j++) s += L.get(i, j) * z[j];
          u[i][k] = normalCdf(s);
        }
      }
      this.normals.set(key, u);
    }
    const out = DD_KEYS.map((stat, i) => {
      const cdf = pmfCdf(countVector(pm[stat].mean, pm[stat].variance));
      const arr = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        const target = u![i][k];
        let lo = 0;
        let hi = cdf.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cdf[mid] >= target) hi = mid;
          else lo = mid + 1;
        }
        arr[k] = lo;
      }
      return arr;
    });
    cache.set(id, out);
    return out;
  }

  check(spec: ScenarioSpec): ScenarioCheck {
    const nMin = Math.min(this.main.perTeamMatches.get(this.homeId) ?? 0, this.main.perTeamMatches.get(this.awayId) ?? 0);
    const risks: RiskFactor[] = [];
    if (this.describe(spec) === null) return { ok: false, reason: 'Scénario non reconnu.', dataQuality: this.quality, observations: 0, risks };
    if (spec.playerId) {
      const p = this.players.get(spec.playerId);
      if (!p) return { ok: false, reason: 'Aucune donnée individuelle pour ce joueur.', dataQuality: 0, observations: 0, risks };
      if (!p.available) return { ok: false, reason: p.reason, dataQuality: 0, observations: p.games, risks };
      if (!p.ctx.lineupConfirmed)
        risks.push(risk('lineup', 'Rotation non confirmée', 'medium', `Temps de jeu estimé à ${fr(p.ctx.expectedMinutes ?? 0, 0)} min (écart-type ${fr(p.minutesSd, 0)} min).`));
      if (p.ctx.status === 'doubtful') risks.push(risk('doubtful', 'Joueur incertain', 'high', p.ctx.statusReason ?? 'Statut incertain.'));
      if (spec.market.includes('double') || COMBOS[spec.market.replace('player_', '')])
        risks.push(risk('copula', 'Dépendance entre statistiques', 'low', 'Corrélations estimées sur les matchs du joueur (copule gaussienne, rétrécie).'));
      const q = Math.round(0.5 * this.quality + 0.5 * sampleScore(p.games, 30));
      return { ok: true, dataQuality: q, observations: p.games, risks };
    }
    return { ok: true, dataQuality: this.quality, observations: nMin, risks };
  }

  describe(spec: ScenarioSpec): ScenarioDescriptor | null {
    const H = this.homeName;
    const A = this.awayName;
    const L = spec.line !== undefined ? lineLabel(spec.line) : '';
    const ouw = spec.selection === 'over' ? 'Plus de' : spec.selection === 'under' ? 'Moins de' : '';
    const M = 'Loi normale bivariée des scores (ratings ridge, corrélation résiduelle estimée)';
    const who = spec.side === 'away' ? A : H;
    switch (spec.market) {
      case 'moneyline':
        return { label: `Victoire ${spec.selection === 'home' ? H : A}`, category: 'result', groups: ['teams'], methodology: M };
      case 'spread': {
        if (spec.line === undefined) return null;
        const s = spec.line > 0 ? '+' : spec.line < 0 ? '−' : '';
        return { label: `Handicap ${who} ${s}${lineLabel(Math.abs(spec.line))}`, category: 'handicap', groups: ['handicap', 'teams'], methodology: M };
      }
      case 'total_points':
        return ouw ? { label: `${ouw} ${L} points (total du match)`, category: 'totals', groups: ['totals'], methodology: M } : null;
      case 'team_points':
        return ouw ? { label: `${who} : ${ouw.toLowerCase()} ${L} points`, category: 'team_totals', groups: ['totals', 'teams'], methodology: M } : null;
      case 'winning_margin': {
        const [w, range] = spec.selection.split(':');
        if (!range) return null;
        return { label: `${w === 'away' ? A : H} gagne de ${range.replace('-', ' à ').replace('+', ' points ou plus')}${range.endsWith('+') ? '' : ' points'}`, category: 'margin', groups: ['scenarios', 'handicap'], methodology: M };
      }
    }
    if (!spec.playerId) return null;
    const pname = this.players.get(spec.playerId)?.ctx.info.name ?? spec.playerId;
    const key = spec.market.replace(/^player_/, '');
    const PM = 'Binomiale négative : taux par minute a posteriori × minutes attendues × contexte du match';
    const st = BB_STATS.find((s) => s.key === key);
    if (st) return ouw ? { label: `${pname} : ${ouw.toLowerCase()} ${L} ${st.label}`, category: 'player', groups: ['players', 'individual'], methodology: PM } : null;
    if (key === 'double_double') return { label: `${pname} réalise un double-double`, category: 'player', groups: ['players', 'individual'], methodology: 'Simulation par copule gaussienne des statistiques corrélées' };
    if (key === 'triple_double') return { label: `${pname} réalise un triple-double`, category: 'player', groups: ['players', 'individual'], methodology: 'Simulation par copule gaussienne des statistiques corrélées' };
    if (COMBOS[key]) return ouw ? { label: `${pname} : ${ouw.toLowerCase()} ${L} ${COMBO_LABEL[key]}`, category: 'player', groups: ['players', 'individual'], methodology: 'Simulation par copule gaussienne des statistiques corrélées' } : null;
    return null;
  }

  defaultScenarios(): ScenarioSpec[] {
    const pt = this.point();
    const s: ScenarioSpec[] = [{ market: 'moneyline', selection: 'home' }, { market: 'moneyline', selection: 'away' }];
    const m = pt.mh - pt.ma;
    const c = Math.round(-m) + 0.5;
    for (const line of [c - 6, c - 3, c, c + 3, c + 6]) s.push({ market: 'spread', selection: 'yes', side: 'home', line });
    const tot = Math.round(pt.mh + pt.ma) + 0.5;
    for (const line of [tot - 10, tot - 5, tot, tot + 5, tot + 10]) for (const sel of ['over', 'under']) s.push({ market: 'total_points', selection: sel, line });
    for (const side of ['home', 'away'] as const) {
      const mu = Math.round(side === 'home' ? pt.mh : pt.ma) + 0.5;
      for (const line of [mu - 5, mu, mu + 5]) s.push({ market: 'team_points', selection: 'over', side, line });
      for (const range of ['1-5', '6-10', '11-15', '16+']) s.push({ market: 'winning_margin', selection: `${side}:${range}` });
    }
    const ranked = [...this.players.entries()].filter(([, p]) => p.available).sort((a, b) => (b[1].ctx.expectedMinutes ?? 0) - (a[1].ctx.expectedMinutes ?? 0)).slice(0, 16);
    for (const [id] of ranked) {
      const pm = this.playerMeans(pt, id)!;
      const pts = pm.points.mean;
      const thresholds = new Set([14.5, 19.5, 24.5, Math.floor(pts) + 0.5]);
      for (const line of [...thresholds].sort((a, b) => a - b)) if (line < pts + 12) s.push({ market: 'player_points', selection: 'over', line, playerId: id });
      for (const line of [4.5, 7.5, Math.floor(pm.rebounds.mean) + 0.5]) s.push({ market: 'player_rebounds', selection: 'over', line, playerId: id });
      for (const line of [4.5, Math.floor(pm.assists.mean) + 0.5]) s.push({ market: 'player_assists', selection: 'over', line, playerId: id });
      s.push({ market: 'player_threes_made', selection: 'over', line: Math.max(0.5, Math.floor(pm.threes_made.mean) + 0.5), playerId: id });
      s.push({ market: 'player_pra', selection: 'over', line: Math.floor(pm.points.mean + pm.rebounds.mean + pm.assists.mean) + 0.5, playerId: id });
      s.push({ market: 'player_double_double', selection: 'yes', playerId: id });
      if (pm.points.mean + pm.rebounds.mean + pm.assists.mean > 25) s.push({ market: 'player_triple_double', selection: 'yes', playerId: id });
    }
    return s;
  }

  private buildComponents(): void {
    const g = this.main.glm;
    const teamMarket = (s: ScenarioSpec) => !s.playerId;
    const add = (id: string, label: string, detail: string, appliesTo: (s: ScenarioSpec) => boolean = () => true) => this.components.push({ id, label, detail, appliesTo });
    if (!this.bundle.event.neutral) add('home_adv', `Avantage du terrain (${this.homeName})`, `Effet domicile estimé : ${signed(g.home, 1)} points (±${fr(Math.sqrt(g.cov.get(1, 1)), 1)}).`);
    add('off_base:home', `Attaque de fond de ${this.homeName}`, `${signed(this.comp['off_base:home'][0], 1)} points vs moyenne (long terme).`);
    add('def_base:away', `Défense de fond de ${this.awayName}`, `${signed(this.comp['def_base:away'][0], 1)} points concédés vs moyenne.`);
    add('off_base:away', `Attaque de fond de ${this.awayName}`, `${signed(this.comp['off_base:away'][1], 1)} points vs moyenne (long terme).`);
    add('def_base:home', `Défense de fond de ${this.homeName}`, `${signed(this.comp['def_base:home'][1], 1)} points concédés vs moyenne.`);
    add('form:home', `Forme récente de ${this.homeName}`, `Écart forme récente (demi-vie ${this.cfg.halfLifeDays} j) vs long terme : attaque ${signed(this.comp['form:home'][0], 1)}, défense ${signed(this.comp['form:home'][1], 1)} points.`);
    add('form:away', `Forme récente de ${this.awayName}`, `Écart forme récente vs long terme : attaque ${signed(this.comp['form:away'][1], 1)}, défense ${signed(this.comp['form:away'][0], 1)} points.`);
    if (this.comp['rest'][0] !== 0 || this.comp['rest'][1] !== 0)
      add('rest', 'Back-to-back / fatigue', `Repos : ${this.homeName} ${this.rest.home === null ? '?' : fr(this.rest.home, 0)} j, ${this.awayName} ${this.rest.away === null ? '?' : fr(this.rest.away, 0)} j. Effet estimé d’un back-to-back : ${signed(g.beta[0], 1)} pts marqués, ${signed(g.beta[1], 1)} pts pour l’adversaire.`);
    void teamMarket;
  }

  summary(): ModelSummary {
    const pt = this.point();
    const g = this.main.glm;
    return {
      id: this.id,
      version: this.version,
      name: this.name,
      description:
        'Points de chaque équipe = moyenne + domicile + attaque − défense adverse + fatigue, estimés par régression ridge pondérée dans le temps (a priori estimés par Bayes empirique). Scores modélisés par une loi normale bivariée (corrélation résiduelle estimée). Joueurs : taux par minute a posteriori (Gamma) × minutes attendues × contexte, loi binomiale négative ; combinaisons et double-doubles par copule gaussienne.',
      methodology: [
        `Demi-vie ${this.cfg.halfLifeDays} jours ; écart-type résiduel σ = ${fr(this.sigma, 1)} points, corrélation des scores ρ = ${fr(this.rho, 2)}.`,
        `Durée réglementaire détectée : ${this.gameMinutes} minutes.`,
        `Intervalles : ${this.cfg.intervalSamples} tirages des paramètres ; simulations ${this.cfg.mcPoint} (point) / ${this.cfg.mcSample} (tirages).`,
      ],
      expected: [
        { label: `Points attendus ${this.homeName}`, value: pt.mh, se: Math.sqrt(this.cov[0][0]) },
        { label: `Points attendus ${this.awayName}`, value: pt.ma, se: Math.sqrt(this.cov[1][1]) },
        { label: 'Total attendu', value: pt.mh + pt.ma },
      ],
      diagnostics: {
        matchs_utilises: this.main.matchesUsed,
        equipes: this.main.teams.length,
        sigma_residuel: round(this.sigma, 2),
        rho_scores: round(this.rho, 3),
        avantage_domicile: round(g.home, 2),
        convergence: g.converged ? 'oui' : 'non',
      },
      assumptions: [
        'Marge et total suivent approximativement une loi normale (correction de continuité pour les scores entiers).',
        'Les prolongations sont incluses dans les scores historiques utilisés.',
        'Le rythme (pace) est capté implicitement par les ratings offensifs et défensifs.',
        'Minutes attendues : moyenne récente (rotation), pondérée par le statut de disponibilité.',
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
      out.push({
        side,
        participant: side === 'home' ? this.bundle.event.home : this.bundle.event.away,
        formIndex: si !== undefined ? percentileRank(this.short.glm.off[si] - this.short.glm.def[si], net) : null,
        windows: formWindows(id, past),
        homeAwaySplit: homeAwaySplit(id, past, side),
        ratings: [
          { label: 'Attaque (pts vs moyenne)', value: r.off, se: r.offSe, unit: 'pts', percentile: percentileRank(r.off, Array.from(g.off)) },
          { label: 'Défense (pts concédés vs moyenne)', value: r.def, se: r.defSe, unit: 'pts', percentile: 100 - percentileRank(r.def, Array.from(g.def)) },
          { label: 'Points attendus (ce match)', value: side === 'home' ? pt.mh : pt.ma, unit: 'pts' },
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
      const pm = p.available ? this.playerMeans(pt, id) : null;
      const opp = this.main.index.get(p.side === 'home' ? this.awayId : this.homeId);
      out.push({
        playerId: id,
        name: p.ctx.info.name,
        teamSide: p.side,
        position: p.ctx.info.position,
        formIndex: playerFormIndex(p.ctx, ['points', 'rebounds', 'assists']),
        matchupIndex: opp !== undefined ? percentileRank(this.main.glm.def[opp], defs) : null,
        expectedMinutes: p.ctx.expectedMinutes,
        expectedVolume: pm ? { label: 'Points attendus', value: pm.points.mean } : null,
        dataConfidence: Math.round(sampleScore(p.games, 30)),
        sample: { games: p.games, minutes: p.ctx.totalMinutes },
        metrics: pm
          ? [
              { label: 'Points attendus', value: pm.points.mean },
              { label: 'Rebonds attendus', value: pm.rebounds.mean },
              { label: 'Passes attendues', value: pm.assists.mean },
              { label: '3 pts attendus', value: pm.threes_made.mean },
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
    const lineups = [this.homeId, this.awayId].every((t) => this.bundle.lineups.some((l) => l.teamId === t && l.confirmed));
    if (!lineups) r.push(risk('lineup', 'Cinq de départ non confirmés', 'medium', 'Les rotations sont estimées à partir des matchs récents.'));
    for (const side of ['home', 'away'] as const) {
      const id = side === 'home' ? this.homeId : this.awayId;
      const out = this.bundle.availability.filter((a) => a.teamId === id && (a.status === 'out' || a.status === 'doubtful'));
      if (out.length)
        r.push(risk(`absences:${side}`, `Absences — ${side === 'home' ? this.homeName : this.awayName}`, 'medium', `${out.length} joueur(s) absent(s)/incertain(s) ; l’impact collectif n’est capté que via les ratings récents.`));
      const last = this.main.perTeamLastDate.get(id);
      if (last && (Date.parse(this.cutoff) - Date.parse(last)) / DAY_MS > 30)
        r.push(risk(`stale:${side}`, 'Données anciennes', 'medium', `Dernier match connu il y a plus de 30 jours.`));
    }
    r.push(risk('variance', 'Variabilité statistique', 'low', `Écart-type de la marge ≈ ${fr(this.sigma * Math.sqrt(2 - 2 * this.rho), 1)} points.`));
    return r;
  }

  inputsFor(spec: ScenarioSpec): Array<{ label: string; value: string }> {
    const pt = this.point();
    const out = [
      { label: `Points attendus ${this.homeName}`, value: `${fr(pt.mh, 1)} (±${fr(Math.sqrt(this.cov[0][0]), 1)})` },
      { label: `Points attendus ${this.awayName}`, value: `${fr(pt.ma, 1)} (±${fr(Math.sqrt(this.cov[1][1]), 1)})` },
      { label: 'Écart-type de la marge', value: `${fr(this.sigma * Math.sqrt(2 - 2 * this.rho), 1)} pts` },
      { label: 'Écart-type du total', value: `${fr(this.sigma * Math.sqrt(2 + 2 * this.rho), 1)} pts` },
    ];
    if (spec.playerId) {
      const pm = this.playerMeans(pt, spec.playerId);
      const p = this.players.get(spec.playerId);
      if (pm && p) {
        out.push({ label: 'Minutes attendues', value: `${fr(p.ctx.expectedMinutes ?? 0, 1)} (±${fr(p.minutesSd, 1)})` });
        for (const st of BB_STATS.slice(0, 4)) out.push({ label: `${st.label} attendus`, value: `${fr(pm[st.key].mean, 1)} (écart-type ${fr(Math.sqrt(pm[st.key].variance), 1)})` });
      }
    }
    return out;
  }
}

export function prepareBasketball(bundle: EventDataBundle, matches: TeamMatchRecord[], games: PlayerGameRecord[], cfg: BasketballConfig = BASKETBALL_DEFAULTS) {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const b2b = (team: string, date: string) => {
    const d = restDays(team, matches, date);
    return d !== null && d <= 1.5 ? 1 : 0;
  };
  const base = {
    family: 'gaussian' as const,
    cutoff,
    windowDays: cfg.windowDays,
    priorSdOff: cfg.priorSdOff,
    priorSdDef: cfg.priorSdDef,
    priorSdHome: 6,
    priorSdCov: 3,
    value: (m: TeamMatchRecord, side: TeamSide) => (side === 'home' ? m.homeScore : m.awayScore),
    covariates: (m: TeamMatchRecord, side: TeamSide) => {
      const own = side === 'home' ? m.homeId : m.awayId;
      const opp = side === 'home' ? m.awayId : m.homeId;
      return [b2b(own, m.date), b2b(opp, m.date)];
    },
    nCovariates: 2,
    estimatePriorScale: true,
    priorScaleBounds: [0.5, 15] as [number, number],
  };
  const main = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.halfLifeDays });
  const counts = { home: main?.perTeamMatches.get(ev.home.id) ?? 0, away: main?.perTeamMatches.get(ev.away.id) ?? 0, league: main?.matchesUsed ?? 0 };
  if (!main || counts.league < cfg.minLeagueMatches || counts.home < cfg.minTeamMatches || counts.away < cfg.minTeamMatches)
    return {
      model: null,
      counts,
      reason: `Historique insuffisant : ${counts.home} match(s) pour ${ev.home.name}, ${counts.away} pour ${ev.away.name}, ${counts.league} dans la compétition (minimum ${cfg.minTeamMatches} par équipe, ${cfg.minLeagueMatches} au total).`,
    };
  const long = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.longHalfLifeDays })!;
  const short = fitTeamRatings(matches, { ...base, halfLifeDays: cfg.shortHalfLifeDays })!;
  return { model: new BasketballModel(bundle, matches, games, cutoff, cfg, main, long, short), counts, reason: undefined };
}
