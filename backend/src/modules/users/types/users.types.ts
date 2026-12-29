import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { users } from '../../../database/schema';
import { LoginAttempt, RefreshToken } from '../../authentication/types/authentication.types';
import { Department } from '../../departments/types/departments.types';
import { Permission } from '../../permissions/types/permissions.types';

export type DefaultDashboard = 'professional' | 'administrative';

export type UserRelations = {
    departments: Department[];
    permissions: Permission[];
    refreshTokens: RefreshToken[];
    loginAttempts: LoginAttempt[];
};

export type User = typeof users.$inferSelect & Partial<UserRelations>;

export type CreateUserDTO = typeof users.$inferInsert & {
    departments?: string[];
};

export interface UpdateOwnProfileDTO {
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

export interface UpdateUserDTO {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string | null;
    birthDate?: string | null;
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
    isEmailConfirmed?: boolean;
    defaultDashboard?: DefaultDashboard;
}

export interface UsersFilters {
    search?: string;
    isEmailConfirmed?: boolean;
    isActive?: boolean;
    startDate?: Date;
    endDate?: Date;
}

export interface UserDepartmentSummary {
    id: string;
    name: string;
}

const SENSITIVE_USER_FIELDS = ['passwordHash', 'totpSecret'] as const;

type BaseSafeUser = Omit<User, (typeof SENSITIVE_USER_FIELDS)[number]>;

export type SafeUser = BaseSafeUser & {
    avatarUrl?: string | null;
    professionalCouncilDocumentUrl?: string | null;
};

export type SafeUserListItem = Omit<BaseSafeUser, 'departments'> & {
    departments: UserDepartmentSummary[];
    avatarUrl?: string | null;
    professionalCouncilDocumentUrl?: string | null;
};

export interface UsersFindManyResponse {
    users: SafeUserListItem[];
    total: number;
}

export interface PaginatedUsersResponse {
    users: SafeUserListItem[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export function toSafeUser<T extends Omit<BaseSafeUser, 'departments'>>(
    user: T,
): Omit<T, (typeof SENSITIVE_USER_FIELDS)[number]> & { avatarUrl: string | null; professionalCouncilDocumentUrl: string | null } {
    const clone = { ...user };
    for (const field of SENSITIVE_USER_FIELDS) {
        delete (clone as Record<string, unknown>)[field];
    }
    const avatarUploadId = typeof clone.avatarUploadId === 'string' && clone.avatarUploadId.length > 0 ? clone.avatarUploadId : null;
    const professionalCouncilDocumentUploadId =
        typeof clone.professionalCouncilDocumentUploadId === 'string' && clone.professionalCouncilDocumentUploadId.length > 0
            ? clone.professionalCouncilDocumentUploadId
            : null;
    return {
        ...clone,
        avatarUrl: avatarUploadId ? buildUploadContentUrl(avatarUploadId) : null,
        professionalCouncilDocumentUrl: professionalCouncilDocumentUploadId ? buildUploadContentUrl(professionalCouncilDocumentUploadId) : null,
    };
}

export type UserWith<K extends keyof UserRelations> = User & Pick<UserRelations, K>;
export type SafeUserWith<K extends keyof UserRelations> = SafeUser & Pick<UserRelations, K>;
