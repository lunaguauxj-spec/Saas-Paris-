"""Vidéo de lancement (minuit), suite du teaser « ombres » : une ombre passe dans le rayon de fenêtre, la lumière s'allume
et la vraie pièce apparaît à sa place. Puis chaque article, accroché devant le mur, défile dans ses coloris ; fin sur la collection.
Les articles sont les vrais détourages ; seul le mur est une texture générée. Format TikTok 9:16.
Usage : python3 minuit.py mur.png spec.json sortie.mp4 [planche.jpg]
spec = {"pieces": [{"nom": "Hivéa", "type": "sac à main effet daim", "prix": "69,90 €", "larg": 700,
                    "coloris": [{"cut": "...png", "nom": "gris bleu"}, ...]}, ...]}"""
import sys, json, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS = 1080, 1920, 30
S = '/tmp/claude-0/s/721190021835/scratchpad/vid/'
FB, FBI, FI = S + 'BodoniModa-normal-400.ttf', S + 'BodoniModa-italic-400.ttf', S + 'Inter-normal-400.ttf'
mur_p, spec_p, sortie = sys.argv[1:4]; planche = sys.argv[4] if len(sys.argv) > 4 else None
spec = json.load(open(spec_p)); P = spec['pieces']
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)

m = Image.open(mur_p).convert('L').resize((W, H), Image.LANCZOS)
L = np.asarray(m).astype(np.float32) / 255; L = 1 + (L - L.mean()) * 0.5
MUR = np.clip(L[..., None] * (np.array([238, 228, 212], np.float32) / 255), 0, 1)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
vign = 1 - 0.38 * (((xx - W / 2) / W) ** 2 + ((yy - H * 0.45) / H) ** 2) * 2.2
AMB = MUR * 0.40 * vign[..., None] * np.array([0.98, 0.94, 0.90])
LUM = MUR * 1.18 * np.array([1.0, 0.95, 0.86])
JOUR = MUR * (1.02 - 0.10 * (1 - vign[..., None])) * np.array([1.0, 0.975, 0.94])   # pièce éclairée

def fenetre(dx):
    c = Image.new('L', (W, H), 0); d = ImageDraw.Draw(c); x0, y0 = 150 + dx, 380
    q = lambda u, v: (x0 + u * 780 + v * 170, y0 + v * 1080 - u * 120)
    d.polygon([q(0, 0), q(1, 0), q(1, 1), q(0, 1)], fill=255)
    d.polygon([q(.482, 0), q(.518, 0), q(.518, 1), q(.482, 1)], fill=0)
    d.polygon([q(0, .408), q(1, .408), q(1, .432), q(0, .432)], fill=0)
    return np.asarray(c.filter(ImageFilter.GaussianBlur(16))).astype(np.float32) / 255

def charger(p, larg):
    im = Image.open(p).convert('RGBA'); im = im.crop(im.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox())
    r = min(larg / im.width, 640 / im.height); im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    a = np.asarray(im.split()[3]) > 128; top = np.where(a.any(1))[0][0]; xs = np.where(a[top:top + 12].any(0))[0]
    return im, (xs.mean(), top)
for p in P:
    for c in p['coloris']: c['im'], c['piv'] = charger(c['cut'], p.get('larg', 700))

def tourner(im, piv, ang, pad=420):
    c = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0)); c.paste(im, (pad, pad))
    return c.rotate(ang, resample=Image.BICUBIC, center=(piv[0] + pad, piv[1] + pad)), pad
def poser(base, im, piv, x, y, ang, a=1.0, ombre=0.34):
    """Article accroché par le haut de l'anse en (x, y), légèrement décollé du mur : ombre portée douce en bas à droite."""
    r, pad = tourner(im, piv, ang); ox, oy = round(x - piv[0] - pad), round(y - piv[1] - pad)
    al = r.split()[3]
    if ombre and a > 0:
        sh = Image.new('L', base.size, 0); sh.paste(al, (ox + 34, oy + 52))
        sh = np.asarray(sh.filter(ImageFilter.GaussianBlur(26))).astype(np.float32) / 255 * ombre * a
        b = np.asarray(base).astype(np.float32) * (1 - sh[..., None] * np.array([1, 1.04, 1.1]))
        base = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8))
    if a < 1: r.putalpha(al.point(lambda v: int(v * a)))
    base = base.convert('RGBA'); base.alpha_composite(r, (ox, oy)); return base.convert('RGB')
