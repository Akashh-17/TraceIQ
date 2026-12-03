import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { rulesController } from '../controllers/rules.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

const router = Router();

// A backtest reads up to 100,000 events, so it is limited more tightly than ordinary reads.
const backtestLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many backtests, please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(jwtAuthMiddleware);

// Reading rules: anyone who can read the audit log (rules name actions, not people).
router.get('/',        requirePermission(Permission.VIEW_EVENTS), rulesController.list);
router.get('/library', requirePermission(Permission.VIEW_EVENTS), rulesController.library);

// Changing rules changes what raises alerts for the whole workspace: admins only.
router.post('/backtest', requirePermission(Permission.MANAGE_RULES), backtestLimiter, rulesController.backtest);
router.post('/',         requirePermission(Permission.MANAGE_RULES), rulesController.create);
router.patch('/:id',     requirePermission(Permission.MANAGE_RULES), rulesController.update);
router.delete('/:id',    requirePermission(Permission.MANAGE_RULES), rulesController.remove);

export default router;
