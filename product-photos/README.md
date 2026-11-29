# Retouche photo produits — Lumière&co

Direction artistique « quiet luxury » : fond studio uni (ivoire ou taupe), lumière douce venant du haut-gauche,
ombres de contact naturelles, netteté et micro-contraste renforcés.

Fidélité produit : les pixels du produit ne sont jamais redessinés. Le script fait uniquement
- un détourage (modèle ISNet + affinage sur fond blanc),
- un réglage d'exposition, de micro-contraste et de netteté **sur la luminance seule** (canal L en Lab) : teinte et saturation restent celles de la photo d'origine,
- un nouveau fond et des ombres de synthèse.

Les photos où le détourage risquait de supprimer une partie du produit (kits à plat avec doublure blanche,
coques roses/vertes à sangle pâle, photos portées) reçoivent uniquement la retouche lumière/netteté.

- `retouch.py` : pipeline (`python3 retouch.py plan.json out`)
- `plan.json` : traitement choisi pour chaque photo (fond, mode « posé » ou « à plat », cadrage)
- `manifest.txt` : identifiants Shopify des médias (M = photo masquée sur la boutique, non traitée)
- `originals/` : fichiers d'origine des photos remplacées (nom = `index_mediaId_..._fichier`), pour restauration
- `retouched/` : versions envoyées sur Shopify

## v2 — séries de 3 photos par produit

- `v2/plan.json` : pour chaque produit, les photos conservées (traitement, texte alternatif), leur ordre et les photos retirées de la fiche.
- `v2/state-before.json` : ordre et identifiants des médias avant modification (photos masquées comprises), pour restauration.
- `v2/originals/` : fichiers d'origine de tous les médias des 11 produits traités.
- `v2/retouched/` : nouvelles versions (format 4:5, 1600 px de large au maximum).

Affichage : le thème montre la photo de la couleur choisie, puis les photos générales de la fiche.
Chaque fiche contient donc une photo par couleur (reliée à sa variante) et deux photos générales :
la cliente voit 3 photos quelle que soit la couleur sélectionnée.

Appliqué sur Shopify le 29/11/2026 : contenu des médias remplacé (mêmes identifiants, donc liaisons aux variantes conservées),
photos redondantes retirées des fiches (elles restent dans Contenu > Fichiers), ordre fixé.
Thème « Test maroquinerie » : première photo en pleine largeur ; une couleur sans photo n'affiche que les photos générales.
Restauration d'une photo : `fileUpdate` avec `originalSource` = fichier de `v2/originals/`, puis `referencesToAdd` pour une photo retirée.

## v3 — style JW PEI (fond crème uni)

Les 27 photos studio sont refaites sur un fond crème parfaitement uni (#FAF6F1, relevé sur jwpei.fr), sans dégradé ni grain,
avec une simple ombre de contact sous le produit et plus d'air autour. Fichiers : `v3-jwpei/`. Les versions v2 restent dans `v2/retouched/`.
Portefeuille enveloppe : photo studio placée en première position (vignette de la grille).
