# Architecture

```
packages/engine   @sportiq/engine — moteur pur, sans dépendance d'exécution
apps/api          @sportiq/api    — ingestion, stockage, registre, calibration, SportIQ AI, HTTP
apps/web          @sportiq/web    — interface React (Vite)
```

## Flux d'une analyse

```
Sources (CSV, API, JSON)
   │  adaptateurs  apps/api/src/ingest/*  →  format canonique IngestPayload
   ▼
SQLite (node:sqlite)  apps/api/src/db.ts
   │  Repository.bundle(eventId, asOf)  — toutes les données réelles pertinentes, coupées au coup d'envoi
   ▼
ProbabilityEngine.prepare(bundle)       packages/engine/src/engine.ts
   │  validation → qualité/fraîcheur/manquants → ajustement du modèle du sport
   ▼
ProbabilityEngine.analyze / estimate / explain
   │  probabilités (point) + intervalles (tirages a posteriori) + facteurs (ablation) + risques
   ▼
SportIQService                          apps/api/src/service.ts
   │  cache · registre pré-match immuable · calibration · comparaison des cotes
   ▼
HTTP /api/*  →  Interface web  ·  SportIQ AI (outils = sorties du moteur)
```

## Moteur (`packages/engine`)

| Dossier | Rôle |
|---|---|
| `core/types.ts` | Types du domaine : `EventDataBundle` en entrée, `EventAnalysis` et `ProbabilityEstimate` en sortie |
| `math/` | Fonctions spéciales, distributions (Poisson, binomiale négative, binomiale, convolution), RNG déterministe, Cholesky |
| `fit/glm.ts` | GLM de ratings pénalisé (Poisson / binomial / gaussien), Newton-IRLS, covariance de Laplace, Bayes empirique ; variante par blocs pour un grand nombre d'entités |
| `fit/teamRatings.ts` | Ratings d'équipes pondérés dans le temps, moments du couple de prédicteurs |
| `fit/dixonColes.ts` | Estimation de ρ |
| `data/` | Validation, normalisation, score qualité, fenêtres 5/10/20, repos, H2H |
| `models/<sport>/` | Un `ProbabilityModel` par sport + son `prepare*Sport` (attentes de données) |
| `models/players.ts` | Contexte joueur : minutes attendues, statut, forme |
| `calibration/` | Résolution des scénarios, métriques, backtests walk-forward |
| `odds/` | Probabilités implicites, dévigorisation, comparaison |
| `synthetic/` | Générateurs étiquetés pour les tests |

### Interface `ProbabilityModel`

Chaque modèle expose :

- `point()` et `sample(rng)` : l'état latent du match (taux de buts, probabilités de point, moyennes…) ;
- `probability(latent, spec)` : la probabilité d'un scénario pour un état latent donné ;
- `check(spec)` : la calculabilité du scénario, sa qualité et ses risques ;
- `components` : les composantes neutralisables (ablation).

Le moteur se charge du reste, de façon générique : intervalles, facteurs, confiance et refus explicites.

**Ajouter un marché** : implémenter `probability`, `describe` et `check` pour le nouveau `market`, puis l'ajouter à `defaultScenarios`.

**Ajouter un sport** : écrire un nouveau `ProbabilityModel` et sa fonction `prepare`, puis brancher le sport dans `prepareSport`.

**Ajouter une source** : écrire un adaptateur qui produit un `IngestPayload`. Le moteur n'est pas modifié.

## API (`apps/api`)

- `db.ts` : schéma. Déclencheurs d'immuabilité sur `predictions` et d'ajout seul sur `results` ; tables de backtest séparées.
- `repository.ts` : accès aux données, assemblage du bundle, registre (chaîne de hachage, vérification, dédoublonnage par empreinte d'entrées).
- `service.ts` : cache des analyses (invalidé si les données changent), enregistrement pré-match, calibration (dernier instantané avant le coup d'envoi), backtests, cotes.
- `ai/` : outils, boucle Claude, contrôle d'ancrage, mode déterministe.
- `http/server.ts` : routes REST et fichiers statiques.

### Routes

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/meta` | version, sources, compteurs, état de l'IA, des cotes et du registre |
| GET | `/api/events` | liste filtrable (sport, statut, dates, recherche) |
| GET | `/api/events/:id/analysis` | analyse complète (`?refresh=1`) |
| POST | `/api/events/:id/scenarios` | scénarios personnalisés `{specs: ScenarioSpec[]}` |
| POST | `/api/events/:id/explain` | « Pourquoi X % ? » `{spec}` |
| GET | `/api/events/:id/odds` | comparaison avec les cotes réelles |
| GET | `/api/events/:id/history` | instantanés du registre et résultat |
| GET | `/api/calibration` | `kind=prematch|backtest`, `sport`, `market` |
| GET | `/api/ledger/verify` | intégrité de la chaîne de hachage |
| POST | `/api/chat` | SportIQ AI `{messages, eventId?}` |
| POST | `/api/admin/import/:format` | `football-data`, `sackmann`, `json` (en-tête `x-admin-token`) |
| POST | `/api/admin/backtest` | `{sport, competition, limit?, warmup?}` |
