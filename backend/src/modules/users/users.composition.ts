import {
    auditLogsService,
    hashProvider,
    mailProvider,
    tokenProvider,
    uploadsService,
    userEmailConfirmationProvider,
    userPermissionsProvider,
    userSessionRevocationProvider,
} from '@/common/composition-root';
import {
    loginAttemptRepository,
    professionalCommissionsRepository,
    refreshTokenRepository,
    trustedDevicesRepository,
    userDepartmentsRepository,
    userPermissionsRepository,
    userRepository,
} from '@/database/repositories';
import { UsersController } from './users.controller';
import { UserService } from './users.service';

const userService = new UserService({
    userRepository,
    hashProvider,
    tokenProvider,
    mailProvider,
    userPermissionsProvider,
    userPermissionsRepository,
    userSessionRevocationProvider,
    refreshTokenRepository,
    loginAttemptsRepository: loginAttemptRepository,
    userEmailConfirmationProvider,
    auditLogger: auditLogsService,
    trustedDevicesRepository,
    userDepartmentsRepository,
    uploadsService,
    professionalCommissionDefaultsProvider: professionalCommissionsRepository,
});

export const usersController = new UsersController(userService);
