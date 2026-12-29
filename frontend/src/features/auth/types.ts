export type DefaultDashboard = 'professional' | 'administrative';

export interface AuthenticatedUser {
    id: string;
    avatarUploadId: string | null;
    avatarUrl: string | null;
    professionalCouncilDocumentUploadId?: string | null;
    professionalCouncilDocumentUrl?: string | null;
    firstName: string;
    lastName: string;
    phone: string | null;
    birthDate: string | null;
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
    professionalRqe: string | null;
    email: string;
    isEmailConfirmed: boolean;
    isSuperUser: boolean;
    isActive: boolean;
    defaultDashboard: DefaultDashboard;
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

export interface UserPermissionsResponse {
    isSuperUser: boolean;
    permissions: string[];
}
