"""Vidéo produit ODELE « angles » : vrai produit détouré (pixels d'origine), caméra virtuelle.

Plans : rotation d'entrée (perspective), plongée + zoom détail, carrousel des coloris,
balayage de lumière, écran final noir. 15 s, 1080x1920, 30 i/s.

Usage : python3 fiche_video2.py spec.json sortie_muette.mp4
spec = {"fonts": dossier .ttf, "fin": "Nom – type",
        "plans": [
          {"type": "entree", "img": cut.png, "kicker": "...", "l1": "...", "l2": "..."},
          {"type": "detail", "img": cut.png, "focus": [x, y] (0-1 dans le produit), "zoom": 2.0, ...},
          {"type": "carrousel", "items": [{"img": cut.png, "nom": "Rouge", "teinte": [r,g,b]}], "kicker": "...", "l2": "..."},
          {"type": "lumiere", "img": cut.png, ...},
          {"type": "photo", "img": photo.jpg, ...}]}
"""
import json, math, subprocess, sys
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, DUR, FIN, FONDU = 1080, 1920, 30, 15.0, 3.0, 0.35
CREME = np.array([246, 241, 233], np.float32)
ENCRE, GRIS = (26, 20, 16), (125, 116, 106)
SOL_Y = 1290                       # ligne du sol
PROD_W = 980                       # largeur max du produit à l'écran


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def fond(teinte=None):
    y = np.linspace(0, 1, H)[:, None, None]
    haut = CREME * 1.015
    bas = CREME * 0.90
    g = np.where(y < SOL_Y / H, haut + (CREME * 0.97 - haut) * (y / (SOL_Y / H)),
                 CREME * 0.95 + (bas - CREME * 0.95) * ((y - SOL_Y / H) / (1 - SOL_Y / H)))
    g = np.broadcast_to(g, (H, W, 3)).copy()
    x = np.linspace(-1, 1, W)[None, :, None]
    g *= (1 - 0.06 * x ** 2)                       # vignettage doux
    if teinte is not None:
        t = np.array(teinte, np.float32)
        g = g * 0.80 + (t * 0.25 + CREME * 0.75) * 0.20
    return np.clip(g, 0, 255)


FONDS = {}


DECOR = None          # dict : img (float32 agrandie), zoom, dy, ombre
DECOR_CAM = [0.0, 1.0]  # décalage x (px) et zoom de la caméra sur le décor (parallaxe)


def charge_decor(spec):
    global DECOR
    d = spec.get('decor')
    if not d:
        return
    im = Image.open(d['img']).convert('RGB')
    z = d.get('zoom', 1.0) * 1.12                 # marge pour la parallaxe
    im = im.resize((int(W * z), int(H * z)), Image.LANCZOS)
    a = np.array(im).astype(np.float32)
    a = cv2.GaussianBlur(a, (0, 0), d.get('flou', 7))      # profondeur de champ
    DECOR = {'img': a, 'dy': d.get('dy', 0), 'lum': d.get('lum', 1.0)}


def fond_decor():
    a = DECOR['img']; hh, ww = a.shape[:2]
    dx, z = DECOR_CAM
    s = z
    M = np.array([[s, 0, (W - ww * s) / 2 + dx], [0, s, (H - hh * s) / 2 + DECOR['dy']]], np.float32)
    bg = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT) * DECOR['lum']
    y = np.arange(H)[:, None, None]
    haut = np.clip(1 - y / 330.0, 0, 1) * 0.55             # assombrit le haut pour le logo
    bas = np.clip((y - 1330) / 260.0, 0, 1) * 0.80          # et le bas pour le texte
    return bg * (1 - haut - bas) + np.array([18, 15, 13], np.float32) * (haut + bas)


def fond_c(teinte):
    if DECOR is not None:
        return fond_decor()
    k = tuple(teinte) if teinte is not None else None
    if k not in FONDS:
        FONDS[k] = fond(teinte)
    return FONDS[k]


def charge(p):
    im = Image.open(p).convert('RGBA')
    s = PROD_W / max(im.width, im.height * 1.05)
    im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    a = np.array(im).astype(np.float32)
    al = a[:, :, 3]
    al = cv2.erode(al, np.ones((3, 3), np.uint8), iterations=1)
    al = cv2.GaussianBlur(al, (0, 0), 0.8)
    # couleur du bord : on reprend celle de l'intérieur pour supprimer le liseré clair du fond d'origine
    solide = (a[:, :, 3] > 250).astype(np.float32)
    inter = cv2.dilate(a[:, :, :3] * solide[:, :, None], np.ones((5, 5), np.uint8))
    cnt = cv2.dilate(solide, np.ones((5, 5), np.uint8))[:, :, None]
    bord = (al > 0) & (a[:, :, 3] <= 250)
    a[:, :, :3] = np.where(bord[:, :, None] & (cnt > 0), inter, a[:, :, :3])
    a[:, :, 3] = al
    return a


