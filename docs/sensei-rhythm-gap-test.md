# Sensei Hub — Rhythm Gap Test + Plan

> Spec Kit step 2–3: test current `main` against
> `docs/sensei-rhythm-spec.md` (R1–R25), then plan the fix as small
> ordered tasks. Baseline: `main` @ `f96addd` (PR #197 merged),
> tested 2026-12-13 by code inspection (file/line evidence) plus the
> existing Playwright mobile suite (counts at the end).

## Verdict summary

**25 requirements: 3 PASS · 12 PARTIAL · 10 FAIL.**

The skeleton is sound — phases, server-authoritative timing, early
reveal, same-order live options (PR #197), 500 ms polling, projector
tiles. What is missing is exactly the rhythm: no reading beat, no
personal feedback, no sound, reveal and leaderboard crammed together,
and three classroom killers (duplicate nicknames, no late join, one
disconnected phone blocks early reveal).

## Gap table

| Req | Verdict | Evidence (main @ f96addd) |
|---|---|---|
| R1 Lobby alive | PARTIAL | Teacher: QR/PIN, roster, count, lock/remove (`sensei-game.js:382-405`). Student: only "Waiting for the class…" (+ team) — no own-name confirmation, no class count (`sensei-game.js:399-403`). |
| R2 Duplicate nickname block | FAIL | Join validates name format/capacity/lock only; no nickname-uniqueness check (`sensei-room.ts:459-481`). Two "Sammir"s join freely. |
| R3 Late join | FAIL | Join refused unless live phase is `lobby` (`sensei-room.ts:462`: `room.phase !== 'lobby'` → `closed`). |
| R4 Get-ready countdown | FAIL | Start calls `beginQuestion` directly (`sensei-room.ts:342-347`, start handler in `update()`); phase enum has no get-ready (`sensei-room.ts:19`: lobby/question/reveal/intermission/finished). |
| R5 Reading phase | FAIL | `beginQuestion` sets `ends = now + timeLimit` immediately (`sensei-room.ts:344`); `question()` renders prompt + options + timer in one screen (`sensei-game.js:82-118`). Timer burns while students read. |
| R6 Same options everywhere | PASS | Live options sorted by `sort_order`, shuffle only for self-paced (`sensei-room.ts:121-130,298`); colour+shape per position in CSS (`.play-options > .quiz-button:nth-child(n)`, `sensei-quiz.css:318-329`). Fixed by PR #197. |
| R7 Timer urgency | PARTIAL | Seconds + shrinking bar exist (`sensei-game.js:100-116`); no last-5 s urgency state, no tick, no time-up beat (phase flips straight to reveal via `advance()`, `sensei-room.ts:377`). |
| R8 Locked-in + count | PARTIAL | Answered student sees only "Waiting…" — own choice not shown/confirmed (`sensei-game.js:117-118`). `answeredCount` is host-only in snapshot (`sensei-room.ts:284-285`); students get no X/Y. Host progress panel exists (`sensei-game.js:332-345`). |
| R9 Early reveal | PASS | Last answer triggers `toReveal` immediately (`sensei-room.ts:516-517`). (But see R10: "everyone" includes ghosts.) |
| R10 Disconnect tolerance | FAIL | No `lastSeen`/heartbeat anywhere in `sensei-room.ts`/`sensei-game.js` (grep: 0 hits); early-reveal check is `Object.values(room.players).every(...)` (`sensei-room.ts:517`) — one closed tab blocks it until timer expiry. |
| R11 Sequenced reveal | FAIL | Graded questions get **no chart** (aggregate only for polls/hidden, `sensei-room.ts:227`) and students never see which answer was correct — `answer` label is sent only to non-viewer/host (`sensei-room.ts:224`: `!viewer && ...`). Student reveal = prompt + "Correct/Incorrect" text (`sensei-review.js` `revealCard`). |
| R12 Personal feedback | FAIL | No per-question points, streak, or rank-change in snapshot (grep `streak`: 0 hits); only total-score ranks + `ownRank` (`sensei-room.ts:301-302`). Feedback = one Correct/Incorrect line inside reveal card. |
| R13 Leaderboard moment | PARTIAL | `intermission` leaderboard exists but **auto-mode only** (`sensei-room.ts:378-383`); manual Next skips it (`pastReveal`, `sensei-room.ts:369-373`) and reveal screen already embeds rankings (`sensei-game.js:410`). Top-5 + own rank present (`sensei-room.ts:301`). |
| R14 Teacher pacing | PARTIAL | One primary button per phase (Start/Skip/Next/Finish, `sensei-game.js:206-217`); auto-advance 5 s reveal + 5 s intermission (`sensei-room.ts:353,380`); pause only in auto. No beats to pace through yet (R4/R5/R12 missing). |
| R15 Progress visible | PARTIAL | "Question X / Y" on question screen (`sensei-game.js:86`); absent on reveal/leaderboard; hard cuts between phases (signature re-render, `sensei-game.js:44-48`). |
| R16 Podium step-by-step | FAIL | All 3 places render at once (`rankings(true)`, `sensei-game.js:283-293`; CSS order 2-1-3, `sensei-quiz.css:234-249`). Confetti = 12 static pieces (`sensei-celebration.js`). |
| R17 Winner + own result | PARTIAL | Finished screen: score, podium, own rank, rematch (host), retry-wrong (`sensei-game.js:418-433`) — but winner not celebrated by name, review dumped on same screen (`sensei-game.js:432`), no sound. |
| R18 Sound | FAIL | Zero audio code: grep `AudioContext\|oscillator\|new Audio` across `assets/js/sensei*.js` = 0 hits. Whole game is silent. |
| R19 Speed points default | PARTIAL | Formula exists but is opt-in (unchecked checkbox, `sensei-play.js:33,58`) so fixed points are the default; formula is non-standard `points×(0.5+0.3×fraction+0.2/(earlier+1))` (`sensei-room.ts:85-92`) — hard for a teacher to explain; elapsed includes reading time (no R5 yet). |
| R20 Self-paced feedback | FAIL | Answer advances instantly to next question (`nextSelf`, `sensei-room.ts:421-426`); correct/wrong only in end review. (Assignment hide-answers works and must be preserved.) |
| R21 Sync ≤1 s | PASS | Live polling 500 ms (`sensei-game.js:67`), signature-deduped re-render. Fixed by PR #197 (was 1500 ms). |
| R22 Projector rhythm | PARTIAL | Projector view + phone tiles exist (`sensei-projector.js`, tiles `sensei-game.js:85,142-149`) but inherit every missing beat (no reading, crammed reveal, instant podium). |
| R23 Accessible + localized | PARTIAL | Shape+colour+text options, tile aria-labels, reduced-motion respected in timer/confetti (`sensei-game.js:112`, `sensei-celebration.js:2`); 14-language play strings (`sensei-play-i18n.js`). But correct/wrong is small text only; new beats will need new strings ×14. |
| R24 Reconnect/refresh | PARTIAL | Student token persisted per PIN, auto-rejoin on refresh (`sensei-join.js:130,146-152`, `readToken` in `sensei-play-shared.js:56-61`). Teacher refresh/host-death in manual mode: no host heartbeat or takeover — students wait with no explanation state. |
| R25 Ungraded rhythm | PARTIAL | Polls/word-cloud/scale/ranking aggregates render as charts (`sensei-review.js` `aggregateView`) but with no reading beat and reveal+leaderboard crammed (R5/R13). No fake correct/points — that part is right. |

### Top failures (fix first)

1. **R5+R4 — no reading/get-ready beat.** Timer starts the instant the
   question appears; slow readers (the exact students Sensei Hub serves,
   reading Japanese) are punished before they start.
2. **R11+R12 — reveal teaches nothing, feedback says nothing.** A wrong
   student never learns the correct answer in live mode, and nobody
   sees +points/streak/rank movement. This is the emotional core of
   Kahoot and it is absent.
3. **R10+R3+R2 — classroom killers.** One closed tab stalls every
   question to full timer; a late student is locked out; duplicate
   nicknames make the leaderboard meaningless.
4. **R18 — silence.** No cues at all; the class gets no shared pulse.
5. **R13+R16 — leaderboard/podium have no moment.** Manual mode never
   shows a leaderboard screen; podium appears all at once.

## Plan: tasks grouped into 3 PRs by risk

Ordering rule: server payload changes and the client that renders them
must land together or behind backward-compatible fields — an old client
renders unknown phases via its `else` (finished) branch
(`sensei-game.js:418`), so new phases need client handling in the same
PR that emits them.

### PR A — Server rhythm core + minimal client handling (highest value, medium risk)

Files: `workers/api/src/sensei-room.ts`, `assets/js/sensei-game.js`,
`assets/js/sensei-projector.js`, `assets/js/sensei-play.js`,
`assets/js/sensei-play-i18n.js`, `tests/sensei-mode.spec.mjs`.

- **T1 (R4, R5, R14)** Add `getready` (3 s, first question) and
  `reading` (~5 s) phases: `beginQuestion` splits into
  reading → answer; alarm/`advance()` drives transitions; answer
  action rejected outside answer phase; snapshot exposes phase +
  `ends`; game/projector render reading (question only) and get-ready
  screens; host Skip works in reading (jump to options).
  *Test:* Playwright live game asserts options absent during reading,
  present after; answer during reading rejected; node test on room
  transitions if harness allows.
- **T2 (R11, R12, R13, R25)** Reveal payload: aggregate chart for
  graded choice questions, correct-answer label to students **at
  reveal only**, own pick, `pointsEarned`, `streak`, `rank`,
  `prevRank`; manual Next goes reveal → intermission (leaderboard) →
  next question; hide-answer mode suppresses label/points/rank as
  today. Client: sequenced reveal (chart → highlight), personal
  feedback beat, leaderboard-only screen.
  *Test:* Playwright 2-student game: wrong student sees correct label
  + chart counts + streak reset; correct student sees +points and
  rank change; hide-answer game leaks none of it (assert payload).
- **T3 (R10, R24)** `lastSeen` per player updated on any command/poll;
  early reveal counts only players seen within 10 s; stale players
  marked absent in host progress.
  *Test:* Playwright: 3rd context joins then closes; remaining two
  answering triggers reveal before timer.
- **T4 (R2, R3)** Join: reject duplicate nickname (case-insensitive)
  with new `nameTaken` error + join-form message ×14 languages; allow
  late join when not locked (enter current/next question, missed =
  null answers padded).
  *Test:* Playwright duplicate-name refusal; late join mid-game can
  answer next question and appears in ranks.
- **T5 (R19)** Speed points default ON at share time (checkbox
  pre-checked, teacher can untick for accuracy mode); formula becomes
  `round(points × (1 − 0.5 × elapsed/timeLimit))`, elapsed from
  options-appear (answer-phase start stored on room).
  *Test:* existing speed-bonus Playwright test updated; unit-check
  formula bounds (instant ≈ full, buzzer ≈ half).

### PR B — Client experience: sound, lobby, podium (low–medium risk, mostly additive)

Files: new `assets/js/sensei-sound.js`, `assets/js/sensei-game.js`,
`assets/js/sensei-celebration.js`, `assets/css/sensei-quiz.css`,
`assets/js/sensei-play-i18n.js`, `assets/js/sensei-join.js`,
`tests/sensei-mode.spec.mjs`.

- **T6 (R18)** `sensei-sound.js`: WebAudio synth cues (join pop,
  countdown beeps, options whoosh, last-5 tick, lock click, correct
  chime, wrong tone, leaderboard sting, podium fanfare), unlock on
  first gesture, mute toggle + persisted preference, no audio files.
  *Test:* Playwright asserts AudioContext created after gesture and
  mute persists; manual phone listen-through (owner).
- **T7 (R1, R8, R15)** Lobby: student own-name confirmation + class
  count (snapshot: player count for students); locked-in screen shows
  own choice + X/Y answered (snapshot: `answeredCount` for all in
  live); question counter on reveal/leaderboard.
  *Test:* Playwright two-context lobby/count assertions.
- **T8 (R16, R17, R7)** Podium sequence 3→2→1 with cues + confetti
  upgrade; winner screen (name big, own rank/score, review behind a
  button); timer last-5 s urgency styling.
  *Test:* Playwright finished game: places appear in order (timed
  assertions with reduced-motion off), review hidden until tapped.
- **T9 (R22, R23)** Projector renders new beats large; all new strings
  ×14 languages; RTL + reduced-motion pass.
  *Test:* projector Playwright test extended; i18n parity check
  (`tools/check_i18n_packs.py` or existing guard) green.

### PR C — Self-paced feedback + polish (low risk)

Files: `workers/api/src/sensei-room.ts`, `assets/js/sensei-game.js`,
`assets/js/sensei-play-i18n.js`, `tests/sensei-mode.spec.mjs`.

- **T10 (R20)** Self-paced per-question feedback beat (correct/wrong +
  correct answer + explanation + Next), suppressed for
  assignment hide-answers until deadline (existing guarantee).
  *Test:* Playwright self-paced feedback; assignment hidden-answers
  test still passes unchanged.
- **T11 (R14, R24)** Auto-mode beat timings tuned (reveal ~4 s,
  leaderboard ~5 s), pause covers reading/get-ready; teacher-absent
  waiting state for students in manual mode.
  *Test:* auto-advance Playwright test extended to full beat sequence.
- **T12 (all)** Rhythm regression suite: one Playwright test walking a
  full 2-question live game asserting every beat in order
  (lobby → get-ready → reading → answer → reveal → feedback →
  leaderboard → podium), so the rhythm cannot silently regress.
  *Test:* the suite itself, in `chromium-mobile`.

### Explicitly not in plan

WebSockets, background music, new question types, builder changes —
see spec non-goals. Each PR keeps the answer-key invariant (spec
§Invariants) and must re-run the hide-answer/assignment tests.

## Baseline test run (current main, before any fix)

Command: `npx playwright test tests/sensei-mode.spec.mjs --project=chromium-mobile`
(run 2026-12-13 on this branch = `main` @ `f96addd` + docs only).

Verbatim result line:

```
  18 passed (2.8m)
```

Exit code 0. Worker typecheck also green:
`npm run typecheck:worker` → exit 0, no errors.

So the current game is *correct* by its existing tests — the gap is
rhythm/feedback the tests never asserted, which is why T12 adds a
beat-by-beat regression test.

## Final re-score after PR A + B + C (2026-12-13)

PR A (#198, server rhythm core), PR B (#199, premium leaderboard /
sound / lobby / podium), PR C (self-paced feedback + polish).
Re-scored against the same R1–R25 by code inspection + Playwright.

**25 requirements: 20 PASS · 5 PARTIAL · 0 FAIL** (was 3 · 12 · 10).

| Req | Verdict | Evidence after PR A+B+C |
|---|---|---|
| R1 Lobby alive | PASS | Own name big, roster + count live on student phone, team shown (PR B). |
| R2 Duplicate nickname | PASS | Case-insensitive block, `nameTaken` ×14 (PR A). |
| R3 Late join | PASS | Join mid-game, missed = null-padded 0, on leaderboard (PR A). |
| R4 Get-ready | PASS | 3 s 3·2·1 first question only, all screens (PR A/B). |
| R5 Reading phase | PASS | Question only, options withheld server-side; time scales with prompt length, capped 3–8 s (PR A, tuned PR C). |
| R6 Same options | PASS | Same order/colour/shape live (PR #197, kept). |
| R7 Timer urgency | PARTIAL | Seconds + bar + last-5 s pulse/tick; no distinct "Time's up" beat before reveal. |
| R8 Locked-in + count | PASS | Own choice confirmed + live X/Y answered for students (PR C). |
| R9 Early reveal | PASS | Last present answer reveals immediately (PR A). |
| R10 Disconnect tolerance | PASS | `lastSeen` heartbeat, >10 s silent = absent (PR A). |
| R11 Sequenced reveal | PARTIAL | Chart + correct highlight + own pick ✓/✗ + explanation; highlight pulses in after chart, but ✓ label is immediate — not a strict two-step sequence. |
| R12 Personal feedback | PASS | +points, streak, rank + ▲/▼, points behind / "You're leading" (PR A, gap PR C). |
| R13 Leaderboard moment | PASS | Separate premium board, manual + auto, own row pinned (PR A/B). |
| R14 Teacher pacing | PASS | One button per beat; auto reveal ~4 s → leaderboard ~5 s, pause covers all beats, host can advance manually in auto (PR A/C). |
| R15 Progress visible | PASS | "Question X / Y" on get-ready/reading/answer/reveal/leaderboard (PR C completed). |
| R16 Podium step-by-step | PASS | 3→2→1 steps with cues + confetti (PR B). |
| R17 Winner + own result | PARTIAL | Winner banner, own rank/score, rematch/retry; review still renders under the podium instead of behind a tap. |
| R18 Sound | PASS | WebAudio synth cues per beat, mute toggle persisted, no files (PR B; self-paced cues PR C). |
| R19 Speed points default | PASS | Pre-checked, `round(points × (1 − 0.5 × elapsed/timeLimit))` from options-appear (PR A). |
| R20 Self-paced feedback | PASS | Instant correct/wrong + correct answer + explanation + points + streak, Next tap; assignment hide-until-deadline skips the beat entirely (PR C). |
| R21 Sync ≤1 s | PASS | 500 ms live polling (kept). |
| R22 Projector rhythm | PASS | Projector follows beats large; phones tiles → personal feedback (PR A/B). |
| R23 Accessible + localized | PARTIAL | Shape+text, icon+text, reduced-motion, timer text, all strings ×14; RTL (ar/ur) layout not explicitly phone-tested. |
| R24 Reconnect/refresh | PARTIAL | Student + teacher refresh restore state (feedback beat too, PR C); no teacher-absent waiting state in manual mode. |
| R25 Ungraded rhythm | PASS | Same beats, chart reveal, "Thanks — your answer is in", no fake correct/points (PR A/C). |

Remaining partials are polish, not classroom blockers: a time-up
beat (R7), strict reveal sequencing (R11), review behind a tap
(R17), RTL phone check (R23), teacher-absent state (R24).

PR C verification: typecheck pass, build pass, quality pass
(Warnings 0 / Critical 0, i18n 14 languages), Playwright sensei
chromium-mobile **21 passed** including the new 3-question rhythm
regression test (beat order + no key leak) and self-paced feedback
tests; guest initial payload 15,185 bytes (< 20,000 guard).
