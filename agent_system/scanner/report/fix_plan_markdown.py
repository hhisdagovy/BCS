from pathlib import Path
def write_fix_plan_markdown(data:dict,path:str):
 lines=["# Production Fix Plan", "", "## Executive summary", f"Status: **{data['overall_status']}**", f"Readiness score: **{data['score']}**", f"Total tasks: **{data['total_tasks']}**", "", "## Current production status", data['overall_status'], "", "## Production blockers"]
 lines += [f"- **{i.get('severity')}** {i.get('issue')} — {i.get('evidence')}" for i in data.get('production_blockers',[])] or ['- None.']
 lines += ["", "## Recommended fix order"] + [f"{idx+1}. {t['title']} ({t['owner_agent']})" for idx,t in enumerate(data.get('tasks',[]))]
 lines += ["", "## Agent task routing"] + [f"- **{a}**: {', '.join(ids)}" for a,ids in data.get('agent_routing',{}).items()]
 lines += ["", "## Human approval required"] + [f"- {t['task_id']}: {t['title']} — {t['approval_reason']}" for t in data.get('approval_required_tasks',[])]
 lines += ["", "## Next best task", data.get('suggested_next_task') or 'None', "", "## Verification plan", "- Run the Production Ready scan again after fixes and compare score/status.", "", "## Re-run instructions", f"`{data.get('rerun_command')}`"]
 Path(path).parent.mkdir(parents=True,exist_ok=True); Path(path).write_text('\n'.join(lines)+'\n',encoding='utf-8'); return path
