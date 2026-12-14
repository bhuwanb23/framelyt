# Define — Metrics, Falsify Tests, Risks, Gates, Timeline

Plain words:

- Falsify test = test that can prove idea wrong. Run it early.
- Metric = number we count. Target = bar to pass. Kill bar = stop/pivot line.
- Gate = decision point. No pass, no next phase spend.

Inputs: POV + scope in `01-point-of-view.md`, `02-jobs-and-scope.md`. Evidence in `../01-empathize/`. Judge criteria in `../00-hackathon/03-prizes-judges-criteria.md`.

---

## 1. Success metrics (demo + validation)

### North-star demo metric

**Cold chain time:** seconds from open (sample loaded) to linked edit visible in deck. Target ≤90 sec scripted demo. Stretch ≤60 sec. Measure in rehearsal recordings.

### Validation metrics (real users, log every run)

| Metric                       | How measured                                                                                              | Target (pass)                                                               | Kill / pivot bar                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| M1 Note→sendable pack time   | Timed: messy note → spec+tasks+deck view ready to send. Compare vs user current tools rebuild (same note) | Our flow ≥2× faster median, and ≥70% time saved on deck+update rebuild step | <1.3× faster or users refuse step → pivot hero or stop           |
| M2 Trust check               | User spots uncited claim; rates send-confidence 1–5 before/after tags                                     | Median ≥4 after tags; ≥4/5 users catch planted unverified line              | Users ignore tags / still send invented line → redesign trust UI |
| M3 Linked-edit comprehension | 5-sec muted test: “What just happened?”                                                                   | ≥4/5 say “edit updated deck/tasks” unaided                                  | Majority miss it → enlarge propagation cue / change hero         |
| M4 Guided completeness       | Fields completed without help; help asks counted                                                          | ≥5/6 fields, ≤2 helps                                                       | Jargon stall >5 min → rewrite labels/order                       |
| M5 Willingness               | “Would you use for next real note?” 1–5 + verbatim reason                                                 | Median ≥4, ≥3 users                                                         | Median ≤2 → no-go PM track                                       |
| M6 HiFred gap                | Hands-check log: minutes setup, chain completeness, price                                                 | Documented gap in ≥1 demo-critical dimension                                | HiFred does chain free/easy → reposition/stop (see risks)        |

Sample sizes for hackathon honesty: usability n=5 target (3 minimum to report any claim). Label n everywhere. No survey % invented. Vendor savings never quoted as ours.

### Judge-criteria mapping

- Execution: M1 + cold-open success rate (5/5 opens to sample, 0 login walls).
- Originality: checklist vs rivals — linked views + source tags + no-PM guide in one free demo. Must be screen-visible, not text-claimed.
- Value: M1, M5 + verbatim quotes (with permission) + named persona on slide 1 of Devpost text.
- Demo/iteration: test log table (who, task, time, fail→fix). V1 doc-only → V2 linked (claim only if actually built/tested in that order; else state tests run honestly).

## 2. Falsify test plan (run in Ideate validation, before heavy build)

Cheap-first order:

1. **HiFred 15-min hands-check.** Run its flow with same messy note. Log setup min, input→spec→tasks→deck completeness, price wall. Save screenshots/notes in docs. Decide rival sentence truth.
2. **Timed rebuild (n=3–5).** Give one messy note. Task A current tools, Task B prototype/paper flow (Wizard-of-Oz OK pre-build). Count minutes, throws (contradictions across outputs), why-recall after 10 min.
3. **Trust probe.** Show spec with 1 planted unverified metric. Ask “send-ready?” Record catch rate + confidence shift with tags on/off.
4. **5-second hero test.** Muted 7-sec clip of linked edit. Ask what changed. Iterate cue size/labels.
5. **Interview sprint (30 min × 3 small teams).** Last-feature story: tools touched, rewrite minutes, where why lives, paste-vs-integrate, would-pay probe (do not lead). Permission for quotes.

Decision rule: 2+ kill bars hit → stop/pivot before build hours burn. One miss → fix hero/flow and retest once.

## 3. Risks register

