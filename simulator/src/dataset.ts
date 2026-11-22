// Generates the whole dataset, one day at a time (oldest first), so even a very large
// dataset never has to fit in memory: each day is handed to `onDay` and then dropped.

import type { ApiEvent } from './event.ts';
import type { Profile } from './profile.ts';
import type { IncidentCounts } from './incidents.ts';
import { createIdCounter } from './event.ts';
import { buildEmployees } from './people.ts';
import { planIncidents } from './incidents.ts';
import { simulateDay } from './day.ts';
import { createRandom } from './random.ts';
import { addDays, localDateOf, localMidnightUtc, weekdayOf } from './time.ts';

export interface DatasetOptions {
  profile: Profile;
  days: number;       // how many days of history
  seed: number;       // same seed (and options) → identical dataset
  end: Date;          // the last moment in the dataset
  adminEmail: string; // the workspace admin (the account that signs up to TraceIQ)
}

export interface DatasetSummary {
  company: string;
  timeZone: string;
  adminEmail: string;
  seed: number;
  days: number;
  start: string;
  end: string;
  employees: number;
  totalEvents: number;
  eventsByAction: Record<string, number>;
  incidents: IncidentCounts;
}

export function generateDataset(options: DatasetOptions, onDay: (events: ApiEvent[]) => void): DatasetSummary {
  const { profile, days: dayCount, seed, end, adminEmail } = options;
  const random = createRandom(seed);
  const nextId = createIdCounter();
  const employees = buildEmployees(profile, random, adminEmail);

  // The calendar days, oldest first, ending on the day that contains `end`.
  const lastDate = localDateOf(end.getTime(), profile.timeZone);
  const days = Array.from({ length: dayCount }, (_, i) => {
    const date = addDays(lastDate, i - (dayCount - 1));
    const weekday = weekdayOf(date);
    return { midnightUtc: localMidnightUtc(date, profile.timeZone), isWeekend: weekday === 0 || weekday === 6 };
  });

  const incidents = planIncidents(profile, employees, days, random, nextId);

  const endMs = end.getTime();
  const eventsByAction: Record<string, number> = {};
  let totalEvents = 0;

  days.forEach((day, index) => {
    const events = employees.flatMap(employee => simulateDay(employee, { ...day, random, nextId }));
    events.push(...(incidents.byDay.get(index) ?? []));

    // Nothing after `end` (the last day is cut off at that moment), and in time order —
    // the order a real company's services would send them in.
    const kept = events
      .filter(e => Date.parse(e.occurred_at) <= endMs)
      .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

    for (const e of kept) eventsByAction[e.action] = (eventsByAction[e.action] ?? 0) + 1;
    totalEvents += kept.length;
    onDay(kept);
  });

  return {
    company: profile.company,
    timeZone: profile.timeZone,
    adminEmail,
    seed,
    days: dayCount,
    start: new Date(days[0]!.midnightUtc).toISOString(),
    end: end.toISOString(),
    employees: employees.length,
    totalEvents,
    eventsByAction,
    incidents: incidents.counts,
  };
}
