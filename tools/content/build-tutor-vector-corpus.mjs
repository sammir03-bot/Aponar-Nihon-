#!/usr/bin/env node
/*
 * AI Tutor Phase 1B: build the Vectorize corpus chunks.
 *
 * Sources (canonical bn/ja text only — answers are generated in the
 * learner's language, so embedding all 14 language versions would
 * waste the free Vectorize budget):
 *   - assets/data/tutor-reference-index.json  (Phase 1A index:
 *     N5 25 + N4 100 + JFT 192 lesson entries)
 *   - assets/js/n3-matome-data.js            (N3 Matome 132 cards)
 *
 * Each entry is one chunk (lesson texts are <= ~700 chars, well inside
 * bge-m3's context). Free-tier math: Vectorize free = 5M stored
 * dimensions; bge-m3 = 1,024 dims/vector -> hard ceiling 4,882
 * vectors. Corpus cap is 4,500 to leave headroom; this script fails
 * loudly instead of silently overflowing the free tier.
 *
 * Usage:
 *   node tools/content/build-tutor-vector-corpus.mjs [--out <path>]
 * Default output: ./tutor-vector-corpus.json (git-ignored scratch).
 * Then embed + insert with tools/content/embed-tutor-vector-corpus.mjs.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

export const VECTORIZE_FREE_STORED_DIMENSIONS = 5_000_000;
export const EMBEDDING_DIMENSIONS = 1024;
export const CORPUS_CAP = 4_500;

function chunkId(level, title, url) {
  const hash = createHash("sha256").update(`${level}\n${title}\n${url}`).digest("hex").slice(0, 20);
  return `${level.toLowerCase()}-${hash}`;
}

export function buildCorpus(root = ROOT) {
  const chunks = [];

  const index = JSON.parse(
    readFileSync(join(root, "assets/data/tutor-reference-index.json"), "utf8")
  );
  for (const entry of index.entries) {
    chunks.push({
      id: chunkId(entry.level, entry.title, entry.url),
      /* Title + keywords ride along in the embedded text so a question
       * naming the pattern matches even when the body paraphrases it. */
      embed_text: `${entry.title}\n${entry.keywords.join(" ")}\n${entry.text}`,
      metadata: {
        level: entry.level,
        title: entry.title,
        url: entry.url,
        text: entry.text
      }
    });
  }

  const matomeSource = readFileSync(join(root, "assets/js/n3-matome-data.js"), "utf8");
  for (const sourceLine of matomeSource.split("\n")) {
    const line = sourceLine.trim().replace(/,$/, "");
    if (!/^\[\d+,/.test(line) || !line.endsWith("]")) continue;
    let rule;
    try {
      rule = JSON.parse(line);
    } catch {
      continue;
    }
    if (!Array.isArray(rule) || rule.length !== 9) continue;
    const [number, , , title, formation, meaning, memory, example, bangla] = rule;
    const displayTitle = `N3 Matome #${number}: ${title}`;
    const text = [
      `Formation: ${formation}`,
      `Core meaning: ${meaning}`,
      `Memory image: ${memory}`,
      `Verified example: ${example}`,
      `Bangla meaning: ${bangla}`
    ].join("\n");
    chunks.push({
      id: chunkId("N3", displayTitle, "/n3-matome-grammar.html"),
      embed_text: `${displayTitle}\n${text}`,
      metadata: {
        level: "N3",
        title: displayTitle,
        url: "/n3-matome-grammar.html",
        text
      }
    });
  }

  const ids = new Set(chunks.map((chunk) => chunk.id));
  if (ids.size !== chunks.length) {
    throw new Error(`duplicate chunk ids: ${chunks.length - ids.size}`);
  }
  if (chunks.length > CORPUS_CAP) {
    throw new Error(
      `corpus ${chunks.length} chunks exceeds cap ${CORPUS_CAP} ` +
      `(Vectorize free ceiling ${Math.floor(VECTORIZE_FREE_STORED_DIMENSIONS / EMBEDDING_DIMENSIONS)})`
    );
  }
  return chunks;
}

export function corpusStats(chunks) {
  const byLevel = {};
  let embedChars = 0;
  for (const chunk of chunks) {
    byLevel[chunk.metadata.level] = (byLevel[chunk.metadata.level] || 0) + 1;
    embedChars += chunk.embed_text.length;
  }
  const storedDimensions = chunks.length * EMBEDDING_DIMENSIONS;
  return {
    chunks: chunks.length,
    byLevel,
    embedChars,
    storedDimensions,
    freeDimensionSharePct: (storedDimensions / VECTORIZE_FREE_STORED_DIMENSIONS) * 100,
    /* bge-m3: 1,075 neurons per M input tokens (Cloudflare pricing).
     * Bengali/Japanese mix runs roughly 1.5 chars/token, so this is a
     * deliberately rough one-time estimate, not a billing figure. */
    estimatedEmbedNeurons: Math.ceil((embedChars / 1.5 / 1_000_000) * 1075)
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outIndex = process.argv.indexOf("--out");
  const outPath = outIndex >= 0 ? process.argv[outIndex + 1] : "tutor-vector-corpus.json";
  const chunks = buildCorpus();
  writeFileSync(outPath, JSON.stringify({ version: 1, chunks }));
  console.log(JSON.stringify({ out: outPath, ...corpusStats(chunks) }, null, 2));
}
