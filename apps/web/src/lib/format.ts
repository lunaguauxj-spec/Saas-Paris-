export const SPORT_LABEL: Record<string, string> = { football: 'Football', tennis: 'Tennis', basketball: 'Basketball', hockey: 'Hockey' };
export const PLAN_LABEL: Record<string, string> = { none: 'Sans abonnement', starter: 'Starter', pro: 'Pro', lifetime: 'Lifetime' };

export function pct(p: number | undefined | null, digits = 1): string {
  if (p === undefined || p === null || !Number.isFinite(p)) return '—';
  return `${(100 * p).toFixed(digits).replace('.', ',')} %`;
}

export function num(x: number | undefined | null, digits = 2): string {
  if (x === undefined || x === null || !Number.isFinite(x)) return '—';
  return x.toFixed(digits).replace('.', ',');
}

export function money(cents: number, currency = 'eur'): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function dateLong(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Première lettre en majuscule uniquement (« Lundi 30 novembre 2026 à 20:45 »). */
export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Heure de réinitialisation des quotas, toujours exprimée en heure de Paris. */
export function parisDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

export function dateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/** « aujourd'hui à 14:32 » / « hier à … » / date. */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => Math.floor((x.getTime() - x.getTimezoneOffset() * 60000) / 86400000);
  const diff = day(now) - day(d);
  if (diff === 0) return `aujourd’hui à ${hm}`;
  if (diff === 1) return `hier à ${hm}`;
  if (diff === -1) return `demain à ${hm}`;
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hm}`;
}

export function qualityClass(q: number): 'good' | 'warn' | 'bad' {
  return q >= 70 ? 'good' : q >= 45 ? 'warn' : 'bad';
}

export const CATEGORY_LABEL: Record<string, string> = {
  result: 'Résultat',
  double_chance: 'Double chance',
  totals: 'Totaux',
  team_totals: 'Totaux par équipe',
  btts: 'Les deux marquent',
  handicap: 'Handicap',
  exact_score: 'Score exact',
  half_time: 'Mi-temps',
  first_to_score: 'Premier but',
  corners: 'Corners',
  cards: 'Cartons',
  shots: 'Tirs',
  player: 'Joueurs',
  sets: 'Sets',
  games: 'Jeux',
  tiebreak: 'Tie-break',
  serve: 'Service / breaks',
  overtime: 'Prolongation',
  margin: 'Écart',
  goalie: 'Gardiens',
};

export const GROUP_LABEL: Record<string, string> = {
  all: 'Toutes',
  teams: 'Équipes',
  players: 'Joueurs',
  totals: 'Totaux',
  handicap: 'Handicap',
  scenarios: 'Scénarios',
  individual: 'Stats individuelles',
};

export function initials(name: string): string {
  return name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}
