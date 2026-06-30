#!/usr/bin/env python3
"""Generate high-contrast BCS favicons for browser tabs.

Light gold crest on transparent backgrounds vanishes on light tab chrome.
These render a dark circular badge (brand #080B0F) with a brightened crest
centered inside — visible like Grok/Z.ai, without the harsh black square.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "images" / "crest-logo.webp"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

# BCS dark surface — matches site chrome.
BADGE_RGB = (8, 11, 15)
MASTER = 256


def load_crest() -> Image.Image:
    img = Image.open(SRC).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    return img


def brighten_crest(crest: Image.Image, *, size: int) -> Image.Image:
    """Lift gold crest so it reads on the dark badge at tiny sizes."""
    factor = 1.45 if size <= 16 else 1.28 if size <= 32 else 1.12
    out = ImageEnhance.Brightness(crest).enhance(factor)
    out = ImageEnhance.Contrast(out).enhance(1.22)
    out = ImageEnhance.Color(out).enhance(1.08)
    return out


def circle_badge(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    # Slight inset = soft round icon on tab bar (not a full square tile).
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
    big = render_icon(crest, MASTER)
    return big.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Missing source: {SRC}")

    crest = load_crest()
    sizes = {
        "favicon-16x16.png": 16,
        "favicon-32x32.png": 32,
        "apple-touch-icon.png": 180,
        "android-chrome-192x192.png": 192,
        "android-chrome-512x512.png": 512,
    }

    icons = {}
    for name, px in sizes.items():
        icon = master_render(crest, px)
        path = OUT / name
        icon.save(path, format="PNG", optimize=True)
        icons[px] = icon
        print(f"wrote {path} ({px}x{px})")

    ico_layers = [icons[px] for px in (16, 32, 48) if px in icons]
    if 48 not in icons:
        ico_layers.append(master_render(crest, 48))

    ico_path = OUT / "favicon.ico"
    ico_layers[0].save(
        ico_path,
        format="ICO",
        sizes=[(s.width, s.height) for s in ico_layers],
        append_images=ico_layers[1:],
    )
    print(f"wrote {ico_path}")

    ico_layers[1].save(
        ROOT_ICO,
        format="ICO",
        sizes=[(s.width, s.height) for s in ico_layers],
        append_images=[ico_layers[0], ico_layers[2]],
    )
    print(f"wrote {ROOT_ICO}")


if __name__ == "__main__":
    main()