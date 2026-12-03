import type { ReactNode } from 'react';
import { href } from '../lib/router';
import { LEGAL_DOCS, useLegal } from '../lib/legal';

/** Case de consentement : le texte affiché est exactement celui enregistré par le serveur. */
export function ConsentCheck({ id, checked, onChange, text, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; text: string; children?: ReactNode }) {
  return (
    <div className="consent">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>
        {text}
        {children && <span className="consent-links">{children}</span>}
      </label>
    </div>
  );
}

export function LegalLinks({ docs }: { docs: Array<(typeof LEGAL_DOCS)[number][0]> }) {
  return (
    <>
      {LEGAL_DOCS.filter(([k]) => docs.includes(k)).map(([k, label], i) => (
        <span key={k}>
          {i > 0 && ' · '}
          <a href={href('legal', k)} target="_blank" rel="noopener">
            {label}
          </a>
        </span>
      ))}
    </>
  );
}

export function ResponsibleGambling({ compact }: { compact?: boolean }) {
  const legal = useLegal();
  const text =
    legal?.responsibleGambling ??
    'SportIQ publie des estimations statistiques, pas des conseils de paris. Les paris sportifs comportent des risques : endettement, isolement, dépendance. Pour être aidé, appelez Joueurs Info Service au 09 74 75 13 13 (appel non surtaxé).';
  return <p className={`responsible ${compact ? 'compact' : ''}`}>{text}</p>;
}

export function LegalFooter() {
  return (
    <footer className="legal-footer">
      <ResponsibleGambling />
      <nav aria-label="Informations légales">
        {LEGAL_DOCS.map(([k, label]) => (
          <a key={k} href={href('legal', k)}>
            {label}
          </a>
        ))}
      </nav>
      <p className="xs faint">Service réservé aux personnes de 18 ans et plus.</p>
    </footer>
  );
}
