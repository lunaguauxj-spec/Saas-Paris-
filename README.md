# SportIQ — Probability Engine

SportIQ analyse les données sportives réelles, les croise et les transforme en **probabilités chiffrées, expliquées et calibrées** pour le football, le tennis, le basketball et le hockey.

Toutes les probabilités viennent de **modèles statistiques** : GLM pénalisés, Dixon-Coles, chaînes de Markov, lois normales et binomiales négatives, copules. **Aucune n'est générée par un LLM.** SportIQ AI interprète et explique les sorties du moteur, et chaque pourcentage qu'elle cite est vérifié automatiquement.

> **Règle absolue.** SportIQ n'invente ni statistique, ni probabilité, ni cote, ni blessure, ni composition. Sans données suffisantes, l'interface affiche : « Probabilité indisponible — données insuffisantes pour une estimation fiable. »

## Démarrage rapide

```bash
npm install
npm run build                      # interface web (apps/web/dist)
npm start                          # API + interface sur http://localhost:8787
```

En développement : `npm run dev:api` (port 8787) et `npm run dev:web` (Vite, port 5173, proxy `/api`).

**Mise en ligne** : image Docker unique et Blueprint Render prêts à l'emploi, voir [`docs/DEPLOY.md`](docs/DEPLOY.md).

### Importer des données réelles

```bash
# Football : Football-Data.co.uk (résultats, stats, cotes historiques) + matchs à venir
npm run cli -w @sportiq/api -- fetch football-data E0 2425
npm run cli -w @sportiq/api -- fetch fixtures
# Tennis : fichiers Jeff Sackmann (licence non commerciale, voir plus bas)
npm run cli -w @sportiq/api -- import sackmann atp_matches_2025.csv
# Hockey : API publique LNH (scores + feuilles de match)
npm run cli -w @sportiq/api -- fetch nhl 2025-10-07 2025-11-30
# Cotes réelles : The Odds API (ODDS_API_KEY requis)
ODDS_API_KEY=… npm run cli -w @sportiq/api -- fetch odds soccer_epl
# Tout sport (basket, absences, compositions, résultats…) : lot JSON canonique
npm run cli -w @sportiq/api -- import json lot.json
# Backtest walk-forward et calibration historique
npm run cli -w @sportiq/api -- backtest football "Premier League"
```

Le format JSON canonique est décrit dans [`docs/DATA_FORMAT.md`](docs/DATA_FORMAT.md). L'import HTTP (`POST /api/admin/import/:format`) est protégé par `SPORTIQ_ADMIN_TOKEN`.

### Données de démonstration (synthétiques)

```bash
npm run cli -w @sportiq/api -- seed:synthetic --i-understand
```

Ces données sont générées par des modèles connus et ne servent qu'à tester. Elles sont **étiquetées partout** : bandeau permanent, risque « Données synthétiques » sur chaque estimation, mention dans les réponses de l'IA. Elles **ne sont jamais enregistrées** dans le registre de calibration.

## Ce que fait le moteur

| Étape | Mise en œuvre |
|---|---|
| 1–5 Collecte, qualité, fraîcheur, données manquantes, nettoyage | adaptateurs → format canonique ; validation (enregistrements exclus et comptés) ; score qualité 0–100 en 5 composantes ; coupure stricte au coup d'envoi |
| 6–7 Combinaison et modèles | ratings attaque/défense pondérés dans le temps, domicile, repos, absences, forme, H2H rétréci ; un modèle par sport |
| 8 Probabilités | tous les scénarios dérivés du modèle (≈ 270 pour un match de football avec données joueurs) |
| 9 Incertitude | tirages des paramètres selon la loi a posteriori (approximation de Laplace) → intervalle à 90 % |
| 10 Calibration | registre immuable des prévisions pré-match comparées aux résultats ; Brier, log-loss, ECE, diagrammes de fiabilité |
| 11–12 Restitution et facteurs | probabilité, intervalle, qualité, confiance, observations, dates ; facteurs mesurés par ablation (en points de %) |

