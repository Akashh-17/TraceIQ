// Time zone helpers, using only the built-in Intl API.
//
// Work hours in the profile are local ("9:00 in India"), but events are sent in UTC.
// These helpers convert between the two for any IANA time zone.

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

// How far a time zone is ahead of UTC at a given moment, in ms (India: +5:30).
export function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find(p => p.type === type)!.value);
  const localAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return localAsUtc - Math.floor(instant / 1000) * 1000;
}

export interface LocalDate {
  year: number;
  month: number; // 1–12
  day: number;
}

// The calendar date at a given moment, as seen in the time zone.
export function localDateOf(instant: number, timeZone: string): LocalDate {
  const local = new Date(instant + zoneOffsetMs(instant, timeZone));
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() };
}

// The date `days` before the given date (calendar arithmetic, no time zones involved).
export function addDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day) + days * DAY);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

// 0 = Sunday … 6 = Saturday
export function weekdayOf(date: LocalDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

// The local hour of day (decimal, e.g. 13.5 = 13:30) at a moment, in the time zone.
export function localHourOf(instant: number, timeZone: string): number {
  const local = new Date(instant + zoneOffsetMs(instant, timeZone));
  return local.getUTCHours() + local.getUTCMinutes() / 60;
}

// The UTC moment of local midnight at the start of the given date.
// Two passes so it stays correct on days when daylight saving time changes.
export function localMidnightUtc(date: LocalDate, timeZone: string): number {
  const guess = Date.UTC(date.year, date.month - 1, date.day);
  const firstPass = guess - zoneOffsetMs(guess, timeZone);
  return guess - zoneOffsetMs(firstPass, timeZone);
}
