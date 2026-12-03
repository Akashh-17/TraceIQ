import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useIncidentSummary } from '@/lib/incidents';
import { cn } from '@/lib/utils';

// Everything about detecting suspicious activity lives under one roof: the incidents analysts
// work, the alerts that feed them, and the rules that raise those alerts.
const TABS = [
  { to: '/detections', label: 'Incidents', end: false, counts: true },
  { to: '/detections/alerts', label: 'Alerts', end: true, counts: false },
  { to: '/detections/rules', label: 'Rules', end: true, counts: false },
];

export function DetectionsHub() {
  const { pathname } = useLocation();
  const { data: summary } = useIncidentSummary();
  const active = summary ? summary.open + summary.investigating : 0;

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Detections" className="-mt-1 flex gap-1 border-b border-border">
        {TABS.map(tab => {
          // "Incidents" is the index and also owns /detections/incidents/:id, but not the other tabs.
          const isActive = tab.to === '/detections'
            ? pathname === '/detections' || pathname.startsWith('/detections/incidents')
            : pathname === tab.to;
          return (
            <NavLink
              key={tab.to} to={tab.to} end={tab.end}
              className={cn(
                '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-[14px] font-medium transition-colors hover:no-underline',
                isActive ? 'border-accent text-primary' : 'border-transparent text-muted hover:text-primary',
              )}
            >
              {tab.label}
              {tab.counts && active > 0 && (
                <span className="min-w-[20px] rounded-full bg-sev-high/15 px-1.5 py-0.5 text-center font-mono text-[11px] font-medium text-sev-high">
                  {active}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
      <Outlet />
    </div>
  );
}
