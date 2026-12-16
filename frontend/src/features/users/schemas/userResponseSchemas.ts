import { authenticatedUserSchema } from '@/features/auth/schemas/authResponseSchemas';
import { apiDepartmentSchema } from '@/features/departments/schemas/departmentResponseSchemas';
import { apiPermissionSchema } from '@/features/permissions/schemas/permissionResponseSchemas';
import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const apiUserSchema = authenticatedUserSchema;

export const paginatedUsersResponseSchema = z.object({
    users: z.array(apiUserSchema),
    meta: paginationMetaSchema,
});

export const userAccessOverviewSchema = z.object({
    user: apiUserSchema,
    isSuperUser: z.boolean(),
    departments: z.array(apiDepartmentSchema),
    directPermissions: z.array(apiPermissionSchema),
    departmentPermissions: z.array(apiPermissionSchema),
    deniedPermissions: z.array(apiPermissionSchema),
    effectivePermissions: z.array(apiPermissionSchema),
});
