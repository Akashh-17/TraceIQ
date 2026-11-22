// The local hour (0–23) of an ISO timestamp in a time zone — the same calculation
// TraceIQ's after-hours rule uses.
export function hourOfDay(isoTimestamp: string, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date(isoTimestamp)));
}
