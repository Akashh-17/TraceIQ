import crypto from 'crypto';

// The event ID for a sender-chosen idempotency key. It is DERIVED from the key (and the
// tenant), so sending the same key again gives the same ID: the queue ignores a job ID it
// already has, and the worker's upsert ignores an ID that is already saved. Including the
// tenant means two companies using the same key can never touch each other's events.
// The hash is shaped as a UUID because event IDs are stored in a UUID column.
export function eventIdForKey(tenantId: string, key: string): string {
  const hex = crypto.createHash('sha256').update(`${tenantId}:${key}`).digest('hex');
  // Mark it as a name-based (version 5 style) UUID with the standard variant bits.
  const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
