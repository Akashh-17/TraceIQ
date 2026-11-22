// A company profile describes the simulated company: its teams, working hours, time
// zone and how often incidents happen. It lives in a JSON file (see profiles/), so a
// new company can be simulated without changing any code.

import { readFileSync } from 'node:fs';

export const ROLES = ['ENGINEER', 'FINANCE', 'SUPPORT', 'COMPLIANCE', 'IT_ADMIN'] as const;
export type Role = typeof ROLES[number];

export interface Team {
  role: Role;
  count: number;
  workHours: [number, number]; // local start and end hour, e.g. [9, 18]
}

// How many of each incident happen per 30 days (scaled to the dataset's length).
export interface IncidentRates {
  bruteForce: number;         // many failed logins on one account (the rules catch this)
  credentialStuffing: number; // one attacker trying many accounts, a few tries each (the rules miss this)
  bulkExport: number;         // one export of more than 1,000 records (the rules catch this)
  afterHoursAdmin: number;    // the workspace admin acting late at night (the rules catch this)
  slowExfiltration: number;   // below-threshold exports every day for a week (the rules miss this)
}

export interface Profile {
  company: string;
  domain: string;        // email domain, e.g. "finstack.com"
  timeZone: string;      // IANA name, e.g. "Asia/Kolkata"
  officeNetwork: string; // first two parts of office IPs, e.g. "10.20" → 10.20.x.y
  teams: Team[];
  incidentsPer30Days: IncidentRates;
}

// Reads a profile file and checks it, with a clear message for each mistake.
export function loadProfile(path: string): Profile {
  const profile = JSON.parse(readFileSync(path, 'utf8')) as Profile;
  const problems: string[] = [];

  if (!profile.company) problems.push('"company" is required');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(profile.domain ?? '')) problems.push('"domain" must look like "finstack.com"');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: profile.timeZone });
  } catch {
    problems.push(`"timeZone" "${profile.timeZone}" is not a valid IANA time zone`);
  }
  if (!/^\d{1,3}\.\d{1,3}$/.test(profile.officeNetwork ?? '')) problems.push('"officeNetwork" must look like "10.20"');

  for (const team of profile.teams ?? []) {
    if (!ROLES.includes(team.role)) problems.push(`unknown role "${team.role}" (use one of ${ROLES.join(', ')})`);
    if (!(team.count > 0)) problems.push(`team ${team.role}: "count" must be more than 0`);
    const [start, end] = team.workHours ?? [];
    if (!(start! >= 0 && end! <= 23 && start! < end!)) problems.push(`team ${team.role}: "workHours" must be [start, end] between 0 and 23`);
  }
  if (!profile.teams?.some(team => team.role === 'IT_ADMIN')) {
    problems.push('at least one IT_ADMIN team is needed (the first IT admin is the workspace admin)');
  }

  for (const key of ['bruteForce', 'credentialStuffing', 'bulkExport', 'afterHoursAdmin', 'slowExfiltration'] as const) {
    if (!(profile.incidentsPer30Days?.[key] >= 0)) problems.push(`"incidentsPer30Days.${key}" must be 0 or more`);
  }

  if (problems.length > 0) {
    throw new Error(`Invalid profile ${path}:\n  - ${problems.join('\n  - ')}`);
  }
  return profile;
}
