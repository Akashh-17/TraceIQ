import { usePrefersReducedMotion } from '@/lib/motion';

/*
 * A small isometric world beside the hero headline, running continuously.
 *
 * The TraceIQ logo, built as a place: the core is a stack of thin slabs (the audit log)
 * with a lens ring floating above it. The company's services send events (violet cubes)
 * into the log. Every few seconds a suspicious login (a red cube) arrives: the lens turns
 * red, an alert travels to the security team, and the AI's explanation appears.
 *
 * Plain SVG animation (SMIL), so it needs no library and keeps running without React.
 * Colours come from the theme (see .iso-* in index.css), so it works in light mode too.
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
  { label: 'payments', x: 0.6, y: 4.0 },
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

// The threat story repeats every CYCLE seconds; the parts are timed as fractions of it.
const CYCLE = 7;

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

export function IsoScene() {
  const reduced = usePrefersReducedMotion();
  const authC = centre(SERVICES[0]!, SERVICE_SIZE);

  // Opacity that switches on between two fractions of the cycle (or off, for hiddenBetween).
  const visibleBetween = (on: number, off: number) => (
    <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite"
      values="0;0;1;1;0;0" keyTimes={`0;${on};${on + 0.02};${off};${off + 0.02};1`} />
  );
  const hiddenBetween = (on: number, off: number) => (
    <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite"
      values="1;1;0;0;1;1" keyTimes={`0;${on};${on + 0.02};${off};${off + 0.02};1`} />
  );

  return (
    <svg viewBox="0 26 460 312" className="iso-scene h-auto w-full" role="img"
      aria-label="Illustration: services send events into TraceIQ's log; a suspicious one turns the lens red, raises an alert for the security team, and the AI explains it">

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

      {/* The suspicious login: auth → log (0–30% of the cycle) */}
      {!reduced && (
        <g opacity="0">
          <Cube tone="threat" />
          <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" calcMode="linear"
            keyPoints="0;1;1" keyTimes="0;0.3;1" path={lane(authC, LOG_C)} />
          {visibleBetween(0.001, 0.29)}
        </g>
      )}

      {/* …and the alert it causes: log → team (34–56%) */}
      {!reduced && (
        <g opacity="0">
          <Cube tone="threat" />
          <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" calcMode="linear"
            keyPoints="0;0;1;1" keyTimes="0;0.34;0.56;1" path={lane(LOG_C, TEAM_C)} />
          {visibleBetween(0.34, 0.55)}
        </g>
      )}

      {/* Blocks, back to front so nearer ones overlap farther ones */}
      <Box {...SERVICES[0]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />
      <Box {...SERVICES[1]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />

      {/* The audit log: three floating slabs, the top one solid violet */}
      {SLABS.map((slab, i) => (
        <Box key={i} {...LOG} z={slab.z} h={slab.h} variant={i === SLABS.length - 1 ? 'slab-top' : 'slab'} />
      ))}

      <Box {...SERVICES[2]!} w={SERVICE_SIZE} d={SERVICE_SIZE} h={SERVICE_HEIGHT} />
      <Box {...TEAM} />

      {/* The lens, floating above the log and gently bobbing. It turns red when the threat arrives (30–50%). */}
      <g>
        {!reduced && (
          <animateTransform attributeName="transform" type="translate" dur="3.2s" repeatCount="indefinite"
            values="0 0; 0 -5; 0 0" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
        )}
        <line className="iso-lens-stem" x1={LENS_C[0]} y1={LENS_C[1] + LENS_RY} x2={LOG_C[0]} y2={P(LOG.x + LOG.w / 2, LOG.y + LOG.d / 2, 1.56)[1]} />
        <ellipse className="iso-lens" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY} />
        {!reduced && (
          <g opacity="0">
            <ellipse className="iso-lens iso-lens--threat" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY} />
            <ellipse className="iso-lens-ping" cx={LENS_C[0]} cy={LENS_C[1]} rx={LENS_RX} ry={LENS_RY}>
              <animate attributeName="rx" dur={`${CYCLE}s`} repeatCount="indefinite" values={`${LENS_RX};${LENS_RX};${LENS_RX * 1.9};${LENS_RX * 1.9}`} keyTimes="0;0.3;0.46;1" />
              <animate attributeName="ry" dur={`${CYCLE}s`} repeatCount="indefinite" values={`${LENS_RY};${LENS_RY};${LENS_RY * 1.9};${LENS_RY * 1.9}`} keyTimes="0;0.3;0.46;1" />
            </ellipse>
            {visibleBetween(0.3, 0.5)}
          </g>
        )}
      </g>

      {/* Labels */}
      <Tag at={P(SERVICES[0]!.x + 0.75, SERVICES[0]!.y + 0.75, SERVICE_HEIGHT)} text="auth" tone="plain" width={46} dx={6} />
      <Tag at={P(SERVICES[1]!.x + 0.75, SERVICES[1]!.y + 0.75, SERVICE_HEIGHT)} text="payments" tone="plain" width={72} dx={-6} />
      <Tag at={P(SERVICES[2]!.x + 0.75, SERVICES[2]!.y + 0.75, 0)} text="reports" tone="plain" width={62} dy={52} />

      {/* Captions swap with the normal labels in the same spot:
          under the team, "#security" becomes the alert (56–92% of the cycle);
          over the lens, "TraceIQ" becomes the AI's explanation (62–95%). */}
      <g opacity={reduced ? 0 : 1}>
        <Tag at={P(TEAM.x + 0.8, TEAM.y + 0.8, 0)} text="#security" tone="plain" width={72} dy={50} />
        {!reduced && hiddenBetween(0.56, 0.92)}
      </g>
      <g opacity={reduced ? 1 : 0}>
        <Tag at={P(TEAM.x + 0.8, TEAM.y + 0.8, 0)} text="⚠ 5 failed logins" tone="threat" width={116} dy={50} />
        {!reduced && visibleBetween(0.56, 0.92)}
      </g>
      <g opacity={reduced ? 0 : 1}>
        <Tag at={LENS_C} text="TraceIQ" tone="plain" width={64} dy={-LENS_RY - 6} />
        {!reduced && hiddenBetween(0.62, 0.95)}
      </g>
      <g opacity={reduced ? 1 : 0}>
        <Tag at={LENS_C} text="✦ AI explained it" tone="ai" width={112} dy={-LENS_RY - 6} />
        {!reduced && visibleBetween(0.62, 0.95)}
      </g>
    </svg>
  );
}
