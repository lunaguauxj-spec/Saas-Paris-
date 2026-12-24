"""Vidéo fiche « Coloris » (style validé) : fond teinté par coloris, nom géant derrière, article détouré qui flotte avec son ombre,
passage au coloris suivant par un cercle qui s'ouvre, fin sur tous les coloris côte à côte.
Usage : python3 coloris.py spec.json sortie.mp4 [planche.jpg]
spec = {"nom": "Hivéa", "sous": "sac à main effet daim", "larg": 760, "items": [{"cut": "...png", "nom": "gris bleu"}, ...]}"""
import sys, json, math, subprocess, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS = 1080, int(os.environ.get('ODELE_H', 1350)), 30
B = 0 if H <= 1350 else 360; T = 0 if H <= 1350 else 130   # marges hautes/basses du format TikTok 9:16
S = '/tmp/claude-0/s/721190021835/scratchpad/vid/'
FB, FBI, FI = S + 'BodoniModa-normal-400.ttf', S + 'BodoniModa-italic-400.ttf', S + 'Inter-normal-400.ttf'
CREME, ENCRE, GRIS = (241, 236, 228), (34, 26, 20), (110, 92, 78)
spec = json.load(open(sys.argv[1])); items = spec['items']; N = len(items)
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)
def eout(k): k = min(max(k, 0), 1); return 1 - (1 - k) ** 3
def charger(p):
    im = Image.open(p).convert('RGBA'); a = im.split()[3]
    im = im.crop(a.point(lambda v: 255 if v > 24 else 0).getbbox())
    return im
for it in items:
    it['im'] = charger(it['cut'])
    px = np.array(it['im']).reshape(-1, 4); px = px[px[:, 3] > 200][:, :3].astype(float)
    moy = px.mean(0) if len(px) else np.array(CREME)
    it['fond'] = tuple(int(c) for c in np.array(it.get('fond', CREME if 'fond' not in it else it['fond'])) * 0 + (np.array(CREME) * 0.80 + moy * 0.20)) if 'fond' not in it else tuple(it['fond'])
cache = {}
def taille(it, larg, haut_max):
    im = it['im']; r = min(larg / im.width, haut_max / im.height); key = (id(it), round(r * 1000))
    if key not in cache: cache[key] = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.LANCZOS)
    return cache[key]
def ombre(fond, cx, bas, larg, haut):
    o = Image.new('L', (W, H), 0); w = larg * 0.42 * (1 - haut / 260)
    ImageDraw.Draw(o).ellipse((cx - w, bas - 20, cx + w, bas + 32), fill=int(95 * (1 - haut / 90)))
    return Image.composite(Image.new('RGB', (W, H), (60, 45, 35)), fond, o.filter(ImageFilter.GaussianBlur(22)))
def poser(fond, it, cx, cy, larg, haut_max, haut=0, a=1.0, ombre_on=True):
    s = taille(it, larg, haut_max)
    if ombre_on: fond = ombre(fond, cx, cy + s.height / 2, s.width, haut)
    if a < 1: s = s.copy(); s.putalpha(s.split()[3].point(lambda v: int(v * a)))
    fond = fond.copy(); fond.paste(s, (round(cx - s.width / 2), round(cy - s.height / 2 - haut)), s); return fond
def texte(im, t, xy, f, col, a=1.0, track=0):
    c = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * a),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * a),), anchor='mm')
    return Image.alpha_composite(im.convert('RGBA'), c).convert('RGB')
F_LOGO = ImageFont.truetype(FB, 30); F_CAP = ImageFont.truetype(FI, 26); F_T = ImageFont.truetype(FB, 64); F_TI = ImageFont.truetype(FBI, 56)
mot = spec['nom'].upper(); tg = 300
while ImageFont.truetype(FB, tg).getlength(mot) > W * 0.9: tg -= 10
GEANT = ImageFont.truetype(FB, tg)
GEANTS = {}
def geant(m):                                            # mot géant propre à un article (« mot » dans la spec), sinon le nom
    if m == mot: return GEANT
    if m not in GEANTS:
        g = 300
        while ImageFont.truetype(FB, g).getlength(m) > W * 0.9: g -= 10
        GEANTS[m] = ImageFont.truetype(FB, g)
    return GEANTS[m]
