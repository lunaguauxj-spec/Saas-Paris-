---
name: testing-pub-27
description: Structure de référence pour tous les testings de pubs (TikTok Ads, Meta Ads) - 1 campagne CBO, 3 avatars, 3 angles par avatar, 3 hooks par angle, soit 27 vidéos. À utiliser dès qu'on prépare, lance, nomme ou analyse un testing de pubs ou de créas, qu'on demande des hooks, des angles ou des avatars pour un produit, ou une série de vidéos publicitaires à tester.
---

# Un bon testing : 3 × 3 × 3 = 27 vidéos

Schéma d'origine : `references/un-bon-testing.jpg`.

| Niveau du schéma | Dans le gestionnaire de pubs | Nombre |
|---|---|---|
| CBO | 1 campagne, budget au niveau de la campagne | 1 |
| Avatar | 1 groupe d'annonces par avatar | 3 |
| Angle | 3 angles par avatar, repérés dans le nom des annonces | 9 |
| Hook | 1 vidéo par hook | 27 |

Le schéma ne nomme pas les groupes d'annonces : « 1 avatar = 1 groupe » est notre lecture
(les flèches partent du CBO vers les avatars). Si l'utilisateur dit autre chose, le suivre et
corriger ce fichier.

## Définitions
- **Avatar** : un type d'acheteur, avec sa situation et son besoin. Pas seulement un âge ou un sexe.
- **Angle** : la raison d'acheter mise en avant pour cet avatar. Trois raisons vraiment différentes,
  pas trois formulations de la même. Les angles peuvent changer d'un avatar à l'autre.
- **Hook** : les premières secondes (image et texte). Dans un même angle, seul le hook change ;
  le corps et la fin restent identiques, sinon on ne sait pas ce qui a fait la différence.

Production : 9 corps de vidéo (un par angle) et 27 ouvertures.

## Déroulé
1. Fixer un seul produit ou une seule offre pour tout le testing. Vérifier prix, stock et offres
   dans la boutique ; ne rien inventer (ni avis, ni chiffres, ni promesses).
2. Écrire la matrice complète des 27 lignes et la faire valider avant de produire :
   `nom | avatar | angle | hook (texte à l'écran) | hook (image) | corps | fin`.
3. Produire les vidéos. Pour ODELE, partir de `odele-pubs/` (1080×1920, rendu par script).
4. Nommer chaque vidéo et chaque annonce `PRODUIT_A1_ANG1_H1` … `PRODUIT_A3_ANG3_H3`.
5. Créer la campagne en pause. Budget, dates, pays et activation : demander l'accord explicite
   de l'utilisateur, car cela dépense son argent.

## Lire les résultats
Comparer dans l'ordre avatar, puis angle, puis hook, en additionnant les vidéos de chaque niveau.
- Avatar et angle : coût par achat (à défaut, par ajout au panier).
- Hook : part des spectateurs encore là après 2 à 3 secondes, entre hooks du même angle.
- Un CBO répartit le budget inégalement : une vidéo presque pas diffusée n'est pas perdante,
  elle n'est pas testée. Le signaler au lieu de conclure.

Testing suivant : garder l'avatar et l'angle gagnants, renouveler le reste, toujours en 3 × 3 × 3.

Si l'utilisateur n'a pas de quoi produire ou financer 27 vidéos, le dire et lui proposer de
réduire ; ne pas livrer moins de 27 sans l'annoncer.
