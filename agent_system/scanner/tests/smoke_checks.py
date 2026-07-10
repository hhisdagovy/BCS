import tempfile
from pathlib import Path

from agent_system.scanner import run_production_scan, run_thinking_plan, run_full_readiness_check


def make_repo():
 d=Path(tempfile.mkdtemp())
 (d/'README.md').write_text('demo config env rollback',encoding='utf-8')
 return d


def test_scan_only():
 r=make_repo(); out=r/'out'; data=run_production_scan(str(r),str(out))
 assert (out/'production_ready_report.json').exists(); assert 'score' in data


def test_plan_existing_report():
 r=make_repo(); out=r/'out'; scan=run_production_scan(str(r),str(out)); plan=run_thinking_plan(scan['json_path'],str(out))
 assert plan['total_tasks']>=0


def test_full_scheduled_honors_output_dir():
 r=make_repo(); out=r/'latest'
 canonical=Path(__file__).resolve().parents[1]/'data'/'latest'/'production_ready_report.json'
 before=canonical.read_bytes() if canonical.exists() else None
 data=run_full_readiness_check(str(r),str(out),scheduled=True)
 assert data['scan']['json_path']==str(out/'production_ready_report.json')
 assert (out/'production_fix_plan.json').exists()
 assert any((r/'archive').glob('*/production_ready_report.json'))
 after=canonical.read_bytes() if canonical.exists() else None
 assert after==before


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


def test_static_supabase_fixture_avoids_known_false_positives():
 r=make_repo()
 (r/'.env.example').write_text('API_KEY=\nSECOND_API_KEY=replace-me\n',encoding='utf-8')
 (r/'package.json').write_text('{"scripts":{"serve":"python -m http.server"}}',encoding='utf-8')
 (r/'index.html').write_text('<!doctype html><meta name="viewport" content="width=device-width"><p>loading error no results required validate</p>',encoding='utf-8')
 (r/'assets/js/pages').mkdir(parents=True)
 (r/'assets/js/pages/admin.js').write_text('export function renderPanel() {}',encoding='utf-8')
 (r/'supabase/functions/demo').mkdir(parents=True)
 (r/'supabase/functions/demo/index.ts').write_text('const CORS={"Access-Control-Allow-Origin":"*"};',encoding='utf-8')
 (r/'supabase/migrations').mkdir(parents=True)
 (r/'supabase/migrations/001.sql').write_text('alter table demo enable row level security;',encoding='utf-8')
 (r/'tests').mkdir()
 (r/'tests/telegram_test.ts').write_text('// auth stripe checkout webhook telegram signal tests',encoding='utf-8')
 data=run_production_scan(str(r),str(r/'out'))
 issues=[item['issue'] for item in data['blockers']+data['warnings']]
 for false_positive in ('Possible hardcoded secret','Admin entrypoint without obvious role check','Credentialed CORS wildcard','Missing build script','Missing start script','Missing alert tests'):
  assert false_positive not in issues, (false_positive,issues)


def test_real_secret_literal_is_flagged():
 r=make_repo()
 (r/'.env.example').write_text('API_KEY=\n',encoding='utf-8')
 (r/'app.js').write_text('const api_key = "Abcdef12345678901234567890";',encoding='utf-8')
 data=run_production_scan(str(r),str(r/'out'))
 assert any(item['issue']=='Possible hardcoded secret' for item in data['blockers'])


def test_static_pages_do_not_imply_next_or_fastapi():
 r=make_repo()
 (r/'package.json').write_text('{"scripts":{"serve":"python -m http.server"}}',encoding='utf-8')
 (r/'pages/guides').mkdir(parents=True)
 (r/'pages/guides/a.html').write_text('<p>FastAPI comparison</p>',encoding='utf-8')
 data=run_production_scan(str(r),str(r/'out'))
 assert 'Next.js' not in data['detected_stack']
 assert 'FastAPI' not in data['detected_stack']


def test_bcs_profile_flags_known_product_invariants():
 r=make_repo()
 (r/'CLAUDE.md').write_text('# Blue Chip Signals',encoding='utf-8')
 (r/'.github/workflows').mkdir(parents=True)
 (r/'.github/workflows/deploy.yml').write_text('run: rsync -av ./ _site/',encoding='utf-8')
 (r/'assets/js/pages').mkdir(parents=True)
 (r/'assets/js/pages/index-app.js').write_text('const FALLBACK = []; return { rows: FALLBACK }; const KNOWN_FLOOR = 713;',encoding='utf-8')
 (r/'assets/js/pages/track-record-app.js').write_text('const KNOWN_FLOOR = 713;',encoding='utf-8')
 (r/'agent_system/controller').mkdir(parents=True)
 (r/'agent_system/controller/queue_router.py').write_text('resolved_known = True\nrisk = _risk_for(action, canonical)\n',encoding='utf-8')
 data=run_production_scan(str(r),str(r/'out'))
 issues={item['issue'] for item in data['blockers']}
 assert 'Pages artifact copies the repository root' in issues
 assert 'Public proof falls back to curated trades' in issues
 assert 'Live signal totals have a hardcoded floor' in issues
 assert 'Queue router auto-runs unresolved work' in issues


if __name__=='__main__':
 tests=[value for name,value in sorted(globals().items()) if name.startswith('test_') and callable(value)]
 for test in tests: test()
 print(f'scanner smoke: {len(tests)}/{len(tests)} passed')
