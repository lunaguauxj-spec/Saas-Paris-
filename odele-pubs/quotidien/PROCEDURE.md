# TikTok ODELE : 6 vidéos par jour (heure de Paris)

Procédure suivie chaque matin par la tâche programmée (9 h 47). Publication directe sur le compte
TikTok **odele.maroquinerie** via Buffer (organisation « My organization », canal TikTok
`6b15392e5ead0a865d305438`). Validé par la propriétaire : publication sans validation préalable,
avatars IA autorisés comme présentatrice (toujours signalés comme contenu IA).

Mise à jour du 11/12/2026 (demande de la propriétaire : « spamme TikTok », 5 à 10 vidéos par jour,
tous les angles changés, avec musique) :
- **2 à 3 vidéos avec avatar réaliste par jour (consigne du 12/12 : « 2 ou 3 vidéos avec avatar par jour »)**, parmi les
  6 : histoires `3d/histoires/*-r.js` (avatar `humain.js`), ex. `sac-boite-r` (entrée/rue), `coque-r` (marché de Noël).
  Les autres créneaux : formats photos réels. Un même produit pas deux fois à moins de 4 h d'écart.
- **6 créneaux : 12 h 30, 14 h 00, 16 h 00, 18 h 30, 20 h 00, 21 h 30** (consigne du 12/12 : « poste à partir de midi », plus rien avant 12 h). Tous en **publication automatique**,
  tous **avec une musique originale** (`musique.py`) ou une voix off (`voixoff.py`, qui ajoute déjà la musique).
  Plus aucun créneau en notification (le rappel sur téléphone ne marche pas : pas d'appareil relié à Buffer).
- Pourquoi 6 et pas 10 : Buffer gratuit = 10 posts programmés maximum, et TikTok pousse moins un compte
  qui publie des vidéos qui se ressemblent. 6 vidéos vraiment différentes valent mieux que 10 quasi identiques.
- **Plus de coque offerte** (décision du 11/12/2026 : trop de pertes). Ne jamais l'annoncer, ni à l'écran,
  ni à l'oral, ni dans la légende.
- Ne jamais récupérer ni intégrer une musique venant de TikTok ou d'un artiste (droits d'auteur).

## 1. Lire l'état réel de la boutique (Shopify)

- Prix de chaque produit actif (`catalogue.json` → `handle`). **Toujours afficher le prix lu ce jour-là**,
  jamais un prix d'un ancien fichier. Format : `28,98 €`.
