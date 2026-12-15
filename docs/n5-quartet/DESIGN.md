# Aponar Nihon — N5 Studio & QUARTET Reader design system

## Reference and evidence
- Live reference: https://app.aponar-nihon.workers.dev/n3 (Kyoto × Tokyo, fetched in this design pass with Firecrawl, live HTTP 200).
- Reference source: [n3.html](https://github.com/sammir03-bot/Aponar-Nihon-/blob/221998db7e7cd50154d585e35400ff1254baa3ba/n3.html) and assets/css/n3-home-kyoto.css.
- Live branding extraction: dark background #080E1C, secondary #111E35, mint #77ECD5, foreground #F4F6FF; primary button foreground #082436. Reported heading Georgia, body Arial with Bengali/Japanese and multilingual fallbacks; reported h1 60px, h2 25px, body 16px; base spacing unit 4px, radius 13px. These are extracted reference values, not proposed N5 exact dimensions.
- Live screenshot capture returned a signed media URL but opening the pixels was blocked. Visual fidelity and actual spacing are not independently verified. Source HTML confirms course/filter/planner/practice hierarchy, day/night controls and shared an-landscape-tone preference.
- Existing logo: https://app.aponar-nihon.workers.dev/logo.png. Existing N5 six SVG book artworks under assets/images/learning/ remain in use. No new images/fonts or external asset dependencies added.

## Implemented adaptation
| Role | Day (N5 proposal) | Night (reference-aligned) |
| --- | --- | --- |
| Canvas | #f4f2ed | #080e1c |
| Surface | #fffefa | #111e35 |
| Text | #23352f | #f4f6ff |
| Muted text | #52655d | #b9c7d8 |
| Accent | #245b4a | #77ecd5 |
| Border | #d6ddd3 | #34425a |
| Hero accent | #e8aab1 | #e8aab1 |

N5 uses its existing Bengali/Japanese font stack and local artwork rather than loading the full N3 font payload. Proposed spacing 8–24px, course art 640:300, primary actions at least 44px, responsive 3/2/1 cards. The hero, saved progress, all six real resource cards, category filters, search, weekly checklist, and existing dock remain functional. Day is fallback; saved day/night preference is shared with N3. No backend or progress keys are modified.

QUARTET I uses the existing light paper palette, QUARTET II its existing dark palette. Inside each original sentence, read top-to-bottom: label, Japanese source with ruby (20–25px), meaning (16–18px), explanation (15px, tinted panel). Chapter accent colors remain. Single column keeps the source and explanation together on mobile. CSS is screen-only, preserves printed content and all source markup.

## Implementation / verification
- assets/css/n5-studio.css: N5-only skin and night mode.
- assets/js/n5-studio-tone.js: optional theme preference; no data requests.
- assets/css/quartet-studio.css: scoped passage reader rules.
- tests/learning-library.spec.mjs and tests/quartet-study.spec.mjs: 320px checks, theme persistence and original ruby/note visibility.
- Prior PR #221 logs showed the initial new targeted tests completed without reported failures. Existing chapter-navigation failures and bottom-dock keyboard failures remain in broader suites. New theme change needs fresh CI and real mobile/desktop screenshot review.
- No Chrome performance trace or Core Web Vitals measurements were available in this session. No measured speed improvement is claimed.
