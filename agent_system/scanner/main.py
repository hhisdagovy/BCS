from __future__ import annotations
import argparse, json, shutil, sys
from datetime import datetime, timezone
from pathlib import Path
if __package__ in (None,''):
 sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from agent_system.scanner.config import DEFAULT_OUTPUT_DIR,FIX_ORDER
from agent_system.scanner.scanner import scan_repo
from agent_system.scanner.checks import CHECKS
from agent_system.scanner.state import ProductionReadinessState
from agent_system.scanner.report.json_report import write_json
from agent_system.scanner.report.markdown_report import write_markdown
from agent_system.scanner.thinking.thinking_agent import run_thinking_plan

def _score_status(blockers,warnings):
 score=100
 for i in blockers+warnings: score-= {'critical':15,'high':10,'medium':5,'low':2}.get(i.get('severity'),0)
 score=max(0,score)
 status='production_ready' if score>=90 else 'production_ready_with_warnings' if score>=75 else 'not_production_ready' if score>=50 else 'blocked_from_production'
 return score,status

def _missing_files(ctx):
 paths={f['path'] for f in ctx['files']}
 missing=[]
 if not any(path in paths for path in ('README.md','CLAUDE.md','AGENTS.md')): missing.append('project guide (README.md, CLAUDE.md, or AGENTS.md)')
 if '.env.example' not in paths: missing.append('.env.example')
 if 'Node/JavaScript' in ctx['detected_stack'] and 'package.json' not in paths: missing.append('package.json')
 if 'Python' in ctx['detected_stack'] and not any(Path(path).name.startswith('requirements') or Path(path).name=='pyproject.toml' for path in paths): missing.append('Python dependency manifest')
 return missing

def run_production_scan(repo_path: str, output_dir: str, debug: bool=False) -> dict:
 ctx=scan_repo(repo_path,debug); state=ProductionReadinessState(repo_path=ctx['root'],detected_stack=ctx['detected_stack'],files_scanned=ctx['files_scanned'],important_files=ctx['important_files'],recommended_fix_order=FIX_ORDER.copy(),trace_log=ctx['trace_log'])
 state.missing_files=_missing_files(ctx)
 for mod in CHECKS:
  name=mod.__name__.split('.')[-1]; res=mod.run(ctx); state.checks_run.append(name); state.blockers.extend(res.get('blockers',[])); state.warnings.extend(res.get('warnings',[])); state.ready_items.extend(res.get('ready_items',[]))
 state.score,state.overall_status=_score_status(state.blockers,state.warnings)
 suggested={}
 for i in state.blockers+state.warnings: suggested.setdefault(i['suggested_owner_agent'],[]).append(i)
 state.thinking_agent_payload={'overall_status':state.overall_status,'score':state.score,'blockers':state.blockers,'warnings':state.warnings,'recommended_fix_order':state.recommended_fix_order,'suggested_agent_tasks':suggested}
 data=state.to_dict(); data['generated_at']=datetime.now(timezone.utc).isoformat()
 out=Path(output_dir); out.mkdir(parents=True,exist_ok=True); data['json_path']=str(out/'production_ready_report.json'); data['markdown_path']=str(out/'production_ready_report.md')
 write_json(data,data['json_path']); write_markdown(data,data['markdown_path']);
 if debug: print(json.dumps({'scan':data['overall_status'],'score':data['score']},indent=2))
 return data

def _copy_archive(latest:Path, archive:Path):
 archive.mkdir(parents=True,exist_ok=True)
 for name in ['production_ready_report.md','production_ready_report.json','production_fix_plan.md','production_fix_plan.json']:
  src=latest/name
  if src.exists(): shutil.copy2(src, archive/name)

def run_full_readiness_check(repo_path: str, output_dir: str, debug: bool=False, scheduled: bool=False) -> dict:
 requested=Path(output_dir)
 default_data=Path(DEFAULT_OUTPUT_DIR)
 out=(Path(__file__).parent/'data'/'latest') if scheduled and requested.resolve()==default_data.resolve() else requested
 scan=run_production_scan(repo_path,str(out),debug); plan=run_thinking_plan(scan['json_path'],str(out),debug)
 if scheduled:
  archive_root=(Path(__file__).parent/'data'/'archive') if out.name=='latest' and out.parent.resolve()==default_data.resolve() else out.parent/'archive'
  stamp=datetime.now().strftime('%Y-%m-%d_%H-%M-%S'); _copy_archive(out,archive_root/stamp)
 return {'scan':scan,'plan':plan}

