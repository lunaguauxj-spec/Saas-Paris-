"""Pub « motion design » (fond crème, gros chiffres rouges, fiche produit animée) avec les vrais détourages ODELE.
4 pièces -> 12 coloris (pastilles) -> mur de tous les coloris -> « Choisissez la pièce / Puis la couleur / Ajoutez au panier »
-> livraison offerte -> offre par lot réelle de la boutique. Format TikTok 9:16.
Usage : python3 pub_motion.py dossier_detoures sortie.mp4 [planche.jpg]"""
import sys, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS = 1080, 1920, 30
S = '/tmp/claude-0/s/721190021835/scratchpad/vid/'
FB, FBI, FI = S + 'BodoniModa-normal-400.ttf', S + 'BodoniModa-italic-400.ttf', S + 'Inter-normal-400.ttf'
D, sortie = sys.argv[1], sys.argv[2]; planche = sys.argv[3] if len(sys.argv) > 3 else None
CREME, ENC, ROUGE, GRIS, BLANC = (240, 235, 226), (30, 24, 20), (150, 24, 32), (128, 118, 108), (252, 250, 247)
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)
def eout(k): k = min(max(k, 0), 1); return 1 - (1 - k) ** 3
def back(k):
    k = min(max(k, 0), 1); c = 1.6; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2
FONTS = {}
def F(path, size):
    k = (path, size)
    if k not in FONTS: FONTS[k] = ImageFont.truetype(path, size)
    return FONTS[k]
def charger(nom):
    im = Image.open(f'{D}/odele-detoure-{nom}.png').convert('RGBA'); return im.crop(im.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox())
CUT = {k: charger(k) for k in ['heloise-grisbleu', 'heloise-chocolat', 'suzanne-cognac', 'suzanne-noir', 'besace-chocolat',
                               'lise-rouge', 'lise-noir', 'lise-rose', 'orvane-marbre']}
CACHE = {}
def taille(k, larg, haut):
    im = CUT[k]; r = min(larg / im.width, haut / im.height); key = (k, round(r * 500))
    if key not in CACHE: CACHE[key] = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.LANCZOS)
    return CACHE[key]
def poser(img, k, cx, cy, larg, haut, a=1.0, ombre=True):
    s = taille(k, larg, haut)
    if a <= 0.01: return
    if ombre:
        o = Image.new('L', (s.width + 160, 120), 0); ImageDraw.Draw(o).ellipse((80, 40, 80 + s.width, 80), fill=int(70 * a))
        o = o.filter(ImageFilter.GaussianBlur(18)); img.paste((90, 70, 55), (round(cx - s.width / 2 - 80), round(cy + s.height / 2 - 62)), o)
    if a < 1: s = s.copy(); s.putalpha(s.split()[3].point(lambda v: int(v * a)))
    img.paste(s, (round(cx - s.width / 2), round(cy - s.height / 2)), s)
def texte(img, t, xy, f, col, a=1.0, ancre='mm', track=0):
    if a <= 0.01: return
    c = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * a),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * a),), anchor=ancre)
    img.alpha_composite(c)
def titre(img, droit, ital, y, a=1.0):
    """« Choisissez » en romain + « la pièce. » en italique rouge, centrés."""
    f1, f2 = F(FB, 64), F(FBI, 64); w1 = f1.getlength(droit + ' '); w2 = f2.getlength(ital); x = W / 2 - (w1 + w2) / 2
    texte(img, droit, (x, y), f1, ENC, a, 'lm'); texte(img, ital, (x + w1, y), f2, ROUGE, a, 'lm')
def logo(img, a=1.0): texte(img, 'ODELE', (W / 2, 200), F(FB, 34), ENC, a, track=14)
def carte(img, box, a=1.0, r=36):
    x0, y0, x1, y1 = box; sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 22, x1, y1 + 22), r, fill=(60, 45, 30, int(55 * a)))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(26)))
    c = Image.new('RGBA', img.size, (0, 0, 0, 0)); ImageDraw.Draw(c).rounded_rectangle(box, r, fill=BLANC + (int(255 * a),)); img.alpha_composite(c)

