import { usePrefersReducedMotion } from '@/lib/motion';

/*
 * A small isometric world beside the hero headline, running continuously: one realistic
 * attack, told in four beats that the step indicator under the scene names.
 *
 *   1  Events arrive      the company's services send events (violet cubes); failed logins,
 *                         a permission change and an export (red cubes) land in the audit log
 *   2  A rule fires       the lens turns red and an alert travels to the security team
 *   3  One incident       related alerts join one incident; its risk score climbs to 95
 *   4  AI shows its work  the investigator's plan, the events it read, and the check that
 *                         every finding is backed by an event
 *
 * Plain SVG animation (SMIL) on one shared clock, so the scene and the step indicator can
 * never drift apart, and no library is needed. Colours come from the theme (see .iso-* in
 * index.css), so it works in light mode too. With reduced motion it shows the finished frame.
 */

// Isometric projection: a point on the floor grid (x, y) at height z → screen position.
const K = 22;   // size of one grid unit on screen
const OX = 230; // screen position of the floor's back corner
const OY = 70;
const P = (x: number, y: number, z = 0): [number, number] => [OX + (x - y) * K * 0.866, OY + (x + y) * K * 0.5 - z * K];
const pts = (...points: [number, number][]) => points.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');

interface BoxProps { x: number; y: number; w: number; d: number; h: number; z?: number; variant?: string }

// A box drawn as its three visible faces: top, left-front and right-front. `z` lifts it off the floor.
function Box({ x, y, w, d, h, z = 0, variant = 'block' }: BoxProps) {
  const t = z + h;
  return (
    <g className={`iso-${variant}`}>
      <polygon className="iso-left" points={pts(P(x, y + d, t), P(x + w, y + d, t), P(x + w, y + d, z), P(x, y + d, z))} />
      <polygon className="iso-right" points={pts(P(x + w, y, t), P(x + w, y + d, t), P(x + w, y + d, z), P(x + w, y, z))} />
      <polygon className="iso-top" points={pts(P(x, y, t), P(x + w, y, t), P(x + w, y + d, t), P(x, y + d, t))} />
    </g>
  );
}

// A small event cube, drawn around (0,0) so <animateMotion> can carry it along a lane.
const C = 0.32;
const o = (x: number, y: number, z: number): [number, number] => {
  const [sx, sy] = P(x, y, z);
  const [ox, oy] = P(0, 0, 0);
  return [sx - ox, sy - oy];
};
function Cube({ tone }: { tone: 'event' | 'threat' }) {
  const h = -C / 2;
  return (
    <g className={`iso-cube iso-cube--${tone}`}>
      <polygon className="iso-left" points={pts(o(h, -h, C), o(-h, -h, C), o(-h, -h, 0), o(h, -h, 0))} />
      <polygon className="iso-right" points={pts(o(-h, h, C), o(-h, -h, C), o(-h, -h, 0), o(-h, h, 0))} />
      <polygon className="iso-top" points={pts(o(h, h, C), o(-h, h, C), o(-h, -h, C), o(h, -h, C))} />
    </g>
  );
}

// Where things stand on the floor (grid units).
const FLOOR = 10;
const SERVICES = [
  { label: 'auth', x: 7.0, y: 0.7 },
  { label: 'identity', x: 0.6, y: 4.0 },
  { label: 'reports', x: 1.4, y: 7.5 },
];
const SERVICE_SIZE = 1.5;
const SERVICE_HEIGHT = 0.8;

// The core: three slabs (the audit log) and a lens ring floating above them.
const LOG = { x: 3.6, y: 3.6, w: 2.8, d: 2.8 };
const SLABS = [
  { z: 0, h: 0.36 },
  { z: 0.6, h: 0.36 },
  { z: 1.2, h: 0.36 },
];
const LENS_Z = 2.75;
const LENS_R = 0.95; // radius in grid units
const TEAM = { x: 8.0, y: 6.3, w: 1.6, d: 1.6, h: 0.9 };

const centre = (b: { x: number; y: number }, size: number) => P(b.x + size / 2, b.y + size / 2);
const LOG_C = P(LOG.x + LOG.w / 2, LOG.y + LOG.d / 2);
const LENS_C = P(LOG.x + LOG.w / 2, LOG.y + LOG.d / 2, LENS_Z);
const TEAM_C = centre(TEAM, TEAM.w);
const lane = (from: [number, number], to: [number, number]) => `M${from[0].toFixed(1)},${from[1].toFixed(1)} L${to[0].toFixed(1)},${to[1].toFixed(1)}`;

