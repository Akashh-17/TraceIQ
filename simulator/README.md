# TraceIQ Simulator

Simulates a company whose services send audit events to TraceIQ. It is a **separate
program — a customer of TraceIQ**, not part of it: it only talks to TraceIQ through the
public API, exactly like a real company's backend would.

No dependencies: Node 24 runs the TypeScript files directly.

## Generate a dataset

```bash
cd simulator
npm run generate                       # FinStack, 60 days, seed 42 → data/finstack-60d.jsonl
npm run generate -- --days 30 --seed 7 --out data/small.jsonl
```

| Option | Default | Meaning |
|---|---|---|
| `--profile` | `profiles/finstack.json` | The company to simulate |
| `--days` | `60` | Days of history (1–90; TraceIQ accepts events up to 90 days old) |
| `--seed` | `42` | Same seed and options → exactly the same dataset |
| `--end` | now | Last moment in the dataset (ISO timestamp) |
| `--out` | `data/<company>-<days>d.jsonl` | Output file |
| `--admin-email` | `admin@<domain>` | The workspace admin — sign up to TraceIQ with this email |

Output: `<out>` has one event per line (JSON Lines) in exactly the shape the API accepts,
oldest first; `<out>.summary.json` lists the date range, counts per action and how many
incidents were planted. Datasets are git-ignored — regenerate them in seconds.

## Send it to TraceIQ

TraceIQ (API + worker) must be running. Sign up a workspace in TraceIQ **with the
dataset's admin email** (default `admin@finstack.com`), copy the API key it shows once,
and put it in an environment variable (keeps it out of your shell history):

```powershell
$env:TRACEIQ_API_KEY = "tk_live_..."     # PowerShell
```
```bash
export TRACEIQ_API_KEY=tk_live_...       # bash
```

| Command | What it does |
|---|---|
| `npm run backfill` | Sends the dataset's history in batches of 500. Dates are moved forward by whole days so the history ends just before now; the last hour is left for live mode. If TraceIQ's queue is full it waits (HTTP 503 + Retry-After). Progress is saved after every batch: Ctrl+C, then run it again to continue — nothing is sent twice. |
| `npm run live` | Employees on shift keep working in real time (`--rate` events/second, default 1; `--minutes` to stop automatically). These recent events get Gemini embeddings for the AI's semantic search. |
| `npm run attack -- <type>` | Sends one incident right now: `account-takeover` (the full story, best for a demo: failed logins, a login, a permission change, then big exports, from one attacker IP), `brute-force`, `bulk-export`, `after-hours`, `credential-stuffing` or `slow-exfiltration`. `--actor <email>` picks who. |

`--api` (or `TRACEIQ_API_URL`) points at another TraceIQ address; the default is
`http://localhost:3000`. `--key` passes the key directly instead of the environment variable.

Live and attack rebuild the same employees as the dataset from `--profile`, `--seed` and
`--admin-email` — keep them the same as when you generated it (the defaults match).

Backfill speed is set by TraceIQ's worker (about 250 events/second locally with the
default `WORKER_CONCURRENCY=5`), so the 60-day dataset takes roughly 15–20 minutes.
Run it once, before a demo.

## What's in the data

A company profile ([profiles/finstack.json](profiles/finstack.json)) sets the teams, their
working hours, the time zone and how often incidents happen. Each employee gets their own
habits (start time, how busy they are, how often they work from home, office and home IP,
device). Their days follow a realistic rhythm: weekday work with a lunch dip, quiet
weekends, leave days, occasional overtime and the odd mistyped password.

**Planted incidents** are mixed into normal activity on random days:

| Incident | What happens | TraceIQ's rules |
|---|---|---|
| Brute force | 6–14 failed logins on one account in minutes, at night; sometimes the attacker gets in | Detected |
| Bulk export | One export of 1,200–8,000 records | Detected |
| After-hours admin | The workspace admin changes permissions late at night | Detected |
| Credential stuffing | One IP tries 8–15 accounts, only 1–3 guesses each | Not detected (no single account crosses the threshold) |
| Slow exfiltration | 500–950 records exported every day for about a week | Not detected (each export is under the threshold) |

Normal activity never trips a rule on its own — the tests check this — so every alert in
TraceIQ comes from a planted incident.

Attacker IPs come from the ranges reserved for documentation (RFC 5737) and home IPs from
the carrier-grade NAT range, so the data never refers to a real machine.

## Tests

```bash
npm test
```
