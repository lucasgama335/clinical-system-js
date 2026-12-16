import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { Router } from 'express';
import { auditLogsController } from './audit-logs.composition';
import { auditLogsListQuerySchema } from './schemas/audit-logs.schemas';

export const auditLogsRoutes = Router();

auditLogsRoutes.get('/', authorize([PERMISSIONS.AUDIT_LOGS_SHOW]), validateQueryMiddleware(auditLogsListQuerySchema), auditLogsController.list);
