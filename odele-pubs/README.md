# Pubs vidéo ODELE (TikTok / Reels)

Trois pubs verticales 1080×1920, 30 images/s, dans la DA du site (couleurs au défilement, mots géants en Bodoni Moda, produits détourés, ODELE en 3D).

| Pub | Durée | Idée |
|---|---|---|
| 1 | 15,5 s | « La maroquinerie qui change de couleur » : la page prend la teinte de chaque coloris (Noir, Marron, Bordeaux, Rose), puis les offres |
| 2 | 13 s | « 1 sac acheté = 1 coque offerte » : ticket de caisse qui s'imprime, puis « C'est dans le sac. » |
| 3 | 11,2 s | ODELE en 3D, produits qui tombent dans les lettres, puis les 3 offres en cartes |

Les vidéos sont muettes : ajouter un son tendance directement dans TikTok ou Instagram.

Rien n'est inventé : prix et offres correspondent à la boutique au 4 décembre 2026 (lot 83,30 €, portefeuille long 21,90 €, livraison express offerte, une coque offerte avec chaque sac, −5 % dès 2 articles, −10 % dès 3, retours 14 jours). Si un prix ou une offre change, modifier `ads.html` et refaire le rendu.

## Refaire le rendu

```bash
cd odele-pubs
node render.cjs sheet 1 0.5,3,6,9,12,15 guides   # planche d'aperçu (zones TikTok en rouge)
node render.cjs video 1 2 3                       # out/odele-pub-1.mp4 ...
```

Il faut Playwright (Chromium) et ffmpeg. `img/` contient les produits détourés (aussi dans Contenu > Fichiers de la boutique), `fonts/` les polices du site (licence OFL).
