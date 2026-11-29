import { useEffect, useState } from 'react';
import { api, type Meta } from '../lib/api';
import { href } from '../lib/router';
import { dateTime } from '../lib/format';
import { PageHead } from '../components/ui';

const FAQ: Array<[string, string]> = [
  ['D’où viennent les probabilités ?', 'Du SportIQ Probability Engine : des modèles statistiques ajustés sur des données réelles (GLM pénalisés, Dixon-Coles, chaînes de Markov, lois normales et binomiales négatives). SportIQ AI ne fait qu’expliquer ces résultats.'],
  ['Que signifie le Match Intelligence Score ?', 'C’est un indice de fiabilité de l’analyse (qualité des données, confiance des probabilités principales, précision des intervalles). Ce n’est pas la probabilité d’un résultat.'],
  ['Comment fonctionnent les 2 analyses quotidiennes de Starter ?', 'Lancer l’analyse complète d’un match utilise 1 crédit ; vous pouvez ensuite la rouvrir toute la journée sans nouveau crédit. Le compteur repart de 2 à minuit (heure de Paris). Une analyse impossible faute de données ou une erreur serveur ne consomme rien.'],
  ['Puis-je changer d’offre ou résilier ?', 'Oui, depuis Paramètres → Abonnement. Un changement d’offre est ajusté au prorata ; une résiliation prend effet à la fin de la période payée.'],
  ['Qu’inclut l’offre Lifetime ?', 'Un paiement unique de 99 € pour les fonctionnalités Pro listées, à vie, avec un usage raisonnable de 100 analyses par jour et SportIQ AI plafonné à 15 messages par jour et 300 par mois (chaque réponse de l’IA a un coût d’API).'],
  ['SportIQ garantit-il des gains ?', 'Non. Une probabilité n’est pas une certitude et un écart avec les cotes n’est pas une garantie de profit. Si vous pariez, faites-le de manière responsable.'],
];

export function SupportPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    api.meta().then(setMeta, () => undefined);
  }, []);
  return (
    <>
      <PageHead title="Support" subtitle="Questions fréquentes, méthodologie et état du service." />
      <div className="grid g2">
        <section className="stack">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card pad">
              <summary style={{ fontWeight: 600, cursor: 'pointer' }}>{q}</summary>
              <p className="muted" style={{ margin: '10px 0 0' }}>{a}</p>
            </details>
          ))}
        </section>
        <section className="stack">
          <div className="card pad">
            <h3 style={{ marginBottom: 8 }}>Contact</h3>
            {meta?.supportEmail ? (
              <p className="muted" style={{ margin: 0 }}>
                Écrivez-nous à <a href={`mailto:${meta.supportEmail}`}>{meta.supportEmail}</a>.
              </p>
            ) : (
              <p className="muted" style={{ margin: 0 }}>Aucune adresse de support n’est configurée sur ce serveur (variable SUPPORT_EMAIL).</p>
            )}
          </div>
          <a className="card pad hover" href={href('methodology')} style={{ color: 'var(--text)' }}>
            <h3 style={{ marginBottom: 6 }}>Méthodologie du Probability Engine</h3>
            <p className="muted small" style={{ margin: 0 }}>Modèles par sport, incertitude, calibration et règles d’intégrité.</p>
          </a>
          {meta && (
            <div className="card pad">
              <h3 style={{ marginBottom: 10 }}>État du service</h3>
              <div className="kv small">
                <div>Moteur</div>
                <div>v{meta.engine.version}</div>
                <div>SportIQ AI</div>
                <div>{meta.ai.mode === 'claude' ? 'Claude' : 'Mode déterministe'}</div>
                <div>Paiement</div>
                <div>{meta.billing.configured ? 'Stripe connecté' : 'Non configuré'}</div>
                <div>Registre des prévisions</div>
                <div>{meta.ledger.ok ? `Intègre (${meta.ledger.checked})` : 'Altération détectée'}</div>
                <div>Cotes</div>
                <div>{meta.odds.provider ?? 'Aucune source'}</div>
              </div>
              <div className="divider" />
              <div className="upper" style={{ marginBottom: 6 }}>Sources de données</div>
              {meta.sources.map((s) => (
                <div key={s.id} className="small" style={{ marginBottom: 6 }}>
                  <strong>{s.name}</strong>
                  <div className="xs faint">dernière collecte {dateTime(s.lastFetchAt)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
