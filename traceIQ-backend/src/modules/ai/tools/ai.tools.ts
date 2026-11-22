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
    async ({ actor, action, limit }) => {
      const events = await prisma.auditEvent.findMany({
        where: {
          tenantId,
          ...(actor && { actor }),
          ...(action && { action }),
        },
        orderBy: { createdAt: 'desc' },
        take: clampLimit(limit, 20, MAX_EVENTS),
      });
      const cleanEvents = events.map((e) => {
        const { embedding, ...rest } = e as any;
        return rest;
      });
      return JSON.stringify(cleanEvents);
    },
    {
      name: 'exact_search',
      description: 'Queries the audit log database for exact matches (e.g. all events by a specific actor or action).',
      schema: z.object({
        actor: z.string().optional().describe('Filter by actor (email or ID)'),
        action: z.string().optional().describe('Filter by action name (e.g. LOGIN_FAILED)'),
        limit: z.number().optional().describe(`Max number of events to return (up to ${MAX_EVENTS})`),
      }),
    }
  );

  const semanticSearchTool = tool(
    async ({ concept, limit }) => {
      const queryEmbedding = await embeddingService.generateEmbedding(concept);
      if (!queryEmbedding || queryEmbedding.length === 0) return '[]';

      const candidates = await prisma.auditEvent.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });

      const scoredEvents = candidates.map((event) => {
        let score = 0;
        const emb = (event as any).embedding;
        if (emb && emb.length > 0) {
          score = cosineSimilarity(queryEmbedding, emb);
        }
        return { event, score };
      });

      scoredEvents.sort((a, b) => b.score - a.score);

      const results = scoredEvents.slice(0, clampLimit(limit, 5, MAX_SEMANTIC_RESULTS)).map(({ event, score }) => {
        const { embedding, ...rest } = event as any;
        return { ...rest, similarityScore: score };
      });

      return JSON.stringify(results);
    },
    {
      name: 'semantic_search',
      description: 'Performs an AI semantic search (RAG) to find events related to a fuzzy concept (e.g. "unauthorized access").',
      schema: z.object({
        concept: z.string().describe('The natural language concept to search for'),
        limit: z.number().optional().describe(`Max number of events to return (up to ${MAX_SEMANTIC_RESULTS})`),
      }),
    }
  );

  const getTimelineTool = tool(
    async ({ actor, limit }) => {
      // Fetch the NEWEST events (desc + take), then flip them into time order.
      // Sorting ascending with take would return the actor's oldest events instead,
      // which for an investigation means weeks-old activity rather than the incident.
      const events = await prisma.auditEvent.findMany({
        where: { tenantId, actor },
        orderBy: { createdAt: 'desc' },
        take: clampLimit(limit, 20, MAX_EVENTS),
      });
      events.reverse();
      const cleanEvents = events.map((e) => {
        const { embedding, ...rest } = e as any;
        return rest;
      });
      return JSON.stringify(cleanEvents);
    },
    {
      name: 'get_timeline',
      description: 'Gets chronological audit events for an actor to build a historical timeline.',
      schema: z.object({
        actor: z.string().describe('The email or ID of the actor'),
        limit: z.number().optional().describe(`Max events to return (up to ${MAX_EVENTS})`),
      }),
    }
  );

  return [getDetectionsTool, exactSearchTool, semanticSearchTool, getTimelineTool];
}
