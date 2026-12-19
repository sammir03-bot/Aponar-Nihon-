from __future__ import annotations

import datetime
import html as html_lib
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import quote

from sitecore.htmltools import visible_text_hash
from sitecore.locales import SUPPORTED_LANGUAGES, localized_route_for_page, page_key
from sitecore.search_index import should_index


PRODUCTION_ORIGIN = "https://app.aponar-nihon.workers.dev"
VERIFICATION_FILE = Path(__file__).resolve().parents[1] / "google-site-verification.txt"


def _clean_public_path(path: Path, root: Path) -> str:
    """Return the URL path Cloudflare Static Assets actually serves.

    wrangler.toml uses html_handling = "auto-trailing-slash", so public HTML
    files are exposed as clean URLs (for example /n5-grammar, not
    /n5-grammar.html). Canonicals and the sitemap must match that final URL.
    """
    rel = path.relative_to(root).as_posix()
    if rel == "index.html":
        return "/"
    if rel.endswith("/index.html"):
        rel = rel[: -len("index.html")]
    elif rel.endswith(".html"):
        rel = rel[:-5]
    return "/" + quote(rel, safe="/-._~")


def _url_for(path: Path, root: Path) -> str:
    return f"{PRODUCTION_ORIGIN}{_clean_public_path(path, root)}"


def _load_verification_token() -> str:
    raw = os.environ.get("GOOGLE_SITE_VERIFICATION", "").strip()
    if not raw and VERIFICATION_FILE.exists():
        for line in VERIFICATION_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                raw = line
                break
    if not raw:
        return ""

    match = re.search(
        r'name=["\']google-site-verification["\'][^>]*content=["\']([^"\']+)["\']',
        raw,
        flags=re.IGNORECASE,
    )
    if not match:
        match = re.search(
            r'content=["\']([^"\']+)["\'][^>]*name=["\']google-site-verification["\']',
            raw,
            flags=re.IGNORECASE,
        )
    return (match.group(1) if match else raw).strip()


_ROBOTS_META_RE = re.compile(r"<meta\b[^>]*>", flags=re.IGNORECASE)
_META_NAME_RE = re.compile(r'\bname=["\']([^"\']*)["\']', flags=re.IGNORECASE)
_META_CONTENT_RE = re.compile(r'\bcontent=["\']([^"\']*)["\']', flags=re.IGNORECASE)


def declares_noindex(document: str) -> bool:
    """True when the page itself ships a robots noindex directive.

    should_index() only knows file names/slugs, so pages that declare
    noindex in their own source (legacy N5 part pages, SSW subpages,
    sensei-projector, ...) used to pass it: they received a canonical
    and a sitemap entry next to their noindex meta — contradictory
    signals that waste crawl budget on a site Google barely crawls.
    The page's own directive wins.
    """
    for tag in _ROBOTS_META_RE.findall(document):
        name = _META_NAME_RE.search(tag)
        if not name or name.group(1).strip().lower() != "robots":
            continue
        content = _META_CONTENT_RE.search(tag)
        if content and "noindex" in content.group(1).lower():
            return True
    return False


def _inject_head_snippet(document: str, snippet: str) -> str:
    if snippet in document or "</head" not in document.lower():
        return document
    return re.sub(
        r"</head\s*>",
        "\n" + snippet + "\n</head>",
        document,
        count=1,
        flags=re.IGNORECASE,
    )


