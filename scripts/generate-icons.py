#!/usr/bin/env python3
"""
Renders every web and PWA app icon of Wandelgang from one master, packages/web/public/icon.svg (shared rule S49,
AMSY 1.4.1 components/App-Icon, docs/DESIGN_SYSTEM.md "App icons"). Run after changing the master; the generated files
are committed and builds do not invoke this script.

    python3 scripts/generate-icons.py [repo]

The master is a full-bleed 512 x 512 square in the app's green (id="tile", ADR 0002) carrying the campus portico glyph
(id="glyph"). Two versions come from it:

- the tile (seen whole on the web, in favicons, in manifest "any" icons, and on iOS as an opaque apple-touch-icon):
  the glyph's longer side is 65 to 85 % of the edge (target ~72 %), optically centered; files shown where no platform
  rounds them are clipped to a 25 % corner radius;
- the mask version (manifest "maskable" icons): the same glyph scaled about the center into the 80 % central safe
  circle on an opaque square tile so Android/Chrome launchers never crop it.

Every icon is rendered directly from SVG at its target size (never scaled from another PNG). Stops if the glyph is too
small, too large, off center, or extends beyond the maskable safe circle. Needs ImageMagick with librsvg (`magick`)
and Pillow.
"""

import copy
import math
import os
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

from PIL import Image

SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)


def qname(tag: str) -> str:
    return f"{{{SVG}}}{tag}"


# Corner rounding for web favicons and "any" icons: one quarter of the edge (AMSY components/App-Icon).
RADIUS = 0.25
# Tile glyph bounds (AMSY 1.4.1): longer side as a share of the edge, and optical center tolerance.
TILE_GLYPH = (0.65, 0.85)
OFF_CENTER = 0.01
# Maskable PWA safe zone: central circle of 80 % diameter (radius 0.40 of the edge), with margin for small renders.
MASKABLE_SAFE = 0.40
MARGIN = 0.985


def render_svg(svg_text: str, width: int, height: int | None = None) -> Image.Image:
    """Renders an SVG document at width x height px via ImageMagick librsvg."""
    target_h = width if height is None else height
    root = ET.fromstring(svg_text)
    root.set("width", str(width))
    root.set("height", str(target_h))
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "in.svg")
        out = os.path.join(tmp, "out.png")
        with open(src, "w", encoding="utf-8") as handle:
            handle.write(ET.tostring(root, encoding="unicode"))
        subprocess.run(["magick", "-background", "none", f"RSVG:{src}", f"PNG32:{out}"], check=True)
        img = Image.open(out)
        img.load()
    assert img.size == (width, target_h), (img.size, (width, target_h))
    return img.convert("RGBA")


