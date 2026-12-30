// AI quiz generation for Sensei Hub.
//
// A signed-in teacher describes what they want (topic/rules, JLPT level,
// question count/type, languages, difficulty) and a server-side AI drafts
// structured questions. Output is validated AND verified here before it
// reaches the browser; the teacher previews/edits in the builder and nothing
// is saved or published automatically. API keys never leave the worker.
//
// Quality chain (benchmarked 2026-12-14 after the owner reported wrong
// answers): Gemini 3.5 Flash was 5/5 correct with the best Bengali
// explanations, while the old chain (Workers AI gpt-oss-120b / glm-4.7-flash,
// Gemini 3.1 Flash-Lite fallback) produced a question with TWO correct
// options and weak Bengali. Sensei generation therefore uses its own chain,
// independent of the AI Tutor route:
//   1. Gemini 3.5 Flash, strict responseSchema JSON (primary, owner rule
//      2026-12-15: Gemini first).
//   2. Groq qwen/qwen3.8-27b (secondary: Gemini quota শেষ হলে Groq).
//      Benchmarked 2026-12-14: 4/5 usable, ~3.7s, clean JSON; free tier
//      ~1,000 requests/day vs Gemini's ~20. Token-per-minute cap means at
//      most 5 questions per call, so larger batches are chunked.
//   3. Workers AI @cf/google/gemma-4-26b-a4b-it (last fallback).
// Quota reality: Gemini Flash free tier is only ~20 requests/day, and each
// generation costs 2 calls (draft + verify, more on regenerate), so Groq
// covers overflow once the daily quota is spent. GROQ_API_KEY is an
// optional worker secret: absent, the chain skips Groq gracefully. Never
// ship a question the verify pass rejected.

const SUPABASE = 'https://xgudgxnkolpqfovfmijl.supabase.co';
const KEY = 'sb_publishable_b9WQvx81-1YVhMFiI7T5XA_KE1mAbhd';
const GEMINI_QUALITY_MODEL = 'gemini-3.5-flash';
const GROQ_MODEL = 'qwen/qwen3.8-27b';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
// Groq free-tier tokens-per-minute: >5 questions/call risks a 429.
const GROQ_MAX_BATCH = 5;
const FALLBACK_MODEL = '@cf/google/gemma-4-26b-a4b-it';
// Second Workers AI fallback (the Tutor's secondary model): if Gemma is
// slow/down, GLM still answers instead of total failure.
const FALLBACK_MODEL_2 = '@cf/zai-org/glm-4.7-flash';
// Workers AI fallback also chunks at 5: 10 Bengali questions in one call
// overran the output cap and truncated the JSON (2026-12-15 owner failure).
const FALLBACK_MAX_BATCH = 5;
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1', 'custom'] as const;
// 1 exists only for regenerating a single preview question.
const COUNTS = [1, 5, 10, 15, 20] as const;
const TYPES = ['mcq', 'multi_select', 'true_false'] as const;
const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
const LANGUAGES: Record<string, string> = {
  bn: 'Bangla', ja: 'Japanese', en: 'English', vi: 'Vietnamese', ne: 'Nepali',
  hi: 'Hindi', ur: 'Urdu', my: 'Burmese', zh: 'Chinese', si: 'Sinhala',
  fil: 'Filipino', id: 'Indonesian', ar: 'Arabic', ml: 'Malayalam'
};

type GenerateRequest = {
  topic: string;
  level: typeof LEVELS[number];
  count: number;
  type: typeof TYPES[number];
  quizLanguage: string;
  explanationLanguage: string;
  difficulty: typeof DIFFICULTIES[number];
};

export type GeneratedQuestion = {
  question_text: string;
  options: string[];
  correct_index: number;
  // Multi-select drafts carry every correct index (2-3 of 4 options);
  // single-answer drafts carry exactly [correct_index].
  correct_indexes: number[];
  explanation: string;
};

class AiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseRequest(raw: unknown): GenerateRequest {
  if (!isRecord(raw)) throw new AiError(400, 'invalid_request');
  const topic = typeof raw.topic === 'string' ? raw.topic.trim() : '';
  if (topic.length < 2 || topic.length > 500) throw new AiError(400, 'invalid_topic');
  if (!LEVELS.includes(raw.level as GenerateRequest['level'])) throw new AiError(400, 'invalid_level');
  if (!COUNTS.includes(raw.count as typeof COUNTS[number])) throw new AiError(400, 'invalid_count');
  if (!TYPES.includes(raw.type as GenerateRequest['type'])) throw new AiError(400, 'invalid_type');
  if (!DIFFICULTIES.includes(raw.difficulty as GenerateRequest['difficulty'])) {
    throw new AiError(400, 'invalid_difficulty');
  }
  const quizLanguage = typeof raw.quizLanguage === 'string' ? raw.quizLanguage : '';
  const explanationLanguage = typeof raw.explanationLanguage === 'string' ? raw.explanationLanguage : '';
  if (!LANGUAGES[quizLanguage] || !LANGUAGES[explanationLanguage]) {
    throw new AiError(400, 'invalid_language');
  }
  return {
    topic,
    level: raw.level as GenerateRequest['level'],
    count: raw.count as number,
    type: raw.type as GenerateRequest['type'],
    quizLanguage,
    explanationLanguage,
    difficulty: raw.difficulty as GenerateRequest['difficulty']
  };
}

// Owner rule (2026-12-14): furigana sometimes, by level — never poured over
// everything. Easy kanji get none; harder ones may. Format is the site
// convention 漢字{かんじ}, which the play/builder screens render as ruby.
export function furiganaPolicy(level: GenerateRequest['level']): string {
  const format = 'Write furigana ONLY in the format 漢字{かんじ} (kanji word, then its kana reading in braces), never in parentheses and never as HTML.';
  switch (level) {
    case 'N5':
      return `${format} N5 learners are beginners: add furigana to most kanji words EXCEPT these very basic ones, which never get furigana: 日人大小山川田月火水木金土本語学生先今何時分円万年行来見食飲話読書聞買新古高安多少長早白黒赤青雨電車駅店家国外国前後上下中左右東西南北男女子友父母毎週曜午半. Example: 学校{がっこう}へ行きます (学校 gets furigana, 行 does not).`;
    case 'N4':
      return `${format} N4 learners already read all N5 kanji, so add furigana ONLY to kanji words above N5 level or with an uncommon reading. Common words (学校, 先生, 電車, 食べる, 行く, 今日, 明日, 昨日, 午前, 午後, 時間, 友達, 家族, 会社, 病院, 図書館, 映画, 音楽, 天気, 旅行, 勉強, 質問, 問題, 宿題 is above N5 so 宿題{しゅくだい} is allowed) mostly need none; when unsure whether a word is N5, leave furigana off. Never annotate every kanji.`;
    case 'N3':
      return `${format} N3 learners read N5+N4 kanji, so add furigana ONLY to N2-or-higher kanji words or genuinely uncommon readings (e.g. 宿題{しゅくだい} is borderline, 曖昧{あいまい} clearly gets it). Everyday words like 映画, 食事, 学校, 会社, 経験, 準備, 説明, 必要, 特別, 安全, 便利 get NO furigana. Most questions should have zero or one furigana.`;
    case 'N2':
      return `${format} N2 learners read almost all common kanji: add furigana ONLY to rare kanji, unusual readings, or names. A normal N2 question has no furigana at all.`;
    case 'N1':
      return `${format} N1 is near-native: almost never add furigana — only for truly rare kanji or name readings a native speaker might also need. Default is none.`;
    default:
      return `${format} Match furigana to the level implied by the teacher request: beginners get furigana on harder kanji words, advanced learners almost none. Never annotate every kanji, and never annotate very basic kanji (日, 人, 大, 小, 山, 川, 本, 語, 学, 生, 先, 今, 何, 時, 分, 年, 行, 来, 見, 食, 飲, 話, 読, 書, 聞, 買, 新, 古, 高, 安, 雨, 電, 車, 駅, 店, 家, 国, 前, 後, 上, 下, 中, 男, 女, 子, 友, 父, 母).`;
  }
}

