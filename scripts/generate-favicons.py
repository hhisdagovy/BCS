#!/usr/bin/env python3
"""Generate BCS favicon.ico and apple-touch-icon from crest-logo.webp.

Tab icons use a bold white shield only (Grok-style clarity). Apple touch keeps
the full wreath for larger display.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "images" / "crest-logo.webp"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

TAB_BADGE_RGB = (0, 0, 0)
TOUCH_BADGE_RGB = (8, 11, 15)
MASTER = 256


def load_crest() -> Image.Image:
    img = Image.open(SRC).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    return img


def shield_only(crest: Image.Image) -> Image.Image:
    """Center crop: shield without wreath — reads at 16px."""
    w, h = crest.size
    cw = int(w * 0.46)
    ch = int(h * 0.9)
    left = (w - cw) // 2
    top = int(h * 0.05)
    return crest.crop((left, top, left + cw, top + ch))


def white_bold_mark(mark: Image.Image, *, size: int) -> Image.Image:
    _, _, _, alpha = mark.split()
    filt = 7 if size <= 16 else 5 if size <= 48 else 3
    alpha = alpha.filter(ImageFilter.MaxFilter(filt))
    alpha = alpha.point(lambda p: min(255, int(p * 1.12)))
    white = Image.new("RGB", mark.size, (255, 255, 255))
    return Image.merge("RGBA", (*white.split(), alpha))


def pick_mark(crest: Image.Image, size: int) -> Image.Image:
    source = shield_only(crest) if size <= 48 else crest
    return white_bold_mark(source, size=size)


def circle_badge(size: int, *, tab: bool) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    inset = max(0, round(size * (0.03 if tab else 0.06)))
    rgb = TAB_BADGE_RGB if tab else TOUCH_BADGE_RGB
    draw.ellipse(
        (inset, inset, size - inset - 1, size - inset - 1),
        fill=(*rgb, 255),
    )
    return canvas


def render_icon(crest: Image.Image, size: int, *, tab: bool) -> Image.Image:
    canvas = circle_badge(size, tab=tab)
    fill = 0.94 if size <= 16 else 0.9 if size <= 32 else 0.86 if size <= 48 else 0.78
    mark = pick_mark(crest, size)
    target = max(1, int(size * fill))
    ratio = min(target / mark.width, target / mark.height)
    w = max(1, int(mark.width * ratio))
    h = max(1, int(mark.height * ratio))

    work = mark.resize((w, h), Image.Resampling.LANCZOS)
    x = (size - w) // 2
    y = (size - h) // 2
    canvas.alpha_composite(work, (x, y))
    return canvas


def master_render(crest: Image.Image, size: int, *, tab: bool) -> Image.Image:
    return render_icon(crest, MASTER, tab=tab).resize((size, size), Image.Resampling.LANCZOS)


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
    tab_icons = [master_render(crest, px, tab=True) for px in tab_sizes]

    ico_path = OUT / "favicon.ico"
    write_ico(ico_path, tab_icons)
    print(f"wrote {ico_path}")

    write_ico(ROOT_ICO, tab_icons)
    print(f"wrote {ROOT_ICO}")

    touch = master_render(crest, 180, tab=False)
    touch_path = OUT / "apple-touch-icon.png"
    touch.save(touch_path, format="PNG", optimize=True)
    print(f"wrote {touch_path}")


if __name__ == "__main__":
    main()