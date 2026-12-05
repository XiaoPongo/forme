#!/usr/bin/env python3
"""Generate FORME app icons (PNG) + favicon SVG.

Brand: editorial + athletic — charcoal tile, warm-white geometric "F" mark,
restrained lime accent bar. The F is drawn from rectangles (no font rendering
dependency), identical geometry in the SVG favicon and the PNG tiles.

Outputs (public/):
  icons/icon-192.png, icons/icon-512.png       (rounded tile, "any" purpose)
  icons/maskable-192.png, maskable-512.png     (full-bleed tile, safe zone)
  apple-touch-icon.png                         (180px, iOS home screen)
  icon.svg                                     (favicon, hand-written)
"""
from PIL import Image, ImageDraw
import pathlib

OUT = pathlib.Path("/home/z/my-project/public")
ICONS = OUT / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

# Palette (matches src/app/globals.css)
CHARCOAL = (33, 32, 27, 255)      # #21201B — light-mode primary / dark tile
WARM_WHITE = (244, 242, 235, 255) # #F4F2EB
LIME = (184, 200, 90, 255)        # #B8C85A — restrained lime (dark-mode accent)

MASTER = 1024


def draw_mark(draw: ImageDraw.ImageDraw, ox: int, oy: int, scale: float) -> None:
    """Geometric F + accent bar, coordinates authored on a 1024 grid."""
    def r(x, y, w, h):
        draw.rectangle([ox + x * scale, oy + y * scale, ox + (x + w) * scale, oy + (y + h) * scale], fill=WARM_WHITE)

    # F glyph: vertical stem, top arm, mid arm
    r(392, 268, 84, 488)          # stem
    r(392, 268, 300, 84)          # top arm
    r(392, 408, 232, 72)          # mid arm

    # lime accent bar under the glyph
    draw.rectangle(
        [ox + 392 * scale, oy + 800 * scale, ox + 680 * scale, oy + 844 * scale],
        fill=LIME,
    )


def make_icon(size: int, rounded: bool) -> Image.Image:
    img = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    if rounded:
        draw.rounded_rectangle([0, 0, MASTER, MASTER], radius=224, fill=CHARCOAL)
        # content area inside the rounded tile
        draw_mark(draw, 0, 0, 1.0)
    else:
        # maskable: full-bleed background, content inside the 80% safe zone
        draw.rectangle([0, 0, MASTER, MASTER], fill=CHARCOAL)
        pad = MASTER * 0.10
        scale = 0.80
        draw_mark(draw, pad, pad, scale)
    return img.resize((size, size), Image.LANCZOS)


make_icon(512, rounded=True).save(ICONS / "icon-512.png")
make_icon(192, rounded=True).save(ICONS / "icon-192.png")
make_icon(512, rounded=False).save(ICONS / "maskable-512.png")
make_icon(192, rounded=False).save(ICONS / "maskable-192.png")
make_icon(180, rounded=True).save(OUT / "apple-touch-icon.png")

# Favicon SVG — same geometry, currentColor-safe.
svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" rx="224" fill="#21201B"/>
  <rect x="392" y="268" width="84" height="488" fill="#F4F2EB"/>
  <rect x="392" y="268" width="300" height="84" fill="#F4F2EB"/>
  <rect x="392" y="408" width="232" height="72" fill="#F4F2EB"/>
  <rect x="392" y="800" width="288" height="44" fill="#B8C85A"/>
</svg>
"""
(OUT / "icon.svg").write_text(svg, encoding="utf-8")

print("icons written to", ICONS)
