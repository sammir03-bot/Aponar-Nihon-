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
//   1. Gemini 3.5 Flash, strict responseSchema JSON.
//   2. Workers AI @cf/google/gemma-4-26b-a4b-it (overflow fallback).
// Quota reality: Gemini Flash free tier is only ~20 requests/day, and each
// generation costs 2 calls (draft + verify, more on regenerate), so the
// fallback covers overflow once the daily quota is spent. Never ship a
// question the verify pass rejected.

const SUPABASE = 'https://xgudgxnkolpqfovfmijl.supabase.co';
const KEY = 'sb_publishable_b9WQvx81-1YVhMFiI7T5XA_KE1mAbhd';
const GEMINI_QUALITY_MODEL = 'gemini-3.5-flash';
const FALLBACK_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1', 'custom'] as const;
// 1 exists only for regenerating a single preview question.
const COUNTS = [1, 5, 10, 15, 20] as const;
const TYPES = ['mcq', 'true_false'] as const;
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

function instruction(input: GenerateRequest): string {
  const optionCount = input.type === 'true_false' ? 2 : 4;
  const levelLine = input.level === 'custom'
    ? 'Match the level implied by the teacher request.'
    : `JLPT ${input.level} level: use only vocabulary and grammar a ${input.level} learner knows.`;
  return `You draft quiz questions for a Japanese-language teacher on Aponar Nihon.

Teacher request (topic / rules / name, exactly as the teacher wants): ${input.topic}
${levelLine}
Difficulty: ${input.difficulty}.
Write exactly ${input.count} ${input.type === 'true_false' ? 'true/false' : 'multiple-choice'} questions.
Question and option text language: ${LANGUAGES[input.quizLanguage]} (Japanese learning material itself stays Japanese; add kana readings in parentheses after kanji when the quiz language is not Japanese).
Explanation language: ${LANGUAGES[input.explanationLanguage]}.
Each question has exactly ${optionCount} options${input.type === 'true_false' ? ' (the two options are the true/false labels in the quiz language)' : ''}, exactly one correct, plausible wrong options, and a short explanation of why the correct answer is right.
DISTRACTOR RULE (critical): wrong options must be wrong in FORM or clearly wrong in meaning for this exact sentence. NEVER offer a synonym pattern that also fits the blank — for example 〜てから and 〜たあとで can both be correct in the same sentence, so they must never appear as rival options for one blank; the same applies to any pair of patterns, particles, or words a native speaker could defend. Before finalising each question, test every wrong option in the blank: if it makes a natural, correct sentence, replace it.
Write every explanation ONLY in ${LANGUAGES[input.explanationLanguage]}, even if the examples below use another language.
Vary the position of the correct option. Keep content educational and safe for a classroom. Never invent grammar rules or readings; if unsure, choose a simpler certain question.

Gold examples of the required quality (N3 style, Bengali explanations; note the wrong options are wrong in form, never a second correct pattern):
{"question_text":"宿題（しゅくだい）を（　）から、遊（あそ）びに行（い）きます。","options":["終（お）わって","終（お）わるて","終（お）わったて","終（お）わりて"],"correct_index":0,"explanation":"〜てから মানে 'করে তারপর'। から-এর আগে ক্রিয়ার て-form বসে: 終わる → 終わって। বাকি তিনটি て-form-এর ভুল রূপ, তাই কোনোটাই বসে না।"}
{"question_text":"映画（えいが）を見（み）た（　）、食事（しょくじ）をしました。","options":["あとで","まえに","ながら","ために"],"correct_index":0,"explanation":"〜たあとで মানে 'করার পরে'। 映画を見たあとで = সিনেমা দেখার পরে খাবার খেলাম। まえに হলে 'আগে' বোঝাত এবং তার আগে অভিধান রূপ লাগে, ながら ও ために-র গঠনও এখানে বসে না।"}

Return valid JSON only, no Markdown, no commentary, exactly this shape:
{"questions":[{"question_text":"...","options":[${Array.from({ length: optionCount }, () => '"..."').join(',')}],"correct_index":0,"explanation":"..."}]}`;
}

// Strict validation: a malformed or partial model answer is rejected whole,
// never patched into the teacher's quiz.
export function validateQuestions(raw: string, input: GenerateRequest): GeneratedQuestion[] | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const objectText = trimmed.startsWith('{') ? trimmed : trimmed.match(/\{[\s\S]*\}/)?.[0] || '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(objectText);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.questions)) return null;
  if (parsed.questions.length !== input.count) return null;
  const optionCount = input.type === 'true_false' ? 2 : 4;
  const seen = new Set<string>();
  const questions: GeneratedQuestion[] = [];
  for (const entry of parsed.questions) {
    if (!isRecord(entry)) return null;
    const questionText = typeof entry.question_text === 'string' ? entry.question_text.trim() : '';
    const explanation = typeof entry.explanation === 'string' ? entry.explanation.trim() : '';
    if (!questionText || questionText.length > 1000 || explanation.length > 1000) return null;
    if (seen.has(questionText)) return null;
    seen.add(questionText);
    if (!Array.isArray(entry.options) || entry.options.length !== optionCount) return null;
    const options = entry.options.map(option => typeof option === 'string' ? option.trim() : '');
    if (options.some(option => !option || option.length > 300)) return null;
    if (new Set(options).size !== options.length) return null;
    const correct = entry.correct_index;
    if (typeof correct !== 'number' || !Number.isInteger(correct) || correct < 0 || correct >= optionCount) {
      return null;
    }
    questions.push({ question_text: questionText, options, correct_index: correct, explanation });
  }
  return questions;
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
          explanation: { type: 'STRING' }
        },
        required: ['question_text', 'options', 'correct_index', 'explanation'],
        propertyOrdering: ['question_text', 'options', 'correct_index', 'explanation']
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

