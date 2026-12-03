import { Router } from 'express';
import { incidentController } from '../controllers/incident.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

// Risk scores name people and summarise their alerts: same access as reading the audit log.
const router = Router();
router.use(jwtAuthMiddleware);

router.get('/actors',        requirePermission(Permission.VIEW_EVENTS), incidentController.topRisk);
router.get('/actors/:actor', requirePermission(Permission.VIEW_EVENTS), incidentController.actorRisk);

export default router;
