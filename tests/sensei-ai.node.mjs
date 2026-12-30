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

test('invalid entries are dropped, valid ones salvaged', () => {
  assert.equal(validateQuestions('not json', input), null);
  assert.equal(validateQuestions(JSON.stringify({ questions: [] }), input), null);
  const badIndex = JSON.parse(good);
  badIndex.questions[0].correct_index = 9;
  assert.equal(validateQuestions(JSON.stringify(badIndex), input).length, 1);
  const dupOptions = JSON.parse(good);
  dupOptions.questions[0].options = ['a', 'a', 'c', 'd'];
  assert.equal(validateQuestions(JSON.stringify(dupOptions), input).length, 1);
  const shortOptions = JSON.parse(good);
  shortOptions.questions[0].options = ['a', 'b'];
  assert.equal(validateQuestions(JSON.stringify(shortOptions), input).length, 1);
});

test('truncated JSON salvages complete question objects', () => {
  const full = JSON.parse(good);
  const truncated = '{"questions":[' + JSON.stringify(full.questions[0]) + ',{"question_text":"Q2?","opt';
  const salvaged = validateQuestions(truncated, input);
  assert.equal(salvaged.length, 1);
  assert.equal(salvaged[0].question_text, 'Q1?');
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

// --- Quality chain: draft -> verify -> regenerate/drop (mocked providers) ---
const { parseVerdicts } = await import('../workers/api/src/sensei-ai.ts');

test('verdict parsing is strict', () => {
  assert.deepEqual(parseVerdicts('{"verdicts":[{"index":0,"ok":true,"reason":""},{"index":1,"ok":false,"reason":"two correct"}]}', 2), [true, false]);
  assert.equal(parseVerdicts('{"verdicts":[{"index":0,"ok":true,"reason":""}]}', 2), null);
  assert.equal(parseVerdicts('{"verdicts":[{"index":0,"ok":true,"reason":""},{"index":0,"ok":true,"reason":""}]}', 2), null);
  assert.equal(parseVerdicts('nope', 1), null);
});

const reqBody = { topic: '〜てから', level: 'N4', count: 5, type: 'mcq',
  quizLanguage: 'ja', explanationLanguage: 'bn', difficulty: 'normal' };
const draftJson = n => JSON.stringify({ questions: Array.from({ length: n }, (_, i) => ({
  question_text: 'Q' + Math.random() + '-' + i + '?',
  options: ['a' + i, 'b' + i, 'c' + i, 'd' + i], correct_index: 0, explanation: 'ব্যাখ্যা'
})) });
const verdictJson = oks => JSON.stringify({ verdicts: oks.map((ok, index) => ({ index, ok, reason: ok ? '' : 'bad' })) });
const geminiReply = text => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text }] } }]
}), { status: 200, headers: { 'content-type': 'application/json' } });

async function runHandle({ gemini, aiRun, groq, body = reqBody }) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: 'teacher-1' }), { status: 200 });
    }
    if (String(url).includes('api.groq.com')) {
      assert.ok(groq, 'groq called only when expected');
      const gbody = JSON.parse(init.body);
      assert.equal(gbody.model, 'qwen/qwen3.8-27b');
      assert.match(gbody.messages[0].content, /EXACTLY ONE for multiple-choice/);
      assert.match(gbody.messages[0].content, /strict JSON only/);
      assert.match(init.headers['user-agent'], /Mozilla/);
      const text = groq(gbody.messages[1].content);
      return new Response(JSON.stringify({ choices: [{ message: { content: text } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } });
    }
    assert.match(String(url), /gemini-3\.5-flash:generateContent/);
    const body = JSON.parse(init.body);
    assert.ok(body.generationConfig.responseSchema, 'strict schema sent');
    return gemini(body.contents[0].parts[0].text);
  };
  try {
    const env = { GEMINI_API_KEY: 'test', ...(groq ? { GROQ_API_KEY: 'test-groq' } : {}), AI: { run: aiRun }, TUTOR_RATE_LIMITER: null };
    const response = await handleSenseiAi(new Request('https://example.test/api/sensei-ai', {
      method: 'POST', headers: { authorization: 'Bearer token' }, body: JSON.stringify(body)
    }), env, 'https://example.test');
    return { status: response.status, payload: await response.json() };
  } finally {
    globalThis.fetch = realFetch;
  }
}
const draftCount = prompt => Number(prompt.match(/exactly (\d+)/)[1]);

