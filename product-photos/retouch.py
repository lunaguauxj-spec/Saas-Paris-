"""Luxury studio retouch: product pixels are never redrawn.
Only: matte extraction, luminance-only tone/clarity/sharpness, new seamless backdrop, synthetic soft shadows."""
import numpy as np, cv2, os, sys, glob, json
from PIL import Image

W, H = 1600, 2000
BACKDROPS = {
    # (top/centre colour, edge colour) - warm neutral studio paper
    'ivoire': ((240, 235, 227), (222, 214, 203)),
    'taupe':  ((222, 213, 202), (196, 185, 172)),
    'noir':   ((52, 49, 46), (24, 23, 22)),
    'jw':     ((250, 246, 241), (250, 246, 241)),   # flat seamless cream, one tone for the whole catalogue
}

_session = None
def isnet_mask(rgb):
    global _session
    from rembg import new_session, remove
    if _session is None:
        _session = new_session('isnet-general-use')
    m = remove(Image.fromarray(rgb), session=_session, only_mask=True)
    return np.asarray(m).astype(np.float32) / 255.0

def box(x, r):
    return cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1), borderType=cv2.BORDER_REFLECT)

def guided(I, p, r, eps):
    # I: HxW guide (gray float), p: HxW input
    mI, mp = box(I, r), box(p, r)
    cov = box(I * p, r) - mI * mp
    var = box(I * I, r) - mI * mI
    a = cov / (var + eps); b = mp - a * mI
    return box(a, r) * I + box(b, r)

def white_bg(rgb):
    b = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    return (b.min(axis=1) >= 250).mean() > 0.9

def fill_holes(m):
    h, w = m.shape
    f = np.zeros((h + 2, w + 2), np.uint8); f[1:-1, 1:-1] = m
    ff = f.copy(); cv2.floodFill(ff, None, (0, 0), 1)
    return np.maximum(m, 1 - ff[1:-1, 1:-1])

