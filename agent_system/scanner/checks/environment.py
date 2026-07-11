from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; paths={f['path'] for f in context['files']}
 guide='\n'.join(f['text'] for f in context['files'] if f['path'].lower() in {'readme.md','claude.md','agents.md'})
 if '.env.example' not in paths: add(r,issue('environment','high','Missing .env.example','repo root','Operators need documented variables for safe deploys.','Add .env.example with required non-secret values.'))
 else: r['ready_items'].append('.env.example exists.')
 if 'env' not in guide.lower() and 'config' not in guide.lower(): add(r,issue('environment','high','Project guide lacks config/environment guidance','project guide','Misconfigured env values can break production.','Document required env vars and prod/test separation.'))
 return r
