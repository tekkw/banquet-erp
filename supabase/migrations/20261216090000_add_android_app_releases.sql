-- Android application release registry and private APK storage.
-- The current ERP uses a local-login model. Production release metadata/downloads
-- remain readable with the existing anon client; test releases require Supabase Auth.

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null default 'android',
  package_name text not null,
  version_code bigint not null,
  version_name text not null,
  engine_version text not null,
  git_commit text not null,
  release_notes text not null default '',
  apk_storage_path text not null,
  apk_size bigint not null,
  apk_sha256 text not null,
  signing_certificate_sha256 text not null,
  min_android_sdk integer not null default 23,
  release_channel text not null default 'production',
  status text not null default 'DRAFT',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint app_releases_platform_check check (platform = 'android'),
  constraint app_releases_package_check check (package_name ~ '^[a-zA-Z][a-zA-Z0-9_.]+$'),
  constraint app_releases_version_code_check check (version_code > 0),
  constraint app_releases_apk_size_check check (apk_size > 0),
  constraint app_releases_sha256_check check (apk_sha256 ~ '^[0-9a-f]{64}$'),
  constraint app_releases_signer_check check (signing_certificate_sha256 ~ '^[0-9a-f]{64}$'),
  constraint app_releases_channel_check check (release_channel in ('production','test')),
  constraint app_releases_status_check check (status in ('DRAFT','PUBLISHED','INACTIVE')),
  constraint app_releases_published_at_check check (status <> 'PUBLISHED' or published_at is not null),
  constraint app_releases_version_unique unique (platform, package_name, release_channel, version_code),
  constraint app_releases_storage_path_unique unique (apk_storage_path)
);

create index if not exists app_releases_latest_idx
  on public.app_releases(platform, package_name, release_channel, status, version_code desc);

alter table public.app_releases enable row level security;

drop policy if exists "production app releases read" on public.app_releases;
create policy "production app releases read" on public.app_releases
for select to anon, authenticated
using (status = 'PUBLISHED' and release_channel = 'production');

drop policy if exists "entitled test app releases read" on public.app_releases;
create policy "entitled test app releases read" on public.app_releases
for select to authenticated
using (
  status = 'PUBLISHED' and release_channel = 'test'
  and coalesce(auth.jwt() -> 'app_metadata' ->> 'android_release_channel', '') = 'test'
);

drop policy if exists "app release administrators write" on public.app_releases;
create policy "app release administrators write" on public.app_releases
for all to authenticated
using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin','release_admin'))
with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin','release_admin'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-releases', 'app-releases', false, 536870912,
  array['application/vnd.android.package-archive','application/octet-stream'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "production app release apk read" on storage.objects;
create policy "production app release apk read" on storage.objects
for select to anon, authenticated
using (
  bucket_id = 'app-releases' and exists (
    select 1 from public.app_releases r
    where r.apk_storage_path = name and r.status = 'PUBLISHED' and r.release_channel = 'production'
  )
);

drop policy if exists "entitled test app release apk read" on storage.objects;
create policy "entitled test app release apk read" on storage.objects
for select to authenticated
using (
  bucket_id = 'app-releases'
  and coalesce(auth.jwt() -> 'app_metadata' ->> 'android_release_channel', '') = 'test'
  and exists (
    select 1 from public.app_releases r
    where r.apk_storage_path = name and r.status = 'PUBLISHED' and r.release_channel = 'test'
  )
);

-- Upload and release activation are intentionally service-role/deployment-script only.
comment on table public.app_releases is 'Immutable Android APK release metadata; service role publishes after all artifact checks pass.';
