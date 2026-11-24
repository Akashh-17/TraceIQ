import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { useOnScreen, usePrefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

/*
 * The landing page's hero: TraceIQ's whole pipeline, playing out as a story.
 * Services send events → they land in the audit log → the brute-force rule's
 * 10-minute window fills up → an alert fires → the AI explains it. Then it loops.
 *
 * It only runs while on screen, and shows the finished story (no movement) to
 * visitors who prefer reduced motion.
 */

const SERVICES = ['AUTH_SERVICE', 'PAYMENTS_SERVICE', 'REPORTING_SERVICE', 'IDENTITY_SERVICE'];

interface ScriptEvent {
  service: number; // index into SERVICES
  actor: string;
  action: string;
  failedLogin?: boolean; // counts towards the brute-force rule
}

const SCRIPT: ScriptEvent[] = [
  { service: 1, actor: 'priya.sharma', action: 'TRANSACTION_APPROVED' },
  { service: 2, actor: 'alex.shah', action: 'REPORT_GENERATED' },
  { service: 0, actor: 'neha.bhat', action: 'LOGIN_FAILED', failedLogin: true },
  { service: 3, actor: 'omar.khan', action: 'PERMISSION_CHANGED' },
  { service: 0, actor: 'neha.bhat', action: 'LOGIN_FAILED', failedLogin: true },
  { service: 1, actor: 'rahul.iyer', action: 'REFUND_ISSUED' },
  { service: 0, actor: 'neha.bhat', action: 'LOGIN_FAILED', failedLogin: true },
  { service: 0, actor: 'neha.bhat', action: 'LOGIN_FAILED', failedLogin: true },
  { service: 0, actor: 'neha.bhat', action: 'LOGIN_FAILED', failedLogin: true },
];

const THRESHOLD = 5;
const VISIBLE_ROWS = 6;
const AI_TEXT =
  '5 failed logins in 4 minutes from 203.0.113.45 — an address neha has never used — sent by an automated script. ' +
  'Likely password guessing. Reset her password and block the IP.';

type Phase = 'stream' | 'alert' | 'explain';
interface State {
  emitted: number; // how many script events have arrived so far
  phase: Phase;
  typed: number;   // characters of the AI explanation shown so far
}

const START: State = { emitted: 0, phase: 'stream', typed: 0 };
const FINISHED: State = { emitted: SCRIPT.length, phase: 'explain', typed: AI_TEXT.length };

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour12: false });

