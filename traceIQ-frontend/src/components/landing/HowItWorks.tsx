import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { Eyebrow } from './Eyebrow';
import { Reveal } from '../shared/Reveal';
import { container, lead, sectionTitle } from './ui';
import { cn } from '@/lib/utils';

/*
 * Four steps, explained in plain language. On wide screens a panel stays pinned on the
 * left while the steps scroll past on the right; the step closest to the middle of the
 * screen decides which scene the panel shows. On phones, each scene sits above its step.
 */

const STEPS = [
  {
    title: 'Connect your services',
    text: 'Whenever someone logs in, exports data or changes a permission, your service sends TraceIQ one small message. One HTTP request with your API key — from any language.',
    tags: ['POST /api/v1/events', 'batches of 500'],
  },
  {
    title: 'Every action is recorded',
    text: 'Each event is stored with who did it, what they did, where and when. Search it by person, action or time, open any event for detail, and export a view for your auditors.',
    tags: ['filters', 'CSV export'],
  },
  {
    title: 'Suspicious patterns raise alerts',
    text: 'Rules you can edit and test on past data check every event the moment it arrives: repeated failed logins, unusually large exports, an admin changing things at night. A match raises an alert, and alerts for the same person group into one incident with a risk score.',
    tags: ['editable rules', 'incidents'],
  },
  {
    title: 'AI explains what happened',
    text: 'Ask a question in plain English. The AI investigator plans its steps, reads that person\'s real history and writes a report where every finding cites the events behind it. Anything the data doesn\'t support is removed.',
    tags: ['plans · verifies', 'Gemini'],
  },
];

// Delay for an element inside a scene, so its parts arrive one after another.
const d = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

function Scene({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div data-active={active} className="how-scene flex h-full flex-col justify-center gap-3 p-6 sm:p-8">
      {children}
    </div>
  );
}

