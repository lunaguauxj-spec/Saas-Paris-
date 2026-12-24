"""Incruste un vrai détourage ODELE dans la main d'un mannequin : l'anse passe sous les doigts (masque peau)."""
import sys, numpy as np
from PIL import Image, ImageFilter
W, H = 1080, 1920
def charger_modele(p):
    im = Image.open(p).convert('RGB'); k = H / im.height
    im = im.resize((round(im.width * k), H), Image.LANCZOS)
    x = (im.width - W) // 2; return im.crop((x, 0, x + W, H)), k, x
def skin(im, box):
    a = np.array(im.crop(box)).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = ((r - b) > 62) & (r > 110) & (r > g)
    mk = Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    full = Image.new('L', im.size, 0); full.paste(mk, box[:2]); return full
def anse(cut):
    a = np.array(cut.split()[3]) > 128; rows = np.where(a.any(1))[0]; top = rows[0]
    band = a[top:top + max(3, int(cut.height * 0.03))]; xs = np.where(band.any(0))[0]
    return xs.mean(), top
def poser(base, cut_path, grip, larg, hand_box, ombre=True):
    cut = Image.open(cut_path).convert('RGBA'); cut = cut.crop(cut.split()[3].point(lambda v: 255 if v > 20 else 0).getbbox())
    r = larg / cut.width; cut = cut.resize((round(cut.width * r), round(cut.height * r)), Image.LANCZOS)
    ax, ay = anse(cut); x0, y0 = round(grip[0] - ax), round(grip[1] - ay)
    hand = skin(base, hand_box); peau = base.copy()
    out = base.convert('RGBA')
    if ombre:
        sh = Image.new('RGBA', base.size, (0, 0, 0, 0)); al = cut.split()[3].point(lambda v: int(v * 0.35))
        sh.paste(Image.new('RGBA', cut.size, (40, 28, 20, 255)), (x0 + 14, y0 + 18), al)
        out = Image.alpha_composite(out, sh.filter(ImageFilter.GaussianBlur(18)))
    out.alpha_composite(cut, (x0, y0))
    out = out.convert('RGB'); out.paste(peau, (0, 0), hand); return out
if __name__ == '__main__':
    base, k, xoff = charger_modele(sys.argv[1])
    gx, gy, larg = float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
    g = (gx * k - xoff, gy * k); hb = tuple(int(v) for v in (g[0] - 70, g[1] - 90, g[0] + 70, g[1] + 110))
    poser(base, sys.argv[2], g, larg * k, hb).save(sys.argv[6])
