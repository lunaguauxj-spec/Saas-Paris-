"""Séquences d'images transparentes utilisées par testing-coque.html.
python sequences.py libre|pend|zip|dessous|tranche <couleur> [i/n]   -> 3d/seq/<jeu>-<couleur>/<cle>.webp
libre : coque seule, clé = lacet en degrés ; pend : suspendue à son cordon ; les autres : plans de caméra (clé = n° d'image)."""
import sys,os,math
from coque3d import *
jeu,c=sys.argv[1:3]; part,tot=[int(x) for x in (sys.argv[3] if len(sys.argv)>3 else '0/1').split('/')]; seul=[int(x) for x in sys.argv[4].split(',')] if len(sys.argv)>4 else None
mix_=lambda a,b,k:a+(b-a)*k; N=30; lis=lambda k:k*k*(3-2*k)
reset(); e=coque(c,{'libre':None,'pend':'boucle','tranche':'pend','detail':None}.get(jeu,'boucle')); studio()
if jeu=='libre':
    setup(600,1041,20); camera((0,-(520.5-CY)/K,90),(0,-(520.5-CY)/K,0),lens=36*90/(1041/K)); cles=sorted(set(range(-45,46,3))|set(range(-180,180,9)))
    def pose(k): e.rotation_euler=(0,math.radians(k),0)
elif jeu=='pend':   # image 700x1600, tête en bas comme une vraie coque en bandoulière ; centre de la coque à 1090 px du haut
    setup(700,1600,20); y=(1090-800)/K; camera((0,y,90),(0,y,0),lens=36*90/(1600/K)); cles=list(range(-45,46,3))
    def pose(k): e.rotation_euler=(0,math.radians(k),math.pi)
else:
    N=84 if jeu=='detail' else N; s=setup(810,1440,20); cles=list(range(N))
    if jeu=='zip':   # la lumière de droite éblouit à cet angle rasant
        for o in bpy.data.objects:
            if o.type=='LIGHT' and o.location.x>20: o.location=(-6,-26,16); o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler(); o.data.energy=3000
    def pose(i):
        k=lis(i/(N-1))*.8+.2*i/(N-1)
        for o in [o for o in bpy.data.objects if o.type=='CAMERA']: bpy.data.objects.remove(o)
        if jeu=='zip': camera((-13,-8+6*k,13),(-2.3,-4.6+5*k,1.0),lens=42,roll=math.radians(-78),dof=(16.5,2.0))
        elif jeu=='detail': k=i/(N-1); camera((15-9*k,-7+6*k,15-3*k),(3.0,2.1,1.0),lens=mix_(40,58,k),roll=math.radians(6))
        elif jeu=='dessous': camera((9-17*k,-30,17),(0,-3.2,.4),lens=52)
        else:
            e.rotation_euler=(0,math.radians(96-72*k),math.pi); camera((0,-1+1.5*k,46),(0,2.2,0),lens=72)
out=f'{D}/seq/{jeu}-{c}'; os.makedirs(out,exist_ok=True)
s=bpy.context.scene; s.render.image_settings.file_format='WEBP'; s.render.image_settings.color_mode='RGBA'; s.render.image_settings.quality=90
for k in (seul or cles)[part::tot]:
    f=f'{out}/{k}.webp'
    if os.path.exists(f) and not seul: continue
    pose(k); shoot(f)