PIECES = [('Hivéa', 'Sac à main effet daim', '69,90 €', [('gris bleu', (104, 116, 128), 'heloise-grisbleu'), ('chocolat', (74, 53, 48), 'heloise-chocolat')]),
          ('Journelle', 'Besace effet daim', '49,90 €', [('cognac', (150, 72, 40), 'suzanne-cognac'), ('noir', (29, 27, 26), 'suzanne-noir'), ('chocolat', (75, 46, 38), 'besace-chocolat')]),
          ('Feuillet', 'Porte-cartes effet croco', '29,90 €', [('noir', (29, 27, 26), 'lise-noir'), ('rouge', (163, 21, 27), 'lise-rouge'), ('vert', (47, 90, 60), None),
                                                            ('fuchsia', (194, 24, 91), None), ('rose', (229, 154, 168), 'lise-rose'), ('blanc', (239, 234, 226), None)]),
          ('Orvane', 'Sac croco & portefeuille', '99,90 €', [('rouge', (176, 18, 24), 'orvane-marbre')])]
TOUS = [c for p in PIECES for c in p[3]]                        # les 12 coloris réellement en vente
IMGS = [c[2] for c in TOUS if c[2]]
import os
SOLO = int(os.environ['SOLO']) if os.environ.get('SOLO') else None          # pub d'une seule pièce (index dans PIECES)
MOTS = {'Hivéa': ('sac.', 'le'), 'Journelle': ('besace.', 'la'), 'Feuillet': ('porte-cartes.', 'le'), 'Orvane': ('ensemble.', 'le')}
ART = 'la'
if SOLO is not None:
    TOUS = PIECES[SOLO][3]; IMGS = [c[2] for c in TOUS if c[2]]; ART = MOTS[PIECES[SOLO][0]][1]
NC = str(len(TOUS))

T = [0, 2.2, 4.8, 7.2, 13.4, 15.4, 18.6]                         # débuts des scènes, fin
DUR = T[-1]
def scene_pieces(img, t):
    k = ease(t / 0.4) * (1 - ease((t - 1.9) / 0.3))
    if SOLO is not None:
        texte(img, '1', (W / 2, 470), F(FBI, 250), ROUGE, k); texte(img, MOTS[PIECES[SOLO][0]][0], (W / 2, 640), F(FB, 66), ENC, k)
        a = back((t - 0.25) / 0.5) * (1 - ease((t - 1.9) / 0.3)); s_ = max(a, 0.01)
        poser(img, IMGS[0], W / 2, 1150, 640 * s_, 520 * s_, a=min(1, a)); return
    texte(img, '4', (W / 2, 470), F(FBI, 250), ROUGE, k); texte(img, 'pièces.', (W / 2, 640), F(FB, 66), ENC, k)
    pos = [(310, 1010, 'heloise-grisbleu', 'HIVÉA'), (770, 1010, 'suzanne-cognac', 'JOURNELLE'), (310, 1390, 'lise-rouge', 'FEUILLET'), (770, 1390, 'orvane-marbre', 'ORVANE')]
    for j, (x, y, kk, nom) in enumerate(pos):
        a = back((t - 0.25 - 0.12 * j) / 0.45) * (1 - ease((t - 1.9) / 0.3)); s = max(a, 0.01)
        poser(img, kk, x, y + 30 * (1 - min(a, 1)), 360 * s, 270 * s, a=min(1, a))
        texte(img, nom, (x, y + 185), F(FI, 24), GRIS, min(1, a) * k, track=6)
def scene_coloris(img, t):
    k = ease(t / 0.35) * (1 - ease((t - 2.35) / 0.25))
    texte(img, NC, (W / 2, 470), F(FBI, 250), ROUGE, k); texte(img, 'coloris.', (W / 2, 640), F(FB, 66), ENC, k)
    n = len(TOUS); cx, cy, R = W / 2, 1150, 330
    for j, (nom, col, _) in enumerate(TOUS):
        a = back((t - 0.2 - 0.09 * j) / 0.35) * (1 - ease((t - 2.35) / 0.25)); ang = -math.pi / 2 + 2 * math.pi * j / n
        x, y = cx + R * math.cos(ang), cy + R * math.sin(ang); r = 30 * max(a, 0)
        if r > 1:
            d = ImageDraw.Draw(img); d.ellipse((x - r, y - r, x + r, y + r), fill=col + (int(255 * min(1, a)),), outline=(210, 202, 190, int(255 * min(1, a))) if nom == 'blanc' else None, width=2)
    i = min(int(max(t - 0.2, 0) / 0.26), len(IMGS) - 1)
    poser(img, IMGS[i], cx, cy, 380, 300, a=k)
