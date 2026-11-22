# TraceIQ — Demo & Interview Guide

## What TraceIQ is

A multi-tenant audit-logging SaaS. Companies send it events from their own systems
("bob logged in", "alice exported 1,500 records"). TraceIQ stores them, detects
suspicious patterns, alerts via webhook, and lets an AI agent investigate a user.

**How an event flows:**

```
Customer service ──POST /api/v1/events (or /events/batch, up to 500)──▶ API
                                            │  API key → validate → 202 Accepted
                                            │  (503 + Retry-After if the queue is full)
                                            ▼
                                     BullMQ queue (Redis)
                                            │
                                            ▼
                                     Worker process
                                       1. turn event into a sentence (+ Gemini embedding if live)
                                       2. save to PostgreSQL (idempotent: safe to retry)
                                       3. run detection rules (Redis)
                                       4. on match → save detection → fire webhook
                                       5. invalidate dashboard cache
```

## What's implemented

| Area | Feature |
|---|---|
| Ingestion | API-key authenticated single and batch endpoints, optional `occurred_at` for late/historical events, async via queue, Zod validation, backpressure (503 + Retry-After) |
| Detection | 3 rules: 5+ failed logins in 10 min (HIGH), export > 1,000 records (MEDIUM), admin activity outside 08:00–18:59 in the company's time zone (LOW). Cooldowns judged by event time |
| Alerts | Detection status workflow (Open → Acknowledged → Resolved), webhooks with a test button (SSRF-protected) |
| Audit log | Filters (actor, action, 24h/7d/30d), cursor pagination, event detail drawer with related events, CSV export |
| Dashboard | KPIs, events per hour, top actions, detection trend, top actors, live activity feed |
| Actors | Profile page: stats, services used, top actions, paginated activity timeline |
| AI | LangGraph two-agent investigation (investigator with tools → reporter with structured output), semantic search over embeddings, investigation history |
| Accounts | Self-serve signup (creates a workspace + API key), login, onboarding wizard, password change, workspace time zone |
| Security | 5 roles (SUPER_ADMIN, TENANT_ADMIN, AUDITOR, ANALYST, VIEWER), hashed API keys, JWT + rotating refresh cookie, login rate limiting |
| Developer | Integration guide page with cURL / Node.js / Python examples and live API key |
| Simulator | A separate program playing a 150-person company: generates realistic history, sends it through the public API, streams live traffic, plants attacks on demand |

## Starting the app

Postgres and Redis run locally as Windows services. Open three terminals:

```bash
cd traceIQ-backend && npm run dev       # API on http://localhost:3000
```
```bash
cd traceIQ-backend && npm run worker    # background processor
```
```bash
cd traceIQ-frontend && npm run dev      # UI on http://localhost:5173
```

