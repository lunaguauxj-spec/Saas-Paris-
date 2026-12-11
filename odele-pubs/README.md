# Pubs vidéo ODELE (TikTok / Reels)

Neuf pubs verticales 1080×1920, 30 images/s, dans la DA du site (couleurs au défilement, mots géants en Bodoni Moda, produits détourés, ODELE en 3D).

| Pub | Durée | Idée |
|---|---|---|
| 1 | 15,5 s | « La maroquinerie qui change de couleur » : la page prend la teinte de chaque coloris (Noir, Marron, Bordeaux, Rose), puis les offres |
| 2 | 13 s | « 1 sac acheté = 1 coque offerte » (offre arrêtée le 11/12/2026, ne plus utiliser) : ticket de caisse qui s'imprime, puis « C'est dans le sac. » |
| 3 | 11,2 s | ODELE en 3D, produits qui tombent dans les lettres, puis les 3 offres en cartes |
| 4 | 12,3 s | Coque portefeuille : « Votre téléphone, en bandoulière. », 5 coloris, iPhone 11 à 14 Pro Max, offerte avec chaque sac |
| 5 | 12,3 s | Portefeuille long clouté : « Plus besoin d'un sac ce soir. », 5 coloris |
| 6 | 11,1 s | Petit portefeuille : « Il rentre dans les petits sacs. », 4 coloris |
| 7 | 9,9 s | Porte-cartes magnétique : « Votre carte, toujours sous la main. », 3 coloris |
| 8 | 8,6 s | Sac boîte effet croco : « Le sac du soir qui garde sa forme. », noir et beige |
| 9 | 13,5 s | Spéciale Noël : coffret qui s'ouvre, −15 % à l'inscription jusqu'au 31 décembre, coque offerte avec chaque sac, livraison express offerte |

Les pubs 4 à 8 suivent le même modèle (`adProd` et la liste `PRODUCTS` dans `ads.html`) : accroche, un écran par coloris, fin avec prix et 3 arguments. Attention : `img/card-camel.webp` montre le porte-cartes jaune et `img/card-jaune.webp` le camel (vérifié sur les photos des variantes Shopify) ; `PRODUCTS` en tient compte.

Les vidéos sont muettes : ajouter un son tendance directement dans TikTok ou Instagram.

⚠️ Les prix ont changé sur la boutique le 7 décembre 2026 : les pubs 1 à 9 ci-dessus affichent les anciens prix et ne doivent plus être publiées telles quelles.

Rien n'est inventé : prix et offres correspondent à la boutique au 4 décembre 2026 (coque 22,90 €, porte-cartes 18,90 €, petit portefeuille 19,90 €, portefeuille long 21,90 €, sac boîte 40,90 €, lot 83,30 €, code NOEL26 −15 % via l'inscription jusqu'au 31/12/2026, livraison express offerte, une coque offerte avec chaque sac, −5 % dès 2 articles, −10 % dès 3, retours 14 jours). Si un prix ou une offre change, modifier `ads.html` et refaire le rendu.

## Refaire le rendu

```bash
cd odele-pubs
node render.cjs sheet 1 0.5,3,6,9,12,15 guides   # planche d'aperçu (zones TikTok en rouge)
node render.cjs video 1 2 3 4 5 6 7 8 9           # out/odele-pub-1.mp4 ...
```

Il faut Playwright (Chromium) et ffmpeg. `img/` contient les produits détourés (aussi dans Contenu > Fichiers de la boutique), `fonts/` les polices du site (licence OFL).

## Vidéos TikTok quotidiennes (depuis le 10 décembre 2026)

Deux vidéos par jour (12 h 30 et 19 h 30), fabriquées et programmées chaque matin par une tâche automatique.
Tout est dans `quotidien/` : `PROCEDURE.md` (la marche à suivre), `angles.md` (angles marketing et règles),
`catalogue.json` (faits produits), `journal.json` (ce qui a été publié), `specs/` (description de chaque vidéo).

Formats pilotés par fichier : `produit` (tous les coloris), `versus` (« 1 ou 2 ? »), `raisons` (3 raisons).

```bash
node render.cjs spec quotidien/specs/2026-12-10-midi.json 0.5,2,4,6,8   # vidéo + planche de contrôle
```
