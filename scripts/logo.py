"""Desenha a logo e grava os SVGs em marca/. Uso: python3 scripts/logo.py
O símbolo é a fachada de uma loja.
As letras viram contorno, então a logo não depende de fonte instalada."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

RAIZ = Path(__file__).resolve().parent.parent
FONTE = RAIZ / 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2'

def texto(t, x, base, corpo, peso, espaco=0):
    f = instantiateVariableFont(TTFont(FONTE), {'wght': peso})
    mapa, glifos, e = f.getBestCmap(), f.getGlyphSet(), corpo / f['head'].unitsPerEm
    d = []
    for c in t:
        g = mapa[ord(c)]
        p = SVGPathPen(glifos, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
        glifos[g].draw(TransformPen(p, (e, 0, 0, -e, x, base)))
        d.append(p.getCommands())
        x += f['hmtx'][g][0] * e + espaco
    return ''.join(d), x - espaco

def simbolo(cor, listra):
    gomos = 'a8.5 8.5 0 0 1-17 0' * 5
    return (f'<path fill="{cor}" d="M10.5 12h79a3 3 0 0 1 3 3v22{gomos}V15a3 3 0 0 1 3-3z"/>'
            + ''.join(f'<path fill="{listra}" d="M{x} 12h17v25a8.5 8.5 0 0 1-17 0z"/>' for x in (24.5, 58.5))
            # fachada: parede com porta e vitrine recortadas
            + f'<path fill="{cor}" fill-rule="evenodd" d="M15 52h70v40a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3zM23 60v27h17V60zM49 60v17h28V60z"/>')

def svg(l, a, corpo):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {l:g} {a:g}">{corpo}</svg>\n'

def horizontal(cor, listra, letras, sub):
    nome, fim = texto('Mercadinho', 112, 60, 50, 800, -1.4)
    # a linha de baixo ocupa a mesma largura do nome
    _, w = texto('LOJA DE EXEMPLO', 0, 0, 14.5, 640)
    baixo, _ = texto('LOJA DE EXEMPLO', 114, 86, 14.5, 640, (fim - 115 - w) / 14)
    return svg(round(fim) + 4, 104, simbolo(cor, listra) + f'<path fill="{letras}" d="{nome}"/><path fill="{sub}" d="{baixo}"/>')

def icone(escala):
    # o símbolo mede 85 x 83 e tem centro em (50, 53.5)
    x, y = 256 - 50 * escala, 256 - 53.5 * escala
    return svg(512, 512, f'<path fill="#64100f" d="M0 0h512v512H0z"/><g transform="translate({x:g} {y:g}) scale({escala})">' + simbolo('#ffffff', '#e39a95') + '</g>')

d = RAIZ / 'marca'
d.mkdir(exist_ok=True)
(d / 'logo.svg').write_text(horizontal('#9c1c22', '#f0c9c4', '#171b1f', '#545d66'))
(d / 'logo-clara.svg').write_text(horizontal('#ffffff', '#e39a95', '#ffffff', '#f2d5d3'))
(d / 'simbolo.svg').write_text(svg(100, 104, simbolo('#9c1c22', '#f0c9c4')))
(d / 'icone.svg').write_text(icone(3.9))
(d / 'icone-android.svg').write_text(icone(3.1))  # cabe no círculo que o Android recorta
