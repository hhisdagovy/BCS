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
    # Read-only research scan -> auto-runs in place, no branch.
    d = check({"agent_slug": "research_agent", "action": "scan", "target": "competitors"},
              agent="research_agent", risk="low", approval=False, auto=True)
    assert d["branch"] is None and d["open_pr"] is False, d

    # QA review -> auto-runs in place, no branch.
    d = check({"agent_slug": "qa_agent", "action": "review", "target": "css"},
              agent="qa_agent", risk="low", approval=False, auto=True)
    assert d["branch"] is None, d

    # Website build (ux) mutates -> auto-runs on an ISOLATED branch -> open PR.
    d = check({"agent_slug": "frontend-builder", "action": "build", "target": "pricing"},
              agent="ux_agent", risk="medium", approval=False, auto=True)
    assert d["branch"] == f"ux_agent/{_today()}/pricing", d
    assert d["base_branch"] == "main" and d["open_pr"] is True, d
    assert d["auto_merge"] is False, d            # never auto-merge
    assert d["branch"].split("/")[0] not in qr.PROTECTED_BRANCHES, d  # never main

    # Trading ops fix -> critical, sensitive -> still parked for approval.
    d = check({"agent_slug": "bcs_ops_agent", "action": "fix", "target": "signal-cron"},
              agent="bcs_ops_agent", risk="critical", approval=True, auto=False)
    assert d["branch"] is None, d

    # Security build -> high, sensitive -> parked for approval.
    check({"agent_slug": "security_agent", "action": "build", "target": "rls"},
          agent="security_agent", risk="high", approval=True, auto=False)

    # Database build -> high, sensitive -> parked (migrations never auto-run).
    check({"agent_slug": "database-agent", "action": "build", "target": "rls-policy"},
          agent="database_agent", risk="high", approval=True, auto=False)

    # CRM custom -> medium, sensitive agent -> parked (customer data).
    check({"agent_slug": "crm_agent", "action": "custom", "target": "merge-dupes"},
          agent="crm_agent", risk="medium", approval=True, auto=False)

    # A research *build* (mutating, ordinary-domain) -> branch-isolated auto-run.
    d = check({"agent_slug": "research_agent", "action": "build", "target": "doc"},
              agent="research_agent", risk="medium", approval=False, auto=True)
    assert d["branch"] == f"research_agent/{_today()}/doc", d

    # Production-ready scan resolves to qa_agent, read-only -> auto in place.
    check({"agent_slug": "production-ready", "action": "scan", "target": ""},
          agent="qa_agent", risk="low", approval=False, auto=True)

    # Outcome learning — a normally-auto ux fix with a bad track record brakes
    # back to human approval (and off its branch).
    row = {"agent_slug": "frontend-builder", "action": "fix", "target": "pricing"}
    braked = qr.route_queue_row(row, outcomes={"ux_agent:fix": {"clean": 0, "bad": 2}})
    assert braked["approval_required"] is True and braked["auto_executable"] is False, braked
    assert braked["branch"] is None, braked
    assert "reverted" in braked["approval_reason"] or "failed" in braked["approval_reason"], braked

    # A strong clean track record keeps the same task on the auto branch.
    trusted = qr.route_queue_row(row, outcomes={"ux_agent:fix": {"clean": 5, "bad": 0}})
    assert trusted["auto_executable"] is True and trusted["branch"], trusted
    assert trusted["trust"]["score"] == 1.0, trusted

    # Learning never overrides a hard carve-out: a clean record does NOT auto-run
    # a sensitive agent.
    crm = qr.route_queue_row({"agent_slug": "crm_agent", "action": "custom", "target": "x"},
                             outcomes={"crm_agent:custom": {"clean": 99, "bad": 0}})
    assert crm["approval_required"] is True and crm["branch"] is None, crm

    print("queue_router: 13/13 assertions passed")
    return 0


def _today() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


if __name__ == "__main__":
    raise SystemExit(main())
