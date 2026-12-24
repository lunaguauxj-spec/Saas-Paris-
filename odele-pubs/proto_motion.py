"""Prototypes motion design (sacs détourés, vrais pixels) : coloris / loupe / duo. Usage : python3 proto_motion.py variante sortie.mp4 [planche.jpg]"""
import sys, subprocess, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
W, H, FPS = 1080, 1350, 30
S = '/tmp/claude-0/s/721190021835/scratchpad/'
FB = S + 'vid/BodoniModa-normal-400.ttf'; FBI = S + 'vid/BodoniModa-italic-400.ttf'; FI = S + 'vid/Inter-normal-400.ttf'
CUT = {'gris bleu': S + 'devis/cut/odele-detoure-heloise-grisbleu.png', 'chocolat': S + 'devis/cut/odele-detoure-heloise-chocolat.png'}
FOND = {'gris bleu': (205, 210, 214), 'chocolat': (222, 209, 196)}
CREME = (241, 236, 228); ENCRE = (34, 26, 20)
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)
def eout(k): k = min(max(k, 0), 1); return 1 - (1 - k) ** 3
cache = {}
def sac(nom, larg):
    key = (nom, round(larg))
    if key not in cache:
        im = Image.open(CUT[nom]).convert('RGBA'); im = im.crop(im.split()[3].getbbox())
        r = larg / im.width; cache[key] = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    return cache[key]
def ombre(fond, cx, bas, larg, force=0.35, haut=0):
    o = Image.new('L', (W, H), 0); d = ImageDraw.Draw(o)
    w = larg * (0.42 - haut * 0.0004); h = 26
    d.ellipse((cx - w, bas - h + 6, cx + w, bas + h + 6), fill=int(255 * force * (1 - haut / 120)))
    o = o.filter(ImageFilter.GaussianBlur(22))
    return Image.composite(Image.new('RGB', (W, H), (60, 45, 35)), fond, o)
def poser(fond, nom, cx, cy, larg, haut=0, ombre_on=True, a=1.0):
    s = sac(nom, larg); x = round(cx - s.width / 2); y = round(cy - s.height / 2 - haut)
    if ombre_on: fond = ombre(fond, cx, cy + s.height / 2, larg, haut=haut)
    if a < 1: s = s.copy(); s.putalpha(s.split()[3].point(lambda v: int(v * a)))
    fond = fond.copy(); fond.paste(s, (x, y), s); return fond
def texte(im, t, xy, f, col, anchor='mm', a=1.0, track=0):
    c = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * a),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * a),), anchor=anchor)
    return Image.alpha_composite(im.convert('RGBA'), c).convert('RGB')
def logo(im, col=ENCRE): return texte(im, 'ODELE', (W / 2, 80), ImageFont.truetype(FB, 30), col, track=12)
GEANT = ImageFont.truetype(FB, 300); F_CAP = ImageFont.truetype(FI, 26); F_T = ImageFont.truetype(FB, 64); F_TI = ImageFont.truetype(FBI, 64)
def plus_sombre(c, k): return tuple(int(v * k) for v in c)

def scene_coloris(nom, t, x_mot):
    im = Image.new('RGB', (W, H), FOND[nom])
    im = texte(im, 'HIVÉA', (W / 2 + x_mot, H * 0.43), GEANT, plus_sombre(FOND[nom], 0.9))
    haut = 10 + 10 * math.sin(t * 1.6)
    im = poser(im, nom, W / 2, H * 0.52, 760 * (1 + 0.03 * ease(t / 3)), haut=haut)
    im = texte(im, nom.upper(), (W / 2, H - 150), F_CAP, ENCRE, track=6)
    return logo(im)
