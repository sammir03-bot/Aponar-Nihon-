/*
 * AI Tutor Phase 1B: semantic retrieval over Cloudflare Vectorize.
 *
 * Keyword retrieval (Phase 1A, in index.ts) only fires when the learner
 * names a Japanese pattern or a known Bengali concept word. This module
 * adds meaning-based search: the question is embedded with Workers AI
 * bge-m3 (multilingual, Bengali + Japanese) and matched against the
 * lesson corpus in Vectorize (tools/content/build-tutor-vector-corpus.mjs).
 *
 * Hard rule: semantic search is an enhancement, never a dependency.
 * Missing binding, missing index, embedding failure, query failure or
 * malformed metadata all return [] and the tutor answers keyword-only,
 * exactly as Phase 1A did. This module never throws.
 *
 * No imports, so Node can type-strip and unit-test it directly
 * (tests/tutor-semantic.node.mjs), like sensei-ai.ts.
 */

export type SemanticSource = {
  title: string;
  url: string;
  level: string;
};

export type ScoredReference = {
  score: number;
  section: string;
  source: SemanticSource;
};

type VectorizeMatchLike = {
  id?: unknown;
  score?: unknown;
  metadata?: unknown;
};

type VectorizeLike = {
  query: (
    vector: number[],
    options?: { topK?: number; returnMetadata?: "all" | "indexed" | "none" }
  ) => Promise<{ matches?: VectorizeMatchLike[] }>;
};

type AiLike = {
  run: (model: string, input: { text: string[] }) => Promise<unknown>;
};

export type SemanticEnv = {
  AI?: AiLike;
  TUTOR_VECTORIZE?: VectorizeLike;
};

export const TUTOR_EMBEDDING_MODEL = "@cf/baai/bge-m3";
export const TUTOR_EMBEDDING_DIMENSIONS = 1024;
/* bge-m3 cosine for a genuinely related lesson is typically >= 0.5;
 * 0.45 keeps weak-but-real matches while dropping noise. */
export const TUTOR_SEMANTIC_MIN_SCORE = 0.45;
export const TUTOR_SEMANTIC_TOP_K = 8;
const TUTOR_SEMANTIC_TIMEOUT_MS = 4_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/*
 * Map cosine similarity onto the Phase 1A keyword score scale so both
 * retrievers compete in one ranking: an exact pattern match scores
 * roughly 57-75, a Bengali alias 42, word overlap 12-30. A strong
 * semantic hit (0.7 cosine, same level) scores 61 — comparable to an
 * exact match, but keyword still wins ties through the dedupe below
 * because its section text is the richer lesson extract.
 */
export function semanticScore(cosine: number, level: string, learnerLevel: string): number {
  let score = Math.round(cosine * 70);
  if (level === learnerLevel) score += 12;
  else if (level === "JFT") score += 4;
  return score;
}

/* Same dedupe identity as Phase 1A: the grammar pattern after the
 * title's colon/dash, so keyword and semantic hits for the same
 * pattern collapse into one source chip. */
export function referenceDedupeKey(title: string): string {
  return (title.split(/[:：—]/).pop() ?? title)
    .normalize("NFKC")
    .replace(/[〜～\s]/g, "")
    .toLowerCase();
}

export function parseSemanticMatches(
  matches: unknown,
  learnerLevel: string
): ScoredReference[] {
  if (!Array.isArray(matches)) return [];
  const byKey = new Map<string, ScoredReference>();
  for (const match of matches) {
    if (!isRecord(match)) continue;
    const cosine = typeof match.score === "number" ? match.score : NaN;
    if (!Number.isFinite(cosine) || cosine < TUTOR_SEMANTIC_MIN_SCORE) continue;
    const metadata = isRecord(match.metadata) ? match.metadata : null;
    if (!metadata) continue;
    const { level, title, url, text } = metadata;
    if (typeof level !== "string" || typeof title !== "string"
      || typeof url !== "string" || !/^\/[A-Za-z0-9._/-]+$/.test(url)
      || typeof text !== "string" || !text.trim()) continue;
    const reference: ScoredReference = {
      score: semanticScore(cosine, level, learnerLevel),
      section: `Verified ${level} lesson — ${title}\n${text.trim()}`,
      source: { title, url, level }
    };
    const key = referenceDedupeKey(title);
    const existing = byKey.get(key);
    if (!existing || reference.score > existing.score) byKey.set(key, reference);
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score);
}

/*
 * Final selection shared by keyword + semantic candidates: best first,
 * at most maxEntries, deduped by pattern, total section chars capped
 * (the first pick is always kept even if it alone exceeds the cap).
 * Behaviour identical to the Phase 1A inline loop it replaces.
 */
export function pickReferences(
  scored: ScoredReference[],
  maxEntries: number,
  maxChars: number
): ScoredReference[] {
  const sorted = [...scored].sort((a, b) => b.score - a.score);
  const picked: ScoredReference[] = [];
  const seen = new Set<string>();
  let totalChars = 0;
  for (const item of sorted) {
    if (picked.length >= maxEntries) break;
    const key = referenceDedupeKey(item.source.title);
    if (seen.has(key)) continue;
    if (totalChars + item.section.length > maxChars && picked.length) continue;
    seen.add(key);
    totalChars += item.section.length;
    picked.push(item);
  }
  return picked;
}

function extractEmbedding(value: unknown): number[] | null {
  if (!isRecord(value) || !Array.isArray(value.data)) return null;
  const first: unknown = value.data[0];
  if (!Array.isArray(first) || first.length !== TUTOR_EMBEDDING_DIMENSIONS) return null;
  return first.every((item) => typeof item === "number" && Number.isFinite(item))
    ? (first as number[])
    : null;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("semantic_timeout")), ms);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function semanticReferences(
  env: SemanticEnv,
  message: string,
  learnerLevel: string
): Promise<ScoredReference[]> {
  const ai = env.AI;
  const index = env.TUTOR_VECTORIZE;
  if (!ai || !index || !message.trim()) return [];
  try {
    const embedding = extractEmbedding(
      await withTimeout(ai.run(TUTOR_EMBEDDING_MODEL, { text: [message] }), TUTOR_SEMANTIC_TIMEOUT_MS)
    );
    if (!embedding) return [];
    const result = await withTimeout(
      index.query(embedding, { topK: TUTOR_SEMANTIC_TOP_K, returnMetadata: "all" }),
      TUTOR_SEMANTIC_TIMEOUT_MS
    );
    return parseSemanticMatches(result?.matches, learnerLevel);
  } catch (error) {
    console.warn(JSON.stringify({
      event: "tutor_semantic_failed",
      reason: error instanceof Error ? error.message.slice(0, 120) : "unknown"
    }));
    return [];
  }
}
