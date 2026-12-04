#!/usr/bin/env python3
"""Fabrique la section « odele-portant » (blocs « article ») à coller dans templates/index.json.

Entrée : un JSON, liste d'articles dans l'ordre du portant :
[
  {
    "handle": "handle-du-produit-chez-eprolo",   # secours si aucun produit n'est choisi
    "title": "La Lune", "price": "87,90 €", "hang": "anse" | "ruban",
    "chips": ["Une coque offerte avec ce sac", "Livraison express offerte"],
    "cols": [ {"name": "Rouge", "hex": "#8E1418", "file": "odele-portant-lune-rouge.webp", "match": "Red"}, ... ]
  }
]
- file : nom du fichier dans Contenu > Fichiers (photo détourée) ;
- match : valeur de l'option de couleur telle qu'elle arrive chez Shopify après l'import (« Wine red »…).
6 coloris au plus par article, 12 articles au plus.

Usage : python3 blocs-portant.py articles.json > section.json
"""
import json
import sys

if len(sys.argv) != 2:
    sys.exit(__doc__)
items = json.load(open(sys.argv[1], encoding='utf-8'))
blocks, order = {}, []
for n, it in enumerate(items[:12], 1):
    st = {'handle': it.get('handle', ''), 'title': it['title'], 'price': it.get('price', ''), 'hang': it.get('hang', 'anse')}
    for k, chip in enumerate(it.get('chips', [])[:2], 1):
        st[f'chip_{k}'] = chip
    for j, c in enumerate(it['cols'][:6], 1):
        st[f'colour_{j}_name'] = c['name']
        st[f'colour_{j}_hex'] = c['hex']
        if c.get('file'):
            st[f'colour_{j}_image'] = 'shopify://shop_images/' + c['file']
        if c.get('match'):
            st[f'colour_{j}_match'] = c['match']
    key = f'article-{n}'
    blocks[key] = {'type': 'article', 'settings': st}
    order.append(key)
json.dump({'type': 'odele-portant', 'blocks': blocks, 'block_order': order, 'settings': {}}, sys.stdout, ensure_ascii=False, indent=1)
print()
