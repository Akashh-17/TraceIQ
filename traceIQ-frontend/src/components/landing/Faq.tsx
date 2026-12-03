import { Plus } from 'lucide-react';
import { Eyebrow } from './Eyebrow';
import { Reveal } from '../shared/Reveal';
import { container, sectionTitle } from './ui';
import { cn } from '@/lib/utils';

// Answers for someone who has never used an audit-log product before.
const QUESTIONS = [
  {
    q: 'What is an audit log?',
    a: 'A permanent, time-ordered record of who did what in your systems: who logged in, who exported customer data, who changed someone\'s permissions. When something goes wrong — or an auditor asks — it\'s how you find out exactly what happened.',
  },
  {
    q: 'Who is TraceIQ for?',
    a: 'Companies that need to know what is happening inside their own systems: security teams watching for attacks, compliance teams preparing for audits such as SOC 2, and engineers who need to trace a problem back to a person and a moment.',
  },
  {
    q: 'Does the AI decide what is suspicious?',
    a: 'No. Alerts come from clear rules you can read and edit — for example, five failed logins in ten minutes. The AI only investigates: it explains what happened using your company\'s real data, and every finding must cite the events behind it. A separate check removes any finding the data doesn\'t support, so every conclusion can be verified.',
  },
  {
    q: 'Can other companies see my data?',
    a: 'No. Every query is scoped to your company using the identity in your API key or login, and roles control what each of your own team members can see or change.',
  },
  {
    q: 'Can I try it without connecting my own services?',
    a: 'Yes. TraceIQ comes with a simulator that plays a 150-person company: it sends two months of realistic activity through the API, then keeps the company working live and can stage attacks on demand, including a full account takeover that becomes one incident you can investigate.',
  },
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-border py-28">
      <div className={cn(container, 'grid gap-12 lg:grid-cols-[1fr_1.4fr]')}>
        <Reveal>
          <Eyebrow>Questions</Eyebrow>
          <h2 className={cn(sectionTitle, 'mt-4')}>New to audit logs? Start here.</h2>
        </Reveal>

        <Reveal index={1} className="divide-y divide-border border-y border-border">
          {QUESTIONS.map(({ q, a }) => (
            <details key={q} className="faq-item group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[17px] font-medium text-primary 2xl:text-[19px]">
                {q}
                <Plus className="h-4 w-4 shrink-0 text-muted transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
              </summary>
              <p className="max-w-[620px] pb-6 text-[15.5px] leading-relaxed 2xl:max-w-[760px] 2xl:text-[17px] text-secondary">{a}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
