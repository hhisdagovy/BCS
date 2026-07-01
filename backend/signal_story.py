# harness-visible:2026-07-01T06:30:00Z
"""Template story composer, LLM output validator, and optional Gemini polish for signal context."""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from typing import Any

import requests

SETUP_PLAIN = {
    "call_momentum": "momentum continuation",
    "call_reversal_confirmed": "confirmed bounce after an intraday washout",
    "put_momentum": "downside momentum acceleration",
    "put_reversal_confirmed": "confirmed rollover from an extension",
}

WEEKDAY_LABELS = {
    0: "Monday",
    1: "Tuesday",
    2: "Wednesday",
    3: "Thursday",
    4: "Friday",
    5: "Saturday",
    6: "Sunday",
}

ADVICE_PATTERNS = re.compile(
    r"\b(you should|buy now|sell now|size up|size down|guaranteed|recommend)\b",
    re.IGNORECASE,
)


def _safe_str(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def _setup_key(setup_name: str | None, signal_title: str | None) -> str:
    raw = (_safe_str(setup_name) or _safe_str(signal_title)).lower()
    for key in SETUP_PLAIN:
        if key in raw.replace(" ", "_"):
            return key
    if "momentum" in raw and "put" in raw:
        return "put_momentum"
    if "momentum" in raw and "call" in raw:
        return "call_momentum"
    if "reversal" in raw and "put" in raw:
        return "put_reversal_confirmed"
    if "reversal" in raw:
        return "call_reversal_confirmed"
    return "call_momentum"


def _pct_change(current: float | None, base: float | None) -> float | None:
    if current is None or base is None or base == 0:
        return None
    return round((float(current) - float(base)) / float(base) * 100, 2)


def enrich_frame_with_db_counts(frame: dict, *, signals_this_week: int, last_outcome: str | None) -> dict:
    out = dict(frame or {})
    out["signals_this_week"] = int(signals_this_week or 0)
    if last_outcome:
        out["last_outcome"] = last_outcome
    return out


def compose_story_draft(
    *,
    ticker: str,
    direction: str,
    setup_name: str | None,
    signal_title: str | None,
    frame: dict | None,
    briefing_note: str | None,
    briefing_bias: str | None,
) -> str:
    tk = _safe_str(ticker).upper()
    dir_label = _safe_str(direction).upper() or "CALL"
    setup_key = _setup_key(setup_name, signal_title)
    setup_plain = SETUP_PLAIN.get(setup_key, "setup")
    frame = frame or {}
    frame_type = frame.get("frame_type") or ("day" if tk == "SPY" else "week")

    parts: list[str] = []
    weekday = frame.get("weekday_label")
    if frame_type == "day":
        lead = f"{tk} opened a {dir_label.lower()} {setup_plain}"
        if weekday:
            lead += f" during the {frame.get('session_phase') or 'session'}"
        parts.append(lead + ".")
        gap = frame.get("gap_pct")
        if gap is not None:
            parts.append(f"The session started with a {gap:+.2f}% gap vs the prior close.")
    else:
        lead = f"{tk} opened a {dir_label.lower()} {setup_plain}"
        if weekday:
            lead += f" on {weekday}"
        parts.append(lead + ".")
        week_pct = frame.get("week_return_pct")
        if week_pct is None:
            week_pct = frame.get("vs_prior_session_pct")
        if week_pct is not None:
            parts.append(f"The stock is {week_pct:+.2f}% on the week so far.")
        seq = frame.get("signals_this_week")
        if seq and int(seq) > 1:
            outcome = frame.get("last_outcome")
            tail = f"this is alert #{int(seq)} on {tk} this week"
            if outcome:
                tail += f" after {outcome}"
            parts.append(f"For context, {tail}.")

    note = _safe_str(briefing_note)
    if note:
        parts.append(f'Morning read: "{note}"')

    if briefing_bias and not note:
        parts.append(f"Morning bias for {tk}: {briefing_bias}.")

    return " ".join(parts).strip()


def collect_allowed_numbers(facts: dict) -> set[str]:
    allowed: set[str] = set()

    def walk(obj: Any) -> None:
        if isinstance(obj, dict):
            for v in obj.values():
                walk(v)
        elif isinstance(obj, list):
            for v in obj:
                walk(v)
        elif isinstance(obj, (int, float)):
            allowed.add(f"{float(obj):g}")
            allowed.add(f"{float(obj):.2f}")
            if abs(obj) >= 1:
                allowed.add(str(int(round(obj))))

    walk(facts)
    return allowed


def validate_polished_story(
    polished: str,
    *,
    draft: str,
    facts: dict,
    max_words: int = 80,
) -> tuple[bool, str]:
    text = _safe_str(polished)
    if not text:
        return False, "empty_output"
    if len(text.split()) > max_words:
        return False, "too_long"
    if ADVICE_PATTERNS.search(text):
        return False, "advice_language"
    allowed = collect_allowed_numbers(facts)
    for match in re.findall(r"-?\d+\.?\d*", text):
        if match in allowed:
            continue
        try:
            val = float(match)
        except ValueError:
            continue
        if abs(val) <= 6 and "." not in match:
            continue
        return False, f"unexpected_number:{match}"
    if draft and len(text) < max(20, len(draft) // 4):
        return False, "too_short"
    return True, "ok"


def polish_story_with_gemini(
    *,
    facts: dict,
    draft: str,
    api_key: str,
    model: str,
    timeout_s: float = 20.0,
) -> tuple[str | None, str]:
    if not api_key:
        return None, "missing_api_key"
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        f"?key={api_key}"
    )
    system = (
        "You are a copy editor for an educational options trading site. "
        "Rewrite DRAFT into 2-3 clear sentences for members. "
        "Do NOT add facts, numbers, events, or catalysts not present in FACTS or DRAFT. "
        "Do NOT give advice. Plain English only. No indicator jargon (VWAP, MFI, regime). "
        "If DRAFT is already clear, change minimally."
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            f"{system}\n\nFACTS:\n{json.dumps(facts, default=str)}\n\n"
                            f"DRAFT:\n{draft}"
                        )
                    }
                ]
            }
        ],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 220},
    }
    try:
        resp = requests.post(url, json=payload, timeout=timeout_s)
        resp.raise_for_status()
        data = resp.json()
        parts = (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [])
        )
        text = "".join(p.get("text", "") for p in parts).strip()
        return text or None, "ok"
    except Exception as exc:
        return None, f"gemini_error:{exc}"


