begin;

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '' check (length(title) <= 160),
  description text not null default '' check (length(description) <= 3000),
  category text not null default '' check (length(category) <= 120),
  jlpt_level text check (jlpt_level in ('N5', 'N4', 'N3', 'N2', 'N1')),
  content_language text not null check (content_language in
    ('bn', 'ja', 'en', 'vi', 'ne', 'hi', 'ur', 'my', 'zh', 'si', 'fil', 'id', 'ar', 'ml')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index quizzes_teacher_updated_idx on public.quizzes (teacher_id, updated_at desc);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_type text not null check (question_type in ('mcq', 'true_false', 'fill_blank', 'poll')),
  question_text text not null default '' check (length(question_text) <= 3000),
  media_path text,
  explanation text check (length(explanation) <= 3000),
  hint text check (length(hint) <= 1000),
  points integer not null default 1000 check (points >= 0),
  time_limit_sec integer check (time_limit_sec between 10 and 60),
  sort_order integer not null check (sort_order >= 0),
  word_bank_tiles boolean not null default false,
  unique (quiz_id, sort_order),
  check (question_type <> 'poll' or points = 0),
  check (question_type = 'fill_blank' or not word_bank_tiles)
);

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  option_text text not null default '' check (length(option_text) <= 500),
  sort_order integer not null check (sort_order between 0 and 5),
  unique (question_id, sort_order),
  unique (question_id, id)
);

create table public.question_answer_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  correct_option_id uuid,
  answer_text text check (length(answer_text) <= 500),
  accepted_alternatives text[] not null default '{}',
  foreign key (question_id, correct_option_id)
    references public.question_options(question_id, id) on delete cascade,
  check (num_nonnulls(correct_option_id, answer_text) = 1),
  check (answer_text is not null or cardinality(accepted_alternatives) = 0)
);

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_answer_keys enable row level security;

create policy quizzes_teacher_owner on public.quizzes for all to authenticated
  using (
    teacher_id = (select auth.uid())
    and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false)
    and exists (select 1 from public.profiles
      where id = (select auth.uid()) and active_mode = 'teacher' and onboarding_completed)
  )
  with check (
    teacher_id = (select auth.uid())
    and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false)
    and exists (select 1 from public.profiles
      where id = (select auth.uid()) and active_mode = 'teacher' and onboarding_completed)
  );

-- Child policies inherit the teacher-mode and ownership checks from the parent RLS.
create policy quiz_questions_teacher_owner on public.quiz_questions for all to authenticated
  using (exists (select 1 from public.quizzes where id = quiz_id))
  with check (exists (select 1 from public.quizzes where id = quiz_id));

create policy question_options_teacher_owner on public.question_options for all to authenticated
  using (exists (select 1 from public.quiz_questions where id = question_id))
  with check (exists (select 1 from public.quiz_questions where id = question_id));

create policy question_answer_keys_teacher_owner on public.question_answer_keys for all to authenticated
  using (exists (select 1 from public.quiz_questions where id = question_id))
  with check (exists (select 1 from public.quiz_questions where id = question_id));

revoke all on public.quizzes, public.quiz_questions, public.question_options, public.question_answer_keys
  from public, anon, authenticated;
grant select, insert, delete on public.quizzes, public.quiz_questions,
  public.question_options, public.question_answer_keys to authenticated;
grant update (title, description, category, jlpt_level, content_language, status, updated_at)
  on public.quizzes to authenticated;

-- Save a complete snapshot in one transaction. The revision check prevents stale
-- editors from replacing newer content. Child IDs survive reorder and retry.
create function public.save_sensei_quiz(quiz_data jsonb, expected_updated_at timestamptz)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_id uuid := (quiz_data->>'id')::uuid;
  target_status text := quiz_data->>'status';
  revision timestamptz;
  question jsonb;
  question_position bigint;
  question_id uuid;
  option_row jsonb;
  option_position bigint;
  answer jsonb;
  question_type text;
