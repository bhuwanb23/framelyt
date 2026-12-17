# Stage 3.2.16 — Local Performance Measurements

Produced by the "Subphase 3.2.16" API test harness in
`apps/api/src/main.test.ts` (in-process HTTP via supertest + a real
loopback socket for SSE TTFT), against the **test provider** only.

> These are local development-machine measurements on a shared Windows
> laptop (SQLite, in-process API). They are **not** production results,
> not load-test results, and will differ on other hardware. The test
> provider generates instantly; a real model provider adds network +
> generation latency on top of every chat/stream number below.

Run: 2026-12-17. Raw samples were written to
`apps/api/test-results/perf-3.2.16.json` by the harness (transcribed
here; the JSON is a generated artifact, not source).

| Operation                                           | Target    | Measured p95                               | Samples (ms)            | Verdict (local) |
| --------------------------------------------------- | --------- | ------------------------------------------ | ----------------------- | --------------- |
| Chat interaction (buffered ASK round trip)          | < 100 ms  | 42 ms                                      | 34, 32, 29, 35, 42      | Met             |
| Conversation retrieval (`GET /conversations/:id`)   | < 500 ms  | 5 ms                                       | 2–5 (×15)               | Met             |
| Streaming startup (`POST /chat/stream` ack)         | < 2000 ms | 136 ms                                     | 48, 124, 136, 132, 128  | Met             |
| Context build (`POST /chat/context-preview`)        | < 1000 ms | 24 ms                                      | 15–24 (×15)             | Met             |
| Tool dispatch (1-step agent run, sync)              | < 500 ms  | 174 ms                                     | 174, 104, 98, 103, 102  | Met             |
| Time-to-first-token (start → first `message.delta`) | < 2000 ms | 221 ms                                     | 221, 177, 193, 170, 193 | Met             |
| Cancel ack (`POST .../cancel`)                      | < 1000 ms | 12 ms                                      | 6, 6, 12, 5, 6          | Met             |
| Token use (context build sample)                    | —         | 333 tokens used / build on the CRM fixture | —                       | Reported        |
| Failures (5xx across harness)                       | 0         | 0                                          | —                       | Met             |

Notes:

- Chat interaction here is the full buffered round trip (auth, context
  build, generation stub, persistence), not just UI acknowledgement.
- Cancel ack was measured after the test-provider generation had
  typically already completed (the stub is instant); it proves the
  endpoint responds quickly and consistently, not mid-generation
  cancellation latency against a slow provider.
- The harness asserts only sanity ceilings (e.g. retrieval p95 < 2000 ms)
  so the suite stays stable on a slow shared machine; the
  p95-vs-target verdicts above are the recorded measurement, re-derived
  on every run of the 3.2.16 test.
- Unauthorized/duplicate/protected-without-approval zeros are covered
  by the 3.2.14 adversarial matrix and the 3.2.16 journey assertions,
  not by this timing harness.
