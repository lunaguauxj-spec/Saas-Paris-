"""Décors réalistes pour les vidéos TikTok ODELE (fond seulement : le produit, lui, est toujours la vraie photo détourée).

Génère des photos de lieux vides (terrasse de café, table de restaurant, rue, coiffeuse…) avec un modèle
d'image libre d'usage commercial (Realistic Vision 5.1, licence CreativeML OpenRAIL-M, + VAE sd-vae-ft-mse
MIT + LCM-LoRA openrail++), sur processeur. Sortie : img/decors/<nom>.jpg en 1080 × 1920.

  MODELES=<dossier> python decors.py [nom ...]      (sans nom : tous les décors manquants de DECORS)

Installation (une fois par machine, ~6 Go) :
  python3 -m venv sd && . sd/bin/activate && pip install torch diffusers transformers accelerate safetensors peft pillow
  puis télécharger depuis huggingface.co dans <MODELES>/rv : SG161222/Realistic_Vision_V5.1_noVAE (model_index.json,
  scheduler/, text_encoder/, tokenizer/, unet/), dans <MODELES>/rv/vae : stabilityai/sd-vae-ft-mse (config.json +
  diffusion_pytorch_model.safetensors), dans <MODELES>/lcm : latent-consistency/lcm-lora-sdv1-5.
Après génération : regarder chaque décor, jeter ceux avec des personnes ou des objets bizarres, puis noter dans
img/decors/reglages.json où poser le produit (x, y du point de contact, w, filtre).

Les vidéos qui utilisent un décor généré sont publiées avec isAiGenerated: true.
Le modèle n'est jamais utilisé pour dessiner un produit ODELE (ce serait tromper sur la marchandise).
"""
import os, sys, zlib
import torch
from diffusers import StableDiffusionPipeline, LCMScheduler, AutoencoderKL
from PIL import Image, ImageFilter
import numpy as np

DIR = os.path.dirname(os.path.abspath(__file__))
MOD = os.environ.get('MODELES', '/tmp/modeles')
STYLE = ('close-up, the empty surface fills the bottom half of the photo, seen from slightly above, '
         'RAW photo, vertical smartphone photo, photorealistic, natural light, shallow depth of field, '
         'film grain, high detail, 35mm')
NEG = ('people in foreground, person, hands, face, text, letters, logo, watermark, bag, handbag, purse, wallet, '
       'phone, cartoon, illustration, render, 3d, cgi, painting, deformed, blurry foreground, lowres, oversaturated')
# Chaque décor laisse une surface libre en bas de l'image (à ~60-75 % de la hauteur) pour y poser le produit.
DECORS = {
    'terrasse-paris': 'top of an empty round white marble bistro table in the foreground, single tabletop, Paris café terrace on the sidewalk, '
                      'wicker chairs, haussmann buildings blurred in the background, late afternoon golden sun',
    'resto-soir': 'empty dark wooden restaurant table in the foreground, warm candle light, wine glass in the back, '
                  'cosy restaurant at night, warm bokeh lights in the background',
    'rue-paris': 'empty stone ledge of a parisian building in the foreground, paris street with haussmann buildings, '
                 'cafe awning and trees blurred in the background, overcast soft daylight',
    'coiffeuse': 'empty white wooden vanity table in the foreground, round mirror, perfume bottle and small plant on the '
                 'side, bright feminine bedroom, soft morning window light',
    'bureau': 'empty light oak desk in the foreground, closed laptop and cup of coffee on the side, bright modern office, '
              'large window with city view blurred',
    'banc-parc': 'empty wooden park bench seat in the foreground, autumn park in paris, golden leaves on the ground, '
                 'trees blurred in the background, soft afternoon light',
    'lit-matin': 'empty white linen bed cover in the foreground, cosy bedroom, soft morning light through sheer curtains, '
                 'beige cushions',
    'vitrine': 'empty light wooden shelf in the foreground, chic small boutique interior, warm spotlights, '
               'plants and soft beige walls blurred in the background',
    'soiree-bokeh': 'empty black lacquered bar counter in the foreground, elegant cocktail bar at night, '
                    'golden fairy lights bokeh in the background',
}


def pipe():
    vae = AutoencoderKL.from_pretrained(os.path.join(MOD, 'rv', 'vae'))
    p = StableDiffusionPipeline.from_pretrained(os.path.join(MOD, 'rv'), vae=vae, safety_checker=None,
                                                requires_safety_checker=False)
    p.scheduler = LCMScheduler.from_config(p.scheduler.config)
    p.load_lora_weights(os.path.join(MOD, 'lcm'))
    p.fuse_lora()
    torch.set_num_threads(os.cpu_count() or 4)
    return p


def fini(img):
    """512 × 912 → 1080 × 1920, netteté légère et grain fin pour un rendu « photo de téléphone »."""
    img = img.resize((1080, 1920), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    a = np.asarray(img).astype(np.float32)
    a += np.random.default_rng(7).normal(0, 3.2, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def main():
    noms = sys.argv[1:] or [n for n in DECORS if not os.path.exists(os.path.join(DIR, 'img', 'decors', n + '.jpg'))]
    if not noms:
        print('Tous les décors existent déjà.'); return
    os.makedirs(os.path.join(DIR, 'img', 'decors'), exist_ok=True)
    p = pipe()
    for n in noms:
        g = torch.Generator().manual_seed(zlib.crc32(n.encode()))
        im = p(f'{DECORS[n]}, {STYLE}', negative_prompt=NEG, width=512, height=912, num_inference_steps=6,
               guidance_scale=1.5, generator=g).images[0]
        out = os.path.join(DIR, 'img', 'decors', n + '.jpg')
        fini(im).save(out, quality=88)
        print(out)


if __name__ == '__main__':
    main()
