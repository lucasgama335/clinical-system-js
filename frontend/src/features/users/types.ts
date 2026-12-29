import type { AuthenticatedUser } from '@/features/auth/types';
import type { ApiDepartment } from '@/features/departments/types';
import type { ApiPermission } from '@/features/permissions/types';
import type { PaginationMeta } from '@/shared/types/pagination';
export type ApiUser = AuthenticatedUser;
export interface ApiUserDepartmentSummary {
    id: string;
    name: string;
}
export interface ApiUserListItem extends ApiUser {
    departments: ApiUserDepartmentSummary[];
}
export interface PaginatedUsersResponse {
    users: ApiUserListItem[];
    meta: PaginationMeta;
}
export interface UsersListParams {
    page?: number;
    limit?: number;
    search?: string;
    isEmailConfirmed?: boolean;
    isActive?: boolean;
}
export interface RegisterUserPayload {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    birthDate?: string | null;
    password: string;
    passwordConfirmation: string;
    departments?: string[];
    permissions?: string[];
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
    professionalCouncilDocumentUploadId?: string | null;
}
export interface UpdateUserPayload {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string | null;
    birthDate?: string | null;
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
}
export interface UserAccessOverview {
    user: ApiUser;
    isSuperUser: boolean;
    departments: ApiDepartment[];
    directPermissions: ApiPermission[];
    departmentPermissions: ApiPermission[];
    deniedPermissions: ApiPermission[];
    effectivePermissions: ApiPermission[];
}
