import type {
  FilterGroup,
  MarketCategory,
  ModelSummary,
  PlayerProfile,
  RiskFactor,
  ScenarioSpec,
  TeamProfile,
} from '../core/types.ts';
import type { Rng } from '../math/rng.ts';

/** Résultat de la vérification de calculabilité d'un scénario. */
export interface ScenarioCheck {
  ok: boolean;
  reason?: string;
  dataQuality: number;
  observations: number;
  risks: RiskFactor[];
}

/** Description lisible d'un scénario. */
export interface ScenarioDescriptor {
  label: string;
  category: MarketCategory;
  groups: FilterGroup[];
  methodology: string;
}

/**
 * Composante additive d'un modèle, neutralisable pour l'explication par ablation :
 * on recalcule la probabilité en remplaçant la composante par sa valeur neutre (moyenne de la
 * compétition, absence d'effet), l'écart mesure l'influence de ce facteur.
 */
export interface FactorComponent {
  id: string;
  label: string;
  detail: string;
  appliesTo?: (spec: ScenarioSpec) => boolean;
  /** Libellé/détail spécifiques à un scénario (ex. joueur concerné). */
  labelFor?: (spec: ScenarioSpec) => string;
  detailFor?: (spec: ScenarioSpec) => string;
}

/**
 * Interface commune des modèles probabilistes SportIQ.
 * `L` est l'état latent du modèle (paramètres du match : taux de buts, probabilités de point…).
 */
export interface ProbabilityModel<L = unknown> {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly components: FactorComponent[];
  /** Nombre de tirages a posteriori utilisés pour les intervalles d'incertitude. */
  readonly intervalSamples: number;
  /** État latent au point estimé, éventuellement sans certaines composantes (ablation). */
  point(exclude?: ReadonlySet<string>): L;
  /** Tirage de l'état latent selon l'incertitude des paramètres (approximation de Laplace). */
  sample(rng: Rng): L;
  /** Probabilité du scénario pour un état latent donné ; null si non calculable. */
  probability(latent: L, spec: ScenarioSpec): number | null;
  check(spec: ScenarioSpec): ScenarioCheck;
  describe(spec: ScenarioSpec): ScenarioDescriptor | null;
  defaultScenarios(): ScenarioSpec[];
  summary(): ModelSummary;
  teamProfiles(): TeamProfile[];
  playerProfiles(): PlayerProfile[];
  /** Risques communs à toutes les estimations de l'événement. */
  globalRisks(): RiskFactor[];
  /** Qualité globale des données (0–100), fournie par le moteur après le contrôle qualité. */
  setGlobalQuality(q: number): void;
  /** Entrées clés du modèle pour le scénario (affichées dans « Pourquoi X % ? »). */
  inputsFor(spec: ScenarioSpec): Array<{ label: string; value: string }>;
}

/** Mémoïsation par objet latent (les tirages sont réutilisés pour tous les scénarios). */
export function memo<K extends object, V>(fn: (k: K) => V): (k: K) => V {
  const cache = new WeakMap<K, V>();
  return (k: K) => {
    let v = cache.get(k);
    if (v === undefined) {
      v = fn(k);
      cache.set(k, v);
    }
    return v;
  };
}

/** Format numérique français. */
export function fr(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return '—';
  const neg = x < 0;
  const [int, dec] = Math.abs(x).toFixed(digits).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  return `${neg && Number(Math.abs(x).toFixed(digits)) !== 0 ? '−' : ''}${grouped}${dec ? `,${dec}` : ''}`;
}

export function pct(x: number, digits = 1): string {
  return `${fr(100 * x, digits)} %`;
}

export function signed(x: number, digits = 2): string {
  return `${x >= 0 ? '+' : '−'}${fr(Math.abs(x), digits)}`;
}

/** Rang percentile (0–100) de `value` dans `population`. */
export function percentileRank(value: number, population: number[]): number {
  if (population.length === 0) return 50;
  let below = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) below++;
    else if (v === value) equal++;
  }
  return Math.round((100 * (below + 0.5 * equal)) / population.length);
}

export function lineLabel(line: number): string {
  return fr(line, Number.isInteger(line) ? 0 : 1);
}

export function specKey(spec: ScenarioSpec): string {
  return [spec.market, spec.selection, spec.line ?? '', spec.side ?? '', spec.playerId ?? '', spec.period ?? 'FT'].join('|');
}

export function risk(id: string, label: string, severity: RiskFactor['severity'], detail: string): RiskFactor {
  return { id, label, severity, detail };
}

export function overUnder(
  selection: string,
  pOver: number,
  pUnder: number,
): number | null {
  if (selection === 'over') return pOver;
  if (selection === 'under') return pUnder;
  return null;
}
