import type { FilterGroup, MarketCategory, ScenarioSpec } from '../../core/types.ts';
import { lineLabel, type ScenarioDescriptor } from '../common.ts';

const M_SCORE = 'Matrice des scores Dixon-Coles (Poisson bivarié corrigé)';

function d(label: string, category: MarketCategory, groups: FilterGroup[], methodology = M_SCORE): ScenarioDescriptor {
  return { label, category, groups, methodology };
}

const STAT_LABELS: Record<string, string> = {
  corners: 'corners',
  yellow_cards: 'cartons jaunes',
  red_cards: 'cartons rouges',
  shots: 'tirs',
  shots_on_target: 'tirs cadrés',
  fouls: 'fautes',
};

export function describeFootball(spec: ScenarioSpec, home: string, away: string, player?: string): ScenarioDescriptor | null {
  const sel = spec.selection;
  const L = spec.line !== undefined ? lineLabel(spec.line) : '';
  const teamName = spec.side === 'home' ? home : spec.side === 'away' ? away : '';
  const ou = sel === 'over' ? 'Plus de' : sel === 'under' ? 'Moins de' : '';
  const periodLabel = spec.period === '1H' ? ' (1re mi-temps)' : spec.period === '2H' ? ' (2e mi-temps)' : '';
  const halfM = 'Processus de Poisson par mi-temps (part de buts en 1re période estimée)';
  switch (spec.market) {
    case 'match_result': {
      const lbl = sel === 'home' ? `Victoire ${home}` : sel === 'away' ? `Victoire ${away}` : sel === 'draw' ? 'Match nul' : null;
      if (!lbl) return null;
      return spec.period === '1H' || spec.period === '2H'
        ? d(`${lbl}${periodLabel}`, 'half_time', ['teams', 'scenarios'], halfM)
        : d(lbl, 'result', ['teams']);
    }
    case 'double_chance': {
      const m: Record<string, string> = { '1X': `${home} ou nul`, X2: `Nul ou ${away}`, '12': `${home} ou ${away} (pas de nul)` };
      return m[sel] ? d(`Double chance : ${m[sel]}`, 'double_chance', ['teams']) : null;
    }
    case 'draw_no_bet':
      return d(`Victoire ${sel === 'home' ? home : away} (sachant qu’il n’y a pas de nul)`, 'result', ['teams']);
    case 'total_goals':
      if (!ou || spec.line === undefined) return null;
      return spec.period === '1H' || spec.period === '2H'
        ? d(`${ou} ${L} but${spec.line >= 2 ? 's' : ''}${periodLabel}`, 'half_time', ['totals', 'scenarios'], halfM)
        : d(`${ou} ${L} but${spec.line >= 2 ? 's' : ''}`, 'totals', ['totals']);
    case 'team_total':
      if (!ou || spec.line === undefined || !teamName) return null;
      return d(`${teamName} : ${ou.toLowerCase()} ${L} but${spec.line >= 2 ? 's' : ''}`, 'team_totals', ['totals', 'teams']);
    case 'btts':
      return d(
        sel === 'yes' ? `Les deux équipes marquent${periodLabel}` : `Au moins une équipe ne marque pas${periodLabel}`,
        spec.period ? 'half_time' : 'btts',
        ['scenarios', 'totals'],
        spec.period ? halfM : M_SCORE,
      );
    case 'clean_sheet':
      return teamName ? d(`${teamName} ne concède aucun but`, 'team_totals', ['teams', 'scenarios']) : null;
    case 'win_to_nil':
      return teamName ? d(`${teamName} gagne sans encaisser de but`, 'result', ['teams', 'scenarios']) : null;
    case 'exact_score': {
      const [a, b] = sel.split('-');
      return d(`Score exact ${home} ${a}–${b} ${away}`, 'exact_score', ['scenarios']);
    }
    case 'handicap': {
      if (spec.line === undefined || !teamName) return null;
      const sign = spec.line > 0 ? '+' : spec.line < 0 ? '−' : '';
      return d(`Handicap ${teamName} ${sign}${lineLabel(Math.abs(spec.line))}`, 'handicap', ['handicap', 'teams']);
    }
    case 'first_to_score': {
      const lbl = sel === 'home' ? `${home} marque en premier` : sel === 'away' ? `${away} marque en premier` : 'Aucun but';
      return d(lbl, 'first_to_score', ['scenarios', 'teams'], 'Processus de Poisson concurrents (ratio des taux de buts)');
    }
    case 'ht_ft': {
      const [h, f] = sel.split('/');
      const name = (x: string) => (x === 'home' ? home : x === 'away' ? away : 'Nul');
      return d(`Mi-temps ${name(h)} / Fin de match ${name(f)}`, 'half_time', ['scenarios'], halfM);
    }
    case 'win_either_half':
      return teamName ? d(`${teamName} gagne au moins une mi-temps`, 'half_time', ['teams', 'scenarios'], halfM) : null;
    case 'win_both_halves':
      return teamName ? d(`${teamName} gagne les deux mi-temps`, 'half_time', ['teams', 'scenarios'], halfM) : null;
    case 'highest_scoring_half': {
      const m: Record<string, string> = { '1H': '1re mi-temps la plus prolifique', '2H': '2e mi-temps la plus prolifique', equal: 'Autant de buts dans chaque mi-temps' };
      return m[sel] ? d(m[sel], 'half_time', ['scenarios', 'totals'], halfM) : null;
    }
    case 'player_goal':
      if (!player) return null;
      return d(
        (spec.line ?? 0.5) <= 0.5 ? `${player} marque au moins un but` : `${player} marque au moins ${Math.floor(spec.line ?? 1) + 1} buts`,
        'player',
        ['players', 'individual'],
        'Poisson : λ = buts attendus de l’équipe × part du joueur × minutes/90',
      );
    case 'player_assist':
      return player ? d(`${player} réalise au moins une passe décisive`, 'player', ['players', 'individual'], 'Poisson : part des passes décisives de l’équipe × minutes') : null;
    case 'player_goal_or_assist':
      return player ? d(`${player} marque ou fait une passe décisive`, 'player', ['players', 'individual'], 'Poisson : implication (buts + passes) × minutes') : null;
    case 'player_shots':
    case 'player_shots_on_target': {
      if (!player || spec.line === undefined) return null;
      const what = spec.market === 'player_shots' ? 'tirs' : 'tirs cadrés';
      return d(`${player} : ${sel === 'under' ? 'moins' : 'plus'} de ${L} ${what}`, 'player', ['players', 'individual'], 'Binomiale négative : tirs/90 a posteriori (Gamma) × minutes × volume offensif attendu');
    }
  }
  // Statistiques d'équipe
  const teamStat = spec.market.startsWith('team_') ? spec.market.slice(5) : null;
  const statKey = teamStat ?? spec.market;
  const statLabel = STAT_LABELS[statKey];
  if (!statLabel) return null;
  const category: MarketCategory = statKey === 'corners' ? 'corners' : statKey.includes('card') ? 'cards' : 'shots';
  const m = 'GLM de Poisson / binomiale négative par équipe (volume obtenu × volume concédé)';
  if (sel === 'yes' || sel === 'no') return d(sel === 'yes' ? `Au moins un ${statLabel.replace(/s$/, '').replace('cartons', 'carton')}` : `Aucun ${statLabel.replace(/s$/, '').replace('cartons', 'carton')}`, category, ['scenarios', 'totals'], m);
  if (!ou || spec.line === undefined) return null;
  if (teamStat) return teamName ? d(`${teamName} : ${ou.toLowerCase()} ${L} ${statLabel}`, category, ['teams', 'totals'], m) : null;
  return d(`${ou} ${L} ${statLabel} (total du match)`, category, ['totals'], m);
}

