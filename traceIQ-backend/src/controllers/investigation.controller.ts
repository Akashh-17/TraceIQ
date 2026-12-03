import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { aiOrchestratorService, type InvestigateInput } from '../modules/ai/services/ai-orchestrator.service';
import { investigationRepository } from '../models/investigation.repository';
import { AppError } from '../middlewares/errorHandler';
import type { AgentEvent } from '../modules/ai/agent.types';

const investigateSchema = z.object({
  query: z.string().trim().min(5, 'Ask a question of at least 5 characters').max(500, 'Questions can be at most 500 characters'),
  actor: z.string().max(320).optional(),
  incidentId: z.uuid().optional(),
  threadId: z.uuid().optional(),
});

function inputFrom(req: Request): InvestigateInput {
  const tenantId = req.user?.tenantId ?? (req as any).tenantId;
  if (!tenantId) throw new AppError('Tenant context missing.', 401);
  const parsed = investigateSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid request', 400);
  return { tenantId, userId: req.user?.userId, ...parsed.data };
}

// POST /ai/investigate — run an investigation and reply when it is finished.
export const investigate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const run = await aiOrchestratorService.investigate(inputFrom(req));
    res.status(200).json({ success: true, data: run });
  } catch (error) {
    next(error);
  }
};

// POST /ai/investigate/stream — the same, but reports each step as it happens (server-sent
// events), so the screen shows the plan and the work instead of a spinner.
export const investigateStream = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  let input: InvestigateInput;
  try {
    input = inputFrom(req); // a bad request is a normal error reply, before the stream starts
  } catch (error) {
    next(error);
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // tell proxies (nginx) not to hold the events back
  });
  res.flushHeaders();

  let failed = false;
  const send = (event: AgentEvent) => {
    if (event.type === 'error') failed = true;
    if (!res.writableEnded && !res.destroyed) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  };
  // A comment line now and then keeps idle connections from being closed in the middle of a slow step.
  const heartbeat = setInterval(() => { if (!res.writableEnded) res.write(': keep-alive\n\n'); }, 15_000);

  try {
    await aiOrchestratorService.investigate(input, send);
  } catch (error) {
    // Failures during the run were already reported; this covers ones before it started
    // (AI not configured, incident not found).
    if (!failed) send({ type: 'error', message: error instanceof AppError ? error.message : 'The investigation could not be completed.' });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
};

const tenantOf = (req: Request) => {
  const tenantId = req.user?.tenantId ?? (req as any).tenantId;
  if (!tenantId) throw new AppError('Tenant context missing.', 401);
  return tenantId as string;
};

// GET /ai/investigate/history — newest first; filter by incident, person or conversation.
export const listInvestigations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = tenantOf(req);
    const limit = Math.min(Number(req.query['limit']) || 20, 50);
    const cursor = req.query['cursor'] as string | undefined;
    const str = (k: string) => (typeof req.query[k] === 'string' && req.query[k] ? (req.query[k] as string) : undefined);
    const uuid = (k: string) => { const v = str(k); return v && z.uuid().safeParse(v).success ? v : undefined; };

    const rows = await investigationRepository.findMany(tenantId, limit, cursor, {
      incidentId: uuid('incidentId'),
      threadId: uuid('threadId'),
      actor: str('actor'),
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    res.status(200).json({
      success: true,
      data: await aiOrchestratorService.present(tenantId, page),
      meta: { hasMore, nextCursor: hasMore ? page[page.length - 1]?.id : undefined },
    });
  } catch (error) {
    next(error);
  }
};

// GET /ai/investigate/:id — one run, with the events it cites (also how a client polls a run
// whose stream it lost).
export const getInvestigation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = tenantOf(req);
    const id = z.uuid().safeParse(req.params['id']);
    const row = id.success ? await investigationRepository.findOne(tenantId, id.data) : null;
    if (!row) throw new AppError('Investigation not found', 404);
    const [run] = await aiOrchestratorService.present(tenantId, [row]);
    res.status(200).json({ success: true, data: run });
  } catch (error) {
    next(error);
  }
};
