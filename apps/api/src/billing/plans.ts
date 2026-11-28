/**
 * Offres SportIQ — source unique de vérité pour les droits d'accès.
 * Toutes les vérifications sont faites côté serveur ; le frontend ne fait qu'afficher ces données.
 *
 * « Illimité » n'existe pas techniquement : chaque offre a une limite anti-abus raisonnable,
 * affichée en toute transparence. Les fonctions à coût variable (SportIQ AI) sont plafonnées,
 * y compris pour Lifetime, afin de protéger les coûts d'infrastructure et d'API.
 */

export type PlanId = 'none' | 'starter' | 'pro' | 'lifetime';
export type PaidPlanId = Exclude<PlanId, 'none'>;

export interface Entitlements {
  /** Analyses complètes par jour (null = sans limite fonctionnelle, voir fairUse). */
  analysesPerDay: number | null;
  /** Plafond anti-abus quotidien des analyses complètes. */
  analysesFairUsePerDay: number;
  aiMessagesPerDay: number;
  aiMessagesPerMonth: number;
  probabilities: 'none' | 'core' | 'all';
  customScenarios: boolean;
  compareProbabilities: boolean;
  advancedFilters: boolean;
  oddsComparison: boolean;
  h2h: 'none' | 'basic' | 'full';
  players: 'none' | 'basic' | 'advanced';
  matchups: boolean;
  statistics: 'none' | 'essential' | 'advanced';
  probabilityCenter: 'none' | 'essential' | 'full';
  /** Profondeur d'historique personnel (jours) ; null = complet. */
  historyDays: number | null;
  favoritesMax: number;
  alertsMax: number;
  alertKinds: Array<'probability_threshold' | 'favorite_team_match'>;
}

export interface PlanDef {
  id: PlanId;
  name: string;
  tagline: string;
  priceCents: number | null;
  currency: 'eur';
  billing: 'monthly' | 'one_time' | null;
  badge?: string;
  cta?: string;
  highlights: string[];
  limitsNote?: string;
  entitlements: Entitlements;
}

const NONE: Entitlements = {
  analysesPerDay: 0,
  analysesFairUsePerDay: 0,
  aiMessagesPerDay: 0,
  aiMessagesPerMonth: 0,
  probabilities: 'none',
  customScenarios: false,
  compareProbabilities: false,
  advancedFilters: false,
  oddsComparison: false,
  h2h: 'none',
  players: 'none',
  matchups: false,
  statistics: 'none',
  probabilityCenter: 'none',
  historyDays: 0,
  favoritesMax: 0,
  alertsMax: 0,
  alertKinds: [],
};

