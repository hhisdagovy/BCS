"""Memory lookup.

Stage 1 memory is a flat JSON log of prior tasks. Lookup is a lightweight
relevance match: same intent and/or overlapping keywords. The controller uses
recalled notes purely as hints (e.g. extra required context) and to enrich the
trace. No learning, no embeddings yet.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_DATA_DIR = Path(__file__).parent / "data"
_MEMORY_PATH = _DATA_DIR / "memory_log.json"

# Tiny stopword set so keyword overlap is not dominated by filler words.
_STOPWORDS = {
    "the", "a", "an", "to", "of", "for", "and", "or", "in", "on", "is",
    "did", "do", "how", "this", "that", "my", "me", "i", "it", "with",
}


def _load(path: Path) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _keywords(text: str) -> set[str]:
    return {w for w in text.lower().split() if w not in _STOPWORDS and len(w) > 2}


def lookup(request: str, intent: str, path: Path | None = None
           ) -> dict[str, Any] | None:
    """Return the most relevant past memory entry, or None."""
    target = path or _MEMORY_PATH
    if not target.exists():
        return None

    entries = _load(target).get("entries", [])
    req_words = _keywords(request)

    best: dict[str, Any] | None = None
    best_score = 0
    for entry in entries:
        score = 0
        same_intent = entry.get("intent") == intent
        if same_intent:
            score += 3
        overlap = req_words & _keywords(entry.get("request", ""))
        score += len(overlap)
        # Require a meaningful match: either the same intent, or at least two
        # overlapping content words. One shared word is just noise.
        if not same_intent and len(overlap) < 2:
            continue
        if score > best_score:
            best_score = score
            best = entry

    return best if best_score > 0 else None


def remember(state_dict: dict[str, Any], path: Path | None = None) -> None:
    """Append a completed task to the memory log."""
    target = path or _MEMORY_PATH
    data = _load(target) if target.exists() else {"entries": []}
    data["entries"].append({
        "intent": state_dict.get("intent"),
        "request": state_dict.get("request"),
        "selected_agent": state_dict.get("selected_agent"),
        "note": state_dict.get("reflection"),
        "required_context": state_dict.get("required_context", []),
    })
    with open(target, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")
