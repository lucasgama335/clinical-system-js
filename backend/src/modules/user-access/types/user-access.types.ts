import { Department } from '@/modules/departments/types/departments.types';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { SafeUser } from '@/modules/users/types/users.types';

export interface UserAccessOverview {
    user: SafeUser;
    isSuperUser: boolean;
    departments: Department[];
    directPermissions: Permission[];
    departmentPermissions: Permission[];
    deniedPermissions: Permission[];
    effectivePermissions: Permission[];
}
