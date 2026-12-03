import { useState } from 'react';
import { ArrowRight, ChevronDown, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import type { Claim, InvestigationRun } from '../../api/investigations.api';
import { ActionBadge } from '../shared/Badges';
import { RelativeTime } from '../shared/RelativeTime';
import { RunTrace } from './RunTrace';
import { cn } from '@/lib/utils';

// An AI investigation report. The same view is used in the AI panel, on the case page and on
// the Investigations page, so a finished run reads the same wherever you meet it.
export function ReportView({ run, showHeading = true, showTrace = true }: { run: InvestigationRun; showHeading?: boolean; showTrace?: boolean }) {
  const events = new Map(run.evidence.map(e => [e.id, e]));
  const v = run.verification;
  const removed = v?.dropped.length ?? 0;

  return (
    <div>
      {showHeading && (
        <p className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-accent">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Investigation report
        </p>
      )}
      <p className="text-[14.5px] leading-relaxed text-primary">{run.summary}</p>

      {run.findings.length > 0 && (
        <>
          <p className="mt-5 text-[13px] font-medium text-muted">What it found</p>
          <ol className="mt-2 flex flex-col gap-3">
            {run.findings.map((f, i) => <Finding key={i} n={i + 1} claim={f} events={events} />)}
          </ol>
        </>
      )}

      {run.recommendations.length > 0 && (
        <>
          <p className="mt-5 text-[13px] font-medium text-muted">What to do</p>
          <ul className="mt-2 flex flex-col gap-2">
            {run.recommendations.map((r, i) => (
              <li key={i} className="flex gap-3 text-[13.5px] leading-relaxed text-secondary">
                <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* The check the report went through, and how it got there */}
      <div className="mt-5 border-t border-border-muted pt-3 text-[12.5px] text-muted">
        {v ? (
          <p className="flex items-start gap-2">
            {removed === 0
              ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-resolved" aria-hidden="true" />
              : <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sev-med" aria-hidden="true" />}
            <span>
              {v.checked === 0
                ? 'No findings to check.'
                : removed === 0
                  ? `Checked: all ${v.checked} ${v.checked === 1 ? 'finding is' : 'findings are'} backed by events in your audit log.`
                  : `Checked: ${v.kept} of ${v.checked} findings are backed by events in your audit log. ${removed} removed.`}
              {run.durationMs != null && ` Took ${Math.max(1, Math.round(run.durationMs / 1000))}s.`}
            </span>
          </p>
        ) : (
          <p>Based on {run.evidenceEventIds.length} {run.evidenceEventIds.length === 1 ? 'event' : 'events'} from your audit log.</p>
        )}

        {removed > 0 && (
          <Disclosure label={`See the ${removed} removed ${removed === 1 ? 'finding' : 'findings'}`}>
            <ul className="mt-2 flex flex-col gap-2">
              {v!.dropped.map((d, i) => (
                <li key={i} className="rounded-lg bg-hover px-3 py-2 text-[12.5px] text-secondary">
                  <span className="line-through decoration-muted/60">{d.text}</span>
                  <span className="block text-muted">Removed: {d.reason}.</span>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        {showTrace && run.steps.length > 0 && (
          <Disclosure label="How it got there">
            <RunTrace className="mt-3" plan={run.plan} steps={run.steps} />
          </Disclosure>
        )}
      </div>
    </div>
  );
}

function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline">
        {label} <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && children}
    </div>
  );
}

// One finding, with the events behind it one click away.
function Finding({ n, claim, events }: { n: number; claim: Claim; events: Map<string, InvestigationRun['evidence'][number]> }) {
  const [open, setOpen] = useState(false);
  const count = claim.evidenceEventIds.length;
  return (
    <li className="flex gap-3 text-[13.5px] leading-relaxed text-secondary">
      <span className="font-mono text-[12px] leading-[22px] text-muted">{n}</span>
      <div className="min-w-0 flex-1">
        <span>{claim.text}</span>
        {count > 0 && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => setOpen(o => !o)}
              aria-expanded={open}
              className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 align-baseline text-[11.5px] text-muted transition-colors hover:border-accent/40 hover:text-primary"
            >
              {count} {count === 1 ? 'event' : 'events'}
              <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            </button>
          </>
        )}
        {claim.absence && <span className="ml-2 text-[12px] text-muted">(nothing found)</span>}
        {open && (
          <ul className="mt-2 flex flex-col divide-y divide-border-muted rounded-lg border border-border-muted">
            {claim.evidenceEventIds.map(id => {
              const e = events.get(id);
              return (
                <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  {e ? (
                    <>
                      <ActionBadge action={e.action} />
                      <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted">{e.resourceType} {e.resourceId}</span>
                      <RelativeTime date={e.createdAt} />
                    </>
                  ) : (
                    <span className="text-[12.5px] text-muted">This event is no longer in the log.</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </li>
  );
}
