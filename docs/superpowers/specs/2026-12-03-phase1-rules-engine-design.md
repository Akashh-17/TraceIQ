# Phase 1 — Rules as data, library and backtest (design)

Part of the "closed loop" detection/AI upgrade (phases: 1 rules + backtest, 2 risk + incidents,
3 agentic investigator, 4 AI-drafted rules + evals). This note covers phase 1 only.

## Intent
Detection rules are three hardcoded TypeScript functions. An admin cannot see why a rule fires,
tune it, add one, or know how noisy a new rule would be. Phase 1 makes rules **data** that a
tenant owns, adds a **rule library**, and adds **backtesting** (replay a rule over history in
dry-run mode) so a rule's effect is known before it goes live.

## Goals
- Rules stored per tenant in Postgres, described by a small validated DSL (zod), editable in the UI.
- The three existing rules keep their names and behaviour (seeded per tenant on first use).
- One generic evaluator for three rule shapes: `single` (one event), `threshold` (N in a window),
  `sequence` (A, at least `minCount` times, then B within a window).
- A library of ready-made rules (failed-then-successful login, privilege change then export,
  mass deletion, off-hours export, ...), each tagged with a MITRE ATT&CK tactic.
- Backtest = the **same engine** run with an in-memory store and dry-run dependencies over stored events.
- Rule edits take effect in the running worker without a restart (version key in Redis).
- UI: Detections hub gets Alerts / Rules tabs; Rules tab lists, toggles, edits, adds from library,
  backtests. Alerts show rule titles from the API instead of a hardcoded copy.

## Non-goals (later phases)
Incidents, risk scores, anything AI. No cross-actor rules (group-by other than actor), no
baselines/anomaly rules, no rule versioning history UI.

## Approaches considered
1. **Rules as JSON DSL + one generic evaluator (chosen).** Safe (no code from users), validatable,
   backtestable, and the shape an LLM can later draft (phase 4).
2. Store user-written expressions/scripts (CEL/JS sandbox). More powerful, but sandboxing and
   validating untrusted code is a project of its own, and it is harder for an LLM to draft safely.
3. Keep code rules, add only config knobs (thresholds). Cheap, but admins still cannot add rules
   and there is nothing to backtest or draft.

## Design
**Data.** `DetectionRule(id, tenantId, key, title, description, severity, tactic, enabled, builtin,
definition JSON, version, timestamps)`, unique `(tenantId, key)`. `key` is what alerts store in
`Detection.ruleName`, so existing alerts keep working. `version` increments when the definition or
severity changes and is part of the Redis state keys, so an edited rule starts with clean state.

**Definition (DSL).** `EventFilter{actions?, resourceType?, sourceService?, metadata?: [{field, op,
value}], excludeActors?}`; ops `gt gte lt lte eq neq in contains`; numeric ops need real numbers.
`single` adds `actorRoles?` (role read from the database, never from event metadata) and
`outsideHours?{start,end}` (tenant time zone). All shapes carry `cooldownSeconds`.

**Engine.** `DetectionEngine` keeps its API. It now talks to a `RuleStore` interface
(`record/peek` windows, `claimCooldown/restoreCooldown`): `RedisRuleStore` (live, same atomic
MULTI/Lua commands as before) and `MemoryRuleStore` (backtest). Rules come from a catalog:
`RuleCatalog.getRules(tenantId)` checks `rules:version:<tenant>` in Redis on every event (one GET) and
reloads from Postgres only when the API bumped it.

**API** (`/api/v1/rules`): `GET /` (VIEW_EVENTS; includes 7-day fire counts), `GET /library`,
`POST /` (from template or custom), `PATCH /:id`, `DELETE /:id` (built-in defaults can be disabled,
not deleted), `POST /backtest` (rate limited, max 90 days, 100k events scanned). Writes need the new
`MANAGE_RULES` permission (tenant admins).

**Frontend.** Hub layout with tabs, Rules page (table, toggle, backtest, edit, add), a rule drawer with
a form per rule shape and an inline backtest result. Matches existing tokens and components.

## Left to the builder / my calls
- Sequence rules look both ways in time (like the brute-force rule) so out-of-order processing
  cannot miss a match; duplicates are absorbed by the cooldown.
- Actor-role and time-zone lookups are cached for 60 s in the worker (role changes apply within a minute).
- Rule limit: 50 per tenant.