def v_coloris(t):
    if t < 3.4:
        im = scene_coloris('gris bleu', t, -60 + 40 * t)
        if t < 0.9: im = Image.blend(Image.new('RGB', (W, H), FOND['gris bleu']), im, ease(t / 0.9))
        return im
    if t < 7.0:
        a = scene_coloris('gris bleu', t, -60 + 40 * t); b = scene_coloris('chocolat', t - 3.4, 80 - 40 * (t - 3.4))
        r = eout((t - 3.4) / 1.0) * math.hypot(W, H) * 0.6         # révélation en cercle depuis le fermoir
        m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).ellipse((W / 2 - r, H * 0.5 - r, W / 2 + r, H * 0.5 + r), fill=255)
        return Image.composite(b, a, m)
    k = ease((t - 7.0) / 0.9); im = Image.new('RGB', (W, H), CREME)
    for i, nom in enumerate(['gris bleu', 'chocolat']):
        cx = W / 2 + (-1 if i == 0 else 1) * 250 * k
        im = poser(im, nom, cx, H * 0.48, 760 - 300 * k)
    im = texte(im, 'Hivéa', (W / 2, H - 230), F_T, ENCRE, a=k)
    im = texte(im, 'deux coloris', (W / 2, H - 160), F_TI, (110, 92, 78), a=k)
    return logo(im)

def v_loupe(t):
    nom = 'gris bleu' if t < 4.6 else 'chocolat'
    im = Image.new('RGB', (W, H), CREME); larg = 820; cy = H * 0.5
    base = poser(im, nom, W / 2, cy, larg)
    if 4.3 < t < 4.9:                                   # fondu de coloris, sac au même endroit
        autre = poser(im, 'chocolat', W / 2, cy, larg); base = Image.blend(base, autre, ease((t - 4.3) / 0.6)) if t < 4.9 else autre
    s = sac(nom, larg); x0 = W / 2 - s.width / 2; y0 = cy - s.height / 2
    # trajet de la loupe (fractions du sac) : poignée -> fermoir -> matière
    pts = [(0.5, 0.10), (0.5, 0.63), (0.5, 0.63), (0.32, 0.80), (0.32, 0.80)]; tt = [0.8, 2.0, 3.6, 5.2, 7.4]
    if t < tt[0]: a_l = 0; p = pts[0]
    else:
        a_l = ease((t - tt[0]) / 0.5) * (1 - ease((t - 7.6) / 0.4)); j = max(i for i in range(len(tt)) if tt[i] <= t)
        p = pts[j] if j == len(tt) - 1 else tuple(pts[j][q] + (pts[j + 1][q] - pts[j][q]) * ease((t - tt[j]) / (tt[j + 1] - tt[j])) for q in range(2))
    im = base
    if a_l > 0:
        Z = 2.3; R = 200; lx = x0 + p[0] * s.width; ly = y0 + p[1] * s.height
        grand = poser(Image.new('RGB', (round(W * Z), round(H * Z)), CREME).resize((W, H)), nom, W / 2, cy, larg) if False else None
        sz = sac(nom, larg * Z); gx = lx - (lx - x0) * Z; gy = ly - (ly - y0) * Z
        zoom = Image.new('RGB', (2 * R, 2 * R), CREME); zoom.paste(sz, (round(gx - (lx - R)), round(gy - (ly - R))), sz)
        m = Image.new('L', (2 * R * 4, 2 * R * 4), 0); ImageDraw.Draw(m).ellipse((0, 0, 8 * R - 1, 8 * R - 1), fill=int(255 * a_l))
        m = m.resize((2 * R, 2 * R), Image.LANCZOS)
        sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).ellipse((lx - R, ly - R + 14, lx + R, ly + R + 14), fill=int(90 * a_l))
        im = Image.composite(Image.new('RGB', (W, H), (50, 40, 30)), im, sh.filter(ImageFilter.GaussianBlur(20)))
        im.paste(zoom, (round(lx - R), round(ly - R)), m)
        ring = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(ring).ellipse((lx - R, ly - R, lx + R, ly + R), outline=(176, 140, 82, int(255 * a_l)), width=4)
        im = Image.alpha_composite(im.convert('RGBA'), ring).convert('RGB')
    cap = 'Le fermoir doré' if t < 4.4 else 'La douceur du daim'
    ca = ease((t - 1.6) / 0.5) * (1 - ease((t - 4.0) / 0.4)) if t < 4.4 else ease((t - 5.4) / 0.5) * (1 - ease((t - 7.6) / 0.4))
    im = texte(im, cap, (W / 2, H - 150), F_TI, ENCRE, a=ca)
    if t > 7.8:
        k = ease((t - 7.8) / 0.7); im = texte(im, 'Hivéa', (W / 2, H - 170), F_T, ENCRE, a=k); im = texte(im, nom, (W / 2, H - 108), F_CAP, (110, 92, 78), a=k)
    if t < 0.6: im = Image.blend(Image.new('RGB', (W, H), CREME), im, ease(t / 0.6))
    return logo(im)

