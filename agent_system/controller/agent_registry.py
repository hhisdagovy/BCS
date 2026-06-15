"""Agent registry: load the catalog of existing agents and pick the best one.

Stage 1 selection is intentionally simple and explainable: score each agent by
how many of its `handles` keywords appear in the request (plus a strong bonus
when a handle matches the detected intent). The highest score wins. Ties break
toward the lower-risk agent so the controller does not over-escalate.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_DATA_DIR = Path(__file__).parent / "data"
_REGISTRY_PATH = _DATA_DIR / "agent_registry.json"

# Lower number = lower risk, used only for deterministic tie-breaking.
_RISK_ORDER = {"low": 0, "medium": 1, "high": 2, "critical": 3}

# Default context bundles offered to each agent when dispatched.
_AGENT_CONTEXT = {
    "bcs_ops_agent": ["trade_log", "active_thesis", "telegram_log"],
    "crm_agent": ["crm_records", "member_profiles"],
    "website_agent": ["page_source", "design_tokens"],
    "sales_agent": ["pipeline", "pricing_sheet"],
    "research_agent": ["market_data", "prior_research"],
}


def load_registry(path: Path | None = None) -> list[dict[str, Any]]:
    """Load the agent registry from disk."""
    target = path or _REGISTRY_PATH
    with open(target, "r", encoding="utf-8") as fh:
        return json.load(fh)["agents"]


def context_for(agent_name: str) -> list[str]:
    """Return the default context bundle for a given agent."""
    return list(_AGENT_CONTEXT.get(agent_name, []))


def _score_agent(agent: dict[str, Any], request: str, intent: str) -> int:
    """Score one agent against the request text and detected intent."""
    text = request.lower()
    score = 0
    for handle in agent["handles"]:
        handle_l = handle.lower()
        if handle_l == intent:
            score += 5  # strong signal: the agent explicitly handles this intent
        elif handle_l in text:
            score += 1  # weaker signal: the keyword shows up in the request
    return score


def select_agent(request: str, intent: str, agents: list[dict[str, Any]]
                 ) -> dict[str, Any] | None:
    """Pick the best-matching agent, or None if nothing scores above zero."""
    ranked = sorted(
        agents,
        key=lambda a: (_score_agent(a, request, intent),
                       -_RISK_ORDER.get(a["risk_level"], 0)),
        reverse=True,
    )
    best = ranked[0]
    if _score_agent(best, request, intent) == 0:
        return None
    return best


def get_agent(agent_name: str, agents: list[dict[str, Any]]
              ) -> dict[str, Any] | None:
    """Look up a single agent record by registry name or canonical slug."""
    for agent in agents:
        if agent["name"] == agent_name or agent.get("canonical_slug") == agent_name:
            return agent
    return None
