from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; paths=[f['path'] for f in context['files']]; joined='\n'.join(paths).lower()
 if not any('/test' in p.lower() or p.lower().startswith('test') or 'spec.' in p.lower() for p in paths): add(r,issue('testing','high','No test folder or test files detected','repo','No tests increases regression risk.','Add tests for critical production flows.'))
 else: r['ready_items'].append('Test files or folders detected.')
 for flow in ['auth','payment','webhook','alert']:
  if flow not in joined: add(r,issue('testing','high' if flow in ['payment','webhook','alert'] else 'medium',f'Missing {flow} tests','test inventory',f'{flow} behavior is production critical.','Add focused automated coverage.','qa_agent'))
 return r
