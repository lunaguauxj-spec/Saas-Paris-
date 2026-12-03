import { useEffect, useState, type ReactNode } from 'react';
import { api, type LegalInfo, type PlansResponse } from '../lib/api';
import { href } from '../lib/router';
import { money } from '../lib/format';
import { LEGAL_DOCS, useLegal, type LegalDoc } from '../lib/legal';
import { Skeleton } from '../components/ui';

/**
 * Documents légaux. Les informations sur l'éditeur, l'hébergeur et le médiateur viennent du serveur
 * (variables LEGAL_*) ; une information absente est affichée « à compléter », jamais inventée.
 * Ces textes sont un modèle de départ à faire valider par un professionnel du droit.
 */
function F({ v, k }: { v: string | null | undefined; k: string }) {
  return v ? <>{v}</> : <span className="missing">[à compléter : {k}]</span>;
}

function Mentions({ l }: { l: LegalInfo }) {
  const p = l.publisher;
  return (
    <>
      <h2>Éditeur du service</h2>
      <div className="kv">
        <div>Dénomination</div>
        <div><F v={p.name} k="LEGAL_COMPANY_NAME" /></div>
        <div>Forme juridique</div>
        <div><F v={p.legalForm} k="LEGAL_FORM" />{p.capital ? `, capital de ${p.capital}` : ''}</div>
        <div>Siège</div>
        <div><F v={p.address} k="LEGAL_ADDRESS" /></div>
        <div>Immatriculation</div>
        <div><F v={p.registration} k="LEGAL_REGISTRATION" /></div>
        {p.vat && (
          <>
            <div>TVA intracommunautaire</div>
            <div>{p.vat}</div>
          </>
        )}
        <div>Directeur de la publication</div>
        <div><F v={p.director} k="LEGAL_DIRECTOR" /></div>
        <div>Contact</div>
        <div>
          <F v={p.email} k="LEGAL_EMAIL" />
          {p.phone ? ` · ${p.phone}` : ''}
        </div>
      </div>
      <h2>Hébergeur</h2>
      <div className="kv">
        <div>Hébergeur</div>
        <div><F v={l.host.name} k="LEGAL_HOST_NAME" /></div>
        <div>Adresse</div>
        <div><F v={l.host.address} k="LEGAL_HOST_ADDRESS" /></div>
        {l.host.contact && (
          <>
            <div>Contact</div>
            <div>{l.host.contact}</div>
          </>
        )}
      </div>
      <h2>Propriété intellectuelle</h2>
      <p>
        Le service SportIQ, son interface, ses textes, ses modèles statistiques et ses logiciels sont protégés. Toute reproduction ou extraction, totale ou partielle, sans
        autorisation écrite est interdite. Les noms d’équipes, de joueurs et de compétitions appartiennent à leurs titulaires respectifs et ne sont cités qu’à titre
        d’information.
      </p>
    </>
  );
}

