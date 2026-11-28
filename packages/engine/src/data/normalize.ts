/**
 * Normalisation : noms d'entités, clés statistiques, dates.
 * Utilisé par la couche d'ingestion pour fusionner des sources hétérogènes.
 */

const STRIP_TOKENS = /\b(fc|afc|cf|sc|ac|as|ssc|club|calcio|cd|ud|rc|fk|sk|bk|if)\b/g;

/** Clé de rapprochement d'un nom (sans accents, minuscules, sans suffixes de club). */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(STRIP_TOKENS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Registre d'alias : plusieurs libellés d'une même entité → identifiant canonique. */
export class AliasRegistry {
  private map = new Map<string, string>();

  add(canonicalId: string, ...names: string[]): void {
    for (const n of names) this.map.set(nameKey(n), canonicalId);
  }

  resolve(name: string): string | undefined {
    return this.map.get(nameKey(name));
  }

  entries(): Array<[string, string]> {
    return [...this.map.entries()];
  }
}

/** Identifiant stable dérivé d'un nom (slug). */
export function slugId(prefix: string, name: string): string {
  return `${prefix}:${nameKey(name).replace(/ /g, '-')}`;
}

const STAT_ALIASES: Record<string, string> = {
  shots: 'shots',
  total_shots: 'shots',
  tirs: 'shots',
  shots_on_target: 'shots_on_target',
  sot: 'shots_on_target',
  shots_on_goal: 'shots_on_goal',
  sog: 'shots_on_goal',
  corners: 'corners',
  corner_kicks: 'corners',
  yellow_cards: 'yellow_cards',
  yellows: 'yellow_cards',
  red_cards: 'red_cards',
  reds: 'red_cards',
  fouls: 'fouls',
  xg: 'xg',
  expected_goals: 'xg',
  pts: 'points',
  points: 'points',
  reb: 'rebounds',
  rebounds: 'rebounds',
  ast: 'assists',
  assists: 'assists',
  fg3m: 'threes_made',
  threes_made: 'threes_made',
  fg3a: 'threes_attempted',
  threes_attempted: 'threes_attempted',
  stl: 'steals',
  blk: 'blocks',
  tov: 'turnovers',
  goals: 'goals',
  saves: 'saves',
  pim: 'pim',
};

/** Normalise un dictionnaire de statistiques vers les clés canoniques SportIQ. */
export function normalizeStats(raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = STAT_ALIASES[k.toLowerCase().replace(/[\s-]+/g, '_')];
    if (!key) continue;
    const num = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    if (Number.isFinite(num)) out[key] = num;
  }
  return out;
}

/** Convertit une date en ISO UTC ; accepte JJ/MM/AA(AA) (format européen) et ISO. */
export function toIsoDate(input: string, time?: string): string | null {
  const s = input.trim();
  let y: number;
  let m: number;
  let d: number;
  const eu = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (eu) {
    d = Number(eu[1]);
    m = Number(eu[2]);
    y = Number(eu[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
  } else if (compact) {
    y = Number(compact[1]);
    m = Number(compact[2]);
    d = Number(compact[3]);
  } else if (iso) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  } else return null;
  let hh = 12;
  let mm = 0;
  if (time && /^\d{1,2}:\d{2}$/.test(time.trim())) {
    [hh, mm] = time.trim().split(':').map(Number);
  }
  const t = Date.UTC(y, m - 1, d, hh, mm);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
