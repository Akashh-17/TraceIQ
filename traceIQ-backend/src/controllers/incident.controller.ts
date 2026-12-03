import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { incidentService } from '../services/incident.service';
import { riskService } from '../services/risk.service';

const ListSchema = z.object({
  // ACTIVE = open or being investigated: what the Incidents tab shows by default.
  status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED', 'ACTIVE']).optional(),
  actor: z.string().trim().min(1).max(200).optional(),
  // "me" is turned into the caller's own id below.
  assignee: z.union([z.literal('me'), z.string().uuid()]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(15),
  cursor: z.string().uuid().optional(),
});

const UpdateSchema = z.object({
  status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED']).optional(),
  resolution: z.enum(['CONFIRMED', 'FALSE_POSITIVE']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
}).strict().refine(b => b.status !== undefined || b.assigneeId !== undefined, { message: 'Nothing to change' })
  .refine(b => !b.resolution || b.status === 'RESOLVED', { message: 'A resolution only goes with status RESOLVED', path: ['resolution'] });

const NoteSchema = z.object({ body: z.string().trim().min(1, 'Write something first').max(2000, 'Notes can be at most 2000 characters') }).strict();

const RiskListSchema = z.object({ limit: z.coerce.number().int().min(1).max(20).default(5) });

function fail(res: Response, error: z.ZodError) {
  res.status(400).json({
    success: false,
    message: 'Validation failed',
    errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })),
  });
}

const idOf = (req: Request) => z.string().uuid().safeParse(req.params['id']);

export class IncidentController {
  // GET /api/v1/incidents
  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = ListSchema.safeParse(req.query);
      if (!parsed.success) return fail(res, parsed.error);
      const { assignee, ...rest } = parsed.data;
      const result = await incidentService.list(req.user!.tenantId, {
        ...rest,
        ...(assignee && { assigneeId: assignee === 'me' ? req.user!.userId : assignee }),
      });
      res.status(200).json({
        success: true,
        data: result.data,
        meta: { limit: parsed.data.limit, hasMore: result.hasMore, nextCursor: result.nextCursor },
      });
    } catch (err) { next(err); }
  };

  // GET /api/v1/incidents/summary
  summary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({ success: true, data: await incidentService.summary(req.user!.tenantId) });
    } catch (err) { next(err); }
  };

  // GET /api/v1/incidents/assignees
  assignees = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({ success: true, data: await incidentService.assignable(req.user!.tenantId) });
    } catch (err) { next(err); }
  };

  // GET /api/v1/incidents/:id
  get = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = idOf(req);
      if (!id.success) { res.status(404).json({ success: false, message: 'Incident not found' }); return; }
      res.status(200).json({ success: true, data: await incidentService.get(req.user!.tenantId, id.data) });
    } catch (err) { next(err); }
  };

  // PATCH /api/v1/incidents/:id   { status?, resolution?, assigneeId? }
  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = idOf(req);
      if (!id.success) { res.status(404).json({ success: false, message: 'Incident not found' }); return; }
      const parsed = UpdateSchema.safeParse(req.body);
      if (!parsed.success) return fail(res, parsed.error);
      const { tenantId, userId } = req.user!;
      const { status, resolution, assigneeId } = parsed.data;

      if (status) await incidentService.setStatus(tenantId, id.data, userId, status, resolution);
      if (assigneeId !== undefined) await incidentService.assign(tenantId, id.data, userId, assigneeId);
      res.status(200).json({ success: true, data: await incidentService.get(tenantId, id.data) });
    } catch (err) { next(err); }
  };

  // POST /api/v1/incidents/:id/notes   { body }
  addNote = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = idOf(req);
      if (!id.success) { res.status(404).json({ success: false, message: 'Incident not found' }); return; }
      const parsed = NoteSchema.safeParse(req.body);
      if (!parsed.success) return fail(res, parsed.error);
      const { tenantId, userId } = req.user!;
      await incidentService.addNote(tenantId, id.data, userId, parsed.data.body);
      res.status(201).json({ success: true, data: await incidentService.get(tenantId, id.data) });
    } catch (err) { next(err); }
  };

  // GET /api/v1/risk/actors?limit=5 — the highest-risk people right now
  topRisk = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = RiskListSchema.safeParse(req.query);
      if (!parsed.success) return fail(res, parsed.error);
      res.status(200).json({ success: true, data: await riskService.top(req.user!.tenantId, parsed.data.limit) });
    } catch (err) { next(err); }
  };

  // GET /api/v1/risk/actors/:actor — one person's score and why
  actorRisk = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = String(req.params['actor'] ?? '');
      if (!actor) { res.status(400).json({ success: false, message: 'Actor is required' }); return; }
      res.status(200).json({ success: true, data: await riskService.explain(req.user!.tenantId, actor) });
    } catch (err) { next(err); }
  };
}

export const incidentController = new IncidentController();
