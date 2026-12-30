import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senseiBackend } from './fixtures/sensei-room.mjs';

const { validateQuestions } = await import('../workers/api/src/sensei-ai.ts');

const id = () => crypto.randomUUID();
const option = option_text => ({ id: id(), option_text });

// Every student payload in this file passes through the leak assertion:
// no key field names, no explanation, no correct flag before reveal.
let studentPayloads = 0;
async function setup(t, questions, mode = 'self', settings = {}) {
  const quiz = id(), host = id(), player = id();
  const backend = senseiBackend(new Map([[quiz, { title: 'Test', status: 'published', questions }]]));
  t.after(() => backend.close());
  let pin;
  async function request(token, action, data = {}, status = 200) {
    const r = await backend.request(new Request('https://example.test/api/sensei', {
      method: 'POST', headers: action === 'create' ? { authorization: 'Bearer test' } : {},
      body: JSON.stringify({ token, pin, action, ...data })
    }));
    const result = await r.json();
    assert.equal(r.status, status, action + ' ' + JSON.stringify(result));
    if (token !== host) {
      studentPayloads++;
      const json = JSON.stringify(result);
      // Key field names never reach a student, in any phase.
      assert.doesNotMatch(json,
        /correct_option_id|correct_option_ids|question_answer_keys|answer_text|accepted_alternatives|"secret"/,
        'answer leak in student payload: ' + json);
      // Before reveal, neither the answer label, the explanation, nor any
      // correctness signal may appear. (Reveal/review show them on purpose.)
      if (['lobby', 'getready', 'reading', 'question'].includes(result.phase)) {
        assert.doesNotMatch(json, /private explanation|"answer":|"correct":true|"partial":true/,
          'correctness leak before reveal: ' + json);
      }
    }
    return result;
  }
  pin = (await request(host, 'create', { quiz, mode, ...settings })).pin;
  await request(player, 'join', { nickname: 'Sam' });
  return { request, host, player, backend };
}

function multi(points = 1000) {
  const options = ['A', 'B', 'C', 'D'].map(option);
  return {
    question: {
      id: id(), question_type: 'multi_select', options,
      question_text: 'Pick A and C', points, time_limit_sec: 60,
      key: {
        correct_option_id: options[0].id,
        correct_option_ids: [options[0].id, options[2].id],
        answer_text: null, accepted_alternatives: []
      },
      explanation: 'private explanation'
    },
    options
  };
}

test('multi-select partial credit: exact, subset, superset, all-picked, wrong-only', async t => {
  const cases = [
    // [picked option indexes, expected points of 1000, exact?]
    [[2, 0], 1000, true],   // exact set, any order
    [[0], 500, false],      // half the correct set
    [[0, 2, 1], 500, false],// all correct plus one wrong: (2-1)/2
    [[0, 1], 0, false],     // one right, one wrong cancel
    [[0, 1, 2, 3], 0, false], // picking everything earns nothing
    [[1, 3], 0, false]      // wrong only, floored at 0
  ];
  const built = cases.map(() => multi());
  const { request, player } = await setup(t, built.map(item => item.question));
  for (const [index, [picked, points, exact]] of cases.entries()) {
    const answer = picked.map(i => built[index].options[i].id).join(',');
    const state = await request(player, 'answer', { index, answer });
    assert.equal(state.reveal.correct, exact, 'case ' + index);
    assert.equal(state.reveal.feedback.pointsEarned, points, 'case ' + index);
    assert.equal(Boolean(state.reveal.partial), points > 0 && !exact, 'case ' + index);
    assert.equal(state.reveal.answer.text, 'A + C');
    await request(player, 'continue', { index });
  }
  const done = await request(player, 'state');
  assert.deepEqual(done.result, { score: 2000, possible: 6000 });
});

test('multi-select rejects malformed answers without advancing', async t => {
  const { question, options } = multi();
  const { request, player } = await setup(t, [question]);
  const ids = options.map(o => o.id);
  for (const answer of [null, true, 1, ids, {}, '', ',', ids[0] + ',', ',' + ids[0],
    ids[0] + ',' + ids[0], id(), ids[0] + ',' + id(), ' ' + ids[0], ids.join(',') + ',' + ids[0]]) {
    await request(player, 'answer', { index: 0, answer }, 400);
  }
  const state = await request(player, 'answer', { index: 0, answer: ids[2] + ',' + ids[0] });
  assert.equal(state.reveal.correct, true);
});

test('old single-answer questions grade unchanged with or without the new column', async t => {
  const oldOptions = ['Good', 'Bad'].map(option);
  const oldMcq = {
    id: id(), question_type: 'mcq', options: oldOptions, question_text: 'Old',
    points: 500, time_limit_sec: 60,
    // Pre-migration row shape: no correct_option_ids at all.
    key: { correct_option_id: oldOptions[0].id, answer_text: null, accepted_alternatives: [] },
    explanation: 'private explanation'
  };
  const newOptions = ['Good', 'Bad'].map(option);
  const newMcq = {
    ...oldMcq, id: id(), options: newOptions,
    key: {
      correct_option_id: newOptions[1].id, correct_option_ids: [newOptions[1].id],
      answer_text: null, accepted_alternatives: []
    }
  };
  const { request, player } = await setup(t, [oldMcq, newMcq]);
  let state = await request(player, 'answer', { index: 0, answer: oldOptions[0].id });
  assert.equal(state.reveal.feedback.pointsEarned, 500);
  await request(player, 'continue', { index: 0 });
  state = await request(player, 'answer', { index: 1, answer: newOptions[0].id });
  assert.equal(state.reveal.feedback.pointsEarned, 0);
  await request(player, 'continue', { index: 1 });
  assert.deepEqual((await request(player, 'state')).result, { score: 500, possible: 1000 });
});

