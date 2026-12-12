begin;

-- Sensei Hub Phase A (PR 1): ungraded poll question types.
-- word_cloud / open_ended / scale carry no options and no answer key;
-- ranking reuses question_options as the items to order. All are 0 points.
-- Replace only the three checks defined by the quiz-builder migration.
-- Keep unrelated and future constraints intact.
alter table public.quiz_questions
  drop constraint quiz_questions_question_type_check,
  drop constraint quiz_questions_check,
  drop constraint quiz_questions_check1,
  add constraint quiz_questions_question_type_check check (question_type in
    ('mcq', 'true_false', 'fill_blank', 'poll', 'word_cloud', 'open_ended', 'ranking', 'scale')),
  add constraint quiz_questions_ungraded_points check (
    question_type not in ('poll', 'word_cloud', 'open_ended', 'ranking', 'scale') or points = 0),
  add constraint quiz_questions_word_bank check (question_type = 'fill_blank' or not word_bank_tiles);

create or replace function public.save_sensei_quiz(quiz_data jsonb, expected_updated_at timestamptz)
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
    if question_type in ('word_cloud', 'open_ended', 'ranking', 'scale') and (
      jsonb_typeof(question->'question_text') is distinct from 'string'
      or question->'points' is distinct from '0'::jsonb
      or coalesce(question->'word_bank_tiles', 'false'::jsonb) <> 'false'::jsonb
      or (question_type <> 'ranking' and coalesce(question->'options', '[]'::jsonb) <> '[]'::jsonb)
      or (question_type = 'ranking' and jsonb_typeof(question->'options') is distinct from 'array')
      or coalesce(question->'key', 'null'::jsonb) not in
        ('null'::jsonb, '{}'::jsonb, '{"correct_option_id":null,"answer_text":"","accepted_alternatives":[]}'::jsonb)
    ) then
      raise exception 'quiz_invalid';
    end if;
    insert into public.quiz_questions (id, quiz_id, question_type, question_text, media_path,
      explanation, hint, points, time_limit_sec, sort_order, word_bank_tiles)
    values (question_id, target_id, question_type, question->>'question_text', question->>'media_path',
      nullif(question->>'explanation', ''), nullif(question->>'hint', ''),
      (question->>'points')::integer, (question->>'time_limit_sec')::integer, question_position - 1,
      coalesce((question->>'word_bank_tiles')::boolean, false));

    if question_type in ('mcq', 'true_false', 'poll', 'ranking') then
      for option_row, option_position in
        select value, ordinality from jsonb_array_elements(question->'options') with ordinality
      loop
        if question_type = 'ranking' and jsonb_typeof(option_row->'option_text') is distinct from 'string' then
          raise exception 'quiz_invalid';
        end if;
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
      or (question_type in ('mcq', 'true_false', 'poll', 'ranking') and (
        coalesce(jsonb_array_length(question->'options'), 0) not between 2 and 6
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

commit;
