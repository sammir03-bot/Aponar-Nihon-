begin;

-- Sensei Hub Phase A (PR 3): assignments (homework), projector mode support
-- and live progress. Projector/live-progress are room state only; the schema
-- change is assignments plus attempt linkage.
--
-- Rollout order: apply this migration BEFORE deploying the updated Worker.
-- The existing six-argument room RPC stays intact. Homework uses a separate
-- entry point and one durable room per assignment, including for retakes.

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
grant select, insert on public.sensei_assignments to authenticated;

-- Teacher-owner only. Students never read this table (no anon grant); they
-- see assignment title/deadline through the room snapshot instead, and
-- answer keys stay in question_answer_keys as before.
create policy read_own_assignments on public.sensei_assignments for select to authenticated
  using (teacher_id = (select auth.uid())
    and exists (select 1 from public.quizzes q where q.id = quiz_id and q.teacher_id = auth.uid()));
create policy create_own_assignments on public.sensei_assignments for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    -- The quizzes policy requires a non-anonymous, onboarded teacher owner.
    and deadline > now()
    and exists (select 1 from public.quizzes
      where id = quiz_id and teacher_id = (select auth.uid()) and status = 'published')
  );
-- A self-paced session can belong to one assignment. Existing sessions keep
-- assignment_id null and behave exactly as before.
alter table public.sensei_sessions
  add column assignment_id uuid references public.sensei_assignments(id) on delete set null;
-- All assignment joins serialize in a single Durable Object. Do not expose
-- an update grant that could change its quiz, deadline or attempt limit.
create unique index sensei_sessions_assignment on public.sensei_sessions(assignment_id)
  where assignment_id is not null;

-- Attempts link back to the assignment and, when the student was signed in,
-- to their account id (verified by the Worker against Supabase Auth).
-- student_id is a plain uuid with no profile FK: a signed-in student who has
-- not finished onboarding must not lose a finished attempt to an FK failure.
alter table public.sensei_attempts
  add column assignment_id uuid references public.sensei_assignments(id) on delete set null,
  add column student_id uuid;
create index sensei_attempts_assignment on public.sensei_attempts(assignment_id);
create index sensei_attempts_student on public.sensei_attempts(student_id);

-- This migration follows sensei_quiz_extras, which creates sensei_private.
-- Reuse the existing teacher and quiz checks and keep the original API intact.
create function sensei_private.create_assignment_room(target uuid, room_pin text,
  use_timer boolean, secret uuid, assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  room_id uuid;
  due timestamptz;
begin
  select a.deadline into due from public.sensei_assignments a
  where a.id = assignment and a.teacher_id = auth.uid() and a.quiz_id = target and a.deadline > now();
  if due is null or not sensei_private.sensei_is_teacher() then
    raise insufficient_privilege;
  end if;
  room_id := public.sensei_create_room(target, room_pin, 'self', due, use_timer, secret);
  update public.sensei_sessions set assignment_id = assignment where id = room_id;
  return room_id;
end;
$$;

create function public.sensei_create_assignment_room(target uuid, room_pin text,
  use_timer boolean, secret uuid, assignment uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select sensei_private.create_assignment_room($1, $2, $3, $4, $5) $$;

revoke all on function sensei_private.create_assignment_room(uuid,text,boolean,uuid,uuid),
  public.sensei_create_assignment_room(uuid,text,boolean,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function sensei_private.create_assignment_room(uuid,text,boolean,uuid,uuid),
  public.sensei_create_assignment_room(uuid,text,boolean,uuid,uuid) to authenticated;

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
  where s.id = room_id
  for update of s; -- serialize count and insert even on simultaneous flushes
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
      session_assignment, case when session_assignment is not null then attempt.student_id end)
    on conflict (id) do nothing;
  end loop;
  if finished then
    update public.sensei_sessions set finished_at = coalesce(finished_at, now()) where id = room_id;
  end if;
end;
$$;

-- Counts and class averages come from the single durable assignment room.
-- No anonymous identity lookup or class statistics RPC is needed.
commit;
