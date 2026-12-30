begin;

-- Sensei Hub Phase 2 (PR 1): multi-select questions.
-- A multi_select question has 3-6 options, at least two correct and at
-- least one wrong. The full correct set lives in the new
-- question_answer_keys.correct_option_ids array; correct_option_id keeps
-- holding the first correct option so older readers and the existing
-- num_nonnulls check keep working unchanged. Existing single-answer rows
-- are backfilled to a one-element array and grade exactly as before.
--
-- Apply order: run this migration BEFORE teachers create multi-select
-- questions. Existing quizzes work with or without it; creating a
-- multi-select question before it runs fails the type check below.

alter table public.quiz_questions
  drop constraint quiz_questions_question_type_check,
  add constraint quiz_questions_question_type_check check (question_type in
    ('mcq', 'multi_select', 'true_false', 'fill_blank', 'poll',
     'word_cloud', 'open_ended', 'ranking', 'scale'));

alter table public.question_answer_keys
  add column correct_option_ids uuid[],
  add constraint question_answer_keys_correct_ids check (
    correct_option_ids is null
    or cardinality(correct_option_ids) between 1 and 6);

update public.question_answer_keys
set correct_option_ids = array[correct_option_id]
where correct_option_id is not null and correct_option_ids is null;

-- Save RPC: same snapshot contract as the poll-types migration, plus
-- multi_select options/key handling and publish validation. Drafts may
-- hold an incomplete correct set (so autosave never loses marks);
-- publishing requires 3-6 non-empty options, 2..options-1 correct ids,
-- every correct id present among the options, no duplicates.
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
  correct_ids uuid[];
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
        ('null'::jsonb, '{}'::jsonb,
         '{"correct_option_id":null,"answer_text":"","accepted_alternatives":[]}'::jsonb,
         '{"correct_option_id":null,"correct_option_ids":[],"answer_text":"","accepted_alternatives":[]}'::jsonb)
    ) then
      raise exception 'quiz_invalid';
    end if;
    insert into public.quiz_questions (id, quiz_id, question_type, question_text, media_path,
      explanation, hint, points, time_limit_sec, sort_order, word_bank_tiles)
    values (question_id, target_id, question_type, question->>'question_text', question->>'media_path',
      nullif(question->>'explanation', ''), nullif(question->>'hint', ''),
      (question->>'points')::integer, (question->>'time_limit_sec')::integer, question_position - 1,
      coalesce((question->>'word_bank_tiles')::boolean, false));

    if question_type in ('mcq', 'multi_select', 'true_false', 'poll', 'ranking') then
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
      insert into public.question_answer_keys (question_id, correct_option_id, correct_option_ids)
      values (question_id, (answer->>'correct_option_id')::uuid,
              array[(answer->>'correct_option_id')::uuid]);
    elsif question_type = 'multi_select' then
      -- Keep only ids that are real options of this question, de-duplicated,
      -- in option order. Drafts keep whatever valid marks exist so far.
      select coalesce(array_agg(option_id order by option_position), '{}'::uuid[])
      into correct_ids
      from (
        select distinct on ((value->>'id')::uuid)
          (value->>'id')::uuid as option_id, ordinality as option_position
        from jsonb_array_elements(question->'options') with ordinality
        where (value->>'id') in (
          select jsonb_array_elements_text(
            case when jsonb_typeof(answer->'correct_option_ids') = 'array'
                 then answer->'correct_option_ids' else '[]'::jsonb end))
      ) picked;
      if cardinality(correct_ids) > 0 then
        insert into public.question_answer_keys (question_id, correct_option_id, correct_option_ids)
        values (question_id, correct_ids[1], correct_ids);
      end if;
    elsif question_type = 'fill_blank' then
      insert into public.question_answer_keys (question_id, answer_text, accepted_alternatives)
      values (question_id, coalesce(btrim(answer->>'answer_text'), ''), array(
        select btrim(value) from jsonb_array_elements_text(answer->'accepted_alternatives')
        where btrim(value) <> ''
      ));
    end if;

    if target_status = 'published' and (
      coalesce(question->>'question_text', '') !~ '[^[:space:]]'
      or (question_type in ('mcq', 'multi_select', 'true_false', 'poll', 'ranking') and (
        coalesce(jsonb_array_length(question->'options'), 0) not between 2 and 6
        or exists (select 1 from jsonb_array_elements(question->'options') as options(value)
          where coalesce(value->>'option_text', '') !~ '[^[:space:]]')
      ))
      or (question_type = 'true_false' and jsonb_array_length(question->'options') <> 2)
      or (question_type in ('mcq', 'true_false') and answer->>'correct_option_id' is null)
      or (question_type = 'multi_select' and (
        coalesce(jsonb_array_length(question->'options'), 0) < 3
        or coalesce(cardinality(correct_ids), 0) < 2
        or cardinality(correct_ids) >= jsonb_array_length(question->'options')))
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

-- Teacher-to-teacher sharing: snapshots now carry the correct set, and
-- importing remaps every correct id to the copied option ids.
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
        'key', case when qq.question_type in ('mcq', 'multi_select', 'true_false', 'fill_blank')
          then jsonb_build_object(
          'correct_option_id', k.correct_option_id,
          'correct_option_ids', coalesce(to_jsonb(k.correct_option_ids), '[]'::jsonb),
          'answer_text', k.answer_text,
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
  new_correct_ids jsonb;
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

  for question in select value from jsonb_array_elements(snapshot->'questions')
  loop
    new_options := '[]'::jsonb;
    new_correct := null;
    new_correct_ids := '[]'::jsonb;
    correct_id := question->'key'->>'correct_option_id';
    for option_row in select value from jsonb_array_elements(question->'options')
    loop
      declare
        fresh uuid := gen_random_uuid();
      begin
        if correct_id is not null and option_row->>'id' = correct_id then
          new_correct := fresh;
        end if;
        if coalesce(question->'key'->'correct_option_ids', '[]'::jsonb)
            @> jsonb_build_array(option_row->>'id') then
          new_correct_ids := new_correct_ids || jsonb_build_array(fresh);
        end if;
        new_options := new_options || jsonb_build_object('id', fresh, 'option_text', option_row->>'option_text');
      end;
    end loop;
    new_question := question || jsonb_build_object(
      'id', gen_random_uuid(),
      'options', new_options,
      'key', case when question->>'question_type' in ('mcq', 'true_false')
        then jsonb_build_object('correct_option_id', new_correct,
                                'correct_option_ids', new_correct_ids)
        when question->>'question_type' = 'multi_select'
        then jsonb_build_object('correct_option_id', new_correct,
                                'correct_option_ids', new_correct_ids)
        when question->>'question_type' = 'fill_blank' then question->'key' end);
    questions := questions || new_question;
  end loop;

  perform public.save_sensei_quiz(
    (snapshot || jsonb_build_object('id', new_id, 'status', 'draft', 'questions', questions)),
    null);
  return new_id;
end;
$$;

commit;
