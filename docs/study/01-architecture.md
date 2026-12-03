# 01: Architecture, Request Flow, Schema, Failure Scenarios

## 1. The one-minute pitch (say this first)

> "TraceIQ is a multi-tenant audit-logging platform. Customers' services send events like 'bob logged in' to my API. The API validates and queues them and answers in milliseconds. A separate worker saves them to Postgres, runs detection rules, and groups alerts into incidents with a risk score. On top there is an AI investigator, an agent that uses tools to read the customer's own data and must cite real events for every claim, enforced by a verifier written as plain code."

## 2. Draw this (practise until you can do it in 60 seconds)

```
 Customer services          (or the simulator)
        │  POST /api/v1/events  (API key)
        ▼
 ┌──────────────── API process (Express) ────────────────┐
 │ helmet/cors → API-key auth (hash lookup) → zod validate│
 │ → backpressure check → give event an ID → queue.add    │──► 202 Accepted
 └───────────────┬───────────────────────────────────────┘
                 │ job
                 ▼
        ┌────────────────┐        ┌───────────────────────────────┐
        │ Redis          │        │ Worker process (BullMQ)       │
        │  • BullMQ queue│◄──────►│ 1 save event (upsert)         │
        │  • cache       │        │ 2 run rules (Redis state)     │
        │  • rule state  │        │ 3 alert → incident (Postgres  │
        │  • rule version│        │   txn + advisory lock)        │
        └────────────────┘        │ 4 webhook (async)             │
                                  │ 5 invalidate cache            │
                                  │ 6 embedding (best-effort)     │
                                  └──────────────┬────────────────┘
                                                 ▼
                                          ┌─────────────┐
 Browser (React) ──REST + SSE──► API ───► │ PostgreSQL  │
        ▲                          │      └─────────────┘
        │                          └──► Gemini (chat + embeddings)
        └── JWT (15 min) + refresh cookie
```

Say the one-line role of each box: **API** = fast front door; **Redis** = queue + shared fast memory; **Worker** = slow work; **Postgres** = source of truth; **Gemini** = only used for investigations and embeddings.

## 3. End-to-end request flow: ingesting one event

Walk it in this order. Files in brackets.

