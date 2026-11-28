import type {
  EventDataBundle,
  ModelSummary,
  PlayerProfile,
  RiskFactor,
  ScenarioSpec,
  Surface,
  TeamFormWindow,
  TeamProfile,
  TennisMatchRecord,
  TieBreakRule,
} from '../../core/types.ts';
import { probAtLeast, probOver, probUnder } from '../../math/distributions.ts';
import type { Rng } from '../../math/rng.ts';
import { DAY_MS } from '../../math/stats.ts';
import { expit, normalCdf } from '../../math/special.ts';
import { fr, lineLabel, memo, pct, percentileRank, risk, signed, type FactorComponent, type ProbabilityModel, type ScenarioCheck, type ScenarioDescriptor } from '../common.ts';
import { holdProbability, matchDistributions, matchWinProbability, type MatchDistributions } from './markov.ts';
import { fitServeReturn, glickoExpected, ratingAt, runGlicko, type GlickoRating, type GlickoState, type ServeReturnFit } from './ratings.ts';

export const TENNIS_MODEL_ID = 'tennis-markov-serve-return-glicko';
export const TENNIS_MODEL_VERSION = '1.0.0';

export const TENNIS_DEFAULTS = {
  halfLifeDays: 365,
  windowDays: 3 * 365,
  priorSd: 0.25,
  minMatches: 8,
  minServePoints: 500,
  glickoWeight: 0.5,
  intervalSamples: 120,
};
export type TennisConfig = typeof TENNIS_DEFAULTS;

export interface TennisLatent {
  pA: number;
  pB: number;
  pElo: number;
  mode: 'markov' | 'glicko';
}

const SURFACE_FR: Record<Surface, string> = { hard: 'dur', clay: 'terre battue', grass: 'gazon', carpet: 'moquette' };

export class TennisModel implements ProbabilityModel<TennisLatent> {
  readonly id = TENNIS_MODEL_ID;
  readonly version = TENNIS_MODEL_VERSION;
  readonly name: string;
  readonly components: FactorComponent[] = [];
  readonly intervalSamples: number;
  private readonly A: string;
  private readonly B: string;
  private readonly nameA: string;
  private readonly nameB: string;
  private readonly surface: Surface;
  private readonly bestOf: 3 | 5;
  private readonly setRule: TieBreakRule;
  private readonly finalRule: TieBreakRule;
  private readonly mode: 'markov' | 'glicko';
  private readonly comp: Record<string, [number, number]> = {};
  private readonly varEta: [number, number] = [0, 0];
  private readonly delta: number = 0;
  private readonly rA: GlickoRating;
  private readonly rB: GlickoRating;
  private readonly glickoP: number;
  private readonly dist: (l: TennisLatent) => MatchDistributions;
  private quality = 70;

