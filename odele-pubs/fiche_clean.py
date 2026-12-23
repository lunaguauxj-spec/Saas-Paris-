"""Vidéo fiche produit « clean » : uniquement les photos studio de la boutique, format 4:5 comme la galerie,
mouvements de caméra lents (avance, recul, glissé sur un détail), fondus doux, fin sur le nom ODELE.
Usage : python3 fiche_clean.py spec.json sortie.mp4 [planche.jpg]
spec = {"fin": "Hivéa", "plans": [{"img": "...", "de": [cx,cy,zoom], "a": [cx,cy,zoom], "d": 3.0}, ...]}"""
import json, sys, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, FPS, XF = 1080, 1350, 30, 0.9
FONT = '/tmp/claude-0/s/721190021835/scratchpad/vid/BodoniModa-normal-400.ttf'
spec = json.load(open(sys.argv[1])); out = sys.argv[2]
cache = {}
def src(p):
    if p not in cache:
        im = Image.open(p).convert('RGB')
        r = H * 2 / im.height                      # sur-échantillonnage x2 pour des zooms nets
        im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
        cache[p] = im.filter(ImageFilter.UnsharpMask(1.2, 25, 3))
    return cache[p]
def ease(k): return k * k * (3 - 2 * k)
def vue(p, cx, cy, z):
    im = src(p); s = im.height / H / z           # pixels source par pixel de sortie
    x0 = cx * im.width - W * s / 2; y0 = cy * im.height - H * s / 2
    x0 = min(max(x0, 0), im.width - W * s); y0 = min(max(y0, 0), im.height - H * s)
    return im.transform((W, H), Image.AFFINE, (s, 0, x0, 0, s, y0), Image.BICUBIC)
def plan_img(pl, t):
    k = ease(min(max(t / pl['d'], 0), 1))
    a, b = pl['de'], pl['a']
    return vue(pl['img'], *[a[i] + (b[i] - a[i]) * k for i in range(3)])
plans = spec['plans']; starts = []; t = 0
for pl in plans: starts.append(t); t += pl['d'] - XF
FIN = 2.4; DUR = t + XF + FIN - XF
# fin : dernière vue figée + mot ODELE et nom qui apparaissent dans le crème du bas
f1 = ImageFont.truetype(FONT, 46); f2 = ImageFont.truetype(FONT, 30)
def titre(im, a):
    if a <= 0: return im
    calque = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(calque)
    col = (38, 28, 22, int(255 * a))
    d.text((W / 2, H - 205), 'O D E L E', font=f1, fill=col, anchor='mm')
    d.line((W / 2 - 28, H - 168, W / 2 + 28, H - 168), fill=(38, 28, 22, int(120 * a)), width=2)
    d.text((W / 2, H - 128), spec['fin'], font=f2, fill=(90, 76, 64, int(255 * a)), anchor='mm')
    return Image.alpha_composite(im.convert('RGBA'), calque).convert('RGB')
CREME = (238, 232, 223)
def cam(pl, t):
    k = ease(min(max(t / pl['d'], 0), 1)); a, b = pl['de'], pl['a']
    return [a[i] + (b[i] - a[i]) * k for i in range(3)]
def frame(t):
    # plan courant = le dernier commencé ; pendant XF on fait la transition avec le précédent
    i = max(j for j in range(len(plans)) if starts[j] <= t)
    pl = plans[i]; lt = t - starts[i]
    cur = cam(pl, min(lt, pl['d']))
    if i > 0 and lt < XF:
        pv = plans[i - 1]; prev = cam(pv, t - starts[i - 1]); k = ease(lt / XF)
        if pv['img'] == pl['img']:                       # même photo : la caméra glisse en continu, pas de fondu
            im = vue(pl['img'], *[prev[j] + (cur[j] - prev[j]) * k for j in range(3)])
        elif max(prev[2], cur[2]) < 1.25:                # deux plans larges : fondu enchaîné entre coloris
            im = Image.blend(vue(pv['img'], *prev), vue(pl['img'], *cur), k)
        else:                                            # cadrages différents : passage par le crème
            c = Image.new('RGB', (W, H), CREME)
            im = Image.blend(vue(pv['img'], *prev), c, min(1, k * 2)) if k < 0.5 else Image.blend(c, vue(pl['img'], *cur), (k - 0.5) * 2)
    else:
        im = vue(pl['img'], *cur)
    tf = t - (starts[-1] + plans[-1]['d'])
    im = titre(im, ease(min(max((tf + 0.6) / 0.9, 0), 1)))
    if t < 0.5: im = Image.blend(Image.new('RGB', (W, H), CREME), im, ease(t / 0.5))
    return im
if len(sys.argv) > 3:                               # planche de contrôle
    ts = np.linspace(0.2, DUR - 0.1, 12); tw, th = 270, 338
    sh = Image.new('RGB', (tw * 6, th * 2))
    for i, tt in enumerate(ts): sh.paste(frame(tt).resize((tw, th)), ((i % 6) * tw, (i // 6) * th))
    sh.save(sys.argv[3]); sys.exit()
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
    '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
for n in range(int(DUR * FPS)): p.stdin.write(frame(n / FPS).tobytes())
p.stdin.close(); p.wait(); print(out, round(DUR, 1), 's')
