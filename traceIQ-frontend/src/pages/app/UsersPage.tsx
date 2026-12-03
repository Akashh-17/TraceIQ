import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { usersApi } from '../../api/users.api';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { Section, Notice, Loading } from '../../components/ui/Section';
import { button, field, fieldLabel } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';
import { roleLabel } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// Roles a workspace admin can give, least access first, with what each one adds.
// Mirrors the backend's role map (traceIQ-backend/src/types/rbac.types.ts).
// SUPER_ADMIN is TraceIQ staff only and shown read-only.
const ROLES = [
  { value: 'VIEWER',       can: 'Sees the overview: totals and charts, no individual activity.' },
  { value: 'ANALYST',      can: 'Browses the audit log, alerts and people, and acknowledges or resolves alerts.' },
  { value: 'AUDITOR',      can: 'Browses and exports the audit log and asks the AI to investigate. Read-only for alerts.' },
  { value: 'TENANT_ADMIN', can: 'Everything: plus inviting people, changing roles and the API key.' },
];

interface Member {
  id: string;
  email: string;
  role: string;
  createdAt: string;
}

export function UsersPage() {
  const qc = useQueryClient();
  const currentUserId = useAuthStore(state => state.user?.id);

  const { data: users, isLoading: usersLoading } = useQuery<Member[]>({
    queryKey: ['users'],
    queryFn: usersApi.listUsers,
  });

  const [roleError, setRoleError] = useState<string | null>(null);
  const updateRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => usersApi.updateRole(id, role),
    onSuccess: () => {
      setRoleError(null);
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => setRoleError(err.response?.data?.message || 'Couldn’t change that role.'),
  });

  const [newEmail, setNewEmail]       = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole]         = useState('ANALYST');
  const [createFeedback, setCreateFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const createUserMutation = useMutation({
    mutationFn: () => usersApi.createUser({ email: newEmail, password: newPassword, role: newRole }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setCreateFeedback({ type: 'success', msg: `${newEmail} can now sign in with the password you set.` });
      setNewEmail('');
      setNewPassword('');
    },
    onError: (err: any) => {
      setCreateFeedback({ type: 'error', msg: err.response?.data?.message || 'Couldn’t add this person.' });
    },
  });

  return (
    <div className="flex max-w-[960px] flex-col gap-5 animate-blur-fade-in">
      <Section title="People in this workspace" description="A role change reaches the person within 15 minutes (when their sign-in refreshes), or straight away if they sign in again.">
        {usersLoading ? (
          <Loading label="Loading people…" />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-y border-border">
                  {['Email', 'Role', 'Added'].map(h => (
                    <th key={h} scope="col" className="whitespace-nowrap px-5 py-2.5 text-[12.5px] font-medium text-muted sm:px-6">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(users ?? []).map(u => (
                  <tr key={u.id} className="border-b border-border-muted last:border-b-0">
                    <td className="px-5 py-3 font-mono text-[13px] text-primary sm:px-6">
                      {u.email}
                      {u.id === currentUserId && <span className="ml-2 font-sans text-[12px] text-muted">(you)</span>}
                    </td>
                    <td className="px-5 py-3 sm:px-6">
                      {u.role === 'SUPER_ADMIN' ? (
                        <span className="text-[13px] text-muted">{roleLabel(u.role)}</span>
                      ) : (
                        <select
                          aria-label={`Role for ${u.email}`}
                          className={cn(field, 'h-8 w-auto pr-8')}
                          value={u.role}
                          onChange={e => updateRoleMutation.mutate({ id: u.id, role: e.target.value })}
                          disabled={updateRoleMutation.isPending || u.id === currentUserId}
                          title={u.id === currentUserId ? 'You can’t change your own role' : undefined}
                        >
                          {ROLES.map(r => <option key={r.value} value={r.value}>{roleLabel(r.value)}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 sm:px-6"><RelativeTime date={u.createdAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {roleError && <div className="mt-3"><Notice type="error">{roleError}</Notice></div>}
      </Section>

      <Section
        title="Add a teammate"
        description="They sign in with this email and the password you set here. Share it with them privately; they can change it in Settings."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={e => { e.preventDefault(); setCreateFeedback(null); createUserMutation.mutate(); }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_auto]">
            <label>
              <span className={fieldLabel}>Email</span>
              <input type="email" required placeholder="name@company.com" value={newEmail}
                onChange={e => setNewEmail(e.target.value)} className={field} autoComplete="off" />
            </label>
            <label>
              <span className={fieldLabel}>Starting password</span>
              <input type="password" required minLength={8} placeholder="At least 8 characters" value={newPassword}
                onChange={e => setNewPassword(e.target.value)} className={field} autoComplete="new-password" />
            </label>
            <label>
              <span className={fieldLabel}>Role</span>
              <select value={newRole} onChange={e => setNewRole(e.target.value)} className={cn(field, 'pr-8')}>
                {ROLES.map(r => <option key={r.value} value={r.value}>{roleLabel(r.value)}</option>)}
              </select>
            </label>
          </div>

          <p className="text-[13px] text-muted">
            <span className="font-medium text-secondary">{roleLabel(newRole)}:</span> {ROLES.find(r => r.value === newRole)?.can}
          </p>

          {createFeedback && <Notice type={createFeedback.type}>{createFeedback.msg}</Notice>}

          <button type="submit" disabled={createUserMutation.isPending} className={cn(button.primary, 'self-start')}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {createUserMutation.isPending ? 'Adding…' : 'Add teammate'}
          </button>
        </form>
      </Section>

      <Section title="What each role can do">
        <dl className="flex flex-col">
          {ROLES.map(r => (
            <div key={r.value} className="flex flex-col gap-0.5 border-b border-border-muted py-2.5 last:border-b-0 sm:flex-row sm:gap-4">
              <dt className="w-24 shrink-0 text-[13.5px] font-medium text-primary">{roleLabel(r.value)}</dt>
              <dd className="text-[13.5px] text-secondary">{r.can}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