def panneau(nom, larg_p, decal):
    p = Image.new('RGB', (W, H), FOND[nom]); p = poser(p, nom, W / 2 + decal, H * 0.5, 700)
    return p
def v_duo(t):
    A = panneau('gris bleu', W, 0); B = panneau('chocolat', W, 0)
    if t < 2.6:                                          # les deux moitiés arrivent en sens opposé
        k = eout(t / 1.1); im = Image.new('RGB', (W, H), CREME)
        g = A.crop((W // 4, 0, W // 4 + W // 2, H)); d = B.crop((W // 4, 0, W // 4 + W // 2, H))
        im.paste(g, (0, round(-H * (1 - k)))); im.paste(d, (W // 2, round(H * (1 - k))))
        im = texte(im, 'GRIS BLEU', (W / 4, H - 140), F_CAP, ENCRE, a=ease((t - 1.0) / 0.5), track=5)
        im = texte(im, 'CHOCOLAT', (3 * W / 4, H - 140), F_CAP, ENCRE, a=ease((t - 1.0) / 0.5), track=5)
        return logo(im)
    if t < 5.6:                                          # le séparateur glisse : un coloris puis l'autre en plein cadre
        k = ease((t - 2.6) / 1.0) if t < 4.1 else 1 - ease((t - 4.1) / 1.0) * 1.0
        x = round(W / 2 + (W / 2) * k) if t < 4.1 else round(W - W * ease((t - 4.1) / 1.0))
        im = B.copy(); im.paste(A.crop((0, 0, max(x, 1), H)), (0, 0))
        ImageDraw.Draw(im).line((x, 0, x, H), fill=(255, 255, 255), width=3)
        return logo(im)
    k = ease((t - 5.6) / 0.9); im = Image.blend(B, Image.new('RGB', (W, H), CREME), k)
    im = poser(im, 'chocolat', W / 2 + 230 * k, H * 0.48, 700 - 280 * k, ombre_on=False)
    im = poser(im, 'gris bleu', W / 2 - 230 * k, H * 0.48, 420, ombre_on=False, a=k)
    im = texte(im, 'Hivéa', (W / 2, H - 230), F_T, ENCRE, a=k); im = texte(im, 'sac à main effet daim', (W / 2, H - 160), F_TI, (110, 92, 78), a=k)
    return logo(im)

V = {'coloris': (v_coloris, 8.6), 'loupe': (v_loupe, 8.8), 'duo': (v_duo, 7.6)}
f, DUR = V[sys.argv[1]]
if len(sys.argv) > 3:
    ts = [DUR * (i + 0.5) / 8 for i in range(8)]; tw, th = 216, 270; sh = Image.new('RGB', (tw * 8, th))
    for i, t in enumerate(ts): sh.paste(f(t).resize((tw, th)), (i * tw, 0))
    sh.save(sys.argv[3]); sys.exit()
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sys.argv[2]], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)): p.stdin.write(f(n / FPS).tobytes())
p.stdin.close(); p.wait()