def scene_mur(img, t):
    k = ease(t / 0.3) * (1 - ease((t - 2.15) / 0.25))
    off = 90 * t; cw, ch = 250, 210
    for r in range(-1, 10):
        for c in range(-1, 6):
            kk = IMGS[(r * 5 + c * 2) % len(IMGS)]
            x = c * cw + 20 + (r % 2) * 125 - off * 0.6; y = r * ch - off + 120
            if -200 < x < W + 200 and -200 < y < H + 200: poser(img, kk, x, y, 190, 150, a=k, ombre=False)
    v = Image.new('RGBA', img.size, CREME + (0,)); vd = ImageDraw.Draw(v)
    carte(img, (190, 760, 890, 1180), a=k * back((t - 0.25) / 0.5) if t > 0.25 else 0)
    ka = ease((t - 0.4) / 0.4) * (1 - ease((t - 2.15) / 0.25))
    texte(img, NC, (W / 2, 880), F(FBI, 170), ROUGE, ka)
    texte(img, "façons d'avoir", (W / 2, 1020), F(FB, 54), ENC, ka)
    f1, f2 = F(FB, 54), F(FBI, 54); w1 = f1.getlength(ART + ' '); w2 = f2.getlength('vôtre.'); x = W / 2 - (w1 + w2) / 2
    texte(img, ART + ' ', (x, 1090), f1, ENC, ka, 'lm'); texte(img, 'vôtre.', (x + w1, 1090), f2, ROUGE, ka, 'lm')
def fiche(img, t, piece, coul, tap=0.0, ajoute=0.0, a=1.0, titre_t=('', '')):
    nom, typ, prix, cols = PIECES[piece]; c = cols[coul]
    titre(img, titre_t[0], titre_t[1], 420, a)
    box = (120, 520, 960, 1560); carte(img, box, a)
    poser(img, c[2], W / 2, 860, 560, 430, a=a)
    texte(img, nom, (180, 1170), F(FB, 58), ENC, a, 'lm'); texte(img, prix, (900, 1170), F(FI, 34), ENC, a, 'rm')
    texte(img, typ + ' · ' + c[0], (180, 1225), F(FI, 26), GRIS, a, 'lm')
    d = ImageDraw.Draw(img); x = 180                              # onglets des pièces
    for j, p in enumerate(PIECES):
        w = F(FI, 24).getlength(p[0]) + 44
        if j == piece: d.rounded_rectangle((x, 1265, x + w, 1315), 25, fill=ENC + (int(255 * a),))
        else: d.rounded_rectangle((x, 1265, x + w, 1315), 25, outline=(205, 196, 184, int(255 * a)), width=2)
        texte(img, p[0], (x + w / 2, 1290), F(FI, 24), BLANC if j == piece else ENC, a); x += w + 14
    x = 200                                                       # pastilles des coloris de la pièce
    for j, (cn, col, _) in enumerate(cols):
        r = 22; d.ellipse((x - r, 1370 - r, x + r, 1370 + r), fill=col + (int(255 * a),), outline=(205, 196, 184, int(255 * a)) if cn == 'blanc' else None, width=2)
        if j == coul: d.ellipse((x - r - 8, 1370 - r - 8, x + r + 8, 1370 + r + 8), outline=ENC + (int(255 * a),), width=3)
        x += 72
    col_b = tuple(int(ENC[i] + (ROUGE[i] - ENC[i]) * ajoute) for i in range(3))
    d.rounded_rectangle((180, 1430, 900, 1510), 40, fill=col_b + (int(255 * a),))
    texte(img, 'Ajouté au panier' if ajoute > 0.5 else 'Ajouter au panier', (W / 2, 1470), F(FI, 30), BLANC, a)
    if tap > 0:                                                   # le doigt qui appuie
        r = 40 + 50 * tap; al = int(140 * (1 - tap) * a)
        d.ellipse((W / 2 - r, 1470 - r, W / 2 + r, 1470 + r), outline=(255, 255, 255, al), width=5)
def scene_fiche(img, t):
    a = ease(t / 0.3) * (1 - ease((t - 5.95) / 0.25))
    if SOLO is not None:
        ok = [j for j, c in enumerate(PIECES[SOLO][3]) if c[2]]
        if t < 4.2:
            coul = ok[min(int(t / (4.2 / len(ok))), len(ok) - 1)]; fiche(img, t, SOLO, coul, a=a, titre_t=('Choisissez', 'la couleur.'))
        else:
            lt = t - 4.6; fiche(img, t, SOLO, ok[0], tap=ease(lt / 0.5) if lt > 0 else 0, ajoute=ease((lt - 0.15) / 0.3), a=a, titre_t=('Ajoutez', 'au panier.'))
        return
    if t < 2.2:                                                   # choisissez la pièce
        piece = min(int(t / 0.7), 3); fiche(img, t, piece, 0, a=a, titre_t=('Choisissez', 'la pièce.'))
    elif t < 4.2:                                                 # puis la couleur (Journelle)
        coul = min(int((t - 2.2) / 0.62), 2); fiche(img, t, 1, coul, a=a, titre_t=('Puis', 'la couleur.'))
    else:                                                         # ajoutez au panier
        lt = t - 4.6; fiche(img, t, 1, 0, tap=ease(lt / 0.5) if lt > 0 else 0, ajoute=ease((lt - 0.15) / 0.3), a=a, titre_t=('Ajoutez', 'au panier.'))
