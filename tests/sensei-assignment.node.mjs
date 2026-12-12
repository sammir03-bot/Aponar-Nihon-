import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senseiBackend } from './fixtures/sensei-room.mjs';

const id = () => crypto.randomUUID();
async function setup(t, showAfter = true) {
  const quiz = id(), host = id(), assignment = id();
  const due = Date.now() + 60000;
  const question = { id: id(), question_type: 'fill_blank', question_text: 'Prompt', points: 10,
    options: [], explanation: 'Teacher explanation', key: { answer_text: 'Solution', accepted_alternatives: ['Other'] } };
  const backend = senseiBackend(new Map([[quiz, { status: 'published', title: 'Quiz', questions: [question] }]]),
    new Map([[assignment, { id: assignment, title: 'Homework', quiz_id: quiz,
      max_attempts: 1, deadline: new Date(due).toISOString(), show_answers_after: showAfter }]]));
  t.after(() => backend.close());
  let pin;
  async function send(token, action, data = {}, auth = '') {
    const response = await backend.request(new Request('https://example.test/api/sensei', {
      method: 'POST', headers: auth ? { authorization: 'Bearer ' + auth } : {},
      body: JSON.stringify({ pin, token, action, ...data })
    }));
    const body = await response.json();
    assert.doesNotMatch(JSON.stringify(body), /student_id|studentId|accepted_alternatives|correctId|correct_option_id|Other|secret/);
    return { status: response.status, body };
  }
  const created = await send(host, 'create', { mode: 'self', assignment, quiz }, 'test');
  assert.equal(created.status, 200);
  pin = created.body.pin;
  return { send, due, backend };
}

test('assignment joins reserve an attempt atomically and never trust client identity', async t => {
  const { send, backend } = await setup(t);
  const first = id(), second = id();
  const joins = await Promise.all([first, second].map(token =>
    send(token, 'join', { nickname: token, priorAttempts: -1, studentId: id() }, 'student-token')));
  assert.deepEqual(joins.map(r => r.status).sort(), [200, 409]);
  const token = joins[0].status === 200 ? first : second;
  assert.equal((await send(token, 'state')).body.joined, true);
  assert.equal((await send(id(), 'join', { nickname: 'Guest' }, 'expired')).status, 401);
  const guest = id();
  assert.equal((await send(guest, 'join', { nickname: 'Guest', studentId: id() })).status, 200);
  assert.equal((await send(id(), 'join', { nickname: ' guest ' })).status, 409);
  await send(guest, 'answer', { index: 0, answer: 'wrong' });
  assert.equal([...backend.sessions.values()][0].sensei_attempts[0].student_id, null);
  assert.equal((await send(id(), 'state')).body.classAverage, undefined);
});

for (const release of [true, false]) {
  test('assignment deadline protects answers and practice, teacher release = ' + release, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const { send, due } = await setup(t, release);
    const player = id();
    await send(player, 'join', { nickname: 'Student' });
    const result = (await send(player, 'answer', { index: 0, answer: 'wrong' })).body;
    assert.deepEqual(result.result, { score: 0, possible: 10 });
    assert.doesNotMatch(JSON.stringify(result), /Solution|Teacher explanation/);
    if (release) {
      assert.equal((await send(player, 'retry', { index: 0, answer: 'Solution' })).status, 409);
    }
    t.mock.timers.setTime(due + 1);
    assert.equal((await send(id(), 'join', { nickname: 'Late' })).status, 409);
    const review = (await send(player, 'state')).body.review[0];
    assert.equal(review.answer?.text, release ? 'Solution' : undefined);
    assert.equal(review.explanation, release ? 'Teacher explanation' : undefined);
    assert.equal((await send(player, 'retry', { index: 0, answer: 'Solution' })).body.review[0].retryCorrect, true);
  });
}
