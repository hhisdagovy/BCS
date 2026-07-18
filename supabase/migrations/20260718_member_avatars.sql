-- Member profile avatars (nav + account settings)
-- Public bucket; each user can only write under {auth.uid()}/...

insert into storage.buckets (id, name, public)
values ('member-avatars', 'member-avatars', true)
on conflict (id) do update
set public = excluded.public;

drop policy if exists member_avatars_public_read on storage.objects;
create policy member_avatars_public_read
on storage.objects
for select
to public
using (bucket_id = 'member-avatars');

drop policy if exists member_avatars_authenticated_insert on storage.objects;
create policy member_avatars_authenticated_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'member-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists member_avatars_authenticated_update on storage.objects;
create policy member_avatars_authenticated_update
on storage.objects
for update
to authenticated
using (
  bucket_id = 'member-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'member-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists member_avatars_authenticated_delete on storage.objects;
create policy member_avatars_authenticated_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'member-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);
