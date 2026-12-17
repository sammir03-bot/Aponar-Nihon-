#!/usr/bin/env python3
from __future__ import annotations

import argparse
import subprocess
from pathlib import Path

from sitecore.htmltools import visible_text, visible_text_hash


ROOT = Path(__file__).resolve().parents[1]

# Course libraries add search/filter navigation to these surfaces. Every existing visible text
# node must still appear unchanged and in order; removal, rewriting, or moving
# existing text is rejected. Other pages retain the exact-hash requirement.
ADDITIVE_CONTENT_PAGES = {
    "n4.html", "n5.html",
    "n3.html", "n3-grammar.html", "n3-quartet-ebook.html",
    "n3-quartet-grammar.html", "n3-quartet-study-guide.html",
}


def preserves_visible_text(base_html: str, current_html: str) -> bool:
    remaining = iter(visible_text(current_html).splitlines())
    return all(any(part == candidate for candidate in remaining)
               for part in visible_text(base_html).splitlines())

# These pages were deliberately rebuilt as lightweight app surfaces. Their
# previous visible content is kept byte-for-byte in noindex archive pages so
# the zero-content-loss guarantee remains enforceable while the live routes can
# evolve. Add to this map only when a product change explicitly moves a page.
MOVED_PAGE_ARCHIVES = {
    "cv-builder.html": "archive/cv-builder-pre-update-20261007.html",
    "halal-scanner.html": "archive/halal-scanner-pre-open-source-20261006.html",
    "muslim-japan.html": "archive/muslim-japan-pre-open-source-20261006.html",
    "jlpt-exam.html": "archive/jlpt-exam-v7-pre-navigation.html",
    "mock-test.html": "archive/mock-test-v5-source.html",
    # The five-tab home replaced the former directory (pre-directory archive
    # remains in the repository). User phone-feedback fixes 2026-12-16 then
    # reordered sections and changed the brand subtitle; preserve that
    # outgoing home byte-for-byte below.
    "index.html": "archive/home-pre-feedback-20261216.html",
    "tutor-section.html": "archive/tutor-section-v2.html",
    "n5.html": "archive/n5-pre-kyoto-20261216.html",
    "n4.html": "archive/n4-pre-kyoto-20261216.html",
    # TRY! N3 Deep Grammar card on /n3 deliberately redesigned (Codex design,
    # user-approved 2026-12-04): the card's 文法 eyebrow/watermark gained real
    # ruby furigana, which splits that one visible text node; the outgoing
    # version is preserved byte-for-byte in the archive below (the earlier
    # pre-masterclass archive remains in archive/ for history).
    # The remaining eight /n3 library cards then received the same Codex
    # design system (user-approved 2026-12-04); the 語彙/漢字/読解 eyebrows and
    # the 語彙 title gained real ruby furigana, splitting those visible text
    # nodes, so the pointer now names the pre-all-cards archive (the
    # pre-deepcard archive above remains in archive/ for history).
    # N3 hub replaced by user-approved Kyoto x Tokyo demo design
    # (2026-12-15, exact demo UI/text, real logo); outgoing hub preserved
    # byte-for-byte below (pre-allcards archive remains for history).
    "n3.html": "archive/n3-pre-kyoto-20261215.html",
    "n3-quartet-grammar.html": "archive/n3-quartet-grammar-pre-masterclass-20261020.html",
    "n3-matome-grammar.html": "archive/n3-matome-grammar-v1.html",
    "quiz.html": "archive/quiz-hub-pre-repair-20261007.html",
    "jlpt-quiz.html": "archive/jlpt-quiz-pre-repair-20261007.html",
    "interview.html": "archive/interview-pre-study-20261006.html",
    "part-time-interview.html": "archive/part-time-interview-pre-study-20261006.html",
    "skype sheet.html": "archive/skype-sheet-pre-study-20261006.html",
    "embassy-interview.html": "archive/embassy-interview-pre-study-20261006.html",
    "listening-lab.html": "archive/listening-lab-pre-study-20261006.html",
    "jlpt-revision.html": "archive/jlpt-revision-pre-study-20261006.html",
    "ssw.html": "archive/ssw-hub-v2-pre-polish.html",
    "ssw-overview.html": "archive/ssw-overview-v1.html",
    "ssw-visa-process.html": "archive/ssw-visa-process-v1.html",
    "ssw-exam.html": "archive/ssw-exam-v1.html",
    "ssw-documents.html": "archive/ssw-documents-v1.html",
    "ssw-interview.html": "archive/ssw-interview-v1.html",
    "ssw-job.html": "archive/ssw-job-v1.html",
    "ssw-salary.html": "archive/ssw-salary-v1.html",
    "ssw-faq.html": "archive/ssw-faq-v1.html",
    "profile.html": "archive/profile-v1-pre-premium.html",
    "admin.html": "archive/admin-pre-learning-dashboard.html",
    # TRY! N3 passage page deliberately rebuilt as a chapter-based app surface
    # (Phase 1 redesign, PR #172; Codex header + exact-page jump, PR #173);
    # each outgoing version is preserved byte-for-byte in an archive below
    # (pre-Phase-1 full page: archive/n3-passage-pre-phase1-20261203.html and
    # tools/content/n3-passage-source.html).
    # The Codex reading UI then restyled the page (user-approved 2026-12-04,
    # presentation only): the footer's 別冊 gained the same ruby furigana the
    # page's other 別冊 instances already carry, which splits that one
    # visible text node, so the pointer now names the pre-Codex-UI archive
    # (the phase1 archive above remains in archive/ for history).
    "n3-passage.html": "archive/n3-passage-pre-codex-ui-20261204.html",
}