def chroma_grow(rgb, hard, cmin=9.0):
    # add saturated (coloured) pixels connected to the product: pale coloured straps on neutral desks
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    c = np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)
    col = (c > cmin).astype(np.uint8)
    col = cv2.morphologyEx(col, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    seed = cv2.dilate(hard.astype(np.uint8), np.ones((9, 9), np.uint8))
    n, lab_, st, _ = cv2.connectedComponentsWithStats(np.maximum(col, hard.astype(np.uint8)), 8)
    keep = np.unique(lab_[seed > 0]); keep = keep[keep > 0]
    grown = np.isin(lab_, keep).astype(np.float32)
    grown = cv2.morphologyEx(grown, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    return np.maximum(hard, grown)

def refine_alpha(rgb, m, thresh=0.5, key_white=False, chroma=None):
    hard = (m > thresh).astype(np.float32)
    if chroma:
        hard = chroma_grow(rgb, hard, chroma)
        # keep only the main object and parts touching it (drops stray props)
        n, lab, st, _ = cv2.connectedComponentsWithStats(hard.astype(np.uint8), 8)
        if n > 2:
            big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
            near = cv2.dilate((lab == big).astype(np.uint8), np.ones((25, 25), np.uint8))
            keep = np.unique(lab[near > 0]); keep = keep[keep > 0]
            hard = np.isin(lab, keep).astype(np.float32)
    if white_bg(rgb):
        # studio white background: everything not connected-to-border white is product.
        nb = (rgb.min(axis=2) < 246).astype(np.uint8)
        near = fill_holes(cv2.dilate((m > 0.1).astype(np.uint8), np.ones((5, 5), np.uint8)))
        flood = fill_holes(nb)  # product incl. enclosed areas
        hard = np.maximum(hard, (flood & near).astype(np.float32))
        key_white = True
        # defringe: bright halo pixels on the outer rim of the silhouette (left from old white background)
        rim = hard - cv2.erode(hard, np.ones((7, 7), np.uint8))
        hard[(rim > 0) & (rgb.min(axis=2) >= 232)] = 0
    if key_white:
        wm = (rgb.min(axis=2) >= 249).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(wm, 4)
        big = np.zeros(n, bool); big[1:] = st[1:, cv2.CC_STAT_AREA] >= 400
        hard[big[lab]] = 0
        # bright enclosed pockets that the segmenter also called background (e.g. between strap and body)
        pm = ((rgb.min(axis=2) >= 236) & (m < 0.5)).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(pm, 4)
        big = np.zeros(n, bool); big[1:] = st[1:, cv2.CC_STAT_AREA] >= 400
        hard[big[lab]] = 0
    # drop specks
    n, lab, stats, _ = cv2.connectedComponentsWithStats(hard.astype(np.uint8), 8)
    if n > 1:
        big = stats[1:, cv2.CC_STAT_AREA].max()
        keep = np.zeros(n, bool); keep[1:] = stats[1:, cv2.CC_STAT_AREA] > max(150, big * 0.004)
        hard = keep[lab].astype(np.float32)
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    a = guided(g, hard, 3, 1e-3)
    a = np.clip(a, 0, 1)
    # keep solid interior solid, keep far background clean
    inner = cv2.erode(hard, np.ones((5, 5), np.uint8))
    outer = cv2.dilate(hard, np.ones((7, 7), np.uint8))
    a = np.where(inner > 0, 1.0, a); a = np.where(outer == 0, 0.0, a)
    return a

def decontaminate(rgb, a):
    """Estimate pure foreground colour at soft edges (removes old-background halo)."""
    try:
        from pymatting import estimate_foreground_ml
        f = estimate_foreground_ml(rgb.astype(np.float64) / 255, a.astype(np.float64))
        f = (np.clip(f, 0, 1) * 255).astype(np.float32)
        # only replace where alpha is partial; interior pixels stay original
        w = ((a > 0.02) & (a < 0.98))[..., None]
        return np.where(w, f, rgb.astype(np.float32))
    except Exception:
        return rgb.astype(np.float32)

def tone_luminance(rgb, a, clarity=0.22, lift=True):
    """Exposure + clarity on L only (Lab); a/b chroma channels are untouched -> hue & colour preserved."""
    lab = cv2.cvtColor((rgb / 255).astype(np.float32), cv2.COLOR_RGB2LAB)
    L = lab[..., 0]
    sel = a > 0.9 if a is not None else np.ones(L.shape, bool)
    vals = L[sel] if sel.sum() > 500 else L.ravel()
    lo, hi = np.percentile(vals, 0.5), np.percentile(vals, 99.5)
    if lift:
        gain = np.clip((min(97.0, hi + 6)) / max(hi, 1e-3), 1.0, 1.10)
        blk = max(0.0, min(lo - 1.5, 3.0))  # deepen black point very slightly
        L = (L - blk) * gain * (100 / (100 - blk))
    # gentle S-curve around mid
    x = np.clip(L / 100, 0, 1)
    x = x + 0.06 * np.sin(2 * np.pi * (x - 0.5)) * x * (1 - x) * 2
    L = x * 100
    # clarity: local contrast at large radius, weighted to midtones
    s = max(L.shape) / 60
    low = cv2.GaussianBlur(L, (0, 0), s)
    mid = 1 - np.abs(L / 50 - 1) ** 2
    L = L + clarity * (L - low) * np.clip(mid, 0, 1)
    lab[..., 0] = np.clip(L, 0, 100)
    out = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)
    return np.clip(out * 255, 0, 255)

def sharpen_L(rgb, amount=0.55, sigma=1.0):
    lab = cv2.cvtColor((rgb / 255).astype(np.float32), cv2.COLOR_RGB2LAB)
    L = lab[..., 0]
    bl = cv2.GaussianBlur(L, (0, 0), sigma)
    d = L - bl
    d = np.where(np.abs(d) < 0.6, 0, d)  # threshold: don't sharpen noise
    lab[..., 0] = np.clip(L + amount * d, 0, 100)
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB) * 255, 0, 255)

