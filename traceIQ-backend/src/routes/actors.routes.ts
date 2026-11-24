import { Router } from 'express';
import { actorsController } from '../controllers/actors.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

const router = Router();

// GET /api/v1/actors/:actor
// GET /api/v1/actors?search= — find people by email (for the "Ask AI" picker)
router.get(
  '/',
  jwtAuthMiddleware,
  requirePermission(Permission.VIEW_EVENTS),
  actorsController.searchActors
);

router.get(
  '/:actor',
  jwtAuthMiddleware,
  requirePermission(Permission.VIEW_EVENTS),
  actorsController.getActorProfile
);

export default router;
