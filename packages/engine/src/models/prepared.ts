import type { H2HSummary } from '../core/types.ts';
import type { QualityInputs } from '../data/quality.ts';
import type { ProbabilityModel } from './common.ts';

/** Résultat de la préparation d'un sport pour un événement (données nettoyées + modèle ajusté). */
export interface PreparedSport {
  model: ProbabilityModel | null;
  reason?: string;
  quality: QualityInputs;
  h2h: H2HSummary | null;
}
