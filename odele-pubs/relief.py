"""Prépare un produit détouré pour la 3D des vidéos fiches (fiche3d.html).

Sortie : <nom>-tex.png (photo d'origine, bords nettoyés) et <nom>-h.png (carte de hauteur : le volume
est déduit de la silhouette, le produit garde ses vrais pixels comme texture).

  python3 relief.py detoure.png sortie_prefixe [plat]
"""
import sys
import numpy as np, cv2
from PIL import Image


def main(src, out, plat=False):
    im = Image.open(src).convert('RGBA')
    s = 1024 / max(im.size)
    im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    a = np.array(im).astype(np.float32)
    al = a[:, :, 3]
    m = (al > 128).astype(np.uint8)
    # bords : alpha resserré d'1 px, couleur du bord reprise de l'intérieur (pas de liseré du fond d'origine)
    solide = (al > 250).astype(np.float32)
    inter = cv2.dilate(a[:, :, :3] * solide[:, :, None], np.ones((5, 5), np.uint8))
    bord = (al > 0) & (al <= 250)
    a[:, :, :3] = np.where(bord[:, :, None], inter, a[:, :, :3])
    al2 = cv2.GaussianBlur(cv2.erode(al, np.ones((3, 3), np.uint8)), (0, 0), 0.7)
    a[:, :, 3] = al2
    # marge pour la géométrie
    pad = 16
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    m = np.pad(m, pad)
    Image.fromarray(a.astype(np.uint8)).save(out + '-tex.png')
    d = cv2.distanceTransform(m, cv2.DIST_L2, 5)
    if plat:
        h = np.clip(d / 6.0, 0, 1)                          # plaque fine aux bords arrondis
    else:
        D = 0.16 * max(m.shape)                            # rayon d'arrondi : bords ronds, centre bombé
        x = np.clip(d / D, 0, 1)
        h = 1 - (1 - x) ** 2                              # bord en pente douce : pas de texture étirée sur les côtés
        h = cv2.GaussianBlur(h, (0, 0), 3)
    h = h * m
    Image.fromarray((h * 255).astype(np.uint8)).save(out + '-h.png')
    print(out, a.shape[1], a.shape[0])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], len(sys.argv) > 3 and sys.argv[3] == 'plat')
