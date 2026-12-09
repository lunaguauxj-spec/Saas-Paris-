# TikTok ODELE : 2 vidéos par jour (12 h 30 et 19 h 30, heure de Paris)

Procédure suivie chaque matin par la tâche programmée. Publication directe sur le compte
TikTok **odele.maroquinerie** via Buffer (organisation « My organization », canal TikTok
`6b15392e5ead0a865d305438`). Validé par la propriétaire le 9/12/2026 : publication sans
validation préalable, 2 vidéos par jour, avatars IA autorisés comme présentatrice.

Mise à jour du 9/12/2026 (choix de la propriétaire) :
- **12 h 30 : publication automatique**, avec une musique originale composée par `musique.py` (libre de droits).
- **19 h 30 : notification** (Buffer envoie un rappel sur son téléphone). Vidéo **sans musique** : elle choisit
  un son tendance dans la bibliothèque TikTok et publie. La légende (description + hashtags) est entièrement
  rédigée par toi : elle n'a rien à écrire.
- Ne jamais récupérer ni intégrer une musique venant de TikTok ou d'un artiste (droits d'auteur).

## 1. Lire l'état réel de la boutique (Shopify)

- Prix de chaque produit actif (`catalogue.json` → `handle`). **Toujours afficher le prix lu ce jour-là**,
  jamais un prix d'un ancien fichier. Format : `28,98 €`.
- Remises actives : n'afficher une offre que si elle existe aujourd'hui.
  - « Livraison offerte » : remise « Livraison offerte sur toutes les commandes » active.
  - « −5 % dès 2 articles, −10 % dès 3 » : les deux remises « Offre par lot » actives.
  - « Une coque offerte avec chaque sac » : seulement sur les produits qui ont le tag `offre-coque`.
  - Code de Noël NOEL26 (−15 % via l'inscription sur le site) : seulement jusqu'au 31/12/2026, et le dire ainsi.
    Ne jamais écrire le code lui-même dans la vidéo (il est donné à l'inscription).
- Produit en rupture ou archivé : ne pas le montrer.

## 2. Choisir les 2 vidéos du jour

Lire `journal.json`. Règles :

- Jamais le même produit aux deux créneaux du même jour.
- Un même couple produit + angle : pas avant 10 jours.
- Varier les formats sur la semaine : `produit` (tous les coloris), `versus` (1 ou 2 ?), `raisons` (3 raisons),
  `avatar` (vidéo de la présentatrice IA, voir 4). Pas deux fois le même format d'affilée.
- 12 h 30 : plutôt un angle « découverte / utilité », mais avec une accroche situation ou question (pas le produit d'abord).
  19 h 30 : toujours un angle « accroche forte » (humour, mème, pov, question), voir les règles de `angles.md`.
- Lundi : tout angle dont les vidéos sont regardées moins de 2 s en moyenne sur 2 essais est mis de côté 2 semaines.
- Angles disponibles : `angles.md`. En adapter un ou en créer un nouveau, dans les règles de `angles.md`.

## 3. Fabriquer la vidéo

1. Écrire `quotidien/specs/AAAA-MM-JJ-midi.json` ou `-soir.json` (formats ci-dessous).
2. `cd odele-pubs && node render.cjs spec quotidien/specs/<fichier>.json 0.5,2,4,6,8,<fin-0.5>`
   → `out/<nom>.mp4` + planche `sheet-<nom>.jpg`.
3. **Regarder la planche** : textes lisibles, rien de coupé, prix et offres justes, rien dans les zones
   rouges (interface TikTok). Corriger et refaire sinon.
4. **Vidéo de 12 h 30 seulement** : ajouter la musique
   `python3 -I musique.py mux out/<nom>.mp4 out/<nom>-son.mp4` et publier `out/<nom>-son.mp4`.
   La vidéo de 19 h 30 reste muette (le son est ajouté dans TikTok).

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
- S'il n'y a pas de vidéo avatar valable, prendre un autre format.

## 5. Publier (Buffer)

1. `upload_asset` (fichier sur disque : nom + taille exacte, puis `curl --fail-with-body -X PUT --data-binary @fichier "<url>"`).
2. `create_post` : `channelId` TikTok, `mode: "customScheduled"`,
   `schedulingType: "automatic"` pour 12 h 30, `schedulingType: "notification"` pour 19 h 30 (rappel demandé par la propriétaire),
   `dueAt` = aujourd'hui 12:30:00 ou 19:30:00 avec le décalage de Paris (+01:00 en hiver, +02:00 en été),
   `metadata.tiktok`: `{ "title": "…", "isBrandOrganic": true, "isAiGenerated": <true si avatar> }`.
   Si l'heure est déjà passée, ne pas publier ce créneau (le noter dans le journal).
3. Texte du post (légende) :
   - 1re ligne = accroche ou question qui donne envie de commenter.
   - 1 à 2 phrases avec le produit, le prix du jour et une offre vraie.
   - « Lien en bio 🛍️ »
   - 4 à 6 hashtags : 2 larges (#maroquinerie #sacamain…), 2 de niche (#portefeuillefemme…), 1 de saison
     (#ideecadeau, sans « Noël » à partir du 10/12, #saintvalentin à partir de mi-janvier), #odele.
   - Pas de prix barré, pas de « stock limité » ni de compte à rebours inventés, pas de « livré avant Noël ».
   - Pour 19 h 30, la légende doit être complète et prête à coller : la propriétaire ne fait que choisir le son.
4. Vérifier avec `list_posts` que les 2 posts sont bien « scheduled ».

## 6. Garder la trace

- Ajouter les 2 entrées à `journal.json` (date, créneau, produit, format, angle, accroche, prix affiché,
  id du post Buffer, statut).
- Une fois par semaine (le lundi) : `list_posts` avec `includeMetrics: true` sur les 7 derniers jours,
  noter vues / likes / commentaires par post dans `journal.json`, et écrire 3 lignes dans
  `bilan.md` : quels angles marchent, lesquels arrêter. S'en servir pour les choix suivants.
- Commit + push sur la branche de travail. Ne pas committer `out/` ni les planches.

## En cas de problème

- Buffer refuse l'envoi (permissions, canal déconnecté, limite de 10 posts programmés) : ne rien inventer,
  noter l'erreur dans le journal. Le message de fin de la session doit expliquer ce qu'il faut faire.
- Un prix ou une offre n'a pas pu être vérifié : ne pas l'afficher.
