import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

// The mark: audit-log lines (in the text colour) with a lens over them (in violet) —
// an activity log you can search and investigate. No background shape, so it sits
// beside the name like a letter. Matches public/favicon.svg.
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('shrink-0', className)} fill="none" strokeLinecap="round" strokeWidth="3" aria-hidden="true">
      <path d="M3.5 8h20M3.5 15h11M3.5 22h7" className="stroke-primary" />
      <circle cx="21" cy="20" r="6" className="stroke-accent" />
      <path d="m25.5 24.5 3.5 3.5" className="stroke-accent" />
    </svg>
  );
}

// The full logo: mark + "Trace" in the text colour + "IQ" in violet.
export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 hover:no-underline" aria-label="TraceIQ home">
      <LogoMark />
      <span className="text-[19px] font-semibold tracking-[-0.02em] text-primary">
        Trace<span className="text-accent">IQ</span>
      </span>
    </Link>
  );
}
