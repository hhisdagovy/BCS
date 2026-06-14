def classify(issue):
 cat=issue.get('category',''); sev=issue.get('severity',''); text=(issue.get('issue','')+' '+issue.get('recommended_fix','')).lower()
 triggers=['security','auth','deploy','database','rls','payment','customer data','trading','alert','pricing','legal','disclaimer']
 need=sev=='critical' or any(t in cat.lower() or t in text for t in triggers)
 reason='Required for critical/security/production/customer/legal risk.' if need else ''
 return need, reason
