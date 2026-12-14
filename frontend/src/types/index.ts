export type ThemeMode = 'light' | 'dark' | 'system';
export type SidebarVariant = 'floating' | 'docked';
export type SeasonalThemeId =
    'new-year' | 'carnival' | 'easter' | 'sao-joao' | 'halloween' | 'christmas';
export type SeasonalOverrideMode = 'auto' | SeasonalThemeId;

export type UserStatus = 'active' | 'pending' | 'inactive';
export type DepartmentStatus = 'active' | 'inactive';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export type PermissionModuleId = 'dashboard' | 'departments' | 'users' | 'permissions' | 'audit';

export interface PermissionModuleDefinition {
    id: PermissionModuleId;
    label: string;
    description: string;
}

export type PermissionMatrix = Record<PermissionModuleId, Record<PermissionAction, boolean>>;

export interface Role {
    id: string;
    name: string;
    code: string;
    description: string;
    isSystem?: boolean;
    permissions: PermissionMatrix;
    updatedAt: string;
}

export interface Department {
    id: string;
    name: string;
    code: string;
    managerName: string;
    costCenter: string;
    description: string;
    status: DepartmentStatus;
    createdAt: string;
}

export interface UserRecord {
    id: string;
    name: string;
    email: string;
    roleId: string;
    departmentId: string;
    status: UserStatus;
    twoFactorEnabled: boolean;
    avatarUrl?: string;
    jobTitle: string;
    phone: string;
    lastAccess: string;
    createdAt: string;
}

export interface CurrentUserProfile {
    id: string;
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    jobTitle: string;
    department: string;
    roleName: string;
    phone: string;
    bio: string;
    avatarUrl?: string;
    twoFactorEnabled: boolean;
    emailVerified: boolean;
    notifySecurityAlerts: boolean;
    notifyWeeklyDigest: boolean;
    notifyPermissionChanges: boolean;
}

export interface ActivityLog {
    id: string;
    actor: string;
    action: string;
    target: string;
    category: 'auth' | 'department' | 'user' | 'permission' | 'profile';
    timestamp: string;
}

export interface ActiveSession {
    id: string;
    device: string;
    browser: string;
    location: string;
    ip: string;
    lastActive: string;
    current: boolean;
}

export interface ToastItem {
    id: string;
    title: string;
    description?: string;
    variant: 'success' | 'error' | 'info';
}
