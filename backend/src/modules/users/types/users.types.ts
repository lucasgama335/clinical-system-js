import { users } from '../../../database/schema';
import { LoginAttempt, RefreshToken } from '../../authentication/types/authentication.types';
import { Department } from '../../departments/types/departments.types';
import { Permission } from '../../permissions/types/permissions.types';

// ==========================================
// USERS BASE
// ==========================================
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
}

export interface UpdateUserDTO {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string | null;
    isEmailConfirmed?: boolean;
}

export interface UsersFilters {
    search?: string;
    isEmailConfirmed?: boolean;
    isActive?: boolean;
    startDate?: Date;
    endDate?: Date;
}

export interface UsersFindManyResponse {
    users: SafeUser[];
    total: number;
}

export interface PaginatedUsersResponse {
    users: SafeUser[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

// ==========================================
// SANITIZAÇÃO (SAFE USER)
// ==========================================
const SENSITIVE_USER_FIELDS = ['passwordHash', 'totpSecret'] as const;
export type SafeUser = Omit<User, (typeof SENSITIVE_USER_FIELDS)[number]>;

// Função Genérica: Limpa os campos sensíveis sem perder as relações (departments, tokens, etc)
export function toSafeUser<T extends SafeUser>(user: T): Omit<T, (typeof SENSITIVE_USER_FIELDS)[number]> {
    const clone = { ...user };
    for (const field of SENSITIVE_USER_FIELDS) delete (clone as Record<string, unknown>)[field];
    return clone;
}

// ==========================================
// COMPOSIÇÕES GENÉRICAS (Exigem 1 ou mais relações preenchidas)
// ==========================================
export type UserWith<K extends keyof UserRelations> = User & Pick<UserRelations, K>;
export type SafeUserWith<K extends keyof UserRelations> = SafeUser & Pick<UserRelations, K>;
