# 05: Drills: Questions, Model Answers, Mock Interviews

**How to use:** cover the answer, say yours aloud, then compare. Judge yourself on the **formula** (what → why here → options → choice → trade-off → improvement), not on matching my words.

---

## A. Rapid-fire (aim for 15 to 30 seconds each)

**1. Walk me through your project in a minute.**
Multi-tenant audit-log platform. Services POST events with an API key; the API validates and queues them and returns 202 in milliseconds; a worker saves to Postgres, runs rules, groups alerts into per-person incidents with a risk score; an AI agent investigates an incident with tools and a code verifier that removes any claim not backed by a real event.

**2. Why a queue?**
To decouple accepting from processing: fast responses, absorbing bursts, retries, and failure isolation. If the DB is slow or the worker is down, the API still accepts until the backlog cap, then answers 503 with Retry-After.

**3. Why 202?**
The event is accepted, not stored yet. 201 would claim it exists.

**4. Why BullMQ, not Kafka?**
Already running Redis, Node-native, retries/backoff/concurrency built in, and my volume (hundreds per second) doesn't need Kafka. I'd choose Kafka for replayable streams, many independent consumers, or millions per second.

**5. How do you avoid duplicate events on retry?**
The API fixes the event ID before queueing (random, or derived from tenant + idempotency key). The queue's `jobId` is that ID, and the worker saves with an upsert on it, so retries can't duplicate.

**6. What delivery guarantee do you have?**
At-least-once (BullMQ), made effectively exactly-once by idempotent consumers.

**7. What is backpressure?**
When the consumer can't keep up, producers are told to slow down instead of the buffer growing forever. Mine: more than 20,000 waiting jobs → 503 + Retry-After; nothing is stored from that request.

**8. Why Redis?** Four jobs: queue, cache, detection window state (sorted sets), rule version counter. In-memory speed, atomic operations, TTLs, Lua. Alternatives: Postgres (too heavy for per-event windows), in-process memory (not shared), Memcached (cache only).

**9. Which caching pattern and why?**
Cache-aside with TTL 60 s plus explicit invalidation. The cached values are computed aggregates, so write-through doesn't apply, and cache-aside fails safe if Redis is down.

**10. Downside of your caching?**
Invalidating on every ingested event keeps the hit rate low under load; a TTL alone would do. No stampede protection.

**11. Rate limiting?**
`express-rate-limit`, fixed window, on login (5 failed per 15 min), signup, investigate, backtest. Per-process memory, so for several instances I'd move to Redis-backed counters or the gateway. Ingestion is protected by backpressure instead.

**12. Token bucket vs fixed window?**
Fixed window is simple but allows a 2× burst across a boundary. Token bucket allows bursts up to a capacity and refills smoothly, which is better for APIs.

**13. Why does `tenantId` come first in every index?**
Every query has `tenantId =`; equality first lets the DB jump to one tenant's rows, then the next column serves the filter or sort.

**14. Offset vs cursor pagination?**
Offset slows with depth and shifts when rows are added; cursor jumps via the index and is stable. I use a cursor with `createdAt, id` as a tiebreak.

**15. Why Postgres, not Mongo?**
Relational data and transactions: alert + incident + activity must commit together, per-tenant incident numbers need uniqueness, advisory locks. JSONB gives flexibility for event metadata. At extreme event volume I'd move events to a time-series/columnar store.

**16. How do you prevent duplicate incidents?**
A transaction holding `pg_advisory_xact_lock` per tenant, so concurrent workers take turns; the second finds the first's incident and joins it.

**17. How does detection count 5 in 10 minutes?**
A Redis sorted set per rule+tenant+actor (member = event ID, score = event time), updated atomically with MULTI; code finds the busiest window containing the event.

**18. Events arrive out of order?**
Event time, not processing time; look both ways in time; keep entries longer than the window. Result is independent of order.

**19. What's the cooldown and why event time?**
Stops one attack raising dozens of alerts. Event time because importing history in minutes would otherwise silence later attacks. Claimed atomically with Lua; restored if saving fails.

**20. How do rule edits take effect with no restart?**
API bumps a Redis counter; the worker reads it per event and reloads that tenant's rules when it changes.

**21. What's a backtest?**
Runs the same engine and evaluator over past events with in-memory state and a collecting "save", so it predicts exactly what live would have raised.

**22. Risk score?**
Per alert: severity points × status factor × 7-day half-life decay; times a breadth multiplier for distinct rules; squashed with `1 − e^(−x/60)` to 0 to 100; computed on demand and explainable.