// A flat circle on the floor's plane looks like this ellipse in isometric view.
const LENS_RX = 1.2247 * LENS_R * K;
const LENS_RY = 0.7071 * LENS_R * K;

// Normal traffic on each lane: two cubes, offset in time.
const TRAFFIC = [
  { from: 0, dur: 2.8 },
  { from: 1, dur: 3.2 },
  { from: 2, dur: 2.6 },
];

// One loop is four beats of 4 s. Times below are in seconds; the SVG wants fractions of the loop.
const CYCLE = 16;
const frac = (seconds: number) => seconds / CYCLE;
const BEAT = [0, 4, 8, 12];
const SHOW_UNTIL = 0.97; // what a beat starts stays until just before the loop restarts

// Opacity that switches on at `from` and off at `to` (fractions of the loop); with `invert`, the opposite.
// `shownWhenReduced` says whether it is part of the finished frame that reduced-motion visitors see.
function Timed({ from, to, reduced, shownWhenReduced = true, invert = false, children }: {
  from: number; to: number; reduced: boolean; shownWhenReduced?: boolean; invert?: boolean; children: React.ReactNode;
}) {
  const t = (n: number) => Math.min(1, n).toFixed(4);
  return (
    <g opacity={reduced ? (shownWhenReduced ? 1 : 0) : invert ? 1 : 0}>
      {children}
      {!reduced && (
        <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite"
          values={invert ? '1;1;0;0;1;1' : '0;0;1;1;0;0'}
          keyTimes={`0;${t(from)};${t(from + 0.015)};${t(to)};${t(to + 0.015)};1`} />
      )}
    </g>
  );
}

// A cube that makes one trip along a lane at a given moment of the loop, then is gone.
function Runner({ path, start, dur, tone }: { path: string; start: number; dur: number; tone: 'event' | 'threat' }) {
  const a = frac(start), b = frac(start + dur);
  return (
    <Timed from={a} to={b - 0.01} reduced={false}>
      <g>
        <Cube tone={tone} />
        <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" calcMode="linear"
          keyPoints="0;0;1;1" keyTimes={`0;${a.toFixed(4)};${b.toFixed(4)};1`} path={path} />
      </g>
    </Timed>
  );
}

// A chip with text, floating above a point.
function Tag({ at, text, tone, width, dx = 0, dy = 0 }: { at: [number, number]; text: string; tone: 'threat' | 'ai' | 'plain'; width: number; dx?: number; dy?: number }) {
  const x = at[0] + dx - width / 2;
  const y = at[1] + dy - 26;
  return (
    <g className={`iso-tag iso-tag--${tone}`} transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
      <rect width={width} height={21} rx={10.5} />
      <text x={width / 2} y={14.2} textAnchor="middle">{text}</text>
    </g>
  );
}

// The step indicator under the scene: one cell per beat, its line fills while the beat plays.
const STEPS = ['1 Events arrive', '2 A rule fires', '3 One incident', '4 AI shows its work'];
const STEP_X = (i: number) => 12 + i * 113;
const STEP_W = 105;
const STEP_Y = 324;

// The risk ring on the incident card: radius 15, so a full turn is 94.2 long.
const RING = 94.2;
const CARD = { x: 318, y: 234, w: 134, h: 58 };
const RING_C: [number, number] = [CARD.x + 26, CARD.y + CARD.h / 2];

// The AI panel hovers above the lens.
const PANEL = { x: 143, y: 22, w: 174, h: 68 };

// Moments of the loop (seconds), grouped by beat so the story reads top to bottom.
const AUTH_FAILURES = [0.3, 0.75, 1.2, 1.65, 2.1];        // beat 1: five failed logins
const OTHER_THREATS = [{ from: 1, at: 2.6 }, { from: 2, at: 3.4 }]; // beat 1: permission change, export
const ALERTS = [{ at: 4.4, dur: 1.2 }, { at: 8.6, dur: 1.0 }, { at: 9.5, dur: 1.0 }, { at: 9.7, dur: 1.0 }]; // beats 2 and 3

