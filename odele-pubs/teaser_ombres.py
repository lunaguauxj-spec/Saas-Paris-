"""Teaser « ce soir, minuit » : on ne montre aucun produit, seulement leurs ombres.
Un rayon de lumière de fenêtre sur un mur crème ; chaque article passe dans la lumière et n'y laisse que sa silhouette,
puis la date du lancement. Format TikTok 9:16.
Usage : python3 teaser_ombres.py mur.png sortie.mp4 [planche.jpg] -- detoure1.png detoure2.png ..."""
import sys, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS = 1080, 1920, 30
S = '/tmp/claude-0/s/721190021835/scratchpad/vid/'
FB, FBI, FI = S + 'BodoniModa-normal-400.ttf', S + 'BodoniModa-italic-400.ttf', S + 'Inter-normal-400.ttf'
a = sys.argv[1:]; i = a.index('--'); cuts_p = a[i + 1:]; a = a[:i]
mur_p, sortie = a[0], a[1]; planche = a[2] if len(a) > 2 else None
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)

# --- le mur : texture d'enduit, ramenée à un crème chaud, contraste adouci
m = Image.open(mur_p).convert('L').resize((W, H), Image.LANCZOS)
L = np.asarray(m).astype(np.float32) / 255; L = 1 + (L - L.mean()) * 0.55
CREME = np.array([238, 228, 212], np.float32) / 255
MUR = np.clip(L[..., None] * CREME[None, None, :], 0, 1)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
vign = 1 - 0.38 * (((xx - W / 2) / W) ** 2 + ((yy - H * 0.45) / H) ** 2) * 2.2
AMB = MUR * 0.40 * vign[..., None] * np.array([0.98, 0.94, 0.90])          # pièce dans la pénombre
LUM = MUR * 1.18 * np.array([1.0, 0.95, 0.86])                             # lumière chaude de fin de journée

def fenetre(dx):
    """Tache de lumière d'une fenêtre à croisillons, projetée en biais sur le mur."""
    c = Image.new('L', (W, H), 0); d = ImageDraw.Draw(c)
    x0, y0 = 150 + dx, 380
    def q(u, v):  # u, v dans [0,1] -> point du parallélogramme
        return (x0 + u * 780 + v * 170, y0 + v * 1080 - u * 120)
    d.polygon([q(0, 0), q(1, 0), q(1, 1), q(0, 1)], fill=255)
    for u in (0.5,):  # montant
        d.polygon([q(u - .018, 0), q(u + .018, 0), q(u + .018, 1), q(u - .018, 1)], fill=0)
    for v in (0.42,):  # traverse
        d.polygon([q(0, v - .012), q(1, v - .012), q(1, v + .012), q(0, v + .012)], fill=0)
    return np.asarray(c.filter(ImageFilter.GaussianBlur(16))).astype(np.float32) / 255

def charger(p):
    im = Image.open(p).convert('RGBA'); al = im.split()[3]
    return al.crop(al.point(lambda v: 255 if v > 30 else 0).getbbox())
CUTS = []
for p in cuts_p:
    al = charger(p); r = 640 / max(al.width, al.height * 0.9); al = al.resize((round(al.width * r), round(al.height * r)), Image.LANCZOS)
    arr = np.asarray(al) > 128; rows = np.where(arr.any(1))[0]; top = rows[0]
    xs = np.where(arr[top:top + 12].any(0))[0]; CUTS.append((al, (xs.mean(), top)))

def ombre(k, x, y, ang, sc=1.0, flou=7):
    """Masque d'ombre de l'article k, accroché par le haut de l'anse au point (x, y)."""
    al, (px, py) = CUTS[k]
    if sc != 1: al = al.resize((max(1, round(al.width * sc)), al.height)); px *= sc
    pad = 500; c = Image.new('L', (al.width + 2 * pad, al.height + 2 * pad), 0); c.paste(al, (pad, pad))
    c = c.rotate(ang, resample=Image.BICUBIC, center=(px + pad, py + pad))
    c = c.transform(c.size, Image.AFFINE, (1, 0.12, -0.12 * (py + pad), 0, 1, 0), resample=Image.BICUBIC)  # projection en biais
    full = Image.new('L', (W, H), 0); full.paste(c, (round(x - px - pad), round(y - py - pad)))
    return np.asarray(full.filter(ImageFilter.GaussianBlur(flou))).astype(np.float32) / 255