def backdrop(name, w=W, h=H, seed=0):
    c0, c1 = [np.array(c, np.float32) for c in BACKDROPS[name]]
    if name == 'jw':
        return np.broadcast_to(c0, (h, w, 3)).astype(np.float32).copy()
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # soft key light from upper-left, falling off to edges (seamless paper)
    d = np.sqrt(((xx - 0.40 * w) / (0.85 * w)) ** 2 + ((yy - 0.36 * h) / (0.95 * h)) ** 2)
    t = np.clip(d, 0, 1) ** 1.6
    t = 0.75 * t + 0.25 * (yy / h)  # slight floor darkening
    img = c0[None, None] * (1 - t[..., None]) + c1[None, None] * t[..., None]
    rng = np.random.default_rng(seed)
    img += rng.normal(0, 1.1, (h, w, 1)).astype(np.float32)  # fine grain, prevents banding
    return img

def blur(x, s):
    return cv2.GaussianBlur(x, (0, 0), s) if s > 0 else x

def shadows(alpha, mode, dark):
    h, w = alpha.shape
    sh = np.zeros_like(alpha)
    ys, xs = np.nonzero(alpha > 0.5)
    if len(ys) == 0: return sh
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    pw, ph = x1 - x0, y1 - y0
    k = 1.0 if not dark else 0.8
    if mode == 'stand':
        # contact shadow: squash the silhouette's foot onto the floor
        foot = np.zeros_like(alpha)
        band = max(4, int(ph * 0.06))
        foot[y1 - band:y1 + 1] = alpha[y1 - band:y1 + 1]
        M = np.float32([[1, 0, 0], [0, 0.35, (y1) * 0.65 + 2]])
        foot = cv2.warpAffine(foot, M, (w, h))
        sh = np.maximum(sh, blur(foot, 4) * 0.75 * k)
        # ambient occlusion ellipse
        amb = np.zeros_like(alpha)
        cv2.ellipse(amb, (int((x0 + x1) / 2 + pw * 0.03), int(y1)), (int(pw * 0.50), max(6, int(ph * 0.035))), 0, 0, 360, 1, -1)
        sh = np.maximum(sh, blur(amb, max(10, pw * 0.035)) * 0.42 * k)
        # soft cast shadow behind/right (key light upper-left)
        cast = cv2.warpAffine(alpha, np.float32([[1, -0.25, ph * 0.25 * 0 + 0], [0, 1, 0]]), (w, h))
        cast = np.roll(cast, (int(ph * 0.012), int(pw * 0.03)), (0, 1))
        sh = np.maximum(sh, blur(cast, max(18, pw * 0.05)) * 0.16 * k)
    else:  # flat lay, camera above, softbox upper-left
        off = (int(h * 0.010), int(w * 0.012))
        far = np.roll(alpha, off, (0, 1))
        sh = np.maximum(sh, blur(far, w * 0.018) * 0.36 * k)
        near = np.roll(alpha, (3, 3), (0, 1))
        sh = np.maximum(sh, blur(near, 3.5) * 0.38 * k)
    return np.clip(sh, 0, 1)

