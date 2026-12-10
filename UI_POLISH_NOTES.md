# Sensei Hub UI Polish v2 — notes (Muse, 2026-12-10)

Visual layer only. No logic, ids, test selectors, i18n strings or content changed.
Pattern language adapted from the REA study of Kahoot/Gimkit/Mentimeter
(colour+shape answer tiles, stage depth, lobby chips, medal podium) —
all CSS below is original code written for this repo.

## Files changed
- `assets/css/sensei-quiz.css` — appended "SENSEI POLISH v2" section:
  - Answer tiles: `div.play-options > .quiz-button` become 2-column game tiles,
    six colourways (crimson/blue/amber/green/purple/teal gradients, deep
    offset shadow), white shape glyphs via `::before` clip-path
    (triangle/diamond/circle/square), staggered tile-in animation,
    hover lift + physical press state.
  - Question counter as gradient pill; prompt weight/shadow; glowing timer bar.
  - Lobby roster: pill chips with coloured avatar dots, staggered pop-in.
  - Leaderboard rows as cards; #1 row gold-tinted with gold rank badge.
  - Podium: gold centre step (9.5rem, star, glow), silver/bronze steps.
  - Share screen: QR card float-in + glow ring; PIN as gradient display text.
  - Hub: hero sheen sweep, card hover lift, primary-button glow, input focus ring.
  - Score line as gradient text. Reduced-motion coverage extended.
- `assets/css/sensei-join.css` — appended join polish: page float-in, hero
  sheen, jumbo centred PIN input (2.1rem, letter-spaced), chunkier fields,
  gradient submit with press state, status pill.
- `assets/css/sensei-mode.css` — appended onboarding/teacher polish: hero
  sheen, current-step pulse, choice-card hover/press + selected icon pop,
  button feedback, teacher stat numerals as gold gradient text.
- Cache-busters bumped: `sensei-quiz.css?v=4` (sensei-hub.html,
  assets/js/sensei-join.js), `sensei-mode.css?v=3` (index.html,
  sensei-hub.html, onboarding.html, profile.html),
  `sensei-join.css?v=2` (sensei-join.html).

## Delivery checklist (for whoever pushes)
1. Push these exact files as one PR; run the Sensei suite (must stay 18/18)
   and the usual checks; merge under the standing rule (pre-existing reds only).
2. Take 390px screenshots: hub dashboard, quiz share/QR, join screen,
   live question (tiles), lobby, leaderboard, podium — verify visually
   before reporting done.
3. Live-check `sensei-join.html` and the hub after deploy.
