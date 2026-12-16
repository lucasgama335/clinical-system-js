import {
    auditLogsService,
    hashProvider,
    mailProvider,
    tokenProvider,
    userEmailConfirmationProvider,
    userPermissionsProvider,
    userSessionRevocationProvider,
} from '@/common/composition-root';
import { loginAttemptRepository, refreshTokenRepository, trustedDevicesRepository, userDepartmentsRepository, userRepository } from '@/database/repositories';
import { UsersController } from './users.controller';
import { UserService } from './users.service';

const userService = new UserService({
    userRepository,
    hashProvider,
    tokenProvider,
    mailProvider,
    userPermissionsProvider,
    userSessionRevocationProvider,
    refreshTokenRepository,
    loginAttemptsRepository: loginAttemptRepository,
    userEmailConfirmationProvider,
    auditLogger: auditLogsService,
    trustedDevicesRepository,
    userDepartmentsRepository,
});

export const usersController = new UsersController(userService);
