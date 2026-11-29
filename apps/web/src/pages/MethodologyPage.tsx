import type { Meta } from '../lib/api';
import { dateTime } from '../lib/format';

export function MethodologyPage({ meta }: { meta: Meta | null }) {
  return (
    <div className="grid" style={{ maxWidth: 900, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Méthodologie du Probability Engine</h1>
          <p>Version {meta?.engine.version ?? '—'} · les probabilités sont calculées par des modèles statistiques, jamais générées par l’IA conversationnelle.</p>
        </div>
      </div>
      <div className="card pad">
        <h3>Pipeline</h3>
        <ol className="steps">
          <li>Collecte des données réelles (adaptateurs par source, format canonique).</li>
          <li>Contrôle de cohérence : les enregistrements invalides sont exclus et comptés, jamais corrigés silencieusement.</li>
          <li>Fraîcheur : ancienneté des dernières observations de chaque participant.</li>
          <li>Données manquantes : chaque famille de données attendue est vérifiée (stats, joueurs, absences, compositions, cotes…).</li>
          <li>Nettoyage et normalisation (noms, clés statistiques, dates) ; seules les données antérieures au coup d’envoi sont utilisées.</li>
          <li>Combinaison des variables : forces offensives/défensives, domicile, repos, absences, forme, confrontations directes (rétrécies).</li>
          <li>Modèle statistique propre à chaque sport (ci-dessous).</li>
          <li>Probabilités de tous les scénarios dérivés du modèle.</li>
          <li>Incertitude : tirages des paramètres selon leur loi a posteriori (approximation de Laplace) → intervalle à 90 %.</li>
          <li>Calibration historique : registre immuable des prévisions pré-match comparées aux résultats ; la confiance du modèle en tient compte.</li>
          <li>Restitution : probabilité, intervalle, qualité des données, confiance, observations, date de calcul.</li>
          <li>Facteurs : chaque composante est neutralisée (ablation) pour mesurer son effet en points de pourcentage.</li>
        </ol>
      </div>
      <div className="card pad">
        <h3>Modèles par sport</h3>
        <p>
          <strong>Football.</strong> GLM de Poisson pénalisé (attaque, défense, avantage du terrain, repos) pondéré dans le temps, écarts-types a priori estimés par Bayes empirique ; matrice des scores avec correction de Dixon & Coles (1997). Mi-temps : part de buts en 1re période estimée. Corners, cartons, tirs : GLM dédiés, binomiale négative si sur-dispersion. Joueurs : part des buts/passes de l’équipe (a priori par poste, Beta) × buts attendus × minutes.
        </p>
        <p>
          <strong>Tennis.</strong> Probabilité de gagner un point au service par GLM binomial (service du serveur × retour du relanceur), pondéré par l’ancienneté et la similarité de surface, calé sur un rating Glicko global + surface. Propagation exacte point → jeu → tie-break → set → match (programmation dynamique) : sets, jeux, tie-breaks, breaks, retours.
        </p>
        <p>
          <strong>Basketball.</strong> Ratings offensifs/défensifs (régression ridge pondérée), effet back-to-back, loi normale bivariée des scores avec corrélation résiduelle. Joueurs : taux par minute a posteriori (Gamma) × minutes attendues × contexte du match, binomiale négative ; combinaisons et double/triple-doubles par copule gaussienne.
        </p>
        <p>
          <strong>Hockey.</strong> GLM de Poisson sur 60 minutes, prolongation (vainqueur selon les taux) et tirs au but (50/50), part des égalités décidées en prolongation estimée. Tirs (binomiale négative), arrêts des gardiens (tirs × % d’arrêts Beta), joueurs (part des buts/points × temps de glace).
        </p>
      </div>
      <div className="card pad">
        <h3>Règles d’intégrité</h3>
        <ul className="steps">
          <li>Aucune statistique, probabilité, cote, blessure ou composition n’est inventée.</li>
          <li>Sans données suffisantes : « Probabilité indisponible — données insuffisantes pour une estimation fiable. »</li>
          <li>Les prévisions pré-match sont figées (registre en ajout seul, chaîne de hachage) et ne sont jamais modifiées ni supprimées.</li>
          <li>Les données synthétiques de test sont signalées en permanence et exclues du registre de calibration.</li>
          <li>Les réponses de SportIQ AI sont vérifiées : chaque pourcentage doit provenir d’une sortie du moteur.</li>
          <li>Un écart avec les cotes n’est pas une garantie de profit. Jouez de manière responsable.</li>
        </ul>
      </div>
      {meta && (
        <div className="card pad table-wrap">
          <h3>Sources connectées</h3>
          {meta.sources.length ? (
            <table className="data small">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Type</th>
                  <th className="r">Fiabilité</th>
                  <th>Dernière collecte</th>
                </tr>
              </thead>
              <tbody>
                {meta.sources.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.name}
                      {s.license && <div className="faint">{s.license}</div>}
                    </td>
                    <td>{s.kind}</td>
                    <td className="r">{Math.round(s.reliability * 100)} %</td>
                    <td>{dateTime(s.lastFetchAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Aucune source connectée.</p>
          )}
          <p className="small faint">
            Registre : {meta.ledger.ok ? `intègre (${meta.ledger.checked} prévisions vérifiées)` : `ALTÉRÉ à partir de la ligne ${meta.ledger.firstBrokenId}`} · SportIQ AI : {meta.ai.mode === 'claude' ? `Claude (${meta.ai.model})` : 'mode déterministe'} · Cotes : {meta.odds.provider ?? 'aucun fournisseur configuré'}
          </p>
        </div>
      )}
    </div>
  );
}