test('verify rejects one, regenerate replaces it', async () => {
  let verifyCalls = 0;
  const { status, payload } = await runHandle({
    gemini: prompt => prompt.includes('strict checker')
      ? geminiReply(verdictJson(++verifyCalls === 1 ? [true, true, true, true, false] : [true]))
      : geminiReply(draftJson(draftCount(prompt))),
    aiRun: async () => { throw new Error('fallback must not run'); }
  });
  assert.equal(status, 200);
  assert.equal(payload.requested, 5);
  assert.equal(payload.returned, 5);
  assert.equal(payload.questions.length, 5);
});

test('still-failing regeneration is dropped, honest fewer count', async () => {
  let verifyCalls = 0;
  const { status, payload } = await runHandle({
    gemini: prompt => prompt.includes('strict checker')
      ? geminiReply(verdictJson(++verifyCalls === 1 ? [true, true, true, true, false] : [false]))
      : geminiReply(draftJson(draftCount(prompt))),
    aiRun: async () => { throw new Error('fallback must not run'); }
  });
  assert.equal(status, 200);
  assert.equal(payload.requested, 5);
  assert.equal(payload.returned, 4);
  assert.equal(payload.questions.length, 4);
});

test('Gemini quota overflow falls back to Workers AI Gemma', async () => {
  const models = [];
  const { status, payload } = await runHandle({
    gemini: () => new Response('quota', { status: 429 }),
    aiRun: async (model, request) => {
      models.push(model);
      const prompt = request.messages[1].content;
      return { response: prompt.includes('strict checker')
        ? verdictJson([true, true, true, true, true])
        : draftJson(draftCount(prompt)) };
    }
  });
  assert.equal(status, 200);
  assert.equal(payload.returned, 5);
  assert.ok(models.every(m => m === '@cf/google/gemma-4-26b-a4b-it'));
});

// --- Furigana by level (owner rule 2026-12-14) ---
const { furiganaPolicy, instruction, verifyInstruction } = await import('../workers/api/src/sensei-ai.ts');

test('furigana policy is level-appropriate, never pour-everything', () => {
  for (const level of ['N5', 'N4', 'N3', 'N2', 'N1', 'custom']) {
    assert.match(furiganaPolicy(level), /漢字\{かんじ\}/, level + ' uses brace format');
    assert.match(furiganaPolicy(level), /never/i, level + ' has a never rule');
  }
  assert.match(furiganaPolicy('N5'), /most kanji words EXCEPT/);
  assert.match(furiganaPolicy('N5'), /日人大小山川/);
  assert.match(furiganaPolicy('N4'), /ONLY to kanji words above N5/);
  assert.match(furiganaPolicy('N3'), /zero or one furigana/);
  assert.match(furiganaPolicy('N2'), /no furigana at all/);
  assert.match(furiganaPolicy('N1'), /almost never/);
  // Higher level = less furigana, in the wording itself.
  assert.ok(!furiganaPolicy('N1').includes('most kanji'));
});

test('draft and verify prompts carry the level furigana rule', () => {
  const n5 = instruction({ ...input, level: 'N5' });
  const n1 = instruction({ ...input, level: 'N1' });
  assert.match(n5, /FURIGANA RULE:.*N5 learners/);
  assert.match(n1, /FURIGANA RULE:.*almost never/);
  assert.match(n5, /宿題\{しゅくだい\}/, 'gold example uses brace furigana');
  assert.ok(!n5.includes('宿題（しゅくだい）'), 'no parenthesis readings in prompt');
  const verify = verifyInstruction({ ...input, level: 'N3' }, []);
  assert.match(verify, /Furigana follows this level rule/);
  assert.match(verify, /reading in braces is wrong/);
  assert.match(verify, /missing furigana on a hard word alone is NOT a failure/);
});