def texte(img, t, xy, f, col, al=1.0, track=0):
    c = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * al),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * al),), anchor='mm')
    return Image.alpha_composite(img.convert('RGBA'), c).convert('RGB')
F_PH = ImageFont.truetype(FBI, 88); F_CAP = ImageFont.truetype(FI, 28); F_DATE = ImageFont.truetype(FB, 200)
F_MIN = ImageFont.truetype(FBI, 112); F_LOGO = ImageFont.truetype(FB, 34)
ENC = (52, 38, 28)

OUV, PAS, FIN = 2.0, 1.75, 3.4
N = len(CUTS); T1 = OUV; T2 = T1 + PAS * N; DUR = T2 + FIN
def frame(t):
    allume = ease(t / 1.1)
    win = fenetre(-14 * t) * allume                         # la lumière glisse doucement (le soleil tourne)
    sh = np.zeros((H, W), np.float32)
    if T1 - 0.3 < t < T2 + 0.2:
        for k in range(N):
            lt = (t - T1 - k * PAS) / PAS                       # 0 -> 1 pendant le passage de l'article k
            if -0.25 < lt < 1.2:
                ent = ease(lt / 0.35); sor = ease((lt - 0.72) / 0.4)
                x = W + 520 - (W / 2 + 520 + 40) * ent - (W / 2 + 700) * sor
                y = 640 + 30 * math.sin(lt * 5) - 90 * sor
                ang = 9 * math.sin(lt * 7.5) * (1 - 0.6 * ent) + 14 * (1 - ent) - 10 * sor
                sc = 1.0
                if k == N - 1 and len(CUTS) > 3:               # le porte-cartes tourne sur lui-même
                    sc = max(0.12, abs(math.cos(lt * 4.2)))
                sh = np.maximum(sh, ombre(k, x, y, ang, sc, flou=6 + 6 * (1 - ent) + 8 * sor) * 0.88)
    lumi = win * (1 - sh)
    img = AMB + (LUM - AMB) * lumi[..., None]
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    if t < T1 + 0.2:
        al = ease((t - 0.5) / 0.6) * (1 - ease((t - T1 + 0.25) / 0.4))
        im = texte(im, 'Ce soir,', (W / 2 + 60, 900), F_PH, ENC, al)
        im = texte(im, 'quelque chose arrive.', (W / 2 + 60, 1010), F_PH, ENC, al * ease((t - 0.9) / 0.5))
    if t > T2 - 0.1:
        lt = t - T2
        im = texte(im, 'NOUVELLE COLLECTION', (W / 2 + 70, 760), F_CAP, ENC, ease(lt / 0.5), track=10)
        im = texte(im, '24.12', (W / 2 + 70, 930), F_DATE, ENC, ease((lt - 0.25) / 0.6))
        im = texte(im, 'à minuit', (W / 2 + 70, 1090), F_MIN, (126, 84, 50), ease((lt - 0.6) / 0.6))
        im = texte(im, 'ODELE', (W / 2 + 70, 1260), F_LOGO, ENC, ease((lt - 1.0) / 0.6), track=16)
    return im
if planche:
    ts = [0.6, 1.6, 2.6, 3.4, 4.4, 5.2, 6.1, 7.0, 8.0, 10.5]; tw, th = 216, 384; s = Image.new('RGB', (tw * len(ts), th))
    for j, t in enumerate(ts): s.paste(frame(t).resize((tw, th)), (j * tw, 0))
    s.save(planche); sys.exit()
rng = np.random.default_rng(7)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sortie], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)):
    f = np.asarray(frame(n / FPS)).astype(np.int16) + rng.normal(0, 2.6, (H, W, 1)).astype(np.int16)
    p.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait()
