import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { Claim, Step, Verification } from '../modules/ai/agent.types';

export type StartRunInput = {
  id: string;
  tenantId: string;
  threadId: string;
  query: string;
  actor?: string | null;
  incidentId?: string | null;
  requestedById?: string | null;
};

export type CompleteRunInput = {
  summary: string;
  claims: Claim[];
  recommendations: string[];
  evidenceEventIds: string[];
  toolCalls: { name: string; args: unknown }[];
  plan: string[];
  steps: Step[];
  verification: Verification;
  durationMs: number;
};

export type RunFilter = { incidentId?: string; actor?: string; threadId?: string };

const json = (v: unknown) => v as Prisma.InputJsonValue;

export class InvestigationRepository {
  // A run exists from the moment it starts, so a crash or a closed tab still leaves a record.
  async start(data: StartRunInput) {
    return prisma.investigation.create({
      data: {
        id: data.id,
        tenantId: data.tenantId,
        threadId: data.threadId,
        query: data.query,
        actor: data.actor ?? null,
        incidentId: data.incidentId ?? null,
        requestedById: data.requestedById ?? null,
        status: 'RUNNING',
        summary: '',
      },
    });
  }

  async complete(tenantId: string, id: string, r: CompleteRunInput) {
    return prisma.investigation.update({
      where: { id, tenantId },
      data: {
        status: 'COMPLETE',
        summary: r.summary,
        // `findings` keeps the plain sentences (older screens and exports read it);
        // `claims` carries the same findings with the events behind each one.
        findings: r.claims.map(c => c.text),
        claims: json(r.claims),
        recommendations: r.recommendations,
        evidenceEventIds: r.evidenceEventIds,
        toolCalls: json(r.toolCalls),
        plan: json(r.plan),
        steps: json(r.steps),
        verification: json(r.verification),
        durationMs: r.durationMs,
      },
    });
  }

  async fail(tenantId: string, id: string, error: string, plan: string[], steps: Step[], durationMs: number) {
    return prisma.investigation.update({
      where: { id, tenantId },
      data: { status: 'FAILED', error, plan: json(plan), steps: json(steps), durationMs },
    });
  }

  // A run that was still RUNNING when the server stopped will never finish; mark it failed
  // instead of leaving it spinning forever.
  async failStale(olderThanMs: number) {
    return prisma.investigation.updateMany({
      where: { status: 'RUNNING', createdAt: { lt: new Date(Date.now() - olderThanMs) } },
      data: { status: 'FAILED', error: 'The server stopped before this investigation finished.' },
    });
  }

  async findOne(tenantId: string, id: string) {
    return prisma.investigation.findFirst({ where: { id, tenantId } });
  }

  async findMany(tenantId: string, limit = 20, cursor?: string, filter: RunFilter = {}) {
    return prisma.investigation.findMany({
      where: {
        tenantId,
        ...(filter.incidentId && { incidentId: filter.incidentId }),
        ...(filter.actor && { actor: filter.actor }),
        ...(filter.threadId && { threadId: filter.threadId }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], // id breaks ties, so cursor pages are stable
      take: limit + 1,
      ...(cursor && { skip: 1, cursor: { id: cursor } }),
    });
  }

  // The finished runs of one conversation, oldest first.
  async thread(tenantId: string, threadId: string, limit = 3) {
    const rows = await prisma.investigation.findMany({
      where: { tenantId, threadId, status: 'COMPLETE' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.reverse();
  }

  // The events cited by a set of runs, in one query (tenant-scoped).
  async eventsByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return prisma.auditEvent.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, actor: true, action: true, resourceType: true, resourceId: true, sourceService: true, createdAt: true },
    });
  }
}

export const investigationRepository = new InvestigationRepository();
