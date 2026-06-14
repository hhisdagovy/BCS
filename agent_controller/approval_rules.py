"""Approval gate.

Decides whether a task needs human sign-off before dispatch. A task needs
approval if ANY of these hold (per the Stage 1 spec):
    - risk level is high or critical
    - it sends a live Telegram alert
    - it deploys code
    - it edits trading logic
    - it changes CRM records
    - it touches payment / access

The agent's own `requires_approval_for` list is also consulted: if the request
maps to one of the agent's gated actions, approval is required.
"""

from __future__ import annotations

import re
from typing import Any


def _has(text: str, phrase: str) -> bool:
    """Whole-word / whole-phrase match (avoids 'ban' matching 'bananas')."""
    return re.search(rf"\b{re.escape(phrase)}\b", text) is not None

_HIGH_RISK = {"high", "critical"}

# Phrase -> human-readable reason. Checked against the raw request text.
_TRIGGER_PHRASES = [
    (["send telegram", "post to telegram", "live alert", "push signal",
      "broadcast", "send alert", "send signal", "fire alert", "push alert"],
     "task sends a live Telegram alert"),
    (["deploy", "publish", "ship the page", "push to main", "go live"],
     "task deploys code"),
    (["trading logic", "signal logic", "edit signal", "change signal",
      "strategy code", "modify signal", "rewrite signal"],
     "task edits trading logic"),
    (["update crm", "edit crm", "update record", "delete record",
      "create record", "change record", "update member", "delete customer",
      "add lead", "modify customer"],
     "task changes CRM records"),
    (["payment", "refund", "billing", "stripe", "subscription", "revoke",
      "grant access", "ban", "suspend", "access change"],
     "task touches payment or access"),
]


# Risk categories that always require approval, even at medium risk level.
# "Changing CRM records" is an explicit Stage 1 approval trigger.
_GATED_CATEGORIES = {
    "customer_data_change": "task changes CRM records",
    "trading_logic_change": "task edits trading logic",
    "live_alert": "task sends a live Telegram alert",
    "payment_or_access_change": "task touches payment or access",
}


def evaluate(request: str, risk_level: str, risk_category: str,
             agent: dict[str, Any] | None) -> tuple[bool, str | None]:
    """Return (approval_required, reason)."""
    text = request.lower()

    # 1) High / critical risk always requires approval.
    if risk_level in _HIGH_RISK:
        return True, f"{risk_level} risk level requires approval"

    # 2) Certain categories require approval regardless of (medium) level.
    if risk_category in _GATED_CATEGORIES:
        return True, _GATED_CATEGORIES[risk_category]

    # 3) Specific sensitive phrases require approval regardless of category.
    for phrases, reason in _TRIGGER_PHRASES:
        if any(_has(text, p) for p in phrases):
            return True, reason

    # 4) Honor the selected agent's own gated-action list.
    if agent:
        for action in agent.get("requires_approval_for", []):
            verb = action.replace("_", " ")
            if _has(text, verb):
                return True, f"agent gates action '{action}'"

    return False, None
