#!/usr/bin/env python3
"""Audit the public sitemap inventory for core SEO and GEO signals."""

from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlparse


ROOT = Path(__file__).resolve().parents[1]
SITE_ORIGIN = "https://bluechipsignals.online"
SITEMAP = ROOT / "sitemap.xml"
OUTPUT = ROOT / "docs" / "seo-geo-crawl.json"
PUBLIC_SOURCE_HOSTS = {
    "aboutamazon.com",
    "apple.com",
    "amazon.com",
    "bls.gov",
    "cboe.com",
    "census.gov",
    "ec.europa.eu",
    "federalreserve.gov",
    "ftc.gov",
    "investor.fb.com",
    "investor.atmeta.com",
    "investor.nvidia.com",
    "ir.aboutamazon.com",
    "ir.tesla.com",
    "nvidia.com",
    "sec.gov",
    "ssga.com",
}


def normalize_space(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title_parts: list[str] = []
        self.h1_parts: list[list[str]] = []
        self.body_parts: list[str] = []
        self.post_h1_paragraphs: list[list[str]] = []
        self.links: list[str] = []
        self.description = ""
        self.canonical = ""
        self.robots = ""
        self.schemas: list[object] = []
        self._in_title = False
        self._in_h1 = False
        self._h1_seen = False
        self._in_paragraph = False
        self._in_body = False
        self._in_script = False
        self._script_type = ""
        self._script_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = {key.lower(): (value or "") for key, value in attrs_list}
        tag = tag.lower()
        if tag == "title":
            self._in_title = True
        elif tag == "h1":
            self._in_h1 = True
            self.h1_parts.append([])
        elif tag == "p" and self._h1_seen:
            self._in_paragraph = True
            self.post_h1_paragraphs.append([])
        elif tag == "body":
            self._in_body = True
        elif tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        elif tag == "meta":
            name = attrs.get("name", "").lower()
            if name == "description":
                self.description = attrs.get("content", "")
            elif name == "robots":
                self.robots = attrs.get("content", "")
        elif tag == "link" and attrs.get("rel", "").lower() == "canonical":
            self.canonical = attrs.get("href", "")
        elif tag == "script":
            self._in_script = True
            self._script_type = attrs.get("type", "").lower()
            self._script_parts = []

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag == "title":
            self._in_title = False
        elif tag == "h1":
            self._in_h1 = False
            self._h1_seen = True
        elif tag == "p":
            self._in_paragraph = False
        elif tag == "body":
            self._in_body = False
        elif tag == "script":
            if self._script_type == "application/ld+json":
                raw = "".join(self._script_parts).strip()
                if raw:
                    try:
                        self.schemas.append(json.loads(raw))
                    except json.JSONDecodeError:
                        self.schemas.append({"_invalid_json_ld": raw[:160]})
            self._in_script = False
            self._script_type = ""
            self._script_parts = []

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        if self._in_h1 and self.h1_parts:
            self.h1_parts[-1].append(data)
        if self._in_paragraph and self.post_h1_paragraphs:
            self.post_h1_paragraphs[-1].append(data)
        if self._in_body and not self._in_script:
            self.body_parts.append(data)
        if self._in_script:
            self._script_parts.append(data)


def sitemap_urls() -> list[str]:
    root = ET.parse(SITEMAP).getroot()
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    return [node.text.strip() for node in root.findall("sm:url/sm:loc", namespace) if node.text]


def local_file_for_url(url: str) -> Path:
    path = unquote(urlparse(url).path).strip("/")
    if not path:
        return ROOT / "index.html"
    direct = ROOT / path
    if direct.is_file():
        return direct
    html_file = ROOT / f"{path}.html"
    if html_file.is_file():
        return html_file
    return direct / "index.html"


def schema_types(value: object) -> list[str]:
    found: list[str] = []
    if isinstance(value, dict):
        schema_type = value.get("@type")
        if isinstance(schema_type, str):
            found.append(schema_type)
        elif isinstance(schema_type, list):
            found.extend(item for item in schema_type if isinstance(item, str))
        for child in value.values():
            found.extend(schema_types(child))
    elif isinstance(value, list):
        for child in value:
            found.extend(schema_types(child))
    return found


def is_source_link(href: str, page_url: str) -> bool:
    absolute = urljoin(page_url, href)
    host = urlparse(absolute).netloc.lower().removeprefix("www.")
    return any(host == source or host.endswith(f".{source}") for source in PUBLIC_SOURCE_HOSTS)


def first_body_words(text: str, count: int = 80) -> str:
    return " ".join(normalize_space(text).split()[:count])


def audit_page(url: str) -> dict[str, object]:
    path = local_file_for_url(url)
    if not path.is_file():
        return {"url": url, "file": str(path.relative_to(ROOT)), "missing": True}

    parser = PageParser()
    parser.feed(path.read_text(encoding="utf-8"))
    title = normalize_space("".join(parser.title_parts))
    h1s = [normalize_space(" ".join(parts)) for parts in parser.h1_parts]
    body = normalize_space(" ".join(parser.body_parts))
    internal_links = []
    broken_internal_links = []
    source_links = []

    for href in parser.links:
        if href.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        absolute = urljoin(url, href)
        parsed = urlparse(absolute)
        if parsed.netloc in {"", urlparse(SITE_ORIGIN).netloc}:
            internal_links.append(absolute)
            target = local_file_for_url(absolute)
            if not target.exists():
                broken_internal_links.append(absolute)
        elif is_source_link(href, url):
            source_links.append(absolute)

    types = sorted(set(schema_type for schema in parser.schemas for schema_type in schema_types(schema)))
    post_h1_copy = normalize_space(
        " ".join(" ".join(parts) for parts in parser.post_h1_paragraphs[:3])
    )
    first_words = first_body_words(post_h1_copy or body)
    intent_terms = set(re.findall(r"[a-z0-9]+", f"{title} {' '.join(h1s)}".lower()))
    answer_terms = set(re.findall(r"[a-z0-9]+", first_words.lower()))
    answer_overlap = sorted(intent_terms & answer_terms)
    answer_ready = len(first_words.split()) >= 20 and len(answer_overlap) >= 2

    issues = []
    if not title:
        issues.append("missing_title")
    elif not 20 <= len(title) <= 65:
        issues.append("title_length")
    if not parser.description:
        issues.append("missing_description")
    elif not 70 <= len(parser.description) <= 170:
        issues.append("description_length")
    if not parser.canonical:
        issues.append("missing_canonical")
    elif parser.canonical != url:
        issues.append("canonical_mismatch")
    if len(h1s) != 1:
        issues.append("h1_count")
    if not parser.schemas:
        issues.append("missing_structured_data")
    if any("_invalid_json_ld" in schema for schema in parser.schemas if isinstance(schema, dict)):
        issues.append("invalid_structured_data")
    if not answer_ready:
        issues.append("weak_answer_first_copy")
    if "noindex" in parser.robots.lower():
        issues.append("sitemap_url_noindex")
    if broken_internal_links:
        issues.append("broken_internal_links")

    return {
        "url": url,
        "file": str(path.relative_to(ROOT)),
        "missing": False,
        "title": title,
        "title_length": len(title),
        "description": parser.description,
        "description_length": len(parser.description),
        "canonical": parser.canonical,
        "robots": parser.robots,
        "h1s": h1s,
        "schema_types": types,
        "internal_link_count": len(set(internal_links)),
        "broken_internal_links": sorted(set(broken_internal_links)),
        "source_links": sorted(set(source_links)),
        "answer_first_excerpt": first_words,
        "answer_ready": answer_ready,
        "issues": issues,
    }


def main() -> int:
    pages = [audit_page(url) for url in sitemap_urls()]
    issue_counts = Counter(issue for page in pages for issue in page.get("issues", []))
    report = {
        "site": SITE_ORIGIN,
        "sitemap_url_count": len(pages),
        "missing_file_count": sum(bool(page.get("missing")) for page in pages),
        "issue_counts": dict(sorted(issue_counts.items())),
        "pages": pages,
    }
    OUTPUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["issue_counts"], indent=2))
    print(f"Audited {len(pages)} URLs; report: {OUTPUT.relative_to(ROOT)}")
    return 1 if report["missing_file_count"] else 0


if __name__ == "__main__":
    sys.exit(main())
