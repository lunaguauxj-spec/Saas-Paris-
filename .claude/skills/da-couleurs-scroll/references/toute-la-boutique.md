# Étendre la DA « couleurs » à toute la boutique

La section d'accueil ne suffit plus quand on veut la même DA partout : fiche produit, collections,
catalogue, panier, tiroir panier. Le principe ne change pas : deux variables sur `<html>`
(`--ocl-bg`, `--ocl-ink`) pilotent toute la page. La seule différence est qui les fixe : le
coloris choisi sur une fiche produit, la collection sur une page de collection, le défilement sur
l'accueil.

Référence : thème « ODELE — test couleurs (TikTok) » (Horizon 3.5.1, id 203018633560).

## Fichiers

| Fichier | Rôle |
|---|---|
| `snippets/odele-palette.liquid` | `cle` (coloris ou handle de collection) → `fond\|encre`. Clé = premier mot en minuscules. |
| `snippets/odele-detoure.liquid` | produit + coloris → nom du PNG détouré dans Contenu > Fichiers (`odele-detoure-<modèle>-<coloris>.png`), ou rien. |
| `snippets/odele-palette-init.liquid` | rendu dans `<head>` : calcule la palette de départ côté serveur (fiche = coloris sélectionné, collection = handle, sinon base) pour éviter un flash, puis charge `odele-scene.css` et `odele-scene.js`. |
| `snippets/odele-scene-produit.liquid` | la scène de la fiche produit (mot géant, objet détouré, pastilles). |
| `assets/odele-scene.css` | tout le style, numéroté par zone (schéma, collections, cartes, fiche, panier, révélations 3D, mobile). |
| `assets/odele-scene.js` | `window.OdeleScene.setPalette()`, scène produit, inclinaison 3D des cartes, carrousel 3D, ticket, repli des révélations. |
| `sections/odele-angles.liquid` | « Photos en 3D » : carrousel en scroll-snap dont les photos tournent autour du centre. |
| `sections/odele-ticket.liquid` | final « C'est dans le sac » réutilisable (fiche, panier, accueil). |

Retouches du thème Horizon :

- `layout/theme.liquid` : `{% render 'odele-palette-init' %}` après les autres feuilles de style.
- `snippets/product-information-content.liquid` : `{% render 'odele-scene-produit', product: product %}` juste avant `{{ media_gallery }}`.
  La galerie Horizon est masquée en CSS quand la scène est présente (`:has([data-ocp-stage])`).
- `snippets/card-gallery.liquid` : la première diapositive devient une tuile `.ocl-tile` quand un détourage existe ; sinon la photo d'origine.
- `snippets/cart-products.liquid` : vignette du panier en tuile détourée, repli sur l'image d'origine.
- Sections maison qui affichent des produits ou des catégories (`catalogue-tabs`, `sy-categories`…) :
  même tuile, avec la même logique Liquid que `card-gallery`.

## Le schéma de couleurs suit la page

Horizon pose ses variables sur `:root, .color-scheme-1`. On les redéfinit avec un sélecteur un cran plus spécifique :

```css
html:root, html .color-scheme-1 {
  --color-background: var(--ocl-bg);
  --color-foreground: color-mix(in srgb, var(--ocl-ink) 86%, var(--ocl-bg));
  --color-foreground-heading: var(--ocl-ink);
  --color-border: color-mix(in srgb, var(--ocl-ink) 16%, var(--ocl-bg));
  --color-primary-button-background: var(--ocl-ink);
  --color-primary-button-text: #fff;
  /* … */
}
html .color-scheme-4 { --color-background: color-mix(in srgb, var(--ocl-bg) 88%, var(--ocl-ink)); }
```

Les sections maison qui codent leurs couleurs en dur (`background: #fff`) se reprennent avec
`html .ma-section { background: transparent; color: var(--ocl-ink); }` : `html` ajoute juste assez de spécificité.

## Fiche produit : la scène

- Mot géant = nom du coloris, taille relative à la scène : `container-type: inline-size` sur la scène,
  puis `font-size: clamp(76px, calc(190cqi / var(--chars)), 360px)` (`--chars` = nombre de lettres).
- Synchronisation dans les deux sens :
  - clic sur une pastille de la scène → clic sur le `variant-picker input[type=radio]` de même valeur ;
  - changement de variante Horizon → événement `variant:update`, dont `detail.resource.options[position - 1]` donne le coloris.
