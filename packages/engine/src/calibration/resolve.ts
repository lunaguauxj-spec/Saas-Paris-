import type { EventResult, ScenarioSpec, Sport } from '../core/types.ts';

/**
 * Résolution d'un scénario après l'événement : 1 (réalisé), 0 (non réalisé),
 * null (annulé / égalité "push" / information de résultat insuffisante).
 * Utilisé pour la calibration : la prévision pré-match n'est jamais modifiée.
 */
export function resolveScenario(sport: Sport, spec: ScenarioSpec, r: EventResult): 0 | 1 | null {
  const b = (x: boolean | null): 0 | 1 | null => (x === null ? null : x ? 1 : 0);
  const ou = (value: number | undefined, line: number | undefined): 0 | 1 | null => {
    if (value === undefined || line === undefined) return null;
    if (value === line) return null;
    if (spec.selection === 'over') return value > line ? 1 : 0;
    if (spec.selection === 'under') return value < line ? 1 : 0;
    return null;
  };
  const ps = spec.playerId ? r.playerStats?.[spec.playerId] : undefined;
  const playerPlayed = ps !== undefined && (ps.minutes === undefined || ps.minutes > 0);
  const line = spec.line;
  const sideVal = (h: number, a: number) => (spec.side === 'away' ? a : h);
  const margin = (h: number, a: number) => (spec.side === 'away' ? a - h : h - a);
  const handicap = (h: number, a: number): 0 | 1 | null => {
    if (line === undefined) return null;
    const v = margin(h, a) + line;
    return v === 0 ? null : v > 0 ? 1 : 0;
  };

  if (sport === 'football') {
    let h = r.homeScore;
    let a = r.awayScore;
    if (spec.period === '1H' || spec.period === '2H') {
      if (r.homeScoreHT === undefined || r.awayScoreHT === undefined) return null;
      h = spec.period === '1H' ? r.homeScoreHT : r.homeScore - r.homeScoreHT;
      a = spec.period === '1H' ? r.awayScoreHT : r.awayScore - r.awayScoreHT;
    }
    const res = (x: number, y: number) => (x > y ? 'home' : x < y ? 'away' : 'draw');
    switch (spec.market) {
      case 'match_result':
        return b(res(h, a) === spec.selection);
      case 'double_chance':
        return b(spec.selection === '1X' ? h >= a : spec.selection === 'X2' ? h <= a : h !== a);
      case 'draw_no_bet':
        return h === a ? null : b(res(h, a) === spec.selection);
      case 'total_goals':
        return ou(h + a, line);
      case 'team_total':
        return ou(sideVal(h, a), line);
      case 'btts':
        return b(spec.selection === 'yes' ? h > 0 && a > 0 : h === 0 || a === 0);
      case 'clean_sheet':
        return b(spec.side === 'home' ? a === 0 : h === 0);
      case 'win_to_nil':
        return b(spec.side === 'home' ? h > a && a === 0 : a > h && h === 0);
      case 'exact_score': {
        const [x, y] = spec.selection.split('-').map(Number);
        return b(h === x && a === y);
      }
      case 'handicap':
        return handicap(h, a);
      case 'first_to_score':
        return r.firstScorer === undefined ? null : b(r.firstScorer === spec.selection);
      case 'ht_ft':
      case 'win_either_half':
      case 'win_both_halves':
      case 'highest_scoring_half': {
        if (r.homeScoreHT === undefined || r.awayScoreHT === undefined) return null;
        const h1 = r.homeScoreHT;
        const a1 = r.awayScoreHT;
        const h2 = r.homeScore - h1;
        const a2 = r.awayScore - a1;
        if (spec.market === 'ht_ft') return b(`${res(h1, a1)}/${res(r.homeScore, r.awayScore)}` === spec.selection);
        const win1 = spec.side === 'home' ? h1 > a1 : a1 > h1;
        const win2 = spec.side === 'home' ? h2 > a2 : a2 > h2;
        if (spec.market === 'win_either_half') return b(win1 || win2);
        if (spec.market === 'win_both_halves') return b(win1 && win2);
        const g1 = h1 + a1;
        const g2 = h2 + a2;
        return b(spec.selection === '1H' ? g1 > g2 : spec.selection === '2H' ? g2 > g1 : g1 === g2);
      }
      case 'player_goal':
        return playerPlayed ? ou(ps!.goals, line ?? 0.5) ?? null : null;
      case 'player_assist':
        return playerPlayed ? ou(ps!.assists, line ?? 0.5) : null;
      case 'player_goal_or_assist':
        return playerPlayed && ps!.goals !== undefined && ps!.assists !== undefined ? b(ps!.goals + ps!.assists > (line ?? 0.5)) : null;
      case 'player_shots':
        return playerPlayed ? ou(ps!.shots, line) : null;
      case 'player_shots_on_target':
        return playerPlayed ? ou(ps!.shots_on_target, line) : null;
      default: {
        const teamStat = spec.market.startsWith('team_') ? spec.market.slice(5) : null;
        const key = (teamStat ?? spec.market) as keyof NonNullable<EventResult['stats']>['home'];
        const sh = r.stats?.home?.[key];
        const sa = r.stats?.away?.[key];
        if (sh === undefined || sa === undefined) return null;
        const v = teamStat ? sideVal(sh, sa) : sh + sa;
        if (spec.selection === 'yes') return b(v > 0);
        if (spec.selection === 'no') return b(v === 0);
        return ou(v, line);
      }
    }
  }

  if (sport === 'tennis') {
    const sets = r.sets;
    const winnerA = r.tennisWinner ?? (r.homeScore > r.awayScore ? 'home' : 'away');
    switch (spec.market) {
      case 'match_winner':
        return b(winnerA === spec.selection);
      case 'comeback': {
        if (!sets?.length) return null;
        const firstA = sets[0].a > sets[0].b;
        return b(spec.side === 'away' ? winnerA === 'away' && firstA : winnerA === 'home' && !firstA);
      }
    }
    if (!sets?.length) return null;
    const sA = sets.filter((s) => s.a > s.b).length;
    const sB = sets.length - sA;
    const gA = sets.reduce((s, x) => s + x.a, 0);
    const gB = sets.reduce((s, x) => s + x.b, 0);
    switch (spec.market) {
      case 'set_score':
        return b(`${sA}-${sB}` === spec.selection);
      case 'total_sets':
        return spec.selection === 'exact' ? b(sets.length === line) : ou(sets.length, line);
      case 'set_winner': {
        const k = Number((spec.period ?? 'S1').slice(1)) - 1;
        const s = sets[k];
        if (!s) return null;
        return b(spec.side === 'away' ? s.b > s.a : s.a > s.b);
      }
      case 'first_set_score':
        return b(`${sets[0].a}-${sets[0].b}` === spec.selection);
      case 'tiebreak': {
        const isTb = (s: { a: number; b: number; tiebreak?: boolean }) => s.tiebreak ?? ((s.a === 7 && s.b === 6) || (s.a === 6 && s.b === 7));
        if (spec.period === 'S1') return b(isTb(sets[0]));
        const any = sets.some(isTb);
        return b(spec.selection === 'no' ? !any : any);
      }
      case 'total_games':
        return ou(gA + gB, line);
      case 'player_games':
        return ou(spec.side === 'away' ? gB : gA, line);
      case 'games_handicap':
        return handicap(gA, gB);
      default:
        return null; // breaks, jeux de service : pas de résolution binaire fiable sans données point par point
    }
  }

  if (sport === 'basketball') {
    const h = r.homeScore;
    const a = r.awayScore;
    switch (spec.market) {
      case 'moneyline':
        return b(spec.selection === 'home' ? h > a : a > h);
      case 'spread':
        return handicap(h, a);
      case 'total_points':
        return ou(h + a, line);
      case 'team_points':
        return ou(sideVal(h, a), line);
      case 'winning_margin': {
        const [who, range] = spec.selection.split(':');
        const [lo, hi] = range.endsWith('+') ? [Number(range.slice(0, -1)), Infinity] : range.split('-').map(Number);
        const m = who === 'away' ? a - h : h - a;
        return b(m >= lo && m <= hi);
      }
    }
    if (!playerPlayed) return null;
    const key = spec.market.replace(/^player_/, '');
    const st = ps as Record<string, number | undefined>;
    if (key === 'double_double' || key === 'triple_double') {
      const vals = ['points', 'rebounds', 'assists', 'steals', 'blocks'].map((k) => st[k]);
      if (vals.slice(0, 3).some((v) => v === undefined)) return null;
      const c = vals.filter((v) => (v ?? 0) >= 10).length;
      return b(c >= (key === 'double_double' ? 2 : 3));
    }
    const combos: Record<string, string[]> = { pra: ['points', 'rebounds', 'assists'], pr: ['points', 'rebounds'], pa: ['points', 'assists'], ra: ['rebounds', 'assists'] };
    if (combos[key]) {
      const vals = combos[key].map((k) => st[k]);
      if (vals.some((v) => v === undefined)) return null;
      return ou(vals.reduce((s: number, v) => s + (v ?? 0), 0), line);
    }
    return ou(st[key], line);
  }

  // hockey
  const h = r.homeScore;
  const a = r.awayScore;
  const decided = r.decidedIn;
  const rh = r.homeScoreRegulation ?? (decided && decided !== 'regulation' ? Math.min(h, a) : decided === 'regulation' ? h : undefined);
  const ra = r.awayScoreRegulation ?? (decided && decided !== 'regulation' ? Math.min(h, a) : decided === 'regulation' ? a : undefined);
  const isReg = spec.period === 'REG';
  switch (spec.market) {
    case 'moneyline':
      return b(spec.selection === 'home' ? h > a : a > h);
    case 'match_result':
      if (rh === undefined || ra === undefined) return null;
      return b(spec.selection === 'home' ? rh > ra : spec.selection === 'away' ? ra > rh : rh === ra);
    case 'overtime':
      if (!decided) return null;
      return b(spec.selection === 'no' ? decided === 'regulation' : decided !== 'regulation');
    case 'shootout':
      return decided ? b(decided === 'shootout') : null;
    case 'total_goals':
      if (isReg) return rh === undefined || ra === undefined ? null : ou(rh + ra, line);
      return ou(h + a, line);
    case 'team_total':
      if (isReg) return rh === undefined || ra === undefined ? null : ou(sideVal(rh, ra), line);
      return ou(sideVal(h, a), line);
    case 'puck_line':
      return handicap(h, a);
    case 'btts':
      return b(spec.selection === 'yes' ? h > 0 && a > 0 : h === 0 || a === 0);
    case 'shots_on_goal':
    case 'team_shots_on_goal': {
      const sh = r.stats?.home?.shots_on_goal;
      const sa = r.stats?.away?.shots_on_goal;
      if (sh === undefined || sa === undefined) return null;
      return ou(spec.market === 'team_shots_on_goal' ? sideVal(sh, sa) : sh + sa, line);
    }
    case 'goalie_saves':
      return playerPlayed ? ou(ps!.saves, line) : null;
    case 'player_goal':
      return playerPlayed ? ou(ps!.goals, line ?? 0.5) : null;
    case 'player_points':
      return playerPlayed && ps!.goals !== undefined && ps!.assists !== undefined ? ou(ps!.goals + ps!.assists, line ?? 0.5) : null;
    case 'player_shots':
      return playerPlayed ? ou(ps!.shots, line) : null;
    default:
      return null;
  }
}
