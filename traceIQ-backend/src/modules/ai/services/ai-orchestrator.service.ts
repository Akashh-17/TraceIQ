import { randomUUID } from 'node:crypto';
import { createInvestigationGraph } from '../graph/investigation.graph';
import { geminiLlm } from '../llm';
import { incidentContext, threadHistory } from '../context';
import { toRun, type CitedEvent, type InvestigationRun } from '../run.serialize';
import type { AgentEvent, AgentLlm, Emit, Step } from '../agent.types';
import type { AgentRuntime } from '../runtime';
import { investigationRepository } from '../../../models/investigation.repository';
import { incidentRepository } from '../../../models/incident.repository';
import { logger } from '../../../config/logger';
import { env } from '../../../config/env';
import { AppError } from '../../../middlewares/errorHandler';

export interface InvestigateInput {
  tenantId: string;
  userId?: string;
  query: string;
  actor?: string;
  incidentId?: string; // start from a case: the agent is told what the alerts were
  threadId?: string;   // continue a conversation: the agent is told what was already found
}

const noop: Emit = () => {};

export class AIOrchestratorService {
  /** Looks up the events cited by runs and turns the rows into API objects (one query). */
  async present(tenantId: string, rows: Parameters<typeof toRun>[0][]): Promise<InvestigationRun[]> {
    const ids = [...new Set(rows.flatMap(r => r.evidenceEventIds))];
    const events = new Map<string, CitedEvent>((await investigationRepository.eventsByIds(tenantId, ids)).map(e => [e.id, e]));
    return rows.map(r => toRun(r, events));
  }

  /**
   * Runs one investigation. It is saved as RUNNING first, streams what it does through `emit`,
   * and ends COMPLETE or FAILED: a run is a record, not just an answer. A closed browser tab
   * does not stop it (the emit just goes nowhere), so the finished run is there on reload.
   */
  async investigate(input: InvestigateInput, emit: Emit = noop, llm: AgentLlm = geminiLlm): Promise<InvestigationRun> {
    if (llm === geminiLlm && !env.googleApiKey) {
      throw new AppError('AI investigation is not configured. Set GOOGLE_API_KEY in the backend .env file.', 503);
    }
    const { tenantId } = input;

    // The case it starts from: scopes the question and supplies the alerts as context.
    let context = '';
    let actor = input.actor;
    if (input.incidentId) {
      const incident = await incidentRepository.findDetail(tenantId, input.incidentId);
      if (!incident) throw new AppError('Incident not found', 404);
      context = incidentContext(incident);
      actor ??= incident.actor;
    }

    // The conversation it continues. An unknown thread is simply a new one.
    const earlier = input.threadId ? await investigationRepository.thread(tenantId, input.threadId) : [];
    const threadId = earlier.length > 0 ? input.threadId! : randomUUID();
    const history = threadHistory(earlier.map(r => ({
      query: r.query,
      summary: r.summary,
      findings: r.findings,
    })));
    actor ??= earlier[earlier.length - 1]?.actor ?? undefined;

    const id = randomUUID();
    await investigationRepository.start({
      id, tenantId, threadId, query: input.query, actor: actor ?? null,
      incidentId: input.incidentId ?? earlier[earlier.length - 1]?.incidentId ?? null,
      requestedById: input.userId ?? null,
    });
    emit({ type: 'run', id, threadId });
    logger.info({ query: input.query, actor, incidentId: input.incidentId }, `Starting AI investigation for tenant ${tenantId}`);

    // Remember the plan and steps as they go by, to save with the run.
    const steps: Step[] = [];
    let plan: string[] = [];
    const record: Emit = (e: AgentEvent) => {
      if (e.type === 'step_end') steps.push(e.step);
      if (e.type === 'plan') plan = e.steps;
      try { emit(e); } catch { /* the viewer went away; the run carries on */ }
    };

    const started = Date.now();
    try {
      // Questions like "why did this person..." only make sense if the model knows who "this person" is.
      const fullQuery = actor ? `Person under investigation: ${actor}\n\n${input.query}` : input.query;
      const runtime: AgentRuntime = { llm, emit: record };
      const state = await createInvestigationGraph(tenantId).invoke(
        { tenantId, query: fullQuery, context, history, messages: [] } as any,
        { recursionLimit: 12, configurable: { runtime } },
      );
      const report = state.finalReport;

      const row = await investigationRepository.complete(tenantId, id, {
        summary: report.summary,
        claims: report.findings,
        recommendations: report.recommendations,
        evidenceEventIds: report.evidenceEventIds,
        toolCalls: report.toolCalls,
        plan, steps,
        verification: report.verification,
        durationMs: Date.now() - started,
      });
      const [run] = await this.present(tenantId, [row]);
      record({ type: 'done', run });
      return run!;
    } catch (error) {
      logger.error({ err: error }, 'Error during AI orchestration');
      const rateLimited = (error as { status?: number })?.status === 429;
      const message = rateLimited
        ? 'AI rate limit reached (free tier allows a few requests per minute). Wait a minute and try again.'
        : 'The investigation could not be completed. Try again in a moment.';
      await investigationRepository.fail(tenantId, id, message, plan, steps, Date.now() - started)
        .catch(err => logger.error({ err }, 'Could not record the failed investigation'));
      record({ type: 'error', message });
      throw new AppError(message, rateLimited ? 429 : 500);
    }
  }
}

export const aiOrchestratorService = new AIOrchestratorService();
