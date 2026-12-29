# TikTok ODELE : 7 vidéos courtes

Vidéos 1080 × 1920 de 6 à 7 secondes, faites avec les vraies photos produits : le produit et la phrase d'accroche sont visibles dès la première image. Textes, dates et légendes dans `videos.json`.

`node rendu.cjs planche` fait un aperçu, `node rendu.cjs video` crée les MP4 dans `out/`. La bande-son `son.m4a` vient d'une vidéo déjà publiée sur le compte.

## Vidéo de marque

`marque/marque.cjs` anime les six produits détourés sur la musique (117 bpm) : `node marque.cjs planche` ou `node marque.cjs video`.

## Un sac, huit styles

`mondes/` : le sac et le décor de Paris changent de style (briques, pâte à modeler, manga, néon, papier, pixel, broderie, vitrail). Les transformations sont calculées depuis la vraie photo (`sacs.js`), qui revient intacte à la fin. `node mondes.cjs planche` ou `node mondes.cjs video`. `three.min.js` : three.js r150, licence MIT.