function Cgu({ l }: { l: LegalInfo }) {
  return (
    <>
      <h2>1. Objet</h2>
      <p>
        SportIQ fournit des estimations de probabilités sur des événements sportifs (football, tennis, basketball, hockey), calculées par des modèles statistiques à partir
        de données historiques, ainsi que des statistiques, des analyses et un assistant, SportIQ AI, qui explique ces résultats. Les présentes conditions encadrent
        l’utilisation du service.
      </p>
      <h2>2. Accès et compte</h2>
      <ul>
        <li>Le service est réservé aux personnes âgées de 18 ans ou plus.</li>
        <li>Le compte est personnel. Vous fournissez des informations exactes et gardez votre mot de passe confidentiel.</li>
        <li>Vous pouvez supprimer votre compte à tout moment depuis Paramètres, rubrique Sécurité.</li>
      </ul>
      <h2>3. Nature des informations</h2>
      <ul>
        <li>Les probabilités publiées sont des estimations statistiques, accompagnées de leur incertitude. Ce ne sont ni des certitudes ni des prédictions garanties.</li>
        <li>SportIQ ne garantit aucun gain et ne fournit ni conseil en paris, ni conseil financier. Vous restez seul responsable de vos décisions.</li>
        <li>
          Les données proviennent de sources tierces et peuvent comporter des erreurs ou des retards. Lorsque les données sont insuffisantes, le service affiche « Probabilité
          indisponible » plutôt qu’un chiffre.
        </li>
        <li>SportIQ n’est pas un opérateur de jeux d’argent et ne prend aucun pari.</li>
      </ul>
      <h2>4. Jeu responsable</h2>
      <p>{l.responsibleGambling}</p>
      <h2>5. SportIQ AI</h2>
      <p>
        Les réponses de l’assistant sont produites automatiquement à partir des résultats du moteur de probabilités ; les pourcentages cités sont vérifiés
        automatiquement. Elles peuvent néanmoins contenir des erreurs et ne constituent pas un conseil.
      </p>
      <h2>6. Usages interdits</h2>
      <ul>
        <li>L’extraction automatisée des contenus, leur revente ou leur diffusion publique.</li>
        <li>Le partage de compte et le contournement des limites d’utilisation de votre offre.</li>
        <li>Toute atteinte à la sécurité ou au fonctionnement du service.</li>
      </ul>
      <p>En cas de manquement, l’accès peut être suspendu ou le compte fermé, après information de l’utilisateur sauf urgence.</p>
      <h2>7. Disponibilité</h2>
      <p>
        Le service est accessible en continu, sous réserve des opérations de maintenance et des incidents techniques. Les fonctionnalités peuvent évoluer ; les limites de
        chaque offre sont décrites dans les conditions de vente.
      </p>
      <h2>8. Responsabilité</h2>
      <p>
        SportIQ met en œuvre les moyens raisonnables pour fournir un service fiable. Sa responsabilité ne saurait être engagée pour les décisions prises à partir des
        estimations publiées, dans les limites permises par la loi.
      </p>
      <h2>9. Données personnelles</h2>
      <p>
        Le traitement de vos données est décrit dans la <a href={href('legal', 'confidentialite')}>politique de confidentialité</a>.
      </p>
      <h2>10. Modification et droit applicable</h2>
      <p>
        Les conditions peuvent être mises à jour ; la version en vigueur est datée ci-dessus et toute modification importante vous est signalée. Les présentes conditions
        sont soumises au droit français.
      </p>
    </>
  );
}

