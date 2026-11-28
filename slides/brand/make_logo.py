"""Draw the Compass logo as SVG.

The logo comes from the end card of video/compass_film.mp4 (about 1:27): a white ring with a
white centre dot and a blue sensing wedge pointing up, plus the "Compass" wordmark in Inter
SemiBold. There was no logo file in the repo, so this redraws it from that frame. The wordmark
is converted to outlines, so it looks right without Inter installed.

    python make_logo.py path/to/Inter[opsz,wght].ttf

Writes compass-mark.svg (the mark alone) and compass-logo.svg (mark + wordmark) next to this file.
Get Inter from https://fonts.google.com/specimen/Inter.
"""
import math
import pathlib
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WALL_BLUE_57 = "#33548F"  # wall blue #5A96FF at about 57%, as measured in the film


def mark(cx, cy, s=1.0, ring="#FFFFFF", wedge=WALL_BLUE_57):
    # Measured on the 1920x1080 end card: ring radius ~60 with a ~4.5 stroke,
    # dot radius ~9, wedge radius ~51 spanning about 33 degrees either side of straight up.
    r, sw, wr, dr, a = 60 * s, 4.5 * s, 51 * s, 9 * s, math.radians(33)
    x1, y1 = cx - wr * math.sin(a), cy - wr * math.cos(a)
    x2, y2 = cx + wr * math.sin(a), cy - wr * math.cos(a)
    return (
        f'<path d="M{cx:.2f},{cy:.2f} L{x1:.2f},{y1:.2f} A{wr:.2f},{wr:.2f} 0 0 1 {x2:.2f},{y2:.2f} Z" fill="{wedge}"/>'
        f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="none" stroke="{ring}" stroke-width="{sw:.2f}"/>'
        f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{dr:.2f}" fill="{ring}"/>'
    )


def main(font_path):
    out = pathlib.Path(__file__).parent
    f = TTFont(font_path)
    axes = {a.axisTag: a.defaultValue for a in f["fvar"].axes}
    axes["wght"] = 600
    if "opsz" in axes:
        axes["opsz"] = 32
    f = instantiateVariableFont(f, axes)
    glyphs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm

    size, gap = 109, 41
    pen, x, sc = SVGPathPen(glyphs), 0, size / upm
    x0, baseline = 130 - 2.5 + gap, 65 + 39
    for ch in "Compass":
        g = cmap[ord(ch)]
        glyphs[g].draw(TransformPen(pen, (sc, 0, 0, -sc, x0 + x * sc, baseline)))
        x += glyphs[g].width
    width = x0 + x * sc + 4

    (out / "compass-mark.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 130" width="130" height="130">{mark(65, 65)}</svg>\n'
    )
    (out / "compass-logo.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.0f} 130" width="{width:.0f}" height="130">'
        f'{mark(65, 65)}<path d="{pen.getCommands()}" fill="#FFFFFF"/></svg>\n'
    )
    print(f"compass-logo.svg: {width:.0f} x 130")


if __name__ == "__main__":
    main(sys.argv[1])
