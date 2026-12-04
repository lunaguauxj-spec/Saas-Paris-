#!/usr/bin/env python3
"""Teinte de page pour un coloris (DA portant / couleurs).

Même calcul que la section Shopify « odele-portant » (fonction tint en JS) :
- coloris neutre (saturation < 0,10 ou clarté > 0,90) : palette neutre claire ou foncée ;
- sinon fond = même teinte, clarté 0,90, saturation plafonnée à 0,55 ;
- encre = même teinte, saturation plafonnée à 0,65, clarté qui descend depuis 0,40
  jusqu'à un contraste d'au moins 7:1 avec le fond.

Usage : python3 teinte.py "#8E1418" "#D4AF37" ...
"""
import colorsys
import sys


def _rgb(hexa):
    h = hexa.strip().lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def _hex(rgb):
    return '#' + ''.join(f'{round(max(0, min(255, v))):02X}' for v in rgb)


def _lum(rgb):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (f(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(a, b):
    la, lb = _lum(a), _lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def teinte(hexa):
    r, g, b = (v / 255 for v in _rgb(hexa))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if s < 0.1 or l > 0.9:
        return ('#E8E5E0', '#141210') if l < 0.3 else ('#F1ECE4', '#3B2F25')
    bg = [v * 255 for v in colorsys.hls_to_rgb(h, 0.9, min(s, 0.55))]
    L = 0.4
    ink = [v * 255 for v in colorsys.hls_to_rgb(h, L, min(s, 0.65))]
    while contraste(ink, bg) < 7 and L > 0.05:
        L -= 0.01
        ink = [v * 255 for v in colorsys.hls_to_rgb(h, L, min(s, 0.65))]
    return _hex(bg), _hex(ink)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for c in sys.argv[1:]:
        bg, ink = teinte(c)
        print(f'{c}  fond {bg}  encre {ink}  contraste {contraste(_rgb(bg), _rgb(ink)):.1f}:1')
