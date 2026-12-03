import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { incidentsApi, type Activity, type IncidentDetail } from '../../api/incidents.api';
import { validationMessages } from '../../api/rules.api';
import { button, buttonSmall, card, field } from '../ui/styles';
import { describeActivity } from '@/lib/incidents';
import { cn } from '@/lib/utils';

// The case's trail: what happened and what analysts said, oldest first, like a comment thread.
// Notes are shown as speech; everything else (opened, assigned, resolved…) is a quiet line.
export function CaseTrail({
  incident, canWrite, onChanged,
}: {
  incident: IncidentDetail;
  canWrite: boolean;
  onChanged: (updated: IncidentDetail) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titles = new Map(incident.alerts.map(a => [a.ruleKey, a.ruleTitle]));
  const ruleTitle = (key: string) => titles.get(key) ?? key;

  const add = useMutation({
    mutationFn: () => incidentsApi.addNote(incident.id, text.trim()),
    onSuccess: updated => { setText(''); setError(null); onChanged(updated); },
    onError: e => setError(validationMessages(e)[0] ?? 'Could not save the note'),
  });

  return (
    <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="trail-title">
      <h2 id="trail-title" className="text-[15px] font-semibold text-primary">Case notes &amp; history</h2>

      <ol className="mt-4 flex flex-col gap-3">
        {incident.activity.map(a => <TrailItem key={a.id} activity={a} text={describeActivity(a, ruleTitle)} />)}
      </ol>

      {canWrite ? (
        <form
          className="mt-5 border-t border-border pt-4"
          onSubmit={e => { e.preventDefault(); if (text.trim()) add.mutate(); }}
        >
          <label htmlFor="case-note" className="sr-only">Add a note</label>
          <textarea
            id="case-note" value={text} maxLength={2000} rows={3}
            onChange={e => setText(e.target.value)}
            placeholder="What did you find? Who did you talk to?"
            className={cn(field, 'h-auto resize-y py-2.5 leading-relaxed')}
          />
          {error && <p role="alert" className="mt-2 text-[13px] text-sev-high">{error}</p>}
          <div className="mt-2 flex justify-end">
            <button type="submit" disabled={!text.trim() || add.isPending} className={cn(button.secondary, buttonSmall)}>
              {add.isPending ? 'Saving…' : 'Add note'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-5 border-t border-border pt-4 text-[12.5px] text-muted">Your role can read cases but not add notes.</p>
      )}
    </section>
  );
}

function TrailItem({ activity: a, text }: { activity: Activity; text: string }) {
  const when = formatDistanceToNow(new Date(a.createdAt), { addSuffix: true });
  const who = a.userEmail ?? 'TraceIQ';

  if (a.type === 'NOTE') {
    return (
      <li className="rounded-xl border border-border bg-input px-3.5 py-3">
        <p className="text-[12px] text-muted"><span className="text-secondary">{who}</span> · {when}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-primary">{a.data?.body}</p>
      </li>
    );
  }
  return (
    <li className="flex items-baseline gap-2.5 text-[13px]">
      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-border-strong" aria-hidden="true" />
      <span className="min-w-0 text-secondary">
        {text}
        <span className="text-muted"> · {a.userEmail ? `${who}, ` : ''}{when}</span>
      </span>
    </li>
  );
}
