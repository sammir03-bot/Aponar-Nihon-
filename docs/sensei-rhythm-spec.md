# Sensei Hub — Live Game Rhythm Spec

> Spec-first (GitHub Spec Kit style): **spec → plan → tasks → code**.
> This document is the spec. It describes what a teacher and a student
> *experience*, not how the code is built. The gap test against current
> `main` and the task plan live in `docs/sensei-rhythm-gap-test.md`.
> No app code changes accompany this spec.

- Status: draft for owner approval
- Date: 2026-12-13
- Baseline: `main` @ `f96addd` (PR #197 merged)
- Scope: live class game rhythm first; self-paced feedback (R20) second.
  Builder, assignments, teams, polls keep working — this spec changes
  *pacing and feedback*, not question types or data ownership.

## Why

Owner live-tested Sensei Hub and judged it far from Kahoot. The features
exist (lobby, PIN/QR, timer, reveal, leaderboard, podium, projector,
teams, auto-advance), but they arrive as **screens**, not as a **rhythm**.
In Kahoot the class breathes together: wait → get ready → read → answer
→ suspense → reveal → "how did *I* do?" → leaderboard → next. Sensei Hub
today jumps straight from Start into a running timer with options
already visible, then dumps reveal + leaderboard on one screen, silently.
This spec defines the missing beats.

## The rhythm (one question, from the student's phone)

| Beat | Duration | Student sees | Teacher sees |
|---|---|---|---|
| 1. Lobby | until Start | own nickname confirmed, class count growing, "waiting" animation | QR + PIN big, names popping in, count, Start |
| 2. Get ready | ~3 s (first question only) | "Get ready…" 3·2·1 | same countdown |
| 3. Reading | ~5 s | question (+ image) only, **no options, no answer timer** | question only |
| 4. Answer | question time limit | options appear together, timer bar + seconds, answered count | options, timer, answered count, Skip |
| 5. Locked in | until all answer / time up | own choice confirmed, "X of Y answered" | live count |
| 6. Reveal | ~4 s | answer chart, then correct answer highlighted, own pick marked ✓/✗ | chart + correct answer |
| 7. Personal feedback | ~3 s (can overlap 6's end) | big Correct/Wrong, **+points**, streak flame, rank and rank change | class correct-rate |
| 8. Leaderboard | ~5 s | top 5 + own rank highlighted | top 5 |
| 9. Next | — | back to beat 3 (no get-ready repeat) | Next / auto |
| 10. Podium | ~6 s | 3rd → 2nd → 1st revealed one by one, confetti, winner name big | same, then rematch/review |

Rules that apply to every beat: sound cues (R18), same option
colour/shape/order on every phone (R6), phase changes reach phones
within ~1 s (R21), nothing depends on colour alone (R23), every new
string in all 14 languages (R23).

## Requirements

Each requirement has acceptance criteria a teacher can verify on a phone
in about 2 minutes with one helper phone. "AC" = acceptance check.

### Lobby and joining

**R1 — Lobby feels alive.**
Student who joins sees their own nickname confirmed ("You're in,
\<name\>"), their team if team mode is on, and a waiting state that
shows the class filling up (player count). Teacher sees each nickname
appear as students join, a running count, QR + PIN, lock and remove.
AC: join from a second phone → student phone shows its own name and the
count goes 1 → 2 on both phones without refresh.

**R2 — Duplicate nicknames are blocked.**
Joining with a nickname already in the room (case-insensitive, trimmed)
is refused with a clear "name already taken, pick another" message in
the student's language; the student stays on the join form.
AC: join as "Sammir" on phone A; join as "sammir" on phone B → refused
with the taken-name message; "Sammir2" joins fine.

**R3 — Late join.**
A student who arrives after Start can still join (unless the teacher
locked joining): they enter at the current question if it is still
open, otherwise at the next question; missed questions score 0 and are
shown as missed in review. They appear on the leaderboard from then on.
AC: start a game, then join from a new phone mid-question → student can
answer that or the next question; teacher roster shows them.

**R4 — Get-ready countdown.**
Pressing Start shows a ~3 s "Get ready" 3·2·1 on every screen
(teacher, students, projector) before the first question. It does not
repeat between questions.
AC: Start → all phones count 3·2·1 together, then question 1 reading
phase begins; question 2 has no countdown.

### Question beats

**R5 — Reading phase (question only).**
Each question opens with ~5 s showing only the question text and image
(no options, no answer timer counting down; a subtle reading progress
indicator is fine). Options cannot be tapped during reading. Reading
time is fixed ~5 s regardless of the answer time limit (shorter, e.g.
3 s, is acceptable for true/false — but never 0).
AC: next question appears → options are absent for ~5 s while the
question is readable; then options appear and the timer starts.

**R6 — Answer phase: same options everywhere.**
When options appear, every phone shows them in the **same order** with
the **same colour and shape** per position, so the teacher can say
"the red triangle". Options animate in together. (Self-paced may keep
per-student shuffle; live must not.)
AC: two phones side by side → identical option order/colours/shapes.

**R7 — Timer creates urgency.**
Answer phase shows seconds remaining and a shrinking bar. In the last
5 seconds the timer turns urgent (colour/pulse) and ticks audibly
(R18). Time-up is unmistakable (options lock, "Time's up" beat before
reveal).
AC: let a question expire → last 5 s look/sound urgent; at 0 options
lock before the reveal appears.

**R8 — Locked-in feedback + answered count.**
Tapping an answer immediately confirms the choice on that phone
(highlighted choice, "Answer locked in") and shows how many of the
class have answered (X / Y). The count updates live for students and
teacher. Answers cannot be changed after locking (current rule kept).
AC: answer on phone A → A shows its locked choice and "1 / 2"; when
phone B answers, A updates to "2 / 2" within ~1 s.

**R9 — Early reveal when everyone answered.**
As soon as every connected student has answered, the game moves to
reveal without waiting for the timer.
AC: both phones answer with 20 s left → reveal starts immediately.

**R10 — Disconnect tolerance.**
A phone that disconnects (closed tab, lost network, locked screen)
does not block early reveal or the game: a student silent for >10 s is
treated as absent for the "all answered" check. If they return, they
rejoin as themselves with score intact (R24) and can answer the
current/next question.
AC: 3 phones in game; close phone C's tab; A and B answer → reveal
starts without waiting for the timer or C.

### Reveal and feedback beats

**R11 — Reveal is sequenced: chart → correct answer.**
Reveal shows, in order: (1) how the class answered — a bar chart per
option with counts (for graded choice questions too, not only polls);
(2) the correct answer highlighted on that chart; (3) the student's
own pick marked correct/incorrect. The student must be able to see
*which* answer was correct, not only "Incorrect". Explanation text, if
the teacher wrote one, shows here.
AC: answer wrong on phone A → reveal chart shows class counts, the
correct option is highlighted, A's pick is marked wrong.

**R12 — Personal feedback moment.**
After reveal, each student gets a personal beat: big Correct/Wrong,
**points earned this question** (e.g. +842), current streak (🔥 ×3
from 2 in a row; broken streak resets), current rank and rank change
(▲2 / ▼1 / —), and points behind the player above (or "You're leading").
AC: answer correctly twice in a row → second feedback shows +points,
streak ×2, and rank movement; answer wrong → streak gone.

**R13 — Leaderboard is its own moment.**
Leaderboard (top 5 + own rank if outside top 5) is a separate screen
after personal feedback — never crammed under the reveal chart. In
manual mode the teacher's Next goes reveal → leaderboard → next
question. Rank changes animate or are marked.
AC: after reveal, teacher taps Next → leaderboard-only screen; taps
Next again → next question's reading phase.

**R14 — Teacher pacing: one button, or auto.**
Manual mode: one primary button per beat (Start / Skip / Next /
Show podium), always in the same place; teacher can always skip ahead.
Auto mode: beats advance on fixed timings (reading 5 s → answer per
question → reveal ~4 s → leaderboard ~5 s) with pause/resume.
AC: run a 2-question game fully manual, then fully auto; both complete
without dead ends; pause in auto freezes the beat.

**R15 — Progress is always visible.**
Every question beat shows "Question X / Y". Transitions between beats
are animated (not hard cuts) unless reduced-motion is on.
AC: question counter correct on reading, answer, reveal screens.

### Ending

**R16 — Podium reveals step by step.**
At the end, 3rd place is revealed first, then 2nd, then 1st — each
with name, score, and a sound cue — before the full podium stands.
AC: finish a game with 3+ players → places appear one by one,
3 → 2 → 1, not all at once.

**R17 — Winner screen + own result.**
After the podium: winner name big, confetti, and each student sees
their own final rank and score. Teacher gets rematch; students get
review / retry-wrong. Review is a separate screen, not dumped under
the podium.
AC: finish → winner celebrated; student phone shows own rank/score;
review opens only when tapped.

### Sound, points, modes

**R18 — Sound design (synthesized, no audio files).**
WebAudio-synthesized cues, no downloads: lobby join pop (teacher),
get-ready beeps, options-appear whoosh, last-5-seconds tick, lock-in
click, correct chime, wrong low tone, leaderboard sting, podium
drumroll/fanfare. Sound unlocks on first user gesture (join/start tap)
per browser rules; a visible mute toggle on teacher and student
screens; muted state remembered per device. No background music loop
in v1 (classroom noise + file weight); cues only.
AC: play a full game with sound on → each beat has its cue; mute →
silence everywhere; reload → still muted.

**R19 — Speed-based points by default.**
Live games award speed-based points by default (teacher can switch to
accuracy-only fixed points at share time). Formula, per correct answer:

```
points = round(questionPoints × (1 − 0.5 × elapsed / timeLimit))
```

Instant correct ≈ full points; correct at the buzzer ≈ half points;
wrong/no answer = 0. `elapsed` is measured from options appearing
(end of reading phase), so reading time never costs points. Streaks
are displayed (R12) but add no points (keeps scoring explainable).
AC: two phones answer correctly, one instantly, one at the last
second → instant earns ~2× the buzzer answer; teacher can explain why.

**R20 — Self-paced instant feedback.**
In self-paced mode (not assignment with answers hidden until deadline),
each answer immediately shows correct/wrong, the correct answer, and
the explanation, then a Next button. Assignment hide-answers behaviour
is unchanged.
AC: self-paced quiz → answer Q1 → feedback + correct answer before Q2;
assignment with hidden answers → no feedback until deadline (existing
behaviour preserved).

**R21 — Phones stay in sync.**
Phase changes (options appear, reveal, leaderboard, podium) reach all
phones within ~1 s of each other. Polling at ≤500 ms in live mode
satisfies this; no WebSocket required by this spec.
AC: two phones side by side through a full question → beats change
together, never >1 s apart.

**R22 — Projector follows the same rhythm.**
Projector/big-screen view shows the same beats large: lobby QR/PIN +
names, reading (question big), answer (options + timer + count),
reveal chart, leaderboard, podium sequence. Student phones in
projector mode show shape tiles during answer phase and personal
feedback (R12) after reveal.
AC: projector mode game → big screen and phones change beats together;
phone shows tiles, then +points/rank after reveal.

**R23 — Accessible and fully localized.**
Colour is never the only signal (shape + text always present);
correct/wrong uses icon + text; animations respect
`prefers-reduced-motion`; timer has a text equivalent; every new
string exists in all 14 languages before release (no English fallback
in production).
AC: switch phone to Bengali and Japanese → all new beats localized;
enable reduced motion → no large animations, game still playable.

**R24 — Reconnect and refresh are safe.**
Refreshing or reopening the join link on the same device returns the
student to the game as themselves (same nickname, score, streak).
Teacher refresh during a live game returns to host controls. If the
teacher's device dies in manual mode, students see a clear waiting
state (game resumes when teacher returns or auto-advance takes over
if enabled) — never a frozen timer pretending to run.
AC: mid-game, refresh student phone → back in game, score intact;
refresh teacher phone → host controls back.

**R25 — Ungraded types keep the rhythm.**
Polls, word cloud, open-ended, scale, ranking follow the same beats
(reading → answer → results chart) with no fake correct answer, no
points, and no streak change. Personal feedback beat shows "Thanks —
your answer is in" style confirmation instead.
AC: live poll question → reading, answer, chart reveal, no
correct/wrong or points shown.

## Non-goals (v1 of this spec)

- Background music loops / audio files (R18 is cues only).
- WebSockets / Durable Object hibernation rework (500 ms polling meets R21).
- New question types, builder redesign, assignment changes.
- Copying Kahoot artwork, sounds, or text — rhythm only, own design.
- Anti-cheat beyond current rules (answer keys never leave the server
  before reveal — that invariant is kept and must be re-tested per task).

## Invariants any implementation must keep

1. Answer keys are never sent to students before the reveal beat
   (reading/answer payloads contain no correct-answer data).
2. Server clock decides phase deadlines; client timers are display only.
3. Hide-answer mode and assignment answer-hiding keep their current
   guarantees; R11/R12 payloads must respect them (no correct label,
   no points/rank leak while hidden).
4. 14-language parity for every new string; RTL (ar/ur) layouts work.
5. Free-tier only: no new paid services; WebAudio synth, no assets.
