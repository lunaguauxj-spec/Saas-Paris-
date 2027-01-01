# Testing 1 : coque portefeuille Ormée (27 vidéos)

État : matrice validée le 1er janvier 2027, aucune campagne créée.

Produire les 27 vidéos (1080×1920, 12 s, muettes) dans `out/testing-coque/` : `node testing-coque.cjs videos`.
Planche de contrôle avec les zones TikTok : `node testing-coque.cjs planche <dossier> guides`.
Hooks, corps et fin sont rendus séparément (`testing-coque.html`) : dans un angle, seul le hook change.

La coque est un modèle 3D (`3d/coque3d.py`, paquet Python `bpy`) : dos projeté depuis les photos de la boutique,
tranches, face avant et cordon modélisés. Avant le premier rendu vidéo : `PY=<python avec bpy> bash 3d/toutes.sh`
(environ 40 min, images dans `3d/seq/`, non versionnées). Chaque corps = 3,7 s de démonstration + 2 plans de caméra.
L'intérieur de la poche n'est pas modélisé : aucune photo ne le montre.

Boutique vérifiée le 1er janvier 2027. Structure : skill `testing-pub-27`.

## Cadre commun
- Prix 28,98 €, livraison suivie offerte, −5 % dès 2 articles, −10 % dès 3.
- Modèles avec stock : iPhone 13, 13 Pro, 13 Pro Max, 14, 14 Plus, 14 Pro, 14 Pro Max.
- Coloris montrés : bordeaux, noir, rose (en stock sur tous ces modèles). Violet et vert : iPhone 13 seulement.
- **Fin identique pour les 27** : « La coque portefeuille Ormée · 28,98 € · Livraison offerte · Pour iPhone 13 et 14 (sauf mini) ».
- Durée visée : hook 3 s, corps 6 s, fin 3 s. Tout est faisable en animation avec les photos détourées.
- Ne pas dire : « cuir », « express », « coque offerte », un nombre de cartes, un avis client.

## Avatar 1 : la maman aux mains prises
Poussette, courses, clés : elle cherche son téléphone et n'a jamais une main libre.

| Angle | Corps (identique pour les 3 hooks) | Nom | Hook : texte | Hook : image |
|---|---|---|---|---|
| 1. Mains libres | Le cordon se déroule, la coque se porte en bandoulière. « Il reste sur vous. » | COQUE_A1_ANG1_H1 | Une main pour la poussette. Une pour le petit. Et le téléphone ? | Les trois phrases tombent une à une, la coque arrive au bout du cordon |
| | | COQUE_A1_ANG1_H2 | Il vous manque une troisième main. | « 3 » géant, la coque se balance devant |
| | | COQUE_A1_ANG1_H3 | Ne le tenez plus. Portez-le. | « Tenez » est barré, le cordon écrit « Portez » |
| 2. Ne plus le chercher | Un sac en désordre s'efface, il reste la coque au bout de son cordon. « Toujours au même endroit. » | COQUE_A1_ANG2_H1 | « Il est où, mon téléphone ? » | Bulle de message qui se répète à l'écran |
| | | COQUE_A1_ANG2_H2 | Il sonne. Au fond du sac. Encore. | Écran sombre qui vibre, puis s'ouvre comme un sac |
| | | COQUE_A1_ANG2_H3 | Poche gauche ? Poche droite ? Le sac ? | Trois cases s'ouvrent, vides |
| 3. Partir vite | Téléphone, carte et billet entrent dans la coque, la poche se zippe. « Un seul objet à prendre. » | COQUE_A1_ANG3_H1 | École dans 5 minutes. Vous prenez quoi ? | Minuteur 5:00 qui descend |
| | | COQUE_A1_ANG3_H2 | Téléphone. Carte. Billets. Un seul geste. | Les trois objets se cochent sur une liste |
| | | COQUE_A1_ANG3_H3 | Juste une baguette. Pas besoin du grand sac. | Un grand sac rétrécit jusqu'à la coque |

## Avatar 2 : celle qui sort léger
Café, concert, soirée : elle ne veut pas surveiller un sac.