class Master:
    def __init__(self, path: str) -> None:
        self.root = ET.parse(path).getroot()
        tile = self.root.find(f".//{qname('rect')}[@id='tile']")
        glyph = self.root.find(f".//{qname('g')}[@id='glyph']")
        assert tile is not None and glyph is not None, 'master needs <rect id="tile"> and <g id="glyph">'
        self.tile = tile
        self.glyph = glyph

        full_bleed = all(tile.get(a) in (None, "0") for a in ("x", "y", "rx", "ry", "stroke")) and all(
            tile.get(a) == "512" for a in ("width", "height")
        )
        assert full_bleed, "tile must fill the 512 x 512 square at 0,0 with no corner radius or stroke"

        color = tile.get("fill")
        assert color is not None and len(color) == 7 and color.startswith("#"), f"expected #rrggbb tile fill, got {color!r}"
        self.color = color
        self.rgb = (int(color[1:3], 16), int(color[3:5], 16), int(color[5:7], 16))

        reach = self.check_tile()
        self.maskable_scale = min(1.0, MASKABLE_SAFE * 512 * MARGIN / reach)
        self.check_mask(self.maskable(), MASKABLE_SAFE, "maskable")

    def visible_pixels(self, svg_text: str) -> list[tuple[int, int]]:
        """Pixels of a 512 px render composited on the tile color that visibly differ from the tile."""
        img = Image.new("RGBA", (512, 512), self.rgb + (255,))
        img.alpha_composite(render_svg(svg_text, 512))
        px = img.load()
        assert px is not None
        return [
            (x, y)
            for y in range(512)
            for x in range(512)
            if sum(abs(a - b) for a, b in zip(px[x, y][:3], self.rgb)) > 40
        ]

    def check_tile(self) -> float:
        """Verifies glyph size (65-85 %) and optical centering (<= 1 % off center); returns max reach from middle."""
        pts = self.visible_pixels(self.full())
        assert pts, "no visible glyph pixels found on tile"
        xs = [x for x, _ in pts]
        ys = [y for _, y in pts]
        side = max(max(xs) + 1 - min(xs), max(ys) + 1 - min(ys)) / 512
        assert TILE_GLYPH[0] <= side <= TILE_GLYPH[1], (
            f"glyph takes {side:.1%} of the edge; AMSY requires {TILE_GLYPH[0]:.0%} to {TILE_GLYPH[1]:.0%}"
        )
        box = ((min(xs) + max(xs) + 1) / 2, (min(ys) + max(ys) + 1) / 2)
        weight = (sum(xs) / len(xs) + 0.5, sum(ys) / len(ys) + 0.5)
        optical = ((box[0] + weight[0]) / 2, (box[1] + weight[1]) / 2)
        off = math.hypot(optical[0] - 256, optical[1] - 256) / 512
        assert off <= OFF_CENTER, f"glyph is {off:.2%} of the edge off center (optical center {optical})"
        reach = max(math.hypot(x + 0.5 - 256, y + 0.5 - 256) for x, y in pts)
        print(f"tile: glyph {side:.1%} of the edge, {off:.2%} off center, reaching {reach:.1f} px")
        return reach

    def check_mask(self, svg_text: str, safe: float, name: str) -> None:
        """Verifies every visible glyph pixel stays inside the safe circle (half-pixel tolerance for antialiasing)."""
        pts = self.visible_pixels(svg_text)
        reach = max(math.hypot(x + 0.5 - 256, y + 0.5 - 256) for x, y in pts)
        limit = safe * 512 + 0.5
        assert reach <= limit, f"{name}: glyph reaches {reach:.1f} px from middle; safe circle is {limit:.1f} px"
        print(f"{name}: within {reach:.1f} of {limit:.1f} px")

    def scaled_glyph(self, factor: float) -> ET.Element:
        group = ET.Element(qname("g"), {"transform": f"translate(256 256) scale({factor:.5f}) translate(-256 -256)"})
        group.append(copy.deepcopy(self.glyph))
        return group

    def compose_svg(self, children: list[ET.Element]) -> str:
        root = ET.Element(qname("svg"), {"viewBox": "0 0 512 512"})
        for child in children:
            root.append(copy.deepcopy(child))
        return ET.tostring(root, encoding="unicode")

    def full(self) -> str:
        return self.compose_svg([self.tile, self.glyph])

    def rounded(self) -> str:
        radius = str(512 * RADIUS)
        clip = ET.Element(qname("clipPath"), {"id": "shape"})
        clip.append(ET.Element(qname("rect"), {"width": "512", "height": "512", "rx": radius, "ry": radius}))
        group = ET.Element(qname("g"))
        defs = ET.SubElement(group, qname("defs"))
        defs.append(clip)
        inner = ET.SubElement(group, qname("g"), {"clip-path": "url(#shape)"})
        inner.append(copy.deepcopy(self.tile))
        inner.append(copy.deepcopy(self.glyph))
        return self.compose_svg([group])

    def og_card(self) -> str:
        """1200 x 630 Open Graph share card (S50): the icon, the name and one line on AMSY warm paper with the app's green."""
        font = "Adwaita Sans, Noto Sans, Liberation Sans, sans-serif"
        icon_group = ET.fromstring(self.rounded())
        icon_inner = "".join(ET.tostring(child, encoding="unicode") for child in icon_group)

        # The icon (168 px), the name and the line form one block, centred in the white panel (y 56 to 574)
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">'
            '<rect width="1200" height="630" fill="#faf9f7" />'
            f'<rect width="1200" height="12" fill="{self.color}" />'
            '<rect x="56" y="56" width="1088" height="518" rx="24" fill="#ffffff" stroke="#e3dfd8" stroke-width="2" />'
            f'<g transform="translate(516 162) scale({168 / 512:.6f})">{icon_inner}</g>'
            f'<text x="600" y="400" text-anchor="middle" font-family="{font}" font-size="68" font-weight="700" '
            'letter-spacing="-1.5" fill="#1a1815">Wandelgang</text>'
            f'<text x="600" y="460" text-anchor="middle" font-family="{font}" font-size="30" font-weight="500" '
            'fill="#57524a">Inoffiziell, für Studierende der LMU</text>'
            "</svg>"
        )

    def maskable(self) -> str:
        return self.compose_svg([self.tile, self.scaled_glyph(self.maskable_scale)])


def save_png(img: Image.Image, path: str, *, opaque: bool = False) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    (img.convert("RGB") if opaque else img).save(path, "PNG", optimize=True)
    print(f"  {path}")


def save_text(text: str, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)
    print(f"  {path}")


def save_ico(svg_text: str, sizes: list[int], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    images = [render_svg(svg_text, s) for s in sizes]
    images[-1].save(path, format="ICO", sizes=[(s, s) for s in sizes], append_images=images[:-1])
    print(f"  {path}")


def generate_web_icons(master: Master, repo: str) -> None:
    pub = os.path.join(repo, "packages/web/public")
    rounded = master.rounded()
    header = "<!-- Rendered from packages/web/public/icon.svg by scripts/generate-icons.py: the master rounded at 25 %. -->\n"
    save_text(header + rounded + "\n", os.path.join(pub, "favicon.svg"))
    save_ico(rounded, [16, 32, 48], os.path.join(pub, "favicon.ico"))
    save_png(render_svg(master.full(), 180), os.path.join(pub, "apple-touch-icon.png"), opaque=True)
    for size in (192, 512):
        save_png(render_svg(rounded, size), os.path.join(pub, f"icons/icon-{size}.png"))
        save_png(render_svg(master.maskable(), size), os.path.join(pub, f"icons/icon-maskable-{size}.png"), opaque=True)
    save_png(render_svg(master.og_card(), 1200, 630), os.path.join(pub, "og-card.png"), opaque=True)


def main(repo: str) -> None:
    master = Master(os.path.join(repo, "packages/web/public/icon.svg"))
    print(f"tile {master.color}, maskable x{master.maskable_scale:.3f}")
    generate_web_icons(master, repo)


if __name__ == "__main__":
    default_repo = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    main(os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else default_repo)
