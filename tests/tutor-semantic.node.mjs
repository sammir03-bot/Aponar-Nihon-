import { test } from 'node:test';
import assert from 'node:assert/strict';

// tutor-semantic.ts has no imports; Node strips its types.
const {
  semanticReferences,
  parseSemanticMatches,
  pickReferences,
  semanticScore,
  TUTOR_SEMANTIC_MIN_SCORE
} = await import('../workers/api/src/tutor-semantic.ts');
const { buildCorpus, corpusStats, CORPUS_CAP } =
  await import('../tools/content/build-tutor-vector-corpus.mjs');

const embedding = { data: [Array.from({ length: 1024 }, () => 0.01)] };
const match = (score, level, title, url = '/lesson.html', text = 'lesson body') =>
  ({ id: title, score, metadata: { level, title, url, text } });

test('missing binding falls back to keyword-only (empty, no throw)', async () => {
  assert.deepEqual(await semanticReferences({}, 'পরামর্শ দিতে কোনটা?', 'N4'), []);
  assert.deepEqual(
    await semanticReferences({ AI: { run: async () => embedding } }, 'x', 'N4'), []);
  assert.deepEqual(
    await semanticReferences(
      { TUTOR_VECTORIZE: { query: async () => ({ matches: [] }) } }, 'x', 'N4'), []);
});

test('embedding failure falls back to empty', async () => {
  const env = {
    AI: { run: async () => { throw new Error('quota'); } },
    TUTOR_VECTORIZE: { query: async () => ({ matches: [match(0.9, 'N4', 'N4: 〜ほうがいい')] }) }
  };
  assert.deepEqual(await semanticReferences(env, 'পরামর্শ', 'N4'), []);
});

test('vectorize query failure falls back to empty', async () => {
  const env = {
    AI: { run: async () => embedding },
    TUTOR_VECTORIZE: { query: async () => { throw new Error('index missing'); } }
  };
  assert.deepEqual(await semanticReferences(env, 'পরামর্শ', 'N4'), []);
});

test('wrong-dimension embedding is rejected before querying', async () => {
  let queried = false;
  const env = {
    AI: { run: async () => ({ data: [[0.1, 0.2]] }) },
    TUTOR_VECTORIZE: { query: async () => { queried = true; return { matches: [] }; } }
  };
  assert.deepEqual(await semanticReferences(env, 'পরামর্শ', 'N4'), []);
  assert.equal(queried, false);
});

test('happy path returns scored references with source chips', async () => {
  const env = {
    AI: { run: async (model, input) => {
      assert.equal(model, '@cf/baai/bge-m3');
      assert.deepEqual(input.text, ['বন্ধুকে পরামর্শ দিতে চাই']);
      return embedding;
    } },
    TUTOR_VECTORIZE: { query: async (vector, options) => {
      assert.equal(vector.length, 1024);
      assert.equal(options.returnMetadata, 'all');
      return { matches: [
        match(0.72, 'N4', 'N4 Lesson 32: Vたほうがいいです', '/n4-grammar-lesson-32.html'),
        match(0.51, 'JFT', 'JFT Lesson 5: 〜ほうがいい', '/jft-lesson-05.html')
      ] };
    } }
  };
  const refs = await semanticReferences(env, 'বন্ধুকে পরামর্শ দিতে চাই', 'N4');
  assert.equal(refs.length, 2);
  assert.equal(refs[0].source.url, '/n4-grammar-lesson-32.html');
  assert.equal(refs[0].score, semanticScore(0.72, 'N4', 'N4'));
  assert.match(refs[0].section, /Verified N4 lesson/);
});

test('below-threshold and malformed matches are dropped', () => {
  const refs = parseSemanticMatches([
    match(TUTOR_SEMANTIC_MIN_SCORE - 0.01, 'N4', 'N4: weak'),
    match(0.9, 'N4', 'N4: bad url', 'https://evil.example/x'),
    { score: 0.9, metadata: { level: 'N4', title: 'N4: no text', url: '/a.html', text: ' ' } },
    { score: 'high', metadata: { level: 'N4', title: 'N4: x', url: '/a.html', text: 'y' } },
    null,
    match(0.8, 'N5', 'N5 Lesson 1: N1 は N2 です')
  ], 'N5');
  assert.equal(refs.length, 1);
  assert.equal(refs[0].source.level, 'N5');
});

test('same pattern from keyword and semantic dedupes to the stronger', () => {
  const keyword = [{
    score: 69,
    section: 'keyword section',
    source: { title: 'N4 Lesson 32: Vたほうがいいです', url: '/n4.html', level: 'N4' }
  }];
  const semantic = parseSemanticMatches(
    [match(0.72, 'N4', 'N4 Lesson 32: Vたほうがいいです', '/n4.html')], 'N4');
  const picked = pickReferences([...keyword, ...semantic], 3, 2400);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].section, 'keyword section');
});

test('merge keeps best 3 and respects the char cap', () => {
  const mk = (score, title, chars) => ({
    score,
    section: 'x'.repeat(chars),
    source: { title, url: '/a.html', level: 'N4' }
  });
  const picked = pickReferences([
    mk(60, 'A: one', 1000), mk(59, 'B: two', 1000), mk(58, 'C: three', 1000),
    mk(57, 'D: four', 100), mk(56, 'E: five', 100)
  ], 3, 2400);
  // 1000+1000 fits, third 1000 would exceed 2400 so the 100-char
  // fourth candidate takes the last slot instead.
  assert.deepEqual(picked.map((p) => p.source.title), ['A: one', 'B: two', 'D: four']);
});

test('first pick is kept even if it alone exceeds the cap', () => {
  const picked = pickReferences([{
    score: 60, section: 'x'.repeat(5000),
    source: { title: 'A: big', url: '/a.html', level: 'N4' }
  }], 3, 2400);
  assert.equal(picked.length, 1);
});

test('level boost ranks same-level above JFT at equal cosine', () => {
  assert.ok(semanticScore(0.6, 'N4', 'N4') > semanticScore(0.6, 'JFT', 'N4'));
  assert.ok(semanticScore(0.6, 'JFT', 'N4') > semanticScore(0.6, 'N5', 'N4'));
});

test('corpus builds within the free-tier cap', () => {
  const chunks = buildCorpus();
  const stats = corpusStats(chunks);
  assert.ok(chunks.length > 400, `chunks ${chunks.length}`);
  assert.ok(chunks.length <= CORPUS_CAP);
  assert.equal(stats.byLevel.N5, 25);
  assert.equal(stats.byLevel.N3, 132);
  assert.ok(stats.storedDimensions <= 5_000_000);
  for (const chunk of chunks) {
    assert.match(chunk.metadata.url, /^\/[A-Za-z0-9._/-]+$/);
    assert.ok(chunk.embed_text.length > 20);
    assert.ok(JSON.stringify(chunk.metadata).length < 10_000);
  }
});
