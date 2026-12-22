# Sensei Hub — Kahoot-Logic Gap Audit (2026-12-23)

> Owner reassigned Sensei Hub logic + feel to Muse on 2026-12-23
> ("sensei hub সিরিয়াস বিষয়। kahoot যেভাবে logic সেইভাবে").
> Target: Kahoot-style game **logic/rhythm**, original implementation only —
> no Kahoot code, artwork, sounds, or text.
> Method: code inspection of `fix/language-no-silent-switch`
> (main-equivalent) against `docs/sensei-rhythm-spec.md` R1–R25.
> No code was changed for this audit. Baseline (2026-12-13,
> `docs/sensei-rhythm-gap-test.md`): **3 PASS · 12 PARTIAL · 10 FAIL**.

## Verdict summary

**Now: 11 PASS · 14 PARTIAL · 0 FAIL.**

The skeleton the owner asked for is built: every beat exists server-side
(get-ready → reading → answer → reveal → leaderboard → podium), scoring is
server-authoritative, and the classroom killers from the old audit
(duplicate names, no late join, disconnect blocking) are fixed.
What remains is not missing beats — it is **feel and friction**:
the reveal dumps everything on one scrolling screen, phones ≤416px must
scroll to answer, there is no lobby/answer music bed, the AI builder is
buried three taps deep behind a settings gate and a 7-field form, and a
teacher refresh orphans the room. That is why it still does not *feel*
like Kahoot even though the logic table is mostly green.

---

## 1. R1–R25 re-test

