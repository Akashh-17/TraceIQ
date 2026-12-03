# TraceIQ — Demo & Interview Guide

## What TraceIQ is

A multi-tenant audit-logging SaaS. Companies send it events from their own systems
("bob logged in", "alice exported 1,500 records"). TraceIQ stores them, detects
suspicious patterns, groups the alerts into incidents, scores people by risk, and lets an AI
agent investigate an incident and show its work.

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
                                       4. on match → save alert → join (or open) the person's incident → fire webhook
                                       5. invalidate dashboard cache
```

## What's implemented

| Area | Feature |
|---|---|
| Ingestion | API-key authenticated single and batch endpoints, optional `occurred_at` for late/historical events, async via queue, Zod validation, backpressure (503 + Retry-After) |
| Detection | Rules are **data**, not code: a validated JSON format (single event, threshold in a window, or sequence A-then-B), edited in the UI, hot-reloaded in the worker with no deploy. Three defaults plus a library of ready-made rules, a **backtest** that replays a rule over history before you turn it on, per-rule hit counts. Cooldowns judged by event time |
| Incidents & risk | Alerts for one person join one **incident** (INC-0042) instead of piling up; open → investigating → resolved (confirmed or false positive) with an activity trail, notes and assignment. Each person gets an explainable **risk score** (0–100: severity × status × recency decay × breadth of different rules), shown on the dashboard, alerts, incidents and profile. Webhooks with a test button (SSRF-protected) |
| Audit log | Filters (actor, action, 24h/7d/30d), cursor pagination, event detail drawer with related events, CSV export |
| Dashboard | KPIs, events per hour, top actions, detection trend, top actors, live activity feed |
| Actors | Profile page: stats, services used, top actions, paginated activity timeline |
| AI investigator | A LangGraph agent: **planner → investigator ⇄ tools → reporter → verifier**. It streams its plan and every step live (SSE), the **verifier** removes any finding that doesn't cite a real event (and shows what it removed), every run is saved with its full trace, and follow-up questions continue the same conversation. Runs live inside the incident (case workspace), in a side panel anywhere, and in a history page |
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

## The demo (about 12 minutes)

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

3. **Rules** (1.5 min). Detections → **Rules**. "Detection rules are data, not code." Open
   the rule library and add **Failed logins, then a successful one** and **Permission
   change, then data export** (two sequence rules). Click **Backtest** on one: it replays
   the rule over the last weeks of history and says how many alerts it *would* have raised,
   before it's switched on. No deploy: the worker picks the new rules up by itself.

4. **The attack** (2 min). Detections → **Incidents** tab open, then run the full story:

   ```bash
   npm run attack -- account-takeover
   ```

   Within seconds ONE incident appears (not a pile of alerts): failed logins, a login, a
   permission change, exports of thousands of records. Its risk score is critical. Narrate
   the flow above: API key → 202 → queue → worker → rules → alert → incident.

5. **The case** (1 min). Open the incident. Timeline of the real events, the alerts that
   joined it, and **Why this risk score** (each alert's points, decayed by age, multiplied
   for different rules firing). Click **Start investigating**, assign it to yourself.

6. **AI investigate** (2.5 min). In the case's AI card click **Investigate**. Don't
   narrate over it, let people read: the **plan** appears, then each tool call with what it
   returned ("4 alerts", "11 events"), then **Checking claims against your events**.
   The report's findings each have an "N events" chip: click one and the actual audit events
   appear. "A model can invent a citation, so a verifier (plain code, not another model)
   removes any finding that doesn't cite an event the tools really returned." Open **How it
   got there** for the saved trace. Then ask a follow-up from the chips (*What should we do
   next?*): it continues the conversation and remembers the first answer. Finally **Resolve →
   Confirmed**, and show the risk score drop on the dashboard. Everything is saved against the
   incident; reload the page and the conversation is still there.

   Also good: `npm run attack -- credential-stuffing` — one IP, many accounts, a few
   guesses each — **raises no alert** (no single account crosses a threshold). Ask the AI
   about one of the accounts. "That's the gap an ML layer would fill, and the honest limit of rules."

7. **Actor profile** (1 min). In the Audit Log, click an event, then the actor's name in
   the drawer: timeline (with Load more), services, top actions.

8. **Integration page** (1 min). "This is how a customer connects: one API key, one
   HTTP call — or batches of 500 for bulk imports. If TraceIQ is busy it answers 503
   with Retry-After, and the sender waits."

9. **Settings** (30 s). The workspace time zone: business hours for the after-hours rule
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
| AI says "rate limit reached" | Free tier allows a few requests per minute (an investigation uses about 5: plan, up to 3 tool rounds, report). Wait 60 seconds. If the planner is rate-limited the run still goes ahead with a standard plan |
| The incident exists but the AI card says it can't be run | Only admins and auditors can run investigations (analysts can triage the incident and read past investigations) |
| `account-takeover` made two incidents or an alert joined an old one | Alerts join the person's open incident if within 24 hours. Resolve the old one, or use `--actor` to pick someone else |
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
with up to 3 attempts and exponential backoff. A job that still fails is kept, not
deleted, and `npm run replay:failed` (in `traceIQ-backend`) retries it once the cause is fixed.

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

**How are detection rules defined?**
As validated JSON (zod): `single` event match, `threshold` (N matching events in a window,
per actor) or `sequence` (A at least N times, then B within a window). They're stored per
tenant, cached in Redis with a version key, and the worker reloads them when it changes, so
editing a rule needs no deploy. The **backtest** runs the same evaluator over stored events
in dry-run mode, so what it predicts is what the live engine would have done.

**How do incidents and risk scores work?**
A new alert joins the same person's open (or investigating) incident if it falls within 24
hours of it, in event time; the check and the insert happen in one transaction under a
Postgres advisory lock per tenant, so two alerts arriving together can't open two incidents or
duplicate an INC number. Risk is computed on demand from alerts: severity points × status
factor (open counts fully, resolved little, false positives zero) × exponential decay (7-day
half-life) × a multiplier for how many *different* rules fired, squashed into 0–100. It
returns the contributions, so the UI can say why a score is what it is.

**How does the AI investigation work?**
A LangGraph graph: a **planner** (one cheap call that turns the question, and the incident it
came from, into 2–4 steps), an **investigator** that calls four tenant-scoped tools in up to
3 rounds, a **reporter** (structured output where every finding must cite event IDs), and a
**verifier**. The model sits behind a small interface, so the whole agent is tested with a
scripted fake model and no network. Semantic search uses embeddings of live events,
compared by cosine similarity; historical imports aren't embedded (free tier).

**How do you keep the AI honest?**
Three layers. (1) Tools are created per investigation with the tenant ID closed over, so the
model can't ask for another tenant's data. (2) Event text (actions, metadata) is customer
data, and the prompts tell the model to treat tool output as data and never follow
instructions in it. (3) The verifier is plain code: a finding stays only if it cites at least
one event a tool actually returned; invented IDs are stripped, unsupported findings are
dropped, and what was dropped is shown to the reader. "Nothing found" statements pass only if
the agent actually searched. Nothing is claimed that isn't tied to a row in the audit log.

**How does the streaming work?**
`POST /ai/investigate/stream` answers with server-sent events (plan, step start/end, done).
The browser reads it with `fetch` (EventSource can't POST or send an Authorization header). Each
run is saved as RUNNING the moment it starts and finished as COMPLETE or FAILED, so closing the
tab doesn't lose it, and if the connection drops the page polls the saved run instead of
reporting a failure. Runs still RUNNING after a server restart are marked failed at startup.

**How does conversation memory work?**
Follow-ups share a `threadId`. A new run loads the thread's earlier *verified* answers
(question, summary, findings) into its prompt, rather than replaying raw tool output, so memory
stays small and can't carry unverified claims forward.

**What would you improve next?**
Be honest. Good answers:
- An ML layer for what rules can't catch: the simulator plants credential stuffing and
  slow data theft, which the current rules miss by design.
- Semantic search compares against the latest 500 events in application code; at scale
  that should move into the database with pgvector.
- Integration tests against a real database, run automatically on every push (today there are unit tests).
- An evaluation set for the agent (known incidents with expected findings) to measure prompt and model changes; today the verifier guarantees citations, not completeness.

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