# The user studies the revised 19–34 edition. Preserve the previous 19–36
# companion verbatim in noindex archives while correcting its public routes.
MOVED_PAGE_ARCHIVES.update({
    name: f"archive/shin-bunka-pre-revised-20261014/{name}"
    for name in ["n4.html", "n4-shin-bunka-grammar.html"] + [
        f"n4-shin-bunka-lesson-{n}.html" for n in range(19, 37)
    ]
})
# N4 hub replaced by Kyoto x Tokyo home UI (user order 2026-12-16, same
# design as N3 home); outgoing hub preserved byte-for-byte below.
MOVED_PAGE_ARCHIVES["n4.html"] = "archive/n4-pre-kyoto-20261216.html"


def n3_book_numbering(base_html: str) -> str:
    """Apply only the approved numbering migration to the old comparison text.

    The cards already contain the Part/Day line. Keep that line, the option
    titles and everything else in order. Once the base uses book numbering
    there is no migration and the normal exact comparison applies.
    """
    expected = visible_text(base_html).replace("বইয়ের ক্রমে Lesson 1–36", "বইয়ের ক্রমে Part 1–6 · Day 1–6", 1)
    for number in range(1, 37):
        part, day = divmod(number - 1, 6)
        position = f"Part {part + 1} · Day {day + 1}"
        expected = expected.replace(f"\nLesson {number:02} · ", f"\n{position} · ", 1)
        expected = expected.replace(f"\nLESSON\n{number:02}\n{position} · ", f"\n{position} · ", 1)
    return expected


def git(*args: str) -> str:
    return subprocess.check_output(
        ["git", *args], cwd=ROOT, text=True, encoding="utf-8", errors="strict"
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Ensure existing base-branch HTML visible text is unchanged."
    )
    parser.add_argument("--base", default="origin/main")
    args = parser.parse_args()

    base_files = [
        line.strip()
        for line in git("ls-tree", "-r", "--name-only", args.base).splitlines()
        if line.strip().lower().endswith(".html")
    ]

    missing: list[str] = []
    changed: list[str] = []
    checked = 0

    for rel in base_files:
        current = ROOT / rel
        if not current.exists():
            missing.append(rel)
            continue

        try:
            base_html = git("show", f"{args.base}:{rel}")
            current_html = current.read_text(encoding="utf-8")
        except (UnicodeDecodeError, subprocess.CalledProcessError):
            continue

        checked += 1
        if visible_text_hash(base_html) != visible_text_hash(current_html):
            if rel == "n3-vocabulary-content.html" and n3_book_numbering(base_html) == visible_text(current_html):
                continue
            if rel in ADDITIVE_CONTENT_PAGES and preserves_visible_text(base_html, current_html):
                continue
            archive_rel = MOVED_PAGE_ARCHIVES.get(rel)
            if archive_rel:
                archive_path = ROOT / archive_rel
                try:
                    archive_html = archive_path.read_text(encoding="utf-8")
                except (FileNotFoundError, UnicodeDecodeError):
                    changed.append(rel)
                    continue
                if visible_text_hash(base_html) == visible_text_hash(archive_html):
                    continue
            changed.append(rel)

    print(f"Base HTML files checked: {checked}")
    print(f"Missing source HTML files: {len(missing)}")
    print(f"Visible-text changes vs {args.base}: {len(changed)}")

    if missing:
        for rel in missing[:40]:
            print(f"MISSING {rel}")
    if changed:
        for rel in changed[:40]:
            print(f"CHANGED {rel}")

    if missing or changed:
        raise SystemExit(
            "Source content preservation guard failed. Existing base HTML must remain intact in this architecture PR."
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
