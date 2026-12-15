import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import { userDeniedPermissionsRepository, userDepartmentsRepository, userPermissionsRepository, userRepository } from '@/database/repositories';
import { UserAccessController } from './user-access.controller';
import { UserAccessService } from './user-access.service';

const userAccessService = new UserAccessService(
    userRepository,
    userPermissionsRepository,
    userDeniedPermissionsRepository,
    userPermissionsProvider,
    userDepartmentsRepository,
    auditLogsService,
);

export const userAccessController = new UserAccessController(userAccessService);
