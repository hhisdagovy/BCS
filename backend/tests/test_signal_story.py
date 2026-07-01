# harness-visible:2026-07-01T06:30:00Z
"""Unit tests for signal story composer and validator."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from signal_story import (  # noqa: E402
    compose_story_draft,
    parse_ticker_biases_from_body,
    validate_polished_story,
)


def test_compose_story_draft_week_with_briefing():
    draft = compose_story_draft(
        ticker="NVDA",
        direction="CALL",
        setup_name="call_momentum",
        signal_title="Call Momentum Signal",
        frame={
            "frame_type": "week",
            "weekday_label": "Wednesday",
            "week_return_pct": 1.8,
            "signals_this_week": 2,
            "last_outcome": "the prior TP1 hit",
        },
        briefing_note="Semis firm; holding the breakout zone.",
        briefing_bias="Bullish",
    )
    assert "NVDA" in draft
    assert "Wednesday" in draft
    assert "1.8" in draft
    assert "Morning read" in draft
    assert "VWAP" not in draft


def test_compose_story_draft_spy_day_frame():
    draft = compose_story_draft(
        ticker="SPY",
        direction="CALL",
        setup_name="call_momentum",
        signal_title="Call Momentum Signal",
        frame={
            "frame_type": "day",
            "weekday_label": "Tuesday",
            "session_phase": "first hour",
            "gap_pct": 0.35,
        },
        briefing_note=None,
        briefing_bias=None,
    )
    assert "SPY" in draft
    assert "0.35" in draft
    assert "gap" in draft.lower()


def test_validator_rejects_invented_number():
    facts = {
        "frame": {"week_return_pct": 1.8},
        "tape": {"price": 148.25},
    }
    draft = "NVDA opened a call on Wednesday."
    polluted = "NVDA ripped 12.5% on AI headline news today."
    ok, reason = validate_polished_story(polluted, draft=draft, facts=facts)
    assert not ok
    assert reason.startswith("unexpected_number")


def test_validator_accepts_clean_rewrite():
    facts = {
        "frame": {"week_return_pct": 1.8, "weekday_label": "Wednesday"},
        "tape": {"price": 148.25},
        "briefing": {"note": "Semis firm."},
    }
    draft = (
        'NVDA opened a call momentum continuation on Wednesday. '
        'The stock is +1.8% on the week so far. Morning read: "Semis firm."'
    )
    polished = (
        "NVDA opened a call momentum continuation on Wednesday, up 1.8% on the week. "
        'Morning read: "Semis firm."'
    )
    ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
    assert ok, reason


def test_parse_ticker_biases_from_body():
    body = (
        "<p>Today:</p> - NVDA: Bullish — Semis firm; holding breakout. "
        "- SPY: Neutral — Index range-bound into macro."
    )
    parsed = parse_ticker_biases_from_body(body)
    assert parsed["NVDA"]["bias"] == "Bullish"
    assert "Semis firm" in parsed["NVDA"]["note"]
    assert parsed["SPY"]["bias"] == "Neutral"