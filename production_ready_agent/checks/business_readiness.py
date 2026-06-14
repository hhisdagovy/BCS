from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; paths='\n'.join(f['path'].lower() for f in context['files']); txt='\n'.join(f['text'].lower() for f in context['files'])
 for name,term,sev,owner in [('pricing config','pricing','medium','business_ops_agent'),('checkout flow','checkout','high','business_ops_agent'),('onboarding flow','onboarding','medium','business_ops_agent'),('cancellation/refund flow','refund','medium','business_ops_agent'),('customer support path','support','medium','business_ops_agent'),('terms/privacy pages','privacy','medium','compliance_agent'),('trading/financial disclaimers','disclaimer','critical','compliance_agent')]:
  if term not in paths and term not in txt: add(r,issue('business_readiness',sev,f'Missing {name} hint','business readiness scan',f'{name} is required for production trust/compliance.','Add or document this production readiness item.',owner))
 return r
