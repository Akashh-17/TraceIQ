# 03: Detection, Incidents and Risk, from Zero

You said you know nothing here, so this is written as a lesson. Read the numbered parts in order. Open the named files beside it.

---

## Part 1: The problem in plain words

Companies produce thousands of audit events. Nobody can read them all. **Detection** means: *watch the stream, and raise an alert when a pattern looks like trouble.*

Examples of "trouble patterns":
- 5 failed logins in 10 minutes (someone guessing a password).
- A login failure streak **followed by a successful login** (the guess worked).
- A permission change **followed by** a bulk export (privilege escalation, then theft).
- An admin doing something at 3 a.m.

The system you built has **three layers**, and each one answers a different question:

| Layer | Question | Output |
|---|---|---|
| **Rules** | "Does this event (plus recent history) look suspicious?" | **Alert** (`detections` row) |
| **Incidents** | "Which alerts belong to the same story?" | **Incident** (`INC-0042`) |
| **Risk score** | "How worried should we be about this person right now?" | **0 to 100 number** |

---

## Part 2: What a rule is (rules as data)

A rule is **not code**. It's a small JSON document, validated by zod (`rule.schema.ts`) and stored in `detection_rules.definition`. Three shapes:

### 1. `single`: one event matches
```json
{ "type": "single",
  "match": { "actions": ["DATA_EXPORTED"], "metadata": [{ "field": "recordsCount", "op": "gt", "value": 1000 }] },
  "cooldownSeconds": 3600 }
```
"Alert on any export of more than 1,000 records." Can also add `actorRoles` (only admins) and `outsideHours` (only outside 8 to 19 in the tenant's time zone).

### 2. `threshold`: N matching events inside a time window
```json
{ "type": "threshold",
  "match": { "actions": ["LOGIN_FAILED"] },
  "count": 5, "windowSeconds": 600, "cooldownSeconds": 900 }
```
"5 failed logins by the same person within 10 minutes."

### 3. `sequence`: A (at least N times), then B within the window
```json
{ "type": "sequence",
  "first": { "actions": ["LOGIN_FAILED"], "minCount": 3 },
  "then":  { "actions": ["LOGIN_SUCCESS"] },
  "windowSeconds": 900, "cooldownSeconds": 3600 }
```
"3+ failed logins, then a success within 15 minutes."

Every rule is evaluated **per actor** (per person), which is why windows are keyed by actor.

### Why "rules as data" is a good design (say this)
1. **No deploy** to change a rule: admins edit in the UI.
2. **Safe**: nothing is executed as code, so a tenant can't run anything on your server. The format is validated (`.strict()`, bounded numbers, a rule that matches everything is rejected).
3. **Testable**: a **backtest** replays the same evaluator over history.
4. **Extensible**: an AI could later draft rules in this validated format.
5. **Per tenant**: every workspace has its own copy; defaults are seeded (`ensureDefaults`), built-in ones can be edited/disabled but not deleted.
Trade-off: the rule language is limited to the three shapes; something new needs code.

There are 11 ready-made rules in `rule.library.ts` (3 defaults: `MULTIPLE_FAILED_LOGINS`, `BULK_DATA_EXPORT`, `AFTER_HOURS_ADMIN_ACTIVITY`; plus sequence rules, mass-deactivation, secret-access burst, refund spike, etc.).

---

## Part 3: How an event goes through the engine

`detection.engine.ts → runDetections(event)`, called by the worker after the event is saved.

```
for each enabled rule of this tenant:
    result = rule.evaluate(event, context)       # rule.evaluator.ts
    if no match: continue
    claimed = store.claimCooldown(key, eventTime, cooldown)   # atomic, Redis Lua
    if cooling down: continue
    try: saveDetection(...)                      # alert + incident in one transaction
    catch: restoreCooldown(...); throw           # undo the claim, then fail so the job retries
    fireWebhook(...)  # not awaited; failures only logged
if any rule threw: throw → BullMQ retries the job
```

### 3a. Windows: how "5 in 10 minutes" is counted (this is the heart)
State for a threshold rule lives in a **Redis sorted set** per rule + tenant + actor:

```
key    = detect:rule:<tenant>:<ruleId>:v<version>:<actor>
member = event ID
score  = event time (ms)
```
For each matching event the store does, **atomically** (`MULTI`):
1. `ZADD key time eventId`: remember this event.
2. `ZREMRANGEBYSCORE key 0 (time - keepMs)`: forget old ones.
3. `EXPIRE key …`: the whole key disappears if idle.
4. `ZRANGEBYSCORE key (time - window) (time + window)`: read the neighbours.

Then plain code (`largestWindowEntries`) finds the **busiest window of `windowMs` that contains this event**. If it has `≥ count` events → match.

**Why a sorted set?** It keeps entries ordered by time and gives fast range queries and range deletes. **Why Redis, not Postgres?** It's evaluated per event, hundreds per second, so in-memory is far cheaper. **Why a member = event ID?** The same event recorded twice (a retry) is the same member, so it is never double-counted.

### 3b. Order-independence (the clever bit)
The worker runs 5 jobs in parallel, so events can be **processed out of order**. Rules therefore:
- use **event time** (`occurredAt`), not "when the worker got to it";
- look **both ways** (`time - window` to `time + window`) and check every window containing the current event, so the answer is the same whichever event is processed last;
- keep entries a bit longer than the window (`SLACK_MS` = 20 minutes), so a late event still finds its neighbours.
Interview line: "I made detection deterministic regardless of processing order, because concurrency gives no ordering guarantee."

### 3c. Cooldown (stopping alert spam)
Once a rule fires for a person, the same rule stays quiet for `cooldownSeconds`. Otherwise an attack with 50 failed logins would raise ~46 alerts.
- Implemented with an **atomic Lua script** in Redis: read the last alert time, compare, set, return. Atomic = two workers can't both claim it.
- Measured in **event time**, not wall-clock. Why: when you import 2 months of history in 10 minutes, a wall-clock cooldown would suppress every later attack. (One of your real bugs.)
- If saving the alert fails, `restoreCooldown` **puts the old value back**, so the rule isn't silenced for nothing, and the job is retried.

### 3d. Sequence rules
Keep two sorted sets (`:first`, `:then`). `sequenceMatch` looks for a "then" event with at least `minCount` "first" events inside the window before it, and requires that the **current event is one of them** (so each match is tied to the event being processed). Looking both directions handles late arrivals.

### 3e. Hot reload
Rules live in Postgres. The worker can't query Postgres for every event, so:
- Admin edits a rule → API saves it → `INCR rules:version:<tenant>` in Redis.
- Worker, per event: `GET` that counter. Same as the cached version → use the in-memory rules. Changed → reload from Postgres and recompile.
- It reads the version **before** loading; if a change lands in between, worst case is one extra reload.
- A malformed stored rule is **skipped** (logged), never allowed to stop detection for others.
- Editing a rule bumps `version`, which is part of the Redis keys, so **old state is abandoned** and the new rule starts clean.

### 3f. Backtest
`backtest.ts` runs the **real engine and evaluator** over the last N days of stored events with fake dependencies: `MemoryRuleStore` (a Map instead of Redis), `saveDetection` collects hits instead of writing, no webhook. Events are replayed **oldest first**. Capped at 90 days and 100,000 events. This is what the dependency injection (`DetectionDeps`, `RuleStore`) was for.
Say: "Backtest uses the identical code path, so what it predicts is what live detection would have done."

---

## Part 4: From alerts to incidents

An attack is a **chain** (failed logins → login → permission change → export). Four separate alerts is noisy; one **incident** is a story.

**Rule (`incident.correlate.ts`):** a new alert **joins the person's open/investigating incident** if it falls within **24 hours** (`INCIDENT_WINDOW_MS`) of that incident's alerts; otherwise a new incident starts. Measured in event time, looking both ways. If two incidents could take it, the nearer one wins (`pickIncident`). The incident's severity = the highest of its alerts.

**The concurrency problem and the fix (`incident.repository.ts → saveAlert`)** (see Module 7 in `02-backend-concepts.md`): one transaction, taking `pg_advisory_xact_lock` per tenant so concurrent workers take turns; then find candidates → update or create (number = max + 1) → insert the alert → insert an activity row. Retry-safe thanks to the cooldown.

Incident life cycle: `OPEN → INVESTIGATING → RESOLVED (CONFIRMED | FALSE_POSITIVE)`, every change recorded in `incident_activity`.

---

## Part 5: The risk score

`risk.ts`. **Computed on demand from alerts, never stored** (so it can't go stale).

```
for each alert in the last 30 days:
    points = severityPoints × statusFactor × 0.5^(ageDays / 7)
raw      = sum(points)
breadth  = min(2, 1 + 0.25 × (distinctRules − 1))
score    = round(100 × (1 − e^(−raw × breadth / 60)))
band: ≥75 CRITICAL, ≥50 HIGH, ≥25 ELEVATED, else LOW
```
| Piece | Values | Why |
|---|---|---|
| Severity points | HIGH 30, MEDIUM 15, LOW 5 | Bigger threats count more |
| Status factor | OPEN 1, ACKNOWLEDGED 0.6, RESOLVED 0.15; closed as FALSE_POSITIVE = 0, CONFIRMED = 0.5 | Work in progress counts less; a false alarm shouldn't haunt the person; a confirmed one stays on record |
| Decay | half-life 7 days | Old alerts fade; last week's counts half |
| Breadth | up to ×2 | Several **different** rules firing looks like an attack chain, more than one rule repeating |
| `1 − e^(−x/60)` | saturating curve | Rises fast at first, **can never exceed 100** |

**Explainable:** `scoreActor` returns each alert's contribution, which the UI shows under "Why this risk score". Be ready to explain **why computed on demand** (always fresh, no stale data, no update jobs) and **the trade-off** (recomputed each read; cheap now, cache if hot).

---

## Part 6: What rules can't do (say this honestly)

- **Credential stuffing**: one IP, many accounts, a few guesses each. No single account crosses a threshold, so nothing fires. (You demoed this: `npm run attack -- credential-stuffing`.) Fix: aggregate by IP/source, or anomaly detection, or ML baselines per user.
- **Slow-and-low data theft** that stays under every threshold.
- Rules know only what you thought to write. The AI investigator helps humans *interpret*, but it doesn't *detect*. That's deliberate: detection is deterministic, fast, explainable and free.

**Why not let an LLM detect?** Cost and latency per event, non-determinism (the same event could be judged differently), no audit trail for *why*, and hallucination risk. Rules for detection, LLM for explanation.

---

## Part 7: Questions to answer aloud

1. What are the three layers (rules, incidents, risk) and what question does each answer?
2. What does a rule look like? Name the three types. Why is it data and not code?
3. How do you count "5 failed logins in 10 minutes" across many workers? Why a sorted set? Why `MULTI`?
4. Events are processed out of order. How is detection still correct?
5. What is a cooldown, why is it in event time, and what's the Lua script for?
6. The alert save fails after the cooldown was claimed. What happens?
7. How does a rule edit reach the worker without a restart? What's the version counter for?
8. How does a backtest work and why can you trust it?
9. Two alerts for the same person arrive at once. How do you avoid two incidents?
10. Explain the risk formula and why each piece exists.
11. What can your rules NOT catch, and what would you build next?

### Drill: trace this by hand
Failed logins for `neha` at 10:00, 10:02, 10:04, 10:06, 10:08 with the rule *count 5, window 10 min, cooldown 15 min*. Walk through what Redis holds after each, when the alert fires (at the fifth), what happens to a sixth at 10:10 (window still holds 6 entries, but cooldown blocks the alert), and what happens at 10:30.