- Changement de coloris : `setPalette(fond, encre)`, demi-tour de l'objet (rotateY 90°), échange de l'image, atterrissage.
- 3D : le pointeur et le défilement règlent `--rx`, `--ry` et `--ty` sur l'objet ; le mot glisse en sens inverse (`--tx`).
- L'objet ne doit jamais passer sous les pastilles. Sur ordinateur : `padding-bottom: 96px` sur la scène et
  `max-height: 52vh` sur l'image. Sur mobile : `padding-bottom: 72px`, `aspect-ratio: 1 / 1.22`, `max-height: 56vw`.
  À contrôler en mesurant (voir Vérification).

## Tuiles produit

```liquid
{%- liquid
  assign ocl_o = product.options_by_name['Couleur']
  if ocl_o
    assign ocl_i = ocl_o.position | minus: 1
    assign ocl_c = product.selected_or_first_available_variant.options[ocl_i] | append: ''
    capture ocl_f
      render 'odele-detoure', product: product, couleur: ocl_c
    endcapture
    assign ocl_f = ocl_f | strip
  endif
-%}
{%- if ocl_f != blank -%}
  {%- capture ocl_pal -%}{%- render 'odele-palette', cle: ocl_c -%}{%- endcapture -%}
  {%- assign ocl_pal = ocl_pal | strip | split: '|' -%}
  <div class="ocl-tile" style="--tile-bg: {{ ocl_pal[0] }}; --tile-ink: {{ ocl_pal[1] }};">
    <span class="ocl-tile__word" aria-hidden="true">{{ ocl_c | split: ' ' | first }}</span>
    {{ images[ocl_f] | image_url: width: 800 | image_tag: loading: 'lazy', widths: '400, 600, 800', alt: product.title }}
  </div>
{%- else -%}
  … image d'origine …
{%- endif -%}
```

- `| append: ''` transforme la valeur d'option en texte. Sans ça, `downcase` et `split` ne marchent pas.
- Le mot de la tuile se limite au premier mot du coloris : « Gris éléphant » débordait de la tuile.
- Les cartes Horizon étirent leurs images (`object-fit: cover`, position absolue). Pour garder l'objet entier, il faut forcer :
  `html .ocl-tile > img { position: relative !important; inset: auto !important; width: 74% !important; height: 74% !important; object-fit: contain !important; }`.
- Inclinaison 3D au survol : `perspective(900px) rotateX(var(--o3d-rx)) rotateY(var(--o3d-ry))`, avec des variables posées
  par le JS sur `pointermove`, seulement pour les pointeurs fins et sans `prefers-reduced-motion`.
- La même logique est rangée dans `snippets/odele-tile.liquid`. Paramètres : `product`, `width`, `sizes`, `word`, `decor`, `class`.
  Le snippet n'affiche rien s'il n'y a pas de détourage, ce qui permet d'écrire :
  `{%- capture t -%}{%- render 'odele-tile', product: p -%}{%- endcapture -%}{%- if t != blank -%}{{ t }}{%- else -%}…photo d'origine…{%- endif -%}`.
  Attention : écrire `image_url: width: width | default: 600` applique `default` à l'URL, pas à la largeur. Il faut assigner la largeur avant.
- Ne pas oublier les petites cartes :
  - **menu mobile, méga-menu et recherche** : `snippets/resource-card.liquid` (`resource_type == 'product'`).
    Le cadre `.resource-card__media` n'a pas de hauteur, c'est l'image qui porte le ratio. Il faut donc
    `.resource-card__media:has(.ocl-tile) { position: relative; aspect-ratio: var(--resource-card-aspect-ratio, 4 / 5); }`,
    sinon le titre et le prix passent par-dessus la tuile ;
  - **suggestions du tiroir panier** et carte « coque offerte » (`snippets/odele-cart-upsell.liquid`). Chaque `<option>` de
    la liste des coloris porte `data-ocl-img`, `data-ocl-bg`, `data-ocl-ink` et `data-ocl-word`. Un écouteur `change`
    posé sur `document` met la tuile à jour ; il survit aux rechargements du tiroir. Retirer `srcset` avant de changer `src`.

### Les textes de la carte suivent le coloris

