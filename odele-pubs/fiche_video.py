"""Vidéo produit ODELE pour les fiches (format des vidéos déjà en ligne).

15 s, 1080x1920, 30 i/s : photo en haut (zoom lent), texte Bodoni sur fond crème
en bas, écran final noir « Disponible maintenant. ».

Usage : python3 fiche_video.py spec.json sortie.mp4
spec = {"fonts": "dossier des .ttf", "fin": "nom du produit",
        "plans": [{"img": "...", "kicker": "SAC À MAIN", "l1": "Le sac", "l2": "effet daim.",
                   "focus": [x, y] (optionnel, 0-1), "zoom": 1.06 (optionnel)}]}
"""
import json, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, DUR = 1080, 1920, 30, 15.0
PH = 1152                      # hauteur de la zone photo
CREME, ENCRE, GRIS, NOIR = (249, 246, 240), (26, 20, 16), (120, 112, 104), (20, 18, 16)
FIN = 3.4                      # durée de l'écran final
FONDU = 0.45


def polices(d):
    return {
        'logo': ImageFont.truetype(f'{d}/BodoniModa-normal-400.ttf', 44),
        'kick': ImageFont.truetype(f'{d}/Inter-normal-400.ttf', 27),
        'titre': ImageFont.truetype(f'{d}/BodoniModa-normal-400.ttf', 92),
        'ital': ImageFont.truetype(f'{d}/BodoniModa-italic-400.ttf', 92),
        'petit': ImageFont.truetype(f'{d}/Inter-normal-400.ttf', 28),
    }


def espace(txt, n):
    return (' ' * n).join(txt)


def centre(dr, y, txt, font, fill, track=0):
    if track:
        # lettres espacées une à une
        larg = sum(dr.textlength(c, font=font) for c in txt) + track * (len(txt) - 1)
        x = (W - larg) / 2
        for c in txt:
            dr.text((x, y), c, font=font, fill=fill)
            x += dr.textlength(c, font=font) + track
    else:
        larg = dr.textlength(txt, font=font)
        dr.text(((W - larg) / 2, y), txt, font=font, fill=fill)


def cover(im, w, h, focus=(0.5, 0.5)):
    s = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * s + 0.5), int(im.height * s + 0.5)), Image.LANCZOS)
    x = min(max(int(im.width * focus[0] - w / 2), 0), im.width - w)
    y = min(max(int(im.height * focus[1] - h / 2), 0), im.height - h)
    return im.crop((x, y, x + w, y + h))


def calque_texte(F, p, alpha):
    t = Image.new('RGBA', (W, H - PH), CREME + (255,))
    dr = ImageDraw.Draw(t)
    centre(dr, 70, 'ODELE', F['logo'], ENCRE, track=10)
    dr.line(((W / 2 - 40, 132), (W / 2 + 40, 132)), fill=(190, 182, 172), width=1)
    if alpha > 0:
        tx = Image.new('RGBA', (W, H - PH), (0, 0, 0, 0))
        d2 = ImageDraw.Draw(tx)
        centre(d2, 190, p['kicker'], F['kick'], GRIS + (255,), track=7)
        centre(d2, 262, p['l1'], F['titre'], ENCRE + (255,))
        centre(d2, 368, p['l2'], F['ital'], ENCRE + (255,))
        a = tx.split()[3].point(lambda v: int(v * alpha))
        tx.putalpha(a)
        t.alpha_composite(tx)
    return t


def ecran_fin(F, nom):
    im = Image.new('RGB', (W, H), NOIR)
    dr = ImageDraw.Draw(im)
    centre(dr, 760, 'ODELE', F['logo'], (240, 234, 226), track=10)
    dr.line(((W / 2 - 40, 822), (W / 2 + 40, 822)), fill=(120, 112, 104), width=1)
    centre(dr, 880, 'Disponible', F['titre'], (240, 234, 226))
    centre(dr, 986, 'maintenant.', F['ital'], (240, 234, 226))
    centre(dr, 1130, nom, F['petit'], (170, 160, 150))
    return im


def main(spec_path, out):
    spec = json.load(open(spec_path))
    F = polices(spec['fonts'])
    plans = spec['plans']
    dplan = (DUR - FIN) / len(plans)
    imgs = [Image.open(p['img']).convert('RGB') for p in plans]
    fin = ecran_fin(F, spec.get('fin', ''))
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}',
                           '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18',
                           '-preset', 'medium', '-movflags', '+faststart', out], stdin=subprocess.PIPE)

    def plan_frame(i, t):
        p = plans[i]
        z0, z1 = 1.0, p.get('zoom', 1.07)
        k = t / dplan
        z = z0 + (z1 - z0) * k
        fx, fy = p.get('focus', [0.5, 0.55])
        base = cover(imgs[i], int(W * 1.0), int(PH * 1.0), (fx, fy))
        cw, ch = int(W / z), int(PH / z)
        cx = int((W - cw) * fx); cy = int((PH - ch) * fy)
        photo = base.crop((cx, cy, cx + cw, cy + ch)).resize((W, PH), Image.BICUBIC)
        a = min(max((t - 0.35) / 0.5, 0), 1)
        fr = Image.new('RGB', (W, H), CREME)
        fr.paste(photo, (0, 0))
        fr.paste(calque_texte(F, p, a).convert('RGB'), (0, PH))
        return fr

    n = int(DUR * FPS)
    for f in range(n):
        t = f / FPS
        if t < DUR - FIN:
            i = min(int(t // dplan), len(plans) - 1)
            tl = t - i * dplan
            fr = plan_frame(i, tl)
            # fondu vers le plan suivant / l'écran final
            reste = dplan - tl
            if reste < FONDU:
                nxt = plan_frame(i + 1, 0) if i + 1 < len(plans) else fin
                fr = Image.blend(fr, nxt, 1 - reste / FONDU)
        else:
            fr = fin
        ff.stdin.write(fr.tobytes())
    ff.stdin.close(); ff.wait()


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
