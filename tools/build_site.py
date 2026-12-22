#!/usr/bin/env python3
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
from pathlib import Path

from build_shin_bunka import build as build_shin_bunka
from build_quartet_two import build as build_quartet_two

from sitecore.favicons import generate_favicons
from sitecore.htmltools import inject_assets, mark_bottom_navigation, visible_text_hash
from sitecore.linkcheck import find_broken_page_links
from sitecore.locales import build_localized_pages
from sitecore.postprocess import postprocess_site
from sitecore.search_index import build_search_index
from sitecore.seo import prepare_search_engine_files


ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {
    ".git", ".github", "_site", "android", "play-store", "node_modules",
    "tools", "src", "tests", "workers", ".venv", "venv", "__pycache__",
    "playwright-report", "test-results",
}
EXCLUDED_FILES = {
    ".gitignore", "package.json", "tsconfig.web.json", "tsconfig.worker.json",
    "tsconfig.types.json", "playwright.config.mjs", "lighthouserc.cjs",
    "wrangler.toml", "ARCHITECTURE.md", "SECURITY.md", "CNAME",
    "archive/home-full-legacy.html", "archive/tutor-section-legacy.html",
    "archive/admin-pre-learning-dashboard.html",
}

I18N_CSS = '<link rel="stylesheet" href="/assets/css/i18n.css?v=20261214.1">'
HOME_BRAND_CSS = '<link rel="stylesheet" href="/assets/css/home-brand.css?v=20260901.2">'
I18N_JS = '<script src="/assets/js/i18n.js?v=20261222.1"></script>'
I18N_UI_JS = '<script defer src="/assets/js/i18n-ui.js?v=20261214.1"></script>'
I18N_CONTENT_JS = '<script defer src="/assets/js/i18n-content.js?v=20261214.1"></script>'
PRO_CSS = '<link rel="stylesheet" href="/assets/css/pro-core.css?v=20260825">'
PRO_JS = '<script defer src="/assets/js/pro-core.js?v=20260825"></script>'
PLATFORM_TS = '<script type="module" src="/assets/js/ts/platform.js?v=20260825"></script>'
BOTTOM_NAV_CSS = '<link rel="stylesheet" href="/assets/css/bottom-navigation.css?v=20261020.3">'
BOTTOM_NAV_JS = '<script defer src="/assets/js/bottom-navigation.js?v=20261020.3"></script>'
COOKIE_CONSENT_CSS = '<link rel="stylesheet" href="/assets/css/cookie-consent.css">'
COOKIE_CONSENT_JS = '<script defer src="/assets/js/cookie-consent.js"></script>'
LEGACY_ORIGIN = "https://aponar-nihon.eu.cc"
PRODUCTION_ORIGIN = "https://app.aponar-nihon.workers.dev"
ORIGIN_REWRITE_SUFFIXES = {".html", ".js", ".json", ".xml", ".txt", ".webmanifest"}


def copy_static_tree(destination: Path) -> int:
    copied = 0
    destination.mkdir(parents=True, exist_ok=True)
    for source in ROOT.rglob("*"):
        rel = source.relative_to(ROOT)
        if any(part in EXCLUDED_DIRS for part in rel.parts):
            continue
        if source.is_file() and rel.as_posix() in EXCLUDED_FILES:
            continue
        if source.is_dir():
            (destination / rel).mkdir(parents=True, exist_ok=True)
            continue
        target = destination / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
        copied += 1
    return copied


def rewrite_production_origin(destination: Path) -> tuple[int, int, int]:
    changed_files = replacements = html_checks = 0
    for target in sorted(destination.rglob("*")):
        if not target.is_file() or target.suffix.lower() not in ORIGIN_REWRITE_SUFFIXES:
            continue
        try:
            text = target.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        if LEGACY_ORIGIN not in text:
            continue

        before_hash = visible_text_hash(text) if target.suffix.lower() == ".html" else None
        count = text.count(LEGACY_ORIGIN)
        updated = text.replace(LEGACY_ORIGIN, PRODUCTION_ORIGIN)

        if before_hash is not None:
            html_checks += 1
            if visible_text_hash(updated) != before_hash:
                raise RuntimeError(
                    f"Content integrity failure in {target.relative_to(destination)}: "
                    "production-origin rewrite changed visible educational text"
                )

        target.write_text(updated, encoding="utf-8", newline="\n")
        changed_files += 1
        replacements += count

    return changed_files, replacements, html_checks


