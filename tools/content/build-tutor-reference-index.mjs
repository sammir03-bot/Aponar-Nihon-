#!/usr/bin/env node
/*
 * Builds assets/data/tutor-reference-index.json — the keyword-retrieval
 * corpus for the AI Tutor (Phase 1A). Extracts grammar sections from the
 * existing lesson HTML so the Worker can ground answers in Aponar Nihon's
 * own lessons and return source links, without any embedding quota.
 *
 * Sources:
 *   N5  n5-grammar-lesson-NN-real.html  (one entry per lesson, title patterns)
 *   N4  n4-grammar-lesson-NN-real.html  (one entry per h2.jp grammar block)
 *   JFT jft-lesson-NN.html              (one entry per grammar h3 section)
 * N3 Matome rules are loaded by the Worker from n3-matome-data.js directly.
 *
 * Run: node tools/content/build-tutor-reference-index.mjs
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "assets", "data", "tutor-reference-index.json");
const MAX_TEXT_CHARS = 700;

function stripTags(html) {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanText(html) {
  let text = stripTags(html);
  // Drop audio-button glyphs and reading-aloud artefacts.
  text = text.replace(/🔊/g, " ").replace(/\s+/g, " ").trim();
  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS).replace(/\s+\S*$/, "") + "…";
  }
  return text;
}

function readLesson(file) {
  const path = join(ROOT, file);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

const entries = [];

// ---- N5: one entry per lesson -------------------------------------------
for (let lesson = 1; lesson <= 25; lesson += 1) {
  const file = `n5-grammar-lesson-${String(lesson).padStart(2, "0")}-real.html`;
  const html = readLesson(file);
  if (!html) continue;
  const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
  const rawTitle = titleMatch ? stripTags(titleMatch[1]) : `N5 Lesson ${lesson}`;
  // "N5 Grammar Lesson 14 | て-form・てください・ています・ましょうか | আপনার নিহোন"
  const parts = rawTitle.split("|").map((part) => part.trim()).filter(Boolean);
  const patternTitle = parts.length >= 2 ? parts[1] : rawTitle;
  const keywords = patternTitle
    .split(/[・／/]/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 1);
  // Body text after the learning-goal heading, where explanations live.
  const bodyStart = html.search(/সহজ ব্যাখ্যা|Detailed Grammar|Structure \+ বাংলা/);
  const text = cleanText(bodyStart >= 0 ? html.slice(bodyStart) : html);
  if (!text) continue;
  entries.push({
    level: "N5",
    title: `N5 Lesson ${lesson}: ${patternTitle}`,
    url: `/${file}`,
    keywords,
    text
  });
}

// ---- N4: one entry per grammar block (h2.jp) ----------------------------
for (let lesson = 26; lesson <= 50; lesson += 1) {
  const file = `n4-grammar-lesson-${lesson}-real.html`;
  const html = readLesson(file);
  if (!html) continue;
  const headingPattern = /<h2[^>]*class="[^"]*\bjp\b[^"]*"[^>]*>([\s\S]*?)<\/h2>/gi;
  const headings = [...html.matchAll(headingPattern)];
  headings.forEach((heading, index) => {
    const pattern = stripTags(heading[1]);
    if (!pattern) return;
    const start = heading.index + heading[0].length;
    const nextHeading = html.slice(start).search(/<h2[\s>]/i);
    const section = nextHeading >= 0 ? html.slice(start, start + nextHeading) : html.slice(start);
    const text = cleanText(section);
    if (!text) return;
    const keywords = pattern
      .split(/[／/・＋+]/)
      .map((part) => part.trim().replace(/^[〜～]/, ""))
      .filter((part) => part.length >= 2);
    entries.push({
      level: "N4",
      title: `N4 Lesson ${lesson}: ${pattern}`,
      url: `/${file}`,
      keywords,
      text
    });
    void index;
  });
}

// ---- JFT: one entry per grammar h3 section ------------------------------
for (let lesson = 1; lesson <= 54; lesson += 1) {
  const file = `jft-lesson-${String(lesson).padStart(2, "0")}.html`;
  const html = readLesson(file);
  if (!html) continue;
  const headingPattern = /<h3[^>]*>([\s\S]*?)<\/h3>/gi;
  const headings = [...html.matchAll(headingPattern)];
  headings.forEach((heading) => {
    const headingText = stripTags(heading[1]);
    // Grammar headings look like "পরামর্শ — たほうがいいです".
    const dashIndex = headingText.lastIndexOf("—");
    if (dashIndex < 0) return;
    const bengaliLabel = headingText.slice(0, dashIndex).trim();
    const pattern = headingText.slice(dashIndex + 1).trim();
    if (!pattern || !/[ぁ-んァ-ン一-龯]/.test(pattern)) return;
    const start = heading.index + heading[0].length;
    const nextHeading = html.slice(start).search(/<h[23][\s>]/i);
    const section = nextHeading >= 0 ? html.slice(start, start + nextHeading) : html.slice(start);
    const text = cleanText(section);
    if (!text) return;
    entries.push({
      level: "JFT",
      title: `JFT Lesson ${lesson}: ${headingText}`,
      url: `/${file}`,
      keywords: [pattern, bengaliLabel].filter((part) => part.length >= 2),
      text
    });
  });
}

const payload = {
  version: 1,
  generated_from: "lesson HTML (N5/N4/JFT) by tools/content/build-tutor-reference-index.mjs",
  entries
};
writeFileSync(OUT, JSON.stringify(payload));
const byLevel = {};
for (const entry of entries) byLevel[entry.level] = (byLevel[entry.level] || 0) + 1;
console.log(`tutor-reference-index: ${entries.length} entries`, byLevel,
  `${JSON.stringify(payload).length} chars -> assets/data/tutor-reference-index.json`);
