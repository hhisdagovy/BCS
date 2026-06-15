ORDER={'critical':0,'high':1,'medium':2,'low':3}
def sort_issues(items): return sorted(items,key=lambda i:(ORDER.get(i.get('severity','low'),9), i.get('category',''), i.get('issue','')))
