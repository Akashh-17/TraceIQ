import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { tenantRepository } from '../models/tenant.repository';
import { isValidTimeZone } from '../utils/time.utils';

const UpdateWorkspaceSchema = z.object({
  timeZone: z.string().refine(isValidTimeZone, 'Invalid time zone (e.g. Asia/Kolkata)'),
});

export class WorkspaceController {
  // GET /api/v1/workspace — the logged-in user's company settings
  get = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = await tenantRepository.findById(req.user!.tenantId);
      if (!tenant) { res.status(404).json({ success: false, message: 'Workspace not found' }); return; }

      // Only safe fields — never the API key hash.
      res.status(200).json({ success: true, data: { name: tenant.name, timeZone: tenant.timeZone } });
    } catch (err) {
      next(err);
    }
  };

  // PATCH /api/v1/workspace — change the time zone used for "business hours"
  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = UpdateWorkspaceSchema.safeParse(req.body);
      if (!result.success) {
        res.status(400).json({ success: false, message: result.error.issues[0]?.message });
        return;
      }

      const tenant = await tenantRepository.updateTimeZone(req.user!.tenantId, result.data.timeZone);
      res.status(200).json({ success: true, data: { name: tenant.name, timeZone: tenant.timeZone } });
    } catch (err) {
      next(err);
    }
  };
}

export const workspaceController = new WorkspaceController();
