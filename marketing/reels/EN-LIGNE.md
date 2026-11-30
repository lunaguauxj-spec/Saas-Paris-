# Vidéos ODELE en ligne sur la boutique

- Chaque fiche produit a sa vidéo en 2e position dans la galerie (lecture automatique, sans son, en boucle).
  Le porte-cartes et le petit portefeuille partagent la vidéo « petits formats ».
- Page d'accueil : section « ODELE en vidéo » (7 vidéos cliquables, sous la bande « Livraison offerte… »).
  Elle mène à chaque produit ; la carte « Les offres ODELE » mène à toute la collection.

## Retirer ou modifier

- Masquer toute la section de l'accueil : Boutique en ligne → Thèmes → Personnaliser → section « ODELE vidéos »
  → décocher « Afficher les vidéos » (ou cliquer sur l'œil). Pour la remettre, recocher.
- Retirer une vidéo d'un seul produit de l'accueil : dans la même section, supprimer son bloc.
- Retirer la vidéo d'une fiche produit : Produits → le produit → Médias → sélectionner la vidéo → Supprimer.
- Désactiver la lecture automatique dans les fiches : demander à Claude (ligne `video_autoplay: true`
  dans snippets/product-media.liquid).

## Vidéo en premier sur les fiches produit

La vidéo s'affiche en premier dans la galerie de chaque fiche (carte 9:16 sur fond sable),
tant que le client n'a pas cliqué sur un coloris. Dès qu'il choisit un coloris, la photo de ce coloris
passe devant, comme avant. Les vignettes des collections et de l'accueil gardent les photos.
Pour revenir à la photo en premier : demander à Claude (bloc « ODELE : la vidéo du produit en premier »
dans snippets/product-media-gallery-content.liquid).
