import { auditLogsService } from '@/common/composition-root';
import { AuditLogsController } from './audit-logs.controller';

export const auditLogsController = new AuditLogsController(auditLogsService);
