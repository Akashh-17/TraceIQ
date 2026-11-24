import { Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Send, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { isAdmin } from '@/lib/permissions';

// The Overview page of a workspace that hasn't received any events yet. The page behind
// it re-checks every few seconds, so this turns into the dashboard on its own.

const HOW = [
  { icon: KeyRound, text: 'Copy your workspace’s API key from Connect data.' },
  { icon: Send, text: 'Send an event whenever someone does something that matters — a login, an export, a role change.' },
  { icon: ShieldCheck, text: 'TraceIQ stores it, checks it against the detection rules and shows it here within seconds.' },
];

export function WaitingForEvents() {
  const role = useAuthStore(state => state.user?.role);
  const admin = isAdmin(role);

  return (
    <section className="rounded-2xl border border-border bg-surface px-5 py-8 sm:px-8 sm:py-10" aria-labelledby="waiting-title">
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-accent">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        Listening for events
      </p>
      <h2 id="waiting-title" className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-primary sm:text-[26px]">
        Waiting for your first event
      </h2>
      <p className="mt-2 max-w-lg text-[14.5px] leading-relaxed text-secondary">
        {admin
          ? 'Your workspace is ready. Connect one of your services and this page fills in by itself.'
          : 'Your workspace is ready, but no services are sending events yet. An admin can connect them from Connect data.'}
      </p>

      <ol className="mt-7 flex flex-col gap-4">
        {HOW.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-hover text-secondary" aria-hidden="true">
              <Icon className="h-3.5 w-3.5" />
            </span>
            <p className="text-[14px] leading-relaxed text-secondary">{text}</p>
          </li>
        ))}
      </ol>

      {admin && (
        <Link
          to="/integration"
          className="mt-8 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-medium text-on-ink transition-opacity hover:no-underline hover:opacity-90"
        >
          Connect data <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
