import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import { departmentsRepository } from '@/database/repositories';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';

const departmentsService = new DepartmentsService(departmentsRepository, userPermissionsProvider, auditLogsService);

export const departmentsController = new DepartmentsController(departmentsService);
