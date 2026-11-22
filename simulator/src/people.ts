// Builds the company's employees ("personas"). Each one has their own habits, so the
// data has realistic variety: some start early, some work from home, some are busy.

import type { Profile, Role } from './profile.ts';
import type { Random } from './random.ts';
import { FIRST_NAMES, LAST_NAMES, CITIES, DEVICES } from './names.ts';

export interface Employee {
  email: string;
  role: Role;
  workStart: number;   // usual local start hour (decimal, e.g. 9.25 = 09:15)
  workEnd: number;     // usual local end hour
  activity: number;    // how busy they are compared with their team: 0.6 (quiet) – 1.5 (busy)
  remoteRate: number;  // chance of working from home on a given day
  officeIp: string;
  homeIp: string;
  device: string;
  city: string;
  // The company's TraceIQ admin: the account used to sign up to TraceIQ. Only this
  // person counts as an "admin" for TraceIQ's after-hours rule.
  isWorkspaceAdmin: boolean;
}

export function buildEmployees(profile: Profile, random: Random, adminEmail: string): Employee[] {
  const employees: Employee[] = [];
  const usedEmails = new Set<string>([adminEmail]);

  for (const team of profile.teams) {
    for (let i = 0; i < team.count; i++) {
      const isWorkspaceAdmin = team.role === 'IT_ADMIN' && !employees.some(e => e.isWorkspaceAdmin);

      let email = adminEmail;
      if (!isWorkspaceAdmin) {
        // first.last@domain, with a number added if the name is already taken
        const base = `${random.pick(FIRST_NAMES)}.${random.pick(LAST_NAMES)}`;
        email = `${base}@${profile.domain}`;
        for (let n = 2; usedEmails.has(email); n++) email = `${base}${n}@${profile.domain}`;
        usedEmails.add(email);
      }

      const city = random.pick(CITIES);
      employees.push({
        email,
        role: team.role,
        workStart: team.workHours[0] + random.float(-0.75, 0.75),
        workEnd: team.workHours[1] + random.float(-0.75, 0.75),
        activity: random.float(0.6, 1.5),
        remoteRate: random.pick([0.05, 0.2, 0.4, 0.6]),
        officeIp: `${profile.officeNetwork}.${random.int(1, 30)}.${random.int(10, 250)}`,
        // Carrier-grade NAT range (100.64.0.0/10): what home broadband in India commonly
        // uses, and not a real public address of anyone.
        homeIp: `100.${random.int(64, 127)}.${random.int(0, 255)}.${random.int(1, 254)}`,
        device: random.pick(DEVICES),
        city,
        isWorkspaceAdmin,
      });
    }
  }
  return employees;
}
