import type { H2HSummary, TeamFormWindow, TeamMatchRecord } from '../core/types.ts';
import { DAY_MS } from '../math/stats.ts';

/** Matchs d'une équipe, du plus récent au plus ancien. */
export function teamMatchesDesc(teamId: string, matches: TeamMatchRecord[]): TeamMatchRecord[] {
  return matches.filter((m) => m.homeId === teamId || m.awayId === teamId).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Statistiques descriptives sur les N derniers matchs (5, 10, 20 selon disponibilité). */
export function formWindows(teamId: string, matches: TeamMatchRecord[], windows = [5, 10, 20]): TeamFormWindow[] {
  const hist = teamMatchesDesc(teamId, matches);
  const out: TeamFormWindow[] = [];
  for (const w of windows) {
    const slice = hist.slice(0, w);
    if (slice.length === 0) continue;
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let gf = 0;
    let ga = 0;
    const stats: Record<string, { for: number; against: number; n: number }> = {};
    for (const m of slice) {
      const isHome = m.homeId === teamId;
      const f = isHome ? m.homeScore : m.awayScore;
      const a = isHome ? m.awayScore : m.homeScore;
      gf += f;
      ga += a;
      // Score final (prolongation / TAB inclus pour hockey et basket)
      if (f > a) wins++;
      else if (f < a) losses++;
      else draws++;
      if (m.stats) {
        const own = isHome ? m.stats.home : m.stats.away;
        const opp = isHome ? m.stats.away : m.stats.home;
        for (const [k, v] of Object.entries(own ?? {})) {
          const ov = (opp as Record<string, number | undefined>)?.[k];
          if (typeof v !== 'number' || typeof ov !== 'number') continue;
          const e = (stats[k] ??= { for: 0, against: 0, n: 0 });
          e.for += v;
          e.against += ov;
          e.n++;
        }
      }
    }
    for (const e of Object.values(stats)) {
      e.for /= e.n;
      e.against /= e.n;
    }
    out.push({
      window: w,
      played: slice.length,
      wins,
      draws,
      losses,
      scoredPerGame: gf / slice.length,
      concededPerGame: ga / slice.length,
      stats,
    });
    if (slice.length < w) break; // pas assez de matchs pour les fenêtres plus longues
  }
  return out;
}

export function homeAwaySplit(teamId: string, matches: TeamMatchRecord[], context: 'home' | 'away', lastN = 20) {
  const hist = teamMatchesDesc(teamId, matches)
    .filter((m) => (context === 'home' ? m.homeId === teamId : m.awayId === teamId) && !m.neutral)
    .slice(0, lastN);
  if (hist.length === 0) return null;
  let f = 0;
  let a = 0;
  for (const m of hist) {
    f += context === 'home' ? m.homeScore : m.awayScore;
    a += context === 'home' ? m.awayScore : m.homeScore;
  }
  return { context, played: hist.length, scoredPerGame: f / hist.length, concededPerGame: a / hist.length };
}

/** Index des dates de match par équipe (recherche dichotomique du match précédent). */
const REST_INDEX = new WeakMap<TeamMatchRecord[], Map<string, number[]>>();

function restIndex(matches: TeamMatchRecord[]): Map<string, number[]> {
  let idx = REST_INDEX.get(matches);
  if (idx) return idx;
  idx = new Map();
  for (const m of matches) {
    const d = Date.parse(m.date);
    for (const t of [m.homeId, m.awayId]) {
      const l = idx.get(t) ?? [];
      l.push(d);
      idx.set(t, l);
    }
  }
  for (const l of idx.values()) l.sort((a, b) => a - b);
  REST_INDEX.set(matches, idx);
  return idx;
}

/** Jours de repos avant `dateIso` (null si aucun match antérieur connu dans les 30 derniers jours). */
export function restDays(teamId: string, matches: TeamMatchRecord[], dateIso: string): number | null {
  const t = Date.parse(dateIso);
  const dates = restIndex(matches).get(teamId);
  if (!dates || !dates.length) return null;
  // plus grande date strictement antérieure à t
  let lo = 0;
  let hi = dates.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] < t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found < 0) return null;
  const days = (t - dates[found]) / DAY_MS;
  return days > 30 ? null : days;
}

/**
 * Covariable de repos centrée : (min(max(jours, 2), 7) − 5) ; 0 si inconnue.
 * Valeurs négatives = enchaînement rapproché (fatigue potentielle).
 */
export function restCovariate(days: number | null): number {
  if (days === null) return 0;
  return Math.min(Math.max(days, 2), 7) - 5;
}

export function headToHead(homeId: string, awayId: string, matches: TeamMatchRecord[], years = 5): H2HSummary {
  const now = Math.max(...matches.map((m) => Date.parse(m.date)), 0);
  const list = matches
    .filter(
      (m) =>
        ((m.homeId === homeId && m.awayId === awayId) || (m.homeId === awayId && m.awayId === homeId)) &&
        now - Date.parse(m.date) <= years * 365.25 * DAY_MS,
    )
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  let hw = 0;
  let d = 0;
  let aw = 0;
  let goals = 0;
  for (const m of list) {
    const hs = m.homeId === homeId ? m.homeScore : m.awayScore;
    const as = m.homeId === homeId ? m.awayScore : m.homeScore;
    goals += m.homeScore + m.awayScore;
    if (hs > as) hw++;
    else if (hs < as) aw++;
    else d++;
  }
  return {
    matches: list.length,
    homeWins: hw,
    draws: d,
    awayWins: aw,
    avgGoals: list.length ? goals / list.length : null,
    lastDates: list.slice(0, 5).map((m) => m.date),
    usedInModel: false,
    note: list.length === 0 ? 'Aucune confrontation directe dans les données disponibles.' : '',
  };
}
