import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senseiBackend } from './fixtures/sensei-room.mjs';

const id = () => crypto.randomUUID();
const option = option_text => ({ id: id(), option_text });
const question = (question_type, options = []) => ({
  id: id(), question_type, options, question_text: 'Prompt', points: 0, time_limit_sec: 60,
  key: null, explanation: 'private explanation'
});

async function setup(t, questions, mode = 'self') {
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
      assert.doesNotMatch(JSON.stringify(result), /private |answer_text|question_answer_keys|correct_option_id|accepted_alternatives|playerId|"secret"|"host"|"players"|"explanation"|"answer":/);
    }
    return result;
  }
  pin = (await request(host, 'create', { quiz, mode })).pin;
  await request(player, 'join', { nickname: 'Sam' });
  return { request, host, player, backend };
}

const invalidText = [null, undefined, 1, true, [], {}, '', '  ', '\u200b', 'a\u0000', '\ud800', '<script>alert(1)</script>'];
for (const [type, limit] of [['word_cloud', 40], ['open_ended', 300]]) {
  test(type + ' validates original length, Unicode and types before advancing', async t => {
    const { request, player } = await setup(t, [question(type)]);
    for (const answer of [...invalidText, 'a'.repeat(limit + 1), ' '.repeat(limit) + 'A']) {
      await request(player, 'answer', { index: 0, answer }, 400);
    }
    const value = '🌸'.repeat(limit);
    const result = await request(player, 'answer', { index: 0, answer: value });
    assert.equal(result.review[0].response, value);
    assert.deepEqual(result.result, { score: 0, possible: 0 });
  });
}

test('scale accepts exactly the ten string values, once each', async t => {
  const { request, player } = await setup(t, Array.from({ length: 10 }, () => question('scale')));
  for (const answer of [undefined, null, 1, true, ['1'], {}, '0', '11', '01', '+1', '1.0', '1e0', ' 1', '1\n']) {
    await request(player, 'answer', { index: 0, answer }, 400);
  }
  for (let index = 0; index < 10; index++) {
    const result = await request(player, 'answer', { index, answer: String(index + 1) });
    assert.equal(result.index, index + 1);
  }
});

test('ranking requires a complete permutation of the current options', async t => {
  const options = Array.from('ABCDEF', option);
  const ids = options.map(o => o.id);
  const { request, player } = await setup(t, [question('ranking', options)]);
  const valid = ids.join(',');
  for (const answer of [null, true, ids, { ids }, '', ids.slice(1).join(','), valid + ',',
    valid.replace(ids[0], id()), valid.replace(ids[1], ids[0]), ' ' + valid]) {
    await request(player, 'answer', { index: 0, answer }, 400);
  }
  await request(player, 'answer', { index: '0', answer: valid }, 400);
  const { review } = await request(player, 'answer', { index: 0, answer: ids.reverse().join(',') });
  assert.deepEqual(review[0].aggregate.items.map(o => o.text), Array.from('FEDCBA'));
});

test('live Q&A requires membership, host moderation and independent per-player and room caps', async t => {
  const { request, player, host } = await setup(t, [question('scale')], 'live');
  await request(id(), 'ask', { text: 'Hi' }, 404);
  await request(host, 'ask', { text: 'Hi' }, 404);
  for (const text of [...invalidText, 'x'.repeat(301)]) await request(player, 'ask', { text }, 400);
  const text = 'あ'.repeat(300);
  assert.deepEqual((await request(player, 'ask', { text })).qa, []);
  const qa = (await request(host, 'state')).qa[0].id;
  await request(player, 'qaToggle', { qa }, 404);
  await request(host, 'qaToggle', { qa: [] }, 400);
  await request(host, 'qaToggle', { qa: id() }, 404);
  await request(host, 'qaToggle', { qa });
  assert.equal((await request(player, 'state')).qa[0].text, text);
  await request(host, 'qaToggle', { qa });
  assert.deepEqual((await request(player, 'state')).qa, []);
  for (let i = 0; i < 10; i++) {
    const token = i ? id() : player;
    if (i) await request(token, 'join', { nickname: 'Sam' });
    for (let j = i ? 0 : 1; j < 10; j++) await request(token, 'ask', { text: 'Question' });
    await request(token, 'ask', { text: 'One more' }, 409);
  }
  const extra = id();
  await request(extra, 'join', { nickname: 'Different' });
  await request(extra, 'ask', { text: 'Room full' }, 409);
  assert.equal((await request(host, 'state')).qa.length, 100);
});

test('live reveal and review keep the key and other students’ free text private', async t => {
  const graded = { ...question('fill_blank'), points: 100,
    key: { answer_text: 'private key', accepted_alternatives: ['private alternative'] } };
  const { request, host, player } = await setup(t, [graded, question('open_ended')], 'live');
  const second = id();
  await request(second, 'join', { nickname: 'Aki' });
  await request(host, 'start');
  await request(player, 'answer', { index: 0, answer: 'unsure' });
  await request(player, 'answer', { index: 0, answer: 'again' }, 409);
  await request(second, 'answer', { index: 0, answer: 'unknown' });
  assert.equal((await request(host, 'state')).reveal.answer.text, 'private key');
  await request(player, 'state');
  await request(host, 'next', { index: 0 });
  await request(second, 'answer', { index: 1, answer: 'second reply' });
  const state = await request(player, 'answer', { index: 1, answer: 'first reply' });
  assert.doesNotMatch(JSON.stringify(state), /second reply/);
  assert.equal((await request(host, 'state')).reveal.aggregate.total, 2);
  await request(host, 'next', { index: 1 });
  assert.doesNotMatch(JSON.stringify(await request(player, 'state')), /second reply/);
  await request(player, 'ask', { text: 'Late' }, 404);
});

test('self-paced reviews exclude previous players and Q&A, request cap counts UTF-8 bytes', async t => {
  const { request, player } = await setup(t, [question('word_cloud')]);
  await request(player, 'ask', { text: 'Hi' }, 404);
  await request(player, 'answer', { index: 0, answer: 'first' });
  const second = id();
  await request(second, 'join', { nickname: 'Aki' });
  await request(second, 'answer', { index: 0, answer: 'あ'.repeat(1500) }, 413);
  const state = await request(second, 'answer', { index: 0, answer: 'second' });
  assert.doesNotMatch(JSON.stringify(state), /first/);
});
