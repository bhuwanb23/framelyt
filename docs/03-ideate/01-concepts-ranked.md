# Ideate — Concepts Ranked for Dec 15

Scoring: 1–5 per Devpost criterion (5 best). Build risk judged for a Dec 15 submit with possible zero API keys.

## Concept 1 — Unscatter (text chaos → 3 calm actions) ★ Recommended default
- **User/problem:** Persona A. Deadlines scattered across 6–15 tools; procrastination blocks starting even when seen.
- **Core loop (≤90 sec):** Paste messy multi-source text → tap Unscatter → Today shows max 3 actions, each with why-it-matters + 10-minute first step. Rest parked (trusted, not deleted). Tap Start → only step 1 + timer.
- **Distinctive mechanic:** reduction + sequencing + parked pile. Not a to-do list.
- **Demo data:** preloaded realistic messy paste (LMS line, email deadline, shift note, form link) + own-paste box.
- **Tech:** single-page HTML/CSS/JS, rule-based parsing (dates/keywords), localStorage. No API key required. Optional LLM later, core must not depend on it.
- **Iteration story to earn honestly:** V1 sorted-by-date full list → interviewees say still overwhelming → V2 top-3 + 10-min step. Only claim with quote log rows.
- **Scores:** Execution 5, Originality 3 (4 if parked-pile visible in screen 1), Value 5, Demo/Iteration 4. **Risk: low.** Main risk = looking like generic to-do app.
- **Build estimate:** 4–6 focused hours incl. demo data.

## Concept 2 — ProveIt / MyWords (teach-back before submit)
- **User/problem:** Persona B. Fast AI answers, low trust, detector fear.
- **Core loop:** Paste AI answer + own notes → app separates supported / uncertain / unsupported → 3 teach-back prompts → student explains in own words → keyword-coverage check → Ready / one gap left.
- **Distinctive mechanic:** proves understanding; explicitly refuses detector scoring.
- **Tech:** rule-based checks on demo data; optional LLM only with key. Scripted offline path mandatory.
- **Scores:** Execution 3, Originality 5, Value 4, Demo/Iteration 4 (V1 detector-score → V2 teach-back, if tested). **Risk: medium-high.** Live AI variance can stall demo; credibility dies if detector accuracy is implied.
- **Build estimate:** 6–9 hours. Choose only if teach-back loop demos cleanly by Dec 15, 11 am IST.

## Concept 3 — Re-Entry (2-minute restart after phone pickup)
- **User/problem:** Persona C. Pickup costs ~20 min focus; guilt spirals.
- **Core loop:** Study timer → simulated pickup sends task to parking lot → return shows only last note + next tiny step (2-min re-entry) → honest end log (planned vs actual, no shame copy).
- **Distinctive mechanic:** re-entry from your own notes. Timers/blockers alone = commodity.
- **Scores:** Execution 4, Originality 2 as timer (4 only if re-entry is screen-1 wow), Value 3, Demo/Iteration 3. **Risk: medium.** Phone integration out of scope; simulate honestly and say so.
- **Build estimate:** 5–7 hours.

## Decision rule
- User picks 1/2/3, or stays silent → **default Concept 1**.
- Interview tally can override default only if tally is one-sided AND chosen concept passes a cold demo by Dec 15, 11 am IST.
- Saarthi check: local-work marketplace (rival). None of the three collide. Do not pivot into job-matching without strong interview evidence + fresh build estimate — no time.
