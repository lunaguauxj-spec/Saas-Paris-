# Méthodologie du SportIQ Probability Engine

## Principes

1. Les probabilités sortent de modèles statistiques ajustés sur des données réelles. L'IA conversationnelle n'en calcule aucune.
2. Chaque estimation porte sa probabilité, un intervalle d'incertitude à 90 %, la qualité des données, la confiance du modèle, le nombre d'observations, les dates de calcul et des données, la méthode, les facteurs et les risques.
3. Si les données ou le modèle sont insuffisants, la probabilité n'est pas affichée.

Les seuils de refus par défaut sont :

- historique trop court (par exemple moins de 6 matchs par équipe et 50 dans la compétition au football) ;
- qualité des données inférieure à 30/100 ;
- intervalle d'incertitude plus large que 45 points ;
- joueur absent ou temps de jeu insuffisant.

## Qualité des données (0–100)

| Composante | Poids | Mesure |
|---|---|---|
| Complétude | 25 % | familles de données attendues pour le sport (résultats, mi-temps, stats, joueurs, absences, compositions, arbitre, cotes…), pondérées par importance |
| Fraîcheur | 20 % | ancienneté du dernier match de chaque participant (100 jusqu'à 21 jours, 0 à 240 jours) |
| Échantillon | 30 % | `√(n / cible)` pour le participant le moins documenté |
| Cohérence | 10 % | part d'enregistrements exclus (scores négatifs, mi-temps > score final, doublons, tirs cadrés > tirs…) |
| Sources | 15 % | fiabilité déclarée des sources utilisées |

La qualité propre à un marché combine la qualité globale avec la couverture de la statistique concernée (par exemple, les corners).

## Ajustement des ratings

On utilise un GLM `η = μ + h·domicile + attaque[i] + défense[j] + β·x`. Les liens sont canoniques : log pour Poisson, logit pour binomial, identité pour gaussien.

- **Pondération temporelle.** Le poids d'un match est `0,5^(âge / demi-vie)`. La demi-vie vaut 180 jours au football, 365 au tennis, 120 au basket et 150 au hockey.
- **Pénalisation ridge.** Elle revient à un a priori gaussien. Ses écarts-types sont estimés par Bayes empirique, avec des itérations de type EM.
- **Covariance a posteriori.** Elle est approchée par l'inverse de la Hessienne (approximation de Laplace). Pour le tennis, qui compte des centaines de joueurs, l'ajustement se fait par blocs et la covariance est diagonale.
- **Forme récente.** C'est l'écart entre les ratings à demi-vie normale et les ratings à demi-vie longue (730 jours au football). Cet écart sert d'explication ; l'indice de forme sur 100 est le rang centile de la force à demi-vie courte.

## Modèles

### Football

- **Score final.** Poisson indépendants sur les taux du GLM, avec la correction de Dixon & Coles (1997) pour les scores 0-0, 1-0, 0-1 et 1-1. ρ est estimé par maximum de vraisemblance.
- **Mi-temps.** Part des buts en 1re période selon une loi Beta a posteriori (a priori 45 %, poids 200 buts). Les deux mi-temps sont modélisées comme des processus de Poisson indépendants.
- **Premier but.** P(aucun but) est lue dans la matrice ; le reste se répartit selon le rapport des taux.
- **Corners, cartons, tirs.** Chaque statistique a son GLM « obtenus × concédés ». Si la dispersion de Pearson dépasse 1, on passe à une binomiale négative ; le total s'obtient par convolution.
- **Repos.** Covariable estimée : jours de repos bornés entre 2 et 7, centrés sur 5.
- **Absences.** Ajustement structurel : part offensive du joueur × implication récente × (1 − 50 % compensés par le remplaçant). Il est signalé comme hypothèse.
- **H2H.** Résidu de buts sur 5 ans, fortement rétréci (pseudo-effectif de 80 buts).
- **Joueurs.** `λ = buts attendus de l'équipe × part du joueur × minutes/90`. La part suit une loi Beta, avec un a priori par poste. On utilise l'xG s'il couvre au moins 70 % des matchs. Les tirs suivent une loi Gamma-Poisson combinée à une binomiale négative.
- **Direct.** Les buts restants suivent une loi de Poisson au prorata du temps restant, décalée du score courant. Seuls les marchés de score sont recalculés en direct.

### Tennis

- **Probabilité de point au service.** GLM binomial (service du serveur, faiblesse au retour du relanceur), pondéré par l'ancienneté et la similarité des surfaces. Par exemple, la similarité dur ↔ terre battue vaut 0,35. C'est une généralisation, corrigée de la force des adversaires, de Barnett & Clarke (2005).
- **Glicko-1.** Un rating global et un rating par surface, combinés 50/50, chacun avec son écart-type.
- **Calage.** La probabilité de victoire cible est `0,5 × Glicko + 0,5 × Markov`. On applique ensuite un décalage ±δ en logit aux deux probabilités de point, ce qui conserve la dominance au service totale.
- **Propagation exacte.** Jeu (formule fermée), tie-break à 7 ou 10 points, set (avec suivi des breaks), match. Le premier serveur est inconnu : on fait la moyenne des deux cas. Les règles de tie-break se configurent par événement.
- **Repli.** Sans statistiques de service, seule la victoire est estimée, par le Glicko.

### Basketball

- **Points.** Régression ridge pondérée : attaque, défense, domicile, back-to-back. On estime l'écart-type résiduel σ et la corrélation ρ des scores d'un même match.
- **Marge.** Loi normale discrétisée sur les entiers non nuls (la prolongation départage toujours). Le total suit une loi normale avec correction de continuité.
- **Joueurs.** Taux par minute a posteriori (loi Gamma, a priori de la ligue sur 120 minutes) × minutes attendues × contexte : rapport entre les points attendus de l'équipe et sa moyenne, et rythme. La variance vaut `φ × moyenne + taux² × variance des minutes`, avec φ la dispersion de Pearson regroupée.
- **Double-double, triple-double et combinaisons.** Copule gaussienne, avec des corrélations estimées sur les matchs du joueur puis rétrécies. Les nombres aléatoires communs stabilisent les intervalles.

### Hockey

- **Temps réglementaire.** GLM de Poisson. Un match prolongé est ramené à son score réglementaire.
- **Égalité.** Part décidée en prolongation selon une loi Beta (a priori 62 %). Le vainqueur de la prolongation est tiré selon `λ_d / (λ_d + λ_e)`, les tirs au but à 50/50. En séries, la prolongation dure jusqu'au but.
- **Tirs et gardiens.** Les tirs suivent une binomiale négative. Les arrêts d'un gardien s'obtiennent par les tirs adverses × une binomiale de paramètre % d'arrêts (loi Beta, a priori 90,5 %). Le titulaire est celui de la composition officielle, sinon le plus utilisé récemment.
- **Joueurs.** Part des buts ou des points de l'équipe × temps de glace.

## Incertitude

L'intervalle affiché reflète **l'incertitude sur les paramètres du modèle**. On tire S jeux de paramètres (de 120 à 200) selon la loi a posteriori approchée : taux d'équipes, parts des joueurs, ρ, part de 1re mi-temps, Glicko. On calcule la probabilité pour chaque tirage et on prend les quantiles à 5 % et 95 %.

La graine est déterministe, dérivée de l'événement, de la date et du modèle : un même calcul donne donc le même intervalle. L'intervalle ne couvre pas l'erreur de spécification du modèle, d'où la calibration historique.

## Facteurs explicatifs

Les prédicteurs linéaires sont décomposés en composantes additives :

- domicile ;
- attaque et défense de fond de chaque équipe ;
- forme récente ;
- repos ;
- absences ;
- H2H ;
- composantes propres au sport (spécificité de surface, calage Glicko, contribution individuelle…).

Pour chaque scénario, on neutralise une composante (remplacée par la moyenne de la compétition ou par l'absence d'effet) et on recalcule la probabilité. L'écart, en points de pourcentage, mesure l'influence de la composante. Ces écarts ne s'additionnent pas forcément au total, car les modèles ne sont pas linéaires.

## Confiance du modèle

Le score part de la qualité des données du marché. On retranche une pénalité selon la largeur de l'intervalle. Une prime ou une pénalité s'ajoute selon l'erreur de calibration historique (ECE) du couple (sport, marché, modèle), dès que 100 prévisions résolues au moins existent. Les niveaux sont : élevée (≥ 70), moyenne (≥ 45), faible.

## Calibration

- **Registre.** Chaque analyse pré-match est enregistrée : un instantané par jeu d'entrées distinct. Les déclencheurs interdisent toute modification et toute suppression, et la chaîne de hachage rend une altération détectable. Les données synthétiques sont exclues.
- **Évaluation.** Pour chaque (événement, scénario), on retient le dernier instantané avant le coup d'envoi et on le résout avec le résultat. Un push ou un match annulé donne `null` et est exclu.
- **Métriques.** Brier, Brier skill score (référence : fréquence observée), log-loss, ECE, MCE, finesse. On trace des diagrammes de fiabilité par tranches de 10 %, avec des intervalles de Wilson à 90 %. Les résultats se déclinent par sport, catégorie de marché, marché et modèle.
- **Backtests walk-forward.** Pour chaque match historique, le modèle est réajusté avec les seules données antérieures. Les résultats sont stockés à part, sous l'étiquette « backtest ». Quand des cotes historiques existent (Football-Data), le Brier du marché sans marge sert de référence.

## Cotes

- **Probabilités implicites.** `1/cote`. La marge vaut `Σ 1/cote − 1`.
- **Dévigorisation.** Méthode multiplicative par défaut ; les méthodes puissance et Shin sont aussi disponibles.
- **Écart.** On compare SportIQ à la probabilité sans marge, en précisant si cette dernière tombe dans l'intervalle de SportIQ. On calcule aussi un consensus : la médiane des bookmakers dont les cotes sont à jour.
- **Péremption.** Une cote de plus de 180 minutes est signalée comme périmée.
- **Absence de cotes.** Sans source connectée, aucune comparaison n'est faite.

## Références

- Dixon, M. J. & Coles, S. G. (1997). *Modelling association football scores and inefficiencies in the football betting market.*
- Maher, M. J. (1982). *Modelling association football scores.*
- Barnett, T. & Clarke, S. R. (2005). *Combining player statistics to predict outcomes of tennis matches.*
- Newton, P. K. & Keller, J. B. (2005). *Probability of winning at tennis I.*
- Glickman, M. E. (1999). *Parameter estimation in large dynamic paired comparison experiments.*
- Shin, H. S. (1993). *Measuring the incidence of insider trading in a market for state-contingent claims.*
- Brier, G. W. (1950) ; Niculescu-Mizil & Caruana (2005) pour la calibration.