| Risk                                       | P/I       | Mitigation locked in Define                                                                                   |
| ------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------- |
| HiFred/ChatPRD parity kills Originality    | High/High | Hands-check first; hero = linked edit + tags + no-PM guide free cold demo. Never claim “first/no competitor.” |
| Everything-clone sprawl, unfinished core   | High/High | Scope fence file 02. One loop, 1 project, no auth/sync. Cut list ordered.                                     |
| AI slop habit: invented dates/metrics      | Med/High  | No-source = Unverified default. Templates over live LLM. Sample labelled.                                     |
| Deck looks amateur / PPT expectation       | Med/Med   | 5 clean slide views, big type, print CSS. Promise “deck views + copy,” not PPTX perfection.                   |
| Users want live Linear/Notion sync day one | Med/Med   | Paste-in + copy export for demo. Log request as V2. Interview probe early.                                    |
| LLM cost/latency/API failure on stage      | Med/High  | Offline template path is demo path. LLM optional polish only. Record backup video.                            |
| Only vendor pain; local teams shrug        | Med/High  | Falsify tests §2 before build lock. Kill bars explicit.                                                       |
| Time: Dec 15 hard close                    | High/High | Timeline §5. Freeze 1pm IST Dec 15. Buffer submit 5pm IST.                                                    |
| Trademark “Cursor” in name                 | Low/Med   | Working label OneSource PM. “Cursor for PMs” only as analogy text, not product name. Legal-safe wording.      |
| Privacy: pasted real notes                 | Med/Med   | Local browser only for demo. Warn “demo stays on device.” No upload promise.                                  |

P/I = probability/impact.

## 4. Assumptions and ethics / guardrails

Assumptions (Hypothesis until tested): A1–A5 in file 02 §7.

Guardrails (non-negotiable):

- No fabricated quotes/metrics/testimonials. Sample data labelled Sample on screen.
- No “AI detector” score. No auto-send. Human confirms unverified lines.
- Quotes/screenshots only with permission. Store raw notes per interview guide ethics in `../01-empathize/04-interview-guide.md` (adapt names/roles).
- Prices/competitor claims rechecked morning of submission. HiFred unknown stays “unknown” until checked, then cited with date/method.
- Accessibility: keyboard reachable tabs/buttons, contrast tags not color-only (icon+text Linked/Unverified), readable muted demo.

## 5. Timeline to deadline (Define locks scope; Ideate/Build follow gates)

Hard close Dec 15, 2026 11:45pm EST = Dec 16 09:45 IST. Submit target Dec 15 5:00pm IST. Freeze 1:00pm IST. (See README.)

| Block             | Work                                                            | Exit artifact                |
| ----------------- | --------------------------------------------------------------- | ---------------------------- |
| Define (now)      | This pack + user confirm                                        | POV/scope/metrics locked     |
| Ideate fast       | 3 chain variants scored, pick hero order, paper/WoZ test plan   | `../03-ideate/` concept pick |
| Validation sprint | HiFred check + rebuild/trust tests (parallel w/ skeleton build) | Test log v1, go/no-go        |
| Build MVP loop    | File 02 in-scope only. Sample data + paste path                 | Cold demo ≤90s               |
| Polish + record   | Muted-legible deck, backup video, Devpost text from test log    | Freeze checklist pass        |
| Submit buffer     | Upload by 5pm IST Dec 15                                        | Confirmation screenshot      |

Hour budget rule: validation + HiFred check before 50% of build hours spent. If kill bars hit after build start, cut to trust+guide demo (single screen chain) rather than polishing views.

## 6. Define exit gate (user confirm = move to Ideate)

Checklist:

- [x] One POV + primary user locked (file 01).
- [x] Jobs ranked, journey, MVP loop, scope fence, data rules (file 02).
- [x] Metrics, falsify tests, risks, ethics, timeline (this file).
- [ ] User confirms: “move to Ideate” (or sends edits).
- [ ] Open unknowns owned: HiFred check, interviews, hero order — assigned to Ideate validation, not forgotten.

Next phase (Ideate) must deliver: ≥3 chain concepts scored vs criteria+evidence, hero pick, build-hour estimate vs timeline, test scripts ready to run. It must not reopen track/user without new falsifying evidence.
