from .approval_classifier import classify
def build_tasks(issues):
 tasks=[]
 for n,i in enumerate(issues,1):
  approval,reason=classify(i)
  tasks.append({'task_id':f'PRD-{n:03d}','title':i.get('issue','Production readiness task'),'category':i.get('category','unknown'),'severity':i.get('severity','low'),'evidence':i.get('evidence',''),'why_it_matters':i.get('why_it_matters',''),'recommended_fix':i.get('recommended_fix',''),'owner_agent':i.get('suggested_owner_agent','code_agent'),'approval_required':approval,'approval_reason':reason,'dependencies':[],'expected_output':'Documented fix or implementation patch from owner agent.','verification_method':'Re-run Production Ready check and targeted tests for this category.','status':'pending'})
 return tasks
