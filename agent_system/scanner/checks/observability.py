from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; alltxt='\n'.join(f['text'].lower() for f in context['files'])
 for name,terms in {'structured logging':['logger','logging','console.error'],'health check':['health','/health'],'monitoring hooks':['sentry','monitor','alert'],'trace IDs':['trace_id','request_id','correlation']}.items():
  if not any(t in alltxt for t in terms): add(r,issue('observability','medium',f'Missing {name} hint','repo scan','Production incidents need observability.','Add or document observability coverage.'))
 return r
