begin;

create table public.sensei_sessions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  pin text not null unique check (pin ~ '^[0-9]{6}$'),
  mode text not null check (mode in ('self', 'live')),
  deadline timestamptz,
  timed boolean not null,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Keep the persistence capability separate from teacher-visible metadata.
create table public.sensei_room_credentials (
  session_id uuid primary key references public.sensei_sessions(id) on delete cascade,
  credential uuid not null
);

create table public.sensei_attempts (
  id uuid primary key,
  session_id uuid not null references public.sensei_sessions(id) on delete cascade,
  nickname text not null check (length(nickname) between 1 and 40),
  score integer not null,
  possible integer not null,
  elapsed_ms bigint not null,
  completed_at timestamptz not null,
  questions jsonb not null
);

create index sensei_sessions_quiz on public.sensei_sessions(quiz_id);
create index sensei_attempts_session on public.sensei_attempts(session_id);
alter table public.sensei_sessions enable row level security;
alter table public.sensei_room_credentials enable row level security;
alter table public.sensei_attempts enable row level security;
revoke all on public.sensei_sessions, public.sensei_room_credentials, public.sensei_attempts from public, anon, authenticated;
grant select on public.sensei_sessions, public.sensei_attempts to authenticated;
create policy read_own_sessions on public.sensei_sessions for select to authenticated
  using (exists (select 1 from public.quizzes where id = quiz_id));
create policy read_own_attempts on public.sensei_attempts for select to authenticated
  using (exists (select 1 from public.sensei_sessions where id = session_id));

create function public.sensei_create_room(target uuid, room_pin text, room_mode text,
  room_deadline timestamptz, use_timer boolean, secret uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare room_id uuid;
begin
  if not exists (
    select 1 from public.quizzes q join public.profiles p on p.id = q.teacher_id
    where q.id = target and q.status = 'published' and q.teacher_id = auth.uid()
      and p.active_mode = 'teacher' and p.onboarding_completed
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
  ) then
    raise insufficient_privilege;
  end if;
  insert into public.sensei_sessions(quiz_id, pin, mode, deadline, timed)
    values(target, room_pin, room_mode, room_deadline, use_timer)
    returning id into room_id;
  insert into public.sensei_room_credentials values (room_id, secret);
  return room_id;
end;
$$;

create function public.sensei_record_attempts(room_id uuid, secret uuid, attempts jsonb, finished boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sensei_room_credentials
      where session_id = room_id and credential = secret) then
    raise insufficient_privilege;
  end if;
  insert into public.sensei_attempts
    select a.id, room_id, a.nickname, a.score, a.possible, a.elapsed_ms, a.completed_at, a.questions
    from jsonb_to_recordset(attempts) a(id uuid, nickname text, score integer, possible integer,
      elapsed_ms bigint, completed_at timestamptz, questions jsonb)
    on conflict (id) do nothing;
  if finished then
    update public.sensei_sessions set finished_at = coalesce(finished_at, now()) where id = room_id;
  end if;
end;
$$;

revoke all on function public.sensei_create_room(uuid,text,text,timestamptz,boolean,uuid) from public, anon;
grant execute on function public.sensei_create_room(uuid,text,text,timestamptz,boolean,uuid) to authenticated;
revoke all on function public.sensei_record_attempts(uuid,uuid,jsonb,boolean) from public;
grant execute on function public.sensei_record_attempts(uuid,uuid,jsonb,boolean) to anon;

commit;
