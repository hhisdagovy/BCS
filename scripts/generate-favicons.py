#!/usr/bin/env python3
"""Generate crisp, transparent favicons from crest-logo.webp."""

from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "images" / "crest-logo.webp"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"

# Icon occupies this fraction of the canvas (padding keeps tabs from feeling cramped).
FILL = 0.82
# Upscale before downscale for cleaner small sizes.
MASTER = 256


def load_crest() -> Image.Image:
    img = Image.open(SRC).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    return img


def render_icon(crest: Image.Image, size: int, *, fill: float = FILL, boost: float = 1.0) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    target = max(1, int(size * fill))
    ratio = min(target / crest.width, target / crest.height)
    w = max(1, int(crest.width * ratio))
    h = max(1, int(crest.height * ratio))

    work = crest.resize((w, h), Image.Resampling.LANCZOS)
    if boost != 1.0:
        work = ImageEnhance.Contrast(work).enhance(boost)

    x = (size - w) // 2
    y = (size - h) // 2
    canvas.alpha_composite(work, (x, y))
    return canvas


def master_render(crest: Image.Image, size: int) -> Image.Image:
    big = render_icon(crest, MASTER, fill=FILL, boost=1.08)
    # Extra contrast on the smallest tab size.
    boost = 1.18 if size <= 16 else 1.0
    out = big.resize((size, size), Image.Resampling.LANCZOS)
    if boost != 1.0:
        out = ImageEnhance.Contrast(out).enhance(boost)
    return out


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

    ico_path = OUT / "favicon.ico"
    ico_img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    ico_layers = []
    for px in (16, 32, 48):
        layer = icons.get(px) or master_render(crest, px)
        ico_layers.append(layer.convert("RGBA"))
    ico_layers[0].save(
        ico_path,
        format="ICO",
        sizes=[(s.width, s.height) for s in ico_layers],
        append_images=ico_layers[1:],
    )
    print(f"wrote {ico_path}")

    # Browsers often request /favicon.ico at site root.
    ico_layers[1].save(ROOT_ICO, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[ico_layers[0], ico_layers[2]])
    print(f"wrote {ROOT_ICO}")


if __name__ == "__main__":
    main()