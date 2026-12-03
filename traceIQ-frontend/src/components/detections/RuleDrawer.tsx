import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Loader2, Plus, X } from 'lucide-react';
import { rulesApi, TACTICS, validationMessages, type BacktestResult, type ConditionOp, type Rule } from '../../api/rules.api';
import { BacktestPanel } from './BacktestPanel';
import { draftToBody, emptyDraft, ruleToDraft, type Draft, type FilterDraft, type RuleType } from './ruleDraft';
import { OP_LABEL } from '@/lib/rules';
import { roleLabel } from '@/lib/permissions';
import { button, field, fieldLabel } from '../ui/styles';
import { cn } from '@/lib/utils';

/*
 * Create or edit a rule, and test it on past events before saving.
 * Open it with `key` set to the rule's id, so each rule gets fresh form state.
 */

const ROLES = ['TENANT_ADMIN', 'SUPER_ADMIN', 'AUDITOR', 'ANALYST', 'VIEWER'];
const OPS = Object.keys(OP_LABEL) as ConditionOp[];

const TYPES: { id: RuleType; title: string; hint: string }[] = [
  { id: 'single', title: 'One event', hint: 'A single event matches, e.g. a very large export.' },
  { id: 'threshold', title: 'Many in a window', hint: 'N matching events by one person, e.g. 5 failed logins in 10 minutes.' },
  { id: 'sequence', title: 'One thing, then another', hint: 'e.g. failed logins, then a successful one.' },
];

function Heading({ children }: { children: string }) {
  return <h3 className="mb-3 text-[13px] font-medium text-muted">{children}</h3>;
}

// Which events a rule looks at.
function FilterFields({ value, onChange, actionsLabel }: { value: FilterDraft; onChange: (next: FilterDraft) => void; actionsLabel: string }) {
  const set = (patch: Partial<FilterDraft>) => onChange({ ...value, ...patch });
  const hasMore = !!(value.resourceType || value.sourceService || value.excludeActors || value.conditions.length);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <label className={fieldLabel}>{actionsLabel}</label>
        <input
          className={cn(field, 'font-mono')}
          value={value.actions}
          onChange={e => set({ actions: e.target.value })}
          placeholder="LOGIN_FAILED, LOGIN_SUCCESS"
          spellCheck={false}
        />
        <p className="mt-1.5 text-[12.5px] text-muted">The action codes your services send. Separate several with commas.</p>
      </div>

      <details open={hasMore} className="group rounded-lg border border-border-muted">
        <summary className="cursor-pointer select-none px-3 py-2 text-[13px] text-secondary hover:text-primary">More filters</summary>
        <div className="flex flex-col gap-3 border-t border-border-muted p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={fieldLabel}>Resource type</label>
              <input className={field} value={value.resourceType} onChange={e => set({ resourceType: e.target.value })} placeholder="report" />
            </div>
            <div>
              <label className={fieldLabel}>Service</label>
              <input className={field} value={value.sourceService} onChange={e => set({ sourceService: e.target.value })} placeholder="REPORTING_SERVICE" />
            </div>
          </div>

          <div>
            <label className={fieldLabel}>Only when the event’s details match</label>
            <div className="flex flex-col gap-2">
              {value.conditions.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                  <input
                    className={cn(field, 'font-mono')} aria-label="Detail name" placeholder="recordsCount" spellCheck={false}
                    value={c.field}
                    onChange={e => set({ conditions: value.conditions.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)) })}
                  />
                  <select
                    className={cn(field, 'w-auto pr-8')} aria-label="Comparison"
                    value={c.op}
                    onChange={e => set({ conditions: value.conditions.map((x, j) => (j === i ? { ...x, op: e.target.value as ConditionOp } : x)) })}
                  >
                    {OPS.map(op => <option key={op} value={op}>{OP_LABEL[op]}</option>)}
                  </select>
                  <input
                    className={field} aria-label="Value" placeholder={c.op === 'in' ? 'a, b, c' : '1000'}
                    value={c.value}
                    onChange={e => set({ conditions: value.conditions.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}
                  />
                  <button
                    type="button" aria-label="Remove this condition"
                    onClick={() => set({ conditions: value.conditions.filter((_, j) => j !== i) })}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => set({ conditions: [...value.conditions, { field: '', op: 'gt', value: '' }] })}
                className="inline-flex w-fit items-center gap-1.5 text-[13px] text-accent hover:underline"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a condition
              </button>
            </div>
          </div>

          <div>
            <label className={fieldLabel}>Ignore these people</label>
            <input
              className={cn(field, 'font-mono')} value={value.excludeActors} spellCheck={false}
              onChange={e => set({ excludeActors: e.target.value })}
              placeholder="svc-reports@acme.com"
            />
            <p className="mt-1.5 text-[12.5px] text-muted">For service accounts and scheduled jobs that do this on purpose.</p>
          </div>
        </div>
      </details>
    </div>
  );
}

