from pathlib import PurePosixPath

from ._helpers import issue,add

FLOW_TERMS={
 'auth':('auth','login','member'),
 'payment':('payment','stripe','checkout'),
 'webhook':('webhook',),
 'alert':('alert','signal','telegram'),
}

def _is_test(path):
 p=path.lower(); name=PurePosixPath(p).name
 return '/tests/' in p or name.startswith('test') or 'spec.' in name or name.endswith('_test.ts')

def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 tests=[f for f in context['files'] if _is_test(f['path'])]
 if not tests:
  add(r,issue('testing','high','No test folder or test files detected','repo','No tests increases regression risk.','Add tests for critical production flows.'))
  return r
 r['ready_items'].append(f'Test inventory detected ({len(tests)} files).')
 evidence='\n'.join(f"{f['path']}\n{f['text']}" for f in tests).lower()
 for flow,terms in FLOW_TERMS.items():
  if not any(term in evidence for term in terms):
   severity='high' if flow in {'payment','webhook','alert'} else 'medium'
   add(r,issue('testing',severity,f'Missing {flow} tests','test inventory',f'{flow} behavior is production critical.','Add focused automated coverage.','qa_agent'))
 return r
