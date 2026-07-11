# Production Ready Agent

A deterministic, read-only production readiness inspector for codebases. It does not edit application code, deploy, or call external APIs.

When the scanned repository identifies itself as Blue Chip Signals in `CLAUDE.md`,
the scanner also runs BCS-specific safety invariants for proof, entitlements,
premium signals, Telegram joins, internal mailers, queue routing, and Pages packaging.

## How the agents work

Stage 1, **Production Ready Agent**, scans a target repo and writes `production_ready_report.md` and `production_ready_report.json`.
Stage 2, **Thinking Agent**, reads the JSON report and turns findings into prioritized execution tasks for future specialized agents.

## Install

```bash
cd agent_system.scanner
python -m pip install -r requirements.txt
```

## CLI examples

```bash
python main.py --repo-path /path/to/repo
python main.py --repo-path /path/to/repo --output-dir ./reports
python main.py --repo-path /path/to/repo --debug
python main.py --repo-path /path/to/repo --plan
python main.py --repo-path /path/to/repo --report-path ./data/production_ready_report.json --plan
python main.py --repo-path . --plan --scheduled --github-summary
```

Scheduled runs write latest reports to `agent_system/scanner/data/latest/` and timestamped copies to `agent_system/scanner/data/archive/YYYY-MM-DD_HH-MM-SS/`.

## Callable functions for Codex skills

```python
run_production_scan(repo_path: str, output_dir: str, debug: bool = False) -> dict
run_thinking_plan(report_path: str, output_dir: str, debug: bool = False) -> dict
run_full_readiness_check(repo_path: str, output_dir: str, debug: bool = False, scheduled: bool = False) -> dict
```

These functions accept plain arguments, return JSON-serializable dictionaries, do not require user input, and do not modify the scanned repo.

## Output files

- `production_ready_report.md`
- `production_ready_report.json`
- `production_fix_plan.md`
- `production_fix_plan.json`
- Optional GitHub comment summary markdown.

## Scoring model

The scan starts at 100. Critical issues subtract 15, high issues subtract 10, medium warnings subtract 5, and low warnings subtract 2. Status bands are:

- 90-100: `production_ready`
- 75-89: `production_ready_with_warnings`
- 50-74: `not_production_ready`
- Below 50: `blocked_from_production`

## Limitations

Checks are deterministic heuristics. They can produce false positives or miss issues that require runtime context, credentials, traffic, or expert review. No LLM reviewer is included yet.

## Stage 3 roadmap

- Generate dispatch packets per specialized agent.
- Allow human approval workflow.
- Add optional LLM reviewer.
- Add GitHub PR comment mode.
- Add repo-specific check profiles.
- Add re-run comparison between previous and current reports.