export function RuleDrawer({ rule, autoBacktest = false, onClose }: { rule: Rule | null; autoBacktest?: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => (rule ? ruleToDraft(rule) : emptyDraft()));
  const [days, setDays] = useState(30);
  const [errors, setErrors] = useState<string[]>([]);
  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = useMutation({
    mutationFn: () => {
      const body = draftToBody(draft);
      return rule ? rulesApi.update(rule.id, body) : rulesApi.create(body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rules'] }); onClose(); },
    onError: err => setErrors(validationMessages(err)),
  });

  // The backtest is plain local state, not a mutation: it can start the moment the drawer
  // opens, and a mutation started from a mount effect loses its result in React's dev
  // StrictMode (the observer is unsubscribed and resubscribed in between).
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const runTest = async () => {
    const body = draftToBody(draft);
    setTesting(true);
    setErrors([]);
    try {
      setResult(await rulesApi.backtest({ days, draft: { title: body.title || 'Draft rule', severity: body.severity, definition: body.definition } }));
    } catch (err) {
      setResult(null);
      setErrors(validationMessages(err));
    } finally {
      setTesting(false);
    }
  };

  // "Backtest" on a rule's row opens this with the test already running.
  const started = useRef(false);
  useEffect(() => {
    if (autoBacktest && !started.current) { started.current = true; void runTest(); }
    // runTest reads the form as it was when the drawer opened; it must run once, not on every keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBacktest]);

  const busy = save.isPending || testing;

  return (
    <>
      <div className="fixed inset-0 z-[209] bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog" aria-label={rule ? 'Edit rule' : 'New rule'}
        className="fixed inset-y-0 right-0 z-[210] flex w-full flex-col border-l border-border bg-surface shadow-[var(--shadow-card)] animate-blur-fade-in sm:w-[560px]"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5">
          <div>
            <p className="text-[14.5px] font-semibold text-primary">{rule ? 'Edit rule' : 'New rule'}</p>
            <p className="text-[12px] text-muted">{rule ? (rule.builtin ? 'Default rule' : 'Custom rule') : 'Describe what suspicious looks like'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-5 py-5">
          <section>
            <Heading>About</Heading>
            <div className="flex flex-col gap-3">
              <div>
                <label className={fieldLabel} htmlFor="rule-title">Name</label>
                <input id="rule-title" className={field} value={draft.title} onChange={e => set({ title: e.target.value })} placeholder="Large export outside business hours" />
              </div>
              <div>
                <label className={fieldLabel} htmlFor="rule-desc">What it catches</label>
                <textarea
                  id="rule-desc" rows={2} value={draft.description} onChange={e => set({ description: e.target.value })}
                  className={cn(field, 'h-auto py-2')} placeholder="One sentence an analyst will read on the alert."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={fieldLabel} htmlFor="rule-sev">Severity</label>
                  <select id="rule-sev" className={field} value={draft.severity} onChange={e => set({ severity: e.target.value as Draft['severity'] })}>
                    <option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
                  </select>
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="rule-tactic">Attack tactic <span className="font-normal text-muted">(MITRE ATT&CK)</span></label>
                  <select id="rule-tactic" className={field} value={draft.tactic} onChange={e => set({ tactic: e.target.value })}>
                    <option value="">None</option>
                    {TACTICS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </section>

          <section>
            <Heading>When it fires</Heading>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Kind of rule">
              {TYPES.map(t => (
                <button
                  key={t.id} type="button" role="radio" aria-checked={draft.type === t.id}
                  onClick={() => set({ type: t.id })}
                  className={cn(
                    'rounded-xl border px-3 py-2.5 text-left transition-colors',
                    draft.type === t.id ? 'border-accent/60 bg-accent/10' : 'border-border hover:bg-hover',
                  )}
                >
                  <span className={cn('block text-[13.5px] font-medium', draft.type === t.id ? 'text-accent' : 'text-primary')}>{t.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-muted">{t.hint}</span>
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-4">
              {draft.type === 'sequence' ? (
                <>
                  <div className="rounded-xl border border-border-muted p-3">
                    <p className="mb-3 text-[13px] font-medium text-primary">First, this happens…</p>
                    <FilterFields value={draft.first} onChange={first => set({ first })} actionsLabel="Actions" />
                    <div className="mt-3 flex items-center gap-2 text-[13px] text-secondary">
                      at least
                      <input type="number" min={1} className={cn(field, 'w-20')} value={draft.minCount} aria-label="How many times"
                        onChange={e => set({ minCount: e.target.valueAsNumber || 0 })} />
                      time(s)
                    </div>
                  </div>
                  <div className="rounded-xl border border-border-muted p-3">
                    <p className="mb-3 text-[13px] font-medium text-primary">…then, within the window, this:</p>
                    <FilterFields value={draft.then} onChange={then => set({ then })} actionsLabel="Actions" />
                  </div>
                </>
              ) : (
                <FilterFields value={draft.match} onChange={match => set({ match })} actionsLabel={draft.type === 'threshold' ? 'Actions to count' : 'Actions (leave empty for any)'} />
              )}

              {draft.type === 'threshold' && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-secondary">
                  Fire when one person does this at least
                  <input type="number" min={2} className={cn(field, 'w-20')} value={draft.count} aria-label="How many events"
                    onChange={e => set({ count: e.target.valueAsNumber || 0 })} />
                  times
                </div>
              )}

              {draft.type !== 'single' && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-secondary">
                  within
                  <input type="number" min={1} step="any" className={cn(field, 'w-24')} value={draft.windowMinutes} aria-label="Window in minutes"
                    onChange={e => set({ windowMinutes: e.target.valueAsNumber || 0 })} />
                  minutes
                </div>
              )}

              {draft.type === 'single' && (
                <div className="flex flex-col gap-3 rounded-xl border border-border-muted p-3">
                  <div>
                    <p className={fieldLabel}>Only for people with the role</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {ROLES.map(r => (
                        <label key={r} className="flex items-center gap-2 text-[13px] text-secondary">
                          <input
                            type="checkbox" checked={draft.actorRoles.includes(r)} className="accent-[var(--accent)]"
                            onChange={e => set({ actorRoles: e.target.checked ? [...draft.actorRoles, r] : draft.actorRoles.filter(x => x !== r) })}
                          />
                          {roleLabel(r)}
                        </label>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[12.5px] text-muted">Leave all unticked for everyone. Roles come from your team list, not from the event.</p>
                  </div>
                  <div>
                    <label className="flex items-center gap-2 text-[13px] text-secondary">
                      <input type="checkbox" checked={draft.useHours} onChange={e => set({ useHours: e.target.checked })} className="accent-[var(--accent)]" />
                      Only outside business hours (in your workspace’s time zone)
                    </label>
                    {draft.useHours && (
                      <div className="mt-2 flex items-center gap-2 text-[13px] text-secondary">
                        Business hours are
                        <select className={cn(field, 'w-auto pr-8')} aria-label="Start hour" value={draft.hoursStart} onChange={e => set({ hoursStart: Number(e.target.value) })}>
                          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                        </select>
                        to
                        <select className={cn(field, 'w-auto pr-8')} aria-label="End hour" value={draft.hoursEnd} onChange={e => set({ hoursEnd: Number(e.target.value) })}>
                          {Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{String(h + 1).padStart(2, '0')}:00</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section>
            <Heading>After an alert</Heading>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-secondary">
              Stay quiet about the same person for
              <input type="number" min={1} step="any" className={cn(field, 'w-24')} value={draft.cooldownMinutes} aria-label="Quiet period in minutes"
                onChange={e => set({ cooldownMinutes: e.target.valueAsNumber || 0 })} />
              minutes
            </div>
            <p className="mt-1.5 text-[12.5px] text-muted">So one attack raises one alert, not dozens.</p>
          </section>

          <section>
            <Heading>Try it on your history</Heading>
            <div className="flex flex-wrap items-center gap-2">
              <select className={cn(field, 'w-auto pr-8')} aria-label="Period to test" value={days} onChange={e => setDays(Number(e.target.value))}>
                <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
              </select>
              <button type="button" disabled={busy} onClick={() => void runTest()} className={button.ai}>
                {testing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FlaskConical className="h-4 w-4" aria-hidden="true" />}
                {testing ? 'Testing…' : 'Backtest'}
              </button>
            </div>
            <p className="mt-2 text-[12.5px] text-muted">Replays past events through this rule. Nothing is saved and no one is notified.</p>
            {result && !testing && <div className="mt-3"><BacktestPanel result={result} /></div>}
          </section>

        </div>

        <div className="shrink-0 border-t border-border px-5 py-3">
          {/* Pinned next to the buttons, so a mistake is visible without scrolling the form */}
          {errors.length > 0 && (
            <ul role="alert" className="mb-3 flex max-h-28 flex-col gap-1 overflow-y-auto rounded-lg bg-sev-high/10 px-3 py-2.5 text-[13px] text-sev-high">
              {errors.map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className={button.ghost}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => { setErrors([]); save.mutate(); }} className={button.primary}>
              {save.isPending ? 'Saving…' : rule ? 'Save changes' : 'Create rule'}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

