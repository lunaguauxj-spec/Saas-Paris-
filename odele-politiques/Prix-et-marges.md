# Prix et marges Odele (4 décembre 2026)

Objectif : au moins 5 € de marge par article vendu, dans le pire cas.

## Pire cas retenu

- Code NOEL26 (−15 %). Testé sur un vrai panier : Shopify ne cumule pas NOEL26 avec −5 % / −10 % sur le même article, il garde la plus grosse remise. Donc 15 % maximum.
- Livraison express offerte (0 € pour la cliente).
- Express + taxe petits colis, en attendant les vrais tarifs EPROLO : 8 € par petit article, 13 € pour le sac boîte, 15 € pour le lot sac + portefeuille.
- Coque offerte avec chaque sac : 4,95 € (coût EPROLO) + 3 € de port en plus.
- Frais de paiement : 3 % + 0,30 €.

Formule : prix ≥ (coût EPROLO + express + coque offerte + 5,30) ÷ (0,97 × 0,85)

## Prix appliqués

| Produit | Coût EPROLO | Ancien prix | Nouveau prix | Marge pire cas | Marge sans code |
|---|---|---|---|---|---|
| Coque téléphone portefeuille | 4,95 € | 14,63 € | 22,90 € | 5,63 € | 8,96 € |
| Porte-cartes magnétique | 2,19 € | 10,43 € | 18,90 € | 5,09 € | 7,84 € |
| Petit portefeuille | 2,56 € | 10,43 € | 19,90 € | 5,55 € | 8,44 € |
| Portefeuille long clouté | 4,15 € | 13,93 € | 21,90 € | 5,61 € | 8,79 € |
| Sac boîte croco (+ coque offerte) | 7,12 € | 27,93 € | 40,90 € | 5,35 € | 11,30 € |
| Lot sac + portefeuille (+ coque offerte) | 10,75 € | 83,30 € | 83,30 € (inchangé) | 34,68 € | 46,80 € |

Prix barrés retirés partout sauf sur le lot (119 €) : les nouveaux prix dépassaient les anciens prix barrés, et monter un prix barré serait une fausse promotion.

## Offres modifiées

- « Une coque offerte pour chaque sac acheté » (avant : pour chaque article). Tag `offre-coque` gardé seulement sur les deux sacs.
- Livraison : un seul tarif, « Livraison express » à 0 €.

## À refaire quand EPROLO donne le tarif express par produit

Remplacer les estimations d'express ci-dessus par les vrais tarifs, recalculer avec la formule, et baisser les prix si la marge le permet. Le poids du lot sac + portefeuille (3 048 g chez EPROLO) doit être corrigé chez eux : même facturé 3 kg, le lot reste rentable jusqu'à environ 45 € d'express.
