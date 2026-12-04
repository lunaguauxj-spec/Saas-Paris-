# DA Saint-Valentin : « Le portant de la Saint-Valentin » (février 2027)

Maquette, puis thème non publié « ODELE — Saint-Valentin (portant) » (voir plus bas). Le site en ligne n'a pas changé.

## Idée

- On garde la DA actuelle (skill `da-couleurs-scroll`) : le fond et l'encre prennent la couleur du coloris choisi.
- Inspiration (technique seulement, ni textes ni logo repris) : une boutique présentée comme un portant de vêtements, vue dans une vidéo TikTok envoyée par l'utilisatrice.
- Les articles pendent à une barre en laiton : les sacs par leur anse, portefeuilles, coques et minaudières par un ruban rouge. Ils se balancent doucement et suivent le mouvement quand on fait glisser le portant.
- On touche un article : il vient seul au centre, sur un crochet. Des étiquettes suspendues à droite (une par coloris) changent le coloris, le mot géant et la couleur de la page. Flèches pour passer à l'article suivant, « Retour au portant » pour revenir.
- Bandeau défilant en bas : « Saint-Valentin ✦ Dis-le avec un sac ✦ Livraison express offerte ✦ Une coque offerte pour chaque sac ».

## Couleurs

| Rôle | Fond | Encre |
|---|---|---|
| Portant (accueil) | `#FBE9E6` | `#8E1B24` |
| Rouge | `#F4D7D8` | `#7E1B1E` |
| Rose | `#F4D7DE` | `#7E1B34` |
| Bordeaux | `#F4D7DB` | `#7E1B28` |
| Crème | `#EFE8DC` | `#5B4A2A` |
| Noir | `#E8E5E0` | `#141210` |
| Laiton (portant, crochets) | `#C9A866` | |
| Ruban | `#B3122B` | |

Les autres coloris ont un fond et une encre calculés à partir de leur couleur (même teinte, contraste d'au moins 7:1).

## Typographies

Celles de la boutique : Bodoni Moda italique (mots géants), Bodoni Moda (noms, prix), Inter (textes, boutons, bandeau).

## Phrases

« Dis-le avec un sac. », « Le portant de la Saint-Valentin », « Choisir mon cadeau », « Je l'offre ». Mots géants : Amour, puis le nom du coloris.

## Offres affichées

Uniquement celles déjà en place : livraison express offerte, une coque offerte pour chaque sac, −5 % dès 2 articles et −10 % dès 3, retours 14 jours.

## Calendrier (estimations à confirmer avec EPROLO)

- Mi-janvier : la boutique passe en DA Saint-Valentin.
- Vers le 25 janvier : dernière commande conseillée avec la livraison actuelle (7 à 12 jours ouvrés après expédition).
- Vers le 1er février : dernière commande avec YUN Express (3 à 6 jours ouvrés).
- Samedi 6 février 2027 : Nouvel An chinois. Congés annoncés du 5 au 11 ou 13 février selon les sources : plus d'expéditions depuis la Chine.
- Dimanche 14 février : Saint-Valentin.
- Avec un petit stock en France : ventes possibles jusqu'au 10 février environ (Colissimo ou Mondial Relay).

## Fichiers de la maquette (dossier de travail)

- Vidéo du portant (20 s, format TikTok), 8 écrans, planche de DA.
- Prototype HTML piloté par le temps : `portant.html` + `rail.json` (produits, coloris, fonds et encres).

## Thème « ODELE — Saint-Valentin (portant) » (décembre 2026)

Copie **non publiée** du thème en ligne (id 203065819480). Rien n'est publié sans un « oui » explicite.
Aperçu : https://5vb76w-8n.myshopify.com/?preview_theme_id=203065819480 (ajouter `&portant=3` pour ouvrir directement le 3e article).

Ce qui change par rapport au thème en ligne :

- Accueil : nouvelle section « Le portant » en premier, avec les 9 articles ci-dessous. La section
  « Couleurs au défilement », les reels des anciens produits et le pop-up Noël (NOEL26) sont désactivés
  (pas supprimés : on peut les réactiver dans l'éditeur). Les catégories restent.
- Couleur de base de toute la boutique : rose `#FBE9E6` et encre `#8E1B24`.
- Intro 3D ODELE, tuiles des catégories et pied de page : nouvelles photos détourées (Lune, Bicolore,
  Coque dragonne, Coque chaîne, Minaudière, Dôme, Clouté). Lettres de l'intro en Rouge, Rose, Bordeaux.
- Fiche produit : le compte à rebours « Noël » est remplacé par « Saint-Valentin » (14/02/2027) mais
  laissé **désactivé** : le calcul ne tient pas compte du Nouvel An chinois. À activer seulement quand
  EPROLO a confirmé les délais.
- Les teintes par coloris reconnaissent aussi les noms anglais qui arrivent avec l'import EPROLO
  (Black, Red, Wine red, Pink, Brown, Ivory…) et l'option « Color ».
- 36 photos détourées dans Contenu > Fichiers (`odele-portant-<article>-<coloris>.webp`).

Articles du portant (ordre, prix de secours, valeur de l'option chez EPROLO) :

| # | Article | Prix | Coloris → valeur à l'import |
|---|---|---|---|
| 1 | Le Dôme | 45,90 € | Bordeaux → Wine red |
| 2 | La Demi-Lune | 50,90 € | Ivoire → Ivory, Chocolat → Brown, Noir → Black |
| 3 | La Lune | 87,90 € | Rouge → Red, Noir → Black, Blanc cassé → Off-White, Abricot → Apricot, Café → Coffee, Chocolat → Chocolate |
| 4 | La Coque dragonne | 26,90 € | Rose → Pink, Bordeaux → Burgundy, Blanc → White, Abricot → Apricot, Chocolat → Dark Brown, Noir → Black |
| 5 | Le Sac à anse | 44,90 € | Rouge → C, Noir → A, Crème → D |
| 6 | La Minaudière dorée | 44,90 € | Or → Gold, Argent → Silver |
| 7 | Le Bicolore | 24,90 € | Rose & bordeaux → Red, Bordeaux & orange → Milk Tea, Vert & noir → Black, Jaune & caramel → Brown |
| 8 | La Coque chaîne | 27,90 € | Rose/Lilas/Blanc/Noir/Cognac/Gris → « Pink/Purple/White/Black/Brown/Gray (with metal chain) » |
| 9 | Le Clouté | 28,90 € | Corail → Dk Pink, Noir → Black, Bleu ciel → Blue, Sauge → Green, Jaune → Yellow |

Pour finir avant de publier :

1. Importer les 9 produits depuis EPROLO (pas à la main : sinon les commandes ne partent pas chez le fournisseur).
2. Dans l'éditeur du thème, ouvrir chaque article du portant : s'il affiche encore « Produit pas encore
   importé », choisir le produit dans le sélecteur (le handle a pu changer à l'import, surtout la coque dragonne).
3. Vérifier les prix de vente dans Shopify (le portant affiche le vrai prix de la variante) et retirer
   les prix barrés qu'EPROLO aurait ajoutés.
4. Ajouter les nouveaux produits aux collections Sacs, Portefeuilles et Coques.
5. Relancer la vérification : `node .claude/skills/da-portant/scripts/verifier-portant.cjs "<aperçu>" 3`.
6. Publier mi-janvier, quand le « oui » est donné.

Skill réutilisable : `.claude/skills/da-portant/` (section de référence, calcul des teintes,
générateur de blocs, script de vérification).
