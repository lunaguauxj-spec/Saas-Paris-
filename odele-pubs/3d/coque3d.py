"""Coque Ormée en 3D, d'après les photos de la boutique (1 unité = 1 cm).
Le dos est projeté depuis la vraie photo ; tranches, face avant, mousquetons et cordon sont modélisés.
python coque3d.py <couleur> <sortie> <vue> [options]   (voir la fin du fichier)"""
import bpy, math, os, sys
from mathutils import Vector
D=os.path.dirname(os.path.abspath(__file__))
K=57.0; CX,CY=300.0,511.0                      # photo redressée : pixels par cm et centre
def px(x,y): return ((x-CX)/K,(CY-y)/K)
GEO={'bordeaux':dict(w=(75,525),h=(74,950),pk=(86,494,344,941),cam=(90,317,88,308),isl=(106,306,101,299),L=[(162,152),(249,194),(162,243)],f=(250,133),l=(252,264),sp=(484,530,424,826),pu=(492,384)),
'noir':dict(w=(75,521),h=(74,943),pk=(84,478,350,938),cam=(90,312,84,301),isl=(107,304,97,294),L=[(164,153),(248,194),(162,242)],f=(251,133),l=(253,263),sp=(470,512,440,830),pu=(486,392)),
'rose':dict(w=(75,527),h=(74,966),pk=(80,488,368,962),cam=(85,314,88,320),isl=(102,300,105,308),L=[(158,159),(246,203),(157,253)],f=(248,139),l=(250,275),sp=(476,524,458,864),pu=(482,376))}
LEATHER={'bordeaux':(.33,.006,.014),'noir':(.012,.011,.010),'rose':(.72,.34,.40)}
TAPE={'bordeaux':(.62,.01,.035),'noir':(.02,.02,.02),'rose':(.80,.45,.52)}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name,col,rough=.5,metal=0,coat=0,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.12
    return m
def photo_mat(c,name,path,scale=None,rough=.42,bump=.35):
    """scale=None : projection frontale exacte de la photo ; sinon motif croco répété."""
    m=mat(name,(1,1,1),rough,0,.12); n=m.node_tree.nodes; l=m.node_tree.links; b=n['Principled BSDF']
    im=n.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(path,check_existing=True); im.interpolation='Cubic'
    tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping')
    if scale is None:
        W,H=[v/3 for v in im.image.size]
        mp.inputs['Scale'].default_value=(K/W,K/H,1); mp.inputs['Location'].default_value=(CX/W,1-CY/H,0)
        l.new(tc.outputs['Object'],mp.inputs['Vector']); l.new(mp.outputs['Vector'],im.inputs['Vector'])
    else:
        im.projection='BOX'; im.projection_blend=.25; mp.inputs['Scale'].default_value=(scale,)*3
        l.new(tc.outputs['Object'],mp.inputs['Vector']); l.new(mp.outputs['Vector'],im.inputs['Vector'])
    gm=n.new('ShaderNodeGamma'); gm.inputs[1].default_value={'bordeaux':1.2,'noir':1.2,'rose':1.08}[c]; l.new(im.outputs['Color'],gm.inputs[0]); l.new(gm.outputs[0],b.inputs['Base Color'])
    bw=n.new('ShaderNodeRGBToBW'); bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.05; bp.invert=True
    l.new(im.outputs['Color'],bw.inputs[0]); l.new(bw.outputs[0],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal'])
    return m
def outline(x0,x1,y0,y1,r,n=14):
    P=[]
    for cx,cy,a in [(x1-r,y1-r,0),(x0+r,y1-r,90),(x0+r,y0+r,180),(x1-r,y0+r,270)]:
        for i in range(n+1):
            t=math.radians(a+90*i/n); P.append((cx+r*math.cos(t),cy+r*math.sin(t)))
    return P
def slab(name,rect,r,z0,z1,m,bev=.08,seg=5,puff=0):
    """Plaque aux coins arrondis, de z0 à z1, arêtes adoucies."""
    P=outline(*rect,r); N=len(P); V=[];F=[]
    def ring(ins,z):
        cx=(rect[0]+rect[1])/2; cy=(rect[2]+rect[3])/2; a=(rect[1]-rect[0])/2; b=(rect[3]-rect[2])/2
        V.extend(((x-cx)*(1-ins/a)+cx,(y-cy)*(1-ins/b)+cy,z) for x,y in P)
    for i in range(seg+1):
        t=math.pi/2*i/seg; ring(bev*(1-math.sin(t)),z0+bev*(1-math.cos(t)))
    for i in range(seg+1):
        t=math.pi/2*i/seg; ring(bev*(1-math.cos(t)),z1-bev*(1-math.sin(t)))
    k=2*(seg+1)
    if puff:
        for ins,dz in ((.35,.35),(.9,.75),(1.7,1)):
            ring(bev+ins,z1+puff*dz); k+=1
    for j in range(k-1):
        for i in range(N): F.append((j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i))
    F.append(tuple(reversed(range(N)))); F.append(tuple((k-1)*N+i for i in range(N)))
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); me.materials.append(m)
    for p in me.polygons: p.use_smooth=True
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o
def tube(name,pts,r,m,closed=False,flat=None,smooth=True):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.resolution_u=10
    s=cu.splines.new('BEZIER' if smooth else 'POLY')
    if smooth:
        s.bezier_points.add(len(pts)-1)
        for b,p in zip(s.bezier_points,pts): b.co=p; b.handle_left_type=b.handle_right_type='AUTO'
    else:
        s.points.add(len(pts)-1)
        for b,p in zip(s.points,pts): b.co=(*p,1)
    s.use_cyclic_u=closed
    if flat:
        bpy.ops.curve.primitive_bezier_circle_add(); q=bpy.context.object; q.name=name+'_profil'; q.scale=(flat[0],flat[1],1); q.hide_render=True; cu.bevel_mode='OBJECT'; cu.bevel_object=q; cu.use_fill_caps=True
    else: cu.bevel_depth=r; cu.bevel_resolution=6; cu.use_fill_caps=True
    cu.materials.append(m); o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); return o
