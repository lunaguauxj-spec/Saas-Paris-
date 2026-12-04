---
name: da-portant
description: Page d'accueil « portant » pour une boutique Shopify (thème Horizon) - les articles détourés pendent à une tringle dorée qu'on fait glisser, se balancent selon la vitesse, et s'ouvrent en vue article où toute la page prend la teinte du coloris choisi sur des étiquettes suspendues, avec ajout au panier sans quitter la page. À utiliser pour une collection événementielle (Saint-Valentin, fête des mères, Noël) ou un lancement de nouveaux produits en maroquinerie, mode ou accessoires, quand on demande « le site en portant », l'effet « vêtements sur cintres » vu sur TikTok, ou une DA où l'on choisit un produit sur un portant. Complète da-couleurs-scroll (même palette par coloris, mêmes images détourées).
---

# Le portant

L'accueil montre une tringle dorée avec tous les articles suspendus (crochet dans l'anse, ou ruban
rouge noué pour les pochettes, portefeuilles et coques). On la fait glisser : les articles se
balancent avec de l'inertie. Un clic décroche l'article : la page entière (fond, en-tête, bandeau)
prend la teinte du coloris, un mot géant (le nom du coloris) passe derrière, et des étiquettes
suspendues à droite changent de coloris. Carte blanche avec nom, prix, pastilles et bouton
« Je l'offre » qui ajoute au panier. Bandeau défilant en bas avec les vraies offres.

Implémentation de référence : `references/odele-portant.liquid`, copie exacte de
`sections/odele-portant.liquid` du thème « ODELE — Saint-Valentin (portant) »
(id 203065819480, boutique Odele, Horizon). Elle repose sur la DA couleurs (variables
`--ocl-bg` et `--ocl-ink` posées sur `<html>`, voir le skill `da-couleurs-scroll`).

## Règles

- Construire sur une **copie non publiée** du thème. Ne jamais publier sans un « oui » explicite de
  l'utilisateur dans la conversation en cours.
- **Ne pas créer de produits à la place de l'utilisateur** quand ils viennent d'un fournisseur
  (EPROLO, CJ…) : il les importe lui-même depuis l'appli, pour que les commandes partent bien chez le
  fournisseur. La section se branche toute seule ensuite (voir « Brancher les produits »).
- Ne rien inventer : le prix affiché vient de la vraie variante dès que le produit existe ; pas de
  prix barré (même si le fournisseur en a mis un), pas de faux avis, pas de fausse rareté.
- Offres du bandeau et de la phrase d'offres : seulement les vraies offres de la boutique.
- Le mot « cuir » est réglementé : ne pas l'écrire pour du similicuir, ni le reprendre d'une fiche
  fournisseur sans preuve.
- Ne pas copier les textes, photos ou logos de la vidéo d'inspiration ; on reprend l'idée.
- `prefers-reduced-motion` : pas de balancement, pas de chute, pas de bandeau qui défile.

## Structure de la section

1. **Scène** : petite ligne (« Saint-Valentin · 14 février »), titre en deux lignes (la 2e en
   italique), mot géant (« Amour ») derrière la tringle, tringle dorée avec embouts, articles
   suspendus (nom et prix dans une pastille sous chacun), flèches ‹ › et « Faites glisser le
   portant », phrase (« Dis-le avec un sac. »), bouton, offres.
2. **Vue article** (même cellule de grille que la scène, fondu enchaîné) : « ← Retour au portant »,
   mini-tringle avec l'article qui se balance, mot géant du coloris, flèches article précédent /
   suivant, tige dorée avec les étiquettes de coloris (une par coloris, la choisie descend),
   carte blanche (nom, prix, « Coloris X · N coloris », 2 pastilles, bouton).
3. **Bandeau** défilant en bas, couleur d'encre de la teinte en cours.

Réglages de section : textes ci-dessus, lien du bouton (vide = ouvre le 1er article), couleurs de
départ (`#FBE9E6` / `#8E1B24` pour la Saint-Valentin), libellés de la vue article et d'accessibilité.

