import { apiPermissionSchema } from '@/features/permissions/schemas/permissionResponseSchemas';
import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const apiDepartmentSchema = z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    hideInExternalMessages: z.boolean().optional(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const apiDepartmentWithPermissionsSchema = apiDepartmentSchema.extend({
    permissions: z.array(apiPermissionSchema).nullable(),
});

export const paginatedDepartmentsResponseSchema = z.object({
    departments: z.array(apiDepartmentSchema),
    meta: paginationMetaSchema,
});

export const departmentDetailResponseSchema = z.object({
    department: apiDepartmentWithPermissionsSchema,
});
