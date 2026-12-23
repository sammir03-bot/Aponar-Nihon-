# Brothers consult — Gemini + DeepSeek (2026-12-23)

User-authorized 2026-12-23 02:05 JST. Prompt (public, no private data): Kahoot end-to-end logic, why Japanese teachers choose it, ranked must-have checklist, clone mistakes, rehearsal checks for an original 14-language free classroom quiz demo.

## Model truth
- Gemini: user said 'gemini neon high'. API lists `gemini-4-neon` but quota limit 0 (HTTP 429, 2026-12-23 02:06 JST) — Neon did NOT run. `gemini-3.1-pro-preview`/`gemini-pro-latest` also quota 0; `gemini-3.8-flash` 503/timeout. Answer below is from **gemini-3.5-flash**, 2026-12-23 ~02:08 JST.
- DeepSeek: NOT consulted — CoArena key is not connected (vault capture pending, env key absent) and NVIDIA NIM doc says DeepSeek ids are not available on that key. Needs user vault submission to run `deepseek-v4-1-flash-1017`.

## Conflicts with kahoot-logic-study-2026-12-23.md (verified vs Kahoot help pages)
1. **Streak bonus points: Gemini WRONG/outdated.** It lists +100..+500 streak bonuses; Kahoot's current documented rule (study line 76) is streak = visual only, NO extra points. Sensei already matches current Kahoot. Do not add streak points.
2. **Phones = shapes only (classic mode): partial.** Gemini calls question text on phones a clone mistake; that is Kahoot classic/projector logic. Sensei deliberately shows text on student phones (no-projector classrooms) and has a projector mode — a design choice, not a bug. For demo, show projector mode for the classic look.
3. Formula, <0.5s max, points presets, difficult-question <35% flag: agree with study.

## Useful new points from Gemini
- Early cut-off when all answered = energy keeper; verify in rehearsal.
- Server-authoritative clock/scoring; input lockout + waiting state.
- Japanese specifics: anonymity/安心感, ○/× maru-batsu cues, 一体感 teacher-paced unity, CJK line-wrap (word-break: keep-all), IME nickname entry test (たろう/山田先生).
- Rehearsal: late join, double-tap, early completion, disconnect recovery, projector readability at 720p/1080p.

## Gemini answer verbatim (gemini-3.5-flash)

Here is the complete operational and technical breakdown of Kahoot, tailored for building a high-stakes classroom demo.

---

### Part 1: Kahoot End-to-End Architecture & Mechanics

#### 1. Builder
*   **Question Types:** 4-choice Multiple Choice (standard), 2-choice True/False, Type Answer, Puzzle (reorder), Slide (info only).
*   **Time Limits:** 5s, 10s, 20s (default), 30s, 60s, 90s, 120s, 240s.
*   **Point Multipliers:** 
    *   Standard (0 to 1,000 points)
    *   Double Points (0 to 2,000 points)
    *   No Points (0 points — used for survey/diagnostic questions)
*   **Choice Setup:** 2 to 4 options assigned fixed color/shape pairs:
    *   Red / Triangle (Top-Left)
    *   Blue / Diamond (Top-Right)
    *   Yellow / Circle (Bottom-Left)
    *   Green / Square (Bottom-Right)

#### 2. Host & Lobby Phase
*   **Host Display:** Displays Game PIN (6–7 digits), QR Code, dynamic player join counter ("8 Players"), and real-time nickname list. Background plays a high-energy 120 BPM audio loop.
*   **Socket Registration:** Player enters PIN + Nickname on mobile. Server registers socket ID, validates room status, pushes nickname to Host screen via WebSocket, and renders "You're in!" on player device.

#### 3. Live Game Beats & Timings (The "Heartbeat")

