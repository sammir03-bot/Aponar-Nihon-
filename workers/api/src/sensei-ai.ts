// AI quiz generation for Sensei Hub.
//
// A signed-in teacher describes what they want (topic/rules, JLPT level,
// question count/type, languages, difficulty) and the existing server-side
// AI route (Cloudflare Workers AI, Gemini fallback — same providers as the
// AI Tutor) drafts structured questions. Output is validated here before it
// reaches the browser; the teacher previews/edits in the builder and nothing
// is saved or published automatically. API keys never leave the worker.

const SUPABASE = 'https://xgudgxnkolpqfovfmijl.supabase.co';
const KEY = 'sb_publishable_b9WQvx81-1YVhMFiI7T5XA_KE1mAbhd';
const PRIMARY_MODEL = '@cf/openai/gpt-oss-120b';
const SECONDARY_MODEL = '@cf/zai-org/glm-4.7-flash';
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
Vary the position of the correct option. Keep content educational and safe for a classroom. Never invent grammar rules or readings; if unsure, choose a simpler certain question.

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

async function callWorkersAi(env: Env, input: GenerateRequest, model: string): Promise<string> {
  const request = {
    messages: [
      { role: 'system' as const, content: 'Draft classroom quiz questions. Output strict JSON only.' },
      { role: 'user' as const, content: instruction(input) }
    ],
    max_completion_tokens: 6000,
    reasoning_effort: 'low' as const,
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.4
  };
  const options = { signal: AbortSignal.timeout(75_000) };
  const output = model === PRIMARY_MODEL
    ? await env.AI.run(PRIMARY_MODEL, request, options)
    : await env.AI.run(SECONDARY_MODEL, request, options);
  const text = extractText(output);
  if (!text) throw new AiError(502, 'empty_ai_response');
  return text;
}

async function callGemini(env: Env, input: GenerateRequest): Promise<string> {
  if (!env.GEMINI_API_KEY?.trim()) throw new AiError(502, 'ai_unavailable');
  const configured = env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite';
  const model = configured === 'gemini-flash-latest' || !/^[A-Za-z0-9._-]+$/.test(configured)
    ? 'gemini-3.1-flash-lite' : configured;
  const response = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: instruction(input) }] }],
      generationConfig: { responseMimeType: 'application/json' }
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

async function generate(env: Env, input: GenerateRequest): Promise<{ questions: GeneratedQuestion[]; provider: string }> {
  // One retry across providers also covers a single invalid-JSON answer.
  const attempts: Array<[string, () => Promise<string>]> = [
    [PRIMARY_MODEL, () => callWorkersAi(env, input, PRIMARY_MODEL)],
    [SECONDARY_MODEL, () => callWorkersAi(env, input, SECONDARY_MODEL)],
    ['gemini', () => callGemini(env, input)]
  ];
  let lastError: unknown = null;
  for (const [provider, run] of attempts) {
    try {
      const questions = validateQuestions(await run(), input);
      if (questions) return { questions, provider };
      lastError = new AiError(502, 'invalid_ai_response');
    } catch (error) {
      lastError = error;
      console.warn(JSON.stringify({
        event: 'sensei_ai_attempt_failed', provider,
        reason: error instanceof AiError ? error.code : 'request_failed'
      }));
    }
  }
  throw lastError instanceof AiError ? lastError : new AiError(502, 'ai_unavailable');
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
    return reply({ ok: true, questions });
  } catch (error) {
    const known = error instanceof AiError ? error : new AiError(500, 'internal_error');
    return reply({ ok: false, error: known.code }, known.status);
  }
}
