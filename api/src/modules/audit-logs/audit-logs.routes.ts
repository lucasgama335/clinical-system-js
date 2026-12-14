import { authorize } from '@/common/composition-root';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { Router } from 'express';
import { auditLogsController } from './audit-logs.composition';
import { auditLogsListQuerySchema } from './schemas/audit-logs.schemas';

export const auditLogsRoutes = Router();

auditLogsRoutes.get('/', authorize(['audit-logs:show']), validateQueryMiddleware(auditLogsListQuerySchema), auditLogsController.list);