def projette(img, yaw, pitch, scale, cx, base_y):
    """Pose l'image (plan) dans l'espace, tournée de yaw/pitch degrés, renvoie (rgba plein écran)."""
    h, w = img.shape[:2]
    f = 1800.0
    pts = np.array([[-w / 2, -h], [w / 2, -h], [w / 2, 0], [-w / 2, 0]], np.float32) * scale
    cy_, sy_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    out = []
    for x, y in pts:
        X, Y, Z = x * cy_, y, x * sy_            # rotation autour de l'axe vertical
        Y2, Z2 = Y * cp, Z - Y * sp              # bascule vers l'arrière (plongée)
        d = f / (f + Z2)
        out.append([cx + X * d, base_y + Y2 * d])
    M = cv2.getPerspectiveTransform(np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32), np.array(out, np.float32))
    return cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0)), np.array(out)


A_PLAT = False
REFLET_DECOR = False
TXT_CLAIR = False


def pose(bg, img, yaw=0, pitch=0, scale=1.0, cx=W / 2, base_y=SOL_Y, lum=1.0, reflet=True, balayage=None):
    if A_PLAT:
        pitch, reflet, scale, base_y = pitch + 38, False, scale * 1.12, base_y - 60
    lay, q = projette(img, yaw, pitch, scale, cx, base_y)
    a = lay[:, :, 3:4] / 255.0
    # ombre portée : ellipse floue sous la base
    xs = q[:, 0]
    l, r = xs.min(), xs.max()
    om = np.zeros((H, W), np.float32)
    cv2.ellipse(om, (int((l + r) / 2), int(base_y)), (int((r - l) * 0.46), int(18 + 10 * scale)), 0, 0, 360, 1, -1)
    om = cv2.GaussianBlur(om, (0, 0), 22)[:, :, None]
    oc = np.zeros((H, W), np.float32)
    cv2.ellipse(oc, (int((l + r) / 2), int(base_y) - 2), (int((r - l) * 0.40), 6), 0, 0, 360, 1, -1)
    oc = cv2.GaussianBlur(oc, (0, 0), 5)[:, :, None]
    fort = 0.45 if DECOR is not None else 0.30
    bg = bg * (1 - fort * om) * (1 - 0.55 * oc)
    if reflet and (DECOR is None or REFLET_DECOR):
        fl = lay[::-1].copy()
        sh = int(2 * base_y - H)
        fl = np.roll(fl, sh, axis=0)
        if sh > 0:
            fl[:sh] = 0
        ra = fl[:, :, 3:4] / 255.0
        yy = np.arange(H)[:, None, None]
        fade = np.clip(1 - (yy - base_y) / 260.0, 0, 1) * (yy > base_y) * 0.16
        bg = bg * (1 - ra * fade) + fl[:, :, :3] * ra * fade
    rgb = lay[:, :, :3] * lum
    if balayage is not None:                      # reflet de lumière qui traverse le produit
        xx = np.arange(W)[None, :, None]; yy = np.arange(H)[:, None, None]
        band = np.exp(-(((xx + (yy - H / 2) * 0.35) - balayage) / 70.0) ** 2) * 0.22
        rgb = rgb + (255 - rgb) * band
    return bg * (1 - a) + rgb * a


def polices(d):
    return {'logo': ImageFont.truetype(f'{d}/BodoniModa-normal-400.ttf', 46),
            'kick': ImageFont.truetype(f'{d}/Inter-normal-400.ttf', 28),
            'titre': ImageFont.truetype(f'{d}/BodoniModa-normal-400.ttf', 96),
            'ital': ImageFont.truetype(f'{d}/BodoniModa-italic-400.ttf', 96),
            'petit': ImageFont.truetype(f'{d}/Inter-normal-400.ttf', 30)}


def centre(dr, y, txt, font, fill, track=0):
    if track:
        lg = sum(dr.textlength(c, font=font) for c in txt) + track * (len(txt) - 1)
        x = (W - lg) / 2
        for c in txt:
            dr.text((x, y), c, font=font, fill=fill); x += dr.textlength(c, font=font) + track
    else:
        dr.text(((W - dr.textlength(txt, font=font)) / 2, y), txt, font=font, fill=fill)