def write_github_summary(result:dict,path:str):
 scan=result.get('scan',result); plan=result.get('plan',{})
 blockers=(scan.get('blockers') or [])[:5]
 routing=plan.get('agent_routing') or scan.get('thinking_agent_payload',{}).get('suggested_agent_tasks',{})
 lines=['## Production Readiness Summary','',f"**Status:** {scan.get('overall_status')}",f"**Score:** {scan.get('score')}",'','### Top blockers']+[f"- **{b.get('severity')}** {b.get('issue')} ({b.get('suggested_owner_agent')})" for b in blockers]
 lines += ['', '### Next recommended task', plan.get('suggested_next_task','Run Thinking Agent plan.'), '', '### Agent routing']+[f"- {a}: {len(v)} task(s)" for a,v in routing.items()]
 lines += ['', '### Artifacts', f"- Report JSON: `{scan.get('json_path')}`", f"- Report MD: `{scan.get('markdown_path')}`", f"- Fix plan JSON: `{plan.get('json_path','')}`", f"- Fix plan MD: `{plan.get('markdown_path','')}`"]
 Path(path).parent.mkdir(parents=True,exist_ok=True); Path(path).write_text('\n'.join(lines)+'\n',encoding='utf-8')

def exit_code(status): return {'production_ready':0,'production_ready_with_warnings':1,'not_production_ready':2,'blocked_from_production':3}.get(status,4)

def main(argv=None):
 ap=argparse.ArgumentParser(); ap.add_argument('--repo-path',required=True); ap.add_argument('--output-dir',default=str(DEFAULT_OUTPUT_DIR)); ap.add_argument('--debug',action='store_true'); ap.add_argument('--plan',action='store_true'); ap.add_argument('--report-path'); ap.add_argument('--scheduled',action='store_true'); ap.add_argument('--github-summary',action='store_true'); ap.add_argument('--github-output',default='agent_system/scanner/data/latest/github_summary.md')
 a=ap.parse_args(argv)
 try:
  if a.plan:
   if a.report_path: plan=run_thinking_plan(a.report_path,a.output_dir,a.debug); scan=json.loads(Path(a.report_path).read_text()); result={'scan':scan,'plan':plan}
   else: result=run_full_readiness_check(a.repo_path,a.output_dir,a.debug,a.scheduled)
  else: scan=run_production_scan(a.repo_path,a.output_dir,a.debug); result={'scan':scan}
  if a.github_summary: write_github_summary(result,a.github_output)
  scan=result['scan']; plan=result.get('plan',{})
  if a.scheduled:
   print(f"STATUS: {scan['overall_status']}\nSCORE: {scan['score']}\nCRITICAL: {sum(1 for i in scan['blockers']+scan['warnings'] if i['severity']=='critical')}\nHIGH: {sum(1 for i in scan['blockers']+scan['warnings'] if i['severity']=='high')}\nMEDIUM: {sum(1 for i in scan['blockers']+scan['warnings'] if i['severity']=='medium')}\nLOW: {sum(1 for i in scan['blockers']+scan['warnings'] if i['severity']=='low')}\nREPORT_JSON: {scan.get('json_path')}\nREPORT_MD: {scan.get('markdown_path')}\nFIX_PLAN_JSON: {plan.get('json_path','')}\nFIX_PLAN_MD: {plan.get('markdown_path','')}\nNEXT_AGENT: {plan.get('suggested_next_agent','')}\nNEXT_TASK: {plan.get('suggested_next_task','')}")
  else:
   print(f"overall_status: {scan['overall_status']}\nscore: {scan['score']}\nblockers: {len(scan['blockers'])}\nwarnings: {len(scan['warnings'])}\nreport_json: {scan.get('json_path')}\nreport_md: {scan.get('markdown_path')}")
   if plan: print(f"fix_plan_json: {plan.get('json_path')}\nfix_plan_md: {plan.get('markdown_path')}\nnext recommended action: {plan.get('suggested_next_task')}")
  return exit_code(scan['overall_status']) if a.scheduled else 0
 except Exception as e:
  print(f"ERROR: {e}", file=sys.stderr); return 4
if __name__=='__main__': raise SystemExit(main())
