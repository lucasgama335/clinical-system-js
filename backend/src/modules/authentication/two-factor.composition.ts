import { auditLogsService, hashProvider, totpProvider, twoFactorStateProvider } from '@/common/composition-root';
import { trustedDevicesRepository, userBackupCodesRepository, userRepository } from '@/database/repositories';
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
);

export const twoFactorController = new TwoFactorController(twoFactorService);
