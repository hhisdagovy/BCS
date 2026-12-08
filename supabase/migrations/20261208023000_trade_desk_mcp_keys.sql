-- Trade Desk MCP pilot only. Never expose key digests to browser/member roles.
create table if not exists public.bcs_mcp_member_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  scope text not null check (scope = 'signals:read'),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table public.bcs_mcp_member_keys enable row level security;
revoke all on table public.bcs_mcp_member_keys from public, anon, authenticated;
grant select, insert, update on table public.bcs_mcp_member_keys to service_role;