**23. What can't your rules catch?**
Credential stuffing (many accounts, few tries each) and slow-and-low. Next: aggregation by source and anomaly/ML baselines.

**24. What is tool calling?**
The model returns "call tool X with args"; my code executes it and returns the result as a message; the model continues. The model never executes anything itself.

**25. Why LangGraph?**
Explicit, testable control flow with a bounded loop and a mandatory verifier step, typed shared state, per-node failure handling, easy step streaming.

**26. LangChain vs LangGraph?**
LangChain: abstractions for models, messages, tools, structured output. LangGraph: stateful graphs for multi-step/looping agents. I use LangChain's pieces inside a LangGraph flow.

**27. What does the verifier do?**
Plain code: keeps a finding only if it cites ≥1 event ID that a tool really returned; strips invented IDs; drops unsupported findings and shows what it dropped. Guarantees traceability, not completeness.

**28. Why not an LLM to check the LLM?**
A model grading its own homework isn't a check: it's non-deterministic and can be influenced by injected text. Code is deterministic and testable.

**29. Prompt injection?**
Event data is attacker-controlled text that reaches the prompt. Mitigations: tell the model tool output is data; read-only tenant-bound tools; clamped args; verifier restricts what can be claimed. Prompts alone aren't enough, so capability limits matter more.

**30. Embeddings and semantic search?**
An embedding is a vector for meaning; cosine similarity ranks closeness. I embed a sentence per live event; the tool embeds the query and scores the newest 500 embedded events in app code. At scale: pgvector + HNSW.

**31. What is RAG?**
Retrieve relevant data, put it in the prompt, generate grounded in it. My agent does this through exact, timeline and semantic search tools.

**32. How is memory done?**
Follow-ups share a `threadId`; earlier verified summaries and findings are loaded into the prompt. The model is stateless; memory is just resent context.

**33. How do you stop the agent looping or costing too much?**
Max 3 investigator turns, recursion limit 12, capped tool results, small model, endpoint rate limit, planner fallback.

**34. How do you test an LLM agent?**
The model sits behind an `AgentLlm` interface (plan/investigate/report); tests inject a scripted fake, no network. Plus pure-function tests for the verifier and tools.

**35. What happens if Gemini is down?**
Embeddings are skipped (event still saved and detected). Planner falls back to a fixed plan. A failed run is saved FAILED with a friendly message. Detection never depends on AI.