begin
  if expected_updated_at is null then
    insert into public.quizzes (id, teacher_id, title, description, category, jlpt_level, content_language, status)
    values (target_id, (select auth.uid()), quiz_data->>'title', quiz_data->>'description', quiz_data->>'category',
            nullif(quiz_data->>'jlpt_level', ''), quiz_data->>'content_language', target_status)
    on conflict (id) do nothing
    returning updated_at into revision;
  else
    update public.quizzes
    set title = quiz_data->>'title', description = quiz_data->>'description', category = quiz_data->>'category',
        jlpt_level = nullif(quiz_data->>'jlpt_level', ''), content_language = quiz_data->>'content_language',
        status = target_status, updated_at = greatest(clock_timestamp(), updated_at + interval '1 microsecond')
    where id = target_id and updated_at = expected_updated_at
    returning updated_at into revision;
  end if;

  if revision is null then
    raise exception 'quiz_conflict';
  end if;

  delete from public.quiz_questions where quiz_id = target_id;

  for question, question_position in
    select value, ordinality from jsonb_array_elements(quiz_data->'questions') with ordinality
  loop
    question_id := (question->>'id')::uuid;
    question_type := question->>'question_type';
    insert into public.quiz_questions (id, quiz_id, question_type, question_text, media_path,
      explanation, hint, points, time_limit_sec, sort_order, word_bank_tiles)
    values (question_id, target_id, question_type, question->>'question_text', question->>'media_path',
      nullif(question->>'explanation', ''), nullif(question->>'hint', ''),
      (question->>'points')::integer, (question->>'time_limit_sec')::integer, question_position - 1,
      coalesce((question->>'word_bank_tiles')::boolean, false));

    if question_type <> 'fill_blank' then
      for option_row, option_position in
        select value, ordinality from jsonb_array_elements(question->'options') with ordinality
      loop
        insert into public.question_options (id, question_id, option_text, sort_order)
        values ((option_row->>'id')::uuid, question_id, option_row->>'option_text', option_position - 1);
      end loop;
    end if;

    answer := question->'key';
    if question_type in ('mcq', 'true_false') and answer->>'correct_option_id' is not null then
      insert into public.question_answer_keys (question_id, correct_option_id)
      values (question_id, (answer->>'correct_option_id')::uuid);
    elsif question_type = 'fill_blank' then
      insert into public.question_answer_keys (question_id, answer_text, accepted_alternatives)
      values (question_id, coalesce(btrim(answer->>'answer_text'), ''), array(
        select btrim(value) from jsonb_array_elements_text(answer->'accepted_alternatives')
        where btrim(value) <> ''
      ));
    end if;

    if target_status = 'published' and (
      coalesce(question->>'question_text', '') !~ '[^[:space:]]'
      or (question_type in ('mcq', 'true_false', 'poll') and (
        jsonb_array_length(question->'options') not between 2 and 6
        or exists (select 1 from jsonb_array_elements(question->'options') as options(value)
          where coalesce(value->>'option_text', '') !~ '[^[:space:]]')
      ))
      or (question_type = 'true_false' and jsonb_array_length(question->'options') <> 2)
      or (question_type in ('mcq', 'true_false') and answer->>'correct_option_id' is null)
      or (question_type = 'fill_blank' and coalesce(answer->>'answer_text', '') !~ '[^[:space:]]')
    ) then
      raise exception 'quiz_invalid';
    end if;
  end loop;

  if target_status = 'published' and (
    quiz_data->>'title' !~ '[^[:space:]]' or coalesce(jsonb_array_length(quiz_data->'questions'), 0) = 0
  ) then
    raise exception 'quiz_invalid';
  end if;

  return revision;
end;
$$;

revoke execute on function public.save_sensei_quiz(jsonb, timestamptz) from public, anon;
grant execute on function public.save_sensei_quiz(jsonb, timestamptz) to authenticated;

commit;
