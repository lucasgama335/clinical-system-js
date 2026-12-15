export interface AuthenticatedUser {
    id: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    email: string;
    isEmailConfirmed: boolean;
    isSuperUser: boolean;
    isActive: boolean;
    isTwoFactorEnabled: boolean;
    tokensRevokedAt: string | null;
    createdAt: string;
    updatedAt: string;
    lastLoginAt: string | null;
}

export interface LoginPayload {
    email: string;
    password: string;
    rememberMe: boolean;
}

export type LoginResponse =
    | {
          requiresTwoFactor: true;
          challengeToken: string;
      }
    | {
          requiresTwoFactor?: false;
          user: AuthenticatedUser;
          accessToken: string;
      };

export type VerifyTwoFactorPayload =
    | {
          challengeToken: string;
          code: string;
          trustDevice: boolean;
      }
    | {
          challengeToken: string;
          recoveryCode: string;
          trustDevice: boolean;
      };

export interface VerifyTwoFactorResponse {
    user: AuthenticatedUser;
    accessToken: string;
}

export interface ResetPasswordPayload {
    resetPasswordToken: string;
    password: string;
    passwordConfirmation: string;
}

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

export interface UserPermissionsResponse {
    isSuperUser: boolean;
    permissions: string[];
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
    firstName: string;
    lastName: string;
    phone: string | null;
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