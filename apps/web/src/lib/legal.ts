import { useEffect, useState } from 'react';
import { api, type LegalInfo } from './api';

let cache: Promise<LegalInfo> | null = null;

/** Informations légales du serveur (éditeur, textes de consentement exacts), chargées une fois. */
export function useLegal(): LegalInfo | null {
  const [legal, setLegal] = useState<LegalInfo | null>(null);
  useEffect(() => {
    cache ??= api.legal();
    cache.then(setLegal, () => {
      cache = null;
    });
  }, []);
  return legal;
}

export const LEGAL_DOCS = [
  ['mentions', 'Mentions légales'],
  ['cgu', 'Conditions d’utilisation'],
  ['cgv', 'Conditions de vente'],
  ['confidentialite', 'Confidentialité'],
  ['cookies', 'Cookies'],
] as const;

export type LegalDoc = (typeof LEGAL_DOCS)[number][0];
