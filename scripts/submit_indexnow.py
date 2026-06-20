#!/usr/bin/env python3
"""Submit the public sitemap URL set to IndexNow."""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlparse


INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow"


def sitemap_urls(path: Path) -> list[str]:
    root = ET.parse(path).getroot()
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    return [
        node.text.strip()
        for node in root.findall("sm:url/sm:loc", namespace)
        if node.text and node.text.strip()
    ]


def build_payload(sitemap: Path, key_file: Path) -> dict[str, object]:
    urls = sitemap_urls(sitemap)
    if not urls:
        raise ValueError("Sitemap contains no URLs")

    hosts = {urlparse(url).netloc for url in urls}
    if len(hosts) != 1:
        raise ValueError(f"Sitemap URLs span multiple hosts: {sorted(hosts)}")

    key = key_file.read_text(encoding="utf-8").strip()
    if not 8 <= len(key) <= 128 or not key.replace("-", "").isalnum():
        raise ValueError("IndexNow key has an invalid format")

    host = hosts.pop()
    return {
        "host": host,
        "key": key,
        "keyLocation": f"https://{host}/{key_file.name}",
        "urlList": urls,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sitemap", type=Path, default=Path("sitemap.xml"))
    parser.add_argument("--key-file", type=Path, required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    try:
        payload = build_payload(args.sitemap, args.key_file)
    except (OSError, ET.ParseError, ValueError) as error:
        print(f"IndexNow payload error: {error}", file=sys.stderr)
        return 1

    if args.dry_run:
        print(json.dumps(payload, indent=2))
        return 0

    request = urllib.request.Request(
        INDEXNOW_ENDPOINT,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status = response.status
    except urllib.error.HTTPError as error:
        print(f"IndexNow rejected submission: HTTP {error.code}", file=sys.stderr)
        return 1
    except urllib.error.URLError as error:
        print(f"IndexNow request failed: {error.reason}", file=sys.stderr)
        return 1

    if status not in {200, 202}:
        print(f"Unexpected IndexNow response: HTTP {status}", file=sys.stderr)
        return 1

    print(f"IndexNow accepted {len(payload['urlList'])} URLs: HTTP {status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