export function IsoScene() {
  const reduced = usePrefersReducedMotion();
  const authC = centre(SERVICES[0]!, SERVICE_SIZE);
  const lane0 = lane(authC, LOG_C);
  const f = (n: number) => n.toFixed(4);
  const b = (i: number) => frac(BEAT[i]!); // where beat i starts, as a fraction of the loop

  return (
    <svg viewBox="0 18 460 340" className="iso-scene h-auto w-full" role="img"
      aria-label="Illustration of how TraceIQ works, in four steps. One: services send events into the audit log, including five failed logins. Two: a rule fires and an alert goes to the security team. Three: related alerts join one incident whose risk score climbs to 95. Four: the AI investigator shows its plan, the events it read, and that all five findings are backed by events.">

      {/* The floor: a thin slab with a faint grid */}
      <polygon className="iso-floor-side" points={pts(P(0, FLOOR), P(FLOOR, FLOOR), P(FLOOR, FLOOR, -0.4), P(0, FLOOR, -0.4))} />
      <polygon className="iso-floor-side iso-floor-side--right" points={pts(P(FLOOR, 0), P(FLOOR, FLOOR), P(FLOOR, FLOOR, -0.4), P(FLOOR, 0, -0.4))} />
      <polygon className="iso-floor" points={pts(P(0, 0), P(FLOOR, 0), P(FLOOR, FLOOR), P(0, FLOOR))} />
      {Array.from({ length: FLOOR - 1 }, (_, i) => i + 1).map(i => (
        <g key={i} className="iso-grid">
          <line x1={P(i, 0)[0]} y1={P(i, 0)[1]} x2={P(i, FLOOR)[0]} y2={P(i, FLOOR)[1]} />
          <line x1={P(0, i)[0]} y1={P(0, i)[1]} x2={P(FLOOR, i)[0]} y2={P(FLOOR, i)[1]} />
        </g>
      ))}

      {/* Lanes from each service into the log, and from the log to the team */}
      {SERVICES.map(s => {
        const [x1, y1] = centre(s, SERVICE_SIZE);
        return <line key={s.label} className="iso-lane" x1={x1} y1={y1} x2={LOG_C[0]} y2={LOG_C[1]} />;
      })}
      <line className="iso-lane iso-lane--alert" x1={LOG_C[0]} y1={LOG_C[1]} x2={TEAM_C[0]} y2={TEAM_C[1]} />

      {/* Event cubes. Drawn before the blocks, so they come out of a service and disappear into the log. */}
      {!reduced && TRAFFIC.flatMap(({ from, dur }) => [0, 0.5].map(offset => (
        <g key={`${from}-${offset}`}>
          <Cube tone="event" />
          <animateMotion dur={`${dur}s`} begin={`${(offset * dur).toFixed(2)}s`} repeatCount="indefinite"
            path={lane(centre(SERVICES[from]!, SERVICE_SIZE), LOG_C)} />
        </g>
      )))}

      {/* Beat 1: the attack's events (red) arrive among the normal ones */}
      {!reduced && AUTH_FAILURES.map(at => <Runner key={at} path={lane0} start={at} dur={1} tone="threat" />)}
      {!reduced && OTHER_THREATS.map(({ from, at }) => (
        <Runner key={at} path={lane(centre(SERVICES[from]!, SERVICE_SIZE), LOG_C)} start={at} dur={1} tone="threat" />
      ))}

      {/* Beats 2 and 3: alerts travel from the log to the security team */}
      {!reduced && ALERTS.map(({ at, dur }) => <Runner key={at} path={lane(LOG_C, TEAM_C)} start={at} dur={dur} tone="threat" />)}

      {/* Blocks, back to front so nearer ones overlap farther ones */}
      <Box {...SERVICES[0]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />
      <Box {...SERVICES[1]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />

      {/* The audit log: three floating slabs, the top one solid violet */}
      {SLABS.map((slab, i) => (
        <Box key={i} {...LOG} z={slab.z} h={slab.h} variant={i === SLABS.length - 1 ? 'slab-top' : 'slab'} />
      ))}

      <Box {...SERVICES[2]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />
      <Box {...TEAM} />

      {/* The lens floats above the log and gently bobs. It turns red while a rule is firing (beats 2 and 3). */}
      <g>
        {!reduced && (
          <animateTransform attributeName="transform" type="translate" dur="3.2s" repeatCount="indefinite"
            values="0 0; 0 -5; 0 0" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
        )}
        <line className="iso-lens-stem" x1={LENS_C[0]} y1={LENS_C[1] + LENS_RY} x2={LOG_C[0]} y2={P(LOG.x + LOG.w / 2, LOG.y + LOG.d / 2, 1.56)[1]} />
        <ellipse className="iso-lens" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY} />
        {!reduced && (
          <Timed from={b(1)} to={b(3)} reduced={false}>
            <ellipse className="iso-lens iso-lens--threat" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY} />
            <ellipse className="iso-lens-ping" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY} opacity="0">
              <animate attributeName="rx" dur={`${CYCLE}s`} repeatCount="indefinite" values={`${LENS_RX};${LENS_RX};${LENS_RX * 1.9};${LENS_RX * 1.9}`} keyTimes={`0;${f(b(1))};${f(b(1) + 0.15)};1`} />
              <animate attributeName="ry" dur={`${CYCLE}s`} repeatCount="indefinite" values={`${LENS_RY};${LENS_RY};${LENS_RY * 1.9};${LENS_RY * 1.9}`} keyTimes={`0;${f(b(1))};${f(b(1) + 0.15)};1`} />
              <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite" values="0;0;0.7;0;0" keyTimes={`0;${f(b(1))};${f(b(1) + 0.01)};${f(b(1) + 0.15)};1`} />
            </ellipse>
          </Timed>
        )}
      </g>

      {/* Labels on the blocks */}
      <Tag at={P(SERVICES[0]!.x + 0.75, SERVICES[0]!.y + 0.75, SERVICE_HEIGHT)} text="auth" tone="plain" width={46} dx={6} />
      <Tag at={P(SERVICES[1]!.x + 0.75, SERVICES[1]!.y + 0.75, SERVICE_HEIGHT)} text="identity" tone="plain" width={62} dx={-6} />
      <Tag at={P(SERVICES[2]!.x + 0.75, SERVICES[2]!.y + 0.75, 0)} text="reports" tone="plain" width={62} dy={52} />

      {/* Under the team: "#security" is replaced by the rule's name while the alert is new (beat 2) */}
      <Timed from={b(1)} to={b(2)} reduced={reduced} invert>
        <Tag at={P(TEAM.x + 0.8, TEAM.y + 0.8, 0)} text="#security" tone="plain" width={72} dy={50} />
      </Timed>
      <Timed from={b(1)} to={b(2)} reduced={reduced} shownWhenReduced={false}>
        <Tag at={P(TEAM.x + 0.8, TEAM.y + 0.8, 0)} text="⚠ Repeated failed logins" tone="threat" width={150} dy={50} />
      </Timed>

      {/* Over the lens: "TraceIQ", except while the AI panel is up (beat 4) */}
      <Timed from={b(3)} to={SHOW_UNTIL} reduced={reduced} shownWhenReduced={false} invert>
        <Tag at={LENS_C} text="TraceIQ" tone="plain" width={64} dy={-LENS_RY - 6} />
      </Timed>

      {/* Beat 3: the incident card, with a risk ring that climbs 35 → 70 → 95 */}
      <Timed from={b(2)} to={SHOW_UNTIL} reduced={reduced}>
        <line className="iso-leader" x1={P(TEAM.x + TEAM.w, TEAM.y, TEAM.h)[0]} y1={P(TEAM.x + TEAM.w, TEAM.y, TEAM.h)[1]} x2={CARD.x} y2={CARD.y + 14} />
        <g className="iso-card iso-card--threat">
          <rect className="iso-card-bg" x={CARD.x} y={CARD.y} width={CARD.w} height={CARD.h} rx={10} />
          <circle className="iso-risk-track" cx={RING_C[0]} cy={RING_C[1]} r={15} />
          <circle className="iso-risk-arc" cx={RING_C[0]} cy={RING_C[1]} r={15} transform={`rotate(-90 ${RING_C[0]} ${RING_C[1]})`}
            strokeDasharray={reduced ? `${RING * 0.95} ${RING}` : `0 ${RING}`}>
            {!reduced && (
              <animate attributeName="stroke-dasharray" dur={`${CYCLE}s`} repeatCount="indefinite"
                keyTimes={`0;${f(b(2))};${f(b(2) + 0.03)};${f(b(2) + 0.08)};${f(b(2) + 0.11)};${f(b(2) + 0.15)};${f(b(2) + 0.18)};1`}
                values={[0, 0, 0.35, 0.35, 0.7, 0.7, 0.95, 0.95].map(p => `${(RING * p).toFixed(1)} ${RING}`).join(';')} />
            )}
          </circle>
          {/* The number and the line under the title change together, as alerts join the incident */}
          {[
            { num: '35', sub: '1 alert', sev: 'High', from: b(2), to: b(2) + 0.08 },
            { num: '70', sub: '2 alerts', sev: 'High', from: b(2) + 0.08, to: b(2) + 0.15 },
            { num: '95', sub: '4 alerts', sev: 'Critical', from: b(2) + 0.15, to: SHOW_UNTIL },
          ].map(({ num, sub, sev, from, to }, i, all) => (
            <Timed key={num} from={from} to={to} reduced={reduced} shownWhenReduced={i === all.length - 1}>
              <text className="iso-risk-num" x={RING_C[0]} y={RING_C[1] + 4}>{num}</text>
              <text x={CARD.x + 52} y={CARD.y + 35}>{sub}</text>
              <text className="iso-card-sev" x={CARD.x + 52} y={CARD.y + 48}>{sev}</text>
            </Timed>
          ))}
          <text className="iso-card-title" x={CARD.x + 52} y={CARD.y + 21}>INC-0042</text>
        </g>
      </Timed>

      {/* Beat 4: the AI investigator shows its work, one row at a time */}
      <Timed from={b(3)} to={SHOW_UNTIL} reduced={reduced}>
        <g className="iso-card iso-card--ai">
          <rect className="iso-card-bg" x={PANEL.x} y={PANEL.y} width={PANEL.w} height={PANEL.h} rx={10} />
          <text className="iso-card-accent iso-card-title" x={PANEL.x + 12} y={PANEL.y + 18}>✦ AI investigator</text>
          {[
            { text: 'Plan · 3 steps', at: 12.3, ok: false },
            { text: 'Read 11 events', at: 13.1, ok: false },
            { text: '5 of 5 findings checked', at: 13.9, ok: true },
          ].map(({ text, at, ok }, i) => (
            <Timed key={text} from={frac(at)} to={SHOW_UNTIL} reduced={reduced}>
              <text className={ok ? 'iso-card-ok' : undefined} x={PANEL.x + 12} y={PANEL.y + 34 + i * 13}>{ok ? '✓ ' : '· '}{text}</text>
            </Timed>
          ))}
        </g>
      </Timed>

      {/* Step indicator: the line under each name fills while its beat plays */}
      {STEPS.map((label, i) => {
        const start = b(i);
        const end = i === STEPS.length - 1 ? 1 : b(i + 1);
        const x = STEP_X(i);
        return (
          <g key={label}>
            <rect className="iso-step-track" x={x} y={STEP_Y} width={STEP_W} height={2.5} rx={1.25} />
            <rect className="iso-step-fill" x={x} y={STEP_Y} height={2.5} rx={1.25} width={reduced ? STEP_W : 0}>
              {!reduced && (
                <animate attributeName="width" dur={`${CYCLE}s`} repeatCount="indefinite"
                  values={`0;0;${STEP_W};${STEP_W}`} keyTimes={`0;${f(start)};${f(end)};1`} />
              )}
            </rect>
            <Timed from={start} to={Math.min(end, SHOW_UNTIL)} reduced={reduced} shownWhenReduced={i !== STEPS.length - 1} invert>
              <text className="iso-step-text" x={x} y={STEP_Y + 19}>{label}</text>
            </Timed>
            <Timed from={start} to={Math.min(end, SHOW_UNTIL)} reduced={reduced} shownWhenReduced={i === STEPS.length - 1}>
              <text className="iso-step-text iso-step-text--on" x={x} y={STEP_Y + 19}>{label}</text>
            </Timed>
          </g>
        );
      })}
    </svg>
  );
}
