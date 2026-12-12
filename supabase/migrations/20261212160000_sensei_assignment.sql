begin;

-- Sensei Hub Phase A (PR 3): assignments (homework), projector mode support
-- and live progress. Projector/live-progress are room state only; the schema
-- change is assignments plus attempt linkage.
--
-- Rollout order: apply this migration BEFORE deploying the updated Worker.
-- The old Worker keeps working after it (sensei_create_room gains a defaulted
-- parameter and sensei_record_attempts ignores unknown attempt fields), but
-- the new Worker calls sensei_assignment_attempt_count /
-- sensei_assignment_average for assignment rooms, which only exist here.

create table public.sensei_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  deadline timestamptz not null,
  max_attempts integer check (max_attempts is null or max_attempts between 1 and 100),
  show_answers_after boolean not null default false,
  created_at timestamptz not null default now()
);

create index sensei_assignments_quiz on public.sensei_assignments(quiz_id);
create index sensei_assignments_teacher on public.sensei_assignments(teacher_id);

alter table public.sensei_assignments enable row level security;
revoke all on public.sensei_assignments from public, anon, authenticated;
grant select, insert, update, delete on public.sensei_assignments to authenticated;

-- Teacher-owner only. Students never read this table (no anon grant); they
-- see assignment title/deadline through the room snapshot instead, and
-- answer keys stay in question_answer_keys as before.
create policy read_own_assignments on public.sensei_assignments for select to authenticated
  using (teacher_id = (select auth.uid()));
create policy create_own_assignments on public.sensei_assignments for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.sensei_is_teacher()
    and deadline > now()
    and exists (select 1 from public.quizzes
      where id = quiz_id and teacher_id = (select auth.uid()) and status = 'published')
  );
create policy update_own_assignments on public.sensei_assignments for update to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));
create policy delete_own_assignments on public.sensei_assignments for delete to authenticated
  using (teacher_id = (select auth.uid()));

-- A self-paced session can belong to one assignment. Existing sessions keep
-- assignment_id null and behave exactly as before.
alter table public.sensei_sessions
  add column assignment_id uuid references public.sensei_assignments(id) on delete set null;
create index sensei_sessions_assignment on public.sensei_sessions(assignment_id);

-- Attempts link back to the assignment and, when the student was signed in,
-- to their account id (verified by the Worker against Supabase Auth).
-- student_id is a plain uuid with no profile FK: a signed-in student who has
-- not finished onboarding must not lose a finished attempt to an FK failure.
alter table public.sensei_attempts
  add column assignment_id uuid references public.sensei_assignments(id) on delete set null,
  add column student_id uuid;
create index sensei_attempts_assignment on public.sensei_attempts(assignment_id);
create index sensei_attempts_student on public.sensei_attempts(student_id);