def masque_ombre(im, piv, x, y, ang, flou):
    r, pad = tourner(im, piv, ang); r = r.split()[3]
    r = r.transform(r.size, Image.AFFINE, (1, 0.12, -0.12 * (piv[1] + pad), 0, 1, 0), resample=Image.BICUBIC)
    full = Image.new('L', (W, H), 0); full.paste(r, (round(x - piv[0] - pad), round(y - piv[1] - pad)))
    return np.asarray(full.filter(ImageFilter.GaussianBlur(flou))).astype(np.float32) / 255

def texte(img, t, xy, f, col, al=1.0, track=0):
    c = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * al),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * al),), anchor='mm')
    return Image.alpha_composite(img.convert('RGBA'), c).convert('RGB')
F_NOM = ImageFont.truetype(FB, 78); F_TYPE = ImageFont.truetype(FBI, 44); F_CAP = ImageFont.truetype(FI, 27)
F_PRIX = ImageFont.truetype(FI, 34); F_LOGO = ImageFont.truetype(FB, 34); F_FIN = ImageFont.truetype(FB, 84)
ENC, BRUN = (46, 34, 25), (126, 84, 50)
CX, CY = W / 2, 560                                          # point d'accroche (haut de l'anse)

# --- chronologie
OUV, REV = 2.2, 0.9                                          # l'ombre arrive dans le rayon, puis la lumière s'allume
PAR_COL, TRANS = 1.25, 0.55
segs = []; t0 = OUV + REV
for p in P:
    d = PAR_COL * len(p['coloris']) + 0.35 + TRANS; segs.append((t0, d)); t0 += d - TRANS   # la pièce suivante entre pendant que l'autre sort
FIN0 = t0 + TRANS * 0.4; FIN = 4.0; DUR = FIN0 + FIN

def lumiere(t):
    """0 = pénombre + rayon de fenêtre ; 1 = pièce éclairée."""
    return ease((t - OUV) / REV)

def fond(t, sh=None):
    win = fenetre(-14 * t) * ease(t / 1.0); k = lumiere(t)
    lumi = win if sh is None else win * (1 - sh)
    nuit = AMB + (LUM - AMB) * lumi[..., None]
    jour = JOUR + (LUM - JOUR) * (win * 0.35)[..., None]
    img = nuit * (1 - k) + jour * k
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))

def balancement(lt, d):
    """Entrée par la droite en se balançant, sortie par la gauche ; angle et position du point d'accroche."""
    ent = ease(lt / TRANS); sor = ease((lt - d + TRANS) / TRANS)
    x = CX + (W * 0.9) * (1 - ent) - (W * 0.9) * sor
    ang = 12 * (1 - ent) - 12 * sor + 2.2 * math.sin(lt * 2.6) * ent * (1 - sor)
    return x, ang, ent * (1 - sor)

