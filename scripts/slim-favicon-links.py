#!/usr/bin/env python3
"""Collapse favicon link stacks to favicon.ico + apple-touch-icon only."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOCK = re.compile(
    r'(?P<ind>[ \t]*)<link rel="icon" href="([^"]+favicon\.ico)" sizes="any">\s*'
    r'<link rel="icon" type="image/png" href="[^"]+favicon-16x16\.png" sizes="16x16">\s*'
    r'<link rel="icon" type="image/png" href="[^"]+favicon-32x32\.png" sizes="32x32">\s*'
    r'<link rel="apple-touch-icon" href="([^"]+apple-touch-icon\.png)">',
    re.MULTILINE,
)
SKIP = {".deepsec", "node_modules", "dist", ".git"}


def patch_file(path: Path) -> bool:
    text = path.read_text(encoding="utf-8")
    if "favicon-16x16.png" not in text:
        return False

    def repl(m: re.Match) -> str:
        ind = m.group("ind")
        return (
            f'{ind}<link rel="icon" href="{m.group(2)}" sizes="any">\n'
            f'{ind}<link rel="apple-touch-icon" href="{m.group(3)}">'
        )

    new, n = BLOCK.subn(repl, text)
    if n:
        path.write_text(new, encoding="utf-8")
        print(f"updated {path} ({n})")
        return True
    return False


def main() -> None:
    count = 0
    for path in ROOT.rglob("*.html"):
        if SKIP.intersection(path.parts):
            continue
        if patch_file(path):
            count += 1
    print(f"done: {count} files")


if __name__ == "__main__":
    main()