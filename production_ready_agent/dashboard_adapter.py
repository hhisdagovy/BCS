"""Adapter for displaying Production Ready reports in the Agents dashboard."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

LATEST_DIR = Path(__file__).resolve().parent / "data" / "latest"
REPORT_PATH = LATEST_DIR / "production_ready_report.json"
FIX_PLAN_PATH = LATEST_DIR / "production_fix_plan.json"


def grade_for(score: int | float) -> str:
    s = float(score)
    if s >= 97:
        return "A+"
    if s >= 93:
        return "A"
    if s >= 90:
        return "A-"
    if s >= 87:
        return "B+"
    if s >= 83:
        return "B"
    if s >= 80:
        return "B-"
    if s >= 70:
        return "C"
    if s >= 60:
        return "D"
    return "F"


def _read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    return data if isinstance(data, dict) else {}


def _severity_counts(issues: list[dict[str, Any]]) -> dict[str, int]:
    counts = {"critical": 0, "high": 0, "medium": 0}
    for issue in issues:
        sev = str(issue.get("severity", "")).lower()
        if sev in counts:
            counts[sev] += 1
    return counts


def _finding_id(severity: str, index: int) -> str:
    sev = (severity or "medium").upper().replace(" ", "-")
    return f"PROD-{sev}-{index:03d}"


def _to_finding(issue: dict[str, Any], index: int) -> dict[str, str]:
    severity = str(issue.get("severity") or "medium").lower()
    finding_id = _finding_id(severity, index)
    owner = str(issue.get("suggested_owner_agent") or "fix_orchestrator")
    issue_text = str(issue.get("issue") or "Production readiness finding")
    why = str(issue.get("why_it_matters") or "Requires review before production.")
    return {
        "id": finding_id,
        "severity": severity,
        "file": str(issue.get("evidence") or "repo"),
        "summary": f"{issue_text} — {why}",
        "action": str(issue.get("recommended_fix") or "Review and resolve this production readiness finding."),
        "fix": f"/production-ready {owner} {finding_id}",
    }


def build_platform_snapshot(report_path: str | Path = REPORT_PATH, fix_plan_path: str | Path = FIX_PLAN_PATH) -> dict[str, Any]:
    """Convert Production Ready outputs into public.platform_snapshots shape."""
    report = _read_json(Path(report_path))
    fix_plan = _read_json(Path(fix_plan_path))

    blockers = report.get("blockers") if isinstance(report.get("blockers"), list) else []
    warnings = report.get("warnings") if isinstance(report.get("warnings"), list) else []
    ready_items = report.get("ready_items") if isinstance(report.get("ready_items"), list) else []
    issues = [x for x in [*blockers, *warnings] if isinstance(x, dict)]
    counts = _severity_counts(issues)
    score = int(report.get("score") if isinstance(report.get("score"), (int, float)) else fix_plan.get("score", 0) or 0)
    score = max(0, min(100, score))

    sections = report.get("checks_run") if isinstance(report.get("checks_run"), list) else []
    clean_sections = [str(item) for item in ready_items]

    return {
        "hygiene_score": score,
        "grade": grade_for(score),
        "critical_open": counts["critical"],
        "high_open": counts["high"],
        "medium_open": counts["medium"],
        "fixed_total": len(ready_items),
        "sections_scanned": [str(section) for section in sections],
        "sections_clean": clean_sections,
        "cycle_position": len(sections),
        "cycle_total": len(sections) or 1,
        "open_findings": [_to_finding(issue, idx) for idx, issue in enumerate(issues, 1)],
        "recently_fixed": [{"id": "READY", "summary": str(item), "date": str(report.get("generated_at") or "")[:10]} for item in ready_items],
        "pr_url": "",
        "source": "production-ready",
        "raw": {
            "production_ready_report": report,
            "production_fix_plan": fix_plan,
            "ready_items": ready_items,
            "next_agent": fix_plan.get("suggested_next_agent"),
            "next_task": fix_plan.get("suggested_next_task"),
            "overall_status": report.get("overall_status") or fix_plan.get("overall_status"),
        },
    }
