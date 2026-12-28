import { permissionTemplates } from '@/database/schema';
import type { Permission } from './permissions.types';

export type PermissionTemplate = typeof permissionTemplates.$inferSelect;

export interface PermissionTemplateSummary {
    id: string;
    name: string;
    description: string | null;
    permissionCount: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface PermissionTemplateWithPermissions extends PermissionTemplate {
    permissions: Permission[];
}

export interface PermissionTemplatesFindMany {
    templates: PermissionTemplateSummary[];
    total: number;
}

export interface PermissionTemplateFilters {
    search?: string;
}
