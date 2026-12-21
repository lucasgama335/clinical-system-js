import type { AuthenticatedUser, DefaultDashboard } from '@/features/auth/types';

export interface TwoFactorStatusResponse {
    isTwoFactorEnabled: boolean;
    remainingBackupCodes: number;
    trustedDevicesCount: number;
}

export interface TwoFactorSetupResponse {
    otpauthUrl: string;
    manualEntryKey: string;
    expiresInSeconds: number;
}

export interface ConfirmTwoFactorPayload {
    code: string;
    password: string;
}

export interface RegenerateBackupCodesPayload {
    password: string;
    code: string;
}

export type DisableTwoFactorPayload =
    | {
          password: string;
          code: string;
      }
    | {
          password: string;
          recoveryCode: string;
      };

export interface ApiTrustedDevice {
    id: string;
    userId: string;
    expiresAt: string;
    revokedAt: string | null;
    lastUsedAt: string | null;
    ipAddress: string;
    browser: string | null;
    os: string | null;
    deviceType: string | null;
    createdAt: string;
    isCurrent: boolean;
}

export interface ApiSession {
    id: string;
    userId: string;
    expiresAt: string;
    isPersistent: boolean;
    revokedAt: string | null;
    ipAddress: string;
    city: string | null;
    region: string | null;
    country: string | null;
    browser: string | null;
    os: string | null;
    deviceType: string | null;
    createdAt: string;
    updatedAt: string;
    isCurrent: boolean;
}

export interface UpdateOwnProfilePayload {
    firstName?: string;
    lastName?: string;
    phone?: string | null;
    birthDate?: string | null;
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
    defaultDashboard?: DefaultDashboard;
}

export interface ChangePasswordPayload {
    oldPassword: string;
    newPassword: string;
    passwordConfirmation: string;
}

export interface ChangePasswordResponse {
    user: AuthenticatedUser;
    accessToken: string | null;
}
