#!/usr/bin/env python3
"""Replace single favicon link with full favicon stack in HTML files."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

OLD = re.compile(
    r'<link\s+rel="icon"\s+type="image/png"\s+href="([^"]*assets/images/)favicon-32x32\.png"\s+sizes="32x32"\s*/?>',
    re.IGNORECASE,
)

SNIPPET = '''<link rel="icon" href="{p}favicon.ico" sizes="any">
    <link rel="icon" type="image/png" href="{p}favicon-16x16.png" sizes="16x16">
    <link rel="icon" type="image/png" href="{p}favicon-32x32.png" sizes="32x32">
    <link rel="apple-touch-icon" href="{p}apple-touch-icon.png">'''


def patch_file(path: Path) -> bool:
    text = path.read_text(encoding="utf-8")
    if "favicon-32x32.png" not in text and "favicon.ico" in text:
        return False

    def repl(m: re.Match) -> str:
        prefix = m.group(1)
        # Preserve leading whitespace from the matched line when possible.
        line_start = text.rfind("\n", 0, m.start()) + 1
        indent = re.match(r"[ \t]*", text[line_start:m.start()]).group(0)
        lines = SNIPPET.format(p=prefix).split("\n")
        return "\n".join(indent + line if i else line for i, line in enumerate(lines))

    new_text, n = OLD.subn(repl, text)
    if n:
        path.write_text(new_text, encoding="utf-8")
        print(f"updated {path} ({n})")
        return True
    return False


def main() -> None:
    count = 0
    skip = {".deepsec", "node_modules", "dist", ".git"}
    for path in ROOT.rglob("*.html"):
        if skip.intersection(path.parts):
            continue
        if patch_file(path):
            count += 1
    print(f"done: {count} files")


if __name__ == "__main__":
    main()