-- Preserve the existing role-update trigger and constrain browser-created profiles.
create policy profiles_insert_student_role
on public.profiles as restrictive
for insert to anon, authenticated
with check (role = 'student');

-- The existing Auth signup trigger creates a profile for email and OAuth accounts.
-- The first profile insert emits the signup event in the same transaction.
create function public.record_learning_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_events (user_id, event_type, created_at, metadata)
  values (new.id, 'signup', new.created_at, '{"tracking_version":1}'::jsonb);
  return new;
exception when others then
  -- Preserve registration if analytics writes are temporarily unavailable.
  raise warning 'Signup activity write failed (SQLSTATE %)', sqlstate;
  return new;
end;
$$;

revoke execute on function public.record_learning_signup() from public, anon, authenticated;

create trigger record_learning_signup
after insert on public.profiles
for each row execute function public.record_learning_signup();