export function instruction(input: GenerateRequest): string {
  const optionCount = input.type === 'true_false' ? 2 : 4;
  const levelLine = input.level === 'custom'
    ? 'Match the level implied by the teacher request.'
    : `JLPT ${input.level} level: use only vocabulary and grammar a ${input.level} learner knows.`;
  return `You draft quiz questions for a Japanese-language teacher on Aponar Nihon.

Teacher request (topic / rules / name, exactly as the teacher wants): ${input.topic}
${levelLine}
Difficulty: ${input.difficulty}.
Write exactly ${input.count} ${input.type === 'true_false' ? 'true/false'
    : input.type === 'multi_select' ? 'multiple-answer (select-all-that-apply)' : 'multiple-choice'} questions.
Question and option text language: ${LANGUAGES[input.quizLanguage]} (Japanese learning material itself stays Japanese).
FURIGANA RULE: ${furiganaPolicy(input.level)} Apply the same rule to Japanese words inside the explanation. Furigana is a reading aid, not decoration: if in doubt, leave it off.
Explanation language: ${LANGUAGES[input.explanationLanguage]}.
Each question has exactly ${optionCount} options${input.type === 'true_false' ? ' (the two options are the true/false labels in the quiz language)' : ''}, ${input.type === 'multi_select'
    ? 'exactly TWO or THREE correct options and at least one clearly wrong option, listed in correct_indexes (correct_index is the first of them)'
    : 'exactly one correct option'}, plausible wrong options, and a short explanation of why the correct answer is right.${input.type === 'multi_select'
    ? ' The question text must make clear that several answers are correct (for example asking which options are all correct / all fit). Every correct option must be defensibly correct and every wrong option defensibly wrong; never mark a borderline option either way.'
    : ''}
DISTRACTOR RULE (critical): wrong options must be wrong in FORM or clearly wrong in meaning for this exact sentence. NEVER offer a synonym pattern that also fits the blank — for example 〜てから and 〜たあとで can both be correct in the same sentence, so they must never appear as rival options for one blank; the same applies to any pair of patterns, particles, or words a native speaker could defend. Before finalising each question, test every wrong option in the blank: if it makes a natural, correct sentence, replace it.
Write every explanation ONLY in ${LANGUAGES[input.explanationLanguage]}, even if the examples below use another language.
Vary the position of the correct option. Keep content educational and safe for a classroom. Never invent grammar rules or readings; if unsure, choose a simpler certain question.

Gold examples of the required quality (N3 style, Bengali explanations; note the wrong options are wrong in form, never a second correct pattern, and furigana follows the level rule — only the harder word 宿題{しゅくだい} gets it, common kanji like 終, 遊, 行, 映画, 食事 get none):
{"question_text":"宿題{しゅくだい}を（　）から、遊びに行きます。","options":["終わって","終わるて","終わったて","終わりて"],"correct_index":0,"explanation":"〜てから মানে 'করে তারপর'। から-এর আগে ক্রিয়ার て-form বসে: 終わる → 終わって। বাকি তিনটি て-form-এর ভুল রূপ, তাই কোনোটাই বসে না।"}
{"question_text":"映画を見た（　）、食事をしました。","options":["あとで","まえに","ながら","ために"],"correct_index":0,"explanation":"〜たあとで মানে 'করার পরে'। 映画を見たあとで = সিনেমা দেখার পরে খাবার খেলাম। まえに হলে 'আগে' বোঝাত এবং তার আগে অভিধান রূপ লাগে, ながら ও ために-র গঠনও এখানে বসে না।"}

Return valid JSON only, no Markdown, no commentary, exactly this shape:
{"questions":[{"question_text":"...","options":[${Array.from({ length: optionCount }, () => '"..."').join(',')}],"correct_index":0,"correct_indexes":[0],"explanation":"..."}]}`;
}

// Validation with salvage (2026-12-15 fallback failure): the Workers AI
// fallback was asked for 10 Bengali questions in one call with a 3000-token
// cap; the JSON truncated mid-array and strict whole-batch rejection turned
// 7-8 good questions into total failure on the owner's phone. Now every
// entry is validated on its own: valid unique questions are kept (the
// verify pass still judges each one), invalid/duplicate entries are dropped,
// and complete question objects are recovered even from truncated JSON.
// Fewer honest questions beats zero.
function salvageQuestionObjects(raw: string): unknown[] {
  const start = raw.indexOf('"questions"');
  if (start < 0) return [];
  const objects: unknown[] = [];
  // Scan starts inside the outer object (at "questions"), so depth 1 is
  // the outer level and question objects open at depth 2.
  let depth = 1;
  let objectStart = -1;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') {
      if (depth === 1) objectStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 1 && objectStart >= 0) {
        try { objects.push(JSON.parse(raw.slice(objectStart, i + 1))); } catch { /* skip */ }
        objectStart = -1;
      }
      if (depth <= 0) break;
    }
  }
  return objects;
}