def apply_seo_metadata(root: Path) -> tuple[int, int, int, bool]:
    """Inject non-visible SEO metadata while proving visible content is unchanged."""
    canonical_count = noindex_count = checked = 0
    token = _load_verification_token()
    verification_injected = False

    for page in sorted(root.rglob("*.html")):
        document = page.read_text(encoding="utf-8")
        before_hash = visible_text_hash(document)
        updated = document

        if should_index(page, root) and not declares_noindex(document):
            canonical = _url_for(page, root)
            canonical_tag = re.compile(
                r'<link\b(?=[^>]*\brel=["\']canonical["\'])[^>]*>',
                flags=re.IGNORECASE,
            )
            snippet = f'<link rel="canonical" href="{html_lib.escape(canonical, quote=True)}">'
            if canonical_tag.search(updated):
                prior = updated
                updated = canonical_tag.sub(snippet, updated, count=1)
                if updated != prior:
                    canonical_count += 1
            else:
                prior = updated
                updated = _inject_head_snippet(updated, snippet)
                if updated != prior:
                    canonical_count += 1
        else:
            # Non-indexable pages must not declare a canonical: canonical +
            # noindex are conflicting signals, and some source pages (e.g.
            # dashboard) ship a self-canonical that would survive otherwise.
            updated = re.sub(
                r'<link\b(?=[^>]*\brel=["\']canonical["\'])[^>]*>\s*',
                "",
                updated,
                flags=re.IGNORECASE,
            )
            if not re.search(
                r'<meta\b[^>]*name=["\']robots["\'][^>]*>', updated, flags=re.IGNORECASE
            ):
                prior = updated
                updated = _inject_head_snippet(
                    updated,
                    '<meta name="robots" content="noindex,nofollow">',
                )
                if updated != prior:
                    noindex_count += 1

        if page.name == "index.html" and page.parent == root and token:
            verification = (
                '<meta name="google-site-verification" content="'
                + html_lib.escape(token, quote=True)
                + '">'
            )
            prior = updated
            updated = _inject_head_snippet(updated, verification)
            if updated != prior:
                verification_injected = True

        if updated != document:
            checked += 1
            if visible_text_hash(updated) != before_hash:
                raise RuntimeError(
                    f"Content integrity failure in {page.relative_to(root)}: "
                    "SEO metadata changed visible educational text"
                )
            page.write_text(updated, encoding="utf-8", newline="\n")

    return canonical_count, noindex_count, checked, verification_injected


_ALTERNATE_TAG_RE = re.compile(
    r'<link\b(?=[^>]*\brel=["\']alternate["\'])[^>]*>',
    flags=re.IGNORECASE,
)
_HREFLANG_ATTR_RE = re.compile(r'\bhreflang=["\']([^"\']+)["\']', flags=re.IGNORECASE)
_HREF_ATTR_RE = re.compile(r'\bhref=["\']([^"\']+)["\']', flags=re.IGNORECASE)


def _declared_alternates(document: str) -> list[tuple[str, str]]:
    """The hreflang cluster a built page declares about itself, in order."""
    alternates: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for tag in _ALTERNATE_TAG_RE.findall(document):
        language = _HREFLANG_ATTR_RE.search(tag)
        href = _HREF_ATTR_RE.search(tag)
        if not language or not href:
            continue
        pair = (language.group(1), href.group(1))
        if pair not in seen and pair[1].startswith(PRODUCTION_ORIGIN):
            seen.add(pair)
            alternates.append(pair)
    return alternates


def _git_commit_dates(source_root: Path) -> dict[str, str]:
    """Latest commit date (YYYY-MM-DD) per repo-relative path, from git log.

    Source-file mtimes are useless in CI: checkout stamps every file with
    the build date, so every page claimed to change on deploy day. Commit
    dates survive checkout (the deploy workflow uses fetch-depth: 0).
    Returns {} when git history is unavailable, so callers can fall back.
    """
    try:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(source_root),
                "log",
                "--date=short",
                "--format=commit %cs",
                "--name-only",
            ],
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return {}
    if result.returncode != 0:
        return {}
    dates: dict[str, str] = {}
    current = ""
    for line in result.stdout.splitlines():
        if line.startswith("commit "):
            current = line[len("commit ") :].strip()
        elif line.strip() and current:
            # git log is newest-first: first sighting is the latest change.
            dates.setdefault(line.strip(), current)
    return dates