def shadows_jw(alpha, mode):
    """Quiet contact shadow only (no cast shadow), as in fashion e-commerce packshots."""
    h, w = alpha.shape
    ys, xs = np.nonzero(alpha > 0.5)
    sh = np.zeros_like(alpha)
    if len(ys) == 0: return sh
    y1, x0, x1 = ys.max(), xs.min(), xs.max(); pw = x1 - x0; ph = y1 - ys.min()
    if mode == 'stand':
        band = max(4, int(ph * 0.04))
        foot = np.zeros_like(alpha); foot[y1 - band:y1 + 1] = alpha[y1 - band:y1 + 1]
        foot = cv2.warpAffine(foot, np.float32([[1, 0, 0], [0, 0.3, y1 * 0.7 + 1]]), (w, h))
        sh = np.maximum(sh, blur(foot, 3) * 0.55)
        amb = np.zeros_like(alpha)
        cv2.ellipse(amb, (int((x0 + x1) / 2), int(y1 + 2)), (int(pw * 0.46), max(5, int(ph * 0.022))), 0, 0, 360, 1, -1)
        sh = np.maximum(sh, blur(amb, max(8, pw * 0.03)) * 0.30)
    else:
        sh = np.maximum(sh, blur(np.roll(alpha, (int(h * 0.006), 0), (0, 1)), w * 0.012) * 0.20)
        sh = np.maximum(sh, blur(np.roll(alpha, (2, 1), (0, 1)), 2.5) * 0.28)
    return np.clip(sh, 0, 1)

def studio(path, out, bd='ivoire', mode='stand', fill=0.70, vfill=0.62, ycenter=0.53, clarity=0.22, seed=0, save_mask=None,
           thresh=0.5, key_white=False, anchor=True, chroma=None, crop=None):
    rgb = np.asarray(Image.open(path).convert('RGB'))
    if crop:
        hh0, ww0 = rgb.shape[:2]; l, t, r, b = crop
        rgb = np.ascontiguousarray(rgb[int(t * hh0):hh0 - int(b * hh0), int(l * ww0):ww0 - int(r * ww0)])
    m = isnet_mask(rgb)
    a = refine_alpha(rgb, m, thresh, key_white, chroma)
    hh, ww = a.shape
    touch = {}
    if anchor:
        touch = {'t': (a[0] > 0.5).sum() > ww * 0.004, 'b': (a[-1] > 0.5).sum() > ww * 0.004,
                 'l': (a[:, 0] > 0.5).sum() > hh * 0.004, 'r': (a[:, -1] > 0.5).sum() > hh * 0.004}
    ys, xs = np.nonzero(a > 0.05)
    pad = 12
    y0, y1 = max(0, ys.min() - pad), min(rgb.shape[0], ys.max() + pad + 1)
    x0, x1 = max(0, xs.min() - pad), min(rgb.shape[1], xs.max() + pad + 1)
    if touch.get('t'): y0 = 0
    if touch.get('b'): y1 = rgb.shape[0]
    if touch.get('l'): x0 = 0
    if touch.get('r'): x1 = rgb.shape[1]
    rgb, a = rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
    fg = decontaminate(rgb, a)
    fg = tone_luminance(fg, a, clarity=clarity)
    # place
    ph, pw = a.shape
    s = min(W * fill / pw, H * vfill / ph)
    nw, nh = max(1, int(round(pw * s))), max(1, int(round(ph * s)))
    interp = cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA
    pm = cv2.resize(fg * a[..., None], (nw, nh), interpolation=interp)
    ar = np.clip(cv2.resize(a, (nw, nh), interpolation=interp), 0, 1)
    fgr = np.where(ar[..., None] > 1e-3, pm / np.maximum(ar[..., None], 1e-3), 0)
    fgr = sharpen_L(np.clip(fgr, 0, 255), amount=0.5 if s <= 1.3 else 0.35, sigma=1.0 if s <= 1.3 else 1.3)
    cx, cy = W // 2, int(H * ycenter)
    ox, oy = cx - nw // 2, cy - nh // 2
    # parts cut by the original frame keep leaving the frame (no amputated straps)
    if touch.get('l'): ox = 0
    elif touch.get('r'): ox = W - nw
    if touch.get('t'): oy = 0
    elif touch.get('b'): oy = H - nh
    ox, oy = int(np.clip(ox, 0, W - nw)), int(np.clip(oy, 0, H - nh))
    A = np.zeros((H, W), np.float32); F = np.zeros((H, W, 3), np.float32)
    A[oy:oy + nh, ox:ox + nw] = ar; F[oy:oy + nh, ox:ox + nw] = fgr
    bg = backdrop(bd, seed=seed)
    dark = bd == 'noir'
    sh = shadows_jw(A, mode) if bd == 'jw' else shadows(A, mode, dark)
    shade = np.array([0.42, 0.38, 0.34], np.float32) if not dark else np.array([0.2, 0.2, 0.2], np.float32)
    bg = bg * (1 - sh[..., None] * (1 - shade[None, None]))
    comp = F * A[..., None] + bg * (1 - A[..., None])
    Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)).save(out, quality=93, subsampling=0, optimize=True)
    if save_mask: Image.fromarray((A * 255).astype(np.uint8)).save(save_mask)