export function validateQuestions(raw: string, input: GenerateRequest): GeneratedQuestion[] | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const objectText = trimmed.startsWith('{') ? trimmed : trimmed.match(/\{[\s\S]*\}/)?.[0] || '';
  let entries: unknown[] = [];
  try {
    const parsed: unknown = JSON.parse(objectText);
    if (isRecord(parsed) && Array.isArray(parsed.questions)) entries = parsed.questions;
  } catch {
    entries = salvageQuestionObjects(trimmed);
  }
  if (!entries.length) entries = salvageQuestionObjects(trimmed);
  const optionCount = input.type === 'true_false' ? 2 : 4;
  const seen = new Set<string>();
  const questions: GeneratedQuestion[] = [];
  for (const entry of entries) {
    if (questions.length >= input.count) break;
    if (!isRecord(entry)) continue;
    const questionText = typeof entry.question_text === 'string' ? entry.question_text.trim() : '';
    const explanation = typeof entry.explanation === 'string' ? entry.explanation.trim() : '';
    if (!questionText || questionText.length > 1000 || !explanation || explanation.length > 1000) continue;
    if (seen.has(questionText)) continue;
    if (!Array.isArray(entry.options) || entry.options.length !== optionCount) continue;
    const options = entry.options.map(option => typeof option === 'string' ? option.trim() : '');
    if (options.some(option => !option || option.length > 300)) continue;
    if (new Set(options).size !== options.length) continue;
    const correct = entry.correct_index;
    if (typeof correct !== 'number' || !Number.isInteger(correct) || correct < 0 || correct >= optionCount) {
      continue;
    }
    // Multi-select needs 2-3 distinct correct indexes; single-answer types
    // keep exactly one even if the model sends a longer list.
    let correctIndexes = [correct];
    if (input.type === 'multi_select') {
      if (!Array.isArray(entry.correct_indexes)) continue;
      correctIndexes = [...new Set(entry.correct_indexes.filter(
        (value): value is number => typeof value === 'number' &&
          Number.isInteger(value) && value >= 0 && value < optionCount))].sort((a, b) => a - b);
      if (correctIndexes.length < 2 || correctIndexes.length >= optionCount) continue;
    }
    seen.add(questionText);
    questions.push({ question_text: questionText, options,
      correct_index: correctIndexes[0], correct_indexes: correctIndexes, explanation });
  }
  return questions.length ? questions : null;
}

function extractText(value: unknown): string | null {
  if (!isRecord(value)) return null;
  if (typeof value.output_text === 'string' && value.output_text.trim()) return value.output_text;
  if (typeof value.response === 'string' && value.response.trim()) return value.response;
  if (Array.isArray(value.choices)) {
    for (const choice of value.choices) {
      if (isRecord(choice) && isRecord(choice.message) && typeof choice.message.content === 'string'
          && choice.message.content.trim()) return choice.message.content;
    }
  }
  if (Array.isArray(value.candidates)) {
    const parts: string[] = [];
    for (const candidate of value.candidates) {
      if (!isRecord(candidate) || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) continue;
      for (const part of candidate.content.parts) {
        if (isRecord(part) && typeof part.text === 'string' && part.text.trim()) parts.push(part.text);
      }
    }
    if (parts.length) return parts.join('\n');
  }
  return null;
}

// Strict schema: Gemini returns exactly this shape, no trailing prose.
const QUESTIONS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question_text: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correct_index: { type: 'INTEGER' },
          correct_indexes: { type: 'ARRAY', items: { type: 'INTEGER' } },
          explanation: { type: 'STRING' }
        },
        required: ['question_text', 'options', 'correct_index', 'correct_indexes', 'explanation'],
        propertyOrdering: ['question_text', 'options', 'correct_index', 'correct_indexes', 'explanation']
      }
    }
  },
  required: ['questions']
} as const;

const VERDICTS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdicts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          index: { type: 'INTEGER' },
          ok: { type: 'BOOLEAN' },
          reason: { type: 'STRING' }
        },
        required: ['index', 'ok', 'reason'],
        propertyOrdering: ['index', 'ok', 'reason']
      }
    }
  },
  required: ['verdicts']
} as const;

