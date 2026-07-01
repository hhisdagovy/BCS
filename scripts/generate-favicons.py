#!/usr/bin/env python3
"""Generate BCS favicon.ico and apple-touch-icon from the vector shield.

Uses assets/images/favicon-shield.svg geometry (standalone heater shield).
Site nav/branding still uses crest-logo.webp and Crest logo.png unchanged.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SVG_SOURCE = ROOT / "assets" / "images" / "favicon-shield.svg"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

BADGE_RGB = (0, 0, 0)
MASTER = 256

# Normalized shield outline (matches favicon-shield.svg viewBox 0-1 x 0-1.2 y).
SHIELD_POLY = [
    (0.500, 0.020),
    (0.595, 0.028),
    (0.685, 0.055),
    (0.755, 0.095),
    (0.800, 0.150),
    (0.820, 0.220),
    (0.815, 0.320),
    (0.790, 0.430),
    (0.740, 0.540),
    (0.650, 0.650),
    (0.500, 0.980),
    (0.350, 0.650),
    (0.260, 0.540),
    (0.210, 0.430),
    (0.185, 0.320),
    (0.180, 0.220),
    (0.200, 0.150),
    (0.245, 0.095),
    (0.315, 0.055),
    (0.405, 0.028),
]


def render_shield(size: int, *, supersample: int = 12) -> Image.Image:
    """Rasterize the vector shield at high quality."""
    S = size * supersample
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad_x = S * 0.14
    pad_y = S * 0.06
    bw = S - pad_x * 2
    bh = int(S * 0.92) - pad_y

    pts = [(pad_x + x * bw, pad_y + y * bh) for x, y in SHIELD_POLY]
    draw.polygon(pts, fill=(255, 255, 255, 255))

    out = img.resize((size, size), Image.Resampling.LANCZOS)
    bbox = out.getbbox()
    return out.crop(bbox) if bbox else out


def circle_badge(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    inset = max(0, round(size * 0.03))
    draw.ellipse(
        (inset, inset, size - inset - 1, size - inset - 1),
        fill=(*BADGE_RGB, 255),
    )
    return canvas


def render_icon(size: int) -> Image.Image:
    canvas = circle_badge(size)
    fill = 0.9 if size <= 16 else 0.88 if size <= 32 else 0.86 if size <= 48 else 0.82
    shield = render_shield(size, supersample=14 if size <= 32 else 12)

    target = max(1, int(size * fill))
    ratio = min(target / shield.width, target / shield.height)
    w = max(1, int(shield.width * ratio))
    h = max(1, int(shield.height * ratio))
    work = shield.resize((w, h), Image.Resampling.LANCZOS)

    x = (size - w) // 2
    y = (size - h) // 2
    canvas.alpha_composite(work, (x, y))
    return canvas


def master_render(size: int) -> Image.Image:
    return render_icon(MASTER).resize((size, size), Image.Resampling.LANCZOS)


def write_ico(path: Path, layers: list[Image.Image]) -> None:
    layers[0].save(
        path,
        format="ICO",
        sizes=[(s.width, s.height) for s in layers],
        append_images=layers[1:],
    )


def main() -> None:
    if not SVG_SOURCE.exists():
        raise SystemExit(f"Missing shield source: {SVG_SOURCE}")

    tab_sizes = (16, 32, 48)
    tab_icons = [master_render(px) for px in tab_sizes]

    ico_path = OUT / "favicon.ico"
    write_ico(ico_path, tab_icons)
    print(f"wrote {ico_path}")

    write_ico(ROOT_ICO, tab_icons)
    print(f"wrote {ROOT_ICO}")

    touch = master_render(180)
    touch_path = OUT / "apple-touch-icon.png"
    touch.save(touch_path, format="PNG", optimize=True)
    print(f"wrote {touch_path}")


if __name__ == "__main__":
    main()