test('live speed bonus scales partial credit and reveal counts every pick', async t => {
  const { question, options } = multi();
  const { request, host, player } = await setup(t, [question], 'live', { speed: true });
  const second = id();
  await request(second, 'join', { nickname: 'Aki' });
  await request(host, 'start');
  await request(host, 'skip', { index: 0 }); // get-ready -> reading
  const answering = await request(host, 'skip', { index: 0 }); // reading -> question
  assert.equal(answering.phase, 'question');
  const before = await request(player, 'state');
  assert.equal(before.question.type, 'multi_select');
  assert.equal(before.question.options.length, 4);
  await request(player, 'answer', { index: 0, answer: options[0].id });
  const locked = await request(player, 'state');
  assert.deepEqual(locked.ownChoiceIds, [options[0].id]);
  const reveal = await request(second, 'answer',
    { index: 0, answer: options[2].id + ',' + options[0].id });
  assert.equal(reveal.reveal.correct, true);
  assert.ok(reveal.reveal.feedback.pointsEarned >= 950,
    'instant exact answer keeps ~full speed points: ' + reveal.reveal.feedback.pointsEarned);
  const first = await request(player, 'state');
  assert.equal(first.reveal.partial, true);
  assert.ok(first.reveal.feedback.pointsEarned >= 450 &&
    first.reveal.feedback.pointsEarned <= 500,
    'instant half answer keeps ~half speed points: ' + first.reveal.feedback.pointsEarned);
  const items = first.reveal.aggregate.items;
  assert.deepEqual(items.map(item => item.count), [2, 0, 1, 0]);
  assert.deepEqual(items.map(item => Boolean(item.correct)), [true, false, true, false]);
});

test('hide-answer mode withholds partial and correct flags at reveal', async t => {
  const { question, options } = multi();
  const { request, host, player } = await setup(t, [question], 'live', { hideAnswer: true });
  await request(host, 'start');
  await request(host, 'skip', { index: 0 });
  await request(host, 'skip', { index: 0 });
  const state = await request(player, 'answer', { index: 0, answer: options[0].id });
  assert.equal(state.reveal.correct, null);
  assert.equal(state.reveal.partial, undefined);
  assert.equal(state.reveal.answer, undefined);
  assert.ok(state.reveal.aggregate.items.every(item => !item.correct));
});

test('broken multi-select shapes cannot start a room', async t => {
  const variants = [
    item => { item.question.key.correct_option_ids = [item.options[0].id]; },
    item => { item.question.key.correct_option_ids = item.options.map(o => o.id); },
    item => { item.question.options = item.options.slice(0, 2); },
    item => { item.question.key.correct_option_ids = [item.options[0].id, id()]; }
  ];
  for (const mutate of variants) {
    const item = multi();
    mutate(item);
    const quiz = id(), host = id();
    const backend = senseiBackend(new Map([[quiz,
      { title: 'Test', status: 'published', questions: [item.question] }]]));
    t.after(() => backend.close());
    const r = await backend.request(new Request('https://example.test/api/sensei', {
      method: 'POST', headers: { authorization: 'Bearer test' },
      body: JSON.stringify({ token: host, action: 'create', quiz, mode: 'self' })
    }));
    assert.equal(r.status, 400);
  }
});

test('practice retry accepts a multi-select set once', async t => {
  const { question, options } = multi();
  const { request, player } = await setup(t, [question]);
  await request(player, 'answer', { index: 0, answer: options[1].id });
  await request(player, 'continue', { index: 0 });
  const checked = await request(player, 'retry',
    { index: 0, answer: options[2].id + ',' + options[0].id });
  assert.equal(checked.review[0].retryCorrect, true);
  assert.equal(checked.review[0].correct, false);
});

test('AI validation keeps 2-3 correct indexes and drops invalid sets', () => {
  const input = {
    topic: 'particles', level: 'N5', count: 3, type: 'multi_select',
    quizLanguage: 'ja', explanationLanguage: 'bn', difficulty: 'normal'
  };
  const raw = JSON.stringify({ questions: [
    { question_text: 'Q1', options: ['a', 'b', 'c', 'd'], correct_index: 0,
      correct_indexes: [2, 0], explanation: 'e' },
    { question_text: 'Q2', options: ['a', 'b', 'c', 'd'], correct_index: 1,
      correct_indexes: [1], explanation: 'e' },
    { question_text: 'Q3', options: ['a', 'b', 'c', 'd'], correct_index: 0,
      correct_indexes: [0, 1, 2, 3], explanation: 'e' }
  ] });
  const questions = validateQuestions(raw, input);
  assert.equal(questions.length, 1);
  assert.deepEqual(questions[0].correct_indexes, [0, 2]);
  assert.equal(questions[0].correct_index, 0);
});

test('answer-leak assertion actually ran on student payloads', () => {
  assert.ok(studentPayloads >= 35, 'checked payloads: ' + studentPayloads);
  console.log('student payloads leak-checked:', studentPayloads);
});
