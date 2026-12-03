# Détoure des photos produit : python3 detourer.py <dossier_source> <dossier_sortie>
# Modèle rembg isnet-general-use, recadrage sur le sujet, 900 px max, export WebP + PNG.
import sys, glob, os
from rembg import remove, new_session
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
s = new_session("isnet-general-use")
for f in sorted(glob.glob(os.path.join(src, "*"))):
    name = os.path.splitext(os.path.basename(f))[0]
    im = Image.open(f).convert("RGB")
    cut = remove(im, session=s, alpha_matting=False, post_process_mask=True)
    bbox = cut.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    if bbox: cut = cut.crop(bbox)
    cut.thumbnail((900, 900), Image.LANCZOS)
    cut.save(os.path.join(out, name + ".webp"), "WEBP", quality=82, method=6)
    cut.save(os.path.join(out, name + ".png"), optimize=True)
    print(name, cut.size, os.path.getsize(os.path.join(out, name + ".webp")), flush=True)
