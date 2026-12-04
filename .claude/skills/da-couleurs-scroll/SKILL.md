---
name: da-couleurs-scroll
description: Page boutique où la couleur de fond change à chaque coloris pendant le défilement, avec des produits détourés qui flottent en parallaxe, un mot géant derrière les produits, une étiquette à tirer et un final « dans le sac » avec ticket de caisse. À utiliser quand on veut mettre en scène plusieurs coloris d'un produit (maroquinerie, mode, accessoires) sur une page d'accueil Shopify ou une landing page, ou quand on demande l'effet « la page change de couleur au scroll » vu sur TikTok. Couvre aussi l'extension à toute la boutique : fiche produit aux couleurs du coloris choisi, tuiles détourées dans les collections, panier en ticket de caisse, révélations 3D au défilement.
---

# Couleurs au défilement

Chaque coloris occupe un écran. Quand ce coloris passe au milieu de l'écran, toute la page
(fond, en-tête, texte) prend sa teinte. Les produits détourés flottent devant et derrière un mot
géant, à des vitesses différentes. Le visiteur ajoute au panier sans quitter la page.

Implémentation de référence : section `sections/odele-couleurs.liquid` du thème Shopify
« ODELE — test couleurs (TikTok) » (thème Horizon 3.5.1, id 203018633560, boutique Odele).
Le cœur du code est reproduit plus bas.

**Toute la boutique** (fiche produit dont la page prend la couleur du coloris, collections, catalogue,
panier en ticket de caisse, révélations 3D au défilement) : voir
[`references/toute-la-boutique.md`](references/toute-la-boutique.md).

## Règles

- Construire sur une **copie non publiée** du thème (`themeDuplicate`). Ne jamais publier sans un
  « oui » explicite de l'utilisateur dans la conversation en cours.
- Ne rien inventer : prix, prix barrés et noms de coloris viennent des vraies variantes Shopify.
  Pas de faux avis, de faux compteurs ni de fausse rareté.
- S'inspirer de la technique, pas copier les textes, logos ou photos d'une autre marque.
- Respecter `prefers-reduced-motion` : pas de parallaxe ni d'animation de chute, couleurs fixes.

## Structure de la section

1. **Hero** (`data-ocl-panel data-id="hero"`) : phrase d'accroche en haut à gauche, mot géant
   (nom de la marque) au centre, 3 produits détourés qui « tombent » dans les lettres
   (animation `ocl-fall`), étiquette suspendue à tirer vers le bas, indication « Tirez l'étiquette ↓ ».
2. **Index collant** à droite : une pastille par coloris. La pastille active suit le coloris affiché.
   Masqué sous 750 px.
3. **Un bloc « teinte » par coloris** : mot géant en italique (le nom du coloris), carte produit
   blanche au centre (photo, titre, « Coloris X », prix, prix barré), 2 ou 3 objets détourés en
   décor (un net devant, un flou derrière, un devant en bas), texte, puces, bouton « Ajouter au
   panier » avec le prix dans une pastille. Chaque bloc porte `data-bg` et `data-ink`.
4. **Final** : titre « C'est dans le sac. », ticket de caisse qui « s'imprime » (clip-path par
   paliers) avec les vraies offres, sac en SVG qui se balance, bouton vers la collection.

Réglages d'un bloc teinte : `name`, `product`, `variant_name`, `cutout`, `decor_a/b/c`, `bg`, `ink`,
`text`, `chips` (séparées par des virgules), `button_label`. Recherche de la variante : titre exact,
puis titre qui contient le nom, puis `selected_or_first_available_variant`.

## Palette par coloris

Fond très clair et désaturé tiré du coloris, encre foncée du même ton. Le contraste texte/fond doit
rester ≥ 4,5:1. Valeurs Odele :

| Coloris | Fond | Encre |
|---|---|---|
| Hero / final | `#F4F0EA` | `#1A1410` |
| Noir | `#E8E5E0` | `#141210` |
| Cognac | `#EFDCC8` | `#5A3018` |
| Bordeaux | `#EBD3D2` | `#5E1220` |
| Rose | `#F5DDE3` | `#7E2A4A` |

## Cœur du code

CSS : la couleur vit dans deux variables posées sur `<html>`. Le fond du `body` et de l'en-tête
suit, avec une transition de 0,6 s.

```css
html { --ocl-bg: #F4F0EA; --ocl-ink: #1A1410; }
body, #header-group .header-section, #header-group .header__row, .ocl {
  transition: background-color .6s ease, color .6s ease;
}
html[data-ocl-teinte] body { background-color: var(--ocl-bg); }
html[data-ocl-teinte] #header-group .header-section,
html[data-ocl-teinte] #header-group .header__row { background-color: var(--ocl-bg) !important; }
.ocl { position: relative; background: var(--ocl-bg); color: var(--ocl-ink); overflow: clip; }

/* Mot géant dimensionné selon le nombre de lettres (--chars posé en Liquid : name.size) */
.ocl-teinte__word { font-size: clamp(84px, calc(140vw / var(--chars, 7)), 360px); }
@media (max-width: 749px) {
  .ocl-teinte__word { font-size: clamp(60px, calc(150vw / var(--chars, 7)), 150px); }
}
```

