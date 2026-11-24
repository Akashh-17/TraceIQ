import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { LandingNav } from '../../components/landing/LandingNav';
import { TraceConsole } from '../../components/landing/TraceConsole';
import { IsoScene } from '../../components/landing/IsoScene';
import { HowItWorks } from '../../components/landing/HowItWorks';
import { Capabilities } from '../../components/landing/Capabilities';
import { Developers } from '../../components/landing/Developers';
import { Faq } from '../../components/landing/Faq';
import { Reveal } from '../../components/shared/Reveal';
import { Logo } from '../../components/shared/Logo';
import { ThemeToggle } from '../../components/shared/ThemeToggle';
import { container, primaryButton, secondaryButton } from '../../components/landing/ui';
import { cn } from '@/lib/utils';

const GITHUB_URL = 'https://github.com/Akashh-17/TraceIQ';

export function LandingPage() {
  return (
    <div className="landing min-h-screen bg-base font-sans text-primary">
      <LandingNav />

      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-24 sm:pt-40 2xl:pt-44">
        {/* A faint grid that fades out, and one soft glow behind the console */}
        <div className="gridlines landing-grid-fade pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="landing-glow pointer-events-none absolute left-1/2 top-[420px] h-[520px] w-[min(1100px,95vw)] -translate-x-1/2" aria-hidden="true" />

        <div className={cn(container, 'relative')}>
          {/* Wide screens: text on the left, the isometric scene beside the headline */}
          <div className="grid items-center gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(420px,34%)] xl:gap-12">
          {/* @container: the headline's size follows this column's width, so it always fits on two lines */}
          <div className="@container">
            <Reveal>
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3.5 py-1.5 text-[13px] text-secondary 2xl:text-[14px]">
                <span className="h-1.5 w-1.5 rounded-full bg-status-resolved" aria-hidden="true" />
                Audit logging with threat detection and an AI investigator
              </p>
            </Reveal>
            <Reveal index={1}>
              <h1 className="mt-7 text-[clamp(40px,7.6cqw,116px)] font-semibold leading-[1.0] tracking-[-0.045em] text-balance">
                Every action, recorded.
                <br />
                <span className="text-accent">Every threat, explained.</span>
              </h1>
            </Reveal>
            <Reveal index={2}>
              <p className="mt-7 max-w-[min(760px,92%)] text-[clamp(17px,1.2vw,22px)] leading-relaxed text-secondary">
                Your services tell TraceIQ every time someone logs in, exports data or changes a permission.
                TraceIQ keeps the record, flags suspicious behaviour the moment it happens, and explains it in plain English.
              </p>
            </Reveal>
            <Reveal index={3} className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/signup" className={primaryButton}>
                Create a free workspace <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#how" className={secondaryButton}>See how it works</a>
            </Reveal>
          </div>

          {/* The drawing has breathing room inside its box, so it's scaled up a little on wide screens */}
          <Reveal index={2} className="hidden xl:block">
            <div className="origin-center 2xl:scale-[1.15]">
              <IsoScene />
            </div>
          </Reveal>
          </div>

          <Reveal index={4} className="mt-16 sm:mt-20">
            <TraceConsole />
          </Reveal>
        </div>
      </section>

      <HowItWorks />
      <Capabilities />
      <Developers />
      <Faq />

      {/* Closing call to action */}
      <section className="relative overflow-hidden border-t border-border py-32 text-center">
        <div className="landing-glow landing-glow--low pointer-events-none absolute inset-x-0 bottom-0 h-[420px]" aria-hidden="true" />
        <Reveal className={cn(container, 'relative max-w-[1100px]')}>
          <h2 className="text-[clamp(34px,4.6vw,84px)] font-semibold leading-[1.04] tracking-[-0.04em] text-balance">
            Know what happened — <span className="text-accent">before anyone asks.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-[620px] text-[clamp(17px,1.15vw,21px)] leading-relaxed text-secondary">
            Create a workspace, connect a service with one request, and see your first alert explained in minutes.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link to="/signup" className={primaryButton}>
              Create a free workspace <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/login" className={secondaryButton}>Sign in</Link>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-border py-10">
        <div className={cn(container, 'flex flex-col items-center justify-between gap-6 sm:flex-row')}>
          <Logo />
          <p className="text-[13px] text-muted">Node.js · PostgreSQL · Redis · BullMQ · LangGraph · Gemini</p>
          <div className="flex items-center gap-4">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[13px] text-secondary hover:text-primary hover:no-underline">
              Source on GitHub <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