-- Room creation now optionally carries an assignment. The assignment must
-- belong to the calling teacher, match the quiz, and still be open; the
-- session deadline is taken from the assignment, never from the client.
-- The extra parameter has a default so the previous Worker (which does not
-- send it) keeps working unchanged.
drop function public.sensei_create_room(uuid,text,text,timestamptz,boolean,uuid);
create function public.sensei_create_room(target uuid, room_pin text, room_mode text,
  room_deadline timestamptz, use_timer boolean, secret uuid, assignment uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare room_id uuid;
declare assignment_deadline timestamptz;
begin
  if not exists (
    select 1 from public.quizzes q join public.profiles p on p.id = q.teacher_id
    where q.id = target and q.status = 'published' and q.teacher_id = auth.uid()
      and p.active_mode = 'teacher' and p.onboarding_completed
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
  ) then
    raise insufficient_privilege;
  end if;
  if assignment is not null then
    if room_mode <> 'self' then
      raise insufficient_privilege;
    end if;
    select a.deadline into assignment_deadline
    from public.sensei_assignments a
    where a.id = assignment and a.quiz_id = target and a.teacher_id = auth.uid()
      and a.deadline > now();
    if assignment_deadline is null then
      raise insufficient_privilege;
    end if;
    room_deadline := assignment_deadline;
  end if;
  insert into public.sensei_sessions(quiz_id, pin, mode, deadline, timed, assignment_id)
    values(target, room_pin, room_mode, room_deadline, use_timer, assignment)
    returning id into room_id;
  insert into public.sensei_room_credentials values (room_id, secret);
  return room_id;
end;
$$;

revoke all on function public.sensei_create_room(uuid,text,text,timestamptz,boolean,uuid,uuid) from public, anon;
grant execute on function public.sensei_create_room(uuid,text,text,timestamptz,boolean,uuid,uuid) to authenticated;

-- Attempt persistence: assignment_id is taken from the session row (never
-- trusted from the payload), student_id comes from the Worker's verified
-- identity, and max_attempts is enforced again here so parallel sessions
-- cannot record more attempts than the teacher allowed. Identity is the
-- signed-in student id when present, otherwise the nickname (soft check:
-- changing nickname bypasses it, by design for guests).
create or replace function public.sensei_record_attempts(room_id uuid, secret uuid, attempts jsonb, finished boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  session_assignment uuid;
  attempt_limit integer;
  attempt record;
  used integer;
begin
  if not exists (select 1 from public.sensei_room_credentials
      where session_id = room_id and credential = secret) then
    raise insufficient_privilege;
  end if;
  select s.assignment_id, a.max_attempts into session_assignment, attempt_limit
  from public.sensei_sessions s
  left join public.sensei_assignments a on a.id = s.assignment_id
  where s.id = room_id;
  for attempt in
    select * from jsonb_to_recordset(attempts) a(id uuid, nickname text, score integer,
      possible integer, elapsed_ms bigint, completed_at timestamptz, questions jsonb,
      student_id uuid)
  loop
    if session_assignment is not null and attempt_limit is not null
        and not exists (select 1 from public.sensei_attempts where id = attempt.id) then
      select count(*) into used from public.sensei_attempts
      where assignment_id = session_assignment
        and case when attempt.student_id is not null
          then student_id = attempt.student_id
          else student_id is null and lower(nickname) = lower(attempt.nickname) end;
      if used >= attempt_limit then
        continue;
      end if;
    end if;
    insert into public.sensei_attempts
      (id, session_id, nickname, score, possible, elapsed_ms, completed_at, questions,
       assignment_id, student_id)
    values (attempt.id, room_id, attempt.nickname, attempt.score, attempt.possible,
      attempt.elapsed_ms, attempt.completed_at, attempt.questions,
      session_assignment, attempt.student_id)
    on conflict (id) do nothing;
  end loop;
  if finished then
    update public.sensei_sessions set finished_at = coalesce(finished_at, now()) where id = room_id;
  end if;
end;
$$;

-- How many attempts an identity has already used on an assignment. Called by
-- the Worker at join time (publishable key, no user session), so it is
-- security definer and returns only a count: no scores, no keys, no rows.
create function public.sensei_assignment_attempt_count(
  target_assignment uuid, target_student uuid, target_nickname text)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.sensei_attempts
  where assignment_id = target_assignment
    and case when target_student is not null
      then student_id = target_student
      else student_id is null
        and lower(nickname) = lower(left(coalesce(target_nickname, ''), 40)) end;
$$;

-- Class average for the student report card: aggregate only.
create function public.sensei_assignment_average(target_assignment uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'count', count(*),
    'percent', case when count(*) = 0 then null
      else avg(score::double precision / possible) end)
  from public.sensei_attempts
  where assignment_id = target_assignment and possible > 0;
$$;

revoke all on function public.sensei_assignment_attempt_count(uuid,uuid,text) from public;
revoke all on function public.sensei_assignment_average(uuid) from public;
grant execute on function public.sensei_assignment_attempt_count(uuid,uuid,text) to anon, authenticated;
grant execute on function public.sensei_assignment_average(uuid) to anon, authenticated;

commit;