const SCENES: ((active: boolean) => ReactNode)[] = [
  // 1. Connect: the request and TraceIQ's reply
  active => (
    <Scene active={active}>
      <div className="how-item rounded-lg border border-border bg-base/60 p-4 font-mono text-[12px] leading-[1.8]" style={d(0)}>
        <span className="text-accent">POST</span> <span className="text-primary">/api/v1/events</span>
        <br />
        <span className="text-muted">Authorization: Bearer tk_live_…</span>
        <pre className="mt-2 whitespace-pre-wrap text-secondary">{`{
  "actor":  "neha.bhat@finstack.com",
  "action": "LOGIN_FAILED",
  "source_service": "AUTH_SERVICE"
}`}</pre>
      </div>
      <div className="how-item flex items-center gap-3 rounded-lg border border-status-resolved/30 bg-status-resolved/[0.07] px-4 py-3" style={d(350)}>
        <span className="font-mono text-[12px] font-medium text-status-resolved">202 Accepted</span>
        <span className="text-[13px] text-secondary">Queued in milliseconds</span>
      </div>
    </Scene>
  ),

  // 2. Record: a filtered slice of the audit log
  active => (
    <Scene active={active}>
      <div className="how-item flex flex-wrap gap-2" style={d(0)}>
        {['actor: neha.bhat', 'last 24 hours'].map(f => (
          <span key={f} className="rounded-full border border-border px-3 py-1 font-mono text-[11.5px] text-secondary">{f}</span>
        ))}
        <span className="ml-auto rounded-full border border-border px-3 py-1 text-[12px] text-primary">Export CSV</span>
      </div>
      <div className="how-item overflow-hidden rounded-lg border border-border" style={d(200)}>
        {[
          ['09:12:04', 'LOGIN_SUCCESS', 'AUTH'],
          ['09:30:51', 'RECORD_READ', 'PAYMENTS'],
          ['11:02:17', 'DATA_EXPORTED', 'REPORTING'],
          ['13:44:09', 'TRANSACTION_APPROVED', 'PAYMENTS'],
          ['17:58:33', 'LOGOUT', 'AUTH'],
        ].map(([time, action, service], i) => (
          <div key={time} className={cn('grid grid-cols-[72px_1fr_auto] gap-3 px-4 py-2.5 font-mono text-[12px]', i > 0 && 'border-t border-border')}>
            <span className="text-muted">{time}</span>
            <span className="truncate text-primary">{action}</span>
            <span className="text-muted">{service}</span>
          </div>
        ))}
      </div>
    </Scene>
  ),

  // 3. Detect: the rule's window filling up, then the alert
  active => (
    <Scene active={active}>
      <div className="how-item rounded-lg border border-border p-4" style={d(0)}>
        <div className="flex items-baseline justify-between">
          <span className="text-[14px] text-primary">Failed logins for neha.bhat</span>
          <span className="font-mono text-[12px] text-muted">last 10 minutes</span>
        </div>
        <div className="mt-3 flex gap-1.5">
          {[0, 1, 2, 3, 4].map(k => (
            <span key={k} className="how-fill h-2 flex-1 rounded-full bg-border" style={d(250 + k * 260)} />
          ))}
        </div>
      </div>
      <div className="how-item rounded-lg border border-sev-high/30 bg-sev-high/[0.07] p-4" style={d(1700)}>
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-sev-high" aria-hidden="true" />
          <span className="rounded bg-sev-high/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-sev-high">HIGH</span>
          <span className="font-mono text-[12.5px] text-primary">MULTIPLE_FAILED_LOGINS</span>
        </div>
        <p className="mt-2 text-[13px] text-secondary">5 failures in 4 minutes · added to incident INC-0042</p>
      </div>
    </Scene>
  ),

  // 4. Explain: a question and the AI's report
  active => (
    <Scene active={active}>
      <div className="how-item ml-auto max-w-[85%] rounded-lg rounded-br-sm bg-accent px-4 py-2.5 text-[13.5px] text-white" style={d(0)}>
        Why did neha.bhat trigger this alert?
      </div>
      <div className="how-item rounded-lg border border-border p-4" style={d(400)}>
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-accent">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Investigation report
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-primary">
          Five failed logins in four minutes from an IP neha has never used, sent by a script.
        </p>
        <ul className="mt-3 flex flex-col gap-1.5 text-[12.5px] text-secondary">
          <li>· All attempts from 203.0.113.45 · 5 events cited</li>
          <li>· No successful login afterwards</li>
          <li>· Recommended: reset password, block IP</li>
        </ul>
      </div>
    </Scene>
  ),
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const stepsRef = useRef<HTMLOListElement>(null);

  // On scroll, the step whose middle is nearest the middle of the screen becomes active.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const blocks = stepsRef.current?.querySelectorAll<HTMLElement>('[data-step]');
      if (!blocks) return;
      const middle = window.innerHeight / 2;
      let best = 0;
      let bestDistance = Infinity;
      blocks.forEach((block, i) => {
        const r = block.getBoundingClientRect();
        const distance = Math.abs(r.top + r.height / 2 - middle);
        if (distance < bestDistance) { bestDistance = distance; best = i; }
      });
      setActive(best);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const goTo = (i: number) => {
    const block = stepsRef.current?.querySelector<HTMLElement>(`[data-step="${i}"]`);
    if (!block) return;
    const top = block.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + block.offsetHeight / 2;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  return (
    <section id="how" className="scroll-mt-20 py-28">
      <div className={container}>
        <Reveal className="max-w-[640px] 2xl:max-w-[860px]">
          <Eyebrow>How it works</Eyebrow>
          <h2 className={cn(sectionTitle, 'mt-4')}>
            From one request to a <span className="text-accent">clear explanation.</span>
          </h2>
          <p className={cn(lead, 'mt-5')}>
            TraceIQ sits between your services and your security team. Here's the whole journey of a single event.
          </p>
        </Reveal>

        <div className="mt-16 grid gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-20">
          {/* Pinned scene panel (wide screens only) */}
          <div className="hidden lg:block">
            <div className="sticky top-28">
              <div className="relative h-[420px] overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-card)]">
                <div className="gridlines pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
                {SCENES.map((scene, i) => (
                  <div
                    key={i}
                    className="absolute inset-0 transition-opacity duration-500"
                    style={{ opacity: active === i ? 1 : 0, pointerEvents: active === i ? 'auto' : 'none' }}
                    aria-hidden={active !== i}
                  >
                    {scene(active === i)}
                  </div>
                ))}
              </div>
              {/* Progress: one segment per step; click to jump */}
              <div className="mt-4 grid grid-cols-4 gap-2">
                {STEPS.map((step, i) => (
                  <button
                    key={step.title}
                    type="button"
                    onClick={() => goTo(i)}
                    className="group flex flex-col gap-2 text-left"
                    aria-label={`Step ${i + 1}: ${step.title}`}
                  >
                    <span className="h-0.5 w-full overflow-hidden rounded-full bg-border">
                      <span
                        className="block h-full rounded-full bg-accent transition-[width] duration-500"
                        style={{ width: i <= active ? '100%' : '0%' }}
                      />
                    </span>
                    <span className={cn('text-[12px] transition-colors', i === active ? 'text-primary' : 'text-muted group-hover:text-secondary')}>
                      {step.title.split(' ').slice(0, 2).join(' ')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* The steps */}
          <ol ref={stepsRef} className="flex flex-col gap-16 lg:gap-0">
            {STEPS.map((step, i) => (
              <li key={step.title} data-step={i} className="flex flex-col justify-center lg:min-h-[78vh]">
                {/* On phones, the scene sits right above its step */}
                <div className="mb-6 overflow-hidden rounded-[18px] border border-border bg-surface lg:hidden">
                  {SCENES[i]!(true)}
                </div>
                <span className="font-mono text-[13px] text-accent">Step {i + 1}</span>
                <h3
                  className={cn(
                    'mt-2 text-[clamp(24px,1.8vw,34px)] font-semibold tracking-[-0.025em] transition-colors duration-500',
                    i === active ? 'text-primary' : 'text-primary lg:text-muted',
                  )}
                >
                  {step.title}
                </h3>
                <p className={cn(lead, 'mt-3 max-w-[460px] 2xl:max-w-[560px] transition-opacity duration-500', i !== active && 'lg:opacity-50')}>{step.text}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {step.tags.map(tag => (
                    <span key={tag} className="rounded-full border border-border px-3 py-1 font-mono text-[11.5px] text-secondary">{tag}</span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