export interface FootballDefaultsInput {
  statMeans: Record<string, number>;
  teamStatMeans: Record<string, [number, number]>;
  players: Array<{ id: string; position: string }>;
  matrix: Float64Array;
  maxGoals: number;
  live: boolean;
  hasHalfTime: boolean;
}

/** Lignes demi-entières centrées autour de la moyenne attendue. */
function linesAround(mean: number, count: number, step = 1): number[] {
  const centre = Math.floor(mean) + 0.5;
  const out: number[] = [];
  for (let k = -Math.floor(count / 2); k <= Math.floor(count / 2); k++) {
    const l = centre + k * step;
    if (l > 0) out.push(l);
  }
  return out;
}

export function footballDefaultScenarios(inp: FootballDefaultsInput): ScenarioSpec[] {
  const s: ScenarioSpec[] = [];
  for (const sel of ['home', 'draw', 'away']) s.push({ market: 'match_result', selection: sel });
  for (const sel of ['1X', 'X2', '12']) s.push({ market: 'double_chance', selection: sel });
  for (const sel of ['home', 'away']) s.push({ market: 'draw_no_bet', selection: sel });
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]) for (const sel of ['over', 'under']) s.push({ market: 'total_goals', selection: sel, line });
  s.push({ market: 'btts', selection: 'yes' }, { market: 'btts', selection: 'no' });
  for (const side of ['home', 'away'] as const) {
    for (const line of [0.5, 1.5, 2.5]) for (const sel of ['over', 'under']) s.push({ market: 'team_total', selection: sel, line, side });
    s.push({ market: 'clean_sheet', selection: 'yes', side }, { market: 'win_to_nil', selection: 'yes', side });
  }
  for (const line of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) s.push({ market: 'handicap', selection: 'yes', side: 'home', line });
  for (const line of [-1.5, -0.5, 0.5, 1.5]) s.push({ market: 'handicap', selection: 'yes', side: 'away', line });
  // Scores exacts : tous les scores ≥ 1 % plus les principaux
  const n = inp.maxGoals + 1;
  const scores: Array<[number, number, number]> = [];
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) scores.push([i, j, inp.matrix[i * n + j]]);
  scores.sort((a, b) => b[2] - a[2]);
  for (const [i, j, p] of scores.slice(0, 16)) if (p >= 0.005) s.push({ market: 'exact_score', selection: `${i}-${j}` });
  if (!inp.live) {
    for (const sel of ['home', 'away', 'none']) s.push({ market: 'first_to_score', selection: sel });
    if (inp.hasHalfTime) {
      for (const period of ['1H', '2H']) {
        for (const sel of ['home', 'draw', 'away']) s.push({ market: 'match_result', selection: sel, period });
        for (const line of [0.5, 1.5]) for (const sel of ['over', 'under']) s.push({ market: 'total_goals', selection: sel, line, period });
      }
      s.push({ market: 'btts', selection: 'yes', period: '1H' });
      for (const h of ['home', 'draw', 'away']) for (const f of ['home', 'draw', 'away']) s.push({ market: 'ht_ft', selection: `${h}/${f}` });
      for (const side of ['home', 'away'] as const)
        s.push({ market: 'win_either_half', selection: 'yes', side }, { market: 'win_both_halves', selection: 'yes', side });
      for (const sel of ['1H', '2H', 'equal']) s.push({ market: 'highest_scoring_half', selection: sel });
    }
    for (const [key, mean] of Object.entries(inp.statMeans)) {
      if (key === 'red_cards') {
        s.push({ market: 'red_cards', selection: 'yes' });
        continue;
      }
      for (const line of linesAround(mean, key === 'yellow_cards' ? 3 : 5)) for (const sel of ['over', 'under']) s.push({ market: key, selection: sel, line });
      const tm = inp.teamStatMeans[key];
      if (tm && (key === 'corners' || key === 'shots_on_target' || key === 'yellow_cards'))
        for (const side of ['home', 'away'] as const)
          for (const line of linesAround(side === 'home' ? tm[0] : tm[1], 1)) s.push({ market: `team_${key}`, selection: 'over', line, side });
    }
    for (const p of inp.players.slice(0, 30)) {
      if (p.position === 'GK') continue;
      s.push({ market: 'player_goal', selection: 'yes', line: 0.5, playerId: p.id });
      s.push({ market: 'player_goal', selection: 'yes', line: 1.5, playerId: p.id });
      s.push({ market: 'player_assist', selection: 'yes', line: 0.5, playerId: p.id });
      s.push({ market: 'player_goal_or_assist', selection: 'yes', line: 0.5, playerId: p.id });
      s.push({ market: 'player_shots', selection: 'over', line: 1.5, playerId: p.id });
      s.push({ market: 'player_shots_on_target', selection: 'over', line: 0.5, playerId: p.id });
    }
  }
  return s;
}
