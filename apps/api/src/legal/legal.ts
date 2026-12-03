/**
 * Informations légales et textes de consentement.
 *
 * Les informations sur l'éditeur viennent des variables d'environnement LEGAL_* : rien n'est
 * inventé. Une information manquante est signalée (`missing`) et affichée « à compléter ».
 * Chaque consentement enregistre le texte exact présenté et la version des documents.
 */

/** Version des documents légaux (à changer à chaque modification des CGU/CGV/confidentialité). */
export const LEGAL_VERSION = '2026-12-03';

export const CONSENT_TEXTS = {
  terms: 'J’ai 18 ans ou plus et j’accepte les conditions générales d’utilisation, les conditions générales de vente et la politique de confidentialité de SportIQ.',
  withdrawal_waiver:
    'Je demande l’accès immédiat à mon offre SportIQ et je reconnais perdre mon droit de rétractation de 14 jours dès que cet accès est activé.',
} as const;

export type ConsentKind = keyof typeof CONSENT_TEXTS;

export const RESPONSIBLE_GAMBLING =
  'SportIQ publie des estimations statistiques, pas des conseils de paris. Les paris sportifs comportent des risques : endettement, isolement, dépendance. Pour être aidé, appelez Joueurs Info Service au 09 74 75 13 13 (appel non surtaxé).';

export interface LegalInfo {
  version: string;
  publisher: {
    name: string | null;
    legalForm: string | null;
    capital: string | null;
    address: string | null;
    registration: string | null;
    vat: string | null;
    vatNote: string | null;
    director: string | null;
    email: string | null;
    phone: string | null;
  };
  host: { name: string | null; address: string | null; contact: string | null };
  mediator: { name: string | null; url: string | null };
  /** Champs obligatoires non renseignés, à compléter avant la mise en ligne commerciale. */
  missing: string[];
  consentTexts: typeof CONSENT_TEXTS;
  responsibleGambling: string;
}

const v = (s: string | undefined) => (s && s.trim() ? s.trim() : null);

export function legalInfoFromEnv(env: NodeJS.ProcessEnv = process.env, supportEmail?: string): LegalInfo {
  const publisher = {
    name: v(env.LEGAL_COMPANY_NAME),
    legalForm: v(env.LEGAL_FORM),
    capital: v(env.LEGAL_CAPITAL),
    address: v(env.LEGAL_ADDRESS),
    registration: v(env.LEGAL_REGISTRATION),
    vat: v(env.LEGAL_VAT),
    vatNote: v(env.LEGAL_VAT_NOTE),
    director: v(env.LEGAL_DIRECTOR),
    email: v(env.LEGAL_EMAIL) ?? v(supportEmail),
    phone: v(env.LEGAL_PHONE),
  };
  const host = { name: v(env.LEGAL_HOST_NAME), address: v(env.LEGAL_HOST_ADDRESS), contact: v(env.LEGAL_HOST_CONTACT) };
  const mediator = { name: v(env.LEGAL_MEDIATOR_NAME), url: v(env.LEGAL_MEDIATOR_URL) };
  const required: Array<[string, string | null]> = [
    ['LEGAL_COMPANY_NAME', publisher.name],
    ['LEGAL_FORM', publisher.legalForm],
    ['LEGAL_ADDRESS', publisher.address],
    ['LEGAL_REGISTRATION', publisher.registration],
    ['LEGAL_DIRECTOR', publisher.director],
    ['LEGAL_EMAIL', publisher.email],
    ['LEGAL_HOST_NAME', host.name],
    ['LEGAL_HOST_ADDRESS', host.address],
    ['LEGAL_MEDIATOR_NAME', mediator.name],
  ];
  return {
    version: LEGAL_VERSION,
    publisher,
    host,
    mediator,
    missing: required.filter(([, val]) => !val).map(([k]) => k),
    consentTexts: CONSENT_TEXTS,
    responsibleGambling: RESPONSIBLE_GAMBLING,
  };
}