def build_context_payload(
    *,
    vps_facts: dict,
    briefing_note: str | None,
    briefing_bias: str | None,
    signals_this_week: int,
    last_outcome: str | None,
    polish_enabled: bool,
    gemini_api_key: str,
    gemini_model: str,
) -> dict:
    frame = enrich_frame_with_db_counts(
        vps_facts.get("frame") or {},
        signals_this_week=signals_this_week,
        last_outcome=last_outcome,
    )
    setup = vps_facts.get("setup") or {}
    draft = compose_story_draft(
        ticker=vps_facts.get("ticker") or vps_facts.get("stock") or "",
        direction=vps_facts.get("direction") or setup.get("direction") or "",
        setup_name=setup.get("type") or setup.get("name"),
        signal_title=vps_facts.get("signal_title"),
        frame=frame,
        briefing_note=briefing_note,
        briefing_bias=briefing_bias,
    )
    facts = {
        "ticker": vps_facts.get("ticker") or vps_facts.get("stock"),
        "direction": vps_facts.get("direction"),
        "setup": setup,
        "frame": frame,
        "tape": vps_facts.get("tape") or {},
        "briefing": {"bias": briefing_bias, "note": briefing_note},
        "trade_id": vps_facts.get("trade_id"),
    }
    story_member = draft
    polish_meta = {"enabled": False, "model": None, "status": "skipped"}
    if polish_enabled and gemini_api_key:
        polished, status = polish_story_with_gemini(
            facts=facts,
            draft=draft,
            api_key=gemini_api_key,
            model=gemini_model,
        )
        polish_meta = {"enabled": True, "model": gemini_model, "status": status}
        if polished:
            ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
            polish_meta["validation"] = reason
            if ok:
                story_member = polished
            else:
                polish_meta["status"] = f"rejected:{reason}"
    return {
        "v": 1,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "story_draft": draft,
        "story_member": story_member,
        "frame": frame,
        "tape": vps_facts.get("tape") or {},
        "setup": setup,
        "technical": vps_facts.get("technical") or {},
        "briefing": {
            "bias": briefing_bias,
            "note": briefing_note,
        },
        "trade_id": vps_facts.get("trade_id"),
        "polish": polish_meta,
    }


def parse_ticker_biases_from_body(body: str | None) -> dict:
    """Extract ticker -> {bias, note} from briefing body prose."""
    if not body:
        return {}
    text = re.sub(r"<[^>]+>", " ", body or "")
    text = re.sub(r"\s+", " ", text).strip()
    out: dict = {}
    for match in re.finditer(
        r"-?\s*([A-Z]{2,6})\s*:\s*(Bullish|Bearish|Neutral)\s*[—–-]\s*(.+?)"
        r"(?=\s*-?\s*[A-Z]{2,6}\s*:\s*(?:Bullish|Bearish|Neutral)|$)",
        text,
        re.IGNORECASE,
    ):
        ticker = match.group(1).upper()
        out[ticker] = {
            "bias": match.group(2).capitalize(),
            "note": match.group(3).strip(),
        }
    return out