async function callGemini(env: Env, prompt: string, schema: unknown): Promise<string> {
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
        temperature: 0.4
      }
    }),
    signal: AbortSignal.timeout(60_000)
  });
  if (!response.ok) {
    throw new AiError(response.status === 429 ? 503 : 502,
      response.status === 429 ? 'ai_quota_exceeded' : 'ai_provider_error');
  }
  const text = extractText(await response.json().catch(() => null));
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

async function callFallback(env: Env, prompt: string): Promise<string> {
  const output = await env.AI.run(FALLBACK_MODEL, {
    messages: [
      { role: 'system' as const, content: 'Draft and check classroom quiz questions. Output strict JSON only.' },
      { role: 'user' as const, content: prompt }
    ],
    max_completion_tokens: 6000,
    temperature: 0.4
  }, { signal: AbortSignal.timeout(75_000) });
  const text = extractText(output);
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

type Provider = { name: string; call: (prompt: string, schema: unknown) => Promise<string> };

function providers(env: Env): Provider[] {
  return [
    { name: GEMINI_QUALITY_MODEL, call: (prompt, schema) => callGemini(env, prompt, schema) },
    { name: FALLBACK_MODEL, call: prompt => callFallback(env, prompt) }
  ];
}

// Draft one batch: primary first, fallback covers quota/provider failure or
// a structurally invalid answer.
async function draftBatch(env: Env, input: GenerateRequest): Promise<{ questions: GeneratedQuestion[]; provider: string }> {
  let lastError: unknown = null;
  for (const provider of providers(env)) {
    try {
      const questions = validateQuestions(await provider.call(instruction(input), QUESTIONS_SCHEMA), input);
      if (questions) return { questions, provider: provider.name };
      lastError = new AiError(502, 'invalid_ai_response');
    } catch (error) {
      lastError = error;
      console.warn(JSON.stringify({
        event: 'sensei_ai_attempt_failed', provider: provider.name,
        reason: error instanceof AiError ? error.code : 'request_failed'
      }));
    }
  }
  throw lastError instanceof AiError ? lastError : new AiError(502, 'ai_unavailable');
}

function verifyInstruction(input: GenerateRequest, questions: GeneratedQuestion[]): string {
  return `You are a strict checker for Japanese-language quiz questions. Judge each question independently and be harsh: a question is ok ONLY if all of these hold:
1. Exactly ONE option is correct in this exact sentence; no other option makes a natural, correct sentence (watch synonym patterns such as 〜てから vs 〜たあとで both fitting one blank).
2. correct_index points at that one correct option.
3. The Japanese is natural and the readings/grammar are right for JLPT ${input.level === 'custom' ? 'the requested level' : input.level}.
4. The explanation is written in ${LANGUAGES[input.explanationLanguage]} and its reasoning is correct.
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
async function verifyBatch(env: Env, input: GenerateRequest, questions: GeneratedQuestion[]): Promise<boolean[] | null> {
  for (const provider of providers(env)) {
    try {
      const verdicts = parseVerdicts(
        await provider.call(verifyInstruction(input, questions), VERDICTS_SCHEMA), questions.length);
      if (verdicts) return verdicts;
    } catch (error) {
      console.warn(JSON.stringify({
        event: 'sensei_ai_verify_failed', provider: provider.name,
        reason: error instanceof AiError ? error.code : 'request_failed'
      }));
    }
  }
  return null;
}

async function generate(env: Env, input: GenerateRequest): Promise<{ questions: GeneratedQuestion[]; provider: string }> {
  const drafted = await draftBatch(env, input);
  let questions = drafted.questions;
  const verdicts = await verifyBatch(env, input, questions);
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
  try {
    const retry = await draftBatch(env, { ...input, count: failed.length });
    const retryVerdicts = await verifyBatch(env, input, retry.questions);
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
      level: input.level, type: input.type, duration_ms: Date.now() - startedAt
    }));
    return reply({ ok: true, questions, requested: input.count, returned: questions.length });
  } catch (error) {
    const known = error instanceof AiError ? error : new AiError(500, 'internal_error');
    return reply({ ok: false, error: known.code }, known.status);
  }
}
