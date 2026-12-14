import { loginAttempts, refreshTokens, trustedDevices, userBackupCodes } from '../../../database/schema';
import type { SafeUser, User } from '../../users/types/users.types';

// ==========================================
// REFRESH TOKENS
// ==========================================

// Tipos Base
export type RefreshToken = typeof refreshTokens.$inferSelect;
export type CreateRefreshToken = typeof refreshTokens.$inferInsert;

// Composições
export type RefreshTokenWithUser = RefreshToken & {
    user: User; // Um token sempre pertence a um usuário (notNull no schema)
};

export type RefreshTokenWithSafeUser = RefreshToken & {
    user: SafeUser; // Ideal para rotas que listam as sessões ativas do usuário
};

export type SafeSession = Omit<RefreshToken, 'hashedToken'> & {
    isCurrent: boolean;
};

// ==========================================
// LOGIN ATTEMPTS
// ==========================================

// Tipos Base
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type CreateLoginAttempt = typeof loginAttempts.$inferInsert;

export interface PaginatedLoginAttemptsResponse {
    attempts: LoginAttempt[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

// Composições
export type LoginAttemptWithUser = LoginAttempt & {
    // O usuário pode ser nulo aqui, pois tentativas de login falhas
    // podem ocorrer com e-mails não cadastrados
    user: User | null;
};

// ==========================================
// 2FA AUTHENTICATION
// ==========================================
export type UserBackupCode = typeof userBackupCodes.$inferSelect;
export type TrustedDevice = typeof trustedDevices.$inferSelect;
export type SafeTrustedDevice = Omit<TrustedDevice, 'tokenHash'> & {
    isCurrent: boolean;
};