JS (module, une instance par section) :

```js
const html = document.documentElement;
const panels = [...root.querySelectorAll('[data-ocl-panel]')];
const apply = (p) => {
  html.style.setProperty('--ocl-bg', p.dataset.bg);
  html.style.setProperty('--ocl-ink', p.dataset.ink);
  html.dataset.oclTeinte = p.dataset.id;
  links.forEach((a) => a.classList.toggle('is-active', a.dataset.oclLink === p.dataset.id));
};
// Le panneau qui croise la ligne du milieu de l'écran donne sa couleur
const io = new IntersectionObserver(
  (es) => es.forEach((e) => e.isIntersecting && apply(e.target)),
  { rootMargin: '-50% 0px -50% 0px' },
);
panels.forEach((p) => io.observe(p));

// Parallaxe : data-speed (0 à 0,5) et data-rot (degrés) sur chaque objet flottant
const update = () => {
  const vh = innerHeight;
  floats.forEach((el) => {
    const r = el.closest('[data-ocl-panel]').getBoundingClientRect();
    if (r.bottom < -300 || r.top > vh + 300) return;
    const off = r.top + r.height / 2 - vh / 2;
    const s = +el.dataset.speed || 0, rot = +el.dataset.rot || 0;
    el.style.transform = `translate3d(0,${(-off * s).toFixed(1)}px,0) rotate(${(rot + off * s * 0.015).toFixed(2)}deg)`;
  });
};
// scroll passif + requestAnimationFrame ; désactivé si prefers-reduced-motion
```

Étiquette à tirer : `pointerdown` / `pointermove` (déplacement limité à 170 px, variable `--pull`),
au relâché au-delà de 70 px ou sur simple clic, défilement doux vers le premier coloris.

Ajout au panier sur Horizon : `fetch(routes.root + 'cart/add.js')` avec
`sections` = les `cart-items-component[data-section-id]`, puis
`document.dispatchEvent(new CartAddEvent(cart, 'odele-couleurs', { source, itemCount, variantId, sections }))`
(`import { CartAddEvent } from '@theme/events'`). Ouvrir `cart-drawer-component` avec `open()` s'il
n'a pas l'attribut `auto-open`. En cas d'erreur : `form.submit()` (le formulaire classique marche
toujours).

## Images détourées

Les photos produit ont un fond : il faut des PNG/WebP transparents.

1. Télécharger les images produit dans un dossier vide du scratchpad.
2. `pip install rembg onnxruntime pillow`, puis `python3 scripts/detourer.py <source> <sortie>`
   (modèle `isnet-general-use`, recadrage sur le sujet, 900 px max, WebP + PNG).
3. Vérifier chaque détourage à l'œil (planche contact) : poignées, chaînes et franges sont les
   zones à risque.
4. Envoyer dans **Contenu > Fichiers** de la boutique : `stagedUploadsCreate` → POST multipart
   avec **exactement** les paramètres renvoyés par Shopify → `fileCreate`. Demander l'accord de
   l'utilisateur avant l'envoi. Les réglages `image_picker` se remplissent avec
   `shopify://shop_images/<nom-du-fichier>`.

## Mobile (390 px) : leçons apprises

- Le mot du hero disparaissait derrière les sacs. Correctif : `padding-bottom: 40vw` sur la scène,
  produits ancrés par `top` (18 % et 24 %) pour ne couvrir que le bas des lettres, le produit
  central derrière le mot (`z-index: 0`) et qui dépasse au-dessus.
- L'index collant gêne l'étiquette dans le hero : le décaler (`margin-top: 42vh` + marge négative
  sur le hero) et le masquer sous 750 px.
- Un objet décoratif devant la carte peut cacher le prix : sous 750 px, le passer derrière la carte
  (`z-index: 2`, carte en `z-index: 3`).
- La bulle de chat Shopify Inbox se pose sur l'indication du hero : ce n'est pas réglable depuis
  la section, le signaler.

## Vérification

- `theme_screenshot` (desktop et mobile) montre le rendu, mais seulement la couleur du hero.
- Pour prouver le changement de couleur, lancer `node scripts/verifier-defilement.cjs <url d'aperçu>`
  (Playwright via le proxy). Le script fait défiler chaque panneau et affiche la teinte active et la
  couleur de fond du `body`. Chaque panneau doit donner une couleur différente.