- Remises actives : n'afficher une offre que si elle existe aujourd'hui.
  - « Livraison offerte » : remise « Livraison offerte sur toutes les commandes » active.
  - « −5 % dès 2 articles, −10 % dès 3 » : les deux remises « Offre par lot » actives.
  - Coque offerte : **offre arrêtée le 11/12/2026**, ne plus jamais l'afficher.
  - Code de Noël NOEL26 (−15 % via l'inscription sur le site) : seulement jusqu'au 31/12/2026, et le dire ainsi.
    Ne jamais écrire le code lui-même dans la vidéo (il est donné à l'inscription).
- Produit en rupture (« Épuisé », ex. portefeuille long depuis le 11/12), brouillon ou archivé : ne pas le montrer.

## 2. Choisir les 6 vidéos du jour

Lire `journal.json`. Règles :

- 6 vidéos, 6 angles différents, au moins 4 produits différents. Un produit au plus 2 fois par jour,
  et alors avec 2 angles **et** 2 formats différents, pas à deux créneaux qui se suivent.
- Un même couple produit + angle : pas avant 7 jours.
- Formats : `produit`, `versus`, `raisons`, `voixoff` (voix off + sous-titres mot à mot), `avatar` (voir 4).
  Jamais deux fois le même format d'affilée. Chaque jour : au moins 2 voix off et au moins 1 versus.
- **Décors réalistes** (demande du 11/12) : chaque jour, au moins 3 vidéos sur 6 avec des plans `scene`
  (le vrai produit détouré posé dans un lieu réel : terrasse, restaurant le soir, bar, bureau, lit, banc de
  parc, coiffeuse, vitrine — liste et réglages dans `img/decors/reglages.json`). Jamais le même décor deux
  vidéos de suite. Mélanger dans une même vidéo plans `scene`, gros plans et cartes. Les autres vidéos
  restent sur fond uni (formats d'aujourd'hui) : on alterne.
- **Histoires 3D v2 (consigne du 11/12 au soir, PRIORITAIRE)** : moteur `3d/moteur.js` (bloom, profondeur de champ,
  étalonnage), avatars `3d/perso.js` (femme/homme fictifs, expressions, IK), produits fidèles aux vraies photos
  `3d/objets.js` (sac boîte, coque, petit portefeuille, sac croco + portefeuille zippé, d'après `img/photos/`),
  décors `3d/decors.js` (entrée d'appartement, rue de nuit, marché de Noël, bureau, studio). Une histoire = un fichier
  `3d/histoires/<nom>.js` ; dans la spec, chaque plan `{"type":"3d","histoire":"<nom>","plan":"…"}`. Varier les angles
  (plongée, vue subjective, macro, travelling, par-dessus l'épaule) : jamais deux fois le même enchaînement.
  Test rapide : `H=<nom> node shot3d.cjs` (scratchpad) ou `test3d.html?h=<nom>`. Rendu ≈ 1,7 s/image (ne rien lancer
  d'autre pendant le rendu). ~~Chaque vidéo est envoyée à la propriétaire AVANT publication~~ → **remplacé le 12/12** : la propriétaire
  a dit « tu postes toi » : on programme directement dans Buffer sans attendre de validation (on lui envoie
  quand même les vidéos pour information).
- **Avatars réalistes (consigne du 12/12 : « plus réaliste au niveau des avatars et de la 3D »)** : ne plus utiliser
  les avatars dessinés de `3d/perso.js` pour les nouvelles vidéos. Utiliser `3d/humain.js` : personnages Mixamo
  (maillage et textures réalistes) + animations en capture de mouvement. Fichiers non versionnés : lancer d'abord
  `sh 3d/assets/telecharger.sh` (listes `liste-char.txt` / `liste-anim.txt`, dataset Hugging Face
  Leeoo/mixamo-rigs-clips). API : `await chargerHumain('Louise', { tenue: { Suit: '#2b2f3a' } })`,
  `await H.charger('Walking', 'Idle')`, `H.poser([['Walking', t]])`, puis `H.bras('Right', poignet, coude,
  { doigts, paume })`, `H.doigts('Right', .8, .6)`, `H.regard(point)`, `H.prise('Right')` (point de prise en main),
  `H.vitesse('Walking')` (avance réelle, pieds sans glisser). Exemple complet : `3d/histoires/sac-boite-r.js`.
  Personnages conseillés : Louise (tailleur), Elizabeth, Megan, Jody, Sophie ; un par histoire, varier.
  Pas d'expressions faciales : privilégier plans moyens, de dos / par-dessus l'épaule, mains et produit.
  Grain croco : textures tirées des vraies photos produit (`prepCrocoPhoto`, `prepSacBoitePhoto` dans objets.js).
- **Accroches (consigne du 12/12)** : ouvrir chaque vidéo par une accroche tirée de `quotidien/ACCROCHES.md`
  (10 modèles « hooks » + versions ODELE), une différente à chaque vidéo, notée dans `journal.json`.
- **Vocabulaire (consigne du 12/12)** : ne jamais dire ni écrire « cabas » (« c'est pas beau ») : dire « sac »
  (« son grand sac », « son sac de tous les jours »).
- **Mettre en valeur la marque ODELE (consigne du 11/12)** dans chaque vidéo : la voix dit « Odèle » au moins 2 fois
  (le produit présenté, puis la phrase de fin « Le … Odèle, lien en bio »), écrit « ODELE » dans les sous-titres
  (champ `"ecrit"` du segment) ; le plan de révélation du produit porte `"marque": true` (grande signature ODELE) ;
  les autres plans 3D gardent le petit logo ODELE en haut ; la carte de fin affiche ODELE. Dans les décors 3D :
  enseigne et bannière ODELE dans la rue, logo au mur du studio, sac shopping ODELE posé dans le décor.
  Jamais de faux logo sur les produits eux-mêmes.
- **Interdit** : les images détourées `pochette-croco-*` (la découpe se voit). Portefeuille croco : 3D ou
  `img/photos/lot-croco/05-07`.
- **Animation 3D** (demande du 11/12, style pub IA « cinéma ») : un avatar de dessin animé en 3D (homme fictif)
  dans un bar, qui utilise vraiment le porte-cartes (fixé au dos du téléphone, il sort sa carte, il paye).
  Modèle : `specs/2026-12-11-3d-portecartes.voix.json`, plans `{"type":"3d","plan":"<nom>"}` (liste en bas de
  `troisd.js` : marre, poche, deborde, cadeau, aimant, sortie, paye, plate, sourire, trio). Au moins 1 vidéo 3D
  tous les 2 jours, en changeant le texte, l'ordre des plans et le coloris mis en avant. Rendu ≈ 1,5 s par image
  (≈ 18 min pour 25 s). Le porte-cartes 3D reprend la forme et les vrais coloris des photos ; la carte de fin
  montre toujours la vraie photo. Publié avec `isAiGenerated: true`. Aucun autre produit n'a encore de modèle 3D.
- Changer les angles de vue : alterner produit entier, gros plan (`anim: "gros"`), duo de coloris,
  grille, et **le portefeuille du lot croco montré seul** (en 3D ou photos `lot-croco/05-07`, jamais `pochette-croco-*`).
- Toutes les vidéos commencent par une accroche forte (situation, question, humour, mème, pov), jamais
  par le produit ou une offre. Prix et offre seulement à la fin.
- Lundi : tout angle dont les vidéos sont regardées moins de 2 s en moyenne sur 2 essais est mis de côté 2 semaines.
- Angles disponibles : `angles.md`. En adapter un ou en créer un nouveau, dans les règles de `angles.md`.

## 3. Fabriquer la vidéo

1. Écrire `quotidien/specs/AAAA-MM-JJ-HHMM.json` (ou `.voix.json` pour une voix off ; formats ci-dessous).
2. `cd odele-pubs && node render.cjs spec quotidien/specs/<fichier>.json 0.5,2,4,6,8,<fin-0.5>`
   → `out/<nom>.mp4` + planche `sheet-<nom>.jpg`.
3. **Regarder la planche** : textes lisibles, rien de coupé, prix et offres justes, rien dans les zones
   rouges (interface TikTok). Corriger et refaire sinon.
4. **Toutes les vidéos** ont du son : formats `produit` / `versus` / `raisons` →
   `python3 -I musique.py mux out/<nom>.mp4 out/<nom>-son.mp4` et publier `out/<nom>-son.mp4`.
   Voix off → `python3 -I voixoff.py quotidien/specs/<nom>.voix.json` donne `out/<nom>-final.mp4`
   (voix + musique + sous-titres) : publier celui-là, avec `isAiGenerated: true` (voix de synthèse).
   Modèle de voix off : `specs/2026-12-11-2130.voix.json` (types de plans : carte, produit, duo, grille, fin).
   Modèle avec décors réalistes : `specs/2026-12-11-1830-scene.voix.json`. Plan
   `{"type":"scene","decor":"resto-soir","img":"card-noir","anim":"approche|pan|pose|recul","legende":"haut"}`
   (position, taille et lumière reprises de `img/decors/reglages.json` ; `imgs` + `pos` pour 2 produits).
   `"decor"` marche aussi sur la carte `fin` (décor flouté derrière le prix). Sur la planche, vérifier que le
   produit est posé sur la surface (pas en l'air, pas sur un objet du décor) et sous y = 1600.
   Les décors sont des photos générées par IA (le produit, lui, est toujours la vraie photo) : toute vidéo
   avec un plan `scene` est publiée avec `isAiGenerated: true`.
   Nouveaux décors (facultatif) : `decors.py` (modèle d'image libre, sur processeur, ~1 min 45 par décor ;
   il faut d'abord installer torch + diffusers et télécharger le modèle, voir l'en-tête du fichier).
   Ne jamais faire dessiner un produit ODELE par le modèle.

Formats de spec (`img`, `pal`, `w` et coloris : prendre ceux de `catalogue.json`) :

```json
{"format":"produit","hook":["Ligne 1,","ligne 2."],"end":["Le portefeuille","long clouté"],"price":"36,95 €","w":720,
 "colors":[["Noir","wallet-noir","noir"],["Rose","wallet-rose","rose"]],"chips":["3 arguments","courts","max 32 caractères"]}
{"format":"versus","question":["Rouge","ou noir ?"],"a":{"label":"Rouge","img":"croco-rouge","pal":"rouge"},
 "b":{"label":"Noir","img":"croco-noir","pal":"noir"},"w":700,"name":"Nom du produit","price":"135,97 €",
 "chips":["2 arguments"],"ask":"Réponds 1 ou 2 en commentaire"}
{"format":"raisons","hook":["3 raisons","de sortir sans sac."],"img":"wallet-rose","pal":"rose","w":720,
 "reasons":["phrase 1","phrase 2","phrase 3"],"name":"Nom du produit","price":"36,95 €","chips":["3 arguments"]}
```

`versus` peut opposer deux coloris d'un produit ou deux produits (alors `name` = « Lequel tu prends ? »
et `price` = « Dès 23,94 € », le plus bas des deux).

## 4. Vidéos avatar (présentatrice IA)

- Fabriquées par lots avec la propriétaire (outil vidéo Canva, il faut son accord à chaque lot), rangées
  dans `avatars.json` (lien de la vidéo, produit, prix affiché, date de validité).
- Une vidéo avatar n'est utilisée que si **les prix et offres qu'elle annonce sont encore vrais aujourd'hui**.
- La présentatrice parle au nom de la marque (« chez ODELE… »). Jamais de faux avis, jamais « je l'ai acheté »,
  jamais de faux témoignage client.
- Toujours publier avec `isAiGenerated: true`.
- S'il n'y a pas de vidéo avatar valable, prendre un autre format. Au 11/12/2026 : le quota IA de Canva est épuisé
  jusqu'au 1er janvier 2027, donc pas de nouvel avatar avant ; la propriétaire en veut dès que c'est possible.

## 5. Publier (Buffer)

1. `upload_asset` (fichier sur disque : nom + taille exacte, puis `curl --fail-with-body -X PUT --data-binary @fichier "<url>"`).
2. `create_post` : `channelId` TikTok, `mode: "customScheduled"`,
   `schedulingType: "automatic"` pour tous les créneaux,
   `dueAt` = aujourd'hui à l'heure du créneau avec le décalage de Paris (+01:00 en hiver, +02:00 en été),
   `metadata.tiktok`: `{ "title": "…", "isBrandOrganic": true, "isAiGenerated": <true si avatar ou voix off> }`.
   Si l'heure est déjà passée, ne pas publier ce créneau (le noter dans le journal).
3. Texte du post (légende) :
   - 1re ligne = accroche ou question qui donne envie de commenter.
   - 1 à 2 phrases avec le produit, le prix du jour et une offre vraie.
   - « Lien en bio 🛍️ »
   - 4 à 6 hashtags : 2 larges (#maroquinerie #sacamain…), 2 de niche (#portefeuillefemme…), 1 de saison
     (#ideecadeau, sans « Noël » à partir du 10/12, #saintvalentin à partir de mi-janvier), #odele.
   - Pas de prix barré, pas de « stock limité » ni de compte à rebours inventés, pas de « livré avant Noël ».
4. Vérifier avec `list_posts` que les 6 posts sont bien « scheduled » (si Buffer refuse pour la limite
   de 10 posts programmés, publier ce qui passe et le noter).

## 6. Garder la trace

- Ajouter les 6 entrées à `journal.json` (date, créneau, produit, format, angle, accroche, prix affiché,
  id du post Buffer, statut).
- Une fois par semaine (le lundi) : `list_posts` avec `includeMetrics: true` sur les 7 derniers jours,
  noter vues / likes / commentaires par post dans `journal.json`, et écrire 3 lignes dans
  `bilan.md` : quels angles marchent, lesquels arrêter. S'en servir pour les choix suivants.
- Commit + push sur la branche de travail. Ne pas committer `out/` ni les planches.

## En cas de problème

- Buffer refuse l'envoi (permissions, canal déconnecté, limite de 10 posts programmés) : ne rien inventer,
  noter l'erreur dans le journal. Le message de fin de la session doit expliquer ce qu'il faut faire.
- Un prix ou une offre n'a pas pu être vérifié : ne pas l'afficher.

## Qualité des vidéos avatar (leçons du 12/12, après les retours de la propriétaire)

- Net avant tout : vérifier chaque plan en pleine résolution (`crop3d.cjs`), pas seulement la planche réduite.
- Téléphone tenu : jamais un téléphone qui flotte avec une main amenée dessus en IK. Le poser DANS la paume avec
  `H.repere('Right')` (voir `porterTel` dans `3d/histoires/sac-boite-r.js`) : dos contre la paume, doigts tendus derrière,
  pouce sur l'écran. Aucun doigt ne doit traverser l'objet.
- Clips Mixamo : « Idle » se tord beaucoup → rester dans sa portion calme (`calme(t)`). « Standing_Idle » est en fait
  une fin de marche, « Standing_Idle_02 » / « Texting_While_Standing » sont cassés sur ce personnage : ne pas les utiliser.
- Caméra : rester dans le décor (le côté droit de l'entrée n'a pas de mur → image noire). Préférer par-dessus l'épaule,
  profil, 3/4 face. Pas de plongée sur le dessus de la tête.
- Les objets ne s'interpénètrent pas (téléphone debout dans le sac boîte, sac posé sur la console et pas sur un objet).
- Pas d'objets « jouets » (primitives colorées) en gros plan.
- Sous-titre « haut » (y 420) : cadrer pour que le visage soit sous y ≈ 700.
- Photos fournisseur pour de nouveaux angles : `img/photos/FOURNISSEUR.md` (seulement les coloris vendus).
- Buffer : 10 posts programmés au maximum en même temps (offre actuelle).
- Jamais « cabas » : dire « sac » / « grand sac ».
