import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Send, Trash2 } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { api } from '../../api/axios';
import { webhookApi } from '../../api/webhook.api';
import { workspaceApi } from '../../api/workspace.api';
import { Section, Notice } from '../../components/ui/Section';
import { button, buttonSmall, field, fieldLabel } from '../../components/ui/styles';
import { isAdmin as isAdminRole, roleLabel } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// Every IANA time zone the browser knows, e.g. "Asia/Kolkata".
const TIME_ZONES = Intl.supportedValuesOf('timeZone');

type Feedback = { type: 'success' | 'error'; msg: string } | null;

export function SettingsPage() {
  const qc = useQueryClient();
  const user = useAuthStore(state => state.user);
  // Webhook and time zone changes are admin-only on the API, so only admins get the controls.
  const isAdmin = isAdminRole(user?.role);

  // Same query (and cache) as the sidebar's workspace name.
  const { data: workspace } = useQuery({ queryKey: ['workspace'], queryFn: workspaceApi.get });

  // ── Password ─────────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword]         = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [saving, setSaving]     = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', msg: 'The two new passwords don’t match.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await api.post('/api/v1/auth/change-password', { currentPassword, newPassword });
      setFeedback({ type: 'success', msg: 'Password changed. Use the new one next time you sign in.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.response?.data?.message || 'Couldn’t change your password.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Webhook ──────────────────────────────────────────────────────
  const [webhookInput, setWebhookInput]       = useState('');
  const [webhookFeedback, setWebhookFeedback] = useState<Feedback>(null);

  const { data: webhookConfig } = useQuery({
    queryKey: ['webhookConfig'],
    queryFn: webhookApi.getConfig,
    enabled: isAdmin,
  });

  const saveMutation = useMutation({
    mutationFn: () => webhookApi.upsert(webhookInput),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['webhookConfig'] });
      setWebhookInput('');
      setWebhookFeedback({ type: 'success', msg: 'Saved. New alerts will be sent to this address.' });
    },
    onError: (err: any) => setWebhookFeedback({ type: 'error', msg: err.response?.data?.message || 'Couldn’t save that address.' }),
  });

  const deleteMutation = useMutation({
    mutationFn: webhookApi.delete,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['webhookConfig'] });
      setWebhookFeedback({ type: 'success', msg: 'Removed. Alerts are no longer sent anywhere.' });
    },
  });

  const testMutation = useMutation({
    mutationFn: webhookApi.sendTest,
    onSuccess: data => setWebhookFeedback({ type: 'success', msg: `Test sent. Your endpoint answered ${data.status}.` }),
    onError: (err: any) => setWebhookFeedback({ type: 'error', msg: err.response?.data?.message || 'The test didn’t get through.' }),
  });

  // ── Time zone ────────────────────────────────────────────────────
  const [timeZoneFeedback, setTimeZoneFeedback] = useState<Feedback>(null);
  const timeZoneMutation = useMutation({
    mutationFn: workspaceApi.updateTimeZone,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workspace'] });
      setTimeZoneFeedback({ type: 'success', msg: 'Time zone saved.' });
    },
    onError: (err: any) => setTimeZoneFeedback({ type: 'error', msg: err.response?.data?.message || 'Couldn’t save the time zone.' }),
  });

  return (
    <div className="flex max-w-[760px] flex-col gap-5 animate-blur-fade-in">
      <Section title="Your account">
        <div className="flex items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[16px] font-semibold uppercase text-accent" aria-hidden="true">
            {user?.email?.[0]}
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[14px] text-primary">{user?.email}</p>
            <p className="mt-0.5 text-[13px] text-muted">
              {roleLabel(user?.role)}{workspace?.name && <> at <span className="text-secondary">{workspace.name}</span></>}
            </p>
          </div>
        </div>
      </Section>

      <Section title="Password">
        <form onSubmit={handleChangePassword} className="flex max-w-sm flex-col gap-3.5">
          <label>
            <span className={fieldLabel}>Current password</span>
            <input type="password" className={field} value={currentPassword} required autoComplete="current-password"
              onChange={e => setCurrentPassword(e.target.value)} />
          </label>
          <label>
            <span className={fieldLabel}>New password</span>
            <input type="password" className={field} value={newPassword} required minLength={8} autoComplete="new-password"
              placeholder="At least 8 characters" onChange={e => setNewPassword(e.target.value)} />
          </label>
          <label>
            <span className={fieldLabel}>New password again</span>
            <input type="password" className={field} value={confirmPassword} required autoComplete="new-password"
              onChange={e => setConfirmPassword(e.target.value)} />
          </label>
          {feedback && <Notice type={feedback.type}>{feedback.msg}</Notice>}
          <button type="submit" disabled={saving} className={cn(button.primary, 'self-start')}>
            {saving ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </Section>

      {isAdmin && (
        <Section
          title="Send alerts to another tool"
          description="When an alert is raised, TraceIQ posts it to this address. Use it for Slack, PagerDuty or your own endpoint."
        >
          <div className="flex flex-col gap-3">
            {webhookConfig && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-input py-1.5 pl-3.5 pr-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-status-resolved" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-primary" title={webhookConfig.url}>{webhookConfig.url}</span>
                <button type="button" onClick={() => testMutation.mutate()} disabled={testMutation.isPending} className={cn(button.ghost, buttonSmall)}>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" /> {testMutation.isPending ? 'Sending…' : 'Send a test'}
                </button>
                <button type="button" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending} className={cn(button.ghost, buttonSmall, 'hover:text-sev-high')}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                </button>
              </div>
            )}

            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={e => { e.preventDefault(); setWebhookFeedback(null); saveMutation.mutate(); }}
            >
              <label className="flex-1">
                <span className={fieldLabel}>{webhookConfig ? 'Change the address' : 'Address'}</span>
                <input type="url" required className={cn(field, 'font-mono text-[13px]')} value={webhookInput}
                  onChange={e => setWebhookInput(e.target.value)} placeholder="https://hooks.slack.com/services/…" />
              </label>
              <button type="submit" disabled={saveMutation.isPending} className={button.secondary}>
                {saveMutation.isPending ? 'Saving…' : 'Save'}
              </button>
            </form>

            {webhookFeedback && <Notice type={webhookFeedback.type}>{webhookFeedback.msg}</Notice>}
          </div>
        </Section>
      )}

      {workspace && (
        <Section
          title="Workspace time zone"
          description="Business hours (08:00–18:59) are judged in this time zone. An admin doing anything outside them raises an after-hours alert."
        >
          <div className="flex max-w-sm flex-col gap-3">
            {isAdmin ? (
              <label>
                <span className="sr-only">Time zone</span>
                <select
                  className={cn(field, 'pr-8')}
                  value={workspace.timeZone}
                  disabled={timeZoneMutation.isPending}
                  onChange={e => { setTimeZoneFeedback(null); timeZoneMutation.mutate(e.target.value); }}
                >
                  {/* "UTC" may not be in the browser's list, so make sure the saved value is always shown */}
                  {!TIME_ZONES.includes(workspace.timeZone) && <option value={workspace.timeZone}>{workspace.timeZone}</option>}
                  {TIME_ZONES.map(tz => <option key={tz} value={tz}>{tz}</option>)}
                </select>
              </label>
            ) : (
              <p className="font-mono text-[13.5px] text-primary">{workspace.timeZone}</p>
            )}
            {timeZoneFeedback && <Notice type={timeZoneFeedback.type}>{timeZoneFeedback.msg}</Notice>}
          </div>
        </Section>
      )}
    </div>
  );
}
