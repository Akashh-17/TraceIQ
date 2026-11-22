import { DetectionRule, AuditEventJobData, DetectionContext, TriggerResult } from './detection.types';
import { prisma } from '../../config/prisma';
import { hourInTimeZone } from '../../utils/time.utils';

// Rules only decide whether an event looks suspicious. The cooldown that stops one
// attack from raising dozens of alerts is applied by the engine, after the alert is
// saved, so a failed save can never silence the rule.

export const detectionRules: DetectionRule[] = [
  // 1. Brute Force Rule (Stateful)
  {
    name: 'MULTIPLE_FAILED_LOGINS',
    description: 'Detects 5 failed logins within 10 minutes from the same actor.',
    severity: 'HIGH',
    enabled: true,
    evaluate: async (event: AuditEventJobData, ctx: DetectionContext): Promise<TriggerResult | null> => {
      if (event.action !== 'LOGIN_FAILED') return null;

      const redisKey = `detect:bruteforce:${ctx.tenantId}:${ctx.actor}`;
      const eventTime = ctx.occurredAt.getTime();
      const windowStart = eventTime - 10 * 60 * 1000; // 10 minutes before this event

      // MULTI runs all four commands as one atomic step, so two workers handling
      // failures for the same actor at the same moment can't interleave and miscount.
      const results = await ctx.redisClient
        .multi()
        .zadd(redisKey, eventTime, ctx.eventId)     // add this failure (score = its time)
        .zremrangebyscore(redisKey, 0, windowStart) // drop failures older than 10 minutes
        .expire(redisKey, 600)                      // keep the key alive for one window
        // The failures in THIS event's 10-minute window. Bounded on both sides because
        // the worker processes jobs in parallel, so a later failure may already be stored.
        .zrangebyscore(redisKey, windowStart, eventTime)
        .exec();

      const supportingEventIds = (results?.[3]?.[1] as string[] | undefined) ?? [];

      if (supportingEventIds.length >= 5) {
        return {
          ruleName: 'MULTIPLE_FAILED_LOGINS',
          ruleDescription: 'Actor exceeded 5 failed login attempts in 10 minutes.',
          severity: 'HIGH',
          actor: ctx.actor,
          supportingEventIds,
          metadata: { failureCount: supportingEventIds.length },
          cooldownKey: `debounce:bruteforce:${ctx.tenantId}:${ctx.actor}`,
          cooldownSeconds: 900, // one alert per actor per 15 minutes
        };
      }
      return null;
    },
  },

  // 2. Bulk Data Export (Stateless)
  {
    name: 'BULK_DATA_EXPORT',
    description: 'Detects a data export involving more than 1000 records.',
    severity: 'MEDIUM',
    enabled: true,
    evaluate: async (event: AuditEventJobData, ctx: DetectionContext): Promise<TriggerResult | null> => {
      if (event.action !== 'DATA_EXPORTED') return null;

      const recordsCount = event.metadata?.recordsCount;
      if (typeof recordsCount === 'number' && recordsCount > 1000) {
        return {
          ruleName: 'BULK_DATA_EXPORT',
          ruleDescription: `Actor exported ${recordsCount} records at once.`,
          severity: 'MEDIUM',
          actor: ctx.actor,
          supportingEventIds: [ctx.eventId],
          metadata: { recordsCount },
          cooldownKey: `debounce:bulk_export:${ctx.tenantId}:${ctx.actor}`,
          cooldownSeconds: 3600, // one alert per actor per hour
        };
      }
      return null;
    },
  },

  // 3. After-Hours Admin Access (Stateless, time-based)
  {
    name: 'AFTER_HOURS_ADMIN_ACTIVITY',
    description: 'Detects admin activity outside business hours (08:00–18:59 in the company\'s time zone).',
    severity: 'LOW',
    enabled: true,
    evaluate: async (event: AuditEventJobData, ctx: DetectionContext): Promise<TriggerResult | null> => {
      // Look up the actor's actual role from the database.
      // We never trust event.metadata.role because it is caller-controlled.
      const user = await prisma.user.findFirst({
        where: { email: ctx.actor, tenantId: ctx.tenantId },
        select: { role: true },
      });

      if (!user || (user.role !== 'TENANT_ADMIN' && user.role !== 'SUPER_ADMIN')) return null;

      // "After hours" depends on where the company is: 23:00 UTC is 04:30 in India.
      // Each tenant stores its own time zone, and we use the event's own timestamp.
      const tenant = await prisma.tenant.findUnique({
        where: { id: ctx.tenantId },
        select: { timeZone: true },
      });
      const timeZone = tenant?.timeZone ?? 'UTC';
      const hour = hourInTimeZone(ctx.occurredAt, timeZone);

      if (hour < 8 || hour > 18) {
        return {
          ruleName: 'AFTER_HOURS_ADMIN_ACTIVITY',
          ruleDescription: `Admin activity detected at hour ${hour} (${timeZone}).`,
          severity: 'LOW',
          actor: ctx.actor,
          supportingEventIds: [ctx.eventId],
          metadata: { hourOfDay: hour, timeZone },
          cooldownKey: `debounce:after_hours:${ctx.tenantId}:${ctx.actor}`,
          cooldownSeconds: 3600, // a late-night admin session raises one alert, not one per click
        };
      }
      return null;
    },
  },
];
