import json, tempfile
from pathlib import Path
from production_ready_agent import run_production_scan, run_thinking_plan, run_full_readiness_check

def make_repo():
 d=Path(tempfile.mkdtemp()); (d/'README.md').write_text('demo config env',encoding='utf-8'); return d

def test_scan_only():
 r=make_repo(); out=r/'out'; data=run_production_scan(str(r),str(out)); assert (out/'production_ready_report.json').exists(); assert 'score' in data

def test_plan_existing_report():
 r=make_repo(); out=r/'out'; scan=run_production_scan(str(r),str(out)); plan=run_thinking_plan(scan['json_path'],str(out)); assert plan['total_tasks']>=0

def test_full_scheduled():
 r=make_repo(); data=run_full_readiness_check(str(r),str(r/'ignored'),scheduled=True); assert 'scan' in data and 'plan' in data

def test_missing_repo_path():
 try: run_production_scan('/no/such/repo','/tmp/out')
 except FileNotFoundError: return
 raise AssertionError('expected FileNotFoundError')

def test_invalid_report_path():
 try: run_thinking_plan('/no/such/report.json','/tmp/out')
 except FileNotFoundError: return
 raise AssertionError('expected FileNotFoundError')

def test_empty_repo():
 r=Path(tempfile.mkdtemp()); data=run_production_scan(str(r),str(r/'out')); assert data['files_scanned']==0
