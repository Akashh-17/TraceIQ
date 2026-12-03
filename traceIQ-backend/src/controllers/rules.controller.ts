import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { rulesService } from '../services/rules.service';
import { ruleBodySchema, ruleUpdateSchema, ruleDefinitionSchema } from '../modules/detection/rule.schema';
import { MAX_BACKTEST_DAYS } from '../modules/detection/backtest';

// Create either from a library rule ({ templateId }) or from scratch (the full rule).
const CreateSchema = z.union([
  z.object({ templateId: z.string().min(1).max(100) }).strict(),
  ruleBodySchema,
]);

const BacktestSchema = z.object({
  days: z.number().int().min(1).max(MAX_BACKTEST_DAYS).default(30),
  // Either a saved rule, or a draft that has not been saved yet (what the editor sends).
  ruleId: z.string().uuid().optional(),
  draft: z.object({
    title: z.string().trim().min(1).max(80).default('Draft rule'),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    definition: ruleDefinitionSchema,
  }).optional(),
}).strict().refine(b => !!b.ruleId !== !!b.draft, { message: 'Send either ruleId or draft' });

function fail(res: Response, error: z.ZodError) {
  res.status(400).json({
    success: false,
    message: 'Validation failed',
    errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })),
  });
}

export class RulesController {
  // GET /api/v1/rules
  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({ success: true, data: await rulesService.list(req.user!.tenantId) });
    } catch (err) { next(err); }
  };

  // GET /api/v1/rules/library
  library = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({ success: true, data: await rulesService.library(req.user!.tenantId) });
    } catch (err) { next(err); }
  };

  // POST /api/v1/rules
  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = CreateSchema.safeParse(req.body);
      if (!parsed.success) return fail(res, parsed.error);
      const rule = await rulesService.create(req.user!.tenantId, parsed.data);
      res.status(201).json({ success: true, data: rule });
    } catch (err) { next(err); }
  };

  // PATCH /api/v1/rules/:id
  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = z.string().uuid().safeParse(req.params['id']);
      if (!id.success) { res.status(404).json({ success: false, message: 'Rule not found' }); return; }
      const parsed = ruleUpdateSchema.safeParse(req.body);
      if (!parsed.success) return fail(res, parsed.error);
      res.status(200).json({ success: true, data: await rulesService.update(req.user!.tenantId, id.data, parsed.data) });
    } catch (err) { next(err); }
  };

  // DELETE /api/v1/rules/:id
  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = z.string().uuid().safeParse(req.params['id']);
      if (!id.success) { res.status(404).json({ success: false, message: 'Rule not found' }); return; }
      await rulesService.remove(req.user!.tenantId, id.data);
      res.status(200).json({ success: true, message: 'Rule deleted' });
    } catch (err) { next(err); }
  };

  // POST /api/v1/rules/backtest
  backtest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = BacktestSchema.safeParse(req.body);
      if (!parsed.success) return fail(res, parsed.error);
      res.status(200).json({ success: true, data: await rulesService.backtest(req.user!.tenantId, parsed.data) });
    } catch (err) { next(err); }
  };
}

export const rulesController = new RulesController();
