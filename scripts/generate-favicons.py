#!/usr/bin/env python3
"""Generate BCS favicon.ico and apple-touch-icon from crest-logo.webp."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "images" / "crest-logo.webp"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

BADGE_RGB = (8, 11, 15)
MASTER = 256


def load_crest() -> Image.Image:
    img = Image.open(SRC).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    return img


def brighten_crest(crest: Image.Image, *, size: int) -> Image.Image:
    factor = 1.45 if size <= 16 else 1.28 if size <= 32 else 1.12
    out = ImageEnhance.Brightness(crest).enhance(factor)
    out = ImageEnhance.Contrast(out).enhance(1.22)
    out = ImageEnhance.Color(out).enhance(1.08)
    return out


def circle_badge(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    inset = max(0, round(size * 0.06))
    draw.ellipse(
        (inset, inset, size - inset - 1, size - inset - 1),
        fill=(*BADGE_RGB, 255),
    )
    return canvas


def render_icon(crest: Image.Image, size: int) -> Image.Image:
    canvas = circle_badge(size)
    fill = 0.9 if size <= 16 else 0.84 if size <= 32 else 0.78
    target = max(1, int(size * fill))
    ratio = min(target / crest.width, target / crest.height)
    w = max(1, int(crest.width * ratio))
    h = max(1, int(crest.height * ratio))

    work = brighten_crest(crest, size=size).resize((w, h), Image.Resampling.LANCZOS)
    x = (size - w) // 2
    y = (size - h) // 2
    canvas.alpha_composite(work, (x, y))
    return canvas


def master_render(crest: Image.Image, size: int) -> Image.Image:
    return render_icon(crest, MASTER).resize((size, size), Image.Resampling.LANCZOS)


def write_ico(path: Path, layers: list[Image.Image]) -> None:
    layers[0].save(
        path,
        format="ICO",
        sizes=[(s.width, s.height) for s in layers],
        append_images=layers[1:],
    )


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Missing source: {SRC}")

    crest = load_crest()
    tab_sizes = (16, 32, 48)
    tab_icons = [master_render(crest, px) for px in tab_sizes]

    ico_path = OUT / "favicon.ico"
    write_ico(ico_path, tab_icons)
    print(f"wrote {ico_path}")

    write_ico(ROOT_ICO, tab_icons)
    print(f"wrote {ROOT_ICO}")

    touch = master_render(crest, 180)
    touch_path = OUT / "apple-touch-icon.png"
    touch.save(touch_path, format="PNG", optimize=True)
    print(f"wrote {touch_path}")


if __name__ == "__main__":
    main()