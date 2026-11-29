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
