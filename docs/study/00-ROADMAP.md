# TraceIQ Interview Roadmap (Backend + Full-stack with AI)

You are not memorising a project. You are learning **eight backend ideas and six AI ideas**, and you can point at TraceIQ as proof that you used each one. This handbook is organised that way.

| File | What it teaches | Priority |
|---|---|---|
| `01-architecture.md` | Draw the system, walk a request end to end, the schema, SQL vs NoSQL, **what breaks when X dies** | P0 |
| `02-backend-concepts.md` | Queues, Redis, caching, rate limiting, idempotency, indexing, transactions, auth, streaming | P0 |
| `03-detection-engine.md` | How detection, incidents and risk scores work. You said you know nothing here, so start with it | P0 |
| `04-ai-genai.md` | LLMs, tool calling, embeddings, RAG, agents, LangChain vs LangGraph, the verifier | P0 |
| `05-drills.md` | Question bank, mock-interview rules, last-day checklist | P0 (daily) |

---

## 1. The answer formula (use it for every concept)

Interviewers asking "I see you used caching" want this ladder. Practise saying it in this order:

1. **What it is**: one sentence a non-expert would follow.
2. **Why this system needed it**: the problem, with a number or example.
3. **The options**: two or three alternatives, one line each.
4. **What I chose and why**: the deciding reason, in one sentence.
5. **The trade-off or limit**: say it before they find it.
6. **What I'd change at scale**: shows you can think past the project.

Example (caching): *"Caching stores a computed answer closer to the reader so we skip the slow work. The dashboard runs aggregate queries over a big table, and every viewer hits it every few seconds. Options were an in-process map, Redis, or an HTTP/CDN cache. I used Redis with cache-aside because several processes need to share it and the worker must be able to invalidate it. The trade-off is staleness: up to 60 seconds, and under heavy ingestion my invalidate-on-write means the hit rate is low. At scale I'd drop the explicit invalidation and lean on a short TTL, or use versioned keys."*

## 2. Priority

**P0, must be perfect (about 75% of questions):**
- Draw the architecture, and the ingest request from API key to alert.
- Queue + worker: why, retries, idempotency, backpressure, ordering.
- Redis: its four jobs in TraceIQ and what happens when it dies.
- Caching: cache-aside, TTL, invalidation, why not other patterns.
- Schema and indexes: why each index exists; Postgres vs NoSQL.
- Detection engine: rules-as-data, Redis sorted-set windows, cooldown, order-independence.
- Incidents: the advisory lock. Risk score formula.
- AI agent: LangGraph graph, tool calling, structured output, verifier, prompt injection.
- Embeddings and semantic search: what, how, limits.
- Failure scenarios.

**P1, strong answer, less depth:** rate limiting, SSE streaming, cursor pagination, JWT + refresh rotation, health checks, graceful shutdown, logging, testing with fakes.

**P2, know the one-liner:** frontend state (React Query, zustand), simulator, webhooks + SSRF, landing page.

## 3. Time-boxed plans

Pick the one that matches the days you have. Every block ends with **saying the answers aloud**. Reading alone will not hold up in an interview.

### 3-day crash (about 5 hours per day)
| Day | Do |
|---|---|
| 1 | `01-architecture.md` fully. Draw the diagram from memory 3 times. Then `03-detection-engine.md` sections 1 to 4 |
| 2 | `02-backend-concepts.md` modules 1 to 8. Then `04-ai-genai.md` sections 1 to 6 |
| 3 | Rest of `04`. Then `05-drills.md`: 40 rapid-fire questions aloud, 2 mock interviews |

### 5-day (about 3 hours per day)
| Day | Do |
|---|---|
| 1 | Architecture + request flow + schema |
| 2 | Detection engine + incidents + risk |
| 3 | Backend concepts (queue, Redis, caching, idempotency, indexes) |
| 4 | AI: concepts, then the TraceIQ agent code walk |
| 5 | Failure scenarios, then drills and mock interview |

### 7-day (about 2 hours per day)
Days 1 to 5 as above, one topic per day with a second pass on weak spots. Day 6 for P1 topics (rate limiting, SSE, auth, pagination). Day 7 for full mock interviews and the code walk-throughs.

## 4. Daily routine (works for any plan)

1. **Read** the module (20 to 30 min). Use the "Where in the code" lines and open the files. Don't just read the notes.
2. **Close it and teach it**: explain it aloud to an imaginary interviewer, or record your voice. Anything you fumble goes on a list.
3. **Fix the list**: reread only those parts.
4. **Quiz yourself** with the matching questions in `05-drills.md`.
5. **Ask me** to quiz you. Say "quiz me on module X" and I'll ask questions one at a time and mark your answers.

## 5. Files to be able to open and walk through

| File | Shows |
|---|---|
| `traceIQ-backend/src/services/events.service.ts` | Producer: event ID, queue add, backpressure |
| `traceIQ-backend/src/workers/events.worker.ts` | Consumer: save, detect, invalidate, embed |
| `traceIQ-backend/src/modules/detection/rule.evaluator.ts` | The three rule types |
| `traceIQ-backend/src/modules/detection/rule.store.ts` | Redis `MULTI`, Lua cooldown |
| `traceIQ-backend/src/models/incident.repository.ts` | Transaction + advisory lock |
| `traceIQ-backend/src/modules/detection/risk.ts` | Risk formula |
| `traceIQ-backend/src/modules/ai/graph/investigation.graph.ts` | The agent graph |
| `traceIQ-backend/src/modules/ai/evidence.ts` | The verifier |
| `traceIQ-backend/src/modules/ai/tools/ai.tools.ts` | The four tools |

## 6. Rules for the interview

- **Never claim what isn't built.** Say "I would" for improvements, "I did" for what exists.
- **Say the limits first.** It reads as senior. The big three: rate limiter is per-process memory, semantic search scans the newest 500 events in app code, and ingestion depends on one Redis.
- **Numbers help.** 202 in milliseconds, about 250 events/s processed, 3 attempts with 2/4/8 s backoff, queue cap 20,000, 15 min access token, 30 day refresh, 7-day risk half-life, 5 failed logins in 10 minutes.
- **If you don't know:** say what you'd check ("I'd run EXPLAIN on it") rather than guessing.
- **Don't say "just".** "It's just a queue" undersells decisions you made.

## 7. Honest limits you must be able to say yourself

1. One Redis does queueing, caching and detection state. It's a single point of failure for ingestion.
2. Rate limiters use the in-memory store, so counts are per process.
3. Rules can't see "many accounts, few guesses each" (credential stuffing). That needs statistics or ML.
4. Semantic search compares against the newest 500 embedded events in application code. At scale: pgvector.
5. Only live events get embeddings, because of the free-tier quota.
6. No integration tests against a real DB in CI. The agent has no evaluation set (the verifier guarantees citations, not completeness).
7. Dashboard cache is invalidated on every ingested event, so under heavy ingest it rarely hits.
