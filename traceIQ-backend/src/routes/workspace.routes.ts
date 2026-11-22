import { Router } from 'express';
import { workspaceController } from '../controllers/workspace.controller';
import { jwtAuthMiddleware } from '../middlewares/jwtAuth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { Permission } from '../types/rbac.types';

const router = Router();

router.use(jwtAuthMiddleware);

// Any logged-in user can see their company's settings; only admins can change them.
router.get('/',   workspaceController.get);
router.patch('/', requirePermission(Permission.MANAGE_USERS), workspaceController.update);

export default router;
