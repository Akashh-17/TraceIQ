// Rebuilds the simulated company's employees for the live and attack commands.
//
// generateDataset() creates its random generator from the seed and builds the
// employees first, so doing the same here with the same profile, seed and admin email
// gives exactly the same people as in the dataset: live traffic and attacks then come
// from the employees TraceIQ already knows.

import type { Employee } from './people.ts';
import type { Profile } from './profile.ts';
import { buildEmployees } from './people.ts';
import { loadProfile } from './profile.ts';
import { createRandom } from './random.ts';

export interface Company {
  profile: Profile;
  employees: Employee[];
  adminEmail: string;
}

export function loadCompany(profilePath: string, seed: number, adminEmail?: string): Company {
  const profile = loadProfile(profilePath);
  const admin = adminEmail ?? `admin@${profile.domain}`;
  return { profile, employees: buildEmployees(profile, createRandom(seed), admin), adminEmail: admin };
}

// Options shared by the live and attack commands (must match the dataset's).
export const COMPANY_OPTIONS = {
  profile: { type: 'string', default: 'profiles/finstack.json' },
  seed: { type: 'string', default: '42' },
  'admin-email': { type: 'string' },
  api: { type: 'string' },
  key: { type: 'string' },
} as const;
