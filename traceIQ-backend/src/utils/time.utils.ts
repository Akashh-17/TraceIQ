// Time zone helpers built on the standard Intl API (no extra libraries).

// True if the name is a real IANA time zone, e.g. "Asia/Kolkata" or "UTC".
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

// The hour of the day (0–23) that a moment in time falls on, in the given time zone.
// Example: 2026-01-01T20:30:00Z is hour 20 in "UTC" but hour 2 (next day) in "Asia/Kolkata".
export function hourInTimeZone(date: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(date);
  return Number(hour);
}
