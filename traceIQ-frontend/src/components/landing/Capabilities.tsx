import { Gauge, Lock, ScrollText, ShieldAlert, Sparkles, UserSearch, type LucideIcon } from 'lucide-react';
import { Eyebrow } from './Eyebrow';
import { Reveal } from '../shared/Reveal';
import { container, lead, sectionTitle } from './ui';
import { cn } from '@/lib/utils';

interface Capability {
  icon: LucideIcon;
  title: string;
  text: string;
  proof: string; // a concrete detail, so it's a fact rather than a slogan
}

const CAPABILITIES: Capability[] = [
  {
    icon: ScrollText,
    title: 'A complete, searchable record',
    text: 'Every action from every service in one place. Filter by person, action or date, open an event for full detail, export to CSV.',
    proof: 'Cursor pagination · stays fast at millions of rows',
  },
  {
    icon: ShieldAlert,
    title: 'Alerts the moment it happens',
    text: 'Repeated failed logins, unusually large exports and admin activity at night are flagged as the event arrives, not in tomorrow\'s report. Edit the rules, test them on past data, and post alerts to Slack or PagerDuty.',
    proof: 'Checked in milliseconds · backtest before you ship',
  },
  {
    icon: Sparkles,
    title: 'An AI that shows its work',
    text: 'Ask why an alert fired. The investigator plans, searches that person\'s real history, and every finding cites the audit events behind it. A check removes anything the data doesn\'t support.',
    proof: 'Watch it work live · reads only your company\'s data',
  },
  {
    icon: UserSearch,
    title: 'A timeline for every person',
    text: 'One page per person: everything they did, which systems they used and what they do most.',
    proof: 'First seen, last seen, every action',
  },
  {
    icon: Gauge,
    title: 'Incidents and risk scores',
    text: 'Related alerts for one person group into a single incident you can assign, investigate and resolve. Each person gets a risk score that explains itself.',
    proof: 'INC-0042 · scores fade as alerts age',
  },
  {
    icon: Lock,
    title: 'Private by design',
    text: 'Each company\'s data is kept apart on every query, and roles decide who can see, export or change what.',
    proof: '5 roles · API keys stored only as hashes',
  },
];

export function Capabilities() {
  return (
    <section id="features" className="scroll-mt-20 border-t border-border py-28">
      <div className={container}>
        <Reveal className="max-w-[640px] 2xl:max-w-[860px]">
          <Eyebrow>What you get</Eyebrow>
          <h2 className={cn(sectionTitle, 'mt-4')}>Answers to “who did what, and should we worry?”</h2>
          <p className={cn(lead, 'mt-5')}>
            The questions security teams and auditors ask every week — answered in seconds instead of a day of digging through logs.
          </p>
        </Reveal>

        <div className="mt-14 grid gap-px overflow-hidden rounded-[18px] border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map(({ icon: Icon, title, text, proof }, i) => (
            <Reveal key={title} index={i % 3} className="group flex flex-col bg-base p-7 transition-colors hover:bg-surface">
              <Icon className="h-5 w-5 text-accent" aria-hidden="true" />
              <h3 className="mt-5 text-[18px] font-semibold 2xl:text-[21px] tracking-[-0.015em] text-primary">{title}</h3>
              <p className="mt-2 flex-1 text-[15px] leading-relaxed 2xl:text-[17px] text-secondary">{text}</p>
              <p className="mt-5 font-mono text-[11.5px] text-muted">{proof}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