  constructor(
    private readonly bundle: EventDataBundle,
    private readonly matches: TennisMatchRecord[],
    private readonly cutoff: string,
    private readonly cfg: TennisConfig,
    private readonly fit: ServeReturnFit | null,
    private readonly fitAll: ServeReturnFit | null,
    private readonly glicko: GlickoState,
  ) {
    const ev = bundle.event;
    this.A = ev.home.id;
    this.B = ev.away.id;
    this.nameA = ev.home.name;
    this.nameB = ev.away.name;
    this.surface = ev.surface ?? 'hard';
    this.bestOf = ev.bestOf ?? 3;
    this.setRule = ev.setTieBreak ?? 'tb7';
    this.finalRule = ev.finalSetTieBreak ?? 'tb7';
    this.intervalSamples = cfg.intervalSamples;
    const ra = ratingAt(glicko, this.A, this.surface, ev.startTime);
    const rb = ratingAt(glicko, this.B, this.surface, ev.startTime);
    this.rA = ra.blended;
    this.rB = rb.blended;
    this.glickoP = glickoExpected(this.rA, this.rB);
    const ok = (f: ServeReturnFit | null, p: string) => !!f && (f.pointsServed.get(p) ?? 0) >= cfg.minServePoints && f.index.has(p);
    this.mode = ok(fit, this.A) && ok(fit, this.B) ? 'markov' : 'glicko';
    this.name =
      this.mode === 'markov'
        ? 'Tennis — chaîne de Markov point/jeu/set (ratings service-retour GLM binomial, calage Glicko surface)'
        : 'Tennis — Glicko surface (statistiques de service insuffisantes pour le modèle point par point)';
    if (this.mode === 'markov') {
      const g = fit!.glm;
      const n = g.nEntities;
      const ia = fit!.index.get(this.A)!;
      const ib = fit!.index.get(this.B)!;
      const ga = fitAll?.glm;
      const iaAll = fitAll?.index.get(this.A);
      const ibAll = fitAll?.index.get(this.B);
      const baseServeA = ga && iaAll !== undefined ? ga.off[iaAll] : g.off[ia];
      const baseServeB = ga && ibAll !== undefined ? ga.off[ibAll] : g.off[ib];
      const baseRetA = ga && iaAll !== undefined ? ga.def[iaAll] : g.def[ia];
      const baseRetB = ga && ibAll !== undefined ? ga.def[ibAll] : g.def[ib];
      this.comp['intercept'] = [g.intercept, g.intercept];
      this.comp['serve:A'] = [baseServeA, 0];
      this.comp['return:B'] = [baseRetB, 0];
      this.comp['serve:B'] = [0, baseServeB];
      this.comp['return:A'] = [0, baseRetA];
      this.comp['surface'] = [g.off[ia] - baseServeA + (g.def[ib] - baseRetB), g.off[ib] - baseServeB + (g.def[ia] - baseRetA)];
      this.varEta = [
        g.cov.get(0, 0) + g.cov.get(2 + ia, 2 + ia) + g.cov.get(2 + n + ib, 2 + n + ib),
        g.cov.get(0, 0) + g.cov.get(2 + ib, 2 + ib) + g.cov.get(2 + n + ia, 2 + n + ia),
      ];
      // Calage : la probabilité de victoire du modèle point par point est combinée à celle du
      // Glicko surface (plus robuste pour le vainqueur), en conservant la "dominance au service" totale.
      const eA = this.etaSum(0);
      const eB = this.etaSum(1);
      const pMarkov = matchWinProbability(expit(eA), expit(eB), this.bestOf, this.setRule, this.finalRule);
      const target = cfg.glickoWeight * this.glickoP + (1 - cfg.glickoWeight) * pMarkov;
      let lo = -1;
      let hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        const pm = matchWinProbability(expit(eA + mid), expit(eB - mid), this.bestOf, this.setRule, this.finalRule);
        if (pm < target) lo = mid;
        else hi = mid;
      }
      this.delta = (lo + hi) / 2;
      this.comp['glicko'] = [this.delta, -this.delta];
    }
    this.dist = memo((l: TennisLatent) => matchDistributions(l.pA, l.pB, this.bestOf, this.setRule, this.finalRule));
    this.buildComponents();
  }

  private etaSum(k: 0 | 1, exclude?: ReadonlySet<string>): number {
    let s = 0;
    for (const [id, v] of Object.entries(this.comp)) if (!exclude?.has(id)) s += v[k];
    return s;
  }

  setGlobalQuality(q: number): void {
    this.quality = q;
  }

  point(exclude?: ReadonlySet<string>): TennisLatent {
    if (this.mode === 'glicko') return { pA: NaN, pB: NaN, pElo: this.glickoP, mode: 'glicko' };
    return { pA: expit(this.etaSum(0, exclude)), pB: expit(this.etaSum(1, exclude)), pElo: this.glickoP, mode: 'markov' };
  }

  sample(rng: Rng): TennisLatent {
    const ra = rng.normal(this.rA.r, this.rA.rd);
    const rb = rng.normal(this.rB.r, this.rB.rd);
    const pElo = 1 / (1 + Math.pow(10, -(ra - rb) / 400));
    if (this.mode === 'glicko') return { pA: NaN, pB: NaN, pElo, mode: 'glicko' };
    return {
      pA: expit(rng.normal(this.etaSum(0), Math.sqrt(this.varEta[0]))),
      pB: expit(rng.normal(this.etaSum(1), Math.sqrt(this.varEta[1]))),
      pElo,
      mode: 'markov',
    };
  }

  probability(l: TennisLatent, spec: ScenarioSpec): number | null {
    const sideA = spec.side !== 'away';
    if (l.mode === 'glicko') {
      if (spec.market !== 'match_winner') return null;
      return spec.selection === 'home' ? l.pElo : 1 - l.pElo;
    }
    const d = this.dist(l);
    const line = spec.line ?? 0;
    const ou = (pmf: Float64Array) => (spec.selection === 'over' ? probOver(pmf, line) : spec.selection === 'under' ? probUnder(pmf, line) : null);
    switch (spec.market) {
      case 'match_winner':
        return spec.selection === 'home' ? d.pMatchA : 1 - d.pMatchA;
      case 'set_score':
        return d.setScores.get(spec.selection) ?? 0;
      case 'total_sets': {
        let over = 0;
        let exact = 0;
        for (const [k, v] of d.setScores) {
          const [a, b] = k.split('-').map(Number);
          if (a + b > line) over += v;
          if (a + b === line) exact += v;
        }
        if (spec.selection === 'exact') return exact;
        return spec.selection === 'over' ? over : 1 - over - exact;
      }
      case 'set_winner': {
        const k = Number((spec.period ?? 'S1').slice(1)) - 1;
        const s = d.setWin[k];
        if (!s || s.pPlayed <= 0) return null;
        return sideA ? s.pAWins : 1 - s.pAWins;
      }
      case 'first_set_score':
        return d.firstSet.get(spec.selection) ?? 0;
      case 'tiebreak':
        return spec.period === 'S1' ? d.pFirstSetTiebreak : spec.selection === 'no' ? 1 - d.pAnyTiebreak : d.pAnyTiebreak;
      case 'total_games':
        return ou(d.totalGames);
      case 'player_games':
        return ou(sideA ? d.gamesA : d.gamesB);
      case 'games_handicap': {
        let s = 0;
        const sgn = sideA ? 1 : -1;
        for (let i = 0; i < d.gameMargin.length; i++) if (sgn * (i - d.marginOffset) + line > 0) s += d.gameMargin[i];
        return s;
      }
      case 'hold_service':
        return sideA ? d.holdA : d.holdB;
      case 'break_service':
        return sideA ? 1 - d.holdB : 1 - d.holdA;
      case 'total_breaks':
        return ou(d.totalBreaks);
      case 'player_breaks':
        return probAtLeast(sideA ? d.breaksA : d.breaksB, Math.floor(line) + 1);
      case 'comeback':
        return sideA ? d.comebackA : d.comebackB;
      default:
        return null;
    }
  }

  check(spec: ScenarioSpec): ScenarioCheck {
    const nA = this.rA.n;
    const nB = this.rB.n;
    const obs = Math.min(nA, nB);
    const risks: RiskFactor[] = [];
    if (this.describe(spec) === null) return { ok: false, reason: 'Scénario non reconnu.', dataQuality: this.quality, observations: 0, risks };
    if (this.mode === 'glicko' && spec.market !== 'match_winner')
      return {
        ok: false,
        reason: 'Statistiques de service insuffisantes pour modéliser sets, jeux et breaks (seule la victoire est estimée par le rating Glicko).',
        dataQuality: this.quality,
        observations: obs,
        risks,
      };
    if (this.mode === 'markov' && spec.market !== 'match_winner')
      risks.push(risk('iid', 'Hypothèse de points indépendants', 'low', 'Le modèle suppose des points indépendants et une probabilité de gain au service constante pendant le match.'));
    return { ok: true, dataQuality: this.quality, observations: obs, risks };
  }

  describe(spec: ScenarioSpec): ScenarioDescriptor | null {
    const A = this.nameA;
    const B = this.nameB;
    const who = spec.side === 'away' ? B : A;
    const L = spec.line !== undefined ? lineLabel(spec.line) : '';
    const ouw = spec.selection === 'over' ? 'Plus de' : spec.selection === 'under' ? 'Moins de' : '';
    const M = 'Chaîne de Markov point → jeu → set → match (programmation dynamique exacte)';
    switch (spec.market) {
      case 'match_winner':
        return { label: `Victoire ${spec.selection === 'home' ? A : B}`, category: 'result', groups: ['teams'], methodology: this.mode === 'markov' ? `${M}, calée sur le Glicko surface` : 'Rating Glicko (global + surface)' };
      case 'set_score': {
        const [a, b] = spec.selection.split('-');
        if (a === undefined || b === undefined) return null;
        return { label: `Score en sets ${A} ${a}–${b} ${B}`, category: 'sets', groups: ['scenarios'], methodology: M };
      }
      case 'total_sets':
        if (spec.selection === 'exact') return { label: `Match en ${L} sets`, category: 'sets', groups: ['totals', 'scenarios'], methodology: M };
        return ouw ? { label: `${ouw} ${L} sets`, category: 'sets', groups: ['totals'], methodology: M } : null;
      case 'set_winner': {
        const k = Number((spec.period ?? 'S1').slice(1));
        return { label: `${who} gagne le ${k === 1 ? '1er' : `${k}e`} set${k > 2 ? ' (s’il est joué)' : ''}`, category: 'sets', groups: ['teams', 'scenarios'], methodology: M };
      }
      case 'first_set_score': {
        const [a, b] = spec.selection.split('-');
        return { label: `1er set ${A} ${a}–${b} ${B}`, category: 'sets', groups: ['scenarios'], methodology: M };
      }
      case 'tiebreak':
        return {
          label: spec.period === 'S1' ? 'Tie-break dans le 1er set' : spec.selection === 'no' ? 'Aucun tie-break dans le match' : 'Au moins un tie-break dans le match',
          category: 'tiebreak',
          groups: ['scenarios'],
          methodology: M,
        };
      case 'total_games':
        return ouw ? { label: `${ouw} ${L} jeux (total du match)`, category: 'games', groups: ['totals'], methodology: M } : null;
      case 'player_games':
        return ouw ? { label: `${who} : ${ouw.toLowerCase()} ${L} jeux gagnés`, category: 'games', groups: ['totals', 'individual'], methodology: M } : null;
      case 'games_handicap': {
        if (spec.line === undefined) return null;
        const sgn = spec.line > 0 ? '+' : spec.line < 0 ? '−' : '';
        return { label: `Handicap jeux ${who} ${sgn}${lineLabel(Math.abs(spec.line))}`, category: 'handicap', groups: ['handicap'], methodology: M };
      }
      case 'hold_service':
        return { label: `${who} conserve un jeu de service donné`, category: 'serve', groups: ['individual'], methodology: 'Probabilité de gain du jeu de service (formule fermée à partir de la probabilité de point)' };
      case 'break_service':
        return { label: `${who} réussit le break sur un jeu de retour donné`, category: 'serve', groups: ['individual'], methodology: 'Complément de la probabilité de conserver le service adverse' };
      case 'total_breaks':
        return ouw ? { label: `${ouw} ${L} breaks dans le match`, category: 'serve', groups: ['totals'], methodology: M } : null;
      case 'player_breaks': {
        const k = Math.floor(spec.line ?? 0) + 1;
        return { label: `${who} réussit au moins ${k} break${k > 1 ? 's' : ''}`, category: 'serve', groups: ['individual', 'scenarios'], methodology: M };
      }
      case 'comeback':
        return { label: `${who} gagne après avoir perdu le 1er set`, category: 'sets', groups: ['scenarios'], methodology: M };
      default:
        return null;
    }
  }

  defaultScenarios(): ScenarioSpec[] {
    const s: ScenarioSpec[] = [{ market: 'match_winner', selection: 'home' }, { market: 'match_winner', selection: 'away' }];
    if (this.mode !== 'markov') return s;
    const need = (this.bestOf + 1) / 2;
    for (let a = 0; a <= need; a++)
      for (let b = 0; b <= need; b++) if ((a === need) !== (b === need) && (a === need || b === need)) s.push({ market: 'set_score', selection: `${a}-${b}` });
    const lines = this.bestOf === 3 ? [2.5] : [3.5, 4.5];
    for (const line of lines) for (const sel of ['over', 'under']) s.push({ market: 'total_sets', selection: sel, line });
    for (let k = need; k <= this.bestOf; k++) s.push({ market: 'total_sets', selection: 'exact', line: k });
    for (let k = 1; k <= this.bestOf; k++) for (const side of ['home', 'away'] as const) s.push({ market: 'set_winner', selection: 'yes', side, period: `S${k}` });
    s.push({ market: 'tiebreak', selection: 'yes' }, { market: 'tiebreak', selection: 'no' }, { market: 'tiebreak', selection: 'yes', period: 'S1' });
    const pt = this.point();
    const d = this.dist(pt);
    let mean = 0;
    for (let i = 0; i < d.totalGames.length; i++) mean += i * d.totalGames[i];
    const c = Math.floor(mean) + 0.5;
    for (const line of [c - 3, c - 1, c, c + 1, c + 3]) for (const sel of ['over', 'under']) s.push({ market: 'total_games', selection: sel, line });
    let mg = 0;
    for (let i = 0; i < d.gameMargin.length; i++) mg += (i - d.marginOffset) * d.gameMargin[i];
    const hc = Math.round(-mg) + 0.5;
    for (const line of [hc - 2, hc, hc + 2]) s.push({ market: 'games_handicap', selection: 'yes', side: 'home', line });
    for (const side of ['home', 'away'] as const) {
      s.push({ market: 'hold_service', selection: 'yes', side }, { market: 'break_service', selection: 'yes', side });
      for (const line of [0.5, 1.5, 2.5]) s.push({ market: 'player_breaks', selection: 'yes', side, line });
      s.push({ market: 'comeback', selection: 'yes', side });
      let gm = 0;
      const pmf = side === 'home' ? d.gamesA : d.gamesB;
      for (let i = 0; i < pmf.length; i++) gm += i * pmf[i];
      s.push({ market: 'player_games', selection: 'over', side, line: Math.floor(gm) + 0.5 });
    }
    let tb = 0;
    for (let i = 0; i < d.totalBreaks.length; i++) tb += i * d.totalBreaks[i];
    for (const line of [Math.floor(tb) - 0.5, Math.floor(tb) + 0.5, Math.floor(tb) + 1.5]) if (line > 0) for (const sel of ['over', 'under']) s.push({ market: 'total_breaks', selection: sel, line });
    const fs = [...d.firstSet.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8);
    for (const [k] of fs) s.push({ market: 'first_set_score', selection: k });
    return s;
  }

  private buildComponents(): void {
    const glickoTxt = `Glicko ${this.nameA} ${fr(this.rA.r, 0)} (±${fr(this.rA.rd, 0)}) vs ${this.nameB} ${fr(this.rB.r, 0)} (±${fr(this.rB.rd, 0)}) — victoire ${this.nameA} ${pct(this.glickoP)} selon le Glicko.`;
    if (this.mode === 'glicko') {
      this.components.push({ id: 'none', label: 'Rating Glicko', detail: glickoTxt, appliesTo: () => false });
      return;
    }
    const ptsPct = (x: number) => `${x >= 0 ? '+' : '−'}${fr(Math.abs(x) * 25, 1)} pt(s) de % au service (approx.)`;
    const add = (id: string, label: string, detail: string) => this.components.push({ id, label, detail });
    add('serve:A', `Qualité de service de ${this.nameA}`, `Rating service (toutes surfaces) ${signed(this.comp['serve:A'][0])} en logit (${ptsPct(this.comp['serve:A'][0])}).`);
    add('return:B', `Qualité de retour de ${this.nameB}`, `Faiblesse au retour ${signed(this.comp['return:B'][0])} en logit (positif = relance faible).`);
    add('serve:B', `Qualité de service de ${this.nameB}`, `Rating service (toutes surfaces) ${signed(this.comp['serve:B'][1])} en logit (${ptsPct(this.comp['serve:B'][1])}).`);
    add('return:A', `Qualité de retour de ${this.nameA}`, `Faiblesse au retour ${signed(this.comp['return:A'][1])} en logit (positif = relance faible).`);
    add('surface', `Spécificité de la surface (${SURFACE_FR[this.surface]})`, `Écart entre les ratings pondérés par la surface et les ratings toutes surfaces : ${this.nameA} ${signed(this.comp['surface'][0])}, ${this.nameB} ${signed(this.comp['surface'][1])} (logit).`);
    add('glicko', 'Calage sur le rating Glicko (résultats)', `${glickoTxt} Décalage appliqué : ${signed(this.delta, 3)} en logit.`);
  }

  summary(): ModelSummary {
    const pt = this.point();
    const base: ModelSummary = {
      id: this.id,
      version: this.version,
      name: this.name,
      description:
        this.mode === 'markov'
          ? 'Probabilité de gagner un point au service de chaque joueur estimée par un GLM binomial (service du serveur × retour du relanceur), pondéré par ancienneté et similarité de surface ; calage sur un rating Glicko surface ; propagation exacte point → jeu → tie-break → set → match.'
          : 'Rating Glicko (global et par surface) : seule la probabilité de victoire est disponible faute de statistiques de service suffisantes.',
      methodology: [
        `Demi-vie ${this.cfg.halfLifeDays} jours ; similarité de surface (ex. dur↔terre 0,35).`,
        `Combinaison ${fr(100 * this.cfg.glickoWeight, 0)} % Glicko / ${fr(100 * (1 - this.cfg.glickoWeight), 0)} % Markov pour la victoire, en conservant la dominance au service totale.`,
        'Premier serveur inconnu : moyenne des deux possibilités.',
        `Règles : ${this.bestOf} sets gagnants max, tie-break ${this.setRule}, dernier set ${this.finalRule}.`,
        `Intervalles : ${this.cfg.intervalSamples} tirages (ratings service/retour et Glicko).`,
      ],
      expected:
        this.mode === 'markov'
          ? [
              { label: `Points gagnés au service ${this.nameA}`, value: pt.pA },
              { label: `Points gagnés au service ${this.nameB}`, value: pt.pB },
              { label: `Jeux de service conservés ${this.nameA}`, value: holdProbability(pt.pA) },
              { label: `Jeux de service conservés ${this.nameB}`, value: holdProbability(pt.pB) },
            ]
          : [{ label: `Victoire ${this.nameA} (Glicko)`, value: this.glickoP }],
      diagnostics: {
        mode: this.mode,
        glicko_A: Math.round(this.rA.r),
        glicko_B: Math.round(this.rB.r),
        rd_A: Math.round(this.rA.rd),
        rd_B: Math.round(this.rB.rd),
        ...(this.fit ? { joueurs_modele: this.fit.players.length, convergence: this.fit.glm.converged ? 'oui' : 'non', sd_apriori: Number(this.fit.glm.priorSdOff.toFixed(3)) } : {}),
      },
      assumptions: [
        'Points indépendants et identiquement distribués au sein du match (hypothèse classique, approximative en fin de set).',
        'Pas de prise en compte de la fatigue intra-match ni des abandons.',
        'Les blessures ne sont intégrées que si une source les signale.',
      ],
    };
    return base;
  }

  teamProfiles(): TeamProfile[] {
    const out: TeamProfile[] = [];
    for (const side of ['home', 'away'] as const) {
      const pid = side === 'home' ? this.A : this.B;
      const part = side === 'home' ? this.bundle.event.home : this.bundle.event.away;
      const hist = this.matches.filter((m) => (m.winnerId === pid || m.loserId === pid) && Date.parse(m.date) < Date.parse(this.cutoff)).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      const r = side === 'home' ? this.rA : this.rB;
      const ratings: TeamProfile['ratings'] = [{ label: 'Glicko (global + surface)', value: r.r, se: r.rd, unit: 'pts' }];
      if (this.fit && this.fit.index.has(pid)) {
        const i = this.fit.index.get(pid)!;
        const g = this.fit.glm;
        ratings.push({ label: 'Service (logit vs moyenne)', value: g.off[i], se: Math.sqrt(g.cov.get(2 + i, 2 + i)), unit: 'logit', percentile: percentileRank(g.off[i], Array.from(g.off)) });
        ratings.push({ label: 'Retour (logit, + = meilleur)', value: -g.def[i], se: Math.sqrt(g.cov.get(2 + g.nEntities + i, 2 + g.nEntities + i)), unit: 'logit', percentile: 100 - percentileRank(g.def[i], Array.from(g.def)) });
      }
      const recent = this.glicko.recent.get(pid)?.slice(-10) ?? [];
      let form: number | null = null;
      if (recent.length >= 5) {
        const e = recent.reduce((s, x) => s + x.expected, 0);
        const w = recent.reduce((s, x) => s + x.won, 0);
        const v = recent.reduce((s, x) => s + x.expected * (1 - x.expected), 0);
        form = Math.round(100 * normalCdf((w - e) / Math.sqrt(Math.max(v, 0.25))));
      }
      const surfHist = hist.filter((m) => m.surface === this.surface).slice(0, 20);
      out.push({
        side,
        participant: part,
        formIndex: form,
        windows: tennisWindows(pid, hist),
        homeAwaySplit: surfHist.length
          ? { context: side, played: surfHist.length, scoredPerGame: surfHist.filter((m) => m.winnerId === pid).length / surfHist.length, concededPerGame: surfHist.filter((m) => m.loserId === pid).length / surfHist.length }
          : null,
        ratings,
        restDays: hist[0] ? (Date.parse(this.bundle.event.startTime) - Date.parse(hist[0].date)) / DAY_MS : null,
        absences: this.bundle.availability.filter((a) => a.playerId === pid && a.status !== 'available').map((a) => ({ playerId: pid, name: part.name, status: a.status, reason: a.reason })),
      });
    }
    return out;
  }

  playerProfiles(): PlayerProfile[] {
    return [];
  }

  globalRisks(): RiskFactor[] {
    const r: RiskFactor[] = [];
    for (const [pid, name] of [
      [this.A, this.nameA],
      [this.B, this.nameB],
    ] as const) {
      const recent = this.matches.filter((m) => (m.winnerId === pid || m.loserId === pid) && Date.parse(this.bundle.event.startTime) - Date.parse(m.date) <= 7 * DAY_MS && Date.parse(m.date) < Date.parse(this.cutoff));
      const sets = recent.reduce((s, m) => s + (m.score ? m.score.trim().split(/\s+/).length : 0), 0);
      if (recent.length >= 4 || sets >= 12)
        r.push(risk(`fatigue:${pid}`, `Charge récente de ${name}`, 'medium', `${recent.length} match(s) et ${sets} set(s) sur les 7 derniers jours — la fatigue n’est pas modélisée explicitement.`));
      const rr = pid === this.A ? this.rA : this.rB;
      if (rr.rd > 120) r.push(risk(`rd:${pid}`, `Rating incertain pour ${name}`, 'medium', `Écart-type Glicko de ${fr(rr.rd, 0)} points (peu de matchs récents).`));
      const inj = this.bundle.availability.find((a) => a.playerId === pid && a.status === 'doubtful');
      if (inj) r.push(risk(`doubt:${pid}`, `${name} incertain`, 'high', inj.reason ?? 'Statut physique incertain signalé.'));
    }
    if (this.mode === 'glicko')
      r.push(risk('no_serve_stats', 'Statistiques de service indisponibles', 'medium', 'Seule la probabilité de victoire est estimée.'));
    r.push(risk('variance', 'Variabilité statistique', 'low', 'Quelques points clés (balles de break, tie-breaks) peuvent faire basculer un match.'));
    return r;
  }

  inputsFor(spec: ScenarioSpec): Array<{ label: string; value: string }> {
    const pt = this.point();
    const out = [
      { label: `Glicko ${this.nameA}`, value: `${fr(this.rA.r, 0)} ± ${fr(this.rA.rd, 0)}` },
      { label: `Glicko ${this.nameB}`, value: `${fr(this.rB.r, 0)} ± ${fr(this.rB.rd, 0)}` },
      { label: 'Surface', value: SURFACE_FR[this.surface] },
    ];
    if (this.mode === 'markov') {
      out.push({ label: `P(point gagné au service) ${this.nameA}`, value: pct(pt.pA) });
      out.push({ label: `P(point gagné au service) ${this.nameB}`, value: pct(pt.pB) });
      out.push({ label: `P(jeu de service conservé) ${this.nameA}`, value: pct(holdProbability(pt.pA)) });
      out.push({ label: `P(jeu de service conservé) ${this.nameB}`, value: pct(holdProbability(pt.pB)) });
    }
    void spec;
    return out;
  }
}