export const PLANS: Record<PlanId, PlanDef> = {
  none: {
    id: 'none',
    name: 'Sans abonnement',
    tagline: 'Compte créé, aucune offre active.',
    priceCents: null,
    currency: 'eur',
    billing: null,
    highlights: ['Calendrier des matchs', 'Méthodologie et performance du modèle'],
    entitlements: NONE,
  },
  starter: {
    id: 'starter',
    name: 'SportIQ Starter',
    tagline: 'Découvrir SportIQ et accéder aux analyses essentielles.',
    priceCents: 1000,
    currency: 'eur',
    billing: 'monthly',
    cta: 'Get Started',
    highlights: [
      '2 analyses complètes par jour',
      'Football, tennis, basketball et hockey',
      'Probabilités principales',
      'Statistiques essentielles',
      'H2H simplifié',
      'Analyse de joueurs basique',
      'Match Intelligence Score',
      'SportIQ AI : 5 messages / jour',
      '10 favoris · historique 7 jours',
    ],
    entitlements: {
      analysesPerDay: 2,
      analysesFairUsePerDay: 2,
      aiMessagesPerDay: 5,
      aiMessagesPerMonth: 100,
      probabilities: 'core',
      customScenarios: false,
      compareProbabilities: false,
      advancedFilters: false,
      oddsComparison: false,
      h2h: 'basic',
      players: 'basic',
      matchups: false,
      statistics: 'essential',
      probabilityCenter: 'essential',
      historyDays: 7,
      favoritesMax: 10,
      alertsMax: 1,
      alertKinds: ['favorite_team_match'],
    },
  },
  pro: {
    id: 'pro',
    name: 'SportIQ Pro',
    tagline: 'Toute la profondeur du Probability Engine.',
    priceCents: 1900,
    currency: 'eur',
    billing: 'monthly',
    badge: 'MOST POPULAR',
    cta: 'Upgrade to Pro',
    highlights: [
      'Tout Starter',
      'Analyses sans limite quotidienne (usage raisonnable : 150 / jour)',
      'Toutes les probabilités disponibles',
      'Probability Center complet et scénarios personnalisés',
      'Statistiques avancées et matchups',
      'H2H complet et analyse approfondie des joueurs',
      'Comparaison des probabilités et des cotes',
      'SportIQ AI étendu : 60 messages / jour',
      'Historique complet · favoris illimités · alertes personnalisées',
    ],
    limitsNote: 'Usage raisonnable : 150 analyses et 60 messages SportIQ AI par jour (1 000 / mois), 1 000 favoris, 50 alertes.',
    entitlements: {
      analysesPerDay: null,
      analysesFairUsePerDay: 150,
      aiMessagesPerDay: 60,
      aiMessagesPerMonth: 1000,
      probabilities: 'all',
      customScenarios: true,
      compareProbabilities: true,
      advancedFilters: true,
      oddsComparison: true,
      h2h: 'full',
      players: 'advanced',
      matchups: true,
      statistics: 'advanced',
      probabilityCenter: 'full',
      historyDays: null,
      favoritesMax: 1000,
      alertsMax: 50,
      alertKinds: ['probability_threshold', 'favorite_team_match'],
    },
  },
  lifetime: {
    id: 'lifetime',
    name: 'SportIQ Lifetime',
    tagline: 'Offre membres fondateurs : payez une fois, accédez à vie.',
    priceCents: 9900,
    currency: 'eur',
    billing: 'one_time',
    badge: 'FOUNDING MEMBER',
    cta: 'Get Lifetime Access',
    highlights: [
      'Paiement unique, aucun abonnement',
      'Fonctionnalités Pro incluses à vie',
      'Les 4 sports et le Probability Center complet',
      'Analyses avancées, H2H et joueurs',
      'Historique complet et favoris',
      'SportIQ AI : 15 messages / jour, 300 / mois',
    ],
    limitsNote:
      'Inclus à vie : les fonctionnalités Pro listées ci-dessus, avec un usage raisonnable de 100 analyses par jour. SportIQ AI, dont chaque réponse a un coût d’API, est plafonné à 15 messages par jour et 300 par mois. Les futurs modules payants distincts ne sont pas inclus.',
    entitlements: {
      analysesPerDay: null,
      analysesFairUsePerDay: 100,
      aiMessagesPerDay: 15,
      aiMessagesPerMonth: 300,
      probabilities: 'all',
      customScenarios: true,
      compareProbabilities: true,
      advancedFilters: true,
      oddsComparison: true,
      h2h: 'full',
      players: 'advanced',
      matchups: true,
      statistics: 'advanced',
      probabilityCenter: 'full',
      historyDays: null,
      favoritesMax: 1000,
      alertsMax: 20,
      alertKinds: ['probability_threshold', 'favorite_team_match'],
    },
  },
};

/** Tableau comparatif affiché sur la page Tarifs (reflète exactement les droits ci-dessus). */
export const COMPARISON: Array<{ feature: string; starter: string; pro: string; lifetime: string }> = [
  { feature: 'Dashboard', starter: 'Oui', pro: 'Oui', lifetime: 'Oui' },
  { feature: '4 sports', starter: 'Oui', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'Analyses complètes', starter: '2 / jour', pro: '150 / jour', lifetime: '100 / jour' },
  { feature: 'Analyses basiques', starter: 'Oui', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'Analyses avancées', starter: 'Limité', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'SportIQ AI', starter: '5 / jour', pro: '60 / jour', lifetime: '15 / jour · 300 / mois' },
  { feature: 'Probability Center', starter: 'Essentiel', pro: 'Complet', lifetime: 'Complet' },
  { feature: 'Scénarios personnalisés', starter: '—', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'H2H', starter: 'Basique', pro: 'Avancé', lifetime: 'Avancé' },
  { feature: 'Analyse joueurs', starter: 'Basique', pro: 'Avancée', lifetime: 'Avancée' },
  { feature: 'Matchups', starter: '—', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'Statistiques', starter: 'Essentielles', pro: 'Avancées', lifetime: 'Avancées' },
  { feature: 'Comparaison des probabilités / cotes', starter: '—', pro: 'Oui', lifetime: 'Oui' },
  { feature: 'Historique', starter: '7 jours', pro: 'Complet', lifetime: 'Complet' },
  { feature: 'Alertes', starter: '1 (équipe favorite)', pro: '50 personnalisées', lifetime: '20 personnalisées' },
  { feature: 'Favoris', starter: '10', pro: 'Illimités*', lifetime: 'Illimités*' },
  { feature: 'Paiement', starter: 'Mensuel', pro: 'Mensuel', lifetime: 'Unique' },
];

export const PLAN_RANK: Record<PlanId, number> = { none: 0, starter: 1, pro: 2, lifetime: 2 };

export function publicPlans() {
  return {
    plans: (['starter', 'pro', 'lifetime'] as const).map((id) => {
      const p = PLANS[id];
      return { id, name: p.name, tagline: p.tagline, priceCents: p.priceCents, currency: p.currency, billing: p.billing, badge: p.badge, cta: p.cta, highlights: p.highlights, limitsNote: p.limitsNote, entitlements: p.entitlements };
    }),
    comparison: COMPARISON,
    comparisonNote: '* « Illimités » : plafond anti-abus de 1 000 favoris.',
    quotaTimezone: 'Europe/Paris',
  };
}
