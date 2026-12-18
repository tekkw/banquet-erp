create table if not exists public.app_release_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  note text not null default '',
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists public.app_release_access_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  package_name text not null,
  device_label text not null default '',
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.app_release_testers enable row level security;
alter table public.app_release_access_requests enable row level security;
create policy "tester reads own entitlement" on public.app_release_testers for select to authenticated using (user_id = auth.uid());
create policy "device reads own access request" on public.app_release_access_requests for select to authenticated using (user_id = auth.uid());
create policy "device creates own access request" on public.app_release_access_requests for insert to authenticated with check (user_id = auth.uid() and status = 'PENDING');
create policy "device refreshes pending access request" on public.app_release_access_requests for update to authenticated using (user_id = auth.uid() and status = 'PENDING') with check (user_id = auth.uid() and status = 'PENDING');
drop policy if exists "entitled test app releases read" on public.app_releases;
create policy "entitled test app releases read" on public.app_releases for select to authenticated using (status = 'PUBLISHED' and release_channel = 'test' and exists (select 1 from public.app_release_testers t where t.user_id = auth.uid() and t.enabled));
drop policy if exists "entitled test app release apk read" on storage.objects;
create policy "entitled test app release apk read" on storage.objects for select to authenticated using (bucket_id = 'app-releases' and exists (select 1 from public.app_release_testers t where t.user_id = auth.uid() and t.enabled) and exists (select 1 from public.app_releases r where r.apk_storage_path = name and r.status = 'PUBLISHED' and r.release_channel = 'test'));
