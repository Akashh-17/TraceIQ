// Simulates one employee's day: log in, do their usual work, log out.

import type { ApiEvent, NextId } from './event.ts';
import type { Employee } from './people.ts';
import type { Random } from './random.ts';
import { ACTIVITIES, DAILY_ACTIONS } from './activities.ts';
import { HOUR } from './time.ts';

export interface DayContext {
  midnightUtc: number; // UTC moment of local midnight for this day
  isWeekend: boolean;
  random: Random;
  nextId: NextId;
}

// TraceIQ's after-hours rule flags workspace-admin activity before 08:00 or after 18:59.
// The admin's NORMAL day stays inside that window; only planted incidents go outside it.
const ADMIN_EARLIEST = 8.1;
const ADMIN_LATEST = 18.9;

export function simulateDay(employee: Employee, ctx: DayContext): ApiEvent[] {
  const { random, nextId } = ctx;

  // Most people don't work weekends; on weekdays a few are on leave.
  if (ctx.isWeekend ? !random.chance(0.06) : random.chance(0.04)) return [];

  let start = random.normal(employee.workStart, 0.3);
  let end = ctx.isWeekend
    ? start + random.float(1, 3) // a short weekend check-in
    : random.normal(employee.workEnd, 0.35);
  if (!ctx.isWeekend && !employee.isWorkspaceAdmin && random.chance(0.05)) end += random.float(1, 3); // overtime

  start = Math.max(start, 6);
  end = Math.min(Math.max(end, start + 2), 23.5);
  if (employee.isWorkspaceAdmin) {
    start = Math.max(start, ADMIN_EARLIEST);
    end = Math.min(end, ADMIN_LATEST);
  }

  const remote = random.chance(employee.remoteRate);
  const session = {
    ip: remote ? employee.homeIp : employee.officeIp,
    device: employee.device,
    location: remote ? employee.city : 'Office',
  };
  const sessionId = nextId('sess');

  const events: ApiEvent[] = [];
  const add = (hour: number, action: string, service: string, resourceType: string, resourceId: string, metadata?: Record<string, unknown>) => {
    events.push({
      actor: employee.email,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      source_service: service,
      ...(metadata && { metadata }),
      occurred_at: new Date(ctx.midnightUtc + hour * HOUR).toISOString(),
    });
  };

  // An occasional mistyped password (one or two tries), then a successful login.
  // Never close to the 5 failures that would look like an attack.
  if (random.chance(0.03)) {
    const failures = random.int(1, 2);
    for (let i = failures; i >= 1; i--) {
      add(start - i * 0.02, 'LOGIN_FAILED', 'AUTH_SERVICE', 'session', sessionId, { ...session, reason: 'wrong_password' });
    }
  }
  add(start, 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', sessionId, session);

  // The day's work, spread between login and logout, quieter over lunch.
  const volume = ctx.isWeekend ? 0.3 : 1;
  const count = Math.max(1, Math.round(DAILY_ACTIONS[employee.role] * employee.activity * random.float(0.7, 1.3) * volume));
  for (let i = 0; i < count; i++) {
    let hour = random.float(start + 0.05, end - 0.05);
    if (hour >= 13 && hour < 13.75 && random.chance(0.7)) hour = random.float(start + 0.05, end - 0.05);

    const activity = random.weighted(ACTIVITIES[employee.role]);
    add(hour, activity.action, activity.service, activity.resourceType, nextId(activity.idPrefix), activity.metadata?.(random));
  }

  add(end, 'LOGOUT', 'AUTH_SERVICE', 'session', sessionId, session);
  return events;
}