Le titre, le prix, le badge « -30 % », la liste des coloris et le bouton « Ajouter » prennent l'encre du coloris
(gris pour un produit gris, bordeaux pour un rouge…). On n'a rien à toucher dans le Liquid de chaque carte :

- `odele-scene.js` cherche chaque `.ocl-tile`, remonte à sa carte (`.odele-upsell__card, .odele-giftcard, .resource-card,
  .product-card, .lux-card, .syc__tile, .cart-items__table-row`), recopie `--tile-ink` dans `--card-ink` et ajoute la classe
  `ocl-inked`. Le script s'exécute au chargement, puis à chaque ajout dans le DOM, via un `MutationObserver` limité à une
  passe par image (`requestAnimationFrame`). Ça couvre le tiroir panier et le menu, qui se rechargent.
- L'écouteur `change` des suggestions met aussi `--card-ink` à jour : changer « Noir » pour « Jaune » passe le texte et le
  bouton en `#5E4610`. Un changement d'attribut `style` n'est pas un ajout dans le DOM, donc l'observateur ne le voit pas.
- CSS (section 20 de `odele-scene.css`) :
  - `.ocl-inked` redéfinit `--color-foreground` et `--color-foreground-heading` ;
  - les titres et les prix passent en `var(--card-ink)` ;
  - `.price-badge` et `.odele-upsell__btn` prennent un fond `var(--card-ink)` avec un texte blanc ;
  - la bordure de la liste des coloris est un `color-mix` à 35 % de l'encre.
- Le nom du coloris en filigrane (`.ocl-tile__word`) passe de `.13` à `.26` d'opacité pour rester lisible.
- Contraste : toutes les encres de la palette sont foncées (≥ 6,7:1 sur leur fond) et restent lisibles sur les fonds de
  page clairs.

## Vidéos produits remplacées par une scène 3D commune

Les vidéos de la section `odele-reels` venaient de tournages différents : photo sur marbre et panneau de texte ivoire.
Elles cassaient l'unité. On les remplace par une scène vivante, la même pour chaque produit, rendue par
`snippets/odele-reel-3d.liquid`. La vidéo reste en repli, et la case « Scènes 3D » de la section permet de revenir aux vidéos.