def cyl(name,x,y,z0,z1,r,m,bev=.03):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=z1-z0,location=(x,y,(z0+z1)/2)); o=bpy.context.object; o.name=name; o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3; b.limit_method='ANGLE'
    bpy.ops.object.shade_smooth(); return o

def coque(c,cordon='pend'):
    """Construit la coque centrée à l'origine, dos vers +Z, haut vers +Y. Renvoie l'objet parent."""
    g=GEO[c]; before=set(bpy.data.objects)
    R=lambda a:(px(a[0],0)[0],px(a[1],0)[0],px(0,a[3])[1],px(0,a[2])[1])
    noir=mat('coque noire',(.012,.013,.016),.42); ph=photo_mat(c,'dos photo',f'{D}/tex/dos-{c}.jpg'); pp=photo_mat(c,'poche photo',f'{D}/tex/poche-{c}.jpg'); cr=photo_mat(c,'croco',f'{D}/tex/croco-{c}.jpg',.17)
    tape=mat('ruban zip',TAPE[c],.8); gold=mat('métal doré clair',(.86,.66,.42),.2,1); rg=mat('métal or rose',(.80,.50,.36),.2,1)
    verre=mat('verre',(.004,.004,.006),.05,0,1); blanc=mat('bloc photo',(.82,.82,.84),.22,0,.6)
    w0,w1=px(g['w'][0],0)[0],px(g['w'][1],0)[0]; h0,h1=px(0,g['h'][1])[1],px(0,g['h'][0])[1]
    T=1.15; zb=T/2                                       # épaisseur coque
    slab('coque',(w0,w1,h0,h1),1.28,-zb,zb,noir,.30,8)
    slab('dos croco',(w0+.34,w1-.50,h0+.2,h1-.27),.98,zb-.02,zb+.035,ph,.03,3)
    # face avant : écran et fin rebord
    slab('écran',(w0+.24,w1-.24,h0+.24,h1-.24),1.05,-zb-.012,-zb+.1,verre,.02,3)
    scr=mat('fond écran',(.02,.02,.02),.3); n=scr.node_tree.nodes; l=scr.node_tree.links; gr=n.new('ShaderNodeTexGradient'); tc=n.new('ShaderNodeTexCoord'); rp=n.new('ShaderNodeValToRGB'); mp=n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(0,0,math.radians(-70)); mp.inputs['Scale'].default_value=(.06,)*3; mp.inputs['Location'].default_value=(.5,.3,0)
    l.new(tc.outputs['Object'],mp.inputs[0]); l.new(mp.outputs[0],gr.inputs[0]); l.new(gr.outputs[0],rp.inputs[0]); rp.color_ramp.elements[0].color=(*LEATHER[c],1); rp.color_ramp.elements[1].color=(.75,.55,.45,1)
    b=n['Principled BSDF']; l.new(rp.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.55
    slab('image écran',(w0+.38,w1-.38,h0+.38,h1-.38),.95,-zb-.018,-zb+.05,scr,.005,2)
    slab('encoche',(-.95,.95,h1-.95,h1-.62),.16,-zb-.022,-zb,verre,.004,2)
    # boutons
    for y0,y1,x in ((2.6,4.2,w1-.02),(3.6,4.5,w0+.02),(2.3,3.2,w0+.02)): slab('bouton',(x-.05,x+.05,y0,y1),.045,-.16,.16,noir,.03,3)
    # bloc photo
    cm=R(g['cam']); slab('cadre photo',cm,.95,zb-.05,zb+.30,noir,.10,5); slab('bloc photo',R(g['isl']),.82,zb,zb+.315,blanc,.02,3)
    for i,(x,y) in enumerate(g['L']):
        X,Y=px(x,y); cyl('bague',X,Y,zb+.28,zb+.46,.69,mat('bague',(.75,.75,.77),.22,1)); cyl('optique',X,Y,zb+.3,zb+.475,.60,verre,.02); cyl('iris',X,Y,zb+.47,zb+.478,.24,mat('iris',(.05,.05,.07),.15,.6),0); cyl('pupille',X,Y,zb+.476,zb+.482,.11,verre,0)
    X,Y=px(*g['f']); cyl('flash',X,Y,zb+.3,zb+.33,.21,mat('flash',(.95,.85,.7),.3),.01); X,Y=px(*g['l']); cyl('lidar',X,Y,zb+.3,zb+.33,.22,verre,.01)
    # poche : deux panneaux et le zip entre les deux
    p=R(g['pk']); a=zb+.03; r=.78
    slab('poche bas',(p[0]+.06,p[1]-.06,p[2]+.08,p[3]-.06),r,a,a+.26,cr,.09,4)
    slab('ruban',(p[0]+.07,p[1]-.07,p[2]+.07,p[3]-.07),r-.05,a+.2,a+.62,tape,.02,2)
    q=(p[0]+.11,p[1]-.13,p[2]+.15,p[3]-.13); o=slab('poche haut',q,r-.08,a+.52,a+.80,pp,.10,5,puff=.07); o.data.materials.append(cr)
    for f in o.data.polygons:
        if f.normal.z<.75: f.material_index=1
    Z=a+.41; P=outline(p[0]+.03,p[1]-.03,p[2]+.03,p[3]-.03,r-.03,10)
    # dents : réparties sur le contour, sauf côté charnière (droite)
    per=[];tot=0
    for i in range(len(P)):
        q=P[(i+1)%len(P)]; d=math.dist(P[i],q); per.append((tot,d,P[i],q)); tot+=d
    V=[];F=[]; st=.115; k=0; sy0,sy1=px(0,g['sp'][3])[1],px(0,g['sp'][2])[1]
    while k*st<tot:
        s=k*st; k+=1
        for t0,d,A,B in per:
            if t0<=s<t0+d: break
        u=(s-t0)/d; x=A[0]+(B[0]-A[0])*u; y=A[1]+(B[1]-A[1])*u; tx,ty=(B[0]-A[0])/d,(B[1]-A[1])/d; nx,ny=ty,-tx
        if x>p[1]-.3 and sy0<y<sy1: continue
        b0=len(V)
        for dz in (-.065,.065):
            for du,dv in ((-.032,-.05),(.032,-.05),(.032,.045),(-.032,.045)): V.append((x+tx*du+nx*dv,y+ty*du+ny*dv,Z+dz))
        F+=[tuple(b0+i for i in f) for f in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))]
    me=bpy.data.meshes.new('dents'); me.from_pydata(V,[],F); me.materials.append(mat('dents',(.90,.80,.66),.28,1)); bpy.context.collection.objects.link(bpy.data.objects.new('dents',me))
    # charnière en croco
    x0,x1=px(g['sp'][0],0)[0],px(g['sp'][1],0)[0]
    slab('charnière',(p[1]-.32,min(x1,w1+.05),sy0,sy1),.16,a-.02,a+.70,cr,.15,6)
    # curseur et tirette
    X,Y=px(*g['pu']); slab('curseur',(X-.30,X+.12,Y-.14,Y+.14),.08,Z-.16,Z+.20,gold,.05,3)
    tube('anneau',[(X+.12+.17*math.cos(t)*1.3,Y+.05+.13*math.sin(t),Z+.06+.08*math.sin(t)) for t in [i*math.pi/4 for i in range(8)]],.035,gold,True)
    tab=slab('tirette',(0,1.15,-.23,.23),.09,-.05,.05,gold,.03,3); tab.location=(X+.30,Y+.10,Z+.07); tab.rotation_euler=(0,.10,math.radians(18 if c!='noir' else -28))
    s2=slab('fente',(.72,.94,-.11,.11),.04,-.055,.055,mat('fente',(.05,.04,.03),.6),.005,2); s2.parent=tab
    # anneaux, mousquetons, cordon
    ends=[]
    for xp in (213,420):
        X=px(xp,0)[0]; yb=h0
        tube('anneau D',[(X+.62*math.cos(t),yb-.02+.60*math.sin(t),zb-.28+.02*math.cos(t)) for t in [i*math.pi/6 for i in range(12)]],.055,rg,True)
        y=yb-.56
        tube('mousqueton',[(X,y+.02,zb-.28-.12),(X-.16,y-.28,zb-.28),(X-.17,y-.75,zb-.28),(X,y-1.02,zb-.28),(X+.17,y-.75,zb-.28),(X+.16,y-.28,zb-.28),(X,y+.02,zb-.28+.12)],.055,rg)
        cyl_=cyl('axe',0,0,-.17,.17,.12,rg,.03); cyl_.location=(X,y-1.15,zb-.28); cyl_.rotation_euler=(math.pi/2,0,0)
        tube('boucle',[(X-.30,y-1.36,zb-.28),(X+.30,y-1.36,zb-.28),(X+.30,y-1.62,zb-.28),(X-.30,y-1.62,zb-.28)],.05,rg,True,smooth=False)
        slab('patte',(X-.24,X+.24,y-2.9,y-1.44),.16,zb-.28-.09,zb-.28+.09,cr,.05,4); cyl('rivet',X,y-2.45,zb-.28+.07,zb-.28+.13,.11,rg,.02)
        ends.append((X,y-2.6,zb-.28))
    A,B=ends; z=A[2]
    if cordon=='pend': # droit, hors champ
        for E_,s in ((A,-1),(B,1)): tube('cordon',[E_,(E_[0]+.1*s,E_[1]-6,z),(E_[0]+.5*s,E_[1]-16,z),(E_[0]+.9*s,E_[1]-40,z)],0,cr,flat=(.24,.045))
    elif cordon=='boucle':
        tube('cordon',[A,(A[0]-.9,A[1]-3.2,z+.1),(A[0]+.1,A[1]-6.6,z),((A[0]+B[0])/2,A[1]-7.9,z),(B[0]-.1,B[1]-6.6,z),(B[0]+.9,B[1]-3.2,z-.1),B],0,cr,flat=(.24,.045))
    e=bpy.data.objects.new('COQUE_'+c,None); bpy.context.collection.objects.link(e)
    for o in set(bpy.data.objects)-before-{e}:
        if o.parent is None: o.parent=e
    if not cordon:
        for o in e.children:
            if o.name.split('.')[0] in ('mousqueton','axe','boucle','patte','rivet'): o.hide_render=True
    return e

