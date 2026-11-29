import json, glob, os
S = lambda slot, bd, mode='stand', alt='', **k: dict(slot=slot, src=slot, kind='studio', bd=bd, mode=mode, alt=alt, **k)
F = lambda slot, bd, alt='', **k: S(slot, bd, 'flat', alt, fill=k.pop('fill', 0.76), vfill=k.pop('vfill', 0.68), ycenter=0.5, **k)
L = lambda slot, alt='', src=None, **k: dict(slot=slot, src=src or slot, kind='life', alt=alt, **k)
P = lambda slot, alt='': dict(slot=slot, src=slot, kind='pad', alt=alt)
D = lambda slot, src, alt='', **k: dict(slot=slot, src=src, kind='detail', alt=alt, **k)
G = lambda slot, alt='', **k: dict(slot=slot, src=slot, kind='grade', alt=alt, **k)

plan = {
 'sac-croco-duo': dict(
   items=[S(6,'ivoire',alt='Sac à main effet croco noir et son portefeuille assorti'),
          S(7,'ivoire',alt='Sac à main effet croco marron et son portefeuille assorti'),
          S(8,'ivoire',alt='Sac à main effet croco rouge et son portefeuille assorti'),
          F(5,'ivoire',fill=0.78,alt='Intérieur du sac à main effet croco : trois compartiments'),
          D(4,4,cx=0.50,cy=0.40,cw=0.40,alt='Détail du fermoir tourniquet et du grain croco verni')],
   order=[6,7,8,5,4], remove=[1,2,3]),
 'sac-boite-croco': dict(
   items=[S(4,'ivoire',alt='Sac à main boîte effet croco noir, chaîne acrylique'),
          S(5,'taupe',alt='Sac à main boîte effet croco beige, chaîne acrylique'),
          D(3,3,cx=0.50,cy=0.60,cw=0.62,alt='Détail du grain croco et de la chaîne acrylique')],
   order=[4,5,3], remove=[1,2]),
 'cabas': dict(
   items=[S(1,'taupe',fill=0.62,vfill=0.66,alt='Sac cabas assemblé, cuir crème et anses marron'),
          P(3,'Kit sac cabas coloris kaki : toutes les pièces du kit'),
          P(7,'Kit sac cabas coloris blanc : toutes les pièces du kit'),
          P(8,'Kit sac cabas coloris marron : toutes les pièces du kit'),
          P(9,'Kit sac cabas coloris noir : toutes les pièces du kit'),
          G(2,alt='Sac cabas terminé, porté à l’épaule')],
   order=[1,3,7,8,9,2], remove=[4,5,6]),
 'epaule': dict(
   items=[S(1,'ivoire',fill=0.6,vfill=0.68,alt='Sac porté épaule assemblé, coloris caramel'),
          P(3,'Kit sac porté épaule coloris marron : toutes les pièces'),
          P(7,'Kit sac porté épaule coloris vert : toutes les pièces'),
          P(8,'Kit sac porté épaule coloris noir : toutes les pièces'),
          P(9,'Kit sac porté épaule coloris blanc cassé : toutes les pièces'),
          P(10,'Kit sac porté épaule coloris kaki : toutes les pièces'),
          G(2,alt='Sac porté épaule terminé, porté sous le bras')],
   order=[1,3,7,8,9,10,2], remove=[4,5,6]),
 'portefeuille-long-clouté': dict(
   items=[F(1,'ivoire',fill=0.70,alt='Portefeuille long matelassé clouté noir avec sa dragonne'),
          F(7,'taupe',fill=0.70,alt='Portefeuille long matelassé clouté bleu'),
          F(8,'taupe',fill=0.70,alt='Portefeuille long matelassé clouté rose'),
          F(9,'taupe',fill=0.70,alt='Portefeuille long matelassé clouté jaune'),
          F(10,'ivoire',fill=0.70,alt='Portefeuille long matelassé clouté bordeaux'),
          F(4,'ivoire',fill=0.82,alt='Portefeuille long ouvert : poche téléphone, cartes et monnaie'),
          G(3,alt='Portefeuille long matelassé bleu, mise en scène lumière naturelle')],
   order=[1,7,8,9,10,4,3], remove=[2,5,6]),
 'petit-portefeuille': dict(
   items=[S(1,'ivoire',fill=0.64,alt='Petit portefeuille femme orange à fermoir doré'),
          S(2,'ivoire',fill=0.64,alt='Petit portefeuille femme gris éléphant à fermoir doré'),
          L(5,alt='Petit portefeuille femme noir, tenu en main'),
          L(6,alt='Petit portefeuille femme vert, tenu en main'),
          L(7,alt='Petit portefeuille femme blanc, tenu en main'),
          L(10,alt='Petit portefeuille femme, mise en scène sur table en bois'),
          D(9,9,cx=0.41,cy=0.43,cw=0.34,alt='Détail du fermoir tourniquet doré et du cuir grainé')],
   order=[1,2,5,6,7,10,9], remove=[3,4,8]),
 'portefeuille-enveloppe': dict(
   items=[L(6,alt='Portefeuille enveloppe bleu, tenu en main'),
          L(7,alt='Portefeuille enveloppe gris, tenu en main'),
          L(8,alt='Portefeuille enveloppe marron clair, tenu en main'),
          L(9,alt='Portefeuille enveloppe rose, tenu en main'),
          F(1,'ivoire',fill=0.72,alt='Portefeuille enveloppe à fermoir, vue de trois quarts'),
          D(2,2,cx=0.58,cy=0.47,cw=0.62,alt='Détail du rabat enveloppe bicolore')],
   order=[6,7,8,9,1,2], remove=[3,4,5]),
 'portefeuille-zippe': dict(
   items=[F(2,'ivoire',fill=0.66,alt='Portefeuille homme court zippé, coloris noir'),
          F(3,'ivoire',fill=0.66,alt='Portefeuille homme court zippé, coloris marron foncé'),
          F(4,'ivoire',fill=0.66,alt='Portefeuille homme court zippé, coloris marron clair'),
          F(5,'ivoire',fill=0.72,alt='Intérieur du portefeuille homme : billets et cartes'),
          S(1,'ivoire',fill=0.74,alt='Portefeuille homme court zippé, les trois coloris')],
   order=[2,3,4,5,1], remove=[6]),
 'porte-cartes-magnetique': dict(
   items=[S(1,'ivoire',fill=0.56,vfill=0.6,alt='Porte-cartes magnétique pour iPhone, coloris camel'),
          S(2,'ivoire',fill=0.56,vfill=0.6,alt='Porte-cartes magnétique pour iPhone, coloris noir'),
          S(8,'ivoire',fill=0.74,vfill=0.62,crop=[0,0.10,0,0],alt='Porte-cartes magnétique fixé au dos d’un iPhone, et vu seul')],
   order=[1,2,8], remove=[3,4,5,6,7]),
 'pochette-enveloppe': dict(
   items=[L(6,alt='Pochette enveloppe femme orange, portée sous le bras'),
          L(7,alt='Pochette enveloppe femme dorée, portée sous le bras'),
          L(8,alt='Pochette enveloppe femme rose, portée sous le bras'),
          L(9,alt='Pochette enveloppe femme argentée, tenue à deux mains'),
          G(2,alt='Pochette enveloppe argentée, vue d’ensemble'),
          D(1,1,cx=0.40,cy=0.36,cw=0.62,alt='Détail du cuir métallisé froissé et du rabat triangulaire')],
   order=[6,7,8,9,2,1], remove=[3,4,5]),
}
# phone wallet case: 47 per-model variant photos kept (graded), plus group + open view
VAR = set('64939352 63726936 62645592 59041112 58320216 68183384 67593560 66774360 65463640 65234264 70313304 69690712 69395800 68609368 68379992 71886168 71558488 71099736 70837592 70542680 73393496 73164120 72869208 72607064 72213848 76473688 76211544 74245464 78865752 78636376 77915480 77161816 76801368 80667992 80471384 80274776 79619416 79324504 82208088 82011480 81552728 84043096 83649880 83256664 86369624 85550424 84763992'.split())
items = [S(1,'taupe',mode='flat',fill=0.80,ycenter=0.5,alt='Coque téléphone portefeuille effet croco, les cinq coloris'),
         F(3,'taupe',fill=0.80,alt='Coque portefeuille ouverte : compartiments cartes et billets')]
order = [1]; remove = []
for f in sorted(glob.glob('orig/coque-portefeuille/*')):
    i, mid = os.path.basename(f).split('_')[:2]; i = int(i)
    if i in (1, 3): continue
    if mid[-8:] in VAR:
        items.append(L(i, alt='Coque téléphone portefeuille à bandoulière, effet croco')); order.append(i)
    else:
        remove.append(i)
order.append(3)
plan['coque-portefeuille'] = dict(items=items, order=order, remove=remove)
json.dump(plan, open('plan2.json', 'w'), indent=1, ensure_ascii=False)
for k, v in plan.items(): print(k, len(v['items']), 'remove', v['remove'] if k != 'coque-portefeuille' else len(v['remove']))