LARG = spec.get('larg', 760); HMAX = spec.get('haut', 820)
def logo(im): return texte(im, 'ODELE', (W / 2, 80 + T), F_LOGO, ENCRE, track=12)
def scene(i, t):
    it = items[i]; sens = -1 if i % 2 == 0 else 1
    im = Image.new('RGB', (W, H), it['fond'])
    m = it.get('mot', mot).upper(); im = texte(im, m, (W / 2 + sens * (60 - 40 * t), H * 0.43), geant(m), tuple(int(c * 0.9) for c in it['fond']))
    haut = 10 + 10 * math.sin(t * 1.6 + i)
    z = it.get('zoom', 1.0); cx, cy = W / 2, H * 0.52
    if z > 1:                                            # plan rapproché sur un détail (mêmes pixels, plus grand)
        z *= 1 + 0.04 * ease(t / 3); s0 = taille(it, LARG * z, HMAX * z); fx, fy = it.get('focus', [0.5, 0.5])
        cx = W / 2 - (fx - 0.5) * s0.width; cy = H * 0.5 - (fy - 0.5) * s0.height
        im = poser(im, it, cx, cy, LARG * z, HMAX * z, haut=0, ombre_on=False)
    else:
        im = poser(im, it, cx, cy, LARG * (1 + 0.03 * ease(t / 3)), HMAX, haut=haut)
    if it.get('zoom', 1) > 1:                            # pastille crème sous la légende pour rester lisible sur l'article
        tw = sum(F_CAP.getlength(ch) + 6 for ch in it['nom'].upper()) + 56
        c = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(c).rounded_rectangle((W / 2 - tw / 2, H - B - 178, W / 2 + tw / 2, H - B - 122), 28, fill=CREME + (235,))
        im = Image.alpha_composite(im.convert('RGBA'), c).convert('RGB')
    im = texte(im, it['nom'].upper(), (W / 2, H - B - 150), F_CAP, ENCRE, track=6)
    return logo(im)
SEG, TR, FIN = 3.4, 1.0, 2.6
DUR = SEG * N + FIN
def frame(t):
    i = min(int(t // SEG), N - 1); lt = t - i * SEG
    if t < SEG * N:
        im = scene(i, lt)
        if i > 0 and lt < TR:                            # cercle qui s'ouvre depuis le centre de l'article
            prev = scene(i - 1, lt + SEG); r = eout(lt / TR) * math.hypot(W, H) * 0.6
            m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).ellipse((W / 2 - r, H * 0.5 - r, W / 2 + r, H * 0.5 + r), fill=255)
            im = Image.composite(im, prev, m)
        if t < 0.9: im = Image.blend(Image.new('RGB', (W, H), items[0]['fond']), im, ease(t / 0.9))
        return im
    k = ease((t - SEG * N) / 0.9); fond = tuple(int(items[-1]['fond'][c] + (CREME[c] - items[-1]['fond'][c]) * k) for c in range(3))
    im = Image.new('RGB', (W, H), fond)
    fin_items = [it for it in items if it.get('final', True)]
    if len(fin_items) == 1:
        if fin_items[0] is not items[-1]:                # l'article revient en fondu après un plan détail
            im = Image.blend(scene(N - 1, SEG + (t - SEG * N)), im, 0) if k < 0.01 else im
            im = poser(im, fin_items[0], W / 2, H * 0.48, LARG * 0.88, HMAX * 0.88, a=k)
        else:
            im = poser(im, fin_items[0], W / 2, H * 0.48, LARG * (1 - 0.12 * k), HMAX * (1 - 0.12 * k))
    else:
        cols = len(fin_items); gap = W * 0.84 / cols; lf = min(gap * 0.92, LARG)
        for j, it in enumerate(fin_items):
            cx_f = W / 2 + (j - (cols - 1) / 2) * gap
            if j == cols - 1: cx = W / 2 + (cx_f - W / 2) * k; larg = LARG + (lf - LARG) * k; hm = HMAX + (HMAX * lf / LARG - HMAX) * k
            else: cx = cx_f; larg = lf; hm = HMAX * lf / LARG
            im = poser(im, it, cx, H * 0.48, larg, hm, a=(1 if j == cols - 1 else k))
    im = texte(im, spec['nom'], (W / 2, H - B - 235), F_T, ENCRE, a=k)
    im = texte(im, spec['sous'], (W / 2, H - B - 165), F_TI, GRIS, a=k)
    return logo(im)
if len(sys.argv) > 3:
    ts = [DUR * (i + 0.5) / 8 for i in range(8)]; tw, th = 216, 270; sh = Image.new('RGB', (tw * 8, th))
    for i, t in enumerate(ts): sh.paste(frame(t).resize((tw, th)), (i * tw, 0))
    sh.save(sys.argv[3]); sys.exit()
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sys.argv[2]], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)): p.stdin.write(frame(n / FPS).tobytes())
p.stdin.close(); p.wait()