Pour chaque sport :

- **Football.** Poisson bivarié Dixon-Coles, 1X2, double chance, totaux de 0,5 à 5,5, BTTS, scores exacts, handicaps, mi-temps, mi-temps/fin de match, premier buteur d'équipe, corners, cartons, tirs, et pour les joueurs : buts, doublé, passe décisive, tirs.
- **Tennis.** Markov exact point → jeu → tie-break → set → match : vainqueur, scores en sets, chaque set, tie-breaks, jeux, handicap jeux, breaks, conservation de service, remontées.
- **Basketball.** Loi normale bivariée des scores : victoire, handicap, totaux, totaux par équipe, écarts. Joueurs : points, rebonds, passes, 3 points, combinaisons, double-double et triple-double par copule.
- **Hockey.** Poisson sur 60 min avec prolongation et tirs au but : victoire, temps réglementaire, prolongation, totaux, puck line, tirs. Gardiens : arrêts. Joueurs : buts, points, tirs.

Détails : [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) · architecture : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Offres et quotas

| | Starter | Pro | Lifetime |
|---|---|---|---|
| Prix | 10 €/mois | 19 €/mois | 99 € paiement unique |
| Analyses complètes | **2 par jour** | usage raisonnable : 150/jour | usage raisonnable : 100/jour |
| Probabilités | principales (résultat, double chance, totaux, BTTS, sets, tie-breaks, prolongation) | toutes | toutes |
| Statistiques / H2H / joueurs | essentielles / simplifié / basique | avancées / complet / approfondi | avancées / complet / approfondi |
| Matchups, scénarios personnalisés, comparaison des cotes | — | oui | oui |
| SportIQ AI | 5 messages/jour, 100/mois | 60/jour, 1 000/mois | 15/jour, 300/mois |
| Historique, favoris, alertes | 7 jours, 10, 1 | complet, illimités, 50 | complet, illimités, 20 |

La définition des offres est unique (`apps/api/src/billing/plans.ts`) : la page Tarifs, le tableau comparatif et les contrôles d'accès en dérivent.

**Tout est vérifié côté serveur.** L'offre, les droits, le quota restant et la consommation des crédits sont calculés par l'API à chaque requête ; le frontend ne fait qu'afficher. Le quota Starter :

- 2 analyses complètes par jour, remise à zéro à **minuit, heure de Paris** ;
- journal `usage_events` en ajout seul (déclencheurs SQLite contre `UPDATE`/`DELETE`), transaction `BEGIN IMMEDIATE` et index unique par (utilisateur, match, jour) : ni rafraîchissement, ni déconnexion, ni plusieurs appareils, ni double clic ne permettent de dépasser ;
- un match déjà analysé reste consultable toute la journée sans nouveau crédit ;
- un crédit n'est consommé qu'après une analyse réussie ; une erreur serveur ou une analyse sans résultat n'en consomme pas ; chaque tentative est journalisée (consommée, refusée, non facturée) ;
- 3e analyse : HTTP 429 et le message « Vous avez utilisé vos 2 analyses gratuites de votre abonnement Starter pour aujourd’hui. », avec l'invitation à passer à Pro.

## Paiement (Stripe)

Sans configuration Stripe, **aucun paiement n'est simulé** : les boutons de paiement sont désactivés avec une explication et l'API répond `503 billing_not_configured`.

1. Dans Stripe, créer trois prix : Starter **10,00 EUR récurrent mensuel**, Pro **19,00 EUR récurrent mensuel**, Lifetime **99,00 EUR paiement unique**.
2. Renseigner `STRIPE_SECRET_KEY`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_LIFETIME` et `APP_URL`.
3. Créer un endpoint webhook vers `{APP_URL}/api/billing/webhook` avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded` ; copier son secret dans `STRIPE_WEBHOOK_SECRET`.
4. Activer le portail client Stripe (moyens de paiement, factures, annulation).

