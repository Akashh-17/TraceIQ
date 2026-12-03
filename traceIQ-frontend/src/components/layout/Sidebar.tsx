import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard, ScrollText, ShieldAlert, Sparkles, Plug, Users, Settings, LogOut, type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { workspaceApi } from '../../api/workspace.api';
import { Logo } from '../shared/Logo';
import { ThemeToggle } from '../shared/ThemeToggle';
import { useSignOut } from './useSignOut';
import { canViewEvents, isAdmin, roleLabel } from '@/lib/permissions';
import { useIncidentSummary } from '@/lib/incidents';
import { cn } from '@/lib/utils';

interface Item {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: 'openIncidents';
  adminOnly?: boolean;
  needsEvents?: boolean; // pages that show people's activity (VIEW_EVENTS)
}

// Grouped by what you're doing: watching, digging in, or setting things up.
const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: 'Monitor',
    items: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/events', label: 'Audit log', icon: ScrollText, needsEvents: true },
      { to: '/detections', label: 'Detections', icon: ShieldAlert, badge: 'openIncidents', needsEvents: true },
    ],
  },
  {
    label: 'Investigate',
    items: [{ to: '/investigations', label: 'AI investigator', icon: Sparkles, needsEvents: true }],
  },
  {
    label: 'Set up',
    items: [
      { to: '/integration', label: 'Connect data', icon: Plug },
      { to: '/users', label: 'Team & access', icon: Users, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const user = useAuthStore(state => state.user);
  const signOut = useSignOut();

  // Incidents nobody has picked up yet, for the badge. Re-checked every 15 seconds, since the
  // worker opens new ones in the background. Only roles that can read incidents ask for them.
  const { data: summary } = useIncidentSummary(canViewEvents(user?.role));
  const { data: workspace } = useQuery({ queryKey: ['workspace'], queryFn: workspaceApi.get });

  return (
    <aside className="flex h-full w-[248px] shrink-0 flex-col border-r border-border bg-surface">
      {/* Logo and the company this workspace belongs to */}
      <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-5">
        <Logo to="/dashboard" />
      </div>
      {workspace?.name && (
        <div className="px-5 pt-4">
          <p className="truncate text-[12px] text-muted">
            Workspace · <span className="text-secondary">{workspace.name}</span>
          </p>
        </div>
      )}

      <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4" aria-label="App">
        {GROUPS.map(group => {
          const items = group.items.filter(item =>
            (!item.adminOnly || isAdmin(user?.role)) && (!item.needsEvents || canViewEvents(user?.role)));
          if (items.length === 0) return null;
          return (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{group.label}</p>
              <ul className="flex flex-col gap-0.5">
                {items.map(({ to, label, icon: Icon, badge }) => {
                  const count = badge === 'openIncidents' ? summary?.open ?? 0 : 0;
                  return (
                    <li key={to}>
                      <NavLink
                        to={to}
                        end={to === '/dashboard'}
                        onClick={onNavigate}
                        className={({ isActive }) => cn(
                          'group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors hover:no-underline',
                          isActive ? 'bg-hover font-medium text-primary' : 'text-secondary hover:bg-hover hover:text-primary',
                        )}
                      >
                        {({ isActive }) => (
                          <>
                            {/* A small accent bar marks where you are */}
                            {isActive && <span className="absolute -left-3 top-2 h-5 w-[3px] rounded-r-full bg-accent" aria-hidden="true" />}
                            <Icon className={cn('h-[17px] w-[17px] shrink-0', isActive ? 'text-accent' : 'text-muted group-hover:text-secondary')} aria-hidden="true" />
                            <span className="flex-1 truncate">{label}</span>
                            {count > 0 && (
                              <span
                                className="min-w-[20px] rounded-full bg-sev-high/15 px-1.5 py-0.5 text-center font-mono text-[11px] font-medium text-sev-high"
                                aria-label={`${count} open incidents`}
                              >
                                {count > 99 ? '99+' : count}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* You: who's signed in, theme, sign out */}
      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[13px] font-semibold uppercase text-accent" aria-hidden="true">
            {user?.email?.[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] text-primary" title={user?.email}>{user?.email}</p>
            <p className="text-[12px] text-muted">{roleLabel(user?.role)}</p>
          </div>
        </div>
        <div className="mt-1 flex items-center gap-2 px-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={signOut}
            className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full border border-border text-[13px] text-secondary transition-colors hover:bg-hover hover:text-primary"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}
