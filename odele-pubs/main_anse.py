"""Redessine seulement la main pour qu'elle serre l'anse ; ensuite on remet les vrais pixels de l'anse partout où il n'y a pas de doigts."""
import sys, numpy as np, torch
from PIL import Image, ImageDraw, ImageFilter
from diffusers import StableDiffusionInpaintPipeline, LCMScheduler
M = '/tmp/claude-0/s/721190021835/scratchpad/models/'
torch.set_num_threads(4)
src, avant, gx, gy, out, couleur, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6], int(sys.argv[7])
im = Image.open(src).convert('RGB'); base = Image.open(avant).convert('RGB')   # composite (avec sac) et photo d'origine (sans sac)
R = 200; box = (gx - R, gy - R, gx + R, gy + R); crop = im.crop(box).resize((512, 512), Image.LANCZOS)
m = Image.new('L', (512, 512), 0); d = ImageDraw.Draw(m)
d.ellipse((256 - 120, 256 - 170, 256 + 120, 256 + 110), fill=255); m = m.filter(ImageFilter.GaussianBlur(8))
pipe = StableDiffusionInpaintPipeline.from_pretrained(M + 'rv', torch_dtype=torch.float32, safety_checker=None)
pipe.scheduler = LCMScheduler.from_config(pipe.scheduler.config); pipe.load_lora_weights(M + 'lcm'); pipe.fuse_lora()
p = f'RAW photo, close-up of a woman hand firmly gripping the thin {couleur} leather top handle of a handbag, fingers wrapped around the handle, natural skin, sleeve of a taupe blazer, sharp'
neg = 'deformed hand, extra fingers, missing fingers, blurry, text, logo'
r = pipe(prompt=p, negative_prompt=neg, image=crop, mask_image=m, strength=0.8, num_inference_steps=8, guidance_scale=1.5,
         generator=torch.manual_seed(seed)).images[0]
r.save(out + '_raw.png')
# ne garder du résultat que la peau (doigts) ; partout ailleurs les pixels d'origine (sac compris)
a = np.array(r).astype(int); sk = ((a[..., 0] - a[..., 2]) > 55) & (a[..., 0] > 100) & (a[..., 0] > a[..., 1])
sk = Image.fromarray((sk * 255).astype('uint8')).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.5))
sk = Image.fromarray((np.array(sk).astype(float) * np.array(m).astype(float) / 255).astype('uint8'))
mix = Image.composite(r, crop, sk).resize((2 * R, 2 * R), Image.LANCZOS)
res = im.copy(); res.paste(mix, box[:2]); res.save(out)