`traceIQ-backend/.env` needs `GOOGLE_API_KEY` (free from https://aistudio.google.com)
for AI investigation and semantic search. Everything else works without it.

## One-time setup before the demo (about 30 minutes, do it well before)

There is no seed data. The demo company's data arrives the way a real customer's would:
through the public API, sent by the simulator.

1. **Generate the company's history** (2 seconds; doing it now keeps weekdays exact):

   ```bash
   cd simulator && npm run generate
   ```

   60 days, 150 employees, about 244,000 events, with incidents planted on random days.

2. **Sign up** at http://localhost:5173 → *Create a workspace*: company **FinStack**,
   email **admin@finstack.com** (the dataset's admin — this is what makes the
   after-hours rule recognise them), a password of your choice. Copy the **API key** it
   shows once.

3. **Send the history through TraceIQ's API:**

   ```powershell
   cd simulator
   $env:TRACEIQ_API_KEY = "tk_live_..."    # the key from step 2
   npm run backfill
   ```

   TraceIQ's worker processes about 250 events per second, so this takes roughly 15–20
   minutes. The dashboard fills up as it goes. If you need to stop, press Ctrl+C and run
   the same command later: it continues where it stopped and never sends anything twice.

4. **Optional — other roles** for the access-control part of the demo: on the **Users**
   page, add a user (email, temporary password, role), e.g. a **Viewer**.

**To start over with fresh data:** `cd traceIQ-backend && npm run db:reset` — this
**deletes everything** in the local database and recreates the empty tables — then
repeat steps 1–3 (use `npm run backfill -- --restart`, since the old workspace is gone).

## The 10-minute demo

Keep a second terminal open in `simulator/` with `TRACEIQ_API_KEY` set.

1. **Landing → Sign in → Dashboard** (1 min). "This is FinStack, a fintech customer with
   150 employees. Two months of activity came in through my public API — the same way a
   real customer's services would send it." Start live traffic now, so the activity feed
   keeps moving:

   ```bash
   npm run live
   ```

2. **Audit Log** (1 min). Switch 24h / 7d / 30d, filter by actor, click a row to show the
   detail drawer and related events, then **Export CSV**.

3. **Detections** (1 min). The planted incidents from the history are already here as
   alerts — brute force, bulk exports, an admin acting at night — each dated when it
   happened. Click **Acknowledge** on one to show the workflow.

4. **Live attack** (1.5 min). Keep the Detections page open (it checks every 5 seconds)
   and run:

   ```bash
   npm run attack -- brute-force
   ```

   A new HIGH alert appears within seconds. Narrate the flow above: API key → 202 →
   queue → worker → Redis sliding window → detection → webhook.

   Also good: `npm run attack -- bulk-export` (MEDIUM alert). And for an honest
   limitation: `npm run attack -- credential-stuffing` — one IP trying many accounts, a
   few guesses each — **raises no alert**, because no single account crosses the
   threshold. "That's exactly what an ML layer would add next."

5. **AI Investigate** (1.5 min). Click the brute-force alert you just created (the AI
   panel opens for that person) and ask *"Why did this actor trigger a
   MULTIPLE_FAILED_LOGINS detection?"* It takes about 10 seconds. While it runs, explain:
   the investigator agent calls tools (detections, event search, semantic search,
   timeline), then a reporter agent writes a structured report. It cites the attacker's
   IP and the automated tool it used.

6. **Actor profile** (1 min). In the Audit Log, click an event, then the actor's name in
   the drawer: timeline (with Load more), services, top actions.

7. **Integration page** (1 min). "This is how a customer connects: one API key, one
   HTTP call — or batches of 500 for bulk imports. If TraceIQ is busy it answers 503
   with Retry-After, and the sender waits."

8. **Settings** (30 s). The workspace time zone: business hours for the after-hours rule
   are judged in the company's own time zone.

Stop live traffic with Ctrl+C when you're done.

## If something goes wrong

| Symptom | Cause / fix |
|---|---|
| A live attack creates no new alert | The same person was attacked in the last 15 minutes (the cooldown stops alert spam). Run the attack again — it picks a different person — or pass `--actor` |
| `npm run backfill` says the dataset was already sent | Deliberate, so history isn't duplicated. `--restart` sends it again — only into a different (empty) workspace |
| Backfill shows "waiting: TraceIQ's queue is full" | Normal: TraceIQ is applying backpressure while the worker catches up. It continues by itself |
| Backfill says "TraceIQ is not reachable" | The API (`npm run dev`) isn't running; it retries until it is |
| "No API key" / "rejected the API key (401)" | Set `$env:TRACEIQ_API_KEY` in that terminal to your workspace's key. Lost it? Roll a new one on the Integration page |
| AI says "rate limit reached" | Free tier allows a few requests per minute. Wait 60 seconds. Run at most one investigation per minute |
| AI says "not configured" | `GOOGLE_API_KEY` missing in `traceIQ-backend/.env`. Restart API and worker after adding it |
| Events accepted (202) but never appear | The worker isn't running |
| `EADDRINUSE` on port 3000 | An old API process is still running. Close it or restart the terminal |
| Frontend says "Port 5173 is already in use" | Another dev server is still running. Close it; the frontend deliberately won't move to another port |
| CORS error when logging in | Open the app at `http://localhost:5173` and make sure the API (`npm run dev`) is running. Outside development, set `CORS_ORIGIN` in `.env` to the frontend's address |
| No after-hours alerts at all | Sign up with the dataset's admin email (`admin@finstack.com` by default): only that person is an admin in TraceIQ |
| Saving a webhook URL fails with "must point to a public internet address" | Deliberate SSRF protection: localhost and private networks are blocked. Use a public URL (e.g. a webhook.site address), or set `ALLOW_PRIVATE_WEBHOOK_URLS=true` in `traceIQ-backend/.env` for local testing |

## Explaining the design (likely interview questions)

**Where does the demo data come from?**
A separate simulator plays a customer company: 150 employees with their own working
hours, habits and devices, generated from a seed so it's reproducible. It sends its
history through TraceIQ's public API with an API key — so every event goes through
authentication, validation, the queue, the worker and the rules. Nothing is written to
the database directly; every alert in the demo was really detected.

**Why a queue instead of writing to the database directly?**
Ingestion only validates and enqueues, so it returns `202 Accepted` in milliseconds even
under bursts. The slow work (embeddings, detection, DB writes) happens in the worker,
with up to 3 attempts and exponential backoff, so a temporary failure doesn't lose events.

**What stops a big import from overwhelming TraceIQ?**
Backpressure. When 20,000 events are already waiting, the API answers `503` with a
`Retry-After` header and stores nothing from that request; the sender waits and resends.
The queue can't grow without limit, and nothing is lost.

**Why a separate worker process?**
Failure isolation and independent scaling: if the worker crashes, the API keeps accepting
events into the queue; you can run more workers without touching the API.

**How does brute-force detection work?**
Per tenant and actor, a Redis sorted set stores failed-login event IDs scored by the
event's time. Each new failure adds itself, removes entries older than 10 minutes, and
counts those in its window — all in one atomic `MULTI` block. At 5 or more, a detection
is saved. A cooldown stops one attack raising dozens of alerts; it's judged in event
time (an atomic Redis Lua script), so importing two months of history in minutes still
raises one alert per attack, and it's released if the save fails, so no alert is lost.

**What happens if the worker fails half-way?**
The API assigns each event its ID before queueing, and the worker saves with an upsert
on that ID, so a BullMQ retry can never store the event twice. If saving an alert fails,
the job fails on purpose and the retry raises the alert.

**How is tenant data isolated?**
The tenant ID always comes from the authenticated API key or JWT, never from the request
body, and every query filters by it. Looking up another tenant's event returns 404, not
403, so you can't even learn it exists. AI tools are created per investigation, bound to
one tenant.

**How does authentication work?**
Machines use API keys, stored only as SHA-256 hashes and shown once. People log in for a
short-lived JWT kept in memory, plus a refresh token in an HttpOnly, SameSite=strict
cookie that is rotated on every use.

**Why cursor pagination?**
Offset pagination gets slower the deeper you page because the database must skip rows.
A cursor (the last-seen ID) jumps straight to the right place using the index.

**How does the AI investigation work?**
A LangGraph graph with two agents. The investigator has four tenant-scoped tools and
loops (capped at 3 turns) until it has evidence; the reporter turns that evidence into
a Zod-validated JSON report. Semantic search uses embeddings of live events, compared by
cosine similarity. Historical imports aren't embedded: the free tier can't embed
hundreds of thousands of events, and semantic search looks at recent activity.

**What would you improve next?**
Be honest. Good answers:
- An ML layer for what rules can't catch: the simulator plants credential stuffing and
  slow data theft, which the current rules miss by design.
- Semantic search compares against the latest 500 events in application code; at scale
  that should move into the database with pgvector.
- Integration tests against a real database, run automatically on every push (today there are unit tests).
- Detection rules defined as configuration instead of code.

## Real bugs found and fixed (good "hardest bug" stories)

1. **Live detections never fired.** The worker passed BullMQ's connection *options*
   into the detection engine instead of a Redis client, hidden by an `as any` cast.
   Every rule threw, and errors were logged as `{}` because the logger only serialises
   errors under the `err` key. Fixed by passing the real client and logging properly.
2. **The AI agent forgot the question.** The investigator node built its prompt but only
   saved the model's reply into graph state, so from the second loop the model saw tool
   calls with no question. OpenAI tolerated it; Gemini rejected it, which exposed the bug.
3. **Refreshing the page logged you out.** Two refresh requests ran at once; refresh
   tokens are single-use, so the second one failed and triggered logout. Fixed with one
   shared in-flight refresh request.
4. **The events-per-hour chart was always empty.** Raw SQL used snake_case column names,
   but the actual columns are camelCase.
5. **Imported history silenced real attacks.** Alert cooldowns were measured in wall-clock
   time, so when two months of history arrived in minutes, a second attack on the same
   person days later was suppressed. Fixed by judging cooldowns in event time.
