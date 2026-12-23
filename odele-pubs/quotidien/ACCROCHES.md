# Accroches (hooks) à réutiliser

Source : TikTok de référence envoyé le 12/12 (@arty_ecom, « 10 hook à tester pour tes produits »,
https://vm.tiktok.com/ZN8CtTkXS/). Le principe : une phrase courte en gros texte sur la première seconde,
qui donne envie de rester. On change d'accroche à chaque vidéo et on note dans `journal.json` laquelle a
servi, pour voir lesquelles marchent le mieux.

Règles ODELE qui restent valables : jamais « cuir » (similicuir), jamais « cabas », pas de fausse rareté
ni de faux avis, pas de marque de luxe citée, un avatar ne se fait jamais passer pour une vraie cliente.

## Les 10 modèles (tels que dans la vidéo)

| # | Modèle | Version ODELE (exemples) |
|---|--------|--------------------------|
| 1 | NE MONTRE PAS ça à ta copine | « NE MONTRE PAS ça à ta copine… » (idée cadeau : sac boîte, petit portefeuille) |
| 2 | Arrête d'acheter des trucs inutiles | « Arrête d'acheter des sacs qui ne ferment pas » / « Arrête de fouiller ton sac pendant 10 minutes » |
| 3 | Envoie ça à ton pote qui… | « Envoie ça à ta pote qui perd TOUJOURS ses clés au fond de son sac » / « … qui a un portefeuille énorme » |
| 4 | « C'est juste ton PRODUIT » | « C'est juste un portefeuille », qu'ils disaient… |
| 5 | Le cadeau parfait | « Le cadeau parfait pour elle (et à moins de 35 €) » — seulement avec le vrai prix du jour |
| 6 | Les NICHE ont BESOIN de ça | « Celles qui ont toujours leur téléphone en main ont BESOIN de ça » (coque porte-cartes) |
| 7 | Accros de NICHE, je l'ai fait pour vous | « Les accros aux petites pochettes de soirée, je l'ai fait pour vous » |
| 8 | NICHE X Action | « Les filles qui sortent ce soir X 1 sac pour tout » / « Pochette de soirée X gros portefeuille » |
| 9 | « Trop dur d'offrir un cadeau aux NICHE » | « Trop dur d'offrir un cadeau à ma mère » → le sac boîte |
| 10 | POV : tu viens d'acheter ton PRODUIT | « POV : tu viens d'acheter ton petit portefeuille ODELE » (scène fictive, jamais présentée comme une vraie cliente) |

## Comment s'en servir dans les vidéos

- Dans la spec `*.voix.json`, la première phrase (`"dit"`) ou le premier `"ecrit"` reprend l'accroche,
  et elle s'affiche en gros dès la 1re seconde.
- Associer l'accroche à l'histoire : n° 3 avec le sac boîte (clés perdues), n° 7 / n° 8 avec le petit
  portefeuille (pochette qui ne ferme pas), n° 6 avec la coque porte-cartes, n° 1 / n° 5 / n° 9 pour les
  idées cadeaux (lot croco).
- Varier : ne pas réutiliser la même accroche deux jours de suite.

## Format de référence n° 2 : « POV déballage » (TikTok envoyé le 12/12, https://vm.tiktok.com/ZN8Cto4Sw/)

Vidéo de 10 s, sans visage, vue « à la première personne » (on ne voit que les mains) :
1. Accroche en gros texte du début à la fin : « NE MONTRE SURTOUT PAS ÇA à une Mère 😱🤫… » (modèle n° 1).
2. 0–3 s : deux mains tiennent un paquet en papier kraft devant le sapin ; coupe aux ciseaux, papier déchiré.
3. 3–5 s : le produit sort du paquet (révélation).
4. 5–8 s : utilisation immédiate en gros plan (on branche, on allume…).
5. 8–10 s : l'effet « waouh » dans la pièce, plan large, lumière de Noël.
6. Légende : « Commente « noel » si vous le voulez ! » → appel à commenter (bon pour l'algorithme).

Adaptation ODELE : mains seules (évite le problème des visages sans expression), paquet kraft avec ruban,
le sac boîte / petit portefeuille / lot croco en 3D fidèle qui sort du papier, ouverture du fermoir, sac porté
à l'épaule devant un miroir, puis carte de fin. Accroche « NE MONTRE SURTOUT PAS ÇA à ta mère… » ; légende
« Commente « ODELE » si tu le veux ». Ne pas promettre de livraison avant Noël.

## Référence n° 3 : « parle comme si tu arrêtais quelqu'un dans la rue » (TikTok envoyé le 19/12, https://vm.tiktok.com/ZN84WBnRm/)

Créateur face caméra, 54 s, titre « Tips pour faire de bonnes créatives ». Son conseil :
la personne qui voit la pub n'est PAS là pour acheter. Fais comme si tu l'arrêtais dans la rue pour lui
présenter ton produit : tu choisis la bonne personne (si le produit est pour les femmes, tu ne vas pas
arrêter un homme) et tu lui parles naturellement, comme à quelqu'un en face de toi, pas comme une pub.

À appliquer dans CHAQUE vidéo ODELE (voix off et sous-titres) :
1. La première phrase interpelle UNE personne précise, en « tu », comme dans la rue :
   « Toi qui sors toujours avec un sac trop lourd… », « Attends, t'as deux secondes ? Regarde ta pochette. »
   Pas de phrase de catalogue (« Découvrez notre nouveau… », « Le sac idéal pour toutes les occasions »).
2. Une seule cible par vidéo, et le texte parle comme elle : femme pour le sac boîte, le lot croco, la coque
   et le petit portefeuille ; pour le porte-cartes, soit elle (« pour ton copain »), soit lui directement.
3. Ton oral et simple : phrases courtes, mots de tous les jours (« franchement », « regarde », « t'as vu »),
   comme une amie qui montre un truc. Pas de superlatifs vides ni de faux enthousiasme.
4. D'abord son problème à elle (pochette qui ne ferme pas, sac qui s'affaisse, cartes perdues au fond du sac),
   ensuite le produit, le prix et « lien en bio » à la fin seulement.
5. Avatar : face caméra quand c'est possible, regard vers l'objectif, comme si elle parlait à la personne
   arrêtée. L'avatar reste présenté comme contenu IA (isAiGenerated) et ne se fait jamais passer pour une cliente.

## Avatar qui parle face caméra (depuis le 21/12)
- Plan `{"type": "3d", "histoire": "parle-r", "plan": "rue"}` : décors `rue`, `marche`, `bureau`, `studio`, et personnage en option avec `"rue:Megan"` (Martha par défaut). La bouche suit la voix (voixoff.py ajoute `spec.bouche`).
- Pas de `"legende": "haut"` sur ces plans : les sous-titres restent sur la poitrine, pas sur le visage.
- Une seule histoire 3D par vidéo : les plans face caméra s'alternent avec des plans photo ou produit, jamais avec une autre histoire 3D.
- Elle interpelle et explique, sans jamais témoigner (pas de « moi je l'utilise depuis… ») : c'est un personnage généré, et la vidéo est marquée contenu IA.
- Rendu lent : environ 13 min pour 19 s de vidéo.

## Lot croco : rouge seulement (depuis le 23/12)

Le noir et le marron du lot sac + portefeuille ne sont plus disponibles. Ne plus les montrer ni les citer : uniquement le rouge.