```
[Host Clicks Start] 
       │
       ▼
[Get Ready Screen] ──(3–5 seconds)──> Host: Question Title + "3...2...1"
       │
       ▼
[Question Active]  ──(Timer: e.g. 20s)──> Host: Question + Image + Answer Shapes
       │                                  Player: 4 Color/Shape Buttons ONLY
       │
       ├──> Auto-Trigger: ALL registered players submit answer 
       │    OR Timer hits 0s
       ▼
[Answer Reveal]    ──(Immediate / 1s transition)──>
       │             Host: Bar chart of answers + Highlights correct option
       │             Player: Green Check (Correct) / Red X (Incorrect) + Points earned
       ▼
[Leaderboard Screen]──> Host: Top 5 players + Score tick-up animation + Streak banners
       │
       ▼
[Next Question / Podium (End of Game)]
```

#### 4. Scoring & Streak Math

##### Point Calculation (Time Decay Formula)
Kahoot does **not** give flat points. Points scale down linearly based on response latency.

$$\text{Score} = \left\lfloor \left( 1 - \frac{t}{2T} \right) \times P_{\max} \right\rfloor$$

*   $t$ = Player response time in seconds (measured server-side upon receiving payload).
*   $T$ = Question total duration (e.g., 20s).
*   $P_{\max}$ = Maximum base points (1,000 or 2,000).
*   **Rule:** If answered in < 0.5s, points $\approx 1000$. If answered at the last second ($t \approx T$), points $\approx 500$. Wrong answers = 0 points.
*   *[Uncertainty Note: Kahoot's actual server adds a minor latency buffer (~200ms) to account for websocket transmission delay so fair latency doesn't penalize slow networks, but the 50%-decay floor formula above is the verified public baseline.]*

##### Streak Mechanics
*   **Streak 1:** +0 bonus
*   **Streak 2:** +100 bonus
*   **Streak 3:** +200 bonus
*   **Streak 4:** +300 bonus
*   **Streak 5+:** +500 bonus (capped at +500 per question thereafter)
*   *Incorrect answer resets streak to 0 immediately.*

#### 5. Reports & Analytics
*   Post-game telemetry exports: Overall class accuracy %, "Difficult Questions" (where <35% answered correctly), and individual student scorecards.

---

### Part 2: Why Japanese Teachers Choose Kahoot (Logic & Visual Details)

Japanese language educators (both native JLPT/Japanese language schools and English teachers in Japan) lean heavily on Kahoot due to specific UX and pedagogical alignments:

1.  **Low-Stakes Anonymity and "Anshinkan" (安心感 - Sense of Security):**
    *   Japanese classroom culture often suffers from "fear of losing face" (shame in wrong answers).
    *   Because questions are displayed on the main projector and players push abstract shapes on their own devices, peers cannot see what choice an individual tapped.
2.  **Visual Alignment with Japanese Standard Symbols:**
    *   Japanese grading natively uses **Circle ($\bigcirc$) for Correct** and **Cross ($\times$) for Incorrect** (Maru/Batsu). Kahoot’s binary red/blue True-False screen aligns naturally with Japanese non-verbal cues.
3.  **Teacher-Paced "Ittaikan" (一体感 - Sense of Unity):**
    *   Self-paced quizzes (like Google Forms or Quizizz) isolate students. Kahoot forces the entire class to look up at the main board together, talk during leaderboard reveals, and move as one cohort.
4.  **Handling Furigana and CJK Text Layouts:**
    *   Japanese teachers select tools based on whether the UI breaks Kanji, Romaji, and Hiragana gracefully. Text engines that auto-wrap mid-Kanji compound words ruin language exercises.

---

### Part 3: Ranked Must-Have Logic Checklist (Demo Priority)

Ranked by implementation urgency for a demo tomorrow:

| Rank | Priority | Logic/Feature Component | Exact Technical Specification |
| :--- | :--- | :--- | :--- |
| **1** | **P0** | **Server-Authoritative Clock & Sync** | Timers **must** run on the server node. Broadcast `STATE_UPDATE` containing `current_question`, `time_remaining`, and `game_state` via WebSocket. Never rely on client clocks. |
| **2** | **P0** | **Early Answer Truncation** | Maintain `submitted_count`. If `submitted_count == total_active_players`, immediately override timer and fire `ANSWER_REVEAL` event. |
| **3** | **P0** | **Time-Decay Score Engine** | Calculate points server-side on answer arrival timestamp using $1000 \times (1 - (t / 2T))$. Prevents client score tampering. |
| **4** | **P1** | **Player Input Lockout** | Upon client tapping an option, immediately disable all 4 color buttons, trigger device vibration (if mobile), and display "Waiting for time to expire..." |
| **5** | **P1** | **3-Beat View State Management** | **Host:** Lobby $\rightarrow$ Question Display $\rightarrow$ Answer Distribution Chart $\rightarrow$ Leaderboard. **Player:** Input Grid $\rightarrow$ Pending State $\rightarrow$ Result Splash (Green/Red + Score). |
| **6** | **P1** | **CJK / UTF-8 Input Safety** | Japanese text input for nicknames (Hiragana/Kanji via IME) must not crash socket strings. Force font rendering to fallback to `sans-serif` or standard CJK system fonts (Noto Sans JP / Meiryo). |
| **7** | **P2** | **Streak Counter logic** | Track integer `streak_count` per player session. Increment on correct, reset to 0 on incorrect, add flat bonus points ($100 \times \min(\text{streak}-1, 5)$). |

---

### Part 4: Common Clone Mistakes

1.  **Putting Question Text on Mobile Devices (Classic Mode):**
    *   *Mistake:* Displaying question text and answer text on player phones.
    *   *Why it breaks the feel:* Students stare down at their phones instead of looking up at the projector screen, destroying class cohesion. Phones should act as raw controllers (just the 4 colors/shapes).
2.  **Ignoring Early Cut-off:**
    *   *Mistake:* Waiting 20 seconds for the timer to reach zero even after all 10 students have submitted their answers.
    *   *Why it breaks the feel:* Kills energy in the room. The transition to the chart must happen instantly once the last player answers.
3.  **Linear Point Allocation:**
    *   *Mistake:* Giving a static 100 points regardless of speed.
    *   *Why it breaks the feel:* Fast answers create dopamine hits and competitive excitement. Without speed-decay scoring, leaderboards rarely change position.
4.  **Client-Side Score Calculation:**
    *   *Mistake:* Calculating points on the phone and sending the score to the host.
    *   *Why it breaks the feel:* Network latency, cheat vulnerability, and desynchronized leaderboards.
5.  **Broken Japanese Line Wrapping (CJK Rendering):**
    *   *Mistake:* CSS without `word-break: keep-all;` or `overflow-wrap: break-word;`.
    *   *Why it breaks the feel:* Japanese Kanji words split unnaturally across line breaks (e.g., **日本語** splitting into **日本** on line 1 and **語** on line 2), making language quizzes unreadable.

---

### Part 5: Rehearsal Verification Checklist (Night Before Demo)

Run these tests with **at least 3 active device windows** (e.g., 1 Host Laptop + 2 Mobile Phones):

*   [ ] **Latent Join Test:** Join a player via PIN *after* Question 1 has started. Does the server gracefully set the new player to "Waiting for next question..." without crashing the host?
*   [ ] **Rapid-Click Double Submission:** Tap answer buttons repeatedly on mobile. Does the server register only the first answer timestamp and block secondary inputs?
*   [ ] **Early Completion Trigger:** With 3 connected players, submit answers on all 3 within 4 seconds. Does the Host timer instantly drop to 0 and jump to the answer distribution chart?
*   [ ] **Streak Reset Test:** Get Question 1 and 2 right (verify streak bonus added), get Question 3 wrong. Verify streak resets to 0 and bonus drops to +0 on Question 4.
*   [ ] **Japanese IME / Kanji Nickname Entry:** Enter `"たろう"` and `"山田先生"` as player nicknames. Verify they render correctly on both the Host lobby screen and Leaderboard without character encoding errors (`???` or square replacement boxes).
*   [ ] **Projector Resolution Scaling:** Render Host View at 1920x1080 and 1280x720 resolutions. Verify answer shapes and chart bars are bold, high contrast, and readable from 5 meters away.
*   [ ] **Socket Disconnect Recovery:** Turn on Airplane Mode on one phone mid-question, wait 5 seconds, turn it off. Does the room state recover cleanly or freeze the Host controller?
