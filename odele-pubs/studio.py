import sys, numpy as np
from PIL import Image, ImageFilter, ImageEnhance
W,H=922,1152
def fond():
    y=np.linspace(0,1,H)[:,None]; x=np.linspace(-1,1,W)[None,:]
    wall=np.array([244,238,228.]); floor=np.array([233,224,210.])
    hz=0.66
    t=np.clip((y-hz)/0.04+0.5,0,1)
    base=wall*(1-t)[...,None]+floor*t[...,None]
    vig=1-0.10*(x**2)-0.06*((y-0.45)**2)
    base=base*vig[...,None]
    # lumière douce en haut à gauche
    glow=np.exp(-(((x+0.4)/0.9)**2+((y-0.25)/0.5)**2))
    base=base+10*glow[...,None]
    n=np.random.default_rng(1).normal(0,1.2,(H,W,1))
    return Image.fromarray(np.clip(base+n,0,255).astype('uint8'))
def compose(cut, out, largeur=0.80, sol=0.80):
    im=Image.open(cut).convert('RGBA'); im=im.crop(im.getbbox())
    s=W*largeur/im.width; im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS)
    rgb=ImageEnhance.Sharpness(im.convert('RGB')).enhance(1.25); a=im.split()[3]
    im=Image.merge('RGBA',(*rgb.split(),a))
    bg=fond().convert('RGBA')
    x=(W-im.width)//2; y=int(H*sol)-im.height
    # ombre de contact + ombre portée
    sh=Image.new('L',(W,H),0)
    bot=Image.new('L',(im.width,int(im.height*0.10)),0)
    from PIL import ImageDraw
    d=ImageDraw.Draw(sh); cx=W//2; yb=int(H*sol)
    d.ellipse([x+im.width*0.06,yb-14,x+im.width*0.94,yb+22],fill=150)
    sh=sh.filter(ImageFilter.GaussianBlur(18))
    d2=Image.new('L',(W,H),0); ImageDraw.Draw(d2).ellipse([x+im.width*0.15,yb-6,x+im.width*0.85,yb+8],fill=200)
    d2=d2.filter(ImageFilter.GaussianBlur(5))
    dark=Image.new('RGBA',(W,H),(70,52,38,255))
    bg=Image.composite(dark,bg,Image.eval(sh,lambda v:v*0.45))
    bg=Image.composite(dark,bg,Image.eval(d2,lambda v:v*0.5))
    bg.alpha_composite(im,(x,y))
    bg.convert('RGB').save(out,quality=93)
if __name__=='__main__':
    compose(sys.argv[1],sys.argv[2],float(sys.argv[3]) if len(sys.argv)>3 else 0.8)
