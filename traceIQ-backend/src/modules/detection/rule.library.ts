import { RuleBody, ruleBodySchema } from './rule.schema';

// =============================================================================
// The rules a workspace starts with, and the library of ready-made ones it can add.
// =============================================================================

export interface LibraryRule extends Omit<RuleBody, 'enabled'> {
  key: string;  // stable id; also the key of the stored rule when it is added
}

// Every workspace gets these on first use. They keep the names the alerts have always used.
export const DEFAULT_RULES: LibraryRule[] = [
  {
    key: 'MULTIPLE_FAILED_LOGINS',
    title: 'Repeated failed logins',
    description: '5 or more failed logins by one person within 10 minutes.',
    severity: 'HIGH',
    tactic: 'Credential Access',
    definition: {
      type: 'threshold',
      match: { actions: ['LOGIN_FAILED'] },
      count: 5,
      windowSeconds: 600,
      cooldownSeconds: 900, // one alert per actor per 15 minutes
    },
  },
  {
    key: 'BULK_DATA_EXPORT',
    title: 'Large data export',
    description: 'One export of more than 1,000 records.',
    severity: 'MEDIUM',
    tactic: 'Exfiltration',
    definition: {
      type: 'single',
      match: { actions: ['DATA_EXPORTED'], metadata: [{ field: 'recordsCount', op: 'gt', value: 1000 }] },
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'AFTER_HOURS_ADMIN_ACTIVITY',
    title: 'Admin work after hours',
    description: 'A workspace admin does anything before 08:00 or after 18:59 in your workspace\'s time zone.',
    severity: 'LOW',
    tactic: 'Defense Evasion',
    definition: {
      type: 'single',
      match: {},
      actorRoles: ['TENANT_ADMIN', 'SUPER_ADMIN'],
      outsideHours: { start: 8, end: 19 },
      cooldownSeconds: 3600, // a late-night admin session raises one alert, not one per click
    },
  },
];

// Ready-made rules an admin can add with one click (they use the action names in the
// Connect data guide and the company simulator).
export const RULE_LIBRARY: LibraryRule[] = [
  {
    key: 'FAILED_THEN_SUCCESSFUL_LOGIN',
    title: 'Failed logins, then a successful one',
    description: '3 or more failed logins followed by a successful login within 15 minutes: the sign of a guessed or stolen password.',
    severity: 'HIGH',
    tactic: 'Credential Access',
    definition: {
      type: 'sequence',
      first: { actions: ['LOGIN_FAILED'], minCount: 3 },
      then: { actions: ['LOGIN_SUCCESS'] },
      windowSeconds: 900,
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'PERMISSION_CHANGE_THEN_EXPORT',
    title: 'Permission change, then data export',
    description: 'Someone\'s permissions change and they export data within an hour: a classic privilege-escalation-then-theft pattern.',
    severity: 'HIGH',
    tactic: 'Privilege Escalation',
    definition: {
      type: 'sequence',
      first: { actions: ['PERMISSION_CHANGED'], minCount: 1 },
      then: { actions: ['DATA_EXPORTED'] },
      windowSeconds: 3600,
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'OFF_HOURS_MASS_EXPORT',
    title: 'Large export outside business hours',
    description: 'An export of more than 5,000 records before 08:00 or after 18:59 (workspace time zone).',
    severity: 'MEDIUM',
    tactic: 'Exfiltration',
    definition: {
      type: 'single',
      match: { actions: ['DATA_EXPORTED'], metadata: [{ field: 'recordsCount', op: 'gt', value: 5000 }] },
      outsideHours: { start: 8, end: 19 },
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'SECRET_ACCESS_BURST',
    title: 'Burst of secret access',
    description: '5 or more secrets read by one person within 10 minutes.',
    severity: 'MEDIUM',
    tactic: 'Credential Access',
    definition: {
      type: 'threshold',
      match: { actions: ['SECRET_ACCESSED'] },
      count: 5,
      windowSeconds: 600,
      cooldownSeconds: 1800,
    },
  },
  {
    key: 'PASSWORD_RESET_SPREE',
    title: 'Many password resets',
    description: '5 or more password resets by one person within 30 minutes: could be mass account takeover.',
    severity: 'MEDIUM',
    tactic: 'Persistence',
    definition: {
      type: 'threshold',
      match: { actions: ['PASSWORD_RESET'] },
      count: 5,
      windowSeconds: 1800,
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'MASS_USER_DEACTIVATION',
    title: 'Mass user deactivation',
    description: '3 or more accounts deactivated by one person within 10 minutes.',
    severity: 'HIGH',
    tactic: 'Impact',
    definition: {
      type: 'threshold',
      match: { actions: ['USER_DEACTIVATED'] },
      count: 3,
      windowSeconds: 600,
      cooldownSeconds: 1800,
    },
  },
  {
    key: 'CONFIG_CHANGE_OUTSIDE_HOURS',
    title: 'Configuration change outside business hours',
    description: 'A configuration change before 08:00 or after 18:59 (workspace time zone).',
    severity: 'LOW',
    tactic: 'Defense Evasion',
    definition: {
      type: 'single',
      match: { actions: ['CONFIG_CHANGED'] },
      outsideHours: { start: 8, end: 19 },
      cooldownSeconds: 3600,
    },
  },
  {
    key: 'REFUND_SPIKE',
    title: 'Spike in refunds',
    description: '5 or more refunds issued by one person within 30 minutes.',
    severity: 'MEDIUM',
    tactic: 'Impact',
    definition: {
      type: 'threshold',
      match: { actions: ['REFUND_ISSUED'] },
      count: 5,
      windowSeconds: 1800,
      cooldownSeconds: 3600,
    },
  },
];

// A mistake in the code's own rules should fail loudly the first time anything loads them
// (and in tests), not quietly produce a rule that never fires.
export function validateLibrary(): void {
  for (const { key, ...body } of [...DEFAULT_RULES, ...RULE_LIBRARY]) {
    const parsed = ruleBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`Library rule ${key} is invalid: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }
  }
}