| Req | Verdict | Evidence (current code) |
|---|---|---|
| R1 Lobby alive | **PASS** | Student: "You're in" + own name big + count + roster with own row outlined (`sensei-game.js:463-481`, CSS `.stage-own-name` sensei-quiz.css:620). Host: QR+PIN via `shareDetails`, roster, lock, remove, Start disabled at 0 players (`sensei-game.js:448-462`). Join pop cue host-side (`sensei-game.js:72`). |
| R2 Duplicate nickname | **PASS** | Server rejects case-insensitive duplicate in live rooms with `nameTaken` 409 (`sensei-room.ts:603-606`); localized string exists (`sensei-play-i18n.js` keys line). |
| R3 Late join | **PASS** | Live join accepted until `finished`/locked (`sensei-room.ts:599-602`); missed questions padded with nulls, reveal-phase joiners skip current question (`sensei-room.ts:615-617`). |
| R4 Get-ready countdown | **PASS** | Start → `getready` 3000 ms, first question only (`sensei-room.ts:703-711`); big pulsing number + tick/go beeps (`sensei-game.js:484-499`, CSS:627-633); projector mirrors (`sensei-projector.js:143-148`). |
| R5 Reading phase | **PARTIAL** | Server strips options/tiles in reading (`sensei-room.ts:391-394`), answer timer starts after (`beginAnswer`, :461-467). But reading is **3–8 s scaled by prompt length** (`sensei-room.ts:445-453`), not the spec's fixed ~5 s — a short Japanese prompt gets 3 s, tight for the exact learners served. No reading progress indicator on the student screen (`sensei-game.js:500-509`). Host Skip during get-ready jumps straight to answer, skipping reading entirely (`sensei-room.ts:712-714`). Question image is `loading="lazy"` and may arrive after reading ends (`sensei-game.js:506`). |
| R6 Same options everywhere | **PASS** | Live options sorted by `sort_order`, shuffle self-paced only (`sensei-room.ts:139-142,395`); colour+shape per position, staggered tile-in 0.02–0.27 s delays (CSS:302,316-326). |
| R7 Timer urgency | **PARTIAL** | Seconds + shrinking bar, last-5 s urgent class + tick each second (`sensei-game.js:128-148`, CSS:634,1338). **No "Time's up" beat** — phase flips straight to reveal (`sensei-room.ts:496`). Bar scale assumes `q.seconds` (default 30) even if the question has no time limit (`sensei-game.js:141`, `sensei-room.ts:152`). |
| R8 Locked-in + count | **PARTIAL** | Own choice text + "Answer locked in" + live X/Y count (`sensei-game.js:151-162`, server `ownAnswer`/`answeredCount` :386-390). But the option tiles **disappear** — spec asks for the highlighted choice; Kahoot keeps the four tiles with yours lit. Projector-tile students get no own-choice confirmation at all (`tilesOnly` guard, :386). |
| R9 Early reveal | **PASS** | Last present answer triggers reveal immediately (`sensei-room.ts:663-668`) and on any poll (`:766-773`). |
| R10 Disconnect tolerance | **PASS** | Heartbeat on any poll/command (`sensei-room.ts:591-593`); early-reveal counts only players seen ≤10 s (`:665,768`). Return = same token (R24). |
| R11 Sequenced reveal | **PARTIAL** | Chart for graded mcq/true_false with counts + correct flag (`sensei-room.ts:199-205,246-249`), correct bar highlight delayed 0.9 s (CSS:645), own pick ✓/✗ and explanation (`sensei-review.js:51-63`). But sequencing is cosmetic only: correct-answer **text line renders immediately** above the chart (`sensei-review.js:57`), and chart + feedback + explanation + Q&A all land on one scrolling screen at once (`sensei-game.js:511-540`). No suspense beat. |
| R12 Personal feedback | **PARTIAL** | +points, streak (≥2), rank, ▲/▼ movement, points-behind / "you lead" all computed server-side (`sensei-room.ts:318-340`) and rendered (`sensei-game.js:521-533`), feedback card colour-coded by outcome (CSS:837,894-897). Missing: a **big Correct/Wrong word** — correctness is a small line inside the review card (`sensei-review.js:62`); feedback shares the reveal screen instead of owning its beat. |
| R13 Leaderboard moment | **PASS** | Separate `intermission` screen in manual and auto (`sensei-room.ts:717-726,500-505`); top 5 + own pinned row, move badges, streak flames, 900 ms score count-up (`sensei-stage.js:31-64`). Caveat: count-up runs from 0, not from previous score, despite the comment (`sensei-stage.js:10-22`). |
| R14 Teacher pacing | **PARTIAL** | One primary button per phase, auto timings reveal 4 s → leaderboard 5 s, pause/resume in auto (`sensei-game.js:205-219`, `sensei-room.ts:474-475,500-505,750-761`). But the button is **not fixed/sticky** — it sits in flow above progress + Q&A panels appended to every phase (`sensei-game.js:570-576`), so on a phone the teacher scrolls to pace the class. Skip during get-ready/reading is labelled "Skip" (question) though it skips the beat. |
| R15 Progress visible | **PARTIAL** | "Question X / Y" + progress bar on reading/question/reveal/intermission (`sensei-game.js:614-620`) and get-ready (`:487`). Transitions are a 0.22 s rise on a full `replaceChildren` re-render (`:609`, CSS:209) — a softened hard cut, not a beat-to-beat transition. Same-beat refresh correctly suppresses re-animation (`:603-607`), except leaderboard rows (see Feel). |
| R16 Podium step-by-step | **PASS** | 3rd → 2nd → 1st at 700 ms + 1100 ms steps, drum per step, fanfare + winner banner + confetti on 1st (`sensei-stage.js:69-125`). Total ≈2.9 s vs spec ~6 s; confetti is 12 pieces for 0.75 s (`sensei-celebration.js:4-11`, CSS:254-267) — correct logic, thin celebration. |
| R17 Winner + own result | **PARTIAL** | Winner banner, own score/rank, host rematch, student retry-wrong (`sensei-game.js:543-562`, `sensei-stage.js:96-101`). But the full review is **dumped under the podium on the same screen** (`sensei-game.js:560`) — spec: review opens only when tapped. |
| R18 Sound | **PARTIAL** | 10 synthesized cues, no files: pop, tick, go, whoosh, lock, correct, wrong, sting, drum, fanfare (`sensei-sound.js:66-84`); mute toggle host+student+projector, persisted per device (`:8-15`, `sensei-game.js:330-342`). Gaps: host hears **silence at reveal** (correct/wrong is student-only, `sensei-game.js:48-51`); no lobby/answer music bed (spec v1 non-goal, but it is half of Kahoot's feel); sound module lazy-loads, so early cues before import resolves are silently lost (`sensei-game.js:28-40`). |
| R19 Speed points default | **PASS** | Checkbox default ON (`sensei-play.js:33`); formula exactly `round(points × (1 − 0.5 × elapsed/limit))`, elapsed from options appearing (`sensei-room.ts:89-97`), frozen at submission (`:663`). |
| R20 Self-paced feedback | **PASS** | Answer opens feedback beat with correct answer + explanation, own Next tap advances (`sensei-room.ts:264-266,542-548,671-675`; `sensei-game.js:536-540`); assignment hide-answers skips the beat (`sensei-room.ts:544-546`). |
| R21 Sync ≤1 s | **PARTIAL** | Live phones poll 500 ms (`sensei-game.js:93-95`). Projector polls **1000 ms** (`sensei-projector.js:55`), so the big screen can lag phones by up to ~1 s + request time — beats visibly split in projector mode. |
| R22 Projector rhythm | **PARTIAL** | Same beats large, tiles-only phones, personal feedback after reveal (`sensei-projector.js:149-185`, `sensei-room.ts:341-342`). Gaps: lobby shows PIN + names but **no QR code** (`sensei-projector.js:137-142`) — Kahoot's lobby is QR-first; answered students' **names are projected** during the question (`:168-172`), which pressures slow students; 1 s poll (R21). |
| R23 Accessible + localized | **PARTIAL** | Shape+colour+text tiles, icon+text correct/wrong, extensive `prefers-reduced-motion` handling (CSS:138-141,440-442,637-641,650-652), play strings in all 14 languages (`sensei-play-i18n.js`). Gaps: timer bar is `aria-hidden` and seconds are not a live region (`sensei-game.js:125-127`); streak flame is emoji with only a `title` (`sensei-stage.js:39-42`). |
| R24 Reconnect/refresh | **PARTIAL** | Student: token persisted per PIN, auto-rejoin on reopen (`sensei-join.js:154-171`), score/streak intact. **Teacher: host token lives only in page memory** (`sensei-play.js:38,58-60`) — refresh during a live game loses host controls and orphans the room; in manual mode students wait on a frozen beat with no explanation state. This is the single worst remaining logic hole. |
| R25 Ungraded rhythm | **PARTIAL** | Poll/scale/ranking/word-cloud/open follow reading → answer → chart, no fake correct/points/streak (`sensei-room.ts:316,318` feedback guards; `sensei-game.js:534-535` thanks line). Caveat: word-cloud/open-ended aggregates are personal-only for students (`sensei-room.ts:168-170`), so the class never sees the shared cloud Kahoot-style; projector suppresses them entirely (`sensei-projector.js:176-180`). |

**Count: PASS 11 (R1,R2,R3,R4,R6,R9,R10,R13,R16,R19,R20) ·
PARTIAL 14 (R5,R7,R8,R11,R12,R14,R15,R17,R18,R21,R22,R23,R24,R25) · FAIL 0.**
Old baseline 3/12/10 → the rhythm core (PR A/B) did its job.

---

## 2. Feel audit — timings actually in code

Beat timings (server): get-ready **3.0 s** · reading **3–8 s** (prompt-length
scaled, true/false 3–5 s) · answer = question limit (default 30 s) ·
auto reveal **4 s** · auto leaderboard **5 s** · podium steps at
**0.7 / 1.8 / 2.9 s** · poll **500 ms** phones / **1000 ms** projector.

Animation durations (CSS/JS): screen rise 0.22 s · answer tiles 0.38 s
staggered +50 ms each · lobby names pop 0.35 s staggered · countdown pulse
0.55 s · chart bars 0.6 s, correct highlight at +0.9 s · leaderboard rows
slide 0.55 s staggered 90 ms/row, score count-up 900 ms · podium step
transition 0.45 s, champion scale 1 s · confetti 12 pieces, 0.75 s ·
flame flicker 0.8 s loop. Sound cues are all ≤0.7 s one-shots; master gain
0.5, cue gains 0.14–0.48 (`sensei-sound.js:24-84`).

Where it still feels flat, with evidence:

1. **Answering requires scrolling on real phones.** At ≤26 rem (416 px) the
   2×2 tile grid collapses to **one column** of 4 × 4.4 rem tiles
   (CSS:331-334) under a 1.5–2.5 rem prompt (CSS:213), optional 16 rem image
   (CSS:486), timer, then Q&A panel appended below (`sensei-game.js:573-574`).
   Kahoot never scrolls during a timed answer; here the 4th option can be
   below the fold, which also makes speed points unfair by screen size.
2. **Reveal is a document, not a moment.** Feedback card + correct-answer
   line + chart + explanation + host controls + progress + Q&A render in one
   scroll (`sensei-game.js:511-576`). The 0.9 s correct-highlight delay is
   spoiled by the instant correct-answer text above it.
3. **Silence where Kahoot has a pulse.** No lobby music, no answer-phase
   bed, host reveal silent, reading beat silent. Cues exist but nothing
   carries the class between beats.
4. **Leaderboard replays its entrance.** `stage-refresh` suppresses roster
   animation only (CSS:906); board rows re-slide and scores re-count from 0
   on any signature change during intermission (e.g. a Q&A message).
5. **Celebration is underweight.** Podium done in ~2.9 s, 12 confetti
   pieces, review list immediately below — the win moment is over before
   the class reacts.
6. **Clutter on every beat.** Class Q&A and (host) per-student progress are
   appended to lobby/question/reveal/leaderboard alike
   (`sensei-game.js:570-576`); host pacing button is not sticky. Kahoot's
   screens show one thing at a time.
7. **Locked-in tiles vanish** (R8) — the student loses the colour/shape
   anchor the teacher is talking about.

Mobile risks: single-column options (above); prompt `overflow-wrap:anywhere`
with furigana at 5.25vw can push tiles down; sound toggle + notice +
projector/back buttons stack under the game (`sensei-game.js:575-598`);
no `100dvh` stage layout, so browser chrome resizing shifts tiles mid-tap.

---

## 3. Builder-ease audit — taps to a published 5-question AI quiz

Counted from Sensei Hub dashboard, AI route, defaults accepted:

| # | Action | Evidence |
|---|---|---|
| 1 | Tap **Create** | `sensei-quiz.js:346-350` |
| — | Settings gate: type title (required); description/category/JLPT/language optional but presented first | `settings()` :540-557; validation needs title+≥1 question :292-300 |
| 2 | Tap **Questions** | :556 |
| 3 | Tap **AI Generate** (side nav, below Add Question / above Question Bank) | :855-858 |
| — | AI panel: **7 fields** — topic, level, count (default **10**, not 5), type, difficulty, quiz language, explanation language | `aiPanel()` :744-785; defaults :644-649 |
| 4 | Type topic, tap **Make** (wait: 70 s client deadline, elapsed ticker) | :691-706, :659 |
| 5 | Review preview, tap **Add to quiz** | :726-742, :825-828 |
| 6 | Tap **Publish** (always visible in editor top bar — good) | :1159-1171 |
| 7 | Tap **Launch** | :1173-1178 |
| — | Share screen: **6 checkboxes** (teams, team count, auto, speed, hide-answer, projector) + self-paced card beside it | `sensei-play.js:27-36,72-76` |
| 8 | Tap **Live class** → lobby | `sensei-play.js:56-60` |
| 9 | Tap **Start** | `sensei-game.js:458-461` |

**Total: 9 taps + 2 typing stops + 7-field form + 6-checkbox screen.**
Manual 5-question route is far heavier: per question ≈ Add + type prompt +
4 option fields + mark correct ≈ 7 interactions × 5 ≈ 35, inside an editor
that also shows type/points/time/image/explanation/hint/duplicate/delete
for every question (`sensei-quiz.js:905-959`).

Where AI hides: no AI entry on the dashboard or settings step; it appears
only inside the Questions step's side nav, third button down. A teacher who
opens Sensei Hub sees quizzes, not "make a quiz with AI".

Kahoot comparison (logic, not assets): Create → pick type → question editor
is the first screen (title is asked at Done, not as a gate) → Done →
Play → Classic/options are 2–3 toggles on one screen → lobby QR. Roughly
**5 taps to lobby**, title-last, one decision per screen. Sensei Hub's
extra cost is concentrated in three places: settings-first gate,
7-field AI form (level/difficulty/two languages could default silently),
and the 6-checkbox launch screen (teams/hide/projector are advanced).

Strengths to keep: publish always visible, readiness note with issue count
(:1127-1138), AI preview fully editable with per-question regenerate
(:782-828), nothing auto-published by AI, autosave with save state.

---

## 4. Ranked fix plan — 3 PR-sized chunks

### PR 1 — Logic correctness (do first)
1. **Teacher refresh recovery (R24):** persist host token+PIN per quiz in
   `localStorage`; on Sensei Hub load, offer "Resume live game" if the room
   is unfinished; students get a "teacher reconnecting" state if host
   heartbeat is stale >15 s in manual mode.
2. **Projector parity (R21/R22):** poll 500 ms; lobby shows QR + PIN;
   stop projecting answered names (count only).
3. **Reading beat honesty (R5):** floor 5 s for graded questions (3 s
   true/false), reading progress bar, host Skip in get-ready goes to
   reading (not answer), preload question image during get-ready.
4. **Time-up beat (R7):** 0.8 s "Time's up" lock state before reveal
   (client-side from server `ends`, no new phase needed) + localized string ×14.
5. **Locked-in tiles stay (R8):** keep tiles rendered, own tile lit, others
   dimmed, count below — including projector-tile mode.

Files: `workers/api/src/sensei-room.ts`, `assets/js/sensei-game.js`,
`sensei-projector.js`, `sensei-play.js`, `sensei-play-i18n.js`,
`assets/css/sensei-quiz.css`, `tests/sensei-mode.spec.mjs`.
Risk: medium — host-token persistence must not leak host capability to
students (same-device only, clear on rematch/finish); answer-key invariant
unchanged (no new payload fields before reveal).
**Phone check (2 min):** start a live game, join from phone 2, refresh the
teacher phone mid-question → host controls return, game continues; let a
question expire → "Time's up" shows before reveal.

### PR 2 — Feel (the Kahoot difference)
1. **No-scroll answer stage:** 2×2 tiles at all widths (shrink, don't
   stack), prompt/image capped so tiles fit `100dvh`; Q&A/progress move
   behind a toggle during question/reveal; host pacing button sticky bottom.
2. **Sequenced reveal:** chart first (0.9 s) → correct highlight → then
   feedback card (+points/streak/rank) slides in; correct-answer text line
   moves after the chart; big Correct/Wrong word on the feedback card.
3. **Sound bed:** synthesized lobby loop + answer-phase pulse (WebAudio,
   no files), host reveal cue, reading whoosh-in; keep mute persistence.
4. **Podium weight:** steps at 0.8/2.0/3.4 s, confetti 60+ pieces ~2 s,
   review behind a "See review" tap (R17); leaderboard count-up from
   previous score and no entrance replay on same-beat refresh.

Files: `assets/js/sensei-game.js`, `sensei-stage.js`, `sensei-sound.js`,
`sensei-celebration.js`, `sensei-review.js`, `assets/css/sensei-quiz.css`,
`sensei-play-i18n.js` (new strings ×14), tests.
Risk: low-medium — pure client; watch reduced-motion and RTL; audio must
stay gesture-unlocked and mutable.
**Phone check (2 min):** 4-option question on a small phone → all tiles
visible without scrolling; wrong answer → chart, then correct highlight,
then +0/streak/rank card, in that order; finish → podium steps with sound,
review only after tap.

### PR 3 — Builder ease
1. **AI first:** "✨ AI দিয়ে quiz বানাও" primary button on dashboard and
   settings step; AI panel defaults collapsed to topic + count (level from
   quiz, languages from UI, difficulty normal — "More options" expands).
2. **Title-last:** Create opens Questions step directly; title asked in
   publish flow if empty (validation unchanged).
3. **Launch screen slimming:** Live card shows Start-live primary with
   speed+auto toggles; teams/hide/projector under "Advanced"; self-paced
   as a secondary link, not a competing card.
4. Default AI count 5.

Files: `assets/js/sensei-quiz.js`, `assets/js/sensei-play.js`,
`sensei-quiz-i18n.js` / `sensei-play-i18n.js` (×14), CSS, tests.
Risk: low — no server/data change; keep AI preview-edit and
sensei-publishes guarantees exactly as-is.
**Phone check (2 min):** from dashboard, count taps to a published
5-question AI quiz in the lobby — target ≤6 taps, topic typed once.

---

## 5. Honest limits of this audit

Code inspection proves beats, timings, payloads, and tap counts. It cannot
prove: whether 500 ms polling holds with 20–40 real phones on classroom
Wi-Fi; whether synthesized cues are audible/pleasant on a phone speaker;
whether reading 3–8 s is right for N5 learners reading Japanese under
pressure; AI question quality in Bengali (generation chain and
GROQ_API_KEY correctness are still unverified end-to-end); or whether the
class *feels* the rhythm. Those need the owner's 2-phone test first, then
one real classroom game, before any "Kahoot-level" claim. Existing
Playwright coverage (`tests/sensei-mode.spec.mjs`, 26 tests incl. rhythm
PR A/B scenarios) was read, not re-run, for this audit.
