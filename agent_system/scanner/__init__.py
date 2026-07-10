def run_production_scan(*args,**kwargs):
 from .main import run_production_scan as run
 return run(*args,**kwargs)

def run_full_readiness_check(*args,**kwargs):
 from .main import run_full_readiness_check as run
 return run(*args,**kwargs)

def run_thinking_plan(*args,**kwargs):
 from .thinking.thinking_agent import run_thinking_plan as run
 return run(*args,**kwargs)

__all__=['run_production_scan','run_thinking_plan','run_full_readiness_check']
