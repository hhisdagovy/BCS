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

SETUP_MEMBER = {
    "call_momentum": "call momentum — price and timing aligned for a continuation entry",
    "call_reversal_confirmed": "confirmed reversal — a washout found support and flipped back up",
    "put_momentum": "put momentum — downside acceleration met the desk's short-side timing rules",
    "put_reversal_confirmed": "confirmed rollover — an extended move lost steam and rolled over",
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


def enrich_frame_with_db_counts(frame: dict, *, signals_this_week: int, last_outcome: str | None) -> dict:
    out = dict(frame or {})
    out["signals_this_week"] = int(signals_this_week or 0)
    if last_outcome:
        out["last_outcome"] = last_outcome
    return out


def enrich_tape_with_derived(tape: dict | None) -> dict:
    """Add derived tape metrics used in copy + Gemini validator allow-list."""
    out = dict(tape or {})
    price = out.get("price")
    vwap = out.get("vwap")
    if price is not None and vwap is not None and vwap:
        out["price_vs_vwap_pct"] = round((float(price) - float(vwap)) / float(vwap) * 100, 2)
    return out


def _price_vs_vwap_line(tape: dict | None) -> str | None:
    tape = enrich_tape_with_derived(tape)
    price = tape.get("price")
    vwap = tape.get("vwap")
    if price is None or vwap is None or not vwap:
        return None
    pct = tape.get("price_vs_vwap_pct")
    if pct is None:
        pct = round((float(price) - float(vwap)) / float(vwap) * 100, 2)
    if pct > 0.15:
        return f"Price was trading {pct:+.2f}% above the session average — buyers were in control at the trigger."
    if pct < -0.15:
        return f"Price was {abs(pct):.2f}% below the session average, but the setup still cleared the desk's reversal/momentum rules."
    return "Price was hugging the session average — a balanced tape before the trigger fired."


def _flow_line(tape: dict | None) -> str | None:
    tape = tape or {}
    mfi = tape.get("mfi")
    if mfi is None:
        return None
    mfi = float(mfi)
    if mfi >= 70:
        return "Participation was elevated — flow leaned aggressive into the move."
    if mfi >= 55:
        return "Participation was healthy — enough flow to support a momentum-style entry."
    if mfi >= 40:
        return "Participation was moderate — not overheated, but sufficient for the setup."
    return "Participation was light — the desk still took the signal because structure and timing aligned."


def _regime_line(technical: dict | None) -> str | None:
    technical = technical or {}
    if technical.get("weekly_bull_aligned"):
        return (
            "Weekly structure was bullish — daily and 4-hour trends aligned, "
            "which is the backdrop the desk wants for call-side momentum."
        )
    if technical.get("weekly_bear_aligned"):
        return (
            "Weekly structure was bearish — daily and 4-hour trends aligned lower, "
            "the backdrop the desk uses for put-side momentum."
        )
    reason = _safe_str(technical.get("reason"))
    if reason and "waiting" in reason:
        return "Higher-timeframe structure was aligned, but the desk waited for the 30-minute timing window to confirm."
    if reason:
        return "Structure was mixed on higher timeframes — the desk still took the signal because timing and tape cleared the gate."
    return None


def _contract_line(contract: dict | None, direction: str) -> str | None:
    contract = contract or {}
    strike = contract.get("strike")
    expiry = contract.get("expiry")
    premium = contract.get("premium")
    if strike is None or not expiry:
        return None
    side = "call" if str(direction).upper() == "CALL" else "put"
    line = f"The live alert used an ITM {side} at the ${float(strike):g} strike expiring {expiry}."
    if premium is not None:
        line += f" Entry premium was ${float(premium):.2f}."
    return line


def _move_line(frame: dict | None) -> str | None:
    frame = frame or {}
    if frame.get("frame_type") == "day":
        gap = frame.get("gap_pct")
        if gap is not None:
            return f"The session opened with a {float(gap):+.2f}% gap versus yesterday's close."
        return None
    week_pct = frame.get("week_return_pct")
    if week_pct is not None:
        return f"Shares were {float(week_pct):+.2f}% week-to-date at the trigger."
    session_pct = frame.get("vs_prior_session_pct")
    if session_pct is not None:
        return f"Shares were {float(session_pct):+.2f}% versus yesterday's close at the trigger."
    return None


def build_situation_facts(
    *,
    tape: dict | None,
    technical: dict | None,
    contract: dict | None,
    frame: dict | None,
    direction: str,
) -> dict:
    lines = [
        line
        for line in (
            _regime_line(technical),
            _move_line(frame),
            _price_vs_vwap_line(tape),
            _flow_line(tape),
            _contract_line(contract, direction),
        )
        if line
    ]
    return {"lines": lines}


def compose_story_draft(
    *,
    ticker: str,
    direction: str,
    setup_name: str | None,
    signal_title: str | None,
    frame: dict | None,
    briefing_note: str | None,
    briefing_bias: str | None,
    tape: dict | None = None,
    technical: dict | None = None,
    contract: dict | None = None,
    situation: dict | None = None,
) -> str:
    tk = _safe_str(ticker).upper()
    dir_label = _safe_str(direction).upper() or "CALL"
    setup_key = _setup_key(setup_name, signal_title)
    setup_member = SETUP_MEMBER.get(setup_key, SETUP_PLAIN.get(setup_key, "setup"))
    frame = frame or {}
    frame_type = frame.get("frame_type") or ("day" if tk == "SPY" else "week")
    weekday = frame.get("weekday_label")
    session_phase = frame.get("session_phase")

    if not situation or not situation.get("lines"):
        situation = build_situation_facts(
            tape=tape,
            technical=technical,
            contract=contract,
            frame=frame,
            direction=dir_label,
        )

    parts: list[str] = []

    when = []
    if weekday:
        when.append(f"on {weekday}")
    if session_phase:
        when.append(f"during the {session_phase}")
    when_clause = f" {' '.join(when)}" if when else ""

    parts.append(f"{tk} fired a {setup_member}{when_clause}.")

    for line in (situation or {}).get("lines") or []:
        parts.append(line)

    seq = frame.get("signals_this_week")
    if seq and int(seq) > 1:
        outcome = frame.get("last_outcome")
        tail = f"This was alert #{int(seq)} on {tk} this week"
        if outcome:
            tail += f", coming {outcome}"
        parts.append(f"{tail}.")

    note = _safe_str(briefing_note)
    if note:
        parts.append(f'Morning desk read for {tk}: "{note}"')
    elif briefing_bias:
        parts.append(f"Morning bias on {tk} was {briefing_bias}.")

    return " ".join(parts).strip()


def _allow_number(allowed: set[str], value: int | float) -> None:
    allowed.add(f"{float(value):g}")
    allowed.add(f"{float(value):.2f}")
    if abs(value) >= 1:
        allowed.add(str(int(round(value))))


def _allow_iso_date_parts(raw: str, allowed: set[str]) -> None:
    """Allow YYYY, MM, DD components when Gemini writes human expiry dates."""
    text = _safe_str(raw)
    match = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", text)
    if not match:
        return
    year, month, day = match.groups()
    allowed.update({year, month, str(int(month)), day, str(int(day))})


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
            _allow_number(allowed, obj)
        elif isinstance(obj, str):
            _allow_iso_date_parts(obj, allowed)

    walk(facts)
    return allowed


def _scrub_dates_before_number_scan(text: str) -> str:
    """Remove ISO and slash dates so validators do not mis-read -07 from 2026-07-02."""
    scrubbed = re.sub(r"\b\d{4}-\d{2}-\d{2}\b", " ", text)
    scrubbed = re.sub(r"\b\d{1,2}/\d{1,2}/\d{2,4}\b", " ", scrubbed)
    return scrubbed


def validate_polished_story(
    polished: str,
    *,
    draft: str,
    facts: dict,
    max_words: int = 120,
) -> tuple[bool, str]:
    text = _safe_str(polished)
    if not text:
        return False, "empty_output"
    if len(text.split()) > max_words:
        return False, "too_long"
    if ADVICE_PATTERNS.search(text):
        return False, "advice_language"
    allowed = collect_allowed_numbers(facts)
    scan_text = _scrub_dates_before_number_scan(text)
    for match in re.findall(r"-?\d+\.?\d*", scan_text):
        if match in allowed:
            continue
        try:
            val = float(match)
        except ValueError:
            continue
        if abs(val) <= 6 and "." not in match:
            continue
        return False, f"unexpected_number:{match}"
    # Gemini condenses long drafts — require substance, not 55% of draft length.
    if draft and len(text.split()) < 28:
        return False, "too_short"
    return True, "ok"


def polish_story_with_gemini(
    *,
    facts: dict,
    draft: str,
    api_key: str,
    model: str,
    timeout_s: float = 25.0,
) -> tuple[str | None, str]:
    if not api_key:
        return None, "missing_api_key"
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        f"?key={api_key}"
    )
    system = (
        "You write member-facing 'why this position opened' copy for Blue Chip Signals — "
        "an educational options site. Your job is to help a member who missed the Telegram "
        "alert understand the situation in plain English.\n\n"
        "Rules:\n"
        "- Use ONLY facts present in FACTS JSON (including situation.lines, briefing, tape, technical, contract, frame).\n"
        "- Write 3-4 substantive sentences. Connect structure, tape, timing, and morning desk voice when available.\n"
        "- Sound like a concise desk note — specific and situational, not generic.\n"
        "- Do NOT invent news, earnings, macro headlines, or numbers not in FACTS.\n"
        "- Do NOT give trade advice. No indicator acronyms (VWAP, MFI, RSI, MACD).\n"
        "- Rewrite meaningfully. Do NOT merely swap synonyms on DRAFT."
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            f"{system}\n\nFACTS:\n{json.dumps(facts, default=str)}\n\n"
                            f"DRAFT (expand and improve, do not copy verbatim):\n{draft}"
                        )
                    }
                ]
            }
        ],
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 320},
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
    tape = enrich_tape_with_derived(vps_facts.get("tape") or {})
    technical = vps_facts.get("technical") or {}
    contract = vps_facts.get("contract") or {
        "strike": vps_facts.get("strike"),
        "expiry": vps_facts.get("expiry"),
        "premium": vps_facts.get("premium"),
    }
    direction = vps_facts.get("direction") or setup.get("direction") or ""
    situation = vps_facts.get("situation") or build_situation_facts(
        tape=tape,
        technical=technical,
        contract=contract,
        frame=frame,
        direction=direction,
    )
    draft = compose_story_draft(
        ticker=vps_facts.get("ticker") or vps_facts.get("stock") or "",
        direction=direction,
        setup_name=setup.get("type") or setup.get("name"),
        signal_title=vps_facts.get("signal_title"),
        frame=frame,
        briefing_note=briefing_note,
        briefing_bias=briefing_bias,
        tape=tape,
        technical=technical,
        contract=contract,
        situation=situation,
    )
    facts = {
        "ticker": vps_facts.get("ticker") or vps_facts.get("stock"),
        "direction": direction,
        "setup": setup,
        "frame": frame,
        "tape": tape,
        "technical": technical,
        "contract": contract,
        "situation": situation,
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
        "v": 2,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "story_draft": draft,
        "story_member": story_member,
        "frame": frame,
        "tape": tape,
        "setup": setup,
        "technical": technical,
        "contract": contract,
        "situation": situation,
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