def texte(F, kicker, l1, l2, alpha, dy=0):
    t = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(t)
    if alpha > 0:
        tx = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d2 = ImageDraw.Draw(tx)
        y0 = 1450 + dy
        c1, c2 = ((246, 240, 230), (205, 195, 182)) if TXT_CLAIR else (ENCRE, GRIS)
        centre(d2, y0, kicker, F['kick'], c2 + (255,), track=8)
        centre(d2, y0 + 70, l1, F['titre'], c1 + (255,))
        centre(d2, y0 + 182, l2, F['ital'], c1 + (255,))
        tx.putalpha(tx.split()[3].point(lambda v: int(v * alpha)))
        t.alpha_composite(tx)
    return np.array(t).astype(np.float32)


def sur(bg, t):
    a = t[:, :, 3:4] / 255.0
    return bg * (1 - a) + t[:, :, :3] * a


def ecran_fin(F, nom):
    im = Image.new('RGB', (W, H), (20, 18, 16)); dr = ImageDraw.Draw(im)
    centre(dr, 770, 'ODELE', F['logo'], (240, 234, 226), track=11)
    dr.line(((W / 2 - 40, 836), (W / 2 + 40, 836)), fill=(120, 112, 104), width=1)
    centre(dr, 890, 'Disponible', F['titre'], (240, 234, 226))
    centre(dr, 1000, 'maintenant.', F['ital'], (240, 234, 226))
    centre(dr, 1150, nom, F['petit'], (170, 160, 150))
    return np.array(im).astype(np.float32)


def camera(fr, z, fx, fy):
    if z <= 1.001:
        return fr
    cw, ch = W / z, H / z
    x0 = min(max(fx - cw / 2, 0), W - cw); y0 = min(max(fy - ch / 2, 0), H - ch)
    M = np.array([[z, 0, -x0 * z], [0, z, -y0 * z]], np.float32)
    return cv2.warpAffine(fr, M, (W, H), flags=cv2.INTER_CUBIC)


