import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { Eyebrow } from './Eyebrow';
import { Reveal } from '../shared/Reveal';
import { container, lead, secondaryButton, sectionTitle } from './ui';
import { cn } from '@/lib/utils';

const SAMPLES = {
  cURL: `curl -X POST https://your-traceiq/api/v1/events \\
  -H "Authorization: Bearer $TRACEIQ_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "actor": "neha.bhat@finstack.com",
    "action": "LOGIN_FAILED",
    "source_service": "AUTH_SERVICE",
    "resource_type": "session",
    "resource_id": "sess_8842"
  }'`,
  'Node.js': `await fetch('https://your-traceiq/api/v1/events', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.TRACEIQ_API_KEY}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    actor: 'neha.bhat@finstack.com',
    action: 'LOGIN_FAILED',
    source_service: 'AUTH_SERVICE',
    resource_type: 'session',
    resource_id: 'sess_8842',
  }),
});`,
  Python: `import os, httpx

httpx.post(
    "https://your-traceiq/api/v1/events",
    headers={"Authorization": f"Bearer {os.environ['TRACEIQ_API_KEY']}"},
    json={
        "actor": "neha.bhat@finstack.com",
        "action": "LOGIN_FAILED",
        "source_service": "AUTH_SERVICE",
        "resource_type": "session",
        "resource_id": "sess_8842",
    },
)`,
};

type Language = keyof typeof SAMPLES;

const GUARANTEES = [
  'Send up to 500 events in one batch request',
  'Import history: events can carry the time they really happened',
  'Busy? TraceIQ answers 503 with a retry time — nothing is lost',
  'Safe to retry: no event is ever stored twice',
  'API keys are shown once and stored only as hashes',
];

export function Developers() {
  const [language, setLanguage] = useState<Language>('cURL');

  return (
    <section id="developers" className="scroll-mt-20 border-t border-border py-28">
      <div className={cn(container, 'grid items-center gap-14 lg:grid-cols-[1fr_1.15fr]')}>
        <Reveal>
          <Eyebrow>For developers</Eyebrow>
          <h2 className={cn(sectionTitle, 'mt-4')}>One request to connect a service.</h2>
          <p className={cn(lead, 'mt-5 max-w-[480px] 2xl:max-w-[600px]')}>
            Sign up, copy your API key, and send events from any language. Ready-to-paste examples for your
            key are waiting inside the app.
          </p>
          <ul className="mt-8 flex flex-col gap-3">
            {GUARANTEES.map(item => (
              <li key={item} className="flex items-start gap-3 text-[15px] text-secondary 2xl:text-[17px]">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          <Link to="/signup" className={cn(secondaryButton, 'mt-9')}>
            Get an API key <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Reveal>

        <Reveal index={1} className="min-w-0 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between border-b border-border px-2">
            <div className="flex" role="tablist" aria-label="Code language">
              {(Object.keys(SAMPLES) as Language[]).map(lang => (
                <button
                  key={lang}
                  type="button"
                  role="tab"
                  aria-selected={language === lang}
                  onClick={() => setLanguage(lang)}
                  className={cn(
                    '-mb-px border-b-2 px-3 py-3 text-[13px] transition-colors',
                    language === lang ? 'border-accent text-primary' : 'border-transparent text-muted hover:text-secondary',
                  )}
                >
                  {lang}
                </button>
              ))}
            </div>
            <span className="pr-3 font-mono text-[12px] text-status-resolved">202 Accepted</span>
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.75] text-secondary" role="tabpanel">
            {SAMPLES[language]}
          </pre>
        </Reveal>
      </div>
    </section>
  );
}
