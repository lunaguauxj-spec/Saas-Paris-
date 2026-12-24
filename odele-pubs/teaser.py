"""Teaser « Nouvelle collection — ce soir, minuit » au format TikTok 9:16.
Fond expresso, phrase d'ouverture, puis les nouvelles pièces en silhouettes qu'un trait de lumière révèle une à une,
la date du lancement et le logo. Les articles sont les vrais détourages (aucune image générée).
Usage : python3 teaser.py sortie.mp4 [planche.jpg] detoure1.png detoure2.png ..."""
import sys, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS = 1080, 1920, 30
S = '/tmp/claude-0/s/721190021835/scratchpad/vid/'
FB, FBI, FI = S + 'BodoniModa-normal-400.ttf', S + 'BodoniModa-italic-400.ttf', S + 'Inter-normal-400.ttf'
NUIT, CREME, OR = (30, 23, 18), (241, 236, 228), (196, 160, 108)
args = sys.argv[1:]; sortie = args.pop(0)
planche = args.pop(0) if args and args[0].endswith('.jpg') else None
def ease(k): k = min(max(k, 0), 1); return k * k * (3 - 2 * k)
def charger(p):
    im = Image.open(p).convert('RGBA'); return im.crop(im.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox())
cuts = [charger(p) for p in args]
def taille(im, l, h):
    r = min(l / im.width, h / im.height); return im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
GRANDS = [taille(c, 760, 760) for c in cuts]
def texte(im, t, xy, f, col, a=1.0, track=0):
    c = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    if track:
        tot = sum(f.getlength(ch) + track for ch in t) - track; x = xy[0] - tot / 2
        for ch in t: d.text((x, xy[1]), ch, font=f, fill=col + (int(255 * a),), anchor='lm'); x += f.getlength(ch) + track
    else: d.text(xy, t, font=f, fill=col + (int(255 * a),), anchor='mm')
    return Image.alpha_composite(im.convert('RGBA'), c).convert('RGB')
F_LOGO = ImageFont.truetype(FB, 34); F_CAP = ImageFont.truetype(FI, 30); F_PH = ImageFont.truetype(FBI, 96)
F_DATE = ImageFont.truetype(FB, 190); F_MIN = ImageFont.truetype(FBI, 120); F_BIG = ImageFont.truetype(FB, 150)
OUV, PIECE, DATE, FIN = 2.2, 1.9, 3.0, 2.6
N = len(cuts); T1 = OUV; T2 = T1 + PIECE * N; T3 = T2 + DATE; DUR = T3 + FIN
def fond_nuit(t):
    im = Image.new('RGB', (W, H), NUIT); g = Image.new('L', (W, H), 0)
    ImageDraw.Draw(g).ellipse((W * 0.5 - 700, H * 0.5 - 800, W * 0.5 + 700, H * 0.5 + 800), fill=70)
    return Image.composite(Image.new('RGB', (W, H), (62, 46, 34)), im, g.filter(ImageFilter.GaussianBlur(160)))
NUIT_IM = fond_nuit(0)
def logo(im, a=1.0): return texte(im, 'ODELE', (W / 2, 210), F_LOGO, CREME, a=a, track=14)
def piece(im, i, lt):
    """Silhouette sombre, puis un trait de lumière en diagonale qui laisse voir le vrai article derrière lui."""
    s = GRANDS[i]; x0, y0 = (W - s.width) // 2, int(H * 0.47 - s.height / 2) - int(14 * math.sin(lt * 1.4))
    a = ease(lt / 0.45) * (1 - ease((lt - PIECE + 0.35) / 0.35))
    alpha = np.array(s.split()[3], dtype=float) / 255
    ombre = np.zeros((s.height, s.width, 4)); ombre[..., :3] = (14, 10, 8); ombre[..., 3] = alpha * 255 * a
    yy, xx = np.mgrid[0:s.height, 0:s.width]
    pos = -0.35 + 1.7 * ease((lt - 0.25) / (PIECE - 0.6))            # passage du trait, de gauche à droite
    d = (xx / s.width + 0.35 * yy / s.height) / 1.35 - pos
    lum = np.clip(1 - np.abs(d) / 0.16, 0, 1) ** 1.4
    vrai = np.array(s, dtype=float); vrai[..., 3] = alpha * 255 * a * lum
    im = im.convert('RGBA')
    im.alpha_composite(Image.fromarray(ombre.astype('uint8')), (x0, y0))
    im.alpha_composite(Image.fromarray(vrai.astype('uint8')), (x0, y0))
    bord = np.zeros((s.height, s.width, 4)); bord[..., :3] = OR
    contour = np.array(s.split()[3].filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(1.2)), dtype=float) / 255
    bord[..., 3] = np.clip(contour * 2.2, 0, 1) * 150 * a * (0.35 + 0.65 * lum)
    im.alpha_composite(Image.fromarray(bord.astype('uint8')), (x0, y0))
    return im.convert('RGB')
def frame(t):
    if t < T1:
        im = NUIT_IM.copy(); a = ease((t - 0.25) / 0.7) * (1 - ease((t - T1 + 0.4) / 0.4))
        im = texte(im, 'Ce soir,', (W / 2, H * 0.44), F_PH, CREME, a=a)
        im = texte(im, 'quelque chose arrive.', (W / 2, H * 0.44 + 120), F_PH, CREME, a=a * ease((t - 0.6) / 0.6))
        return logo(im, ease(t / 0.6))
    if t < T2:
        i = int((t - T1) // PIECE); lt = t - T1 - i * PIECE
        im = piece(NUIT_IM.copy(), i, lt)
        im = texte(im, 'NOUVELLE COLLECTION', (W / 2, H * 0.47 + 470), F_CAP, CREME, a=ease((t - T1) / 0.6), track=10)
        return logo(im)
    if t < T3:
        lt = t - T2; im = NUIT_IM.copy()
        im = texte(im, '24.12', (W / 2, H * 0.40 + 30 * (1 - ease(lt / 0.8))), F_DATE, CREME, a=ease(lt / 0.6))
        im = texte(im, 'à minuit', (W / 2, H * 0.40 + 190), F_MIN, OR, a=ease((lt - 0.35) / 0.6))
        im = texte(im, 'NOUVELLE COLLECTION', (W / 2, H * 0.40 + 360), F_CAP, CREME, a=ease((lt - 0.7) / 0.6), track=10)
        if lt > DATE - 0.5: im = Image.blend(im, NUIT_IM, ease((lt - DATE + 0.5) / 0.5))
        return logo(im)
    lt = t - T3; im = NUIT_IM.copy()
    im = texte(im, 'ODELE', (W / 2, H * 0.44), F_BIG, CREME, a=ease(lt / 0.7), track=30)
    im = texte(im, 'Maroquinerie élégante', (W / 2, H * 0.44 + 140), ImageFont.truetype(FBI, 56), OR, a=ease((lt - 0.3) / 0.6))
    im = texte(im, 'RENDEZ-VOUS CE SOIR · LIEN EN BIO', (W / 2, H * 0.44 + 260), F_CAP, CREME, a=ease((lt - 0.6) / 0.6), track=6)
    return im
if planche:
    ts = [DUR * (i + 0.5) / 8 for i in range(8)]; tw, th = 216, 384; sh = Image.new('RGB', (tw * 8, th))
    for i, t in enumerate(ts): sh.paste(frame(t).resize((tw, th)), (i * tw, 0))
    sh.save(planche)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sortie], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)): p.stdin.write(frame(n / FPS).tobytes())
p.stdin.close(); p.wait()
