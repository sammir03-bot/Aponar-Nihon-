# Kahoot Logic Study vs Sensei Hub — 2026-12-23

Study only, no code changed. Demo: sensei, tomorrow ~13:30 JST, last
opportunity, everything must be shown. Sensei side = branch
`fix/sensei-logic-pr1` working tree (PR1+PR2+PR3+manual canvas,
19 files, uncommitted, not pushed).

Method (experience_spec_verification): numbered claims judged
MATCH / PARTIAL / MISSING with evidence per claim; creation journey
first; feature parity is a list of parts, not proof of feel; phone /
classroom verdict still pending.

## Tools actually run (evidence)

### REA (custom.rea-anything, rea-agents 7.0.0)
- `rea capabilities` — ran, providers listed (macOS native unavailable
  on this Linux VM, as expected).
- `rea analyze-web-bundle https://kahoot.it/` — first attempt failed
  VALIDATION_ERROR: this REA version's command takes
  `<endpoint> <targetId>` (loopback CDP), not a URL.
- Launched headless Chromium (Playwright chromium-1117, Chrome
  125.0.6422.26) with `--remote-debugging-port=9333`, opened
  https://kahoot.it/; `rea list-browser-targets http://127.0.0.1:9333`
  succeeded — evidence_id
  `ev_fb4d09416764596f9331b52691749257a2dde367d97d17614036d27ff2e2ba45`,
  target `5ED1C7780B594DBAEF78D945D9D127E4`, title `kahoot.it`,
  origin `https://kahoot.it`.
- `rea analyze-web-bundle http://127.0.0.1:9333 <targetId>` and with
  `--allowed-origins https://kahoot.it` — both failed
  `target_unavailable / reason: target_not_allowed`. Bundle capture
  did NOT complete; no Kahoot bundle evidence was obtained.
- `rea capture-browser-scenario` (launch mode, 390×844, kahoot.it
  then kahoot.com, `REA_BROWSER_NO_SANDBOX=true` after the sandbox
  startup error) — both failed: "Scenario navigation failed before
  the initial state was captured", 0 events retained. REA's
  Playwright navigation could not load Kahoot pages from this VM.
- `rea doctor` — healthy: false (ghidra/ida/jadx/kuna engines not
  configured; irrelevant to web study, recorded for honesty).
- Public page text fetch (browser.open) of https://kahoot.it/ worked:
  title "Enter PIN - Kahoot!", language selector, logo asset only —
  the join logic is JS-rendered and not visible in static text.

Conclusion: REA was genuinely run three ways; Kahoot bundle/scenario
capture is blocked in this environment (target_not_allowed +
navigation failure). All Kahoot logic below therefore comes from
Kahoot's own public help/product pages, cited per item. No Kahoot
code, assets or design were copied; this is public-behaviour study
for an original implementation, per the connector's lawful scope.

### Craft Anything (custom.craft-anything)
- Probe `core_targets_list` → `ok: true`, empty targets. Server runs.
- `list-tools` → 29 tools (investigation/evidence/brief/plan/
  hypothesis/finding/handoff/report family).
- Session run: `core_brief_write` succeeded (revision 1, stored in
  session — no project open, so nothing persists after the session):
  question, purpose, constraints (public behaviour only, no code
  changes, original implementation), targets kahoot.it / kahoot.com /
  Sensei branch, done_when = MATCH/PARTIAL/MISSING table + ranked
  tonight fixes.
