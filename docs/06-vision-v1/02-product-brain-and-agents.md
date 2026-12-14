# Vision v1.0 — Product Brain and AI Agent System

Source sections: §2 Agents (21–48), §3 Brain (49–67). Engine layer for all other modules.
Model base detail: `../05-onesource-v2/02-product-brain.md` (domains, entity fields, link types). v1.0 expands it; conflicts resolved in favour of this file.

Plain words:

- Agent = AI worker given a job with steps, tools, and approval gates.
- Sandbox = safe draft area. Agents work there. Main product changes only after human approval.
- Knowledge graph = map of facts and links (requirement → evidence → decision).

---

## 1. AI Agent System (§2, features 21–48)

Execution engine behind OneSource. Each named agent is a reusable role template on one runtime, not a separate product.

Specialist agents:

- 21 Autonomous research · 22 Product strategy · 23 Market analysis · 24 Competitor intelligence
- 25 Customer research · 26 Ideation · 27 PRD generation · 28 UX design
- 29 Diagram generation · 30 Roadmap planning · 31 Task decomposition
- 32 Product critique · 33 Risk analysis · 34 Documentation
- 35 Presentation · 36 Analytics · 37 Change impact

Runtime and control:

- 38 Agent orchestration (plans multi-agent steps, order, handoffs)
- 39 Parallel execution · 40 Task delegation · 41 Progress monitoring
- 42 Background jobs · 43 Checkpoints (save state, resume safely)
- 44 Human approval gates · 45 Execution history (sources, edits, failures)
- 46 Custom agents · 47 Reusable workflows · 48 Model selection/configuration

**Addition — Agent Sandbox (team idea, P0):**
Agents explore ideas, generate alternatives, modify _draft_ artifacts (incl. Product Branches, file 06 §18) without touching approved product information. Promotion draft → approved needs approval gate (44) + lineage record.
Why: safe experimentation. Wrong AI ideas cost nothing. Trust grows.

Modes link (IDE §1, file 06): Ask = read-only answers. Plan = proposed steps first. Agent = execute approved steps. Manual = human edits, AI assists inline only.

Principle: AI proposes and drafts. Humans approve consequential product decisions. No autonomous product management promise.

## 2. Product Brain and Knowledge Engine (§3, features 49–67)

Persistent intelligence per product. Remembers _why_ decisions were made, not only what was written.

Core memory:

- 49 Product knowledge graph · 50 Persistent project context
- 51 Semantic search (meaning-based find) · 58 Context retrieval for AI
- 59 Knowledge extraction (from docs/transcripts into graph objects)

Provenance and trust:

- 52 Source + citation tracking · 63 Evidence verification states (Linked / To confirm / Confirmed)
- 62 Assumption tracking · 66 Freshness monitoring (stale facts flagged)
- 67 Context-aware AI responses (answers cite Brain or refuse)

Structure and quality:

- 54 Requirement relationships · 55 Dependency mapping · 65 Cross-document relationships
- 60 Duplicate detection · 61 Contradiction detection

Memory over time:

- 53 Decision memory · 56 Product history · 57 Version tracking · 64 Product state snapshots

Every Brain object carries: stable id, sources, typed links, owner, status (draft/proposed/approved…), verification state, version history. (Full field set + link types: v2 file 02 §3–5, still valid.)

## 3. How Brain + Agents work together

1. User request in IDE (chat/palette/selection).
2. Orchestrator (38) plans steps, picks agents (21–37), shows Plan if requested.
3. Agents read Brain context (58), work in Sandbox on drafts/branches.
4. Outputs enter as proposals with lineage (sources + agents + model logged, 45).
5. Human reviews diffs, approves/rejects per item (44).
6. Approved writes update Brain, bump versions (57), flag stale linked artifacts (66).
7. Checkpoints (43) + history (45) allow undo, replay, audit.

## 4. Build implications

- One agent runtime powers all 17 specialists. Templates differ; engine shared. This is the "353 ≠ 353 builds" rule.
- Brain Foundation (Stage 5, file 06) precedes AI Engine (Stage 6). Agents without Brain = expensive chatbot.
- Eval needed before trust claims: cited-answer accuracy, proposal edit burden, contradiction-detection precision. Stage 11 gates.

---

Next: `03-research-ideation-strategy.md` (§4, §5, §8).