def light(loc,size,power,target=(0,0,0),col=(1,1,1)):
    l=bpy.data.lights.new('l','AREA'); l.size=size; l.energy=power; l.color=col; o=bpy.data.objects.new('l',l); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def studio(world=.34):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,.98,.95,1); w.node_tree.nodes['Background'].inputs[1].default_value=world
    light((-20,26,22),9,8200); light((26,6,10),6,4200,col=(1,.94,.86)); light((-4,-30,16),12,2600); light((10,18,-26),10,4200); light((-30,0,-6),8,1800)
def camera(loc,target=(0,0,0),lens=70,roll=0,dof=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_fit='VERTICAL'; c.sensor_height=36; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); o.location=loc
    q=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y'); o.rotation_euler=q.to_euler(); o.rotation_euler.rotate_axis('Z',roll); bpy.context.scene.camera=o
    if dof: c.dof.use_dof=True; c.dof.focus_distance=dof[0]; c.dof.aperture_fstop=dof[1]
    return o
def setup(w,h,samples=40,transparent=True):
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'; s.cycles.max_bounces=5; s.render.resolution_x=w; s.render.resolution_y=h; s.render.film_transparent=transparent
    s.view_settings.view_transform='Standard'; s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'; s.render.use_persistent_data=True; return s
def shoot(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)

# Angles de référence : rotation (x,y,z) en degrés de la coque devant une caméra fixe
VUES={'dos':(0,0,0),'trois-quarts-gauche':(-8,38,0),'trois-quarts-droit':(-8,-38,0),'profil':(0,84,0),'plongee':(-58,0,24),'contre-plongee':(48,-22,-8),'face':(0,180,0),'suspendue':(0,-28,180)}
if __name__=='__main__':
    c,out=sys.argv[1:3]; noms=sys.argv[3].split(',') if len(sys.argv)>3 else list(VUES); W=int(sys.argv[4]) if len(sys.argv)>4 else 450
    reset(); e=coque(c,'boucle'); studio(); camera((0,0,60),(0,0,0),lens=84); setup(W,W*16//9,32)
    bpy.context.scene.camera.location.y=-2.2
    for v in noms:
        r=VUES[v]; e.rotation_euler=[math.radians(a) for a in r]; bpy.context.scene.camera.location.y=2.2 if v=='suspendue' else -2.2
        shoot(f'{out}/{c}-{v}.png')
