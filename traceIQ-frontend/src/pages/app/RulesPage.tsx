import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, FlaskConical, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { rulesApi, validationMessages, type LibraryRule, type Rule } from '../../api/rules.api';
import { SeverityBadge, TacticTag } from '../../components/shared/Badges';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { Loading } from '../../components/ui/Section';
import { RuleDrawer } from '../../components/detections/RuleDrawer';
import { button, buttonSmall, card } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';
import { canManageRules } from '@/lib/permissions';
import { describeRule } from '@/lib/rules';
import { cn } from '@/lib/utils';

// An on/off switch. Rules that are off stay saved but raise no alerts.
function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-elevated ring-1 ring-inset ring-border',
      )}
    >
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
    </button>
  );
}

function RuleRow({ rule, canEdit, onEdit, onBacktest }: { rule: Rule; canEdit: boolean; onEdit: () => void; onBacktest: () => void }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = useMutation({
    mutationFn: (enabled: boolean) => rulesApi.update(rule.id, { enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
    onError: err => setError(validationMessages(err)[0] ?? null),
  });
  const remove = useMutation({
    mutationFn: () => rulesApi.remove(rule.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
    onError: err => { setConfirming(false); setError(validationMessages(err)[0] ?? null); },
  });

  return (
    <li className={cn('flex flex-col gap-3 border-b border-border-muted px-5 py-4 last:border-b-0 sm:flex-row sm:items-center', !rule.enabled && 'opacity-60')}>
      {canEdit && <Switch checked={rule.enabled} disabled={toggle.isPending} onChange={v => toggle.mutate(v)} label={`${rule.enabled ? 'Switch off' : 'Switch on'} ${rule.title}`} />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[14.5px] font-medium text-primary">{rule.title}</p>
          <SeverityBadge severity={rule.severity} />
          {rule.tactic && <TacticTag tactic={rule.tactic} />}
          {rule.builtin && <span className="text-[12px] text-muted">Default</span>}
          {!rule.enabled && <span className="text-[12px] text-muted">Off</span>}
        </div>
        <p className="mt-1 text-[13px] text-secondary">{rule.description}</p>
        <p className="mt-1 truncate font-mono text-[12px] text-muted" title={describeRule(rule.definition)}>{describeRule(rule.definition)}</p>
        <p className="mt-1.5 text-[12.5px] text-muted">
          {rule.firedLast7Days > 0
            ? <>Raised <span className="text-secondary">{rule.firedLast7Days}</span> {rule.firedLast7Days === 1 ? 'alert' : 'alerts'} in the last 7 days</>
            : 'No alerts in the last 7 days'}
          {rule.lastFiredAt && <> · last <RelativeTime date={rule.lastFiredAt} /></>}
        </p>
        {error && <p role="alert" className="mt-1.5 text-[12.5px] text-sev-high">{error}</p>}
      </div>

      {canEdit && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" onClick={onBacktest} className={cn(button.ai, buttonSmall)}>
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Backtest
          </button>
          <button type="button" onClick={onEdit} className={cn(button.secondary, buttonSmall)}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </button>
          {!rule.builtin && (confirming ? (
            <>
              <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={cn(button.danger, buttonSmall)}>Delete it</button>
              <button type="button" onClick={() => setConfirming(false)} className={cn(button.ghost, buttonSmall)}>Keep</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} aria-label={`Delete ${rule.title}`} className={cn(button.ghost, buttonSmall, 'px-2')}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function Library({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['rules', 'library'], queryFn: rulesApi.library });
  const [message, setMessage] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (rule: LibraryRule) => rulesApi.addFromLibrary(rule.key),
    onSuccess: () => { setMessage(null); qc.invalidateQueries({ queryKey: ['rules'] }); },
    onError: err => setMessage(validationMessages(err)[0] ?? null),
  });

  return (
    <section className={cn(card, 'overflow-hidden')} aria-label="Rule library">
      <header className="border-b border-border-muted px-5 py-4">
        <h2 className="text-[15px] font-semibold text-primary">Rule library</h2>
        <p className="mt-1 text-[13.5px] text-secondary">Ready-made rules for common attacks. Add one, then tune it to your company.</p>
        {message && <p role="alert" className="mt-2 text-[13px] text-sev-high">{message}</p>}
      </header>
      {isLoading ? <Loading label="Loading the library…" /> : error && !data ? (
        <LoadError error={error} what="the library" onRetry={() => refetch()} />
      ) : (
        <ul>
          {(data ?? []).map(rule => (
            <li key={rule.key} className="flex flex-col gap-3 border-b border-border-muted px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[14px] font-medium text-primary">{rule.title}</p>
                  <SeverityBadge severity={rule.severity} />
                  {rule.tactic && <TacticTag tactic={rule.tactic} />}
                </div>
                <p className="mt-1 text-[13px] text-secondary">{rule.description}</p>
              </div>
              {rule.installed ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-muted"><Check className="h-4 w-4" aria-hidden="true" /> Added</span>
              ) : canEdit ? (
                <button type="button" disabled={add.isPending} onClick={() => add.mutate(rule)} className={cn(button.secondary, buttonSmall, 'shrink-0')}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type DrawerState = { rule: Rule | null; autoBacktest: boolean } | null;

export function RulesPage() {
  const canEdit = canManageRules(useAuthStore(state => state.user?.role));
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['rules'], queryFn: rulesApi.list });

  if (isLoading) return <Loading label="Loading rules…" />;
  if (error && !data) return <LoadError error={error} what="the rules" onRetry={() => refetch()} />;

  const rules = data ?? [];
  const active = rules.filter(r => r.enabled).length;

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-secondary">
          {active} of {rules.length} rules are on. Every event is checked against them as it arrives.
          {!canEdit && ' Only workspace admins can change them.'}
        </p>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowLibrary(v => !v)} aria-expanded={showLibrary} className={button.secondary}>
              <BookOpen className="h-4 w-4" aria-hidden="true" /> {showLibrary ? 'Hide library' : 'Rule library'}
            </button>
            <button type="button" onClick={() => setDrawer({ rule: null, autoBacktest: false })} className={button.primary}>
              <Plus className="h-4 w-4" aria-hidden="true" /> New rule
            </button>
          </div>
        )}
      </div>

      {showLibrary && canEdit && <Library canEdit={canEdit} />}

      {rules.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title="No rules yet" description="Add a rule from the library, or write your own." />
      ) : (
        <ul className={cn(card, 'overflow-hidden')}>
          {rules.map(rule => (
            <RuleRow
              key={rule.id} rule={rule} canEdit={canEdit}
              onEdit={() => setDrawer({ rule, autoBacktest: false })}
              onBacktest={() => setDrawer({ rule, autoBacktest: true })}
            />
          ))}
        </ul>
      )}

      {drawer && (
        <RuleDrawer
          key={`${drawer.rule?.id ?? 'new'}-${drawer.autoBacktest}`}
          rule={drawer.rule} autoBacktest={drawer.autoBacktest} onClose={() => setDrawer(null)}
        />
      )}
    </div>
  );
}
