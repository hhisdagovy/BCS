from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; paths=[f['path'] for f in context['files']]; text='\n'.join(f['text'] for f in context['files'] if f['path'].startswith('supabase/'))
 if any(p.startswith('supabase/migrations/') for p in paths): r['ready_items'].append('Supabase migrations detected.')
 elif any('supabase' in p.lower() for p in paths): add(r,issue('database','high','Supabase used without migrations detected','supabase inventory','Missing migrations makes schema drift likely.','Add migration tracking.'))
 if 'supabase' in '\n'.join(paths).lower() and 'row level security' not in text.lower() and 'enable row level security' not in text.lower(): add(r,issue('database','critical','No obvious Supabase RLS policy hints','supabase files','Missing RLS can expose customer data.','Verify and document RLS policies.'))
 if not any('backup' in f['text'].lower() or 'restore' in f['text'].lower() for f in context['files'] if f['path'].lower().endswith('.md')): add(r,issue('database','medium','No backup/restore notes detected','docs','Recovery requires documented backups.','Document database backup and restore procedures.'))
 return r