# First-paint guard (2026-12-14): pages used to paint in their static
# default state (light theme, every Quartet chapter stacked) and only
# "fix themselves" seconds later, when end-of-body / deferred scripts
# applied the saved theme and hid the other chapters. On a slow phone
# the 1.6-1.7MB guide pages took ~10s to settle. This tiny inline
# script runs at the top of <head>, before first paint: it resolves
# the saved theme / Quartet chapter from localStorage + hash, stamps
# them on <html>, and the companion CSS + body script below make the
# very first paint already match the settled state. It also registers
# the service worker immediately (previously only on window load, and
# only from the 15 pages carrying app-shell.js) and reloads once when
# a new worker takes over a page that an old worker was controlling,
# so a deploy is picked up on the same visit instead of the next one.
# The reload is skipped on Sensei/auth routes so a live quiz or a
# sign-in flow is never interrupted.
FIRST_PAINT_CSS = (
    "<style id=\"an-first-paint-css\">"
    # Once the toolbar opens, the guide controls visibility with chapter.hidden.
    # A first-paint hint must never override a later chapter selection.
    + "".join(
        f'html[data-an-chapter="{n}"] #study-toolbar[hidden] ~ #study-content '
        f'[data-study-chapter]:not([data-study-chapter="{n}"])'
        "{display:none!important}"
        for n in range(8)
    )
    + "[data-study-chapter][hidden]{display:none!important}"
    + "</style>"
)

# Pages whose own theme script defaults to dark when nothing is saved
# (n3-grammar/n3-passage: saved || 'dark'). Matome follows the OS.
DARK_DEFAULT_PAGES = {"n3-grammar.html", "n3-passage.html"}
OS_THEME_PAGES = {"n3-matome-grammar.html"}


def first_paint_head(page_name: str) -> str:
    if page_name in DARK_DEFAULT_PAGES:
        default_theme = "'dark'"
    elif page_name in OS_THEME_PAGES:
        default_theme = "matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'"
    else:
        default_theme = "''"
    quartet = "quartet-study-guide" in page_name
    chapter_key = "quartet2StudyLastV1" if "n2-quartet-study-guide" in page_name else "quartetStudyLastV1"
    chapter_js = (
        "var m=/^#guide-([0-7])/.exec(location.hash),"
        f"s=m?m[1]:((localStorage.getItem('{chapter_key}')||'').match(/#guide-([0-7])/)||[])[1];"
        "d.dataset.anChapter=s||'0';"
        if quartet
        else ""
    )
    return (
        '<link rel="preload" as="script" href="/assets/js/i18n.js?v=20261222.1">'
        '<script id="an-first-paint">(function(){try{'
        "var d=document.documentElement,"
        "k=['tryN3Theme','n3MatomeTheme','aponarNihonTheme','n4GrammarTheme'],t='';"
        "for(var i=0;i<k.length;i++){var v=localStorage.getItem(k[i]);"
        "if(v==='dark'||v==='light'){t=v;break}}"
        f"if(!t)t={default_theme};"
        "if(t){d.dataset.anTheme=t;d.style.colorScheme=t;"
        "if(t==='dark')d.style.backgroundColor='#0c121b'}"
        + chapter_js
        + "if('serviceWorker' in navigator){"
        "var had=!!navigator.serviceWorker.controller;"
        "navigator.serviceWorker.register('/sw.js').catch(function(){});"
        "if(had&&!/^\\/(sensei|auth)/.test(location.pathname)){"
        "navigator.serviceWorker.addEventListener('controllerchange',function(){"
        "try{if(sessionStorage.getItem('an-sw-reloaded'))return;"
        "sessionStorage.setItem('an-sw-reloaded','1')}catch(e){}"
        "location.reload()})}}"
        "}catch(e){}})();</script>"
        + FIRST_PAINT_CSS
    )


FIRST_PAINT_BODY = (
    '<script id="an-first-paint-body">(function(){try{'
    "var t=document.documentElement.dataset.anTheme;"
    "if(t){document.body.dataset.theme=t;"
    "document.body.classList.toggle('dark',t==='dark')}}catch(e){}})();</script>"
)


