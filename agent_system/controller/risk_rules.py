"""Risk classification.

Maps a request to a risk *category*, then to a risk *level*. Categories are
scanned highest-severity first so the most dangerous signal in a request wins.
This is deliberately keyword-driven for Stage 1: transparent and easy to audit.

Category -> level mapping (from the Stage 1 spec):
    read_only               -> low
    customer_data_change    -> medium
    website_change          -> medium
    trading_logic_change    -> high
    live_alert              -> high
    payment_or_access_change-> critical
"""

from __future__ import annotations

import re

CATEGORY_LEVEL = {
    "read_only": "low",
    "customer_data_change": "medium",
    "website_change": "medium",
    "trading_logic_change": "high",
    "live_alert": "high",
    "payment_or_access_change": "critical",
}

# Ordered most-severe first. The first category whose keywords match wins.
# Ordered most-severe first. The first category whose keywords match wins.
# (live_alert is handled separately by _is_live_alert so it can apply AND-logic
# and respect negations / diagnostic intents.)
_RULES = [
    ("payment_or_access_change", [
        "payment", "refund", "charge", "billing", "stripe", "invoice",
        "subscription", "access", "revoke", "ban", "suspend", "grant access",
        "password", "credentials", "permission",
    ]),
    ("trading_logic_change", [
        "trading logic", "signal logic", "strategy code", "algorithm",
        "edit signal", "change signal", "tune strategy", "adjust strategy",
        "modify signal", "rewrite signal", "breakout strategy",
    ]),
    ("website_change", [
        "edit page", "update page", "change page", "edit website",
        "update website", "deploy", "edit html", "edit css", "landing page",
        "publish", "ship the page", "hero copy", "edit the", "update the page",
    ]),
    ("customer_data_change", [
        "update crm", "edit crm", "change record", "update record",
        "delete record", "create record", "update member", "edit member",
        "update contact", "modify customer", "delete customer", "add lead",
        "crm record", "member record",
    ]),
]

# Verbs that indicate actually pushing an alert out to members.
_SEND_VERBS = ["send", "push", "fire off", "post", "go live", "blast",
               "broadcast", "publish"]
# Nouns that name the live-alert channel.
_CHANNELS = ["alert", "telegram", "signal", "broadcast"]
# Phrases that mean "investigate a past alert", not "send one".
_NEGATIONS = ["did not", "didn't", "not firing", "not sending", "no alert",
              "isn't", "failed", "missed"]


def _has(text: str, keyword: str) -> bool:
    """Whole-word / whole-phrase match, so 'ban' does not match 'bananas'."""
    return re.search(rf"\b{re.escape(keyword)}\b", text) is not None


def _any(text: str, keywords: list[str]) -> bool:
    return any(_has(text, kw) for kw in keywords)


def _is_live_alert(text: str, intent: str) -> bool:
    """True only when the request would push a live alert to members.

    Diagnosing a past misfire (debug_alert) is read-only, not a live send, so
    it never trips this rule.
    """
    if intent == "debug_alert":
        return False
    if _any(text, _NEGATIONS):
        return False
    if _has(text, "live alert"):
        return True
    if _has(text, "live") and _has(text, "alert"):
        return True
    return _any(text, _CHANNELS) and _any(text, _SEND_VERBS)


def classify_risk(request: str, intent: str = "unknown") -> tuple[str, str]:
    """Return (category, level) for a request.

    The most dangerous matching category wins. Live-alert detection is
    intent-aware so diagnosing a past alert is not mistaken for sending one.
    Defaults to read_only / low when nothing more dangerous matches.
    """
    text = request.lower()

    # Highest severity first.
    if _any(text, _RULES[0][1]):  # payment_or_access_change (critical)
        return "payment_or_access_change", CATEGORY_LEVEL["payment_or_access_change"]

    if _any(text, _RULES[1][1]):  # trading_logic_change (high)
        return "trading_logic_change", CATEGORY_LEVEL["trading_logic_change"]

    if _is_live_alert(text, intent):  # live_alert (high)
        return "live_alert", CATEGORY_LEVEL["live_alert"]

    for category, keywords in _RULES[2:]:  # website / customer data (medium)
        if _any(text, keywords):
            return category, CATEGORY_LEVEL[category]

    return "read_only", CATEGORY_LEVEL["read_only"]