class Rendu:
    def __init__(self, spec):
        global A_PLAT, REFLET_DECOR, TXT_CLAIR
        A_PLAT = spec.get('a_plat', False)
        charge_decor(spec)
        REFLET_DECOR = spec.get('decor', {}).get('reflet', False)
        TXT_CLAIR = DECOR is not None
        self.F = polices(spec['fonts'])
        self.plans = spec['plans']
        for p in self.plans:
            if 'img' in p and p['type'] != 'photo':
                p['_im'] = charge(p['img'])
            if p['type'] == 'photo':
                p['_ph'] = np.array(Image.open(p['img']).convert('RGB')).astype(np.float32)
            for it in p.get('items', []):
                it['_im'] = charge(it['img'])
        self.d = (DUR - FIN) / len(self.plans)
        self.fin = ecran_fin(self.F, spec.get('fin', ''))
        self.cache_txt = {}
        lg = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dr = ImageDraw.Draw(lg)
        centre(dr, 120, 'ODELE', self.F['logo'], ((246, 240, 230) if TXT_CLAIR else ENCRE) + (255,), track=11)
        dr.line(((W / 2 - 40, 186), (W / 2 + 40, 186)), fill=(170, 160, 150, 255), width=1)
        self.logo = np.array(lg).astype(np.float32)

    def txt(self, k, l1, l2, a):
        key = (k, l1, l2, round(a, 2))
        if key not in self.cache_txt:
            self.cache_txt[key] = texte(self.F, k, l1, l2, a)
        return self.cache_txt[key]

    def plan(self, i, t):
        p = self.plans[i]; d = self.d; k = t / d
        DECOR_CAM[0] = [-60, 40, -30, 50, 0][i % 5] * (1 - 2 * k) * -1
        DECOR_CAM[1] = 1.0 + 0.04 * k
        a_txt = ease((t - 0.3) / 0.45)
        ty = p['type']
        if ty == 'entree':
            e = ease(k * 1.25)
            fr = pose(fond_c(None), p['_im'], yaw=-38 * (1 - e), pitch=4, scale=0.80 + 0.16 * e,
                      cx=W / 2 + 160 * (1 - e))
        elif ty == 'detail':
            e = ease(k)
            sc = 0.94
            fr = pose(fond_c(None), p['_im'], yaw=8 - 10 * k, pitch=20 - 8 * e, scale=sc)
            h, w = p['_im'].shape[:2]
            fx = W / 2 + (p.get('focus', [0.5, 0.5])[0] - 0.5) * w * sc
            fy = SOL_Y - (1 - p.get('focus', [0.5, 0.5])[1]) * h * sc
            fr = camera(fr, 1 + (p.get('zoom', 1.9) - 1) * e, fx, fy)
            grad = np.clip((np.arange(H)[:, None, None] - 1380) / 140.0, 0, 1) * 0.88
            fr = fr * (1 - grad) + (np.array([18, 15, 13], np.float32) if DECOR is not None else CREME) * grad          # bandeau crème sous le zoom pour le texte
        elif ty == 'carrousel':
            its = p['items']; n = len(its)
            pos = ease(k * 1.08) * (n - 1)               # position continue dans la liste
            cur = min(int(round(pos)), n - 1)
            j0, j1 = int(math.floor(pos)), min(int(math.floor(pos)) + 1, n - 1)
            fr_t = pos - j0
            t0 = np.array(its[j0]['teinte'], np.float32); t1 = np.array(its[j1]['teinte'], np.float32)
            bg = fond_c(None) * (1 - 0.0)
            tint = t0 + (t1 - t0) * fr_t
            if DECOR is None:
                bg = bg * 0.84 + (tint * 0.22 + CREME * 0.78) * 0.16
            ordre = sorted(range(n), key=lambda j: -abs(j - pos))
            for j in ordre:
                dd = j - pos
                if abs(dd) > 1.6:
                    continue
                sc = 0.86 - 0.30 * min(abs(dd), 1.4)
                bg = pose(bg, its[j]['_im'], yaw=-24 * max(min(dd, 1), -1), pitch=4, scale=sc,
                          cx=W / 2 + dd * 600, base_y=SOL_Y - 30 * min(abs(dd), 1), lum=1 - 0.18 * min(abs(dd), 1),
                          reflet=abs(dd) < 0.6)
            fr = bg
            a = ease((t - 0.3) / 0.45)
            return sur(fr, self.txt(p['kicker'], its[cur]['nom'], p['l2'], a))
        elif ty == 'lumiere':
            fr = pose(fond_c(None), p['_im'], yaw=-10 + 20 * ease(k), pitch=6, scale=0.94,
                      balayage=-300 + (W + 700) * ease(k))
        elif ty == 'photo':
            ph = p['_ph']; z = 1.0 + 0.10 * ease(k)
            hh, ww = ph.shape[:2]; s = max(W / ww, H / hh) * z
            M = np.array([[s, 0, (W - ww * s) / 2 + 40 * (1 - 2 * k)], [0, s, (H - hh * s) / 2]], np.float32)
            fr = cv2.warpAffine(ph, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
            yy = np.arange(H)[:, None, None]
            if DECOR is not None:
                g = np.clip(1 - yy / 330.0, 0, 1) * 0.55 + np.clip((yy - 1330) / 260.0, 0, 1) * 0.80
                fr = fr * (1 - g) + np.array([18, 15, 13], np.float32) * g
            else:
                grad = np.clip((yy - 1250) / 300.0, 0, 1) * 0.92
                fr = fr * (1 - grad) + CREME * grad
        return sur(fr, self.txt(p['kicker'], p['l1'], p['l2'], a_txt))

    def frame(self, t):
        if t >= DUR - FIN:
            return self.fin
        k = 1 - ease((t - (DUR - FIN - FONDU)) / FONDU)
        lg = self.logo.copy(); lg[:, :, 3] *= k
        return sur(self._frame(t), lg)

    def _frame(self, t):
        i = min(int(t // self.d), len(self.plans) - 1)
        tl = t - i * self.d
        fr = self.plan(i, tl)
        reste = self.d - tl
        if reste < FONDU:
            nxt = self.plan(i + 1, 0) if i + 1 < len(self.plans) else self.fin
            e = ease(1 - reste / FONDU)
            if i + 1 < len(self.plans):
                dx = int(W * e)
                out = np.empty_like(fr)
                out[:, :W - dx] = fr[:, dx:]
                out[:, W - dx:] = nxt[:, :dx]
                fr = out
            else:
                fr = fr + (nxt - fr) * e
        return fr


def main(sp, out):
    r = Rendu(json.load(open(sp)))
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}',
                           '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18',
                           '-preset', 'medium', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    for f in range(int(DUR * FPS)):
        ff.stdin.write(np.clip(r.frame(f / FPS), 0, 255).astype(np.uint8).tobytes())
    ff.stdin.close(); ff.wait()


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