- `core_plan_update` rejected string steps ("expected struct
  PlanStep"); `core_hypothesis_record` rejected string evidence
  fields ("expected a sequence") — after fixing to sequences the
  session was re-run; brief recorded again. Craft Anything is usable
  as an investigation notebook, but with no project open its records
  are session-only, so this file is the durable evidence.

## Kahoot logic inventory (public sources)

### Scoring
- Speed formula: points = round((1 − (response_time / question_timer)
  / 2) × points_possible). Correct answer in <0.5s = maximum points.
  Correct answer at the buzzer still earns half. Single-select max
  1000, multi-select up to 500 per correct option, double points
  2000 / 1000 per option, no-points option exists.
  Source: https://support.kahoot.com/hc/en-us/articles/115002303908-How-points-work
- Answer streaks give NO extra points today; streak is visual
  motivation only (same source, FAQ 3). Older streak-bonus articles
  are outdated.
- Accuracy mode: speed reduction off, correctness only (same source).
  Assigned (self-paced) kahoots can disable the question timer
  entirely, removing speed deduction (same source).
- Slider: 20% speed / 80% precision. Brainstorm: points from votes,
  time not a factor (same source).

### Builder
- Create → Kahoot → Blank canvas or Templates; left panel holds
  question/slide list in order; blue "Add question" on the left,
  then choose type under Test knowledge / Collect opinions / Slides.
  Sources: https://support.kahoot.com/hc/en-us/articles/115002308428-Kahoot-question-types
  and https://support.kahoot.com/hc/en-us/articles/42321615442707--Playbook-Use-Kahoot-for-an-event-where-you-can-test-the-knowledge-of-your-audience-while-keeping-them-active-and-engaged-with-quiz-questions-and-points-adding-a-competitive-element-to-your-event
- Per question: time limit + point level (standard / double / none)
  are explicit builder decisions; images/video per question,
  "reveal image bit by bit" option.
  Source: https://support.kahoot.com/hc/en-us/articles/42383149107091--Playbook-Use-Kahoot-for-events-that-combine-testing-the-knowledge-of-your-audience-and-allowing-your-audience-to-provide-feedback-and-share-their-opinions-during-the-event
- Question types (plan-gated): Quiz (up to 4 answers free, up to 6
  paid; images as answers), True/false, Multi-select (points per
  correct, lose all if an incorrect one is chosen), Puzzle (drag 4
  tiles into order), Type answer (≤20 chars), Slider, Pin answer,
  Poll (≤4–6 options), Word cloud, Open-ended (≤250 chars),
  Brainstorm (submit ideas + vote), Scale/NPS, Drop pin, Slides
  (incl. import Google Slides/PowerPoint, video slides web-only).
  Sources: https://support.kahoot.com/hc/en-us/articles/115002308428-Kahoot-question-types
  and https://support.kahoot.com/hc/en-us/articles/33732155686163-Get-started-with-Kahoot-360-guide-for-team-members
- Title/description/cover image/visibility in Settings; Preview with
  Launch demo (host + participant split view) before hosting.
  Source (secondary): https://www.cloudspress.com/how-to-make-a-kahoot-quiz-full-guide-create-a-kahoot-game/

### Host / live settings
- Gear icon on host screen: Show questions & answers on devices,
  Player identifier, Themes, Game characters, Lobby music (track
  choice + volume), Sound effects, Randomize order of questions
  (not with slides), Randomize order of answers, Nickname generator
  (Spin!, up to 3 spins), 2-Step Join (PIN + 4-button pattern shown
  on host screen, pattern changes every 7 seconds).
  Source: https://support.kahoot.com/hc/en-us/articles/115016055107-Live-game-settings
- Fairness: lock game joining, remove players by tapping nickname in
  lobby, automatic nickname filter replaces inappropriate names,
  2-Step Join + lock stop bots/uninvited joins.
  Source: https://support.kahoot.com/hc/en-us/articles/40016051967261-Can-I-cheat-on-Kahoot-Hacks-bots-and-how-hosts-keep-games-fair
- Join: kahoot.it / app / QR, PIN then nickname; host lobby shows
  PIN + QR (enlargeable), direct join link.
  Source (secondary): https://www.cloudspress.com/how-to-make-a-kahoot-quiz-full-guide-create-a-kahoot-game/

### Modes
- Classic: one device per player, individual.
- Team: shared-device (team name + member names, leader answers) or
  personal-device; Team talk discussion countdown before answering
  (always 5s shared; 5–20s by question timer personal, on by
  default, toggle in Settings); team score = average of members'
  scores, rounded; late/leavers not counted; optional team
  selection / automatic line-ups with rebalancing.
  Source: https://support.kahoot.com/hc/en-us/articles/4408679135891-Team-experience-How-to-play-kahoot-in-groups
- Accuracy experience: speed out of scoring (points source above).
- Assign (self-paced): deadline up to 28 days (some plans none),
  share by link/QR/PIN, once per nickname, settings: randomize
  answer order, friendly nickname generator, player identifier;
  editing the kahoot after assigning does not change the assignment.
  Source: https://support.kahoot.com/hc/en-us/articles/360039411334-How-to-assign-a-kahoot-in-web-platform
- Newer experiences exist (Unplugged device-free, Lost Pyramid etc.);
  plan-gated, not core logic. Source:
  https://kahoot.com/en-GB/schools/unplugged-experiences/

### Reports
- After podium: View full report; Reports list of every hosted/
  assigned game. Summary: participants, questions, duration,
  podium revisit/share link, who didn't finish, who needs support
  (<35% correct flagged), difficult questions auto-identified.
  Participants: score, rank, % correct, unanswered. Questions:
  per-question correct/incorrect breakdown.
  Source: https://kahoot.com/blog/2025/07/18/teacher-takeover-sabina-reports/
- Spreadsheet download (XLSX / Google Drive): Overview, Final
  Scores, Kahoot Summary, per-question sheets (answer summary with
  average answer time; answer details per player: choice, points,
  total, time taken), Raw data pivot sheet.
  Source: https://support.kahoot.com/hc/en-us/articles/360035547493-How-to-download-and-use-spreadsheet-reports
- Play again with previous scores as "ghost" players; wrong-question
  replay prompts at 24h/72h (personalized learning, plan-gated).
  Source: https://kahoot.com/files/2021/01/Certified_GoldGuide_0121.pdf

## Sensei Hub comparison (branch code evidence)

| # | Kahoot logic | Sensei now | Verdict |
|---|---|---|---|
| 1 | Speed formula (1−(t/T)/2)×points, buzzer=half | `speedPoints` = `points*(1-0.5*elapsed/duration)`, elapsed from options appearing (reading excluded) — workers/api/src/sensei-room.ts:93-102 | MATCH (algebraically identical; reading exclusion is a deliberate, fairer deviation) |
| 2 | <0.5s answer = max points | No instant-answer floor; formula gives ~98-99% at 0.5s on a 30s timer | PARTIAL (tiny, invisible in demo) |
| 3 | Streak = visual only, no points | Streak counted and shown, no points added — sensei-room.ts:288-312 | MATCH |
| 4 | Points presets standard/double/none (1000/2000/0) | Chips 0/500/1000/2000 in canvas — assets/js/sensei-quiz.js:996 area | MATCH |
| 5 | Multi-select, 500/correct, wrong pick = 0 | Single correct_option_id only; no multi-select type — sensei-quiz.js:7 types list | MISSING |
| 6 | Accuracy mode (no speed) | Speed toggle exists (off = flat points) — sensei-play.js:33,58; but no named Accuracy experience / 1-point scoring | PARTIAL |
| 7 | Builder: Add question → type picker (Test/Collect/Slides) | Add adds blank MCQ, type switcher chips in canvas — sensei-quiz.js:940-967 | PARTIAL (known deviation) |
| 8 | Builder canvas: question top, media, colored answer boxes, mark correct in box | PR3 canvas exactly this — sensei-quiz.js:937-1040 | MATCH |
| 9 | Question types: quiz/TF/puzzle/type/slider/pin/poll/wordcloud/open/brainstorm/scale/slides | mcq, true_false, fill_blank (≈type answer, richer), poll, word_cloud, open_ended, ranking (≈puzzle), scale — sensei-quiz.js:7 | PARTIAL — missing slider, pin/drop-pin, brainstorm voting, slides |
| 10 | Images as answers; reveal image bit by bit | Question image upload/URL only — sensei-quiz.js:612,970 | MISSING |
| 11 | Templates / ready-made library / import slides | Question bank + AI generation instead; no templates/slide import | PARTIAL (different strength: AI + 14 languages) |
| 12 | Preview + Launch demo split view | Preview exists; no host+student split demo | PARTIAL |
| 13 | Lobby PIN+QR, names pop in, lock, remove player | Present incl. projector QR (PR1); lock/remove in host controls | MATCH |
| 14 | Nickname generator (Spin ×3) + nickname filter | Free-typed nickname, duplicate block; no generator/filter | MISSING |
| 15 | 2-Step Join pattern (7s rotation) | PIN only | MISSING |
| 16 | Randomize question order / answer order toggles | Answer shuffle only in self-paced (sensei-room.ts:130-137); live order fixed by design (same tiles everywhere); no host toggles | PARTIAL |
| 17 | Show questions & answers on devices toggle | Always shown on student phone; projector tiles-only mode is the inverse | PARTIAL |
| 18 | Lobby music choice + volume, themes, characters, sound effects toggle | Synthesized lobby/answer beds + mute; one track, no themes/characters | PARTIAL |
| 19 | Classic mode beats: get-ready, reading, timer urgency, lock-in, chart→correct→feedback, leaderboard, stepped podium | All present after PR1+PR2 (22 PASS/3 PARTIAL/0 FAIL of R1–R25, code-level) | MATCH (code-level; phone proof pending) |
| 20 | Team mode + Team talk 5s + average score | Teams exist, average-per-member score — sensei-room.ts:250-263; no team-talk beat, no shared-device member names, no auto-rebalance | PARTIAL |
| 21 | Assign: deadline ≤28d, link/QR/PIN, once per nickname, randomize answers, nickname generator | Assignments with deadline, max_attempts, show_answers_after, QR/link, CSV export — assets/js/sensei-assign.js:19-84 | PARTIAL (no nickname generator; attempts model differs) |
| 22 | Reports: summary, needs-support flag, difficult questions, participants, per-question %, XLSX 5 sheets incl. answer times | Results page with summary + per-question correct-rate chart — assets/js/sensei-results.js:41-89; assignment CSV export — sensei-assign.js:55-77; no XLSX, no per-player answer-time sheet, no needs-support flag | PARTIAL |
| 23 | Play again vs ghost scores; 24/72h wrong-question replay | Rematch + retry-wrong exist; no ghosts, no spaced replay prompts | PARTIAL |
| 24 | Player identifier / progress across games | Student accounts + attempts exist; no cross-game identifier report | PARTIAL |

Counts: 24 claims — 6 MATCH · 13 PARTIAL · 5 MISSING
(multi-select, images-as-answers/reveal-bit-by-bit, nickname
generator/filter, 2-Step Join, plus slider/pin/brainstorm/slides
inside claim 9).

## Ranked missing logic

### Demo-critical, possible tonight (small, low risk)
1. **<0.5s = max points floor** in speedPoints — 2 lines, exact
   Kahoot rule, zero UI. Effort minutes, risk nil.
2. **Nickname generator** (Spin, friendly two-word names ×14 or
   language-neutral) on join screen + host toggle — visible Kahoot
   logic sensei will recognize; also protects demo from a silly
   nickname. Effort ~1h incl. strings, risk low.
3. **Randomize answers host toggle for live** (per-student shuffle
   already exists for self-paced, sensei-room.ts:137) — but it
   breaks "red triangle" same-tile logic; only as opt-in, default
   off. Effort ~1h, risk medium (reveal chart labels).
4. **Report needs-support + difficult-question flags** on results
   page (data already there: per-question rate, per-player score) —
   pure presentation, strong teacher story. Effort ~1h, risk low.
5. **Accuracy naming**: label speed-off state as accuracy in launch
   UI (strings ×14) so the mode is demonstrable by name. Effort
   small, risk low.

### Later (real work, do not rush before demo)
6. Multi-select question type + per-option scoring (data model +
   grading + builder + reveal) — half-day+, demo risk high.
7. 2-Step Join pattern — server pattern rotation + join UI; security
   theatre for a classroom demo, medium effort.
8. Slider / Pin answer / Brainstorm voting / Slides — each a new
   type end-to-end.
9. Team talk beat + shared-device member names + auto-rebalance.
10. XLSX report with answer-time sheets; ghost play-again; spaced
    wrong-question replay; themes/characters/music library.

## Honest limits
- REA bundle/scenario capture of Kahoot failed in this VM
  (target_not_allowed; navigation failed) — no bundle evidence, no
  Kahoot internals observed. Craft Anything records are session-only.
- Logged-in Kahoot builder/host screens were not seen; builder/host
  logic above is from Kahoot's public help pages (current, updated
  Nov–Dec 2026 per page stamps) plus two secondary guides where
  marked. Exact beat timings inside Kahoot live play (countdown
  lengths, reveal pacing) are not publicly documented — Sensei's
  R1–R25 timings remain our own measured choices, not Kahoot's.
- Sensei verdicts are code-inspection on the uncommitted branch;
  nothing here proves phone/classroom feel. AI generation
  end-to-end remains unverified (quota/secret), unchanged by this
  study.
