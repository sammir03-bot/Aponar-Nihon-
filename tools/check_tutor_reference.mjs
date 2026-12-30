#!/usr/bin/env node
/*
 * Regression check for the AI Tutor Phase 1A keyword retrieval.
 * Validates assets/data/tutor-reference-index.json integrity and mirrors
 * the Worker's scoring (workers/api/src/index.ts) on sample questions,
 * including Bengali-only questions that name no Japanese pattern.
 * Keep the scoring mirror in sync with tutorRetrieval().
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const index = JSON.parse(readFileSync(join(ROOT, "assets/data/tutor-reference-index.json"), "utf8"));
const entries = index.entries;
let failures = 0;
const fail = (message) => { failures += 1; console.error("FAIL", message); };

const byLevel = {};
for (const entry of entries) {
  byLevel[entry.level] = (byLevel[entry.level] || 0) + 1;
  if (!/^\/[A-Za-z0-9._/-]+$/.test(entry.url)) fail(`bad url ${entry.url}`);
  else if (!existsSync(join(ROOT, entry.url))) fail(`missing lesson file ${entry.url}`);
  if (!entry.title || !entry.text || !entry.keywords?.length) fail(`incomplete entry ${entry.title}`);
}
for (const [level, minimum] of [["N5", 25], ["N4", 80], ["JFT", 150]]) {
  if ((byLevel[level] || 0) < minimum) fail(`${level} entries ${byLevel[level] || 0} < ${minimum}`);
}

// Parse the Bengali concept aliases + stopwords out of the Worker source so
// this check always tests the shipped lists, not a stale copy.
const worker = readFileSync(join(ROOT, "workers/api/src/index.ts"), "utf8");
const aliasBlock = worker.slice(
  worker.indexOf("BENGALI_CONCEPT_ALIASES"),
  worker.indexOf("BENGALI_STOPWORDS")
);
const aliases = [...aliasBlock.matchAll(/\["([^"]+)", \[([^\]]+)\]\]/g)]
  .map((match) => [match[1], [...match[2].matchAll(/"([^"]+)"/g)].map((item) => item[1])]);
const stopBlock = worker.slice(worker.indexOf("BENGALI_STOPWORDS"), worker.indexOf("function patternCore"));
const stopwords = new Set([...stopBlock.matchAll(/"([^"]+)"/g)].map((match) => match[1]));

const normalize = (value) => value.normalize("NFKC").replace(/[〜～\s]/g, "").toLowerCase();
function patternCore(keyword) {
  const core = normalize(keyword).replace(/^(?:v|n|普通形|動詞|名詞|形容詞|い形容詞|な形容詞)/i, "");
  const stripped = core.replace(/(?:です|ます|だ)$/, "");
  return stripped.length >= 3 ? stripped : core;
}
function patternVariants(keyword) {
  const core = patternCore(keyword);
  const variants = new Set([core]);
  const withoutForm = core.replace(/^(?:た|ない|て|る)/, "");
  if (withoutForm.length >= 4) variants.add(withoutForm);
  return [...variants];
}
function score(entry, message, learnerLevel) {
  const normalizedMessage = normalize(message);
  const bengaliWords = [...new Set(
    (message.normalize("NFKC").match(/[\u0980-\u09FF]{3,}/g) ?? [])
      .map(normalize).filter((word) => !stopwords.has(word))
  )].slice(0, 24);
  const aliasCores = new Set();
  for (const [concept, cores] of aliases) {
    if (normalizedMessage.includes(normalize(concept))) {
      for (const core of cores) aliasCores.add(normalize(core));
    }
  }
  let total = 0;
  for (const keyword of entry.keywords) {
    for (const variant of patternVariants(keyword)) {
      if (variant.length >= 3 && normalizedMessage.includes(variant)) {
        total += 40 + variant.length;
        break;
      }
    }
    const core = patternCore(keyword);
    if (core.length >= 3 && [...aliasCores].some((alias) =>
      alias.length >= 3 && (core === alias || core.endsWith(alias) || (core.length >= 5 && alias.endsWith(core))))) {
      total += 30;
    }
    if (/[\u0980-\u09FF]/.test(keyword) && normalizedMessage.includes(normalize(keyword))) total += 25;
  }
  const haystack = normalize(`${entry.title} ${entry.text}`);
  const wordHits = bengaliWords.filter((word) => haystack.includes(word)).length;
  if (wordHits >= 2) total += wordHits * 6;
  if (total <= 0) return 0;
  if (entry.level === learnerLevel) total += 12;
  else if (entry.level === "JFT") total += 4;
  return total;
}
function topSources(message, level) {
  const ranked = entries
    .map((entry) => ({ score: score(entry, message, level), entry }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  const picked = [];
  const seen = new Set();
  for (const item of ranked) {
    if (picked.length >= 3) break;
    const key = normalize(item.entry.title.split(/[:：—]/).pop() ?? item.entry.title);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item.entry);
  }
  return picked;
}

const cases = [
  ["পরামর্শ দিতে কোনটা ব্যবহার করব?", "N4", "ほうがいい"],
  ["〜ほうがいい মানে কি", "N4", "ほうがいい"],
  ["て-form কিভাবে বানাবো", "N5", "て-form"],
  ["অভিজ্ঞতা আছে বলতে কি ব্যবহার করব", "N4", "たことがあります"],
  ["অনুরোধ করতে কোন pattern", "N5", "てください"],
  ["সম্ভাবনা বোঝাতে কোনটা", "N4", "かもしれません"],
  ["কারণ বলতে んです কখন", "N4", "んです"]
];
for (const [question, level, expected] of cases) {
  const sources = topSources(question, level);
  const titles = sources.map((source) => source.title).join(" | ");
  if (!titles.includes(expected)) fail(`"${question}" (${level}) expected ${expected}, got: ${titles || "no source"}`);
  else console.log(`ok "${question}" (${level}) -> ${titles}`);
}
const noSource = topSources("আজকের আবহাওয়া কেমন", "N5");
if (noSource.length) fail(`weather question should have no source, got ${noSource.map((s) => s.title)}`);
else console.log('ok "আজকের আবহাওয়া কেমন" (N5) -> no source');

console.log(`tutor-reference: ${entries.length} entries`, byLevel,
  failures ? `${failures} FAILURE(S)` : "all checks passed");
process.exit(failures ? 1 : 0);
