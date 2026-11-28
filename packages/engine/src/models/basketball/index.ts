import type { EventDataBundle } from '../../core/types.ts';
import type { PreparedSport } from '../prepared.ts';

export function prepareBasketballSport(bundle: EventDataBundle): PreparedSport {
  void bundle;
  return {
    model: null,
    reason: 'Modèle en cours de construction.',
    h2h: null,
    quality: { expected: [], stalenessDays: [], sampleSizes: [], targetSample: 30, totalRecords: 0, excludedRecords: 0, issues: [], sources: [], observations: {}, latestDataAt: null },
  };
}
