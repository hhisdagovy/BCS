#!/usr/bin/env python3
"""Generate BCS favicon.ico and apple-touch-icon from the official shield PNG.

Source: assets/images/BCS Favicon Sheild .png (user-provided artwork).
Site nav/branding still uses crest-logo.webp and Crest logo.png unchanged.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHIELD_SRC = ROOT / "assets" / "images" / "BCS Favicon Sheild .png"
OUT = ROOT / "assets" / "images"
ROOT_ICO = ROOT / "favicon.ico"


def load_shield() -> Image.Image:
    if not SHIELD_SRC.exists():
        raise SystemExit(f"Missing favicon shield source: {SHIELD_SRC}")
    return Image.open(SHIELD_SRC).convert("RGBA")


def render_icon(shield: Image.Image, size: int) -> Image.Image:
    return shield.resize((size, size), Image.Resampling.LANCZOS)


def write_ico(path: Path, layers: list[Image.Image]) -> None:
    layers[0].save(
        path,
        format="ICO",
        sizes=[(s.width, s.height) for s in layers],
        append_images=layers[1:],
    )


def main() -> None:
    shield = load_shield()
    tab_sizes = (16, 32, 48)
    tab_icons = [render_icon(shield, px) for px in tab_sizes]

    ico_path = OUT / "favicon.ico"
    write_ico(ico_path, tab_icons)
    print(f"wrote {ico_path}")

    write_ico(ROOT_ICO, tab_icons)
    print(f"wrote {ROOT_ICO}")

    touch = render_icon(shield, 180)
    touch_path = OUT / "apple-touch-icon.png"
    touch.save(touch_path, format="PNG", optimize=True)
    print(f"wrote {touch_path}")


if __name__ == "__main__":
    main()