"""Shared task state for the Agent Controller pipeline.

Every stage of the controller reads from and writes to a single TaskState
object. This keeps the pipeline functions pure-ish: each step takes the state,
mutates a few fields, appends to the trace, and hands it on.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from typing import Any


@dataclass
class TaskState:
    """The single object that flows through the whole controller pipeline."""

    # Raw input
    request: str = ""

    # Intent detection
    intent: str = "unknown"

    # Agent selection
    selected_agent: str | None = None
    required_context: list[str] = field(default_factory=list)

    # Risk + approval
    risk_level: str = "low"
    approval_required: bool = False
    approval_reason: str | None = None

    # Dispatch + outcome
    dispatch_plan: str | None = None
    result: str | None = None
    reflection: str | None = None

    # Running trace of everything the controller decided
    trace_log: list[str] = field(default_factory=list)

    def trace(self, stage: str, message: str) -> None:
        """Append a timestamped line to the trace log."""
        stamp = datetime.now(timezone.utc).strftime("%H:%M:%S")
        self.trace_log.append(f"[{stamp}] {stage}: {message}")

    def to_dict(self) -> dict[str, Any]:
        """Serialize the state for logging (JSON-friendly)."""
        return asdict(self)
