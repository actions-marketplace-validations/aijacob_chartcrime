"""Draws the logo as plain SVG shapes, so it needs no font. Needs: pip install fonttools brotli"""
import os
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BOARD, PAPER, ORANGE, LINE = '#1c2b27', '#ffffff', '#ff7a2e', '#4d635c'
font = instantiateVariableFont(TTFont(f'{ROOT}/web/fonts/overpass.woff2'), {'wght': 900})
glyphs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm

def suspect(x, top, floor, w, fill):
    """A bar with a head: half chart, half somebody in a line-up."""
    r = w * .62
    return f'<circle cx="{x + w / 2:.1f}" cy="{top - r - w * .22:.1f}" r="{r:.1f}" fill="{fill}"/><path fill="{fill}" d="M{x:.1f} {top:.1f}h{w:.1f}V{floor:.1f}h-{w:.1f}z"/>'

def word(text, x, y, size, track=-.02):
    s, out, who = size / upm, [], ''
    for i, c in enumerate(text):
        g = glyphs[cmap[ord(c)]]
        if c == 'i': who = suspect(x + 5, y - size * .5, y, size * .15, ORANGE); x += size * .15 + 10 + track * size; continue
        pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
        g.draw(TransformPen(pen, (s, 0, 0, -s, x, y))); out.append(pen.getCommands()); x += g.width * s + track * size
    return ''.join(out), who, x

def logo():
    letters, who, end = word('chartcrime', 26, 86, 92)
    w, h = round(end + 26), 118
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="chartcrime"><rect width="{w}" height="{h}" rx="8" fill="{BOARD}"/><path fill="{PAPER}" d="{letters}"/>{who}</svg>\n'

def mark():
    lines = ''.join(f'<path stroke="{LINE}" stroke-width="1.5" d="M0 {y}H64"/>' for y in (14, 26, 38, 50))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="chartcrime"><rect width="64" height="64" rx="8" fill="{BOARD}"/>{lines}{suspect(10, 37, 64, 10, PAPER)}{suspect(27, 23, 64, 10, ORANGE)}{suspect(44, 34, 64, 10, PAPER)}</svg>\n'

os.makedirs(f'{ROOT}/assets', exist_ok=True)
for name, svg in {'logo': logo(), 'mark': mark()}.items():
    with open(f'{ROOT}/assets/{name}.svg', 'w', newline='\n') as f: f.write(svg)
