alter table public.setting_manuals
  add column if not exists applicability jsonb not null default '{}'::jsonb;

comment on column public.setting_manuals.applicability is
  'Extensible applicability rules. V2 supports minPeople and maxPeople; null means unbounded.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'setting_manuals_applicability_object_check'
      and conrelid = 'public.setting_manuals'::regclass
  ) then
    alter table public.setting_manuals
      add constraint setting_manuals_applicability_object_check
      check (jsonb_typeof(applicability) = 'object');
  end if;
end $$;
