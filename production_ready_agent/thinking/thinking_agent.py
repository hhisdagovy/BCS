import json
from datetime import datetime, timezone
from pathlib import Path
from .priority_rules import sort_issues
from .task_builder import build_tasks
from ..state import ProductionFixPlanState
from ..report.fix_plan_json import write_json
from ..report.fix_plan_markdown import write_fix_plan_markdown

def run_thinking_plan(report_path: str, output_dir: str, debug: bool=False) -> dict:
 p=Path(report_path)
 if not p.exists(): raise FileNotFoundError(f'Invalid report path: {report_path}')
 report=json.loads(p.read_text(encoding='utf-8'))
 for k in ['overall_status','score','blockers','warnings','recommended_fix_order']:
  if k not in report: raise ValueError(f'Invalid report missing field: {k}')
 issues=sort_issues(report.get('blockers',[])+report.get('warnings',[])); tasks=build_tasks(issues)
 routing={}
 for t in tasks: routing.setdefault(t['owner_agent'],[]).append(t['task_id'])
 counts={s:sum(1 for t in tasks if t['severity']==s) for s in ['critical','high','medium','low']}
 next_task=tasks[0] if tasks else {}
 out=Path(output_dir); out.mkdir(parents=True,exist_ok=True)
 state=ProductionFixPlanState(str(p),datetime.now(timezone.utc).isoformat(),report['overall_status'],int(report['score']),len(tasks),counts['critical'],counts['high'],counts['medium'],counts['low'],report.get('blockers',[]),tasks,routing,[t for t in tasks if t['approval_required']],next_task.get('owner_agent',''),next_task.get('title',''),f"python main.py --repo-path {report.get('repo_path','.')} --plan", ['thinking plan generated'] if debug else [])
 data=state.to_dict(); data['json_path']=str(out/'production_fix_plan.json'); data['markdown_path']=str(out/'production_fix_plan.md')
 write_json(data,data['json_path']); write_fix_plan_markdown(data,data['markdown_path']); return data