function tennisWindows(pid: string, hist: TennisMatchRecord[]): TeamFormWindow[] {
  const out: TeamFormWindow[] = [];
  for (const w of [5, 10, 20]) {
    const slice = hist.slice(0, w);
    if (!slice.length) break;
    let wins = 0;
    let setsW = 0;
    let setsL = 0;
    let spw = 0;
    let sp = 0;
    let rpw = 0;
    let rp = 0;
    let nStats = 0;
    for (const m of slice) {
      const won = m.winnerId === pid;
      if (won) wins++;
      const sets = parseSets(m.score);
      for (const s of sets) {
        const mine = won ? s[0] : s[1];
        const theirs = won ? s[1] : s[0];
        if (mine > theirs) setsW++;
        else setsL++;
      }
      const my = won ? m.winnerStats : m.loserStats;
      const op = won ? m.loserStats : m.winnerStats;
      if (my && op) {
        nStats++;
        spw += my.firstWon + my.secondWon;
        sp += my.servePoints;
        rpw += op.servePoints - op.firstWon - op.secondWon;
        rp += op.servePoints;
      }
    }
    out.push({
      window: w,
      played: slice.length,
      wins,
      draws: 0,
      losses: slice.length - wins,
      scoredPerGame: setsW / slice.length,
      concededPerGame: setsL / slice.length,
      stats: nStats
        ? {
            points_service_gagnes_pct: { for: (100 * spw) / sp, against: 100 - (100 * rpw) / rp, n: nStats },
            points_retour_gagnes_pct: { for: (100 * rpw) / rp, against: 100 - (100 * spw) / sp, n: nStats },
          }
        : {},
    });
    if (slice.length < w) break;
  }
  return out;
}

