#!/usr/bin/env python3
"""Generate BCS favicon.ico and apple-touch-icon from the official shield PNG.

Crops tight to the shield, scales to fill the canvas, and boldens the outline
at tab sizes so it reads like Grok (big + high contrast at 16px).
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SHIELD_SRC = ROOT / "assets" / "images" / "BCS Favicon Sheild .png"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

BADGE_RGB = (0, 0, 0)


def load_shield() -> Image.Image:
    if not SHIELD_SRC.exists():
        raise SystemExit(f"Missing favicon shield source: {SHIELD_SRC}")
    return Image.open(SHIELD_SRC).convert("RGBA")


def crop_to_shield(img: Image.Image, *, pad_ratio: float = 0.02) -> Image.Image:
    """Tight crop — source PNG only uses ~36% of width for the shield art."""
    px = img.load()
    w, h = img.size
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 8 and (r > 160 or g > 160 or b > 160):
                min_x = min(min_x, x)
                min_y = min(min_y, y)
                max_x = max(max_x, x)
                max_y = max(max_y, y)
    if max_x <= min_x:
        return img
    pad_x = int((max_x - min_x) * pad_ratio)
    pad_y = int((max_y - min_y) * pad_ratio)
    return img.crop((
        max(0, min_x - pad_x),
        max(0, min_y - pad_y),
        min(w, max_x + pad_x),
        min(h, max_y + pad_y),
    ))


def bolden_outline(img: Image.Image, *, size: int) -> Image.Image:
    """Tab sizes: thicken until solid white shield. Large: keep outline."""
    mask = img.split()[3].point(lambda p: 255 if p > 24 else 0)
    if size <= 16:
        filt = 17
    elif size <= 32:
        filt = 15
    elif size <= 48:
        filt = 11
    elif size <= 180:
        filt = 9
    else:
        filt = 7
    mask = mask.filter(ImageFilter.MaxFilter(filt))
    if size <= 32:
        mask = mask.filter(ImageFilter.MaxFilter(5))
    white = Image.new("RGB", img.size, (255, 255, 255))
    return Image.merge("RGBA", (*white.split(), mask))


def circle_badge(edge: int) -> Image.Image:
    canvas = Image.new("RGBA", (edge, edge), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.ellipse((0, 0, edge - 1, edge - 1), fill=(*BADGE_RGB, 255))
    return canvas


def render_icon(cropped: Image.Image, size: int) -> Image.Image:
    fill = 0.98 if size <= 16 else 0.96 if size <= 32 else 0.94 if size <= 48 else 0.90
    ss = 24 if size <= 16 else 20 if size <= 32 else 12
    work = bolden_outline(cropped, size=size)

    S = size * ss
    target = max(1, int(S * fill))
    ratio = min(target / work.width, target / work.height)
    nw = max(1, int(work.width * ratio))
    nh = max(1, int(work.height * ratio))
    scaled = work.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = circle_badge(S)
    x = (S - nw) // 2
    y = (S - nh) // 2
    canvas.alpha_composite(scaled, (x, y))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def write_ico(path: Path, layers: list[Image.Image]) -> None:
    """Pillow only embeds sizes <= the primary image — pass largest first."""
    ordered = sorted(layers, key=lambda im: im.width, reverse=True)
    sizes = [(im.width, im.height) for im in layers]
    ordered[0].save(
        path,
        format="ICO",
        sizes=sizes,
        append_images=ordered[1:],
    )


def main() -> None:
    cropped = crop_to_shield(load_shield())
    tab_sizes = (16, 32, 48)
    tab_icons = [render_icon(cropped, px) for px in tab_sizes]

    ico_path = OUT / "favicon.ico"
    write_ico(ico_path, tab_icons)
    print(f"wrote {ico_path}")

    write_ico(ROOT_ICO, tab_icons)
    print(f"wrote {ROOT_ICO}")

    touch = render_icon(cropped, 180)
    touch_path = OUT / "apple-touch-icon.png"
    touch.save(touch_path, format="PNG", optimize=True)
    print(f"wrote {touch_path}")


if __name__ == "__main__":
    main()