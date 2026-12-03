import { embeddingService } from '../embedding.service';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { prisma } from '../../../config/prisma';

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Upper bounds for what the AI may ask for. The model chooses `limit` itself, so
// without a cap it could request thousands of rows — slow queries, and a prompt too
// big for the model's context window.
const MAX_EVENTS = 50;
const MAX_SEMANTIC_RESULTS = 20;

// Turns the model's requested limit into a safe whole number between 1 and max.
// (Enforced in code rather than in the schema, so it holds whatever the model sends.)
export function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  if (limit === undefined || !Number.isFinite(limit)) return fallback;
  return Math.min(Math.max(Math.trunc(limit), 1), max);
}

// Turns the model's optional "from"/"to" (ISO 8601 text) into a Prisma filter on the
// event time. Anything that isn't a valid date is ignored rather than failing the tool.
export function timeRange(from?: string, to?: string) {
  const gte = from ? new Date(from) : undefined;
  const lte = to ? new Date(to) : undefined;
  const range = {
    ...(gte && !Number.isNaN(gte.getTime()) && { gte }),
    ...(lte && !Number.isNaN(lte.getTime()) && { lte }),
  };
  return Object.keys(range).length > 0 ? { createdAt: range } : {};
}

// Embeddings are long lists of numbers: useless to the model and they'd fill its context.
function withoutEmbedding<T extends { embedding?: unknown }>(event: T) {
  const { embedding, ...rest } = event;
  return rest;
}

// What every event-listing tool returns: the events, plus whether MORE matched than were
// returned. Without that flag the model can't tell "these are all the failed logins"
// from "these are the first 20 of 3,000", and might claim coverage it doesn't have.
export function eventList(events: unknown[], moreAvailable: boolean): string {
  return JSON.stringify({
    returned: events.length,
    moreAvailable,
    ...(moreAvailable && {
      note: 'More events match than were returned. Narrow the time range, or say your findings cover only these events.',
    }),
    events,
  });
}

const timeArgs = {
  from: z.string().optional().describe('Only events at or after this time (ISO 8601 UTC, e.g. 2026-11-24T00:00:00Z)'),
  to: z.string().optional().describe('Only events at or before this time (ISO 8601 UTC)'),
};

/**
 * Creates tenant-scoped tools for a single investigation.
 * tenantId is closed over — the LLM can never supply or override it.
 */
export function createTools(tenantId: string) {
  const getDetectionsTool = tool(
    async ({ actor }) => {
      const detections = await prisma.detection.findMany({
        where: { tenantId, actor },
        orderBy: { triggeredAt: 'desc' },
        take: 10,
      });
      return JSON.stringify(detections);
    },
    {
      name: 'get_detections',
      description: 'Retrieves triggered backend security detections (alerts/risks) for a specific actor.',
      schema: z.object({
        actor: z.string().describe('The email or ID of the actor to investigate'),
      }),
    }
  );

  const exactSearchTool = tool(
    async ({ actor, action, from, to, limit }) => {
      const take = clampLimit(limit, 20, MAX_EVENTS);
      // One extra row tells us whether more events matched than we return.
      const rows = await prisma.auditEvent.findMany({
        where: {
          tenantId,
          ...(actor && { actor }),
          ...(action && { action }),
          ...timeRange(from, to),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      });
      return eventList(rows.slice(0, take).map(withoutEmbedding), rows.length > take);
    },
    {
      name: 'exact_search',
      description: 'Queries the audit log for exact matches (e.g. all events by a specific actor or action), newest first, optionally within a time range. Says if more events matched than were returned.',
      schema: z.object({
        actor: z.string().optional().describe('Filter by actor (email or ID)'),
        action: z.string().optional().describe('Filter by action name (e.g. LOGIN_FAILED)'),
        ...timeArgs,
        limit: z.number().optional().describe(`Max number of events to return (up to ${MAX_EVENTS})`),
      }),
    }
  );

  const semanticSearchTool = tool(
    async ({ concept, from, to, limit }) => {
      const queryEmbedding = await embeddingService.generateEmbedding(concept);
      if (!queryEmbedding || queryEmbedding.length === 0) {
        return JSON.stringify({ events: [], note: 'Semantic search is unavailable right now. Use exact_search or get_timeline.' });
      }

      // Only events that HAVE an embedding can be compared. Without this filter, events
      // with no embedding scored 0 and could still be returned as "matches" with no
      // relevance at all. (Only live events are embedded; history is searchable by filters.)
      const candidates = await prisma.auditEvent.findMany({
        where: { tenantId, embedding: { isEmpty: false }, ...timeRange(from, to) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500,
      });
      if (candidates.length === 0) {
        return JSON.stringify({
          events: [],
          note: 'No events in this range have embeddings (only recent live events are embedded). Use exact_search or get_timeline instead.',
        });
      }

      const results = candidates
        .map(event => ({ event, score: cosineSimilarity(queryEmbedding, event.embedding) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, clampLimit(limit, 5, MAX_SEMANTIC_RESULTS))
        .map(({ event, score }) => ({ ...withoutEmbedding(event), similarityScore: score }));

      return JSON.stringify({
        searchedRecentEvents: candidates.length, // the newest 500 embedded events at most
        events: results,
      });
    },
    {
      name: 'semantic_search',
      description: 'AI semantic search (RAG): finds recent events related to a fuzzy concept (e.g. "unauthorized access"). Only covers recent live events that have embeddings; use exact_search for history.',
      schema: z.object({
        concept: z.string().describe('The natural language concept to search for'),
        ...timeArgs,
        limit: z.number().optional().describe(`Max number of events to return (up to ${MAX_SEMANTIC_RESULTS})`),
      }),
    }
  );

  const getTimelineTool = tool(
    async ({ actor, from, to, limit }) => {
      const take = clampLimit(limit, 20, MAX_EVENTS);
      // Fetch the NEWEST events (desc + take), then flip them into time order.
      // Sorting ascending with take would return the actor's oldest events instead,
      // which for an investigation means weeks-old activity rather than the incident.
      const rows = await prisma.auditEvent.findMany({
        where: { tenantId, actor, ...timeRange(from, to) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      });
      const events = rows.slice(0, take).reverse().map(withoutEmbedding);
      return eventList(events, rows.length > take);
    },
    {
      name: 'get_timeline',
      description: 'Gets an actor\'s audit events in time order (the most recent ones, optionally within a time range) to build a timeline. Says if older events were left out.',
      schema: z.object({
        actor: z.string().describe('The email or ID of the actor'),
        ...timeArgs,
        limit: z.number().optional().describe(`Max events to return (up to ${MAX_EVENTS})`),
      }),
    }
  );

  return [getDetectionsTool, exactSearchTool, semanticSearchTool, getTimelineTool];
}
