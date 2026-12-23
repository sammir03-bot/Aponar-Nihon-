# Brothers consult — Cue on Kahoot logic (2026-12-23)

User-authorized 2026-12-23 02:05 JST ('cue... সাহায্য নিও। kahoot কিভাবে কাজ করে').
One message sent to Cue agent 'mr' via Manus API, advice only, no action by Cue.
Cue replied in full (agent_status stopped). Verbatim reply below.

---

A literal feature-for-feature Kahoot clone isn't the bar for tomorrow. The teacher will judge whether she can start a class activity immediately, students can join and answer without confusion, and the result helps her teach. I'm treating this as advice only; I haven't inspected Sensei Hub itself.

1) Kahoot end-to-end. In the builder, a teacher creates a quiz, adds questions, marks correct answers, chooses a timer/points, and can add media; then previews and saves. For a basic quiz question, Kahoot documents 2–6 answer choices (over 4 may depend on plan) and 5 sec–4 min timers. To run live, choose Host live and a mode, set lobby options, show a PIN/QR/link, let players join, then Start. Questions appear on the host's shared screen while students answer on their devices; there's also a setting to show Q&A on students' devices. After each timer/all answers: answer distribution/correct answer, then a top-five leaderboard; the final screen is a podium. A rough demo run: 30–45 sec for launch/join, then 4–5 questions at ~15 sec each plus ~5–10 sec between for results/teacher comment, and 10–20 sec for the finish: about 2½–3½ minutes. Those are suggested timings, not Kahoot's fixed standard; normal hosting is teacher-paced. In autoplay, its results and leaderboard screens are 5 sec each.

Classic scoring: correct answers earn up to 1,000 points, reduced by response time using roughly `max points × (1 − (response time ÷ timer ÷ 2))`; a correct answer in under 0.5 sec gets full points, and a wrong answer gets 0. Classic answer streaks can be celebrated onscreen but do not add points. Accuracy mode prioritizes correctness over speed; special modes can use different scoring. Reports include session summary, average score, participants' correctness/unanswered/final score, question-level results, and flags for difficult questions, learners needing follow-up, or unfinished work; the host must be signed in for reports to be saved, and availability can depend on account/plan. Sources Cue cited: support.kahoot.com host-live, points, and reports articles.

2) Must-have logic for the first 3 minutes: (a) teacher can create/select a quiz, preview it, and start a live session without hunting through settings; (b) lobby clearly shows the join code/QR, participant count, and a clear Start/lock control; (c) student join works on a phone browser, with readable labels and no account/setup dead end; (d) each answer has unmistakable selected/submitted/too-late states, and the timer and question number match between host and every student; (e) responses lock exactly once, results reveal only after submit/timeout, and the correct answer plus response counts are clear; (f) the next-question control, leaderboard, and end screen are predictable; (g) teacher can choose a less speed-sensitive mode or give language learners enough time. For a Japanese language school, check Japanese IME entry, Bengali/Japanese line wrapping, Arabic RTL, and whether "14 languages" translates the interface only or also quiz content. A language switch that changes labels but breaks RTL or long text is worse than a smaller, honest language set.

3) Common rejection triggers: a pretty quiz that only works from the creator's laptop; QR/PIN or session state that breaks on refresh/rejoin; timer drift, duplicate answers, lost scores, or results that appear before answers lock; scoring that quietly rewards speed or adds fake streak bonuses; no useful answer explanation/results for teaching; phone text too small for a projector/phone pairing; language labels translated but controls, input, or RTL broken; and requiring students to create accounts before they can participate. Don't copy Kahoot's visual skin; copy the dependable classroom rhythm and teacher controls.

4) Rehearsal before the demo: run the full 4–5-question round using the actual classroom projector and at least two different student phones; join once by QR and once by code; test a late join, refresh/rejoin, duplicate nickname, timeout, wrong answer, and one slow connection; verify every student gets a submission confirmation and all counts/scores reconcile; switch to a second language and test Japanese IME + RTL on real devices; check screen readability at the back of the room; finish by opening the report and confirming it says what the teacher needs. Keep a backup join URL/code and a 60-second no-login explanation ready.

I'm unsure about Sensei Hub's current live-session behavior, actual 14-language coverage, and its reporting/rejoin logic because I haven't inspected or tested it. Official Kahoot help cited: builder, live hosting tips, live settings, question types/timers articles on support.kahoot.com.

---

## Muse cross-check vs docs/kahoot-logic-study-2026-12-23.md

No conflicts. Cue independently confirms the study's key findings:
- Speed formula `max × (1 − (t/T)/2)`, <0.5s = full points, wrong = 0 — study lines 71, 164-165.
- Streak visual only, no points — study lines 76, 166.
- Accuracy mode = correctness over speed — study lines 79, 169.
- Reports flag difficult questions + learners needing follow-up — study lines 147, 185.
- Autoplay results/leaderboard screens 5s each — consistent with study host-settings source.
- Cue adds rehearsal emphasis: projector + 2 phones, QR and code join, late join,
  refresh/rejoin, duplicate nickname, timeout, slow connection, IME/RTL/wrapping,
  back-of-room readability, backup join URL + 60-second no-login explanation.
- Cue's framing note: teacher judges immediate start, confusion-free join/answer,
  and teaching-useful results — not feature-for-feature clone parity.