def _lastmod_map(root: Path, source_root: Path) -> dict[Path, str]:
    """Honest lastmod per built page, derived from source change dates.

    A page's content changes when its sources change: for a Bangla page that
    is the master HTML file itself; for a localized page it is the master or
    that language's reviewed pack, whichever changed most recently. Dates come
    from git commit history (see _git_commit_dates); file mtimes are only a
    fallback for files git does not know. Build timestamps are never used —
    localized files are rewritten on every build, so their own mtimes would
    claim a change that did not happen.
    """
    git_dates = _git_commit_dates(source_root)

    def stamp(path: Path) -> str:
        try:
            rel = path.relative_to(source_root).as_posix()
        except ValueError:
            rel = ""
        if rel in git_dates:
            return git_dates[rel]
        try:
            return datetime.date.fromtimestamp(path.stat().st_mtime).isoformat()
        except OSError:
            return ""

    route_master: dict[str, tuple[Path, str]] = {}
    for page in sorted(source_root.rglob("*.html")):
        rel = page.relative_to(source_root)
        if rel.parts and rel.parts[0] in SUPPORTED_LANGUAGES:
            continue
        route = localized_route_for_page(page, source_root).as_posix()
        if route == ".":
            route = ""
        route_master.setdefault(route, (page, page_key(page, source_root)))

    lastmods: dict[Path, str] = {}
    for page in sorted(root.rglob("*.html")):
        rel = page.relative_to(root)
        candidates: list[Path] = []
        if (
            rel.parts
            and rel.parts[0] in SUPPORTED_LANGUAGES
            and page.name == "index.html"
        ):
            language = rel.parts[0]
            route = "/".join(rel.parts[1:-1])
            master = route_master.get(route)
            if master is not None:
                master_path, key = master
                candidates.append(master_path)
                pack = (
                    source_root
                    / "assets"
                    / "i18n"
                    / "pages"
                    / f"{key}.{language}.json"
                )
                if pack.exists():
                    candidates.append(pack)
        else:
            candidates.append(source_root / rel)
        dates = [stamp(candidate) for candidate in candidates]
        dates = [date for date in dates if date]
        if dates:
            lastmods[page] = max(dates)
    return lastmods


def build_sitemap(root: Path, source_root: Path | None = None) -> int:
    # A page that declares noindex must not be listed: sitemap inclusion
    # tells Google "index this" while the meta tag says the opposite.
    pages = []
    for page in sorted(root.rglob("*.html")):
        if not should_index(page, root):
            continue
        document = page.read_text(encoding="utf-8")
        if declares_noindex(document):
            continue
        pages.append((page, document))
    lastmods = _lastmod_map(root, source_root) if source_root is not None else {}
    body = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ]
    for page, document in pages:
        url = _url_for(page, root)
        lines = [f"    <loc>{html_lib.escape(url)}</loc>"]
        if page in lastmods:
            lines.append(f"    <lastmod>{lastmods[page]}</lastmod>")
        # Mirror the page's own hreflang cluster into the sitemap so Google
        # sees the full language cluster even for pages it has not crawled.
        for language, href in _declared_alternates(document):
            lines.append(
                '    <xhtml:link rel="alternate" '
                f'hreflang="{html_lib.escape(language, quote=True)}" '
                f'href="{html_lib.escape(href, quote=True)}"/>'
            )
        body.append("  <url>\n" + "\n".join(lines) + "\n  </url>")
    body.append("</urlset>")
    (root / "sitemap.xml").write_text("\n".join(body) + "\n", encoding="utf-8")
    return len(pages)


AI_SEARCH_CRAWLERS = (
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "ClaudeBot",
    "PerplexityBot",
    "Google-Extended",
)


def build_robots(root: Path) -> None:
    # Auth/account pages (auth-callback, dashboard, reset-password) are NOT
    # disallowed here on purpose: they carry noindex meta tags, and a robots
    # Disallow would stop crawlers from ever reading those tags. Allow crawl
    # + noindex is Google's recommended combination for such pages.
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /archive/",
        "",
    ]
    for crawler in AI_SEARCH_CRAWLERS:
        lines += [f"User-agent: {crawler}", "Allow: /", ""]
    lines.append(f"Sitemap: {PRODUCTION_ORIGIN}/sitemap.xml")
    (root / "robots.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def prepare_search_engine_files(
    root: Path, source_root: Path | None = None
) -> tuple[int, int, int, bool, int]:
    canonicals, noindex, checked, verified = apply_seo_metadata(root)
    sitemap_urls = build_sitemap(root, source_root)
    build_robots(root)
    return canonicals, noindex, checked, verified, sitemap_urls
