begin;

-- Sensei Hub Phase A (PR 2): image questions + teacher-to-teacher quiz sharing.
-- media_path stores an https image URL only (no storage bucket needed).
alter table public.quiz_questions
  add constraint quiz_questions_media_https check (
    media_path is null
    or (length(media_path) <= 2048 and media_path ~ '^https://[^[:space:]]+$'));

-- A share snapshot contains answer keys, so the table itself is never readable
-- through the API: RLS is on, no grants, and only the security-definer RPCs
-- below touch it. Creating a share requires owning the quiz; importing
-- requires a signed-in teacher account plus the code.
create schema sensei_private;
revoke all on schema sensei_private from public, anon, authenticated, service_role;
grant usage on schema sensei_private to authenticated;

create table sensei_private.quiz_shares (
  code text primary key check (code ~ '^[0-9A-F]{20}$'),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

alter table sensei_private.quiz_shares enable row level security;
revoke all on sensei_private.quiz_shares from public, anon, authenticated, service_role;

create or replace function sensei_private.sensei_is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false)
    and exists (select 1 from public.profiles
      where id = (select auth.uid()) and active_mode = 'teacher' and onboarding_completed);
$$;

create or replace function sensei_private.create_sensei_share(target_quiz uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
  share_code text;
begin
  if not sensei_private.sensei_is_teacher() then
    raise exception 'not_teacher';
  end if;

  select jsonb_build_object(
    'title', q.title, 'description', q.description, 'category', q.category,
    'jlpt_level', q.jlpt_level, 'content_language', q.content_language,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'question_type', qq.question_type, 'question_text', qq.question_text,
        'media_path', qq.media_path, 'explanation', qq.explanation, 'hint', qq.hint,
        'points', qq.points, 'time_limit_sec', qq.time_limit_sec,
        'word_bank_tiles', qq.word_bank_tiles,
        'options', coalesce((
          select jsonb_agg(jsonb_build_object('id', o.id, 'option_text', o.option_text)
            order by o.sort_order)
          from public.question_options o where o.question_id = qq.id), '[]'::jsonb),
        'key', case when qq.question_type in ('mcq', 'true_false', 'fill_blank')
          then jsonb_build_object(
          'correct_option_id', k.correct_option_id, 'answer_text', k.answer_text,
          'accepted_alternatives', coalesce(to_jsonb(k.accepted_alternatives), '[]'::jsonb)) end
      ) order by qq.sort_order)
      from public.quiz_questions qq
      left join public.question_answer_keys k on k.question_id = qq.id
      where qq.quiz_id = q.id), '[]'::jsonb))
  into snapshot
  from public.quizzes q
  where q.id = target_quiz and q.teacher_id = (select auth.uid());

  if snapshot is null then
    raise exception 'quiz_not_found';
  end if;

  for attempt in 1..20 loop
    -- 80 random bits from a cryptographic UUID, without fixed version/variant bits.
    share_code := upper(left(encode(sha256(uuid_send(gen_random_uuid())), 'hex'), 20));
    begin
      insert into sensei_private.quiz_shares (code, owner_id, quiz_id, snapshot)
      values (share_code, (select auth.uid()), target_quiz, snapshot);
      return share_code;
    exception when unique_violation then
      -- retry with a fresh code
    end;
  end loop;
  raise exception 'share_code_unavailable';
end;
$$;

create or replace function sensei_private.import_sensei_share(share_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
  new_id uuid := gen_random_uuid();
  question jsonb;
  option_row jsonb;
  new_question jsonb;
  new_options jsonb;
  correct_id text;
  new_correct uuid;
  questions jsonb := '[]'::jsonb;
begin
  if not sensei_private.sensei_is_teacher() then
    raise exception 'not_teacher';
  end if;

  select s.snapshot into snapshot
  from sensei_private.quiz_shares s
  where s.code = upper(btrim(share_code));

  if snapshot is null then
    raise exception 'share_not_found';
  end if;

  -- Remap every question/option id so the copy is fully independent.
  for question in select value from jsonb_array_elements(snapshot->'questions')
  loop
    new_options := '[]'::jsonb;
    new_correct := null;
    correct_id := question->'key'->>'correct_option_id';
    for option_row in select value from jsonb_array_elements(question->'options')
    loop
      declare
        fresh uuid := gen_random_uuid();
      begin
        if correct_id is not null and option_row->>'id' = correct_id then
          new_correct := fresh;
        end if;
        new_options := new_options || jsonb_build_object('id', fresh, 'option_text', option_row->>'option_text');
      end;
    end loop;
    new_question := question || jsonb_build_object(
      'id', gen_random_uuid(),
      'options', new_options,
      -- The save RPC rejects non-empty keys on polls, including JSON null
      -- concatenated with an object (which would form a JSON array).
      'key', case when question->>'question_type' in ('mcq', 'true_false')
        then jsonb_build_object('correct_option_id', new_correct)
        when question->>'question_type' = 'fill_blank' then question->'key' end);
    questions := questions || new_question;
  end loop;

  perform public.save_sensei_quiz(
    (snapshot || jsonb_build_object('id', new_id, 'status', 'draft', 'questions', questions)),
    null);
  return new_id;
end;
$$;

create or replace function sensei_private.delete_sensei_share(share_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  if not sensei_private.sensei_is_teacher() then
    raise exception 'not_teacher';
  end if;
  delete from sensei_private.quiz_shares
  where code = upper(btrim(share_code)) and owner_id = (select auth.uid());
  get diagnostics removed = row_count;
  return removed > 0;
end;
$$;

-- Keep privileged bodies outside the Data API. The only public entry points
-- are invokers with scalar results, never a row or a snapshot.
revoke all on all functions in schema sensei_private from public, anon, authenticated, service_role;

create function public.create_sensei_share(target_quiz uuid)
returns text language sql security invoker set search_path = ''
as $$ select sensei_private.create_sensei_share($1) $$;

revoke all on function public.create_sensei_share(uuid) from public, anon, authenticated, service_role;
grant execute on function public.create_sensei_share(uuid), sensei_private.create_sensei_share(uuid) to authenticated;

create function public.import_sensei_share(share_code text)
returns uuid language sql security invoker set search_path = ''
as $$ select sensei_private.import_sensei_share($1) $$;

revoke all on function public.import_sensei_share(text) from public, anon, authenticated, service_role;
grant execute on function public.import_sensei_share(text), sensei_private.import_sensei_share(text) to authenticated;

create function public.delete_sensei_share(share_code text)
returns boolean language sql security invoker set search_path = ''
as $$ select sensei_private.delete_sensei_share($1) $$;

revoke all on function public.delete_sensei_share(text) from public, anon, authenticated, service_role;
grant execute on function public.delete_sensei_share(text), sensei_private.delete_sensei_share(text) to authenticated;

commit;
