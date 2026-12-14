import {
    auditLogsService,
    hashProvider,
    mailProvider,
    tokenProvider,
    userEmailConfirmationProvider,
    userPermissionsProvider,
    userSessionRevocationProvider,
} from '@/common/composition-root';
import { loginAttemptRepository, refreshTokenRepository, trustedDevicesRepository, userRepository } from '@/database/repositories';
import { UsersController } from './users.controller';
import { UserService } from './users.service';

const userService = new UserService(
    userRepository,
    hashProvider,
    tokenProvider,
    mailProvider,
    userPermissionsProvider,
    userSessionRevocationProvider,
    refreshTokenRepository,
    loginAttemptRepository,
    userEmailConfirmationProvider,
    auditLogsService,
    trustedDevicesRepository,
);
export const usersController = new UsersController(userService);