def frame(t):
    p0 = P[0]; c0 = p0['coloris'][0]
    if t < OUV + REV:                                        # l'ombre de la première pièce, puis la révélation
        lt = t / OUV; ent = ease((lt - 0.25) / 0.55)
        x = CX + (W * 0.9) * (1 - ent); ang = 12 * (1 - ent) + 3 * math.sin(t * 2.6) * ent
        k = lumiere(t)
        sh = masque_ombre(c0['im'], c0['piv'], x, CY, ang, 7) * 0.88 * (1 - k)
        im = fond(t, sh)
        if k > 0: im = poser(im, c0['im'], c0['piv'], x, CY, ang, a=k)
        if t < 1.6:
            im = texte(im, 'Minuit.', (W / 2 + 60, 1250), ImageFont.truetype(FBI, 96), ENC, ease((t - 0.3) / 0.5) * (1 - ease((t - 1.2) / 0.4)))
        return im
    if t < FIN0:
        im = fond(t); best = None
        for p, (s0, d) in zip(P, segs):
            lt = t - s0
            if not (0 <= lt < d): continue
            if p is P[0]:
                sor = ease((lt - d + TRANS) / TRANS); x = CX - W * 0.9 * sor; ang = 3 * math.sin(t * 2.6) * (1 - sor) - 12 * sor; vis = 1 - sor
            else:
                x, ang, vis = balancement(lt, d)
            n = len(p['coloris']); i = min(int(max(lt - TRANS * (p is not P[0]), 0) / PAR_COL), n - 1)
            f = (max(lt - TRANS * (p is not P[0]), 0) - i * PAR_COL) / 0.35; c = p['coloris'][i]
            if i > 0 and f < 1:                          # fondu vers le coloris suivant
                prev = p['coloris'][i - 1]; im = poser(im, prev['im'], prev['piv'], x, CY, ang, a=1 - ease(f), ombre=0.34 * (1 - ease(f)))
                im = poser(im, c['im'], c['piv'], x, CY, ang, a=ease(f), ombre=0.34 * ease(f))
            else:
                im = poser(im, c['im'], c['piv'], x, CY, ang)
            if best is None or vis > best[0]: best = (vis, p, c, lt, d)
        if best:
            vis, p, c, lt, d = best
            ta = ease((lt - (0.25 if p is P[0] else TRANS)) / 0.4) * (1 - ease((lt - d + TRANS + 0.3) / 0.3))
            im = texte(im, p['nom'], (W / 2, 1270), F_NOM, ENC, ta)
            im = texte(im, p['type'], (W / 2, 1345), F_TYPE, BRUN, ta)
            im = texte(im, c['nom'].upper() + '   ·   ' + p['prix'], (W / 2, 1420), F_CAP, ENC, ta, track=5)
        return im
    lt = t - FIN0; im = fond(t)                              # fin : toute la collection
    pos = [(300, 520), (780, 520), (300, 980), (780, 980)]
    for j, p in enumerate(P[:4]):
        c = p['coloris'][0]; sm = c['im'].resize((round(c['im'].width * 0.52), round(c['im'].height * 0.52)), Image.LANCZOS)
        piv = (c['piv'][0] * 0.52, c['piv'][1] * 0.52); a = ease((lt - 0.12 * j) / 0.5)
        im = poser(im, sm, piv, pos[j][0], pos[j][1] - 40 * (1 - a) - sm.height * 0.45, 1.5 * math.sin(t * 2 + j), a=a, ombre=0.28)
    im = texte(im, 'Nouvelle collection', (W / 2, 1380), F_FIN, ENC, ease((lt - 0.5) / 0.5))
    im = texte(im, 'DISPONIBLE MAINTENANT  ·  LIEN EN BIO', (W / 2, 1470), F_CAP, BRUN, ease((lt - 0.8) / 0.5), track=5)
    im = texte(im, 'ODELE', (W / 2, 250), F_LOGO, ENC, ease((lt - 1.0) / 0.5), track=16)
    return im

if planche:
    ts = [1.2, 2.6, 3.6, 4.6, 5.9, 7.2, 9.2, 10.4, 12.0, 13.4, FIN0 - 0.4, FIN0 + 0.6, DUR - 0.3]; tw, th = 196, 348
    sh = Image.new('RGB', (tw * len(ts), th))
    for j, t in enumerate(ts): sh.paste(frame(t).resize((tw, th)), (j * tw, 0))
    sh.save(planche); print('DUR', DUR, [round(s, 2) for s, _ in segs]); sys.exit()
rng = np.random.default_rng(11)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sortie], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)):
    f = np.asarray(frame(n / FPS)).astype(np.int16) + rng.normal(0, 2.4, (H, W, 1)).astype(np.int16)
    p.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait()
