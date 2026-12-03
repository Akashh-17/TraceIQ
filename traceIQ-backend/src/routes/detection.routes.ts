import { Router } from 'express';
import { detectionController } from '../controllers/detection.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

const router = Router();

// GET /api/v1/detections — Paginated list of detections with filters
// Alerts name people and point at their events, so reading them needs VIEW_EVENTS.
router.get('/', jwtAuthMiddleware, requirePermission(Permission.VIEW_EVENTS), detectionController.queryDetections);

// GET /api/v1/detections/summary — counts per severity and status (sidebar badge)
// Only counts (no people), shown on the overview — so the dashboard permission is enough.
router.get('/summary', jwtAuthMiddleware, requirePermission(Permission.VIEW_DASHBOARD), detectionController.summary);

// PATCH /api/v1/detections/:id/status — Update detection status
// Acknowledging / resolving is triage work: admins and analysts (MANAGE_DETECTIONS).
router.patch('/:id/status', jwtAuthMiddleware, requirePermission(Permission.MANAGE_DETECTIONS), detectionController.updateStatus);

export default router;