export function parseSets(score?: string): Array<[number, number]> {
  if (!score) return [];
  const out: Array<[number, number]> = [];
  for (const tok of score.trim().split(/\s+/)) {
    const m = /^(\d+)-(\d+)/.exec(tok);
    if (m) out.push([Number(m[1]), Number(m[2])]);
  }
  return out;
}

export function prepareTennisModel(bundle: EventDataBundle, matches: TennisMatchRecord[], cfg: TennisConfig = TENNIS_DEFAULTS) {
  const ev = bundle.event;
  const cutoff = new Date(Math.min(Date.parse(bundle.asOf), Date.parse(ev.startTime))).toISOString();
  const surface = ev.surface ?? 'hard';
  const tour = ev.tour;
  const pool = tour ? matches.filter((m) => m.tour === tour) : matches;
  const glicko = runGlicko(pool, cutoff);
  const nA = glicko.overall.get(ev.home.id)?.n ?? 0;
  const nB = glicko.overall.get(ev.away.id)?.n ?? 0;
  if (nA < cfg.minMatches || nB < cfg.minMatches)
    return {
      model: null,
      counts: { A: nA, B: nB },
      reason: `Historique insuffisant : ${nA} match(s) pour ${ev.home.name}, ${nB} pour ${ev.away.name} (minimum ${cfg.minMatches}).`,
    };
  const fit = fitServeReturn(pool, cutoff, surface, cfg.halfLifeDays, cfg.windowDays, cfg.priorSd);
  const fitAll = fit ? fitServeReturn(pool, cutoff, null, cfg.halfLifeDays, cfg.windowDays, cfg.priorSd) : null;
  return { model: new TennisModel(bundle, pool, cutoff, cfg, fit, fitAll, glicko), counts: { A: nA, B: nB }, reason: undefined, fit };
}
