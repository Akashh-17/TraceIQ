# Landing page: meaningful hero diagram + updated copy (short design)

Status: awaiting approval. Size: small-to-medium, frontend only (no backend, no new libraries).

## Intent and why

The landing page still tells the Phase 1 story (events -> alert -> AI report). The product is now
events -> alert -> **one incident with a risk score** -> **an AI that shows its work and is checked
against the data**. The hero diagram (`IsoScene.tsx`) is the first thing a visitor sees beside the
headline, and its goal is **understanding**: someone should grasp how TraceIQ works in one loop
without reading anything. Today it only says "a suspicious login happened, AI explained it", with generic
service names.

## Goals
- The diagram explains the whole loop in four named beats of one realistic attack (the same
  account-takeover story the simulator plays, so the demo and the landing page match).
- It stays a live, looping, isometric SVG that looks like it does now (same floor, log slabs, lens,
  event cubes, theme colours), just more meaningful and more professional.
- Landing copy matches the product: incidents, risk, editable/backtested rules, cited and verified AI.

## Non-goals / anti-goals
- No new animation library, no video, no canvas. Plain SVG + SMIL, like today.
- Not a duplicate of the console under the hero (it plays one brute-force alert + typed AI text); the
  diagram is the system view, the console is the screen view. Console stays as is.
- Not cluttered: if a beat needs more than ~3 short labels, cut something.
- No layout redesign of the landing page; the diagram stays hidden below the `xl` breakpoint as today.

## Approaches considered
- **A. One story, narrated (chosen).** Same scene, four beats with an on-diagram step indicator.
- B. Stack of layers (Ingest / Record / Detect / Investigate): duplicates the How it works section.
- C. Animated product screenshot: overlaps the console and loses the diagram feel.

## The design (approach A)

One 16 s loop, four beats of 4 s, all driven by the same SVG clock so the scene and step indicator
can never drift apart (no JS timers).

| Beat | Step label | What happens in the scene |
|---|---|---|
| 1 | Events arrive | Normal violet cubes flow in. Services are labelled `auth`, `identity`, `reports` (the simulator's real services). Five red cubes (failed logins) come from `auth`, then a login, then one from `identity` (permission change). |
| 2 | A rule fires | Lens turns red and pings. An alert cube travels log -> team block with the tag `Repeated failed logins`. |
| 3 | One incident | The team block becomes an incident card: `INC-0042`, `4 alerts`, a risk ring that climbs 35 -> 70 -> 95 and turns red, with `Critical`. (A second and third alert cube join it.) |
| 4 | AI shows its work | A flat panel above the lens lists `Plan, 3 steps`, `Read 11 events`, `5 of 5 findings cite events`, each ticking on in turn; the lens turns violet again with the tag `Checked against your events`. |

Below the scene: a four-item step indicator (`1 Events arrive . 2 A rule fires . 3 One incident . 4 AI shows its work`)
with the active step highlighted and a thin progress line. It doubles as the legend, so the picture
explains itself.

Implementation notes: edit `IsoScene.tsx` and the `.iso-*` rules in `index.css`; the viewBox grows
~40 units taller for the step indicator; every colour comes from existing theme variables
(light mode checked too); the risk number is four stacked `<text>` elements switched by SMIL.
`prefers-reduced-motion`: a static final frame (beat 4 complete, risk 95) with the step indicator as a legend.
`aria-label` rewritten to describe the four beats.

## Copy changes
- **How it works, step 3** ("Suspicious patterns raise alerts"): rules you can edit and backtest; a match
  becomes an alert, and related alerts for one person group into a single incident with a risk score.
- **How it works, step 4** ("AI explains what happened"): it plans, reads the person's real history, and every
  finding cites the audit events behind it; anything the data doesn't support is removed.
- **Capabilities**: "Alerts the moment it happens" proof line -> incidents, not alerts; "An AI that shows its
  work" gets the plan/evidence/verified wording; add a card for **Incidents and risk scores** replacing the
  least distinctive one (the webhook card merges into the alerts card).
- **FAQ**: "Does the AI decide what is suspicious?" gains the verifier answer; the simulator answer mentions
  the one-command account-takeover story.
- Hero subtitle and closing section stay (still true).

## Left to the builder
Exact coordinates, timings inside each beat, label wording that fits, and the incident-card drawing.

## Verification
Visual check in the browser pane at xl width in dark and light, reduced-motion frame, a full loop recorded
step by step, and no console errors. `tsc -b` and lint clean.
