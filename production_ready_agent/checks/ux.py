from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; txt='\n'.join(f['text'].lower() for f in context['files'] if f['suffix'] in {'.html','.js','.ts','.tsx','.jsx','.css'})
 for item,terms in {'loading states':['loading','spinner'],'empty states':['empty state','no results','nothing yet'],'error states':['error','try again'],'form validation':['required','validate'],'mobile responsiveness':['@media','viewport']}.items():
  if not any(t in txt for t in terms): add(r,issue('ux','medium',f'Missing {item} hints','frontend scan','User-facing flows need resilient UI states.','Add or verify UX states.'))
 return r
