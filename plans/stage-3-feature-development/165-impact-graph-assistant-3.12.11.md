# 165 — AI Graph Assistant (Stage 3.12.11)

Follows doc 164. Spec source: `docs/plans/stage_3.12.md` section 16.

## Backend (`POST /entities/:id/graph/ask`, `POST /projects/:id/graph/ask`)

Deterministic fake-provider Q&A over a projected subgraph — no live LLM, following the locked marker pattern:

- `GraphQueryService.askGraph` authorizes exactly like graph queries (entity neighborhood depth 5, or whole-project projection; outsider 404), serializes a lean subgraph context (node id/title/kind/evidenceCount + edge id/type/endpoints), and sends it in a `GRAPH_ASSISTANT_REQUEST` prompt through `AiGatewayService.generateStructured`.
- The `TestAiProvider` branch derives the answer **from that JSON**: why-connected questions BFS a traced path between the two titled entities; dependents questions list incoming neighbors of the center; evidence questions list `evidenceCount = 0` nodes; anything else summarizes the focus node's connections. Answers are capped (600 chars, 50 citations).
- The reply is schema-validated (`graphAnswerSchema`) and every cited node/edge id is re-checked against the subgraph id sets — hallucinated ids are filtered before responding, so citations ⊆ subgraph by construction.

## UI (assistant panel in `graph-explorer.tsx`)

- Header toggle ("Ask assistant") opens a panel above the canvas: canned starter questions — _Why is this connected?_ and _What depends on this?_ (entity scope, shown when a node is selected) plus _Lacking evidence_ (always) — and a free-text ask box (Enter submits).
- Scope follows selection: with a node selected the entity endpoint answers; otherwise the project endpoint.
- The answer renders as text with citation chips (node titles); clicking a citation selects that node in the inspector.

## Verification

- Unit (`graph-contracts.test.ts`, 42 tests): the real `TestAiProvider` handler wired through `askGraph` — why-connected path answer with exact citation ids, dependents + evidence intents, hallucinated-id filtering with a rogue stub provider, ask/answer schema validation. Green.
- API `Subphase 3.12.11` (`main.test.ts`): why-connected chain (requirement→decision→goal, 2 cited edges), dependents answer names the implementing task, project-scope evidence list excludes the evidenced requirement, blank question 400, outsider/unknown 404 on both endpoints. Green.
- E2E (`impact-graph.spec.ts`): open panel, starter-why answers with 3 citations, clicking the decision citation moves the inspector off the requirement. Green.