Bloc « article » (12 au plus) : `product` (sélecteur), `handle` (secours), `title` (nom court
affiché), `price` (prix de secours), `hang` (`anse` ou `ruban`), `chip_1`, `chip_2`, puis 6 coloris
au plus : `colour_N_name`, `colour_N_hex` (couleur de l'étiquette, sert aussi à la teinte),
`colour_N_image` (photo détourée), `colour_N_match` (valeur de l'option chez Shopify).

## Brancher les produits (import fournisseur)

- Chaque article cherche d'abord le produit choisi dans le sélecteur, sinon `all_products[handle]`
  avec le handle du fournisseur. Tant que rien n'est trouvé : titre et prix de secours, bouton
  désactivé, note « Bientôt en boutique » (dans l'éditeur : note qui explique quoi régler).
- Variante d'un coloris : option1/2/3 égale à `colour_N_match`, sinon titre de variante qui le
  contient, sinon la variante unique. Les valeurs arrivent en anglais (« Wine red », « Off-White »,
  « Pink (with metal chain) », parfois « A », « C »…) : les relever sur la fiche fournisseur.
- Produit à plusieurs options (coques : couleur + modèle de téléphone) : pas d'ajout direct, le
  bouton devient « Choisir mon modèle » et mène à la fiche sur la bonne variante.
- Après l'import, vérifier dans l'éditeur que chaque article a trouvé son produit. Si le handle a
  changé à l'import, choisir le produit dans le sélecteur.
- `all_products` est limité à 20 handles par page : rester sous 12 articles.

## Palette par coloris

Teinte calculée en JS à partir de `colour_N_hex` (même calcul que `scripts/teinte.py`) :

- neutre (saturation < 0,10 ou clarté > 0,90) : `#E8E5E0`/`#141210` si foncé, sinon `#F1ECE4`/`#3B2F25` ;
- sinon fond = même teinte, clarté 0,90, saturation plafonnée à 0,55 ;
- encre = même teinte, saturation plafonnée à 0,65, clarté qui descend depuis 0,40 jusqu'à un
  contraste ≥ 7:1.

`python3 scripts/teinte.py "#8E1418"` donne fond `#F4D7D8`, encre `#871D20`.

Pour que les fiches produit et les tuiles suivent aussi, le snippet `odele-palette` reconnaît les
noms anglais (black, red, wine, burgundy, pink, brown, coffee, chocolate, apricot, ivory, off-white,
gold, silver, gray, purple, blue, green, yellow, white…) et les snippets lisent l'option
`Couleur`, à défaut `Color`. Le `else` du snippet donne la couleur de base de toute la boutique.

## Images détourées

Même chaîne que `da-couleurs-scroll` : `scripts/detourer.py` de ce skill-là (rembg
`isnet-general-use`), vérification à l'œil (poignées, chaînes, franges), puis envoi dans
**Contenu > Fichiers** (`stagedUploadsCreate` → POST multipart → `fileCreate`). Nommer les fichiers
`<marque>-portant-<article>-<coloris>.webp`, texte alternatif « <Nom> – coloris <X> ». Les réglages
se remplissent avec `shopify://shop_images/<fichier>`.

Pour générer les blocs à coller dans `templates/index.json` à partir d'une liste d'articles :
`python3 scripts/blocs-portant.py articles.json > section.json` (format dans l'en-tête du script).

## Pièges rencontrés

- `theme_commit` refuse une section dont un défaut `inline_richtext` contient `<br>`, et refuse
  `templates/index.json` si la section n'existe pas encore. Après un refus, les autres fichiers
  peuvent ne plus apparaître comme modifiés alors qu'ils ne sont pas enregistrés : vérifier avec
  `theme.files` en GraphQL, et au besoin ajouter une ligne vide à chaque fichier pour les remettre
  dans l'enregistrement.
- La balise `{% doc %}` n'est pas permise dans une section (theme-check) : utiliser `{% comment %}`.
- `themeFilesUpsert` avec un corps de type URL (fichier hébergé dans Contenu > Fichiers) ne crée
  rien : écrire le fichier avec `theme_bash` (heredoc), puis comparer les `md5sum` local et thème.
- `<img width height>` : les attributs fixent la hauteur et cassent `aspect-ratio` (une coque de
  640×1700 débordait sur ses voisines). Toujours `height: auto`.
- L'attribut `hidden` est battu par `display: flex` : ajouter `.opt [hidden] { display: none !important; }`.
- À la souris, appuyer sur un sac lançait le glisser-déposer natif de l'image ou du lien au lieu de
  faire glisser la tringle : `dragstart` → `preventDefault`, `-webkit-user-drag: none`.
- Accroche : le haut de l'élément qui tourne (`transform-origin: 50% 0`) doit être pile au centre de
  la tringle, crochet en `top: -12px`, sinon l'article flotte sous la tringle.
- La police du thème n'a pas toujours « ↔ » : l'éviter dans les textes.
- La bulle Shopify Inbox et la bannière cookies se posent sur la carte en bas à droite : pas
  réglable depuis la section, le signaler.

## Vérification

- `theme_screenshot` desktop et mobile de `/`, puis de `/?portant=3` (le paramètre ouvre
  directement le 3e article : utile pour voir la vue article sans clic).
- Une fois enregistré : `node scripts/verifier-portant.cjs "<adresse d'aperçu>" 3`. Le script fait
  glisser la tringle (les articles doivent tourner), ouvre l'article, change de coloris (le fond du
  `body` doit changer), passe au suivant, puis Échap. Il signale les erreurs JS. Les articles
  bougent tout le temps : avec Playwright, cliquer avec `force: true`.