export function TraceConsole() {
  const reduced = usePrefersReducedMotion();
  const [ref, onScreen] = useOnScreen<HTMLDivElement>();
  const [state, setState] = useState<State>(START);
  const times = useRef<Date[]>([]);

  // The story's timeline: each state decides how long to wait and what comes next.
  useEffect(() => {
    if (reduced || !onScreen) return;

    let delay: number;
    let next: () => State;

    if (state.phase === 'stream' && state.emitted < SCRIPT.length) {
      delay = state.emitted === 0 ? 500 : 900;
      next = () => {
        times.current[state.emitted] = new Date();
        return { ...state, emitted: state.emitted + 1 };
      };
    } else if (state.phase === 'stream') {
      delay = 600;
      next = () => ({ ...state, phase: 'alert' });
    } else if (state.phase === 'alert') {
      delay = 1100;
      next = () => ({ ...state, phase: 'explain' });
    } else if (state.typed < AI_TEXT.length) {
      delay = 18;
      next = () => ({ ...state, typed: Math.min(AI_TEXT.length, state.typed + 3) });
    } else {
      delay = 5500; // let people read it, then start over
      next = () => {
        times.current = [];
        return START;
      };
    }

    const timer = setTimeout(() => setState(next()), delay);
    return () => clearTimeout(timer);
  }, [state, reduced, onScreen]);

  const view = reduced ? FINISHED : state;
  const now = new Date();
  const timeOf = (i: number) => clock(times.current[i] ?? new Date(now.getTime() - (SCRIPT.length - i) * 31_000));

  const rows = SCRIPT.slice(0, view.emitted).map((e, i) => ({ ...e, i })).reverse().slice(0, VISIBLE_ROWS);
  const failures = SCRIPT.slice(0, view.emitted).filter(e => e.failedLogin).length;
  const lastService = view.emitted > 0 ? SCRIPT[view.emitted - 1]!.service : -1;
  const alerted = view.phase !== 'stream';

  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-[18px] border border-border bg-surface/80 text-left shadow-[var(--shadow-card)] backdrop-blur-xl"
      aria-label="Animated example: events flow into TraceIQ, five failed logins raise an alert, and the AI explains it"
      role="img"
    >
      {/* Window bar */}
      <div className="flex h-11 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2 font-mono text-[12px] text-muted">
          <span className="relative flex h-2 w-2">
            {!reduced && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-status-resolved opacity-60" />}
            <span className="relative inline-flex h-2 w-2 rounded-full bg-status-resolved" />
          </span>
          finstack.com · live
        </div>
        <span className="font-mono text-[12px] text-muted">TraceIQ</span>
      </div>

      <div className="grid md:grid-cols-[1fr_300px] lg:grid-cols-[210px_1fr_320px]">
        {/* 1. The company's services, each with a line into TraceIQ */}
        <div className="hidden flex-col justify-center gap-3 border-r border-border p-4 lg:flex">
          <p className="kicker mb-1">Your services</p>
          {SERVICES.map((name, s) => (
            <div key={name} className="relative flex items-center">
              <span
                className={cn(
                  'z-[1] flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[11px] transition-colors duration-300',
                  lastService === s && !alerted ? 'border-accent/50 text-primary' : 'border-border text-secondary',
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', lastService === s && !alerted ? 'bg-accent' : 'bg-muted/50')} />
                {name.replace('_SERVICE', '')}
              </span>
              {/* The connector, with a pulse travelling along it when this service sends an event */}
              <span className="relative ml-2 h-px flex-1 bg-border">
                {lastService === s && !reduced && view.phase === 'stream' && (
                  <span key={view.emitted} className="trace-pulse absolute -top-[2.5px] left-0 h-1.5 w-1.5 rounded-full bg-accent" />
                )}
              </span>
            </div>
          ))}
        </div>

        {/* 2. The audit log, newest first */}
        <div className="min-w-0 border-b border-border p-4 md:border-b-0 md:border-r">
          <p className="kicker mb-3">Audit log</p>
          <div className="flex min-h-[204px] flex-col gap-1 font-mono text-[12px]">
            {rows.map(row => (
              <div
                key={row.i}
                className={cn(
                  'grid grid-cols-[64px_1fr] items-center gap-3 rounded-md px-2 py-1.5 sm:grid-cols-[64px_minmax(0,1fr)_minmax(0,1.1fr)]',
                  row.i === view.emitted - 1 && view.phase === 'stream' && !reduced && 'trace-row-new',
                )}
              >
                <span className="text-muted">{timeOf(row.i)}</span>
                <span className="hidden truncate text-code sm:block">{row.actor}@finstack.com</span>
                <span className={cn('truncate', row.failedLogin ? 'text-sev-high' : 'text-secondary')}>{row.action}</span>
              </div>
            ))}
            {rows.length === 0 && <p className="px-2 py-1.5 text-muted">Waiting for events…</p>}
          </div>
        </div>

        {/* 3. Detection, then the AI's explanation */}
        <div className="flex flex-col gap-3 p-4">
          <p className="kicker">Detection</p>

          <div className="rounded-lg border border-border p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] text-primary">Failed logins · neha.bhat</span>
              <span className={cn('font-mono text-[12px]', failures >= THRESHOLD ? 'text-sev-high' : 'text-muted')}>
                {failures}/{THRESHOLD} in 10 min
              </span>
            </div>
            <div className="mt-2.5 flex gap-1" aria-hidden="true">
              {Array.from({ length: THRESHOLD }, (_, k) => (
                <span
                  key={k}
                  className={cn('h-1.5 flex-1 rounded-full transition-colors duration-500', k < failures ? 'bg-sev-high' : 'bg-border')}
                />
              ))}
            </div>
          </div>

          {alerted && (
            <div className={cn('rounded-lg border border-sev-high/30 bg-sev-high/[0.07] p-3', !reduced && 'trace-pop')}>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-sev-high" aria-hidden="true" />
                <span className="rounded bg-sev-high/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sev-high">HIGH</span>
                <span className="truncate font-mono text-[11.5px] text-primary">MULTIPLE_FAILED_LOGINS</span>
              </div>
              <p className="mt-1.5 text-[12.5px] text-secondary">Alert raised · posted to #security</p>
            </div>
          )}

          {view.phase === 'explain' && (
            <div className={cn('rounded-lg border border-accent/30 bg-accent/[0.06] p-3', !reduced && 'trace-pop')}>
              <div className="flex items-center gap-2 text-[12px] font-medium text-accent">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI investigator
              </div>
              <p className="mt-1.5 min-h-[80px] text-[12.5px] leading-relaxed text-secondary">
                {AI_TEXT.slice(0, view.typed)}
                {view.typed < AI_TEXT.length && <span className="trace-caret" aria-hidden="true" />}
              </p>
            </div>
          )}

          {!alerted && (
            <p className="text-[12.5px] leading-relaxed text-muted">
              Every event is checked as it arrives. Five failed logins in ten minutes is an alert.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