function Cgv({ l, plans }: { l: LegalInfo; plans: PlansResponse | null }) {
  return (
    <>
      <h2>1. Champ d’application</h2>
      <p>
        Les présentes conditions s’appliquent à la souscription des offres payantes SportIQ auprès de <F v={l.publisher.name} k="LEGAL_COMPANY_NAME" />. Elles complètent
        les <a href={href('legal', 'cgu')}>conditions d’utilisation</a>.
      </p>
      <h2>2. Offres et prix</h2>
      {plans ? (
        <ul>
          {plans.plans.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong> : {money(p.priceCents)} {p.billing === 'monthly' ? 'par mois, abonnement sans engagement' : 'en paiement unique'}.{' '}
              {p.highlights.slice(0, 3).join(' · ')}
              {p.limitsNote ? ` ${p.limitsNote}` : ''}
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton h={60} />
      )}
      <p>
        Les prix sont indiqués en euros toutes taxes comprises.{l.publisher.vatNote ? ` ${l.publisher.vatNote}.` : ''} Le détail des fonctionnalités et des limites
        d’utilisation de chaque offre figure sur la <a href={href('pricing')}>page Tarifs</a>.
      </p>
      <h2>3. Commande et paiement</h2>
      <p>
        Le paiement est effectué en ligne par l’intermédiaire de Stripe ; SportIQ ne conserve aucune donnée de carte bancaire. L’accès à l’offre est activé dès la
        confirmation du paiement par Stripe, et une confirmation de commande est envoyée par e-mail.
      </p>
      <h2>4. Durée, renouvellement et résiliation</h2>
      <ul>
        <li>
          Les offres Starter et Pro sont des abonnements mensuels, renouvelés automatiquement chaque mois. Vous pouvez les résilier à tout moment, en quelques clics, depuis
          Paramètres, rubrique Mon abonnement : la résiliation prend effet à la fin de la période déjà payée, sans remboursement de la période en cours.
        </li>
        <li>Un changement d’offre est immédiat et ajusté au prorata par Stripe.</li>
        <li>
          L’offre Lifetime est un paiement unique donnant accès aux fonctionnalités décrites, dans les limites d’utilisation indiquées, pendant toute la durée d’exploitation
          du service SportIQ.
        </li>
        <li>La suppression du compte entraîne la résiliation immédiate de l’abonnement en cours et la fin de l’accès Lifetime.</li>
      </ul>
      <h2>5. Droit de rétractation</h2>
      <p>
        Le consommateur dispose en principe d’un délai de 14 jours pour se rétracter. Le service étant fourni immédiatement après le paiement, la souscription n’est possible
        qu’après avoir coché la déclaration suivante : « {l.consentTexts.withdrawal_waiver} ». Conformément à l’article L221-28 du Code de la consommation, le droit de
        rétractation ne peut alors plus être exercé une fois l’accès activé. Cette déclaration est conservée et rappelée dans l’e-mail de confirmation de commande.
      </p>
      <h2>6. Défaut de paiement</h2>
      <p>En cas d’échec d’un prélèvement, Stripe effectue de nouvelles tentatives ; à défaut de régularisation, l’accès à l’offre est suspendu.</p>
      <h2>7. Garantie légale de conformité</h2>
      <p>
        Le consommateur bénéficie de la garantie légale de conformité des contenus et services numériques (articles L224-25-12 et suivants du Code de la consommation).
      </p>
      <h2>8. Service client et médiation</h2>
      <p>
        Pour toute question ou réclamation : <F v={l.publisher.email ?? l.supportEmail} k="LEGAL_EMAIL" />. En cas de litige non résolu, le consommateur peut recourir
        gratuitement au médiateur de la consommation : <F v={l.mediator.name} k="LEGAL_MEDIATOR_NAME" />
        {l.mediator.url ? (
          <>
            {' '}
            (
            <a href={l.mediator.url} target="_blank" rel="noopener">
              {l.mediator.url}
            </a>
            )
          </>
        ) : null}
        .
      </p>
      <h2>9. Droit applicable</h2>
      <p>Les présentes conditions sont soumises au droit français.</p>
    </>
  );
}

function Confidentialite({ l }: { l: LegalInfo }) {
  return (
    <>
      <h2>Responsable du traitement</h2>
      <p>
        <F v={l.publisher.name} k="LEGAL_COMPANY_NAME" />, <F v={l.publisher.address} k="LEGAL_ADDRESS" />. Contact : <F v={l.publisher.email ?? l.supportEmail} k="LEGAL_EMAIL" />.
      </p>
      <h2>Données traitées</h2>
      <ul>
        <li>Compte : adresse e-mail, nom, mot de passe (stocké uniquement sous forme d’empreinte chiffrée), préférences.</li>
        <li>Utilisation : favoris, analyses consultées, alertes, notifications, conversations avec SportIQ AI, journal de consommation des quotas.</li>
        <li>Paiement : offre souscrite, factures et statut des paiements. Les données de carte bancaire sont traitées par Stripe et jamais par SportIQ.</li>
        <li>Sécurité : adresse IP et dates des tentatives de connexion, pour limiter les tentatives frauduleuses.</li>
        <li>Preuves de consentement : acceptation des conditions et déclaration de renonciation au droit de rétractation, avec leur date et leur texte exact.</li>
      </ul>
      <h2>Finalités et bases légales</h2>
      <ul>
        <li>Fournir le service, gérer votre compte, votre offre et vos limites d’utilisation : exécution du contrat.</li>
        <li>Facturation, comptabilité et preuve des consentements : obligations légales.</li>
        <li>Sécurité du service et prévention des abus : intérêt légitime.</li>
      </ul>
      <p>SportIQ n’utilise pas vos données à des fins publicitaires et ne les vend pas.</p>
      <h2>Destinataires et sous-traitants</h2>
      <ul>
        <li>Stripe : paiement et facturation.</li>
        <li>
          Hébergement : <F v={l.host.name} k="LEGAL_HOST_NAME" />.
        </li>
        <li>Brevo : envoi des e-mails transactionnels (réinitialisation du mot de passe, confirmation de commande), lorsqu’il est activé.</li>
        <li>Anthropic : génération des réponses de SportIQ AI, lorsqu’il est activé. Seules vos questions et les résultats du moteur nécessaires à la réponse sont transmis.</li>
      </ul>
      <p>
        Certains prestataires peuvent traiter des données hors de l’Union européenne ; ces transferts sont encadrés par des garanties appropriées (décision d’adéquation ou
        clauses contractuelles types de la Commission européenne).
      </p>
      <h2>Durées de conservation</h2>
      <ul>
        <li>Données du compte et d’utilisation : jusqu’à la suppression du compte.</li>
        <li>Tentatives de connexion : 30 jours. Liens de réinitialisation du mot de passe : 1 heure.</li>
        <li>Factures et données de paiement : 10 ans (obligation comptable).</li>
        <li>Preuves de consentement et journal des quotas : conservés après la suppression du compte, sans adresse e-mail ni nom, pour la durée de prescription applicable.</li>
      </ul>
      <h2>Vos droits</h2>
      <p>
        Vous disposez d’un droit d’accès, de rectification, d’effacement, de portabilité, de limitation et d’opposition. Depuis Paramètres, rubrique Sécurité, vous pouvez
        télécharger toutes vos données et supprimer votre compte. Pour toute autre demande : <F v={l.publisher.email ?? l.supportEmail} k="LEGAL_EMAIL" />. Vous pouvez
        aussi adresser une réclamation à la CNIL (cnil.fr).
      </p>
      <h2>Sécurité</h2>
      <p>
        Mots de passe protégés par scrypt, sessions dans un cookie HttpOnly, connexions chiffrées, limitation des tentatives de connexion et vérification de toutes les
        autorisations côté serveur.
      </p>
    </>
  );
}

function Cookies() {
  return (
    <>
      <h2>Ce que SportIQ dépose sur votre appareil</h2>
      <div className="kv">
        <div>sportiq_session (cookie)</div>
        <div>Vous garder connecté. HttpOnly, durée de 30 jours, supprimé à la déconnexion.</div>
        <div>sportiq-theme (stockage local)</div>
        <div>Mémoriser le thème clair ou sombre choisi.</div>
      </div>
      <p>
        Ces éléments sont strictement nécessaires au fonctionnement du service ou à une préférence que vous avez choisie : ils sont exemptés de consentement. SportIQ
        n’utilise aucun cookie publicitaire, de mesure d’audience ou de réseau social.
      </p>
    </>
  );
}

const TITLES: Record<LegalDoc, string> = {
  mentions: 'Mentions légales',
  cgu: 'Conditions générales d’utilisation',
  cgv: 'Conditions générales de vente',
  confidentialite: 'Politique de confidentialité',
  cookies: 'Cookies',
};

export function LegalPage({ doc }: { doc?: string }) {
  const legal = useLegal();
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  const current = (LEGAL_DOCS.some(([k]) => k === doc) ? doc : 'mentions') as LegalDoc;
  useEffect(() => {
    if (current === 'cgv' && !plans) api.plans().then(setPlans, () => undefined);
  }, [current]);
  let body: ReactNode = <Skeleton h={200} />;
  if (legal) {
    if (current === 'mentions') body = <Mentions l={legal} />;
    else if (current === 'cgu') body = <Cgu l={legal} />;
    else if (current === 'cgv') body = <Cgv l={legal} plans={plans} />;
    else if (current === 'confidentialite') body = <Confidentialite l={legal} />;
    else body = <Cookies />;
  }
  return (
    <article className="legal-doc">
      <div className="chips" role="tablist" aria-label="Documents légaux" style={{ marginBottom: 18 }}>
        {LEGAL_DOCS.map(([k, label]) => (
          <a key={k} className={`chip ${k === current ? 'on' : ''}`} href={href('legal', k)} aria-current={k === current ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </div>
      <h1>{TITLES[current]}</h1>
      {legal && <p className="small faint">Version du {new Date(legal.version).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
      {legal && legal.missing.length > 0 && (
        <div className="banner warn">
          <div>
            <strong>Informations de l’éditeur à compléter</strong>
            Certaines mentions obligatoires ne sont pas encore renseignées sur ce serveur ({legal.missing.join(', ')}). Elles doivent l’être avant toute vente.
          </div>
        </div>
      )}
      {body}
    </article>
  );
}
