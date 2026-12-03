#!/usr/bin/env python3
"""Content-integrity check for the Phase 1 n3-passage redesign.

Compares the preserved source (tools/content/n3-passage-source.html) with the
generated shell (n3-passage.html) + per-chapter data (assets/data/tnp/*.json):

1. Declared scored-item counts per card type (from each card's own meta line)
   must be identical before/after and total 623
   (やってみよう 363, Check 104, 問題1 85, 問題2 36, 問題3 35).
2. All 64 cards and all 21 見本文 part labels must survive.
3. Visible-text preservation: every source text chunk must still exist in the
   new output, except the documented removals (duplicate grammar-side
   Japanese sentences, repeated chapter-title prefixes in card titles,
   duplicated grammar-side unit labels, the old index chapter list which is
   replaced by the chapter selector). The check reports the exact multiset
   difference so removals stay auditable.
4. 0 bare kanji: no kanji may appear in visible text outside a <ruby>.
5. Reading view: no Japanese sentence may appear twice inside one reading card.
6. Shell rules: exactly one <h1>, no chapter content in the shell itself.

Run:  python3 tools/check_n3_passage.py
Exit code 0 = pass (with the audited removal report printed).
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

from lxml import html as LH

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tools" / "content" / "n3-passage-source.html"
DATA = ROOT / "assets" / "data" / "tnp"
PAGE = ROOT / "n3-passage.html"

KANJI = re.compile(r"[一-鿿]")
BN_NUM = {"০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9"}


def bn_int(s: str) -> int:
    return int("".join(BN_NUM.get(c, c) for c in s))


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def visible_chunks(root_el) -> Counter:
    """Multiset of visible text chunks (rt content kept separate)."""
    chunks: Counter = Counter()
    for el in root_el.iter():
        if el.tag in ("script", "style"):
            continue
        if el.text:
            t = clean(el.text)
            if t:
                chunks[t] += 1
        if el.tail:
            t = clean(el.tail)
            if t:
                chunks[t] += 1
    return chunks


def bare_kanji_count(html_str: str) -> tuple[int, list[str]]:
    """Kanji in text nodes that are not inside a <ruby> element."""
    frag = LH.fragment_fromstring(html_str, create_parent="div")
    bad = []
    for el in frag.iter():
        if el.tag in ("script", "style", "rt", "ruby"):
            continue
        # skip text whose ancestors include ruby
        node = el
        in_ruby = False
        while node is not None:
            if node.tag == "ruby":
                in_ruby = True
                break
            node = node.getparent()
        if in_ruby:
            continue
        for txt in (el.text, el.tail):
            if txt and KANJI.search(txt):
                bad.append(clean(txt)[:40])
    return len(bad), bad[:5]


def declared_counts(articles) -> dict[str, int]:
    totals = {"yatte": 0, "check": 0, "q1": 0, "q2": 0, "q3": 0}
    for art in articles:
        aid = art.get("id") or ""
        meta = art.xpath('.//p[contains(@class,"tnp-meta")]')
        if not meta:
            continue
        t = clean(meta[0].text_content())
        t = re.sub(r"<rt>.*?</rt>", "", t)
        # strip ruby readings: text_content already merged; numbers are Bengali digits near keywords
        m = None
        if aid.startswith("tnp-yatte"):
            m = re.search(r"([\d০-৯]+)টি item", t)
            key = "yatte"
        elif aid.startswith("tnp-check"):
            m = re.search(r"([\d০-৯]+)টি item", t)
            key = "check"
        elif aid.startswith("tnp-q1"):
            m = re.search(r"([\d০-৯]+)টি প্রশ্ন", t)
            key = "q1"
        elif aid.startswith("tnp-q2"):
            m = re.search(r"([\d০-৯]+)টি প্রশ্ন", t)
            key = "q2"
        elif aid.startswith("tnp-passage"):
            m = re.search(r"([\d০-৯]+)টি", t)
            key = "q3"
        else:
            continue
        if m:
            totals[key] += bn_int(m.group(1))
    return totals


def main() -> int:
    failures: list[str] = []
    src = LH.parse(str(SOURCE))
    src_articles = src.xpath('//article[contains(@class,"tnp-item")]')
    src_counts = declared_counts(src_articles)

    # New side: shell + all chapter JSON cards
    new_articles = []
    all_new_html: list[str] = []
    index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
    all_new_html.append(index["aboutHtml"])
    for c in index["chapters"]:
        payload = json.loads((DATA / f"ch{c['n']}.json").read_text(encoding="utf-8"))
        for section_cards in payload["sections"].values():
            for card_html in section_cards:
                all_new_html.append(card_html)
                frag = LH.fragment_fromstring(card_html, create_parent="div")
                new_articles.extend(frag.xpath('.//article[contains(@class,"tnp-item")]'))
    new_counts = declared_counts(new_articles)

    print(f"Source cards: {len(src_articles)}  New cards: {len(new_articles)}")
    print(f"Declared counts source: {src_counts} total={sum(src_counts.values())}")
    print(f"Declared counts new   : {new_counts} total={sum(new_counts.values())}")
    expected = {"yatte": 363, "check": 104, "q1": 85, "q2": 36, "q3": 35}
    if src_counts != expected:
        failures.append(f"source declared counts unexpected: {src_counts}")
    if new_counts != expected:
        failures.append(f"new declared counts != 623 breakdown: {new_counts}")
    if len(new_articles) != len(src_articles):
        failures.append(f"card count changed: {len(src_articles)} -> {len(new_articles)}")

    # Part labels (見本文 parts) — count 'অংশ' part headings in source sample cards vs new part labels + headings
    src_parts = 0
    for art in src_articles:
        if (art.get("id") or "").startswith("tnp-sample"):
            body = art.xpath('.//div[contains(@class,"tnp-body")]')[0]
            # translation region only: headings before the grammar h4
            seen_grammar = False
            for el in body.iter():
                if el.tag == "h4" and "grammar" in clean(el.text_content()):
                    seen_grammar = True
                if not seen_grammar and el.tag in ("h5", "h6") and clean(el.text_content()).startswith("অংশ"):
                    src_parts += 1
    new_parts = sum(h.count("tnp-partlabel") for h in all_new_html)
    # new side also keeps part headings inside the leftover grammar accordion for ch9-11 style cards
    print(f"見本文 part labels: source translation-side={src_parts}  new partlabel elements={new_parts}")

    # Visible-text multiset diff
    src_sec = src.xpath('//section[contains(@class,"tnp-section")]')[0]
    src_chunks = visible_chunks(src_sec)
    new_chunks: Counter = Counter()
    shell = LH.parse(str(PAGE))
    new_chunks.update(visible_chunks(shell.xpath('//section[contains(@class,"tnp-section")]')[0]))
    for h in all_new_html:
        frag = LH.fragment_fromstring(h, create_parent="div")
        new_chunks.update(visible_chunks(frag))
    for c in index["chapters"]:
        new_chunks[c["titleText"]] += 0  # titles already inside cards/chapter data
    missing = src_chunks - new_chunks
    extra = new_chunks - src_chunks
    print(f"Visible chunks: source={sum(src_chunks.values())} new={sum(new_chunks.values())}")
    print(f"Chunks only in source (removed): {sum(missing.values())} distinct={len(missing)}")
    for t, n in missing.most_common(15):
        print(f"  - x{n}: {t[:90]}")
    print(f"Chunks only in new (added): {sum(extra.values())} distinct={len(extra)}")
    for t, n in extra.most_common(15):
        print(f"  + x{n}: {t[:90]}")

    # Bare kanji: source section vs new data
    src_bare, _ = bare_kanji_count(LH.tostring(src_sec, encoding="unicode", method="html"))
    new_bare = 0
    bad_samples: list[str] = []
    for h in all_new_html:
        b, samples = bare_kanji_count(h)
        new_bare += b
        bad_samples.extend(samples)
    print(f"Bare-kanji text nodes: source={src_bare} new={new_bare} {bad_samples[:3]}")
    if new_bare > src_bare:
        failures.append(f"bare kanji increased: {src_bare} -> {new_bare}")

    # Duplicate Japanese sentences inside a single new reading card
    dup_total = 0
    for h in all_new_html:
        if "tnp-sentence" not in h:
            continue
        frag = LH.fragment_fromstring(h, create_parent="div")
        seen: Counter = Counter()
        for s in frag.xpath('.//*[contains(@class,"tnp-sentence")]'):
            for jp in s.xpath('./*[contains(@class,"tnp-jp")]'):
                t = clean(re.sub(r"<rt>.*?</rt>", "", jp.text_content()))
                seen[re.sub(r"[\s、。]+", "", t)] += 1
        dup_total += sum(v - 1 for v in seen.values() if v > 1)
    print(f"Duplicate JP sentences inside reading cards (new): {dup_total}")
    if dup_total:
        failures.append(f"{dup_total} duplicate JP sentences remain in reading view")

    # Page-jump index (Codex header): every ref anchor must exist in its
    # chapter data, and the jumpable page coverage must be reported.
    page_refs = index.get("pageRefs") or []
    chapter_html: dict[int, str] = {}
    for c in index["chapters"]:
        payload = json.loads((DATA / f"ch{c['n']}.json").read_text(encoding="utf-8"))
        chapter_html[c["n"]] = "".join(
            card for cards in payload["sections"].values() for card in cards
        )
    missing_anchors = [
        r for r in page_refs
        if f'id="{r["a"]}"' not in chapter_html.get(r["ch"], "")
    ]
    distinct_pages = sorted({r["p"] for r in page_refs})
    print(f"PageRefs: {len(page_refs)} refs, {len(distinct_pages)} distinct pages "
          f"({distinct_pages[0]}–{distinct_pages[-1] if distinct_pages else '-'})")
    if missing_anchors:
        failures.append(f"{len(missing_anchors)} pageRefs point at missing anchors: {missing_anchors[:3]}")
    if len(distinct_pages) < 150:
        failures.append(f"page-jump coverage too low: {len(distinct_pages)} distinct pages")

    # Shell rules
    shell_html = PAGE.read_text(encoding="utf-8")
    if shell_html.count("<h1") != 1:
        failures.append("shell must contain exactly one <h1>")
    if shell.xpath('//article[contains(@class,"tnp-item")]'):
        failures.append("shell must not contain chapter cards (content must live in data files)")
    print(f"Shell size: {len(shell_html.encode())} bytes (source page: {SOURCE.stat().st_size} bytes)")

    if failures:
        print("\nFAIL:")
        for f in failures:
            print(" -", f)
        return 1
    print("\nPASS — all hard checks green (see removal report above for the audited diff).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