Au démarrage puis avant chaque paiement, le serveur vérifie que chaque prix Stripe correspond exactement au tarif affiché (montant, devise, mensuel ou unique). En cas d'écart, le paiement est bloqué (`503 billing_price_mismatch`) : un client ne peut pas être débité d'un autre montant que celui annoncé.

L'accès n'est accordé que par des événements Stripe **signés** (traités une seule fois) ou par la vérification serveur de la session Checkout au retour du paiement. Gestion couverte : abonnement, paiement unique Lifetime avec facture, upgrade/downgrade au prorata, annulation en fin de période et reprise, échec de paiement (notification), impayé définitif (accès retiré), remboursement Lifetime (accès retiré), historique des paiements et factures, portail client.

Attribution manuelle d'une offre (support, partenaires) — tracée, sans paiement. En ligne : variable `SPORTIQ_GRANT_PLANS` ou route `POST /api/admin/grant-plan` (voir [`docs/DEPLOY.md`](docs/DEPLOY.md)). En local :

```bash
SPORTIQ_NEW_PASSWORD=… npm run cli -w @sportiq/api -- create-user client@exemple.fr "Nom"
npm run cli -w @sportiq/api -- grant-plan client@exemple.fr pro --days 30 --reason "geste commercial"
npm run cli -w @sportiq/api -- user-info client@exemple.fr
```

## Conformité : comptes, données, vente en ligne

- **Mot de passe oublié** : lien à usage unique valable 1 heure (seule son empreinte est stockée), 3 demandes par adresse et 10 par IP par heure, même réponse que le compte existe ou non, toutes les sessions fermées après le changement, e-mail d'alerte. Envoi par Brevo (`BREVO_API_KEY`, `MAIL_FROM`) ; sans configuration, l'API répond `503 email_not_configured` et renvoie vers le support.
- **Export des données** (`GET /api/me/export`) et **suppression du compte** (`POST /api/me/delete`, mot de passe + « SUPPRIMER ») depuis Paramètres → Sécurité. L'abonnement Stripe actif est résilié immédiatement avant l'effacement ; si c'est impossible, rien n'est supprimé. Les données personnelles sont effacées et le compte pseudonymisé ; les paiements, les preuves de consentement et le journal des quotas sont conservés sans nom ni e-mail.
- **Consentements** : l'inscription exige l'acceptation (18 ans ou plus, CGU, CGV, confidentialité) et chaque paiement exige la demande d'accès immédiat avec renonciation au droit de rétractation (article L221-28 du Code de la consommation). Le texte exact, la version et la date sont enregistrés dans une table immuable ; la déclaration est rappelée dans l'e-mail de confirmation de commande, envoyé une seule fois par paiement.
- **Pages légales** : mentions légales, CGU, CGV, confidentialité, cookies (`#/legal/...`). Les informations de l'éditeur viennent des variables `LEGAL_*` ; toute mention obligatoire manquante est affichée « à compléter ». Ces textes sont un point de départ à faire valider par un juriste.
- **Jeu responsable** : message Joueurs Info Service (09 74 75 13 13) en pied de page et à côté de la comparaison avec les cotes.
- **Purge automatique** : tentatives de connexion après 30 jours, liens de réinitialisation expirés, sessions expirées.

## Sécurité des comptes

Mots de passe hachés par scrypt ; jetons de session aléatoires stockés hachés, cookie `HttpOnly`, `SameSite=Lax` (et `Secure` si `APP_URL` est en https), expiration à 30 jours ; limitation des tentatives de connexion ; protection CSRF par contrôle d'origine et JSON obligatoire sur les requêtes qui modifient des données.

## Garanties d'intégrité

