-- Profile ownership policies allow authenticated users to save their own profiles.
-- Keep the role used by admin RLS under server control.
create function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.role is distinct from 'student' then
        raise exception 'Profile role is managed by the server' using errcode = '42501';
      end if;
    elsif new.role is distinct from old.role then
      raise exception 'Profile role is managed by the server' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_profile_role() from public, anon, authenticated;

create trigger protect_profile_role
before insert or update of role on public.profiles
for each row execute function public.protect_profile_role();

-- An Auth insert happens once per account, including OAuth and unconfirmed email signups.
create function auth.record_learning_signup()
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

revoke execute on function auth.record_learning_signup() from public, anon, authenticated;

create trigger record_learning_signup
after insert on auth.users
for each row execute function auth.record_learning_signup();
