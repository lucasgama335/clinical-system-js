import { auditLogsService, hashProvider, totpProvider, twoFactorStateProvider, userSessionRevocationProvider } from '@/common/composition-root';
import { refreshTokenRepository, trustedDevicesRepository, userBackupCodesRepository, userRepository } from '@/database/repositories';
import { TwoFactorController } from './two-factor.controller';
import { TwoFactorService } from './two-factor.service';
const twoFactorService = new TwoFactorService(
    userRepository,
    userBackupCodesRepository,
    trustedDevicesRepository,
    hashProvider,
    totpProvider,
    twoFactorStateProvider,
    auditLogsService,
    refreshTokenRepository,
    userSessionRevocationProvider,
);
export const twoFactorController = new TwoFactorController(twoFactorService);