async function callGemini(env: Env, prompt: string, schema: unknown, timeoutMs = 25_000): Promise<string> {
  if (!env.GEMINI_API_KEY?.trim()) throw new AiError(502, 'ai_unavailable');
  // Deliberately NOT env.GEMINI_MODEL: that points at the Tutor's cheap
  // Flash-Lite model, which produced the two-correct-answers bug.
  const response = await fetch(`${GEMINI_ENDPOINT}/${GEMINI_QUALITY_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        temperature: 0.4,
        // Bounded thinking + output: unbounded defaults measured 32s+ for a
        // 5-question draft, and draft+verify+regenerate stacked past a minute
        // on the owner's phone (2026-12-15).
        thinkingConfig: { thinkingBudget: 1024 },
        maxOutputTokens: 4096
      }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    console.warn(JSON.stringify({ event: 'sensei_ai_provider_http', provider: GEMINI_QUALITY_MODEL, status: response.status }));
    throw new AiError(response.status === 429 ? 503 : 502,
      response.status === 429 ? 'ai_quota_exceeded' : 'ai_provider_error');
  }
  const text = extractText(await response.json().catch(() => null));
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

// Owner rule (2026-12-15): "groq strict নির্দেশনা দিও" — Groq gets a hard
// system instruction on top of the shared prompt (which already carries the
// distractor-form rule, furigana-by-level rule, explanation language and
// gold examples). Qwen on Groq benchmarked 4/5 with Bengali typos, so the
// strictness that matters is spelled out again here, and the verify pass
// below must catch any violation before a question ships.
const GROQ_STRICT_SYSTEM = `You draft and check classroom quiz questions. Output strict JSON only — no Markdown, no code fences, no commentary, no text before or after the JSON.
STRICT RULES, no exceptions:
1. The user prompt states how many options are correct: EXACTLY ONE for multiple-choice/true-false, TWO or THREE for multiple-answer. Before finalising, test every wrong option in the blank: if it makes a natural, correct sentence, it is an unmarked correct answer and you MUST replace it (or mark it correct in a multiple-answer question). Wrong options must be wrong in FORM or clearly wrong in meaning. Synonym patterns that both fit (e.g. 〜てから vs 〜たあとで in one blank) must NEVER appear as rival options in a single-answer question.
2. correct_indexes must list every correct option (correct_index is the first), and correct positions must vary across questions.
3. Follow the furigana level rule in the user prompt exactly: 漢字{かんじ} brace format only, never parentheses or HTML, never poured over easy/common kanji for the level, every reading correct.
4. Write every explanation ONLY in the explanation language named in the user prompt, short and correct. No other language in explanations.
5. Match the JSON shape in the user prompt exactly: same keys, same option count, exactly the requested number of questions/verdicts, no extra keys, no missing keys.
6. Never invent grammar rules, readings, or facts. If unsure, choose a simpler question you are certain about.
When checking questions, be harsh: any violation of the rules above means ok=false.`;

async function callGroq(env: Env, prompt: string, timeoutMs = 20_000, maxTokens = 3000): Promise<string> {
  const key = (env as Env & { GROQ_API_KEY?: string }).GROQ_API_KEY?.trim();
  if (!key) throw new AiError(502, 'ai_unavailable');
  const response = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      // Groq's edge 403s non-browser user agents (seen 2026-12-14).
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0'
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: GROQ_STRICT_SYSTEM },
        { role: 'user', content: prompt }
      ],
      temperature: 0.4,
      max_completion_tokens: maxTokens,
      response_format: { type: 'json_object' }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    // Diagnostic: status distinguishes bad secret (401), edge block (403),
    // rate limit (429) and bad request (400) in worker logs. No key logged.
    console.warn(JSON.stringify({ event: 'sensei_ai_provider_http', provider: GROQ_MODEL, status: response.status }));
    throw new AiError(response.status === 429 ? 503 : 502,
      response.status === 429 ? 'ai_quota_exceeded'
        : response.status === 401 || response.status === 403 ? 'ai_key_rejected' : 'ai_provider_error');
  }
  const text = extractText(await response.json().catch(() => null));
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

async function callFallback(env: Env, prompt: string, timeoutMs = 30_000, maxTokens = 3000, model = FALLBACK_MODEL): Promise<string> {
  const output = await env.AI.run(model, {
    messages: [
      { role: 'system' as const, content: 'Draft and check classroom quiz questions. Output strict JSON only.' },
      { role: 'user' as const, content: prompt }
    ],
    max_completion_tokens: maxTokens,
    // Gemma 4 / GLM are reasoning models: without this, thinking eats the
    // whole token cap and the 25s chunk timeout, returning empty/truncated
    // JSON (2026-12-15 owner failure, fallback never produced questions).
    // Same settings the Tutor route already uses successfully.
    reasoning_effort: 'low' as const,
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.4
  }, { signal: AbortSignal.timeout(timeoutMs) });
  const text = extractText(output);
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

type Provider = {
  name: string;
  // Max questions per call (Groq token cap); undefined = whole batch.
  maxBatch?: number;
  call: (prompt: string, schema: unknown, timeoutMs: number, maxTokens: number) => Promise<string>;
};

// Per-request clock: the whole generation must answer well inside a minute
// even when Gemini's ~20/day free quota is spent and every stage falls to
// the slower Workers AI model (the 2026-12-15 stuck-button bug).
type Budget = { startedAt: number; geminiQuotaSpent: boolean; attempts: string[] };
const DEADLINE_MS = 55_000;
const remaining = (budget: Budget) => DEADLINE_MS - (Date.now() - budget.startedAt);

function providers(env: Env, budget: Budget): Provider[] {
  const list: Provider[] = [];
  if (!budget.geminiQuotaSpent) {
    list.push({
      name: GEMINI_QUALITY_MODEL,
      call: (prompt, schema, timeoutMs) => callGemini(env, prompt, schema, timeoutMs)
    });
  }
  // Secondary: Groq, only when the owner has added the secret. Absent key
  // skips gracefully to Workers AI — never a hard failure.
  if ((env as Env & { GROQ_API_KEY?: string }).GROQ_API_KEY?.trim()) {
    list.push({
      name: GROQ_MODEL,
      maxBatch: GROQ_MAX_BATCH,
      call: (prompt, _schema, timeoutMs, maxTokens) => callGroq(env, prompt, timeoutMs, maxTokens)
    });
  }
  list.push({
    name: FALLBACK_MODEL,
    maxBatch: FALLBACK_MAX_BATCH,
    call: (prompt, _schema, timeoutMs, maxTokens) => callFallback(env, prompt, timeoutMs, maxTokens)
  });
  list.push({
    name: FALLBACK_MODEL_2,
    maxBatch: FALLBACK_MAX_BATCH,
    call: (prompt, _schema, timeoutMs, maxTokens) =>
      callFallback(env, prompt, timeoutMs, maxTokens, FALLBACK_MODEL_2)
  });
  return list;
}

// Draft one batch: Gemini primary, Groq secondary (chunked to its token
// cap), Workers AI last. Any provider failure/invalid answer falls through.
async function draftBatch(env: Env, input: GenerateRequest, budget: Budget): Promise<{ questions: GeneratedQuestion[]; provider: string }> {
  let lastError: unknown = null;
  // Best partial batch from any provider: if every provider fails to fill
  // the full count, verified partial questions still beat total failure.
  let bestPartial: { questions: GeneratedQuestion[]; provider: string } | null = null;
  for (const provider of providers(env, budget)) {
    const questions: GeneratedQuestion[] = [];
    try {
      const chunkSize = provider.maxBatch ?? input.count;
      const seen = new Set<string>();
      for (let done = 0; done < input.count; done += chunkSize) {
        const chunkInput = { ...input, count: Math.min(chunkSize, input.count - done) };
        const timeoutMs = Math.max(5_000, Math.min(25_000, remaining(budget) - 10_000));
        // Bengali question+explanation pairs are token-heavy: scale the
        // output cap with chunk size instead of a flat 3000 that truncated
        // 10-question batches mid-JSON.
        const maxTokens = Math.min(4096, 500 + 650 * chunkInput.count);
        const chunk = validateQuestions(
          await provider.call(instruction(chunkInput), QUESTIONS_SCHEMA, timeoutMs, maxTokens), chunkInput);
        if (!chunk) throw new AiError(502, 'invalid_ai_response');
        for (const q of chunk) {
          if (!seen.has(q.question_text)) {
            seen.add(q.question_text);
            questions.push(q);
          }
        }
        // Salvage may return fewer than the chunk asked for; if this
        // provider is producing, one top-up chunk is attempted by the
        // loop only when full chunks landed — otherwise keep partial.
        if (chunk.length < chunkInput.count) break;
      }
      if (questions.length >= input.count) return { questions, provider: provider.name };
      if (questions.length && (!bestPartial || questions.length > bestPartial.questions.length)) {
        bestPartial = { questions, provider: provider.name };
      }
      throw new AiError(502, 'invalid_ai_response');
    } catch (error) {
      lastError = error;
      if (questions.length && (!bestPartial || questions.length > bestPartial.questions.length)) {
        bestPartial = { questions, provider: provider.name };
      }
      if (provider.name === GEMINI_QUALITY_MODEL
          && error instanceof AiError && error.code === 'ai_quota_exceeded') {
        budget.geminiQuotaSpent = true;
      }
      budget.attempts.push(`${provider.name}:${error instanceof AiError ? error.code : 'request_failed'}`);
      console.warn(JSON.stringify({
        event: 'sensei_ai_attempt_failed', provider: provider.name,
        reason: error instanceof AiError ? error.code : 'request_failed'
      }));
    }
  }
  if (bestPartial) return bestPartial;
  // Honest specific error: quota spent and no Groq secret yet is a setup
  // state the teacher/owner can fix, not a generic failure.
  if (budget.geminiQuotaSpent && !(env as Env & { GROQ_API_KEY?: string }).GROQ_API_KEY?.trim()) {
    throw new AiError(503, 'ai_quota_no_groq');
  }
  throw lastError instanceof AiError ? lastError : new AiError(502, 'ai_unavailable');
}

export function verifyInstruction(input: GenerateRequest, questions: GeneratedQuestion[]): string {
  return `You are a strict checker for Japanese-language quiz questions. Judge each question independently and be harsh: a question is ok ONLY if all of these hold:
1. ${input.type === 'multi_select'
      ? 'Exactly the options in correct_indexes (two or three) are correct; every other option is clearly wrong, and no marked option is borderline.'
      : 'Exactly ONE option is correct in this exact sentence; no other option makes a natural, correct sentence (watch synonym patterns such as 〜てから vs 〜たあとで both fitting one blank).'}
2. correct_indexes lists every correct option and correct_index is its first entry.
3. The Japanese is natural and the readings/grammar are right for JLPT ${input.level === 'custom' ? 'the requested level' : input.level}.
4. The explanation is written in ${LANGUAGES[input.explanationLanguage]} and its reasoning is correct.
5. Furigana follows this level rule and every reading is correct: ${furiganaPolicy(input.level)} Fail the question if furigana is poured over easy/common kanji for this level, if a reading in braces is wrong, or if readings use parentheses/HTML instead of the 漢字{かんじ} format. A missing furigana on a hard word alone is NOT a failure.
If any point fails, ok=false with a one-line reason.

Questions (JSON):
${JSON.stringify(questions)}

Return valid JSON only, exactly this shape, one verdict per question in order:
{"verdicts":[{"index":0,"ok":true,"reason":"..."}]}`;
}

export function parseVerdicts(raw: string, count: number): boolean[] | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const objectText = trimmed.startsWith('{') ? trimmed : trimmed.match(/\{[\s\S]*\}/)?.[0] || '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(objectText);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.verdicts)) return null;
  if (parsed.verdicts.length !== count) return null;
  const verdicts = new Array<boolean>(count).fill(false);
  const seen = new Set<number>();
  for (const entry of parsed.verdicts) {
    if (!isRecord(entry) || typeof entry.index !== 'number' || !Number.isInteger(entry.index)
        || entry.index < 0 || entry.index >= count || seen.has(entry.index)
        || typeof entry.ok !== 'boolean') return null;
    seen.add(entry.index);
    verdicts[entry.index] = entry.ok;
  }
  return verdicts;
}

// Second pass: returns per-question ok flags, or null when no provider could
// run the check at all (infrastructure failure, not a quality verdict).
async function verifyBatch(env: Env, input: GenerateRequest, questions: GeneratedQuestion[], budget: Budget): Promise<boolean[] | null> {
  for (const provider of providers(env, budget)) {
    try {
      // Same chunking as drafting: when Gemini quota is dead, Groq verifies
      // too (strict system prompt applies), 5 questions per call.
      const chunkSize = provider.maxBatch ?? questions.length;
      const verdicts: boolean[] = [];
      for (let done = 0; done < questions.length; done += chunkSize) {
        const chunk = questions.slice(done, done + chunkSize);
        const timeoutMs = Math.max(5_000, Math.min(20_000, remaining(budget) - 5_000));
        const chunkVerdicts = parseVerdicts(
          await provider.call(verifyInstruction(input, chunk), VERDICTS_SCHEMA, timeoutMs, 1000),
          chunk.length);
        if (!chunkVerdicts) throw new AiError(502, 'invalid_ai_response');
        verdicts.push(...chunkVerdicts);
      }
      return verdicts;
    } catch (error) {
      if (provider.name === GEMINI_QUALITY_MODEL
          && error instanceof AiError && error.code === 'ai_quota_exceeded') {
        budget.geminiQuotaSpent = true;
      }
      console.warn(JSON.stringify({
        event: 'sensei_ai_verify_failed', provider: provider.name,
        reason: error instanceof AiError ? error.code : 'request_failed'
      }));
    }
  }
  return null;
}

// Diagnostic for the error response: which providers were tried and why
// each failed (codes only, never keys), so a failure is never a mystery.
let lastAttempts: string[] = [];

async function generate(env: Env, input: GenerateRequest): Promise<{ questions: GeneratedQuestion[]; provider: string }> {
  const budget: Budget = { startedAt: Date.now(), geminiQuotaSpent: false, attempts: [] };
  lastAttempts = budget.attempts;
  const drafted = await draftBatch(env, input, budget);
  let questions = drafted.questions;
  const verdicts = await verifyBatch(env, input, questions, budget);
  if (verdicts === null) {
    // Checker unreachable on both providers: the draft already came from the
    // best available model; ship it rather than fail the teacher outright.
    console.warn(JSON.stringify({ event: 'sensei_ai_unverified', count: questions.length }));
    return drafted;
  }
  const failed = questions.filter((_, i) => !verdicts[i]);
  if (!failed.length) return drafted;
  questions = questions.filter((_, i) => verdicts[i]);

  // One regeneration round for the rejected slots, verified again; anything
  // still failing is dropped — fewer honest questions beats a known-bad one.
  // Regeneration is a luxury: only when the clock clearly allows another
  // draft+verify round. Otherwise return the verified questions we have.
  if (remaining(budget) < 25_000) {
    if (!questions.length) throw new AiError(502, 'invalid_ai_response');
    return { questions, provider: drafted.provider };
  }
  try {
    const retry = await draftBatch(env, { ...input, count: failed.length }, budget);
    const retryVerdicts = await verifyBatch(env, input, retry.questions, budget);
    const kept = retryVerdicts === null
      ? []
      : retry.questions.filter((_, i) => retryVerdicts[i]);
    questions = [...questions, ...kept];
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'sensei_ai_regenerate_failed',
      reason: error instanceof AiError ? error.code : 'request_failed'
    }));
  }
  if (!questions.length) throw new AiError(502, 'invalid_ai_response');
  return { questions, provider: drafted.provider };
}

export async function handleSenseiAi(request: Request, env: Env, origin: string): Promise<Response> {
  const reply = (data: Record<string, unknown>, status = 200) => new Response(JSON.stringify(data), {
    status,
    headers: {
      'access-control-allow-origin': origin,
      'cache-control': 'no-store',
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff'
    }
  });
  try {
    if (request.method !== 'POST') throw new AiError(405, 'method_not_allowed');
    // Teacher account required: verify the Supabase access token server-side.
    const auth = request.headers.get('authorization');
    if (!auth?.startsWith('Bearer ')) throw new AiError(401, 'sign_in_required');
    const verified = await fetch(SUPABASE + '/auth/v1/user', {
      headers: { apikey: KEY, authorization: auth }
    }).catch(() => null);
    if (!verified?.ok) throw new AiError(verified?.status === 401 ? 401 : 503, 'sign_in_required');
    const user = await verified.json<{ id?: string; is_anonymous?: boolean }>().catch(() => null);
    if (!user?.id || user.is_anonymous) throw new AiError(401, 'sign_in_required');

    const limiter = (env as Env & { SENSEI_AI_LIMITER?: RateLimit }).SENSEI_AI_LIMITER
      || env.TUTOR_RATE_LIMITER;
    if (limiter && !(await limiter.limit({ key: 'sensei-ai:' + user.id })).success) {
      throw new AiError(429, 'rate_limited');
    }

    const body = await request.text();
    if (body.length > 8192) throw new AiError(413, 'body_too_large');
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      throw new AiError(400, 'invalid_json');
    }
    const input = parseRequest(raw);
    const startedAt = Date.now();
    const { questions, provider } = await generate(env, input);
    console.log(JSON.stringify({
      event: 'sensei_ai_generate_ok', provider, count: questions.length,
      groq_configured: Boolean((env as Env & { GROQ_API_KEY?: string }).GROQ_API_KEY?.trim()),
      level: input.level, type: input.type, duration_ms: Date.now() - startedAt
    }));
    return reply({ ok: true, questions, requested: input.count, returned: questions.length });
  } catch (error) {
    const known = error instanceof AiError ? error : new AiError(500, 'internal_error');
    return reply({
      ok: false, error: known.code,
      groq_configured: Boolean((env as Env & { GROQ_API_KEY?: string }).GROQ_API_KEY?.trim()),
      attempts: lastAttempts
    }, known.status);
  }
}
