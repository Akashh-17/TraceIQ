import { Router } from 'express';
import { incidentController } from '../controllers/incident.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

// Incidents name people and point at their events, so reading them needs VIEW_EVENTS (like
// alerts). Working a case (status, assignment, notes) is triage: MANAGE_DETECTIONS.
const router = Router();
router.use(jwtAuthMiddleware);

router.get('/',          requirePermission(Permission.VIEW_EVENTS), incidentController.list);
router.get('/summary',   requirePermission(Permission.VIEW_EVENTS), incidentController.summary);
router.get('/assignees', requirePermission(Permission.MANAGE_DETECTIONS), incidentController.assignees);
router.get('/:id',       requirePermission(Permission.VIEW_EVENTS), incidentController.get);
router.patch('/:id',     requirePermission(Permission.MANAGE_DETECTIONS), incidentController.update);
router.post('/:id/notes', requirePermission(Permission.MANAGE_DETECTIONS), incidentController.addNote);

export default router;