def scene_livre(img, t):
    a = ease(t / 0.3) * (1 - ease((t - 1.75) / 0.25))
    titre(img, 'Livraison', 'offerte.', 560, a)
    texte(img, 'SUR TOUTES LES COMMANDES', (W / 2, 650), F(FI, 26), GRIS, a, track=6)
    d = ImageDraw.Draw(img); cx, cy = W / 2, 1080; k = back((t - 0.15) / 0.5); s = 1.0 * max(k, 0.01)
    w, h, top = 330 * s, 230 * s, 120 * s; ap = int(255 * a)
    d.polygon([(cx - w, cy - h / 3), (cx, cy), (cx, cy + h * 1.4), (cx - w, cy + h)], fill=(196, 148, 98, ap))
    d.polygon([(cx, cy), (cx + w, cy - h / 3), (cx + w, cy + h), (cx, cy + h * 1.4)], fill=(176, 128, 82, ap))
    fer = ease((t - 0.5) / 0.6)
    d.polygon([(cx - w, cy - h / 3), (cx, cy - h * 0.66), (cx + w, cy - h / 3), (cx, cy)], fill=(214, 170, 120, ap))
    if fer > 0:                                                   # le scotch rouge qui ferme le carton
        m1 = ((2 * cx - w) / 2, (2 * cy - h / 3 - h * 0.66) / 2); m2 = ((2 * cx + w) / 2, (2 * cy - h / 3) / 2)
        e = (m1[0] + (m2[0] - m1[0]) * fer, m1[1] + (m2[1] - m1[1]) * fer); tw = 16 * s
        d.polygon([(m1[0], m1[1] - tw), (e[0], e[1] - tw), (e[0], e[1] + tw), (m1[0], m1[1] + tw)], fill=ROUGE + (ap,))
    texte(img, 'ODELE', (cx - w / 2, cy + h * 0.6), F(FB, max(8, int(40 * s))), (120, 80, 45), a * ease((t - 0.6) / 0.3), track=8)
def scene_fin(img, t):
    a = ease(t / 0.4); logo(img, a)
    texte(img, '−10 %', (W / 2, 700), F(FBI, 210), ROUGE, ease((t - 0.2) / 0.4))
    texte(img, 'dès 3 articles', (W / 2, 860), F(FB, 60), ENC, ease((t - 0.4) / 0.4))
    texte(img, '−5 % dès 2 articles · sans code', (W / 2, 950), F(FI, 30), GRIS, ease((t - 0.6) / 0.4))
    texte(img, 'odelemaroquinerie.com', (W / 2, 1140), F(FBI, 54), ENC, ease((t - 0.9) / 0.4))
    texte(img, ('4 PIÈCES' if SOLO is None else PIECES[SOLO][0].upper() + ' · ' + PIECES[SOLO][2]) + '  ·  ' + NC + ' COLORIS  ·  LIVRAISON OFFERTE', (W / 2, 1220), F(FI, 24), GRIS, ease((t - 1.1) / 0.4), track=5)
SCENES = [scene_pieces, scene_coloris, scene_mur, scene_fiche, scene_livre, scene_fin]
def frame(t):
    img = Image.new('RGBA', (W, H), CREME + (255,))
    j = max(i for i in range(len(SCENES)) if T[i] <= t)
    SCENES[j](img, t - T[j])
    if j < 5: logo(img)
    return img.convert('RGB')
if planche:
    ts = [1.2, 2.0, 3.4, 4.4, 5.8, 8.2, 10.2, 12.4, 14.4, 17.5]; tw, th = 216, 384; s = Image.new('RGB', (tw * len(ts), th))
    for i, t in enumerate(ts): s.paste(frame(t).resize((tw, th)), (i * tw, 0))
    s.save(planche); sys.exit()
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sortie], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)): p.stdin.write(frame(n / FPS).tobytes())
p.stdin.close(); p.wait()
