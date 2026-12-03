// src/services/events.service.ts
//
// SERVICE — the business logic layer (Producer in Phase 5)
// =========================================================
// Why this file exists:
// The Controller validates the HTTP request and extracts the tenantId.
// The Repository knows how to write to PostgreSQL.
// The Service is the bridge — it decides WHAT to do with the data.
//
// Phase 5 Architecture Change:
// BEFORE (Phase 3):  Service → Repository → PostgreSQL  (synchronous, blocking)
// AFTER  (Phase 5):  Service → BullMQ Queue → 202 immediately
//                    (Worker picks it up in background → Repository → PostgreSQL)
//
// Why doesn't the Service call the Repository directly anymore?
// Because we are now asynchronous. The API must return 202 immediately.
// The actual DB write is the Worker's responsibility, not the Service's.
//
// The Service is now the PRODUCER.
// Its only job is: accept the data, drop it into the queue, return.

import crypto from 'crypto';
import { CreateEventDto } from '../types/event.types';
import { eventIdForKey } from '../utils/idempotency';
import { auditEventsQueue } from '../config/queue';
import { env } from '../config/env';

// Builds the queue job for one validated event.
// The event's ID and timestamp are fixed here, before queueing:
// - eventId: if the worker fails half-way and BullMQ retries the job, the retry
//   saves under the same ID, so the event can never be stored twice.
// - occurredAt: when the action happened — the customer's occurred_at if they sent
//   one, otherwise the moment TraceIQ received it. Never the moment the worker gets
//   round to it (the queue may be backed up).
function toJob(dto: CreateEventDto, tenantId: string, receivedAt: Date) {
  const eventId = dto.idempotency_key ? eventIdForKey(tenantId, dto.idempotency_key) : crypto.randomUUID();
  return {
    name: 'ingest-event',
    data: {
      eventId,
      occurredAt:    dto.occurred_at ? new Date(dto.occurred_at).toISOString() : receivedAt.toISOString(),
      tenantId,
      actor:         dto.actor,
      action:        dto.action,
      resourceType:  dto.resource_type,
      resourceId:    dto.resource_id,
      sourceService: dto.source_service,
      metadata:      dto.metadata,
    },
    opts: { jobId: eventId },
  };
}

export class EventsService {

  // Backpressure: is there room in the queue for `incoming` more events?
  // Senders can push events far faster than the worker processes them (a historical
  // import sends thousands per second). Without a limit, the backlog would keep growing
  // in Redis memory. When it is full, the controller answers 503 + Retry-After and the
  // sender waits — nothing is lost, it just slows down to the worker's pace.
  async queueHasRoomFor(incoming: number): Promise<boolean> {
    const counts = await auditEventsQueue.getJobCounts('waiting', 'delayed');
    const backlog = (counts['waiting'] ?? 0) + (counts['delayed'] ?? 0);
    return backlog + incoming <= env.maxQueueBacklog;
  }

  // tenantId is passed by the Controller — the Service never reads HTTP headers or env vars.
  // This keeps the Service reusable from any context (HTTP, CLI, cron jobs, etc.)
  async createEvent(
    dto: CreateEventDto,
    tenantId: string
  ): Promise<{ queued: boolean; eventId: string }> {
    const job = toJob(dto, tenantId, new Date());

    // Push the job into the BullMQ queue.
    // This writes to Redis (~1ms) and returns immediately.
    // The Controller will respond with 202 Accepted.
    // The Worker will read this job from Redis and write to PostgreSQL in the background.
    await auditEventsQueue.add(job.name, job.data, job.opts);

    return { queued: true, eventId: job.data.eventId };
  }

  // Queues many events in one Redis round trip (addBulk) instead of one per event.
  // The events are already validated; the IDs come back in the same order.
  async createEvents(dtos: CreateEventDto[], tenantId: string): Promise<string[]> {
    const receivedAt = new Date();
    const jobs = dtos.map(dto => toJob(dto, tenantId, receivedAt));
    await auditEventsQueue.addBulk(jobs);
    return jobs.map(job => job.data.eventId);
  }
}

export const eventsService = new EventsService();