# Descriptions produits et éléments de conversion (29/11/2026)

- `new.py` / `new.json` : nouvelles descriptions des 11 produits retouchés (accroche, « Pourquoi vous allez l'aimer », caractéristiques reprises à l'identique).
- `old_intros.json` : anciens paragraphes d'introduction, pour revenir en arrière si besoin.

Autres changements de la même session :
- Remises automatiques « Offre par lot : -5 % dès 2 articles » et « -10 % dès 3 articles » (sans code, sur les 11 produits, tag `offre-lot`).
- Thème « Test maroquinerie » : vignettes photo pour les couleurs, bloc Offres par lot, Date de livraison (préparation 1-3 j + livraison 7-12 j ouvrés, heure limite 14 h), Badges de réassurance, badge -X % automatique quand un vrai prix barré existe.
- Page Livraison : délais de préparation et de livraison standard renseignés (express encore à compléter).
- Aucun prix modifié.

## Mise à jour : boutique réduite aux 6 produits actifs
- `v2.py` / `v2.json` : descriptions des 6 produits actifs, avec un bloc « Livraison & avantages » (expédition 1-3 j ouvrés, livraison 7-12 j ouvrés, offerte dès 65 €, offre par lot, 14 jours).
- Thème « Test maroquinerie » : page d'accueil et onglets du catalogue nettoyés (plus de pochette supprimée, plus d'onglet Kits/Homme/Femme vide ou redondant).
- Photos produits non modifiées.

## Page d'accueil refaite (style « produit vedette », photos marbre)
Ordre : produit vedette sac croco → bandeau offre → « Six pièces, mille façons de les porter » (6 produits) → bandeau offre par lot → produit vedette portefeuille-pochette (photo à droite) → catégories (images mises à jour) → ligne croco → « À offrir, ou à s'offrir ».
Toutes les images viennent des photos produits actuelles (aucune photo produit modifiée).

## Photo par couleur (30/11/2026)
Chaque variante de couleur est reliée à sa photo (portefeuille clouté, sac croco, sac boîte, petit portefeuille, porte-cartes, coque — 117 variantes).
Thème : la photo de la couleur choisie s'affiche en premier, toutes les autres restent visibles (hide_variants = false). Thème « Test maroquinerie » en ligne.
Sans photo dédiée : porte-cartes Jaune, petit portefeuille Vert. Petit portefeuille « Blanc » relié à la photo crème (à vérifier).

## 30/11/2026 (suite)
- Panier : boutons de paiement rapide masqués (réglage show_accelerated_checkout_buttons = false), seul « Payer » reste.
- Petit portefeuille : variante Vert supprimée, description mise à jour (4 coloris).
- Remise automatique « Coque offerte dès 3 sacs achetés » (sac croco + sac boîte, 1 coque portefeuille à 100 %, 1 par commande). Les remises par lot et cette offre se cumulent (une seule remise produit par article, la meilleure).
- Fiches des sacs (tag offre-coque) : encart « Offert : votre coque » sous les offres par lot.
- Vignettes produits en format carré (recommandations, catalogue, recherche, panier).
- Mention « Commerce électronique propulsé par Shopify » masquée dans le pied de page.

## Assistant ODELE (FAQ, sans IA)
Section `odele-assistant` ajoutée au pied de page (toutes les pages) : bulle « Une question ? », 13 sujets (délais, frais, retours, paiement, offres, compatibilité, suivi, matières, entretien, pays, défaut, salutations, contact), sinon renvoi vers la page Contact. Désactivable dans Personnaliser > Pied de page > Assistant ODELE.

## v3 — descriptions orientées « besoin » (30/11/2026)
Chaque fiche commence par la situation du quotidien que le produit règle, puis « Ce qu'il change pour vous ».
Les caractéristiques techniques, la livraison et les offres sont inchangées.
Matières : non ajoutées, car elles ne sont pas connues pour la coque et le porte-cartes
(décision : soit sur tous les produits, soit sur aucun nouveau). Les lignes « Matière » déjà présentes sont conservées.
La version précédente (v2) est dans v2.json.