| Angle | Corps (identique pour les 3 hooks) | Nom | Hook : texte | Hook : image |
|---|---|---|---|---|
| 1. Sortir sans sac | La poche zippée s'ouvre sur une carte et un billet, puis se referme. « L'essentiel, et rien d'autre. » | COQUE_A2_ANG1_H1 | Ce soir, je sors sans sac. | Message envoyé à « Les filles » |
| | | COQUE_A2_ANG1_H2 | Votre sac de soirée, c'est votre téléphone. | La coque prend la place d'un sac sur un cintre |
| | | COQUE_A2_ANG1_H3 | De quoi avez-vous vraiment besoin ce soir ? | Des objets tombent, deux restent |
| 2. Ne rien laisser sur la table | Une table vue de dessus, le téléphone la quitte et passe en bandoulière. « Sur vous, pas sur la table. » | COQUE_A2_ANG2_H1 | Ne posez plus votre téléphone sur la table. | Téléphone posé près d'un café, cadre rouge |
| | | COQUE_A2_ANG2_H2 | En terrasse, il est où, votre téléphone ? | Table vue de dessus, zoom lent |
| | | COQUE_A2_ANG2_H3 | Dansez. Il ne bouge pas de là. | La coque se balance au rythme, lumières de soirée |
| 3. Le style | Gros plan sur l'effet croco et le zip doré, puis bordeaux, noir, rose. « Un accessoire, pas une coque. » | COQUE_A2_ANG3_H1 | Et si votre coque faisait partie de la tenue ? | Une coque transparente devient effet croco |
| | | COQUE_A2_ANG3_H2 | Bordeaux, noir ou rose ? | L'écran se divise en trois couleurs |
| | | COQUE_A2_ANG3_H3 | Regardez ce détail. | Très gros plan sur le zip doré |

## Avatar 3 : celui ou celle qui cherche un cadeau
Anniversaire, Saint-Valentin : il faut une idée utile, sans se tromper.

| Angle | Corps (identique pour les 3 hooks) | Nom | Hook : texte | Hook : image |
|---|---|---|---|---|
| 1. Un cadeau utile | La coque sort d'une boîte, puis téléphone et carte y prennent place. « Un cadeau pour tous les jours. » | COQUE_A3_ANG1_H1 | Encore une bougie ? | Une bougie s'éteint, l'écran change de couleur |
| | | COQUE_A3_ANG1_H2 | Offrez ce qu'elle a toujours dans la main. | Un téléphone nu reçoit la coque |
| | | COQUE_A3_ANG1_H3 | Le cadeau qui ne finira pas dans un tiroir. | Un tiroir se ferme, la coque reste dehors |
| 2. Facile à choisir | 1. Son iPhone. 2. Sa couleur. 3. C'est commandé. | COQUE_A3_ANG2_H1 | Pas besoin de connaître sa taille. | Étiquettes S, M, L qui s'envolent |
| | | COQUE_A3_ANG2_H2 | Deux questions, et son cadeau est trouvé. | « 1 » puis « 2 » géants |
| | | COQUE_A3_ANG2_H3 | Regardez quel iPhone elle a. C'est tout. | Une loupe passe sur un téléphone |
| 3. Petit budget | Le prix s'affiche, puis « Livraison offerte ». « Le prix affiché est le prix payé. » | COQUE_A3_ANG3_H1 | Un beau cadeau à moins de 30 €. | « 30 € » géant, la coque passe devant |
| | | COQUE_A3_ANG3_H2 | 28,98 €. Livraison comprise. | Ticket de caisse qui s'imprime |
| | | COQUE_A3_ANG3_H3 | Votre budget cadeau : 30 € ? | Curseur de budget qui s'arrête à 30 € |

## À régler avant de dépenser
1. **Modèles** : rien en stock pour iPhone 15, 16 et 17. Les personnes qui en ont un cliqueront pour rien ;
   la fin de chaque vidéo et le texte de l'annonce doivent donc dire « iPhone 13 et 14 ».
2. **iPhone 15 Plus** : stock 0 mais commande possible, et la fiche l'annonce en stock.
3. **Retours** : la fiche dit 30 jours, la politique de remboursement dans ce dossier dit 14. Non cité dans les pubs.
4. **Saint-Valentin** : au délai le plus long (4 + 12 jours ouvrés), commander au plus tard le 21 janvier avant 14 h
   pour recevoir le 12 février. Après cette date, ne pas promettre la Saint-Valentin.
5. **Pub 4 existante** : périmée (22,90 €, iPhone 11 à 14, coque offerte, express). Ne pas la diffuser.
