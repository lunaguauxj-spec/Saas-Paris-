---
name: da-cognac-ivoire
description: Direction artistique éditoriale « maison de maroquinerie » pour une boutique Shopify (thème Horizon) : fond ivoire, titres géants en capitales expresso, un seul cognac pour l'action, touches de laiton, bandeau défilant, hero XL avec filigrane, histoire numérotée, offres en cartes et FAQ. À utiliser quand on veut donner à une boutique de maroquinerie, mode ou accessoires un look haut de gamme et éditorial, refaire la DA d'un thème, ou reproduire ce style « cognac & ivoire » sur un autre projet.
---

# DA « cognac & ivoire »

Une vitrine qui se lit comme un magazine de maroquinerie : fond ivoire chaud, titres immenses en
capitales noir expresso, un seul cognac profond pour guider vers l'achat, le laiton en touches.
Le nom de la marque s'affiche en filigrane géant derrière le hero. Chaque section porte une seule
idée, numérotée (01 —, 02 —).

Implémentation de référence : thème Shopify « ODELE — test DA » (Horizon 3.5.1, id 203018207576,
boutique Odele). Sa racine contient un `DESIGN.md` complet ; les fichiers sont listés plus bas.

## Règles

- Travailler sur une **copie non publiée** du thème (`themeDuplicate`), donner le lien d'aperçu
  `https://<boutique>/?preview_theme_id=<id>`, et ne publier qu'après un « oui » explicite.
- Ne rien inventer : prix réels (`{{ product.price | money }}`), remise calculée depuis le prix
  barré, délais et conditions vérifiés dans les réglages de la boutique. Pas de faux avis.
- S'inspirer d'un site de référence pour la composition, jamais copier ses textes, logos ou photos.

## Couleurs

| Rôle | Jeton | Valeur | Usage |
|---|---|---|---|
| Encre | `--oda-ink` | `#1A1410` | titres, texte fort, bandeau, pied de page |
| Action | `--oda-orange` | `#8B4A24` | boutons, prix, mots mis en avant (6:1 sur ivoire) |
| Action survol | `--oda-orange-hover` | `#6E3A1C` | |
| Laiton | `--oda-bright` | `#B08D57` | décor sur fond clair, texte seulement sur expresso (5,9:1) |
| Paragraphes | `--oda-muted` | `#6B6158` | |
| Fond | `--oda-cream` | `#F8F4EE` | ivoire |
| Cartes, filigrane | `--oda-peach` | `#EFE6D8` | parchemin |
| Filets | `--oda-sand-light` / `--oda-sand` | `#E6DED2` / `#BFB3A3` | |
| Succès | `--oda-teal` | `#3F6B4E` | uniquement « offert » |

Les noms de jetons historiques (`orange`, `peach`, `bright`) sont gardés pour ne rien casser ;
ils portent le cognac, le parchemin et le laiton. Pour une autre palette, ne changer que ces valeurs
et les schémas de couleurs.

Schémas Horizon (`config/settings_data.json`) : scheme-1 ivoire avec boutons cognac et texte blanc ;
scheme-2 et scheme-3 expresso avec boutons laiton et texte expresso ; scheme-4 parchemin ;
scheme-5 cognac (badge promo). Pied de page en scheme-2.

## Typographie

- Corps `archivo_n4`, sous-titres `archivo_n7`, titres `archivo_n9` (bibliothèque Shopify).
- Accent `instrument_serif_i4` : accroches courtes en italique cognac au-dessus des titres.
- `type_case` h1 à h3 en `"uppercase"`, interlignage 0,9, lettrage −0,035 em.
- Un mot en italique dans l'éditeur (`<em>`) ressort en droit et en cognac.

## Formes et espacements

Rayons : boutons 100, badges 100, champs 12, popovers 16, boutons de variante 100 (limites des
réglages Horizon : 100 / 100 / 32 / 16 / 100). Cartes et médias 26 à 28 px. Largeur utile 1320 px,
gouttières 16 px (mobile) et 48 px (ordinateur), 56 à 120 px entre sections.

## Sections du thème de référence

| Fichier | Rôle |
|---|---|
| `sections/odele-ticker.liquid` | Bandeau défilant expresso dans le groupe d'en-tête, messages en capitales, chiffres en laiton (`<strong>`), séparateurs ✦, pause au survol, texte lisible par les lecteurs d'écran |
| `sections/odele-hero-xl.liquid` | Filigrane du nom de marque, accroche italique, titre géant, bouton pilule avec le prix réel, lien secondaire, puces laiton, badge de remise `compare_at_price - price` en % |
| `sections/odele-specs.liquid` | Chiffres clés (valeur + libellé) |
| `sections/odele-story.liquid` | Chapitres numérotés image/texte, alternés avec `{% cycle '', ' ost__ch--rev' %}` |
| `sections/odele-offer.liquid` | Offres en cartes parchemin, une carte mise en avant cernée d'expresso avec pastille |
| `sections/odele-faq.liquid` | `<details>` avec bouton rond + / × |
| `assets/odele-da.css` | Jetons, composants, remise en DA des sections existantes (`html body …`) |

Ordre de la page d'accueil : hero XL, chiffres clés, histoire, sélection produits, offre, vidéos,
catégories, FAQ. Chargement de la feuille dans `layout/theme.liquid` après les autres CSS :
`{{ 'odele-da.css' | asset_url | stylesheet_tag }}`.

Composants CSS clés :

```css
.oda-eyebrow { font-family: var(--font-accent--family); font-style: italic; font-size: clamp(20px, 1.9vw, 28px); color: var(--oda-orange); }
.oda-h2 { font-family: var(--font-heading--family); font-weight: 900; text-transform: uppercase; font-size: clamp(36px, 5vw, 76px); line-height: .92; letter-spacing: -.035em; color: var(--oda-ink); }
.oda-h2 em { font-style: normal; color: var(--oda-orange); }
.oda-btn { min-height: 52px; padding: 0 28px; border-radius: 999px; background: var(--oda-orange); color: #fff; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; }
.oda-btn__price { padding-left: 10px; border-left: 1px solid currentColor; }
.odt__track { display: flex; width: max-content; animation: odt-scroll var(--odt-speed, 40s) linear infinite; }
@keyframes odt-scroll { to { transform: translateX(-50%); } }
```

## Méthode

1. Lire la boutique : produits, prix, offres réelles, réglages de livraison et de retour.
2. Dupliquer le thème publié, puis travailler par `theme_bash` (peu d'appels, tout regrouper :
   l'outil est limité à environ un appel par minute).
3. Réglages globaux d'abord (polices, casse, rayons, schémas) avec `jq` sur
   `config/settings_data.json` (retirer le commentaire d'en-tête avant `jq`).
4. Sections, puis `templates/index.json`, puis groupes d'en-tête et de pied de page.
5. `theme_screenshot` en desktop puis en mobile après chaque étape importante.
6. `theme_commit`, puis lien d'aperçu à l'utilisateur. Publier seulement sur son « oui ».

## Pièges rencontrés

- Une valeur trop longue dans les chiffres clés (« 6 MODÈLES ») passe à la ligne : garder la valeur
  courte et mettre le détail dans le libellé.
- Les sections existantes gardent leur ancien style : les reprendre dans `odele-da.css` avec un
  sélecteur plus fort (`html body .section-x`).
- Sur mobile, le bouton principal avec prix passe sur deux lignes : `.oda-btn--xl { width: 100% }`
  et police un peu plus petite sous 750 px.
- Le laiton en texte sur fond ivoire n'a pas assez de contraste : réservé au décor.
