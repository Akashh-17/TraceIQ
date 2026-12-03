// src/workers/events.worker.ts
//
// Events Worker (The Background Chef)
// =====================================
// Why this file exists:
// The API's job ends the moment it drops the event into the Queue.
// Someone still needs to pick up those jobs and write them to PostgreSQL.
// That someone is this Worker.
//
// Architecture role:
// This is the CONSUMER side of the producer-consumer pattern.
// The Worker runs as a completely separate process from the API server.
// It listens to the 'audit-events' queue 24/7 and processes one job at a time.
//
// Why keep it separate from the API?
// If the API crashes, the Worker keeps running and draining the queue.
// If the Worker crashes, the API keeps accepting jobs into the queue.
// They are decoupled — neither process depends on the other being alive.
//
// Retry Behaviour:
// If this processor throws an error, BullMQ catches it and retries
// the job based on the configuration set in queue.ts (3 attempts, exponential backoff).
// A job that fails all 3 attempts is not deleted: it stays in Redis's failed list, and
// `npm run replay:failed` sends it back once the cause is fixed.

import { Worker, Job } from 'bullmq';
import { redisConnection } from '../config/queue';
import { redisClient } from '../config/redis';
import { eventRepository } from '../models/event.repository';
import { cacheService } from '../services/cache.service';
import { Prisma } from '@prisma/client';
import { workerLogger } from '../config/logger';
import { embeddingService } from '../modules/ai/embedding.service';
import { DetectionEngine } from '../modules/detection/detection.engine';
import { RuleCatalog } from '../modules/detection/rule.catalog';
import { env } from '../config/env';

// The detection rules need a real ioredis client (multi, zadd, eval...).
// redisConnection is only BullMQ's connection *options*, not a client.
// Each workspace has its own rules (stored in the database, editable in the dashboard); the
// catalog hands the engine the right ones and reloads them when an admin changes them.
const ruleCatalog = new RuleCatalog(redisClient);
const detectionEngine = new DetectionEngine(redisClient, tenantId => ruleCatalog.getRules(tenantId));

// The shape of data we expect inside every job.
// Must match exactly what EventsService pushes into the queue.
interface AuditEventJobData {
  eventId:       string;
  occurredAt:    string; // ISO timestamp: when the action happened (set by the API)
  tenantId:      string;
  actor:         string;
  action:        string;
  resourceType:  string;
  resourceId:    string;
  sourceService: string;
  metadata?:     Record<string, unknown>;
}

// The processor function — called by BullMQ for every job it dequeues.
// If this throws, BullMQ marks the job as failed and schedules a retry.
// If this returns, BullMQ marks the job as completed.
async function processAuditEvent(job: Job<AuditEventJobData>): Promise<void> {
  const { eventId, occurredAt, tenantId, actor, action, resourceType, resourceId, sourceService, metadata } = job.data;

  workerLogger.info(
    { jobId: job.id, action, actor, tenantId },
    'Processing job'
  );

  const eventTime = new Date(occurredAt);

  // The plain-English sentence the AI reads (cheap, no network call).
  const nlRepresentation = embeddingService.generateNaturalLanguageRepresentation({
    actor, action, resourceType, resourceId, sourceService, metadata
  });

  // 1. Save the event FIRST, so it shows up in the audit log straight away.
  // Safe to retry: saving uses the ID fixed by the API, so a retried job finds the
  // row from its earlier attempt instead of inserting a duplicate.
  const savedEvent = await eventRepository.create({
    id: eventId,
    createdAt: eventTime,
    tenantId,
    actor,
    action,
    resourceType,
    resourceId,
    sourceService,
    metadata: metadata as Prisma.InputJsonValue | undefined,
    nlRepresentation,
  });

  // 2. Run the deterministic detection engine: alerts must never wait on anything slow.
  // On a retry this runs again for the same event. That is safe: every rule has a
  // cooldown, and the brute-force window stores each event ID only once.
  await detectionEngine.runDetections({
    ...job.data,
    id: savedEvent.id,
    occurredAt: savedEvent.createdAt,
  });

  // 3. Cache invalidation: this tenant's cached "recent events" and "stats" are now
  // stale. Delete them so the next dashboard read fetches fresh data from PostgreSQL.
  await cacheService.invalidateTenant(tenantId);

  // 4. Last and best-effort: the embedding for the AI's semantic search. It calls
  // Gemini (with retries), which can take seconds or fail. By now the event and its
  // alerts are already saved, so a failure here only leaves this one event out of
  // semantic search. Only live events are embedded (at most EMBED_MAX_AGE_MINUTES old):
  // embedding a large historical import would use up Gemini's free quota.
  const embedCutoff = Date.now() - env.embedMaxAgeMinutes * 60 * 1000;
  if (eventTime.getTime() >= embedCutoff) {
    try {
      const embedding = await embeddingService.generateEmbedding(nlRepresentation);
      if (embedding.length > 0) await eventRepository.setEmbedding(eventId, tenantId, embedding);
    } catch (err) {
      workerLogger.warn({ jobId: job.id, err }, 'Embedding skipped; the event is saved without it');
    }
  }

  workerLogger.info(
    { jobId: job.id, action },
    'Job completed: saved to DB and cache invalidated'
  );
}

// Create the Worker — registers our processor function with BullMQ.
// BullMQ will continuously poll Redis for new 'audit-events' jobs
// and call processAuditEvent for each one.
export const eventsWorker = new Worker<AuditEventJobData>(
  'audit-events',
  processAuditEvent,
  {
    connection: redisConnection,
    concurrency: env.workerConcurrency, // jobs processed in parallel (WORKER_CONCURRENCY, default 5)
  }
);

// Lifecycle event listeners — useful for monitoring and debugging
eventsWorker.on('completed', (job: Job) => {
  workerLogger.info({ jobId: job.id }, 'Job completed successfully');
});

eventsWorker.on('failed', (job: Job | undefined, err: Error) => {
  workerLogger.error(
    { jobId: job?.id, err: err.message, stack: err.stack },
    'Job failed'
  );
});

eventsWorker.on('error', (err: Error) => {
  workerLogger.error({ err: err.message, stack: err.stack }, 'Worker error');
});
