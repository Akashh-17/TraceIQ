// src/types/event.types.ts
//
// Two exports:
//   CreateEventSchema — Zod schema that validates incoming API request bodies
//   CreateEventDto    — TypeScript type inferred FROM that schema (no duplication)
//
// ZOD = validation + TypeScript type in one.
// You write the schema once. Zod validates at runtime AND gives you the type.
// You never write a separate interface for the same shape.

import { z } from 'zod/v4';
import { env } from '../config/env';

// Small allowance for the sender's clock being slightly ahead of ours.
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

// The largest number of events accepted in one batch request.
export const MAX_BATCH_SIZE = 500;

export const CreateEventSchema = z.object({
  // Valid: "admin@company.com" | Invalid: "admin", "admin@"
  actor: z
    .string({ error: 'actor is required' })
    .email('actor must be a valid email address'),

  // Must be UPPERCASE_WITH_UNDERSCORES
  // Valid: TRANSACTION_APPROVED, LOGIN_FAILED | Invalid: loginFailed, "login failed"
  action: z
    .string({ error: 'action is required' })
    .regex(
      /^[A-Z][A-Z0-9_]*$/,
      'action must be uppercase letters, numbers, and underscores only (e.g. TRANSACTION_APPROVED)'
    ),

  resource_type: z
    .string({ error: 'resource_type is required' })
    .min(1, 'resource_type cannot be empty'),

  resource_id: z
    .string({ error: 'resource_id is required' })
    .min(1, 'resource_id cannot be empty'),

  // Optional freeform JSON — e.g. { "amount": 5000, "currency": "INR" }
  metadata: z.record(z.string(), z.unknown()).optional(),

  // Which internal service is sending this event?
  // Valid: AUTH_SERVICE, PAYMENTS_SERVICE | Invalid: authService, "auth service"
  source_service: z
    .string({ error: 'source_service is required' })
    .regex(
      /^[A-Z][A-Z0-9_]*$/,
      'source_service must be uppercase letters, numbers, and underscores only (e.g. AUTH_SERVICE)'
    ),

  // Optional: when the action actually happened, as an ISO 8601 timestamp
  // (e.g. "2026-11-20T09:15:00Z"). Lets a customer send events late or import history.
  // If omitted, the event is timed at the moment TraceIQ receives it.
  occurred_at: z
    .iso.datetime({ offset: true, error: 'occurred_at must be an ISO 8601 timestamp, e.g. 2026-11-20T09:15:00Z' })
    .refine(
      value => new Date(value).getTime() <= Date.now() + MAX_CLOCK_SKEW_MS,
      'occurred_at cannot be in the future'
    )
    .refine(
      value => new Date(value).getTime() >= Date.now() - env.maxEventAgeDays * 24 * 60 * 60 * 1000,
      `occurred_at cannot be more than ${env.maxEventAgeDays} days in the past`
    )
    .optional(),

  // Optional: a unique string the SENDER chooses for this event (e.g. its own row ID).
  // If a request times out and is sent again, the same key maps to the same event, so
  // the retry cannot store it twice. Without a key, a retried request makes new events.
  idempotency_key: z
    .string()
    .min(1, 'idempotency_key cannot be empty')
    .max(200, 'idempotency_key can be at most 200 characters')
    .optional(),
});

// Batch body: { "events": [ ...up to 500 events... ] }.
// Each event is validated separately (see the controller), so one bad event
// doesn't reject the other 499.
export const CreateEventBatchSchema = z.object({
  events: z
    .array(z.unknown(), { error: 'events must be an array' })
    .min(1, 'events cannot be empty')
    .max(MAX_BATCH_SIZE, `A batch can contain at most ${MAX_BATCH_SIZE} events`),
});

// z.infer extracts the TypeScript type FROM the schema.
// Result is equivalent to writing this interface manually — but we don't have to:
//   { actor: string; action: string; resource_type: string;
//     resource_id: string; metadata?: Record<string,unknown>; source_service: string }
export type CreateEventDto = z.infer<typeof CreateEventSchema>;