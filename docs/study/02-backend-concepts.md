# 02: Backend Concepts, Taught Through TraceIQ

Each module: **concept → options → what TraceIQ does and why → limits → questions**. Learn the concept first (you'll be asked it generically), then the TraceIQ link.

---

## Module 1: Background jobs, queues, BullMQ (P0)

### The concept
A **queue** decouples *accepting* work from *doing* work. A **producer** adds a job; a **consumer/worker** takes it later. Benefits: fast responses, absorbing spikes (a buffer), retries, independent scaling, failure isolation.

Key vocabulary:
- **Delivery guarantees**: *at-most-once* (may lose), *at-least-once* (may duplicate), *exactly-once* (practically = at-least-once + idempotent consumer). BullMQ is **at-least-once**, so the consumer must be safe to repeat.
- **Retries with backoff**: retry after a growing delay, so you don't hammer a struggling dependency.
- **Dead-letter queue (DLQ)**: where jobs go after exhausting retries, for inspection and replay.
- **Backpressure**: telling producers to slow down when the consumer can't keep up.
- **Concurrency**: how many jobs a worker runs in parallel.
- **Ordering**: parallel workers mean **no ordering guarantee**.

### Options
| Tool | Style | Good for | Cost |
|---|---|---|---|
| **BullMQ (Redis)** | Job queue | Node apps, background jobs, retries, delays, simple ops | Redis is the store; limited by Redis memory |
| RabbitMQ | Message broker | Routing, many consumers, acknowledgements | Another service to run |
| Kafka | Distributed log | Huge throughput, replay, event streaming, ordering per partition | Heavy to run, overkill at small scale |
| AWS SQS | Managed queue | No servers to run, durable | Cloud lock-in, latency |
| DB table as queue (outbox) | Rows + polling | Very small scale, strong durability | Polling load, contention |

### What TraceIQ does (`config/queue.ts`, `events.service.ts`, `events.worker.ts`)
- BullMQ queue `audit-events`. Job options: **3 attempts, exponential backoff starting at 2 s** (2, 4, 8), `removeOnComplete: 100`, `removeOnFail: false`.
- Worker concurrency **5** (`WORKER_CONCURRENCY`).
- `addBulk` for batches (one Redis round trip for up to 500 events).
- **Backpressure**: `getJobCounts('waiting','delayed')`; over 20,000 → 503 + `Retry-After`.
- **Failed jobs are kept** and `replay:failed` re-queues them (DLQ-like).

### Why BullMQ
"Already have Redis for other things, Node-native, retries/backoff/concurrency built in, and the volume (hundreds of events per second) doesn't justify Kafka. If I needed replay of the full event stream, multiple independent consumers, or millions per second, I'd move to Kafka."

### Limits to admit
- Throughput is bounded by one Redis; a Redis outage stops ingestion.
- No strict ordering (concurrency 5) → my rules are written to be **order-independent**.
- Queue durability = Redis persistence settings.

### Questions
- Why a queue? What if the DB is slow? What delivery guarantee do you have? How do you make a consumer safe to retry? What is backpressure and where is it in your code? What happens to a job that keeps failing? Why not Kafka? Why does the worker run as its own process?

---

## Module 2: Redis (P0)

### The concept
Redis is an **in-memory data-structure store**: very fast (microseconds) because data lives in RAM, and it's mostly single-threaded, so each command is **atomic**. It's more than a cache: strings, hashes, lists, sets, **sorted sets**, streams, pub/sub, TTLs, Lua scripts, transactions (`MULTI`).

**Persistence:** RDB (periodic snapshots) and AOF (append every write). Without them, a restart loses data. **High availability:** replicas + Sentinel, or Redis Cluster for sharding.

### TraceIQ uses Redis for four different jobs
| Job | How | Data structure |
|---|---|---|
| **Queue** | BullMQ stores jobs in `bull:audit-events:*` | lists / sorted sets / hashes (BullMQ internals) |
| **Cache** | `traceiq:cache:stats:<tenant>`, `:recent:<tenant>` | string (JSON) + TTL |
| **Detection window state** | `detect:rule:<tenant>:<rule>:v<n>:<actor>` | **sorted set**: member = event ID, score = event time |
| **Cooldowns + rule version** | `debounce:rule:…`, `rules:version:<tenant>` | string with expiry; integer counter (`INCR`) |

### Why Redis and not something else
| Alternative | Why not here |
|---|---|
| Postgres for everything | Windowed counting per event, hundreds per second, would be heavy on the main DB. Redis sorted sets do it in microseconds |
| In-process memory (a `Map`) | Not shared between API, worker and multiple workers; lost on restart |
| Memcached | Cache-only: no sorted sets, no Lua, no persistence, BullMQ needs Redis |
| Kafka / RabbitMQ for the queue | Heavier to run; I already needed Redis |

### Two atomicity tools you must be able to explain
- **`MULTI`/`EXEC`**: runs a batch of commands as one uninterrupted unit. TraceIQ's `record()` does `ZADD` (add event) + `ZREMRANGEBYSCORE` (drop old) + `EXPIRE` + `ZRANGEBYSCORE` (read window) atomically, so two workers can't interleave and miscount.
- **Lua script**: run logic *inside* Redis atomically. The cooldown claim reads the last alert time, compares, and sets, all in one step, so two workers can't both raise the same alert.

### Limits
Single point of failure unless replicated; memory-bound; one instance serves four jobs (noisy-neighbour risk). In production you'd consider separate Redis instances for queue vs cache, with `maxmemory-policy noeviction` for the queue (so the queue is never evicted) and an eviction policy for the cache.

### Questions
- Why Redis? Which data structures did you use and why? What is atomic in Redis and why? What does a sorted set give you? What if Redis restarts? Why `noeviction` for a queue? Could you use Postgres instead?

---

## Module 3: Caching (P0)

### The concept
A cache stores an expensive result so later reads are cheaper. **Rule:** caching is a trade: *speed and lower DB load* versus *staleness and extra complexity*.

**Where caches live:** browser, CDN, reverse proxy, application memory, distributed cache (Redis), database buffers.

**Patterns:**
| Pattern | How | Notes |
|---|---|---|
| **Cache-aside (lazy loading)** | App checks cache → on miss reads DB → writes cache | Most common; app controls it; **TraceIQ uses this** |
| Read-through | Cache itself loads from DB on miss | Needs cache library support |
| Write-through | Write goes to cache and DB together | Reads always fresh; slower writes |
| Write-behind | Write to cache, flush to DB later | Fast but risk of loss |
| Refresh-ahead | Reload hot entries before expiry | Avoids misses for hot keys |

**Invalidation strategies:** TTL (time-based), explicit delete on write, versioned keys (change the key instead of deleting). "There are only two hard things: cache invalidation and naming things."

**Classic problems:**
- **Stampede (thundering herd)**: many requests miss at once and all hit the DB. Fixes: request coalescing, locks, jittered TTLs.
- **Stale data**: bounded by TTL.
- **Cache penetration**: requests for keys that never exist. Fix: cache "not found".
- **Hot key**, **big keys**, **eviction** (LRU/LFU).

### What TraceIQ does (`cache.service.ts`)
- **Cache-aside** for dashboard stats and "recent events", JSON in Redis, **TTL 60 s**.
- Keys include the tenant: `traceiq:cache:stats:<tenantId>`. Without it one tenant could read another's data.
- **Explicit invalidation**: the worker deletes both keys after each saved event.
- **Fail-soft**: any Redis error is caught and logged at WARN, the read is treated as a miss, and the DB is queried.
- Rules have a second cache: an **in-process `Map`** in the worker (`RuleCatalog`), validated by a **Redis version counter**: "two-level cache with a cheap freshness check".

### Why cache-aside and not write-through
"The data is an aggregate computed from many rows, not a value I write directly, so there's nothing to write through. Cache-aside also fails safe: if the cache is gone, the app still works."

### Limits (say them)
Invalidating on every ingested event means that under heavy traffic the cache is cleared almost constantly, so the hit rate is low. With a 60-second TTL the dashboard would already be fresh enough, so explicit invalidation mostly adds Redis calls. Better: TTL only, or per-tenant version keys. Also, no stampede protection: after a delete, simultaneous dashboard loads each run the SQL (fine at this size).

### Questions
- What is caching, and what are the types/patterns? Which pattern and why? How do you invalidate? What if Redis is down? What is a cache stampede and how would you stop it? Why include `tenantId` in the key? What are the downsides of what you built?

---

## Module 4: Rate limiting (P1)

### The concept
Limit how often a client can call an endpoint, to protect from abuse, brute force, and cost. Typically returns **429 Too Many Requests** with `Retry-After` and `RateLimit-*` headers.

**Algorithms:**
| Algorithm | Idea | Trade-off |
|---|---|---|
| **Fixed window** | Count per time bucket (e.g. 5 per 15 min) | Simple; **burst at window edges** (2× limit across a boundary) |
| Sliding window log | Store each request time | Exact; memory-heavy |
| Sliding window counter | Weighted blend of current + previous window | Good approximation, cheap |
| **Token bucket** | Bucket refills at a rate; each request spends a token | Allows bursts, smooth average. Most common in APIs |
| Leaky bucket | Requests leave at a fixed rate | Smooths output; queue-like |

**Where:** API gateway/CDN (best), reverse proxy, app middleware. **Key by** IP, user, API key, or tenant.

### What TraceIQ does
- `express-rate-limit` (fixed window) on: **login** (5 *failed* attempts per 15 min; `skipSuccessfulRequests`), **signup** (10/hour), **AI investigate** and **backtest** (expensive endpoints).
- **Ingestion is protected differently**: not by a per-client limit but by **backpressure on queue depth** (503 + Retry-After).

### Limits (important)
The default store is **in memory, per process**: with two API instances each has its own counter, so the real limit is doubled, and a restart resets it. Fix: `rate-limit-redis` (shared counters in Redis), or limit at the gateway. Also IP-based limits misbehave behind a proxy unless `trust proxy` is set.

### Questions
- Why rate limit login? Which algorithm do you use? Compare token bucket with fixed window. How would you do it across several servers? Why don't you rate-limit ingestion? Difference between rate limiting and backpressure?

---

## Module 5: Idempotency (P0)

### The concept
An operation is **idempotent** if doing it twice has the same effect as once. Needed because networks and queues **retry** (at-least-once). Typical tools: unique constraints, upserts, idempotency keys, dedupe by ID.

### What TraceIQ does
Three layers working together:
1. **Stable event ID** created by the API *before* queueing (`crypto.randomUUID()` or derived from `tenantId + idempotency_key` via SHA-256, shaped like a UUID).
2. **BullMQ `jobId = eventId`**: adding the same job ID twice is ignored by the queue.
3. **Worker `upsert` by ID**: re-running a job doesn't insert a duplicate.
And downstream: window state stores each event ID **once** (sorted-set member), cooldown prevents repeated alerts.

Why include the tenant in the hash: so two companies using the same key can't collide or touch each other's events.

### Limits
Without an `idempotency_key` a client retry creates a second event (we can't know it's a retry). Idempotency is only as strong as the keys clients send.

### Questions
- Define idempotency. Where in your pipeline do retries happen and why is each safe? Why create the ID in the API rather than in the DB? What if a client doesn't send a key?

---

## Module 6: Indexing, query performance, pagination (P0)

### The concept
An **index** is a separate sorted structure (usually a **B-tree**) that lets the DB find rows without scanning the table. Reads get faster; **writes get slower** and the index uses disk.

Rules you can say:
- **Composite index** `(a, b)` serves queries on `a`, or `a` and `b` (**leftmost prefix**), not `b` alone.
- Put **equality** columns first, then the **sort/range** column. `(tenantId, createdAt DESC)` = filter by tenant, already sorted by time.
- **Selectivity**: indexes help most when they narrow results a lot.
- Use `EXPLAIN (ANALYZE)` to see *Seq Scan* (bad on big tables) vs *Index Scan*.
- Other types: hash, **GIN** (JSONB, arrays, full-text), GiST, BRIN (huge ordered tables), partial indexes. Covering indexes include extra columns to avoid table lookups.

### What TraceIQ does
See the index table in `01-architecture.md`. All lead with `tenantId` because **every** query is tenant-scoped. This also keeps one noisy tenant from slowing others.

### Pagination: offset vs cursor
| | Offset (`LIMIT 20 OFFSET 40000`) | Cursor (`WHERE id < last LIMIT 20`) |
|---|---|---|
| Speed | Slower the deeper you go (DB walks and discards rows) | Constant: jumps via the index |
| Consistency | New rows shift pages (duplicates/skips) | Stable |
| Jump to page N | Yes | No |
TraceIQ uses **cursor pagination** with a stable tiebreak `ORDER BY createdAt DESC, id DESC` (so the cursor points to a fixed place when timestamps tie).

### Limits to admit
No GIN index on `metadata`, so filtering inside JSON is slow at scale. No index on the `embedding` array (it's a plain `Float[]`, not `pgvector`). Table partitioning by time would come next for audit events. Search by `actor` substring would need a trigram index.

### Questions
- How do indexes work? Why is `tenantId` first? What does an index cost? Offset vs cursor? How would you find a slow query? What would you do when `audit_events` has a billion rows?

---

## Module 7: Transactions, locks, concurrency (P0)

### The concept
**ACID**: Atomicity (all or nothing), Consistency, Isolation, Durability. **Isolation levels**: read committed (Postgres default), repeatable read, serializable. **Race condition**: two actors read the same state, both act, and the result is wrong.

Fixes: unique constraints, `SELECT … FOR UPDATE` (row lock), **advisory locks** (app-defined lock by key), serializable isolation with retries, optimistic concurrency (version column).

### The TraceIQ race (`incident.repository.ts → saveAlert`)
Two workers raise alerts for the same person at the same instant. Both look for an open incident, both find none, both create one → duplicates and the same `INC` number.
- **Fix**: inside one transaction, take **`pg_advisory_xact_lock(hashtext('incidents:' + tenantId))`**. The second worker waits, then finds the first one's incident and joins it. The lock is released automatically at commit.
- Alert + incident + activity row are written in the **same transaction**, so they all commit or none do.
- `@@unique([tenantId, number])` is the safety net.

**Why advisory lock and not just a unique constraint?** A constraint would make the loser *error* and retry, and wouldn't stop duplicate *open incidents* for a person (the number would differ). **Why not row locks?** Nothing exists to lock yet (that's the point: no incident). **Why per tenant?** It's coarse but alerts are rare relative to events, so serialising them is cheap. Per-actor locking would be finer.

### Questions
- What is a race condition? Show me one in your code. Why an advisory lock? What does it cost? What is `SERIALIZABLE`? What are optimistic and pessimistic locking?

---

## Module 8: Authentication, authorization, multi-tenancy (P0)

### Concepts
- **Authentication** = who are you. **Authorization** = what may you do.
- **API keys** (machine-to-machine): long random secret; store only a **hash**, show once.
- **JWT** (JSON Web Token): signed token with claims; stateless; verified with a secret. Short life because it can't be revoked easily.
- **Refresh token rotation**: a long-lived token that mints new access tokens; **rotated** on every use, and a reused old one signals theft.
- **Cookie flags**: `HttpOnly` (JS can't read → XSS-safe), `SameSite=strict` (CSRF defence), `Secure` (HTTPS only).
- **Password hashing**: bcrypt (slow and salted on purpose).
- **Why SHA-256 for API keys but bcrypt for passwords?** API keys are long and random (high entropy), so a fast hash is safe and lets us do a direct indexed lookup. Passwords are low-entropy human choices, so they need a slow hash to resist brute force.
- **RBAC**: roles → permissions. TraceIQ has five roles: SUPER_ADMIN, TENANT_ADMIN, AUDITOR, ANALYST, VIEWER.

### TraceIQ
- Ingestion: API key → SHA-256 → unique lookup → tenant.
- People: JWT access (**15 min**, in memory) + refresh (**30 days**, HttpOnly cookie, hash stored in `refresh_sessions`, rotated each use, revocable, supports logout-all).
- Frontend bug you fixed: two simultaneous refresh calls, refresh tokens are single-use, so the second failed and logged the user out → **one shared in-flight refresh promise**.

### Multi-tenancy models
| Model | How | Pros | Cons |
|---|---|---|---|
| **Shared DB, shared schema + `tenantId`** (TraceIQ) | Every row has tenantId | Cheapest, simplest ops | A missed filter = a data leak |
| Schema per tenant | Separate schema each | Better isolation | Migrations × N |
| Database per tenant | Separate DB | Strongest isolation, per-tenant backup | Costly at many tenants |
TraceIQ mitigations: tenant from key/JWT only; repository methods always take `tenantId`; AI tools close over it; cross-tenant lookups return **404 not 403** (don't reveal existence). Next step: Postgres **row-level security** so the DB itself enforces it.

### Questions
- JWT vs session? Why short access tokens? How does refresh rotation work and why? Why `HttpOnly`? How do you isolate tenants? What is a data-leak risk in your design?

---

## Module 9: Streaming and real-time (SSE) (P1)

### The concept
| Option | Direction | Notes |
|---|---|---|
| Polling | client asks repeatedly | Simple, wasteful, laggy |
| Long polling | client waits for server | Less waste, still per-event requests |
| **SSE (Server-Sent Events)** | server → client over one HTTP response | Text stream `data: …\n\n`; auto-reconnect in browsers; simple; one direction |
| WebSockets | two-way | Needed for chat/games; more infrastructure |

### TraceIQ
`POST /api/v1/ai/investigate/stream` streams events: `run`, `plan`, `step_start`, `step_end`, `done`/`error`. SSE fits because only the server needs to push. The browser uses **`fetch` + `ReadableStream`** instead of `EventSource`, because **`EventSource` can't send POST bodies or an Authorization header**.

Robustness: the run is saved as RUNNING at the start, so closing the tab doesn't lose it; if the stream drops, the page polls the saved run; stale RUNNING runs are failed at startup.

Gotcha: proxies/compression can buffer streams. Set `Cache-Control: no-cache`, disable buffering, and flush.

### Questions
- SSE vs WebSocket vs polling? Why `fetch` not `EventSource`? What if the connection drops? What happens if the server restarts mid-run?

---

## Module 10: Reliability and operations (P1)

- **Health check**: `/health` pings DB, Redis and queue with a **2 s timeout** each, so a hung dependency doesn't hang the check. Status `ok / degraded / error`; DB and queue down = `error` (HTTP 503); Redis alone = see the Redis note below. **Liveness** (process alive?) vs **readiness** (ready for traffic?): this one is a readiness-style check.
  - Note: the code's comment treats Redis as "cache only → degraded", but Redis also backs the queue, so a Redis outage actually trips the queue check → `error`. Know this nuance.
- **Graceful shutdown**: on SIGTERM/SIGINT stop accepting, let in-flight requests finish, disconnect Prisma, exit.
- **Structured logging** (pino): JSON logs with fields (`tenantId`, `jobId`) are searchable. Gotcha you hit: pino serialises errors only under the `err` key; `{ error }` logs as `{}`.
- **Config**: all env in one typed `env.ts`; the app refuses to start if required variables are missing (fail fast).
- **Validation**: zod at the edge; never trust input.
- **Security headers/CORS**: helmet, CORS allow-list with credentials; **SSRF protection** on webhook URLs (block private IPs/localhost).
- **Testing**: dependencies injected (`DetectionDeps`, `RuleStore`, `AgentLlm`) so the engine runs on `MemoryRuleStore` and the agent with a scripted fake model; no network needed. 84 backend and 11 simulator tests.

### Questions
- Liveness vs readiness? Why timeouts in health checks? What is graceful shutdown? What's SSRF? How do you test an LLM agent without calling the LLM?

---

## Module 11: Scaling thinking (P1, for "what if 100× traffic")

1. **API**: stateless → run N copies behind a load balancer. (Move the rate limiter to Redis first.)
2. **Worker**: add workers/concurrency. Watch Postgres connection limits (PgBouncer).
3. **Redis**: split queue and cache instances; replicate; consider Redis Cluster.
4. **Postgres**: partition `audit_events` by time, add read replicas, archive cold data; eventually a columnar/search store for analytics.
5. **Ingestion path**: batch inserts (`createMany`) in the worker, instead of one `upsert` per event.
6. **Detection**: partition queues by tenant to keep ordering and fairness; keep per-actor state sharded in Redis.
7. **AI**: cap concurrent runs per tenant; queue investigations; cache embeddings; move semantic search to pgvector.
8. **Observability**: metrics (queue depth/age, job latency, error rate), tracing, alerts.