def grade(path, out, clarity=0.15, max_side=1600, crop=None):
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    # trim flat white/near-white borders left by earlier exports
    g = rgb.min(axis=2)
    rows = np.where(~((g > 245).mean(axis=1) > 0.97))[0]; cols = np.where(~((g > 245).mean(axis=0) > 0.97))[0]
    rgb = rgb[rows.min():rows.max() + 1, cols.min():cols.max() + 1]
    if crop:
        h, w = rgb.shape[:2]; l, t, r, b = crop
        rgb = rgb[int(t * h):h - int(b * h), int(l * w):w - int(r * w)]
    fg = tone_luminance(rgb, None, clarity=clarity)
    h, w = fg.shape[:2]
    s = max_side / max(h, w)
    if s > 1:
        s = min(s, 2.0)
    fg = cv2.resize(fg, (int(w * s), int(h * s)), interpolation=cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA)
    fg = sharpen_L(np.clip(fg, 0, 255), amount=0.4, sigma=1.1)
    Image.fromarray(np.clip(fg, 0, 255).astype(np.uint8)).save(out, quality=93, subsampling=0, optimize=True)

if __name__ == '__main__':
    os.environ.setdefault('U2NET_HOME', os.path.join(os.path.dirname(__file__), '..', 'models'))
    plan = json.load(open(sys.argv[1]))
    outdir = sys.argv[2]; only = sys.argv[3] if len(sys.argv) > 3 else None
    for prod, items in plan.items():
        if only and prod != only: continue
        os.makedirs(f'{outdir}/{prod}', exist_ok=True)
        for idx, cfg in items.items():
            src = glob.glob(f'orig/{prod}/{int(idx):02d}_*')[0]
            mid = os.path.basename(src).split('_')[1]
            out = f'{outdir}/{prod}/{int(idx):02d}_{mid}.jpg'
            kind = cfg.pop('kind')
            if kind == 'studio': studio(src, out, seed=int(idx), **cfg)
            elif kind == 'grade': grade(src, out, **cfg)
            cfg['kind'] = kind
            print('ok', out, flush=True)


# ---------- 3-photo series helpers (4:5 frames, no product pixel changes) ----------
def _finish(img, out, max_up=2.0, target_w=1600):
    h, w = img.shape[:2]
    s = min(target_w / w, max_up)
    nw, nh = int(round(w * s)), int(round(h * s))
    img = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA)
    img = sharpen_L(np.clip(img, 0, 255), amount=0.4 if s <= 1.3 else 0.3, sigma=1.0 if s <= 1.3 else 1.3)
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(out, quality=93, subsampling=0, optimize=True)

def _trim(rgb):
    g = rgb.min(axis=2)
    rows = np.where(~((g > 245).mean(axis=1) > 0.97))[0]; cols = np.where(~((g > 245).mean(axis=0) > 0.97))[0]
    return rgb[rows.min():rows.max() + 1, cols.min():cols.max() + 1]