**36. Streaming?**
SSE from `POST /ai/investigate/stream`, read by `fetch` + ReadableStream (EventSource can't POST or set headers). Runs are saved as RUNNING first, so a dropped connection or closed tab loses nothing; the page polls the saved run.

**37. JWT vs sessions; refresh rotation?**
JWT is stateless but hard to revoke, so a 15-minute access token (memory) plus a 30-day single-use refresh token (HttpOnly cookie, hash stored, rotated each use). A reused old token indicates theft.

**38. How is tenant data isolated?**
Tenant ID comes from the API key or JWT, never the body; every query filters by it; AI tools close over it; cross-tenant lookups return 404. Improvement: Postgres row-level security.

**39. Redis goes down?**
Ingestion fails (queue add errors → sender retries); cache reads degrade to DB; dashboards still work; JWT-authenticated reads work; `/health` shows error. Data already in Postgres is safe; unprocessed queued jobs depend on Redis persistence. Fix: AOF + replica/Sentinel.

**40. Worker dies mid-job?**
BullMQ detects the stalled job and re-runs it; every step is repeat-safe (upsert, event-ID-keyed window entries, cooldown).

---

## B. Deep "design" questions (practise for 3 to 5 minutes each)

1. **Design an audit-log system for 10,000 customers.** Walk TraceIQ: ingestion API → queue → workers → store → rules → read APIs. Then scale: partitioned queues, time-partitioned/columnar storage, per-tenant fairness and quotas, read replicas, retention/archival, multi-region.
2. **How would you handle 100× traffic?** (Use Module 11 in `02-backend-concepts.md`.)
3. **How would you add real-time alerts to the UI?** SSE or WebSocket channel per tenant fed by a Redis pub/sub published from the worker; UI refetch or push.
4. **How would you make ingestion survive a Redis outage?** Outbox: write to Postgres first (a table), a relay publishes to the queue; or a local disk buffer in the SDK; or Kafka.
5. **How would you stop one noisy tenant hurting others?** Per-tenant quotas/rate limits, separate queues or weighted fair scheduling, per-tenant concurrency caps.
6. **Add GDPR deletion to an immutable log?** Pseudonymise actors (store a hash/token, keep the mapping separate and deletable), retention policies, legal-hold exceptions.
7. **Evaluate and improve the AI agent.** Build an eval set from simulator ground truth; measure claim precision, key-finding recall, tool-call efficiency, cost; run on every prompt/model change; add LLM-as-judge for quality only.
8. **Add an ML anomaly layer.** Per-actor baselines (typical hours, services, volumes), score deviations, feed as a new alert source into the same incident/risk pipeline.
9. **Switch semantic search to pgvector.** Add `vector` column, HNSW index, backfill embeddings, query by `<=>` with tenant filter; discuss recall vs speed and index build cost.
10. **Move from one Redis to production-grade.** Separate queue vs cache instances, persistence, replication, `noeviction` for the queue, monitoring memory.

---

## C. Project-story questions

- **Hardest bug?** Pick one of: *live detections never fired* (wrong object passed + `as any` hid it + logger swallowed errors), *cooldown in wall-clock time silenced attacks during import*, *agent forgot the question on the second loop (Gemini exposed it)*. Tell it as: symptom → how you found it → root cause → fix → lesson.
- **What would you do differently?** Rate limiter on Redis from day one; TTL-only caching; integration tests against a real DB in CI; an eval harness for the agent; pgvector.
- **Why this project?** "Audit data is where reliability, security and AI meet: it has to be correct, tenant-isolated, and explainable. I wanted to build something where each design decision has a real failure mode behind it."
- **Biggest trade-off you made?** Rules for detection and AI only for investigation, giving up flexibility to gain determinism, cost, speed and explainability.
- **What are you most proud of?** The verifier (traceable AI) *or* the order-independent, idempotent pipeline. Pick one and be ready to go deep.

---

## D. Trap questions

| Trap | Answer |
|---|---|
| "Is your system exactly-once?" | "No: at-least-once delivery with idempotent processing, which is effectively once." |
| "Does the AI detect threats?" | "No: deterministic rules detect; the AI investigates and explains." |
| "So the AI can't hallucinate?" | "It can. The verifier guarantees every kept claim cites real events; it doesn't guarantee completeness or correct interpretation." |
| "Is it horizontally scalable?" | "API is stateless: yes, after moving the rate limiter to Redis. Workers scale by adding processes. Limits: single Redis, Postgres writes, advisory lock per tenant for alerts." |
| "Is your Redis cache needed?" | "For dashboards a short TTL gives most of the value; my explicit invalidation is arguably unnecessary and I'd simplify it." |
| "Is SHA-256 safe for API keys?" | "Yes, because keys are long random secrets (high entropy), so brute force isn't feasible; passwords need bcrypt because humans choose weak ones." |
| "What about CSRF?" | "Refresh cookie is HttpOnly + SameSite=strict; API calls use a bearer token in memory, not a cookie, so they're not CSRF-prone." |
| "Why not microservices?" | "One team and one deploy unit; the API/worker split already gives failure isolation and independent scaling. Microservices would add network and ops cost for no benefit at this size." |

---

## E. Mock interview protocol (use me as the interviewer)

Say one of these to me and I'll run it:
- **"Quiz me on module N."** I ask one question at a time, wait for your answer, then score it (0 to 3) on: correct, why/alternatives, trade-offs, TraceIQ link. I tell you what was missing.
- **"Mock backend interview, 30 minutes."** Mixed questions, increasing depth, follow-ups like a real interviewer.
- **"Mock AI interview."** Same, on Part 4.
- **"Whiteboard:"** I give a scenario (e.g. "Redis dies at 3 a.m."), you answer step by step.
- **"Grill my weak spots."** I target what you got wrong earlier.

**Scoring guide:** 0 = didn't know. 1 = correct definition, no link to the project. 2 = correct + TraceIQ link + one alternative. 3 = also trade-off, limit and improvement, in under 90 seconds.

---

## F. Last-day checklist

- [ ] I can draw the architecture and the agent graph from memory.
- [ ] I can narrate one event from POST to incident without notes.
- [ ] I can explain each of: queue, Redis, cache-aside, rate limiting, idempotency, index order, advisory lock, JWT refresh rotation, SSE.
- [ ] I can explain tool calling, embeddings, RAG, agents, LangChain vs LangGraph, the verifier.
- [ ] I can explain 5 failure scenarios with "what happens → data safe? → improvement".
- [ ] I know my 7 honest limits (see roadmap).
- [ ] I have one bug story and one "what I'd change" answer ready.
- [ ] I can open the 9 key files and point at the relevant lines.
- [ ] I've done at least two mock interviews out loud.
