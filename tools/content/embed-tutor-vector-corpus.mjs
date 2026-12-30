#!/usr/bin/env node
/*
 * AI Tutor Phase 1B: embed the corpus and prepare Vectorize NDJSON.
 *
 * Owner-side step (needs the Cloudflare account; nothing here runs in
 * CI and no credential is ever committed):
 *
 *   1. Create the index (once):
 *        npx wrangler vectorize create aponar-tutor-corpus \
 *          --dimensions=1024 --metric=cosine
 *   2. Build chunks:
 *        node tools/content/build-tutor-vector-corpus.mjs
 *   3. Embed (Workers AI REST, bge-m3). Token needs "Workers AI: Read"
 *      (Edit also works). Read from env only, never from a file:
 *        CF_ACCOUNT_ID=... CF_API_TOKEN=... \
 *          node tools/content/embed-tutor-vector-corpus.mjs --run
 *   4. Insert:
 *        npx wrangler vectorize insert aponar-tutor-corpus \
 *          --file=tutor-vector-corpus.ndjson
 *   5. Only then merge/deploy the PR (wrangler.toml binds the index;
 *      deploying before the index exists fails the deploy, while the
 *      code itself falls back to keyword-only if the binding is absent).
 *
 * Without --run this script is a dry run: it prints the plan and the
 * neuron estimate and makes no network calls.
 * Cost: bge-m3 = 1,075 neurons per M input tokens; the whole corpus
 * is a few hundred neurons one-time, inside the 10,000/day free pool
 * shared with the tutor chat model.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { corpusStats } from "./build-tutor-vector-corpus.mjs";

const MODEL = "@cf/baai/bge-m3";
const BATCH_SIZE = 50;

const corpusPath = process.argv.includes("--corpus")
  ? process.argv[process.argv.indexOf("--corpus") + 1]
  : "tutor-vector-corpus.json";
const outPath = process.argv.includes("--out")
  ? process.argv[process.argv.indexOf("--out") + 1]
  : "tutor-vector-corpus.ndjson";
const run = process.argv.includes("--run");

const { chunks } = JSON.parse(readFileSync(corpusPath, "utf8"));
console.log(JSON.stringify({ corpus: corpusPath, ...corpusStats(chunks) }, null, 2));

if (!run) {
  console.log("Dry run only. Re-run with --run and CF_ACCOUNT_ID + CF_API_TOKEN set to embed.");
  process.exit(0);
}

const accountId = process.env.CF_ACCOUNT_ID;
const apiToken = process.env.CF_API_TOKEN;
if (!accountId || !apiToken) {
  console.error("CF_ACCOUNT_ID and CF_API_TOKEN env vars are required with --run.");
  process.exit(1);
}

const lines = [];
for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
  const batch = chunks.slice(start, start + BATCH_SIZE);
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ text: batch.map((chunk) => chunk.embed_text) })
    }
  );
  const payload = await response.json().catch(() => null);
  const vectors = payload?.result?.data;
  if (!response.ok || !Array.isArray(vectors) || vectors.length !== batch.length) {
    console.error(`Embedding batch at ${start} failed: HTTP ${response.status}`);
    process.exit(1);
  }
  batch.forEach((chunk, i) => {
    if (!Array.isArray(vectors[i]) || vectors[i].length !== 1024) {
      console.error(`Chunk ${chunk.id}: expected 1024-dim vector`);
      process.exit(1);
    }
    lines.push(JSON.stringify({ id: chunk.id, values: vectors[i], metadata: chunk.metadata }));
  });
  console.log(`embedded ${Math.min(start + BATCH_SIZE, chunks.length)}/${chunks.length}`);
}

writeFileSync(outPath, `${lines.join("\n")}\n`);
console.log(`Wrote ${lines.length} vectors to ${outPath}`);
console.log(`Next: npx wrangler vectorize insert aponar-tutor-corpus --file=${outPath}`);
