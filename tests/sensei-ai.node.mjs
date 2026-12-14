import { test } from 'node:test';
import assert from 'node:assert/strict';

// sensei-ai.ts has no imports; Node strips its types.
const { validateQuestions, handleSenseiAi } = await import('../workers/api/src/sensei-ai.ts');

const input = {
  topic: '〜てから', level: 'N4', count: 2, type: 'mcq',
  quizLanguage: 'ja', explanationLanguage: 'bn', difficulty: 'normal'
};
const good = JSON.stringify({ questions: [
  { question_text: 'Q1?', options: ['a', 'b', 'c', 'd'], correct_index: 1, explanation: 'e1' },
  { question_text: 'Q2?', options: ['w', 'x', 'y', 'z'], correct_index: 3, explanation: 'e2' }
] });

test('valid AI output passes validation', () => {
  const questions = validateQuestions(good, input);
  assert.equal(questions.length, 2);
  assert.equal(questions[0].correct_index, 1);
});

test('invalid AI output is rejected whole', () => {
  assert.equal(validateQuestions('not json', input), null);
  assert.equal(validateQuestions(JSON.stringify({ questions: [] }), input), null);
  const badIndex = JSON.parse(good);
  badIndex.questions[0].correct_index = 9;
  assert.equal(validateQuestions(JSON.stringify(badIndex), input), null);
  const dupOptions = JSON.parse(good);
  dupOptions.questions[0].options = ['a', 'a', 'c', 'd'];
  assert.equal(validateQuestions(JSON.stringify(dupOptions), input), null);
  const shortOptions = JSON.parse(good);
  shortOptions.questions[0].options = ['a', 'b'];
  assert.equal(validateQuestions(JSON.stringify(shortOptions), input), null);
});

test('unauthenticated generation is refused before any AI call', async () => {
  let aiCalled = false;
  const env = { AI: { run: async () => { aiCalled = true; } }, TUTOR_RATE_LIMITER: null };
  const response = await handleSenseiAi(new Request('https://example.test/api/sensei-ai', {
    method: 'POST', body: JSON.stringify(input)
  }), env, 'https://example.test');
  assert.equal(response.status, 401);
  assert.equal(aiCalled, false);
});
