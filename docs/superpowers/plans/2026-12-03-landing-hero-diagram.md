# Landing hero diagram + copy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the hero isometric diagram explain the whole loop (events -> rule -> one incident with risk -> verified AI) and update landing text to match the product, without changing the page layout.

**Architecture:** Plain SVG + SMIL, one 16 s clock shared by the scene and an in-SVG step indicator. Styling via existing `.iso-*` theme rules in `index.css`.

**Tech Stack:** React 19, TypeScript, Tailwind v4, SVG/SMIL. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-03-landing-hero-diagram-design.md`

## Global Constraints
- Landing layout unchanged: only text changes outside `IsoScene`; the scene stays `hidden xl:block`.
- No new libraries; colours only from theme variables (dark and light both work).
- `prefers-reduced-motion` shows a static final frame.
- `tsc -b` and `oxlint` introduce no new errors or warnings.

## Review Focus
- Reduced-motion visitors see the finished state (risk 95, panel ticked), not an empty scene.
- Light theme: new chips/panel stay legible (no hard-coded dark colours).
- Narrow xl widths: labels do not overflow the viewBox or overlap block labels.
- Loop restart: beat 1 starts clean (no leftover red lens/chips after the 16 s wrap).
- Text edits keep the `STEPS`/`CAPABILITIES` shapes so the HowItWorks scroll scene and grid layout are untouched.

### Task 1: Landing copy
**Files:** Modify `components/landing/HowItWorks.tsx` (steps 3-4 text), `Capabilities.tsx` (cards), `Faq.tsx` (answers).
**Interfaces:** Produces nothing new; only string values change. Keep array lengths (4 steps, 6 cards, 5 questions) so layouts are identical.
- [ ] Rewrite step 3 and step 4 text; replace the webhook card with "Incidents and risk scores" and merge the webhook mention into the alerts card; update AI card and two FAQ answers per the spec's Copy changes.
- [ ] Verify: `npx tsc -b` clean; read the page in the browser pane.

### Task 2: Hero diagram
**Files:** Modify `components/landing/IsoScene.tsx`, `src/index.css` (`.iso-*` block near line 421).
**Interfaces:** `IsoScene()` keeps its zero-prop signature and export.
- [ ] Constants: `CYCLE = 16`; beats at fractions 0, .25, .5, .75; services labelled `auth`, `identity`, `reports`.
- [ ] Beat 1: normal traffic plus five red cubes from `auth` and one from `identity`, staggered with `animateMotion` begin offsets.
- [ ] Beat 2: lens turns red + ping; alert cube log -> team with tag `Repeated failed logins`.
- [ ] Beat 3: team block shows a flat incident card (`INC-0042`, `4 alerts`, risk ring via `stroke-dasharray`, four stacked `<text>` numbers 0/35/70/95 switched by opacity).
- [ ] Beat 4: flat AI panel above the lens with three rows ticking on in turn; lens back to violet; tag `Checked against your events`.
- [ ] Step indicator under the scene inside the SVG (viewBox grows ~40): four labels, active one highlighted by SMIL, thin progress line.
- [ ] Reduced motion: render the beat-4 final frame statically.
- [ ] Update `aria-label` to describe the four beats.
- [ ] Verify: browser pane at xl width, dark and light, capture each beat by reading frames; check no console errors; `tsc -b` and `oxlint` clean.

### Task 3: Final verification
- [ ] Run `npx tsc -b` and `npx oxlint src`; compare warnings with the baseline (only the two pre-existing ones).
- [ ] Screenshot the hero in dark and light; stop dev server.