- **Registre immuable.** Des déclencheurs SQLite interdisent `UPDATE` et `DELETE` sur les prévisions. Une prévision pré-match ne peut pas être insérée après le coup d'envoi. Une chaîne de hachage SHA-256 se vérifie par `GET /api/ledger/verify` ou par `cli verify-ledger`. Les prévisions erronées restent visibles.
- **Pas de fuite temporelle.** Le moteur ne reçoit que les données antérieures au début de l'événement.
- **Cotes.** Elles proviennent uniquement d'une source connectée. Sans source, l'interface l'indique. Un écart avec le marché n'est jamais présenté comme un profit garanti.
- **SportIQ AI.** Claude (`claude-opus-5-5`) répond par appels d'outils au moteur. Un contrôle d'ancrage compare chaque pourcentage de la réponse aux sorties d'outils. En cas d'écart, Claude est relancé une fois ; si l'écart persiste, la réponse est marquée « valeurs non vérifiées ». Sans `ANTHROPIC_API_KEY`, un mode déterministe répond par gabarits à partir du moteur.

## Tests

```bash
npm test          # 110 tests : moteur, API, comptes, quotas, Stripe, conformité, registre, adaptateurs, IA, déploiement
npm run typecheck
```

Les tests vérifient notamment :

- la récupération des paramètres simulés par chaque modèle ;
- la concordance du Markov tennis avec une simulation point par point ;
- la calibration d'un backtest walk-forward (ECE < 5 %, Brier skill > 0) ;
- l'immuabilité du registre et le cycle complet prévision → résultat → calibration ;
- la boucle d'outils de Claude et la relance d'ancrage, avec un client simulé ;
- le quota Starter : 2 analyses, 3e refusée, requêtes simultanées, multi-sessions, réanalyse gratuite du même match, erreur serveur non facturée, remise à zéro à minuit heure de Paris ;
- les droits par offre (probabilités, statistiques, H2H, matchups, IA, alertes) et l'impossibilité de changer d'offre depuis le client ;
- Stripe avec un double de test et de vraies signatures de webhook : checkout, abonnement, upgrade/downgrade, annulation/reprise, impayé, Lifetime, remboursement, idempotence, prix non conforme bloqué.

## Configuration

Voir [`.env.example`](.env.example) : `PORT`, `APP_URL`, `ALLOWED_ORIGINS`, `SPORTIQ_DB`, `SPORTIQ_ADMIN_TOKEN`, `SPORTIQ_SCHEDULER`, `SUPPORT_EMAIL`, `TRUST_PROXY`, `SPORTIQ_DEMO_DATA`, `SPORTIQ_GRANT_PLANS`, `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_FROM_NAME`, `LEGAL_*`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_LIFETIME`, `ANTHROPIC_API_KEY`, `SPORTIQ_AI_MODEL`, `SPORTIQ_AI_EFFORT`, `ODDS_API_KEY`.

## Licences des sources

- **Football-Data.co.uk** : vérifier les conditions d'usage commercial du site.
- **Jeff Sackmann (tennis)** : licence **CC BY-NC-SA 4.0, non commerciale**. Un SaaS payant doit passer par un fournisseur licencié.
- **API LNH** : vérifier les conditions de la LNH.
- **The Odds API** : abonnement requis.

## Limites connues

- Les adaptateurs HTTP (LNH, The Odds API, Football-Data) n'ont pas pu être exécutés contre les services réels dans l'environnement de développement, dont le réseau était restreint. Ils analysent les réponses de façon défensive (un champ absent n'est jamais complété) et doivent être validés au premier import réel.
- Aucune source temps réel (scores en direct, compositions officielles, blessures) n'est branchée par défaut. Le moteur sait exploiter ces données dès qu'un adaptateur les fournit (format canonique).
- Stripe et Claude n'ont pas pu être appelés réellement depuis l'environnement de développement (réseau restreint, pas de clés) : la logique est testée avec des doubles de test, la première mise en production doit passer par le mode test de Stripe.
- Les e-mails transactionnels passent par Brevo ; l'appel à l'API Brevo n'a pas pu être exécuté depuis l'environnement de développement (testé avec un double). Les notifications d'alertes restent internes à l'application.
- Basket : le rythme (pace) est capté implicitement par les ratings ; les prolongations sont incluses dans les scores historiques.
