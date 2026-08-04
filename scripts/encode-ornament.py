#!/usr/bin/env python3
"""Re-encode an ornament WebP from its PNG master.

The botanical ornaments in assets/images/ornaments/ are fine engraved line art.
Almost all of their weight is the alpha channel, which carries the engraving
detail. Encoding alpha losslessly (libwebp's default) is what made
wrapped-flower-2-h.webp 370KB on every public page.

Every ornament renders at opacity 0.21 (0.16 on phone footers), so error in the
encode is scaled down 5x before a viewer sees any of it. This script picks the
encode by measuring error *as rendered* rather than at full opacity.

Usage:
    python3 scripts/encode-ornament.py wrapped-flower-2-h --width 1200
    python3 scripts/encode-ornament.py wrapped-flower-2-h --check
"""

import argparse
import io
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install Pillow")

ORNAMENTS = Path(__file__).resolve().parent.parent / "assets" / "images" / "ornaments"

# Page background the ornaments sit on (--dark-bg).
BG = (8, 11, 15)
# CSS opacity the ornaments render at (global.css .ff-floral img / .bcs-top-floral img).
RENDER_OPACITY = 0.21


def composite(img, opacity=RENDER_OPACITY):
    """Flatten RGBA over the page background at its rendered opacity."""
    img = img.convert("RGBA")
    faded = img.copy()
    faded.putalpha(img.getchannel("A").point(lambda v: int(v * opacity)))
    return Image.alpha_composite(Image.new("RGBA", img.size, BG + (255,)), faded).convert("RGB")


def rendered_rms(master, candidate):
    """RMS error between master and candidate, as actually painted on the page.

    The candidate is scaled back to master size first, so a downscaled encode is
    charged for the upscaling blur the browser will apply to it.
    """
    cand = candidate.convert("RGBA").resize(master.size, Image.LANCZOS)
    a, b = composite(master), composite(cand)
    diff = [(x - y) ** 2 for pa, pb in zip(a.getdata(), b.getdata()) for x, y in zip(pa, pb)]
    return (sum(diff) / len(diff)) ** 0.5


def encode(master, width, quality, alpha_quality):
    height = round(width * master.height / master.width)
    small = master.resize((width, height), Image.LANCZOS) if width != master.width else master
    buf = io.BytesIO()
    small.save(buf, "WEBP", quality=quality, method=6, alpha_quality=alpha_quality)
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", help="ornament basename, e.g. wrapped-flower-2-h")
    ap.add_argument("--width", type=int, default=1200, help="output width in px (default 1200)")
    ap.add_argument("--quality", type=int, default=80, help="WebP colour quality (default 80)")
    ap.add_argument("--alpha-quality", type=int, default=70,
                    help="WebP alpha quality; <100 enables lossy alpha, the whole win (default 70)")
    ap.add_argument("--check", action="store_true",
                    help="report the shipped .webp against its master and exit without writing")
    args = ap.parse_args()

    png = ORNAMENTS / f"{args.name}.png"
    webp = ORNAMENTS / f"{args.name}.webp"
    if not png.exists():
        sys.exit(f"no PNG master at {png}")

    master = Image.open(png).convert("RGBA")

    if args.check:
        current = Image.open(webp).convert("RGBA")
        print(f"{webp.name}: {webp.stat().st_size / 1024:.1f}KB  {current.size[0]}x{current.size[1]}  "
              f"rendered RMS {rendered_rms(master, current):.3f}")
        return

    before = webp.stat().st_size if webp.exists() else 0
    data = encode(master, args.width, args.quality, args.alpha_quality)
    rms = rendered_rms(master, Image.open(io.BytesIO(data)))

    webp.write_bytes(data)
    print(f"{webp.name}: {before / 1024:.1f}KB -> {len(data) / 1024:.1f}KB "
          f"({100 * (before - len(data)) / before:.0f}% smaller)" if before else
          f"{webp.name}: {len(data) / 1024:.1f}KB")
    print(f"  {master.width}x{master.height} -> {args.width}x{round(args.width * master.height / master.width)}, "
          f"q{args.quality} alpha q{args.alpha_quality}")
    print(f"  rendered RMS vs master at {RENDER_OPACITY} opacity: {rms:.3f} (of 255)")


if __name__ == "__main__":
    main()