def inject_first_paint(html: str, page_name: str) -> str:
    if 'id="an-first-paint"' in html or "<head" not in html.lower():
        return html
    enhanced, count = re.subn(
        r"(<head\b[^>]*>)",
        lambda m: m.group(1) + first_paint_head(page_name),
        html,
        count=1,
        flags=re.I,
    )
    if not count:
        return html
    enhanced = re.sub(
        r"(<body\b[^>]*>)",
        lambda m: m.group(1) + FIRST_PAINT_BODY,
        enhanced,
        count=1,
        flags=re.I,
    )
    return enhanced


def inject_professional_assets(destination: Path) -> tuple[int, int]:
    changed = checked = 0
    for page in sorted(destination.rglob("*.html")):
        if page == destination / "sensei-join.html":
            continue
        html = page.read_text(encoding="utf-8")
        before_hash = visible_text_hash(html)
        enhanced = inject_first_paint(html, page.name)
        enhanced = inject_assets(
            enhanced,
            (I18N_CSS, HOME_BRAND_CSS, I18N_JS, I18N_UI_JS, I18N_CONTENT_JS, PRO_CSS, PRO_JS, PLATFORM_TS, BOTTOM_NAV_CSS, BOTTOM_NAV_JS),
        )
        enhanced = mark_bottom_navigation(enhanced)
        enhanced = inject_assets(enhanced, (COOKIE_CONSENT_CSS, COOKIE_CONSENT_JS))
        if enhanced == html:
            continue
        after_hash = visible_text_hash(enhanced)
        checked += 1
        if before_hash != after_hash:
            raise RuntimeError(
                f"Content integrity failure in {page.relative_to(destination)}: "
                "visible text changed during asset injection"
            )
        page.write_text(enhanced, encoding="utf-8", newline="\n")
        changed += 1
    return changed, checked


def build(destination: Path, check_links: bool = False) -> int:
    if destination.exists():
        shutil.rmtree(destination)

    compiled = ROOT / "assets" / "js" / "ts" / "platform.js"
    if not compiled.exists():
        raise RuntimeError(
            "TypeScript runtime missing. Run npm run build:ts before the Python site build."
        )

    build_shin_bunka()
    build_quartet_two()
    copied = copy_static_tree(destination)
    subprocess.run(["node", str(ROOT / "tools/build_sensei_locales.mjs"), str(destination)], check=True)
    favicon_files = generate_favicons(ROOT, destination)
    origin_files, origin_replacements, origin_html_checks = rewrite_production_origin(destination)
    injected, injection_checked = inject_professional_assets(destination)
    changed, post_checked, repaired, secured = postprocess_site(destination)
    localized_pages, localized_clusters, localized_nodes = build_localized_pages(destination)
    canonicals, noindex, seo_checked, verification, sitemap_urls = prepare_search_engine_files(destination, ROOT)
    indexed = build_search_index(
        destination,
        destination / "assets" / "data" / "search-index.json",
    )

    print(f"Copied files: {copied}")
    print(f"Favicon set generated from logo.png: {', '.join(favicon_files)}")
    print(f"Production-origin files rewritten: {origin_files}")
    print(f"Production-origin references rewritten: {origin_replacements}")
    print(f"HTML pages enhanced: {injected}")
    print(
        "Content-integrity checks passed: "
        f"{origin_html_checks + injection_checked + post_checked + seo_checked}"
    )
    print(f"HTML pages post-processed: {changed}")
    print(f"Internal links repaired safely: {repaired}")
    print(f"_blank links hardened: {secured}")
    print(f"Localized HTML pages: {localized_pages}")
    print(f"Localized hreflang clusters: {localized_clusters}")
    print(f"Reviewed text nodes localized at build time: {localized_nodes}")
    print(f"SEO canonical pages: {canonicals}")
    print(f"SEO noindex pages: {noindex}")
    print(f"Search Console verification injected: {'yes' if verification else 'no'}")
    print(f"Sitemap URLs: {sitemap_urls}")
    print(f"Search-index pages: {indexed}")

    if check_links:
        broken = find_broken_page_links(destination)
        print(f"Internal page-link warnings: {len(broken)}")
        for page, href in broken[:60]:
            print(f"  WARN {page} -> {href}")

    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build Aponar Nihon as a safe, optimized static site."
    )
    parser.add_argument("--out", default="_site")
    parser.add_argument("--check-links", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    return build(out.resolve(), check_links=args.check_links)


if __name__ == "__main__":
    raise SystemExit(main())
