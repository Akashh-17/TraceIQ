import { Router } from 'express';
import { investigate, investigateStream, listInvestigations, getInvestigation } from '../controllers/investigation.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';
import rateLimit from 'express-rate-limit';

const router = Router();

const investigateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  message: { success: false, message: 'Too many investigation requests, please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// All investigation endpoints require a logged-in user
router.use(jwtAuthMiddleware);

// POST /api/v1/ai/investigate — run a new AI investigation, reply when finished
router.post('/', requirePermission(Permission.RUN_AI_INVESTIGATION), investigateLimiter, investigate);

// POST /api/v1/ai/investigate/stream — same, reporting each step as it happens (SSE)
router.post('/stream', requirePermission(Permission.RUN_AI_INVESTIGATION), investigateLimiter, investigateStream);

// GET /api/v1/ai/investigate/history — paginated list of past investigations
// Reports quote people's activity, so reading them needs the same access as the audit log.
router.get('/history', requirePermission(Permission.VIEW_EVENTS), listInvestigations);

// GET /api/v1/ai/investigate/:id — one investigation, with the events it cites
router.get('/:id', requirePermission(Permission.VIEW_EVENTS), getInvestigation);

export default router;
