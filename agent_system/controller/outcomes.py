"""Outcome memory for the controller's routing decisions.

`queue_router` decides where work runs from static rules. This module lets those
decisions LEARN from what happened after dispatch: a branch whose PR merged clean
is evidence the agent handles that kind of work well; a branch that got reverted,
rejected, or failed CI is evidence to pull the same kind of work back to a human.

This is what bends the autonomy curve over time. The ordinary-domain lane already
auto-runs on a branch; the brake here is what makes that lane safe to keep wide —
an agent+action that starts failing gets pulled back to approval automatically,
and the trust score is surfaced so a human can confidently widen the lane as
evidence accumulates. Hard carve-outs (security, compliance, migrations, deploys,
secrets, main) are policy, not learned, and are never promoted by trust.

Store: a flat JSON map keyed by "<canonical_agent>:<action>":
    { "ux_agent:fix": {"clean": 7, "bad": 1}, ... }

Pure + stdlib. `queue_router` takes the loaded store as an argument so it stays
testable; `main.py` loads and saves the file at the edges.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_DEFAULT_PATH = Path(__file__).resolve().parent / "data" / "routing_outcomes.json"

# Outcome results, grouped. CI/revert/rejection are evidence against auto-running.
CLEAN_RESULTS = {"merged", "clean"}
BAD_RESULTS = {"reverted", "rejected", "ci_failed"}

# Pull a normally-auto task back to human approval once an agent+action shows a
# real failure pattern: at least this many bad outcomes, and bad >= clean.
_BRAKE_MIN_BAD = 2


def _key(agent: str, action: str) -> str:
    return f"{agent}:{action}"


def load_outcomes(path: Path | None = None) -> dict[str, Any]:
    """Read the outcome store, or an empty map if it does not exist yet."""
    try:
        return json.loads((path or _DEFAULT_PATH).read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_outcomes(store: dict[str, Any], path: Path | None = None) -> None:
    p = path or _DEFAULT_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(store, indent=2, sort_keys=True) + "\n")


def record_outcome(store: dict[str, Any], agent: str, action: str, result: str) -> dict[str, Any]:
    """Fold one post-dispatch result into the store. Returns the same store."""
    rec = store.setdefault(_key(agent, action), {"clean": 0, "bad": 0})
    if result in CLEAN_RESULTS:
        rec["clean"] += 1
    elif result in BAD_RESULTS:
        rec["bad"] += 1
    else:
        raise ValueError(f"unknown outcome result: {result!r} "
                         f"(expected one of {sorted(CLEAN_RESULTS | BAD_RESULTS)})")
    return store


def trust(store: dict[str, Any], agent: str, action: str) -> dict[str, Any]:
    """Track record for one agent+action. score is None until there is evidence."""
    rec = store.get(_key(agent, action), {})
    clean, bad = int(rec.get("clean", 0)), int(rec.get("bad", 0))
    total = clean + bad
    return {"clean": clean, "bad": bad, "score": (clean / total) if total else None}


def should_brake(store: dict[str, Any], agent: str, action: str) -> tuple[bool, str | None]:
    """Should a normally-auto task be pulled back to human approval?"""
    t = trust(store, agent, action)
    if t["bad"] >= _BRAKE_MIN_BAD and t["bad"] >= t["clean"]:
        return True, (f"{agent} '{action}' has {t['bad']} recent reverted/failed runs "
                      f"vs {t['clean']} clean — re-approve before auto-run")
    return False, None
