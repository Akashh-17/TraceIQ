import type { Investigation } from '@prisma/client';
import type { Claim, Step, Verification } from './agent.types';

export interface CitedEvent {
  id: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  sourceService: string;
  createdAt: Date;
}

// An investigation run as the API returns it.
export function toRun(row: Investigation, events: Map<string, CitedEvent>) {
  // Runs saved before claims existed only have plain sentences: show them without citations.
  const findings: Claim[] = Array.isArray(row.claims)
    ? (row.claims as unknown as Claim[])
    : row.findings.map(text => ({ text, evidenceEventIds: [] }));
  const evidence = row.evidenceEventIds.map(id => events.get(id)).filter((e): e is CitedEvent => !!e);

  return {
    id: row.id,
    threadId: row.threadId ?? row.id,
    incidentId: row.incidentId,
    query: row.query,
    actor: row.actor,
    status: row.status,
    summary: row.summary,
    findings,
    recommendations: row.recommendations,
    evidenceEventIds: row.evidenceEventIds,
    evidence,
    toolCalls: (row.toolCalls as { name: string; args: unknown }[] | null) ?? [],
    plan: (row.plan as string[] | null) ?? [],
    steps: (row.steps as Step[] | null) ?? [],
    verification: (row.verification as Verification | null) ?? null,
    error: row.error,
    durationMs: row.durationMs,
    createdAt: row.createdAt,
  };
}

export type InvestigationRun = ReturnType<typeof toRun>;