// --- Groq secondary: Gemini quota dead -> Groq draft + verify, chunked ---
test('Gemini quota overflow uses Groq before Workers AI', async () => {
  const groqPrompts = [];
  const { status, payload } = await runHandle({
    gemini: () => new Response('quota', { status: 429 }),
    groq: prompt => {
      groqPrompts.push(prompt);
      return prompt.includes('strict checker')
        ? verdictJson([true, true, true, true, true])
        : draftJson(draftCount(prompt));
    },
    aiRun: async () => { throw new Error('workers fallback must not run'); }
  });
  assert.equal(status, 200);
  assert.equal(payload.returned, 5);
  assert.equal(groqPrompts.length, 2, 'one draft + one verify on Groq');
  assert.match(groqPrompts[0], /DISTRACTOR RULE/);
  assert.match(groqPrompts[0], /FURIGANA RULE/);
});

test('Groq drafts are chunked to max 5 questions per call', async () => {
  const draftCounts = [];
  const { status, payload } = await runHandle({
    body: { ...reqBody, count: 10 },
    gemini: () => new Response('quota', { status: 429 }),
    groq: prompt => {
      if (prompt.includes('strict checker')) {
        const n = JSON.parse(prompt.match(/Questions \(JSON\):\n(\[[\s\S]*\])\n/)[1]).length;
        assert.ok(n <= 5, 'verify chunk <= 5');
        return verdictJson(Array(n).fill(true));
      }
      draftCounts.push(draftCount(prompt));
      return draftJson(draftCount(prompt));
    },
    aiRun: async () => { throw new Error('workers fallback must not run'); }
  });
  assert.equal(status, 200);
  assert.equal(payload.returned, 10);
  assert.deepEqual(draftCounts, [5, 5]);
});

test('Groq verify rejection drops bad question, regenerate on Groq', async () => {
  let verifyCalls = 0;
  const { status, payload } = await runHandle({
    gemini: () => new Response('quota', { status: 429 }),
    groq: prompt => prompt.includes('strict checker')
      ? verdictJson(++verifyCalls === 1 ? [true, true, true, true, false] : [true])
      : draftJson(draftCount(prompt)),
    aiRun: async () => { throw new Error('workers fallback must not run'); }
  });
  assert.equal(status, 200);
  assert.equal(payload.returned, 5);
});

test('Workers AI fallback chunks 10 questions 5+5 (owner 2026-12-15)', async () => {
  const draftCounts = [];
  const { status, payload } = await runHandle({
    body: { ...reqBody, count: 10, quizLanguage: 'bn' },
    gemini: () => new Response('quota', { status: 429 }),
    aiRun: async (model, request) => {
      const prompt = request.messages[1].content;
      if (prompt.includes('strict checker')) {
        const n = JSON.parse(prompt.match(/Questions \(JSON\):\n(\[[\s\S]*\])\n/)[1]).length;
        assert.ok(n <= 5, 'fallback verify chunk <= 5');
        return { response: verdictJson(Array(n).fill(true)) };
      }
      draftCounts.push(draftCount(prompt));
      assert.ok(request.max_completion_tokens >= 3000, 'token cap scaled for Bengali chunk');
      return { response: draftJson(draftCount(prompt)) };
    }
  });
  assert.equal(status, 200);
  assert.equal(payload.returned, 10);
  assert.deepEqual(draftCounts, [5, 5]);
});

test('fallback second chunk failure returns honest partial, not total failure', async () => {
  let drafts = 0;
  const { status, payload } = await runHandle({
    body: { ...reqBody, count: 10, quizLanguage: 'bn' },
    gemini: () => new Response('quota', { status: 429 }),
    aiRun: async (model, request) => {
      const prompt = request.messages[1].content;
      if (prompt.includes('strict checker')) {
        const n = JSON.parse(prompt.match(/Questions \(JSON\):\n(\[[\s\S]*\])\n/)[1]).length;
        return { response: verdictJson(Array(n).fill(true)) };
      }
      if (++drafts === 2) throw new Error('workers ai down');
      return { response: draftJson(draftCount(prompt)) };
    }
  });
  assert.equal(status, 200);
  assert.equal(payload.requested, 10);
  // Gemma's second chunk failed; the GLM second fallback may top up to the
  // full 10 — either way never total failure, at least the partial 5.
  assert.ok(payload.returned >= 5);
});
