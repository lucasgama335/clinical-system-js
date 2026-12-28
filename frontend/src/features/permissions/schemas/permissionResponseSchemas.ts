import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const apiPermissionSchema = z.object({
    id: z.string(),
    code: z.string(),
    description: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const paginatedPermissionsResponseSchema = z.object({
    permissions: z.array(apiPermissionSchema),
    meta: paginationMetaSchema,
});

export const permissionDetailResponseSchema = z.object({
    permission: apiPermissionSchema,
});

export const permissionResourceCountSchema = z.object({
    resource: z.string(),
    total: z.number().int().nonnegative(),
});

export const paginatedPermissionsCatalogResponseSchema = z.object({
    permissions: z.array(apiPermissionSchema),
    meta: paginationMetaSchema,
    resources: z.array(permissionResourceCountSchema),
});
