"""Assertions for queue_router. Run: PYTHONPATH=<repo> python -m agent_system.controller.tests.test_queue_router"""

from agent_system.controller import queue_router as qr


def check(row, *, agent, risk, approval, auto):
    d = qr.route_queue_row(row)
    assert d["canonical_agent"] == agent, (row, d)
    assert d["risk_level"] == risk, (row, d)
    assert d["approval_required"] is approval, (row, d)
    assert d["auto_executable"] is auto, (row, d)
    return d


def main() -> int:
    # Read-only research scan -> auto-runs.
    check({"agent_slug": "research_agent", "action": "scan", "target": "competitors"},
          agent="research_agent", risk="low", approval=False, auto=True)

    # QA review -> auto-runs.
    check({"agent_slug": "qa_agent", "action": "review", "target": "css"},
          agent="qa_agent", risk="low", approval=False, auto=True)

    # Website build (ux) mutates -> approval, no auto-run.
    check({"agent_slug": "frontend-builder", "action": "build", "target": "pricing"},
          agent="ux_agent", risk="medium", approval=True, auto=False)

    # Trading ops fix -> critical, approval.
    check({"agent_slug": "bcs_ops_agent", "action": "fix", "target": "signal-cron"},
          agent="bcs_ops_agent", risk="critical", approval=True, auto=False)

    # Security build -> high, approval.
    check({"agent_slug": "security_agent", "action": "build", "target": "rls"},
          agent="security_agent", risk="high", approval=True, auto=False)

    # CRM custom -> medium, sensitive agent -> approval.
    check({"agent_slug": "crm_agent", "action": "custom", "target": "merge-dupes"},
          agent="crm_agent", risk="medium", approval=True, auto=False)

    # Even a research *build* (mutating) does not auto-run.
    check({"agent_slug": "research_agent", "action": "build", "target": "doc"},
          agent="research_agent", risk="medium", approval=True, auto=False)

    # Production-ready scan resolves to qa_agent, read-only -> auto.
    check({"agent_slug": "production-ready", "action": "scan", "target": ""},
          agent="qa_agent", risk="low", approval=False, auto=True)

    print("queue_router: 8/8 assertions passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
