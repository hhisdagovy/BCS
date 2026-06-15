from __future__ import annotations
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List

@dataclass
class Issue:
    category: str
    severity: str
    issue: str
    evidence: str
    why_it_matters: str
    recommended_fix: str
    suggested_owner_agent: str

@dataclass
class Task:
    task_id: str
    title: str
    category: str
    severity: str
    evidence: str
    why_it_matters: str
    recommended_fix: str
    owner_agent: str
    approval_required: bool
    approval_reason: str
    dependencies: List[str]
    expected_output: str
    verification_method: str
    status: str = "pending"

@dataclass
class ProductionReadinessState:
    repo_path: str
    detected_stack: List[str] = field(default_factory=list)
    files_scanned: int = 0
    important_files: List[str] = field(default_factory=list)
    missing_files: List[str] = field(default_factory=list)
    checks_run: List[str] = field(default_factory=list)
    blockers: List[Dict[str, Any]] = field(default_factory=list)
    warnings: List[Dict[str, Any]] = field(default_factory=list)
    ready_items: List[str] = field(default_factory=list)
    score: int = 100
    overall_status: str = "production_ready"
    recommended_fix_order: List[str] = field(default_factory=list)
    thinking_agent_payload: Dict[str, Any] = field(default_factory=dict)
    trace_log: List[str] = field(default_factory=list)
    def to_dict(self) -> Dict[str, Any]: return asdict(self)

@dataclass
class ProductionFixPlanState:
    source_report_path: str
    generated_at: str
    overall_status: str
    score: int
    total_tasks: int
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    production_blockers: List[Dict[str, Any]]
    tasks: List[Dict[str, Any]]
    agent_routing: Dict[str, List[str]]
    approval_required_tasks: List[Dict[str, Any]]
    suggested_next_agent: str
    suggested_next_task: str
    rerun_command: str
    trace_log: List[str] = field(default_factory=list)
    def to_dict(self) -> Dict[str, Any]: return asdict(self)