- Une `<img>` détourée par coloris, empilées. Chacune porte `data-bg`, `data-ink` et `data-word` (via les attributs libres d'`image_tag`).
- Trois plans en boucle, 2,8 s chacun, pilotés par `data-shot` sur la scène :
  1 « plan large » (`translateY(6%)`), 2 « gros plan » (`translateY(26%) scale(1.8)`), 3 « plongée » (`rotateX(26deg) rotateZ(-5deg)`).
  La caméra (`.orl3d__cam`) passe d'un plan à l'autre par une transition d'1,1 s. L'objet (`.orl3d__obj`) oscille en continu (rotateY ±24°).
- À chaque coupe : flash blanc (`::after`), demi-tour de l'objet, coloris suivant (fond, encre, mot géant).
  Trois barres en haut, façon story, se remplissent plan par plan.
- La carte « offres » utilise le bloc `offer_scene` et `snippets/odele-reel-offre.liquid` : une offre par ligne
  (« −5 % | dès 2 articles »), chacune sur une couleur de la palette. N'y mettre que des offres réelles.
- Le JS ne joue une scène que lorsqu'elle est à l'écran (IntersectionObserver), décale le départ de chaque carte
  pour éviter des coupes simultanées, et ne fait rien avec `prefers-reduced-motion` (premier coloris, plan large).
- Le compteur « 01 / 03 coloris » est posé dans une pastille blanche translucide, sinon il disparaît sur l'objet en gros plan.

## Panier

- Le récapitulatif devient un ticket blanc, avec une dentelure en `::after` faite de deux `linear-gradient`.
- Piège : le bloc `_cart-summary` porte un schéma sombre (texte `#CFC6BA`). Le texte devenait illisible sur le papier blanc.
  Il faut redéfinir les variables du schéma sur ses descendants, **y compris `--color-foreground-rgb`** (valeurs séparées
  par des espaces, utilisées en `rgb(var(--color-foreground-rgb) / .7)`) :
  `html .cart-page__summary [class*='color-scheme'] { --color-foreground: #3A332D; --color-foreground-rgb: 58 51 45; … }`.
- Vérifier les textes figés dans `templates/cart.json` : « Cart », « You may also like » et « View all » étaient en anglais.
- **Tiroir panier compact sur téléphone** (bloc `@media (max-width: 749px)` à la fin de `assets/odele-cart.css`).
  Objectif : article(s), suggestions et bouton Payer visibles sur un écran de 390 × 664 sans défiler.
  Avant, il fallait environ 940 px de contenu pour 357 px d'espace. Après : 2 articles, suggestions et Payer tiennent,
  avec 12 px de marge.
  - Ligne d'article :
    - vignette de 52 px ;
    - titre sur une ligne (ellipse) ;
    - coloris et remise en 11,5 px, une ligne chacun ;
    - prix unitaire barré et sélecteur de quantité (32 px) sur la même ligne.
  - Piège : si la quantité est placée dans la colonne du prix, cette colonne prend sa largeur et le titre
    est coupé à 140 px. On la place par lignes de grille (`grid-area: 3 / 2 / 4 / 4`, `justify-self: end`),
    à cheval sur la colonne souple : la colonne du prix garde alors la largeur du prix.
  - Neutraliser `.cart-items__details > * + *` (marge de 4 px par bloc), sinon chaque ligne gagne 8 px.
  - Suggestions :
    - cartes horizontales (`flex: 0 0 86%`) en grille `64px 1fr auto` : photo à gauche, nom, prix, puis choix + « Ajouter » ;
    - la photo est forcée à 64 × 64 : avec `align-self: stretch` et `aspect-ratio: 1`, elle s'élargit et recouvre le nom ;
    - titre italique ramené de 26 à 17 px.
  - Ticket :
    - `row-gap` de 2 px dans `.cart-totals__container` (la ligne vide des paiements en plusieurs fois ajoutait 16 px) ;
    - mention des taxes en 10,5 px ;
    - bouton Payer de 46 px.
  - Vérifié : « Ajouter » d'une suggestion fait passer le panier de 2 à 3 articles, sans erreur JS ;
    le tiroir sur ordinateur ne change pas.

## Haut et bas de page

- **Bandeau d'annonces** (`header-announcements`, schéma 3) : fond `var(--ocl-ink)`, texte `var(--ocl-bg)`.
  Il suit donc la couleur de la page (bordeaux sur les portefeuilles, cognac sur les sacs…).
  Sur téléphone : 10 px et `letter-spacing: .12em`, sinon « Une coque offerte par article acheté » passe sur deux lignes.
- **Lettre d'information** (section générique avec un bloc `email-signup`) : on la cible avec
  `.shopify-section:has(.email-signup-block)`, on remplace le fond du schéma 4 par `var(--ocl-bg)`,
  titre en italique géant, champ en pastille blanche, bouton rond à l'encre.
- **Pied de page** (`sy-footer-links`) : fond `var(--ocl-ink)`, texte `color-mix(in srgb, var(--ocl-bg) 80%, var(--ocl-ink))`
  (contraste d'environ 6:1 au minimum, avec le bordeaux). En dessous, le nom de la marque en italique géant
  (`clamp(110px, 27vw, 420px)`), avec trois objets détourés qui flottent dans les lettres, comme dans le hero.
  La rangée copyright (`footer-utilities`) prend la même encre ; sa couleur de texte est forcée,
  parce que le thème la calcule avec `--color-foreground-rgb`.
- **Bouton « Une question ? »** (section maison `odele-assistant`, ce n'est pas une appli) : encre du coloris,
  anneau `0 0 0 2px var(--ocl-bg)` pour rester visible sur le pied de page. Sur téléphone, il se réduit à une pastille
  ronde : le libellé reste lisible par les lecteurs d'écran (masqué visuellement).

## Intro 3D au lancement de l'accueil

Section `sections/odele-intro.liquid`. Elle est rendue depuis `layout/theme.liquid` par `{% section 'odele-intro' %}`,
juste après le lien d'évitement. Elle ne sort rien hors de l'accueil, ni dans l'éditeur (`request.design_mode`).

- **Décision avant le premier affichage.** Un petit script en ligne, placé avant le calque, pose `odi-on` ou `odi-off`
  sur `<html>`. L'intro se joue à chaque **arrivée** sur le site : lien externe, adresse tapée ou rechargement.
  Le script pose `odi-off` dans quatre cas :
  - `document.referrer` vient de la boutique : on revient à l'accueil depuis une autre page ;
  - la navigation est de type `back_forward` (`performance.getEntriesByType('navigation')`) ;
  - l'adresse contient `customer_posted` (retour du formulaire e-mail) ;
  - `prefers-reduced-motion` est actif. Ce cas l'emporte sur tout, y compris `?intro`.

  `?intro` dans l'adresse force l'intro dans tous les autres cas. Le calque n'est affiché qu'avec `html:is(.odi-on, .odi-leaving)`,
  donc il n'y a pas de flash.
  Première version abandonnée : une fois par session avec `sessionStorage`. La marchande ne la revoyait plus en rouvrant
  l'aperçu, et pensait qu'elle n'existait pas.
- **Aperçu Shopify.** L'adresse myshopify redirige vers le domaine principal et retire `preview_theme_id` une fois le
  cookie d'aperçu posé : l'aperçu continue sur `odelemaroquinerie.com` sans paramètre.
- **Scène.** Le mot (`ODELE`) est découpé en lettres. Chaque lettre prend un coloris de la palette (réglage `coloris`) :
  - l'encre du coloris colore la lettre ;
  - le fond du coloris colore la page au moment où la lettre se pose.

  Les détourés (Contenu > Fichiers, `images['odele-detoure-…png']`) sont listés avec un plan et une rotation
  (`fichier|z|rotation`). Ils ne sont **pas** dans la scène 3D : une boucle Liquid les range sur deux calques plats,
  `.odi__layer--back` (z négatif, avant la scène) et `.odi__layer--front` (z positif, après la scène). Le relief vient
  de la taille, de l'empilement devant/derrière le mot et d'une parallaxe : les deux calques glissent en sens inverse
  (`translate` 2D) pendant toute la pose.
- **Chorégraphie en WAAPI** (et non en `@keyframes`, pour pouvoir l'interrompre) :
  1. les lettres arrivent de `translateZ(-1800px)` en tournant, avec 140 ms d'écart entre deux lettres ;
  2. pendant ce temps, la caméra (`.odi__cam`, `preserve-3d`, perspective 1100 px) passe de `rotateX(24deg) rotateY(-18deg)`
     à **exactement de face** (`rotateX(0) rotateY(0)`) ; les objets arrivent en 2D (`translate` + `scale` + `rotate`) ;
  3. les lettres reprennent l'encre de la marque et la phrase apparaît ;
  4. le rideau se lève : `clip-path: inset(0 0 100% 0 round 0 0 46vw 46vw)`, pendant que le mot recule en basculant
     et que les objets s'envolent (en 2D eux aussi).

  Durée totale : environ 3,5 s.
- **Passer.** Un clic, une touche, la molette, un glissé ou le bouton « Passer l'intro » lancent la sortie tout de suite.
  `commitStyles()` puis `cancel()` font partir les éléments de l'endroit où ils sont.
- **Raccords avec l'accueil.**
  - Le fond final est celui du hero (`odele-palette` « base »).
  - La chute des détourés du hero (`.ocl-drop img`) est en pause tant que `odi-on` est actif : les produits tombent
    dans le mot au moment où le rideau se lève.
  - À la fin, l'événement `odele:intro-done` est envoyé sur `document`.
- **Sécurités.**
  - On attend la police des titres (`document.fonts.load`), 700 ms au maximum.
  - Une animation CSS `odi-failsafe` masque le calque après 7 s si le script plante.
- **Netteté du mot et des photos.** Le navigateur dessine en basse définition tout ce qui garde une transformation 3D,
  animée ou non. Constaté sur mobile (DPR 3) : même la petite inclinaison résiduelle de la caméra (3° / 5°) rendait le
  mot crénelé. Comparaison de cinq variantes : le mot n'est net que si la caméra et les lettres finissent sans aucune
  transformation. D'où :
  - la caméra finit à `rotateX(0) rotateY(0) scale(1)` ;
  - `settle()` : à la fin de chaque animation d'arrivée (lettres, caméra), `commitStyles()`, `cancel()` puis
    `transform: none`, pour qu'il ne reste aucune transformation figée par `fill` ;
  - les photos restent hors de la 3D (calques plats ci-dessus) : la 3D ne sert qu'au vol des lettres et à la sortie.
- **Piège.** Pas de relief en `text-shadow` empilé (1 px, 2 px…) sur une police Didone : les empattements, plus fins
  qu'un pixel, sortent en rayures grises. On met une ombre douce, et la profondeur vient du mouvement.

## Pop-up e-mail avec code promo

Section `sections/odele-noel.liquid`, ajoutée à `templates/index.json` (clé `noel`). C'est un `<dialog>` natif ouvert
avec `showModal()` : couche supérieure, focus piégé, Échap, fond flouté. Son entrée et sa sortie passent par
`@starting-style` et `allow-discrete`.

- **Visuel.** Tuile au coloris choisi (« Rouge » pour Noël), mot en filigrane « Noël », deux détourés qui flottent
  et une pastille « −15 % ». Sur ordinateur, la tuile et le formulaire sont côte à côte.
- **Photos nettes : pas de rotation 3D en boucle sur une photo qu'on regarde de près.** Une animation infinie
  `rotateY` sous `perspective` / `preserve-3d` fait dessiner l'image à basse résolution : elle est floue sur iPhone,
  même avec un fichier assez grand.
  - Comparaison faite sur la même photo : seule la variante sans 3D (`transform-style: flat`, sans `perspective`) est
    nette. Retirer le filtre ne change rien.
  - Dans le pop-up, on fait donc flotter en 2D (`translateY` + `rotate` de quelques degrés).
  - Pas de `blur()` décoratif sur un produit : ça passe pour une photo de mauvaise qualité.
  - Donner un vrai `sizes` et des `widths` qui montent jusqu'à la taille du fichier source (environ 660 px pour les
    détourés).
  - Passer les images en `loading = 'eager'` environ 1,5 s avant l'ouverture, pour que la tuile ne s'ouvre pas vide.
  - Même règle pour l'intro : ses photos sont sur des calques plats (voir plus haut). L'astuce « image 2× plus grande
    puis `scale: .5` » n'a rien amélioré.
- **Inscription.** `{% form 'customer', id: 'odele-noel-form' %}`, avec `contact[tags]` = `newsletter,noel26`. C'est le
  formulaire standard de Shopify : il crée le client abonné. Le formulaire de pied de page de Horizon teste
  `form.id == blank`, il n'affiche donc pas notre succès.
- **Retour après envoi.** Shopify recharge la page. On a posé un drapeau `sessionStorage` à l'envoi, et un `<span>`
  caché porte l'état (`ok` si `form.posted_successfully?`, `err` si `form.errors`). Le pop-up se rouvre alors :
  - sur le code, avec « Copier » et un lien `/discount/CODE?redirect=…` qui applique la réduction tout seul ;
  - ou sur l'erreur.
- **Fréquence.**
  - Il s'ouvre 1,2 s après `odele:intro-done`, ou après le délai réglé s'il n'y a pas eu d'intro.
  - S'il est fermé, il reste caché 7 jours ; après une inscription, il ne revient plus (`localStorage`, avec try/catch).
  - Il attend si un autre `dialog` (tiroir panier) ou le menu est ouvert.
- **Le thème n'envoie pas d'e-mail.** L'envoi se fait par une automatisation Shopify : Marketing > Automatisations, modèle
  d'accueil des nouveaux abonnés, avec le code dans l'e-mail. Tant qu'elle n'est pas active, le texte ne promet pas
  d'e-mail et le code s'affiche à l'écran. Une case du réglage (`email_auto`) ajoute « Il vous attend aussi dans votre
  boîte mail » une fois l'automatisation active.
- **Ne pas tester avec une fausse adresse sur la vraie boutique** : chaque envoi crée un client.

### Code promo qui ne casse pas les offres existantes

Les offres Odele sont des réductions **produit** (−5 % / −10 % par lot, une coque offerte) et une livraison offerte.
Cette livraison offerte ne se combine pas avec les réductions **commande**. Un code « −15 % sur tout » en `items: { all: true }`
serait une réduction commande et ferait perdre la livraison offerte.

Le code `NOEL26` vise donc la collection « Toute la maroquinerie » (réduction produit), avec
`combinesWith: { productDiscounts: true, shippingDiscounts: true, orderDiscounts: false }`, une seule utilisation
par client et une fin au 31 décembre 2026 à 23 h 59, heure de Paris (`endsAt` avec le décalage du fuseau de la boutique).
La mention sous le formulaire du pop-up reprend cette date. Résultats vérifiés sur un panier de test (`/cart.js`) :
- la coque reste offerte ;
- la livraison reste offerte ;
- sur un même article, Shopify garde la meilleure remise : −15 % remplace −10 %, sans cumul.

## Révélations 3D au défilement

```css
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    main > .shopify-section:not(:first-child):not(:has(.facets, [data-ocp-stage], .ocl, .syc, .lux-cat)) > *,
    .product-card, .lux-card, .syc__tile {
      animation: o3d-in linear both;
      animation-timeline: view();
      animation-range: entry 0% cover 28%;
    }
  }
}
@keyframes o3d-in { from { opacity: 0; transform: perspective(1100px) translateY(80px) rotateX(18deg) scale(.96); } }
```

- Repli JS quand `animation-timeline` n'existe pas (Safari, Firefox) : classe `o3d-io` sur `<html>`, puis
  IntersectionObserver qui ajoute `.is-in`. Un MutationObserver tague les cartes chargées plus tard (filtres, onglets).
- Ne pas animer à la fois une section et les cartes qu'elle contient : exclure ces sections (`:has(.syc, .lux-cat)`).
- Pas de révélation dans une piste à défilement horizontal : la timeline `view()` s'accrocherait à la piste.
- Une capture Playwright `fullPage` montre les éléments sous la ligne de flottaison à moitié transparents. C'est normal :
  ils n'ont pas encore défilé. Pour juger, faire défiler jusqu'à l'élément, puis capturer.

## Pièges des outils Shopify

- `theme_bash` : `sed` échoue avec « command expected » sur un remplacement qui contient `||` ou `? :`.
  Utiliser plutôt un remplacement littéral en awk :

  ```bash
  rep() {
    awk -v a="$2" -v b="$3" '{ i = index($0, a); if (i) { $0 = substr($0, 1, i - 1) b substr($0, i + length(a)); n++ } print }
      END { if (!n) print "NOMATCH: " a > "/dev/stderr" }' "$1" > /tmp/r.tmp && cp /tmp/r.tmp "$1"
  }
  rep assets/odele-scene.js "ancien texte" "nouveau texte"
  ```

- Pour insérer un bloc avant une ligne : écrire le bloc dans `/tmp/blk` avec un heredoc, puis
  `awk 'NR==FNR { blk = blk $0 "\n"; next } /motif/ && !d { printf "%s", blk; d = 1 } { print }' /tmp/blk fichier`.
- Pour ajouter du CSS sans écraser une version plus récente : utiliser `cat >> assets/odele-scene.css <<'EOF'`, plutôt que de
  renvoyer une copie locale qui a pu vieillir.
- Les en-têtes de commentaire des templates JSON ne se terminent pas tous pareil : certains finissent par `*/{` sur la même ligne.
  Après `sed '1,/\*\//d'`, contrôler que le `{` est toujours là.
- `{% stylesheet %}` d'une nouvelle section n'apparaît pas dans l'aperçu des modifications en attente : utiliser `<style>`.
- `theme_screenshot` montre les modifications en attente, mais avec une hauteur d'écran inhabituelle. Pour mesurer, faire le
  `theme_commit` puis passer par Playwright sur l'URL d'aperçu.
- Playwright sur `/cart` : `waitUntil: 'load'`. Avec `networkidle`, le chargement expire.
- `theme_bash` est limité à environ un appel par minute : regrouper lectures et modifications dans un même script.

## Vérification

1. Fiche produit à 1440 px et à 390 px : mesurer `[data-ocp-img]` et `.ocp-stage__picks`. Le bas de l'image doit rester
   au-dessus du haut des pastilles.
2. Cliquer sur une pastille de la scène, puis sur une pastille Horizon : le fond, le mot et la variante cochée doivent suivre.
3. Collections : chaque collection prend sa palette, et les tuiles montrent l'objet entier.
4. Panier : ajouter un article avec `fetch('/cart/add.js')`, puis vérifier que tous les textes du ticket sont foncés
   (`getComputedStyle(x).color`) et que les libellés sont en français.
5. Aucune erreur JS (`page.on('pageerror')`) sur l'accueil, la fiche, une collection et le panier.
6. Ne jamais modifier les médias produit dans Shopify : ce sont ceux de la boutique en ligne. Les détourages vivent dans
   Contenu > Fichiers et seul le thème de test les affiche. Si deux variantes ont leurs photos inversées dans le catalogue,
   le signaler à l'utilisateur au lieu de corriger en silence.
