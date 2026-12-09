begin;

-- Existing accounts only need to choose a mode. The new defaults apply to
-- future inserts from the existing Auth trigger and browser fallback.
alter table public.profiles
  add column active_mode text check (active_mode in ('student', 'teacher')),
  add column onboarding_completed boolean not null default true,
  add column onboarding_language_selected boolean not null default true;

alter table public.profiles
  alter column onboarding_completed set default false,
  alter column onboarding_language_selected set default false,
  add constraint profiles_onboarding_language_check
    check (active_mode is null or onboarding_language_selected);

-- The existing policies retain administrator access for the learning dashboard.
create policy profiles_sensei_owner_or_admin
  on public.profiles as restrictive
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

alter table public.profiles enable row level security;

create table public.teacher_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  institution text,
  bio text,
  teaching_experience text,
  verification_status text not null default 'unverified'
);

alter table public.teacher_profiles enable row level security;

create policy teacher_profiles_owner
  on public.teacher_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.teacher_profiles from public, anon, authenticated;
grant select on public.teacher_profiles to authenticated;
grant insert (user_id, institution, bio, teaching_experience),
      update (institution, bio, teaching_experience)
  on public.teacher_profiles to authenticated;

-- The row update locks the profile and makes duplicate submissions harmless.
-- If writing the teacher details fails, completion rolls back with it.
create function public.complete_sensei_onboarding(
  expected_mode text,
  display_name text,
  country text default null,
  jlpt_level text default null,
  profile_bio text default null,
  photo_url text default null,
  teacher_institution text default null,
  teacher_experience text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := (select auth.uid());
begin
  if nullif(btrim(display_name), '') is null then
    raise exception 'Display name is required';
  end if;

  update public.profiles
  set full_name = btrim(display_name),
      nationality = nullif(btrim(country), ''),
      jlpt_target = coalesce(nullif(btrim(jlpt_level), ''), jlpt_target),
      bio = nullif(btrim(profile_bio), ''),
      avatar_url = coalesce(nullif(btrim(photo_url), ''), avatar_url),
      onboarding_completed = true,
      updated_at = now()
  where id = owner_id
    and active_mode = expected_mode
    and onboarding_language_selected
    and not onboarding_completed;

  if not found then
    return;
  end if;

  if expected_mode = 'teacher' then
    insert into public.teacher_profiles (user_id, institution, bio, teaching_experience)
    values (owner_id, nullif(btrim(teacher_institution), ''), nullif(btrim(profile_bio), ''),
            nullif(btrim(teacher_experience), ''))
    on conflict (user_id) do update
    set institution = excluded.institution,
        bio = excluded.bio,
        teaching_experience = excluded.teaching_experience;
  end if;
end;
$$;

revoke execute on function public.complete_sensei_onboarding(text, text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.complete_sensei_onboarding(text, text, text, text, text, text, text, text)
  to authenticated;

commit;
