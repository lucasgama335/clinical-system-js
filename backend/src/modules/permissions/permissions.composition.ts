import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import { permissionTemplatesRepository, permissionsRepository } from '@/database/repositories';
import { PermissionTemplatesController } from './permission-templates.controller';
import { PermissionTemplatesService } from './permission-templates.service';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';

const permissionsService = new PermissionsService(permissionsRepository, userPermissionsProvider, auditLogsService);
const permissionTemplatesService = new PermissionTemplatesService(permissionTemplatesRepository, userPermissionsProvider, auditLogsService);

export const permissionsController = new PermissionsController(permissionsService);
export const permissionTemplatesController = new PermissionTemplatesController(permissionTemplatesService);