1. **Client** sends `POST /api/v1/events` with `Authorization: Bearer tk_live_…`.
2. **Security middleware** (`app.ts`): helmet (secure headers), CORS, JSON body parser (2 MB limit only on `/batch`).
3. **Auth middleware** (`auth.middleware.ts`): the key is hashed (SHA-256) and looked up in `tenants.apiKey` (unique index). That gives the `tenantId`. **The tenant always comes from the key, never from the request body.**
4. **Validation** (`events.controller.ts`, zod): action must be `UPPER_SNAKE`, `occurred_at` can't be older than 90 days, and so on. Bad input gives 400.
5. **Backpressure check** (`events.service.ts → queueHasRoomFor`): count waiting + delayed jobs. If over 20,000, answer **503 + Retry-After**. Nothing is stored.
6. **Build the job** (`toJob`): the **event ID is fixed here**, either random or derived from `hash(tenantId + idempotency_key)`. `occurredAt` is fixed here too (the customer's time, or "now").
7. **`queue.add`** with `jobId = eventId`. That is one Redis write, about 1 ms.
8. **Respond `202 Accepted`** with the event ID. The API's job is done.
9. **Worker** (`events.worker.ts`) picks the job (concurrency 5):
   1. Build a plain-English sentence for the event (`nlRepresentation`).
   2. **`upsert`** the event into Postgres using the pre-assigned ID. A retry can't create a duplicate.
   3. **Run detection** (`detection.engine.ts`): load the tenant's rules (`RuleCatalog`, cached in memory, validated by a Redis version counter), evaluate each rule against Redis sorted-set state.
   4. If a rule matches, **claim the cooldown** (atomic Lua script). Then **save the alert and file it into an incident** in one Postgres transaction under an advisory lock.
   5. **Fire the webhook** without awaiting it. Its failure never blocks anything.
   6. If any rule threw, **fail the job on purpose** so BullMQ retries.
   7. **Delete the tenant's cache keys** (cache invalidation).
   8. **Best-effort embedding**: only for events under 60 minutes old; failure is logged and skipped.
10. **BullMQ** marks the job complete. If it threw: retry after 2 s, 4 s, 8 s (3 attempts total). After that the job stays in the failed set; `npm run replay:failed` re-queues it.

### Why `202` and not `201`?
`201 Created` means "it exists now". It doesn't yet: it's only queued. `202 Accepted` means "I accepted it and will process it". Being exact here is a strong signal.

## 4. Other flows to know

**Dashboard read (cache-aside)**: controller asks Redis for stats → hit: return; miss: run SQL aggregates on Postgres → write to Redis with a 60 s TTL → return. If Redis errors, `CacheService` catches it and treats it as a miss, so the dashboard still works.

**Rule edit (no deploy)**: admin edits a rule in the UI → API saves JSON to Postgres → **`INCR rules:version:<tenant>`** in Redis. The worker reads that counter on every event (one cheap `GET`). When the number changed, it reloads that tenant's rules from Postgres. So edits take effect within an event or so, with no restart.

**AI investigation**: `POST /ai/investigate/stream` → save run as RUNNING → LangGraph graph (planner → investigator ⇄ tools → reporter → verifier) → every step is streamed to the browser over SSE → verified report is saved COMPLETE. Details in `04-ai-genai.md`.

**Login**: password check (bcrypt) → short-lived JWT access token (15 min, kept in browser memory) + refresh token (30 days, HttpOnly cookie, stored hashed in `refresh_sessions`, rotated on each use).

## 5. Why designed this way (the "why" answers)

| Decision | Why | Alternative and why not |
|---|---|---|
| **Queue between API and DB** | Ingestion bursts (an import sends thousands/second) must not depend on DB speed. Return fast, absorb spikes | Direct insert: simple, but a slow DB slows senders and loses events on timeout. Fine at low volume |
| **Separate worker process** | If the worker dies the API still accepts events; scale workers independently | Same-process worker: simpler, but one crash takes both down |
| **Layers: route → controller → service → repository** | Controllers only know HTTP, services know business rules, repositories know Prisma. Easy to test and swap | Fat controllers: fast to write, hard to test |
| **Rules are data (JSON), not code** | Customers tune rules without a deploy; backtest the same evaluator; validated with zod | Hard-coded rules: simpler, but every change is a release |
| **Postgres for everything durable** | Relational data (incident ↔ alerts ↔ users), transactions, advisory locks, JSONB for flexible metadata | See SQL vs NoSQL below |
| **Detection in the worker, not the API** | Rules need Redis state and DB lookups: too slow for the request path | Inline detection: lower alert latency but slower, riskier ingestion |
| **Verifier is code, not another LLM** | Deterministic, free, can't be talked out of its job | LLM-as-judge: flexible, but can hallucinate too |
| **Modular monolith (one repo, two processes)** | One team, one deploy unit, easy to reason about | Microservices: independent scaling, but network calls, tracing, and ops cost for no gain at this size |

## 6. Schema walk-through

Say "every table has `tenantId`, and every query filters by it first."

| Table | Purpose | Notes worth saying |
|---|---|---|
| `tenants` | A company | `apiKey` unique, stored **as a SHA-256 hash**. `timeZone` for business-hours rules |
| `users` | People who log in | `tenantId` FK, `role` enum (5 roles), bcrypt password hash |
| `refresh_sessions` | Refresh tokens | Stores the **hash** of the token; `revokedAt`; enables rotation and logout-all |
| `audit_events` | The log | **Immutable** (no `updatedAt`, no soft delete). UUID assigned by the app. `metadata` is JSON(B). `embedding` is `Float[]`. FK `onDelete: Restrict`, so deleting a tenant can't silently wipe an audit log |
| `detection_rules` | Rules as data | `definition` JSON, `version` (bumped on edit; part of Redis keys so edited rules start clean). `@@unique([tenantId, key])` |
| `detections` | Alerts | `supportingEventIds` (array of the events that triggered it), optional `incidentId` |
| `incidents` | A case | `number` is per tenant (INC-0042) with `@@unique([tenantId, number])`. `firstAlertAt/lastAlertAt` in **event time** |
| `incident_activity` | Case audit trail | Notes, status changes, assignment. Keeps `userEmail` snapshot so history survives user deletion |
| `investigations` | AI runs | `status` RUNNING/COMPLETE/FAILED, `plan`, `steps`, `claims`, `verification` (JSON), `threadId` for follow-ups |
| `webhook_configs` | One webhook per tenant | `tenantId` unique |

### Indexes on `audit_events` and which query each serves
| Index | Query it serves |
|---|---|
| `(tenantId, createdAt DESC)` | Default audit log: "my newest events" |
| `(tenantId, actor)` | Filter by person |
| `(tenantId, action)` | Filter by action |
| `(tenantId, resourceType, resourceId)` | "Everything that touched resource X" |

Why `tenantId` first? Every query has `tenantId = ?` (an equality), so putting it first lets Postgres jump to one tenant's rows, and the second column then serves the sort or the second filter. See the index module in `02-backend-concepts.md`.

### Other tables' indexes
- `detections`: `(tenantId, actor)`, `(tenantId, status)`, `(incidentId)`.
- `incidents`: `(tenantId, status, lastAlertAt DESC)` for the incident list, `(tenantId, actor, status)` for "find this person's open incident" (the correlation lookup).
- `investigations`: `(tenantId, createdAt DESC)`, `(tenantId, incidentId, createdAt DESC)`, `(tenantId, threadId, createdAt)`.

## 7. SQL vs NoSQL (a very common question)

**Say:** "I chose Postgres because most of my data is relational and I need transactions: an alert, its incident and its activity row must commit together, and incident numbers must be unique per tenant. I still get schema flexibility where I need it, because event `metadata` is JSON."

| | SQL (Postgres) | NoSQL |
|---|---|---|
| Strengths | Joins, transactions, constraints, strong consistency, ad-hoc queries, mature tooling | Horizontal scaling, flexible schema, very high write rates |
| Fits TraceIQ for | Tenants, users, incidents, alerts, rules, runs: all relational | Event firehose at huge scale (append-only, time-series) |

**The honest scale answer:** `audit_events` is the table that would outgrow Postgres: hundreds of millions of rows, append-only, time-ordered. At that point I'd keep Postgres for the relational data and move events to a store built for it (partitioned Postgres/Timescale first, then ClickHouse or Elasticsearch for search and analytics). I would not start there, because it costs real operational complexity.

Mention the types: document (MongoDB), key-value (Redis, DynamoDB), wide-column (Cassandra), search (Elasticsearch), time-series/columnar (ClickHouse). Redis is the NoSQL piece in TraceIQ, used for speed rather than for truth.

## 8. Failure scenarios: "What if X goes down?"

Memorise the **shape** of each answer: *what happens → what the user sees → what protects data → what I'd improve.*

| Failure | What happens | Data safe? | Improve |
|---|---|---|---|
| **Redis down** | `queue.add` fails, so ingestion returns an error and the sender retries. Worker can't pull jobs. Cache reads fail soft (treated as misses; dashboards still load from Postgres). `/health` reports `error` because the queue check fails. JWT login/read APIs still work | Events already in Postgres: yes. Events queued but not persisted by Redis: depends on Redis persistence (RDB default, AOF stronger) | Redis with AOF + replica/Sentinel or managed Redis. Optional outbox table so ingestion survives a Redis outage |
| **Redis loses data (restart without persistence)** | Queued, unprocessed events vanish. Rule windows and cooldowns reset | Only the unprocessed backlog is lost | Persistence (AOF), small backlog cap (we have 20,000), customers can resend with idempotency keys |
| **BullMQ / queue stuck** | Backlog grows until the cap, then 503 + Retry-After. Senders slow down. Nothing is stored from rejected requests | Yes, rejected = not accepted | Alerts on queue depth (`npm run monitor` shows it) |
| **Worker down** | API keeps accepting until the cap. Events wait in Redis. Audit log and alerts are delayed | Yes | Run 2+ workers, restart policy, alert on queue age |
| **Worker crashes mid-job** | BullMQ notices the lock expired (stalled job) and re-runs it. Retry is safe because save = upsert, window entries are keyed by event ID, and cooldown prevents double alerts | Yes | Stalled-job metrics |
| **Postgres down** | Worker's save throws → job retried (2/4/8 s) → after 3 failures it stays in the failed set and `replay:failed` re-queues it. API reads fail; `/health` 503 | Yes, as long as Redis holds the jobs | Read replica, connection pool limits, failover |
| **Alert save fails after cooldown was claimed** | The engine **restores the cooldown** and throws, so the retry can raise the alert | Yes | |
| **A rule throws an error** | Other rules still run; the job is then failed on purpose so it retries | Yes | Per-rule error metrics |
| **Same event sent twice** | If an `idempotency_key` was given: same event ID, so the queue ignores the second job and the upsert wouldn't duplicate anyway. Without a key: two events | Yes with key | |
| **Gemini down / rate-limited** | Embedding: skipped, event still saved and detected. Investigation: planner falls back to a default plan; if the run fails, it is saved FAILED with a friendly message. Detection is unaffected (no AI in the alerting path) | Yes | Retry with backoff, fallback model, queue investigations |
| **API crashes after queueing, before replying** | Client sees a failure and retries. With an idempotency key the duplicate is harmless | Yes with key | |
| **Webhook endpoint down** | Logged, not awaited, never blocks alerts | Alert is saved | Retry queue for webhooks |
| **Worker slower than senders** | Backpressure: 503 + Retry-After | Yes | Scale workers |
| **Events arrive out of order** | Rules look both ways in time and use event time, so the result doesn't depend on processing order | Yes | |
| **Server restart while an investigation is running** | The run stays RUNNING forever, so at startup `failStale(10 min)` marks old RUNNING runs FAILED | n/a | |

**Two lines to say in any outage question:**
- "The API accepts work as long as Redis is up; durability comes from Postgres, and the job is retried until it lands there."
- "Every step is safe to repeat, which is what makes retries safe."

## 9. Questions to answer aloud from this file

1. Draw the architecture and explain each box in one line.
2. Walk one event from `POST` to alert.
3. Why 202 and not 201? Why a queue at all?
4. Why does the API assign the event ID?
5. What does the worker do and in what order? Why is the embedding last?
6. Why Postgres? When would you leave it?
7. Why is `tenantId` the first column of each index?
8. Redis went down. What happens? What if the worker dies mid-job?
9. How do you stop a big import from overwhelming you?
10. Why does `audit_events` use `onDelete: Restrict`?