def life(path, out, cx=None, cy=None, clarity=0.15, crop_b=0.0, **_):
    """Lifestyle/desk photo: luminance-only grade, then a 4:5 crop centred on the product."""
    rgb = np.asarray(Image.open(path).convert('RGB'))
    rgb = _trim(rgb)
    if crop_b: rgb = np.ascontiguousarray(rgb[:rgb.shape[0] - int(rgb.shape[0] * crop_b)])
    h, w = rgb.shape[:2]
    if cx is None:
        m = isnet_mask(rgb) > 0.5
        ys, xs = np.nonzero(m)
        cx, cy = (xs.mean() / w, ys.mean() / h) if len(xs) else (0.5, 0.5)
    if w / h > 0.8:   # too wide: crop width
        cw, ch = int(h * 0.8), h
    else:             # too tall: crop height
        cw, ch = w, int(w / 0.8)
    x0 = int(np.clip(cx * w - cw / 2, 0, w - cw)); y0 = int(np.clip(cy * h - ch / 2, 0, h - ch))
    crop = rgb[y0:y0 + ch, x0:x0 + cw].astype(np.float32)
    _finish(tone_luminance(crop, None, clarity=clarity), out)

def pad(path, out, clarity=0.15, crop_b=0.0, crop_t=0.0, **_):
    """Square flat-lay where every piece matters: extend the background (top/bottom) to 4:5 instead of cropping."""
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h0 = rgb.shape[0]; rgb = rgb[int(h0 * crop_t):h0 - int(h0 * crop_b)]
    rgb = tone_luminance(rgb, None, clarity=clarity)
    h, w = rgb.shape[:2]
    th = int(round(w / 0.8)); extra = th - h
    if extra > 0:
        t = extra // 2; b = extra - t
        big = cv2.copyMakeBorder(rgb, t, b, 0, 0, cv2.BORDER_REPLICATE)
        # plain backdrop tone taken from the photo's own background (top band), as on a seamless sweep
        tone = np.median(rgb[:max(4, h // 20)].reshape(-1, 3), axis=0)
        soft = np.empty_like(big); soft[:] = tone
        wgt = np.zeros((th, 1, 1), np.float32)
        ramp = 24
        for y in range(th):
            d = max(t - y, y - (t + h - 1), 0)
            wgt[y] = min(1.0, d / ramp)
        rgb = big * (1 - wgt) + soft * wgt
    _finish(rgb, out)

def detail(path, out, cx=0.5, cy=0.5, cw=0.5, clarity=0.25, **_):
    """Close-up: 4:5 crop of an existing high-resolution photo (cw = crop width as fraction of image width)."""
    rgb = np.asarray(Image.open(path).convert('RGB'))
    h, w = rgb.shape[:2]
    pw = int(w * cw); ph = int(pw / 0.8)
    if ph > h: ph = h; pw = int(ph * 0.8)
    x0 = int(np.clip(cx * w - pw / 2, 0, w - pw)); y0 = int(np.clip(cy * h - ph / 2, 0, h - ph))
    crop = rgb[y0:y0 + ph, x0:x0 + pw].astype(np.float32)
    _finish(tone_luminance(crop, None, clarity=clarity), out)

def run_series(plan, outdir, only=None):
    import json
    for prod, spec in plan.items():
        if only and prod != only: continue
        os.makedirs(f'{outdir}/{prod}', exist_ok=True)
        for item in spec['items']:
            if item.get('kind') in (None, 'keep'): continue
            src = glob.glob(f"orig/{prod}/{int(item['src']):02d}_*")[0]
            out = f"{outdir}/{prod}/{int(item['slot']):02d}.jpg"
            cfg = {k: v for k, v in item.items() if k not in ('kind', 'src', 'slot', 'alt', 'role')}
            k = item['kind']
            if k == 'studio': studio(src, out, seed=int(item['slot']), **cfg)
            elif k == 'life': life(src, out, **cfg)
            elif k == 'pad': pad(src, out, **cfg)
            elif k == 'detail': detail(src, out, **cfg)
            elif k == 'grade': grade(src, out, **cfg)
            print('ok', out, flush=True)
